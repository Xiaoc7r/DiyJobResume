import { test, expect, type Page } from "@playwright/test";

async function seed(page: Page, source: string) {
  await page.goto("/");
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  await page.getByLabel("Markdown 简历内容").fill(source);
  await page.getByRole("tab", { name: "简单编辑", exact: true }).click();
}
async function select(
  page: Page,
  first: number,
  start: number,
  last: number,
  end: number,
) {
  await page.locator("[data-simple]").nth(first).focus();
  await page.evaluate(
    ([first, start, last, end]) => {
      const rows = document.querySelectorAll("[data-simple]");
      function point(index: number, offset: number): [Node, number] {
        const walker = document.createTreeWalker(
          rows[index],
          NodeFilter.SHOW_TEXT,
        );
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if (offset <= n.textContent!.length) return [n, offset];
          offset -= n.textContent!.length;
        }
        throw Error("invalid selection");
      }
      getSelection()!.setBaseAndExtent(
        ...point(first, start),
        ...point(last, end),
      );
    },
    [first, start, last, end],
  );
}

async function paste(page: Page, text: string) {
  await page.evaluate((text) => {
    const data = new DataTransfer();
    data.setData("text/plain", text);
    document.activeElement!.dispatchEvent(
      new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: data,
      }),
    );
  }, text);
}
test("multi-line paste replaces a backward selection once and resumes before the suffix", async ({
  page,
}) => {
  await seed(page, "# 姓名\n- **开头**旧文\n中间\n- 末尾*保留*\n## 后续");
  await select(page, 3, 2, 1, 2);
  await paste(page, "第一\r\n第二\r\n第三");
  await page.keyboard.insertText("!");
  const rows = page.locator("[data-simple]");
  await expect(rows).toHaveText([
    "姓名",
    "开头第一",
    "第二",
    "第三!保留",
    "后续",
  ]);
  await expect(rows.nth(1)).toHaveClass(/simple-bullet/);
  await expect(rows.nth(3).locator("em")).toHaveText("保留");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await expect(rows).toHaveText([
    "姓名",
    "开头旧文",
    "中间",
    "末尾保留",
    "后续",
  ]);
});
test("pasting newlines at a caret produces editable rows and supports select-all paste", async ({
  page,
}) => {
  await seed(page, "## 标题\n原尾");
  await select(page, 1, 1, 1, 1);
  await paste(page, "甲\n乙");
  await page.keyboard.insertText("!");
  const rows = page.locator("[data-simple]");
  await expect(rows).toHaveText(["标题", "原甲", "乙!尾"]);
  await page.keyboard.press("Control+a");
  await paste(page, "# 新姓名\n\n## 项目\n- [作品](https://example.org)\n");
  await page.keyboard.insertText("末行");
  await expect(rows).toHaveText(["新姓名", "项目", "作品", "末行"]);
  await expect(rows.nth(2).locator("a")).toHaveAttribute(
    "href",
    "https://example.org",
  );
});
test("mixed marks toggle as one selection without leaking syntax or breaking columns", async ({
  page,
}) => {
  await seed(
    page,
    "前**粗体**普通*斜体*后\n### 单位 | [职位](https://example.org) | 时间",
  );
  const rows = page.locator("[data-simple]");
  await select(page, 0, 1, 1, 4);
  for (const label of ["加粗", "斜体", "下划线", "删除线"]) {
    await page.getByRole("button", { name: label, exact: true }).click();
    await expect(page.locator(".paper-workspace .row-text").first()).toHaveText(
      "前粗体普通斜体后",
    );
  }
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  await page.getByRole("tab", { name: "简单编辑", exact: true }).click();
  await expect(rows.first()).toHaveText("前粗体普通斜体后");
  await expect(rows.nth(1).locator(".entry-cell")).toHaveText([
    "单位",
    "职位",
    "时间",
  ]);
  await expect(rows.nth(1).locator("a")).toHaveAttribute(
    "href",
    "https://example.org",
  );
  for (const tag of ["strong", "em", "u", "s"]) {
    expect((await rows.first().locator(tag).allTextContents()).join("")).toBe(
      "粗体普通斜体后",
    );
  }
  await select(page, 0, 1, 0, 8);
  await page.keyboard.press("Control+b");
  await expect(rows.first().locator("strong,b")).toHaveCount(0);
  await expect(rows.first()).toHaveText("前粗体普通斜体后");
});
test("PDF contains actual URI annotations for typed contacts and named links", async ({
  page,
}) => {
  await seed(
    page,
    "# 姓名\n123丨user@example.com丨https://example.org/profile\n## 项目\n[查看作品](https://example.org/work)",
  );
  await page.evaluate(() => document.fonts.ready);
  // Simulate an open page-level overlay and a focused preview frame.
  await page.evaluate(() => {
    const overlay = document.createElement("div");
    overlay.className = "test-overlay";
    overlay.style.cssText =
      "position:fixed;top:0;width:100%;height:3px;background:black";
    document.body.append(overlay);
    document.querySelector<HTMLElement>(".page-frame")!.style.outline =
      "2px solid black";
  });
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".test-overlay")).toBeHidden();
  await expect(page.locator(".page-frame").first()).toHaveCSS(
    "outline-style",
    "none",
  );
  await page.emulateMedia({ media: "screen" });
  const pdf = await page.pdf({
    printBackground: true,
    preferCSSPageSize: true,
  });
  const data = pdf.toString("latin1");
  for (const url of [
    "mailto:user@example.com",
    "https://example.org/profile",
    "https://example.org/work",
  ])
    expect(data.includes("/URI (" + url + ")"), url).toBe(true);
  await expect(page.locator(".paper-workspace a")).toHaveCount(1);
});
