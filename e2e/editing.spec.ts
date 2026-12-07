import { test, expect } from "@playwright/test";

test("a paper selection clears on its blank area and when the pointer leaves", async ({
  page,
}) => {
  await page.goto("/");
  const paper = page.locator(".paper-workspace .resume-paper").first();
  const row = paper.locator(".row-name");
  const selected = paper.locator(".paper-row.selected");
  await row.click();
  await expect(selected.first()).toBeVisible();
  await paper.click({ position: { x: 5, y: 5 } });
  await expect(selected).toHaveCount(0);
  await row.click();
  await expect(selected.first()).toBeVisible();
  await page.getByRole("banner").hover();
  await expect(selected).toHaveCount(0);
});
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
});

test("typing and deleting across rich inline nodes never crashes the editors", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  const md = page.getByLabel("Markdown 简历内容");
  await md.fill("# 炒肉多\n\n前缀 空格 **重点**字\n\n## 教育背景");
  await md.press("Control+Home");
  await md.press("ArrowDown");
  await md.press("ArrowDown");
  for (let i = 0; i < 10; i++) await md.press("ArrowRight");
  await md.press("Backspace");
  await md.press("Delete");
  for (const value of [
    "#   炒肉多  ",
    "# ",
    "",
    "## 教育背景\n\n- A **粗体**尾字",
    "   ",
    "# 新简历",
  ]) {
    await md.fill(value);
    await md.press("End");
    await md.press("Backspace");
    await expect(page.locator(".studio")).toBeVisible();
  }
  await md.fill("# 炒肉多\n\n前缀 空格 **重点**字");
  await page.getByRole("tab", { name: "简单编辑", exact: true }).click();
  const row = page.locator("[data-simple]").last();
  await row.click();
  await row.press("End");
  await row.press("Backspace");
  await row.press("Delete");
  await expect(page.locator(".studio")).toBeVisible();
  expect(errors).toEqual([]);
});

test("deleting a selection spanning rows leaves React row containers intact", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  await page
    .getByLabel("Markdown 简历内容")
    .fill("# 示例\n第一行\n第二行\n第三行");
  await page.getByRole("tab", { name: "简单编辑", exact: true }).click();
  await page.locator("[data-simple]").nth(1).focus();
  await page.evaluate(() => {
    const rows = document.querySelectorAll("[data-simple]"),
      range = document.createRange(),
      a = rows[1].querySelector(".ink")!.firstChild!,
      b = rows[3].querySelector(".ink")!.firstChild!;
    range.setStart(a, 1);
    range.setEnd(b, 1);
    const s = getSelection()!;
    s.removeAllRanges();
    s.addRange(range);
  });
  await page.keyboard.press("Backspace");
  await expect(page.locator("[data-simple]")).toHaveCount(2);
  await expect(page.locator("[data-simple]").last()).toHaveText("第三行");
  await expect(page.locator(".studio")).toBeVisible();
  expect(errors).toEqual([]);
});

test("spaces stay at the caret in a heading and keep room for a free icon", async ({
  page,
}) => {
  const title = page.locator("[data-simple]").first();
  await title.click();
  await title.press("Home");
  await title.press("ArrowRight");
  await page.keyboard.insertText("  ");
  await expect(title).toHaveText("炒  肉多");
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  const md = page.getByLabel("Markdown 简历内容");
  expect(await md.inputValue()).toMatch(/^# 炒  肉多/);
  await md.fill("#   炒肉多\n   图标留白");
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await expect(page.locator(".free-source-paper .row-name")).toHaveText(
    "  炒肉多",
  );
  await page.getByRole("button", { name: "插入邮箱图标", exact: true }).click();
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  expect(await md.inputValue()).toContain("   图标留白");
});

test("zoom persists in both directions and resetting the layout preserves edits", async ({
  page,
}) => {
  await page.getByLabel("预览缩放", { exact: true }).fill("110");
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await expect(page.getByLabel("预览缩放", { exact: true })).toHaveValue("110");
  await page.getByRole("button", { name: "放大预览", exact: true }).click();
  await page.getByRole("tab", { name: "简单编辑", exact: true }).click();
  await expect(page.getByLabel("预览缩放", { exact: true })).toHaveValue("120");
  await expect(page.getByRole("status").first()).toContainText("已保存");
  await page.reload();
  await expect(page.getByLabel("预览缩放", { exact: true })).toHaveValue("120");
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await page.getByRole("button", { name: "矩形", exact: true }).click();
  await page.locator(".free-source-paper .row-name").fill("保留我的文字");
  await page.getByRole("button", { name: "恢复原排版", exact: true }).click();
  await expect(page.locator(".free-source-paper .row-name")).toHaveText(
    "保留我的文字",
  );
  await page.getByRole("tab", { name: "简单编辑", exact: true }).click();
  await expect(page.locator(".free-layer-background rect")).toHaveCount(2);
  await expect(page.locator(".free-source-banner")).toHaveCount(0);
  await expect(
    page.getByRole("separator", { name: "调整右侧面板宽度" }),
  ).toHaveCount(0);
  const ratio = await page
    .locator(".mini-paper")
    .first()
    .evaluate((el) => el.clientWidth / el.clientHeight);
  expect(ratio).toBeCloseTo(794 / 1165, 2);
});

test("restoring free layout uses the latest entry and preserves edited text", async ({
  page,
}) => {
  await page.goto("/");
  const tab = (name: string) => page.getByRole("tab", { name, exact: true });
  await page.getByRole("button", { name: "使用折光模板", exact: true }).click();
  await tab("自由模式").click();
  const paper = page.locator(".free-source-paper .resume-paper").first();
  await expect(paper).toHaveClass(/template-prism/);
  const width = page.getByLabel("自由纸张宽度", { exact: true });
  await width.fill("900");
  await width.press("Tab");
  await tab("简单编辑").click();
  await page.getByRole("button", { name: "使用紫横模板", exact: true }).click();
  await tab("自由模式").click();
  await expect(paper).toHaveClass(/template-purplebar/);
  await expect(width).toHaveValue("900");

  const restore = page.getByRole("button", { name: "恢复原排版", exact: true });
  await expect(
    restore.locator("xpath=following-sibling::button[1]"),
  ).toHaveAccessibleName("自由模式使用帮助");
  await width.fill("950");
  await width.press("Tab");
  await page.locator(".free-source-paper .row-name").fill("保留这次编辑");
  await restore.click();
  await expect(paper).toHaveClass(/template-purplebar/);
  await expect(paper).toHaveCSS("width", "900px");
  await expect(page.locator(".free-source-paper .row-name")).toHaveText(
    "保留这次编辑",
  );
  await page.getByRole("button", { name: "自由模式撤销", exact: true }).click();
  await expect(paper).toHaveCSS("width", "950px");
  await expect(paper).toHaveClass(/template-purplebar/);
});

test("default sample keeps the supplied extended paper, crest and six canvas elements", async ({
  page,
}, testInfo) => {
  await expect(
    page.getByRole("link", {
      name: "DiyJobResume 在线简历编辑器",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByLabel("简历名称")).toHaveValue("炒肉多示例简历QAQ");
  await expect(page.locator(".resume-paper")).toHaveCount(1);
  await expect(page.locator(".resume-paper .floating-picture")).toHaveCount(1);
  await page.screenshot({ path: testInfo.outputPath("desktop.png") });
  const previewStyle = await page.addStyleTag({
    content:
      ".app-header{visibility:hidden!important;}.studio .resume-paper{position:fixed!important;left:0!important;top:0!important;transform:none!important;z-index:9999!important;}",
  });
  await page
    .locator(".resume-paper")
    .screenshot({ path: testInfo.outputPath("sample.png") });
  await previewStyle.evaluate((el) => el.remove());
  const boxes = await page.locator(".resume-paper").evaluate((paper) => {
    const p = paper.getBoundingClientRect(),
      z = p.width / 794;
    return [...paper.querySelectorAll(".floating-picture")].map((el) => {
      const r = el.getBoundingClientRect();
      return {
        label: el.getAttribute("aria-label"),
        x: (r.x - p.x) / z,
        y: (r.y - p.y) / z,
        w: r.width / z,
        h: r.height / z,
      };
    });
  });
  expect(boxes).toHaveLength(1);
  expect(Math.abs(boxes[0].x - 41.022350368)).toBeLessThan(1 / 64 + 0.002);
  expect(Math.abs(boxes[0].y - 21.199555999)).toBeLessThan(1 / 64 + 0.002);
  expect(Math.abs(boxes[0].w - 58.673101129)).toBeLessThan(1 / 64 + 0.002);
  expect(Math.abs(boxes[0].h - 58.735095222)).toBeLessThan(1 / 64 + 0.002);
  await expect(page.locator(".resume-paper")).toHaveCSS("height", "1165px");
  await expect(page.locator(".free-layer-foreground svg image")).toHaveCount(3);
  await expect(page.locator(".free-layer-background svg rect")).toHaveCount(2);
});

test("typing on the paper keeps the caret after the inserted text", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const row = page
    .locator('.paper-workspace [data-edit][contenteditable="true"]')
    .filter({ hasText: "计算机科学与技术" });
  const caretOffset = () =>
    row.evaluate((el) => {
      const selection = getSelection()!;
      if (!selection.rangeCount || !el.contains(selection.anchorNode))
        return -1;
      const prefix = document.createRange();
      prefix.selectNodeContents(el);
      prefix.setEnd(selection.anchorNode, selection.anchorOffset);
      return prefix.toString().length;
    });
  const caretAtEnd = async () => {
    const [offset, length] = await Promise.all([
      caretOffset(),
      row.evaluate((el) => el.textContent!.length),
    ]);
    return offset === length;
  };
  // macOS 上 Home/End 只滚动、不移动光标，统一用方向键定位。
  const caretToEnd = async () => {
    const length = await row.evaluate((el) => el.textContent!.length);
    for (let i = 0; i < length; i++) await row.press("ArrowRight");
  };
  await row.click();
  await row.press("ArrowLeft");
  expect(await caretAtEnd()).toBe(false);
  await caretToEnd();
  expect(await caretAtEnd()).toBe(true);
  await page.keyboard.type("abc");
  await expect(row).toHaveText("计算机科学与技术abc");
  expect(await caretAtEnd()).toBe(true);
  await page.keyboard.insertText("d");
  await expect(row).toHaveText("计算机科学与技术abcd");
  expect(await caretAtEnd()).toBe(true);
  await page.keyboard.press("Backspace");
  await expect(row).toHaveText("计算机科学与技术abc");
  expect(await caretAtEnd()).toBe(true);
  await page.keyboard.type("de");
  await expect(row).toHaveText("计算机科学与技术abcde");
  expect(await caretAtEnd()).toBe(true);
  // 行中插入：光标要停在刚插入的字后面，而不是被推到别处。
  for (let i = 0; i < 3; i++) await row.press("ArrowLeft");
  expect(await caretOffset()).toBe(10);
  await page.keyboard.type("中");
  await expect(row).toHaveText("计算机科学与技术ab中cde");
  expect(await caretOffset()).toBe(11);
  expect(errors).toEqual([]);
});

const paperEdit = ".paper-workspace [data-edit]";

async function placeAtEnd(row: import("@playwright/test").Locator) {
  return row.evaluate((el) => {
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
    return { id: el.dataset.edit!, length: el.textContent!.length };
  });
}

test("paper typing and IME retain the insertion point across a non-final page fragment", async ({
  page,
}) => {
  const original = "甲".repeat(4400);
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  await page.getByLabel("Markdown 简历内容").fill(original);
  const rows = page.locator(paperEdit);
  await expect.poll(() => rows.count()).toBeGreaterThan(1);
  const { id, length } = await placeAtEnd(rows.first());
  const parts = page.locator(`${paperEdit}[data-edit="${id}"]`);
  const assertCaret = async (inserted: string) =>
    expect
      .poll(() =>
        parts.evaluateAll((elements) => {
          const selection = getSelection()!;
          const texts = elements.map((el) => el.textContent!);
          const active = elements.findIndex((el) =>
            el.contains(selection.anchorNode),
          );
          if (active < 0) return { text: texts.join(""), caret: -1 };
          const range = document.createRange();
          range.selectNodeContents(elements[active]);
          range.setEnd(selection.anchorNode!, selection.anchorOffset);
          return {
            text: texts.join(""),
            caret:
              texts.slice(0, active).join("").length + range.toString().length,
          };
        }),
      )
      .toEqual({
        text: original.slice(0, length) + inserted + original.slice(length),
        caret: length + inserted.length,
      });

  let inserted = "";
  for (const key of "abc") {
    await page.keyboard.press(key);
    inserted += key;
    await assertCaret(inserted);
  }
  await page.keyboard.press("Backspace");
  inserted = "ab";
  await assertCaret(inserted);

  const cdp = await page.context().newCDPSession(page);
  try {
    for (const [draft, word] of [
      ["nihao", "你好"],
      ["shijie", "世界"],
    ]) {
      await cdp.send("Input.imeSetComposition", {
        text: draft,
        selectionStart: draft.length,
        selectionEnd: draft.length,
      });
      await cdp.send("Input.insertText", { text: word });
      inserted += word;
      await assertCaret(inserted);
    }
  } finally {
    await cdp.detach();
  }
});

test("editing on paper refreshes template titles, entry cells and inline markup", async ({
  page,
}) => {
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  await page
    .getByLabel("Markdown 简历内容")
    .fill("## 教育背景\n\n### 公司\n\n正文");
  await page.getByRole("button", { name: "使用黑调模板", exact: true }).click();

  const heading = page.locator(`${paperEdit}.row-section`);
  await placeAtEnd(heading);
  await page.keyboard.insertText("资料");
  await expect(heading.locator(".ink")).toHaveAttribute(
    "data-title",
    "教育背景资料",
  );
  expect(
    await heading
      .locator(".ink")
      .evaluate((el) => getComputedStyle(el, "::after").content),
  ).toBe('""');

  const entry = page.locator(`${paperEdit}.row-entry`);
  await placeAtEnd(entry);
  await page.keyboard.insertText(" | 岗位");
  await expect(entry.locator(".entry-cell")).toHaveText(["公司", "岗位"]);

  const body = page.locator(`${paperEdit}.row-text`);
  await placeAtEnd(body);
  await page.keyboard.insertText(" **粗体**");
  await expect(body.locator("strong")).toHaveText("粗体");
  await page.keyboard.type("字");
  await expect(body).toHaveText("正文 粗体字");
});
