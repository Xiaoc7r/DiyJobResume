import { test, expect, type Page } from "@playwright/test";

const key = "diyjobresume.docs.v1";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const tab = (page: Page, name: string) =>
  page.getByRole("tab", { name, exact: true }).click();
const title = (page: Page) => page.getByLabel("简历名称", { exact: true });
const saved = (page: Page) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).items[0].doc, key);

for (const blocked of [false, true]) {
  test(
    blocked
      ? "persistent startup errors never overwrite a saved draft"
      : "a transient storage failure restores the user's original resume",
    async ({ page }) => {
      await page.goto("/");
      await title(page).fill("保留原稿");
      await expect.poll(async () => (await saved(page)).name).toBe("保留原稿");
      const before = await page.evaluate((k) => localStorage.getItem(k), key);
      await page.addInitScript(
        ({ key, blocked }) => {
          const get = Storage.prototype.getItem;
          let remaining = blocked ? 2 : 1;
          Storage.prototype.getItem = function (k) {
            if (k === key && remaining-- > 0)
              throw new DOMException("read interrupted");
            return get.call(this, k);
          };
        },
        { key, blocked },
      );
      await page.reload();
      if (blocked) {
        await expect(page.locator(".save-state")).toContainText("读取失败");
        await title(page).fill("临时编辑");
        await page.keyboard.press("Control+s");
        await expect(button(page, "下载备份")).toBeVisible();
        await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
        expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe(
          before,
        );
      } else {
        await expect(title(page)).toHaveValue("保留原稿");
        await title(page).fill("继续编辑");
        await expect
          .poll(async () => (await saved(page)).name)
          .toBe("继续编辑");
      }
    },
  );
}

test("visibility change flushes edits before a mobile tab can be discarded", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await title(page).waitFor({ state: "attached" });
  const name = await page.evaluate((k) => {
    const field = document.querySelector<HTMLInputElement>(".document-name")!;
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(field, "切到后台");
    field.dispatchEvent(new Event("input", { bubbles: true }));
    Object.defineProperty(document, "hidden", {
      value: true,
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    return JSON.parse(localStorage.getItem(k)!).items[0].doc.name;
  }, key);
  expect(name).toBe("切到后台");
});

test("canvas undo survives autosave, backup, mode switches and redo", async ({
  page,
}) => {
  await page.goto("/");
  await tab(page, "自由模式");
  const count = async () =>
    (await saved(page)).freeform.pages[0].canvas.objects.length;
  const original = await count();
  await button(page, "插入邮箱图标").click();
  await expect.poll(count).toBe(original + 1);
  await button(page, "自由模式撤销").click();
  await expect.poll(count).toBe(original);
  await expect(button(page, "自由模式重做")).toBeEnabled();
  const download = page.waitForEvent("download");
  await button(page, "可编辑备份").click();
  const stream = await (await download).createReadStream();
  let content = "";
  stream.setEncoding("utf8");
  for await (const chunk of stream) content += chunk;
  expect(JSON.parse(content).freeform.pages[0].canvas.objects.length).toBe(
    original,
  );
  await tab(page, "简单编辑");
  await tab(page, "自由模式");
  await button(page, "自由模式重做").click();
  await expect.poll(count).toBe(original + 1);
  await page.reload();
  await expect(
    page.locator(".paper-workspace .free-layer-foreground svg").first(),
  ).toBeVisible();
  expect(await count()).toBe(original + 1);
});

test("adding a page and leaving before the canvas loads preserves it", async ({
  page,
}) => {
  await page.goto("/");
  await tab(page, "自由模式");
  const add = button(page, "新增自由页");
  await expect(add).toBeEnabled();
  await add.evaluate((el) => {
    (el as HTMLButtonElement).click();
    document.querySelector<HTMLElement>("[role=tab]")!.click();
  });
  await expect(page.getByRole("tab", { name: "简单编辑" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect
    .poll(async () => (await saved(page)).freeform.pages.length)
    .toBe(2);
  await page.reload();
  await expect(page.locator(".paper-workspace .page-frame")).toHaveCount(2);
});

test("CSS undo never changes the underlying resume, Ctrl+Y redoes text edits", async ({
  page,
}) => {
  await page.goto("/");
  await title(page).fill("保留文件名");
  await button(page, "自定义 CSS").click();
  const css = page.getByLabel("CSS 样式");
  await css.press("x");
  await expect(css).toHaveValue("x");
  await css.press("Control+z");
  await expect(title(page)).toHaveValue("保留文件名");
  await expect(css).toHaveValue("");
  await css.press("Escape");
  await expect(css).not.toBeVisible();
  await tab(page, "Markdown");
  const input = page.getByLabel("Markdown 简历内容");
  await input.fill("# 需要重做");
  await input.press("Control+z");
  await expect(input).not.toHaveValue("# 需要重做");
  await input.press("Control+y");
  await expect(input).toHaveValue("# 需要重做");
});

test("a print error restores overlays and temporary links even without afterprint", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("diyjobresume.pdfDestination.seen", "1");
    window.print = () => {
      window.dispatchEvent(new Event("beforeprint"));
      throw new Error("print interrupted");
    };
  });
  await page.goto("/");
  await tab(page, "Markdown");
  await page.getByLabel("Markdown 简历内容").fill("# 演示\nme@example.org");
  await page.evaluate(() => {
    const overlay = document.createElement("aside");
    overlay.id = "test-overlay";
    overlay.innerText = "保留";
    document.body.appendChild(overlay);
  });
  await page.locator(".app-header button.primary").click();
  await expect(page.getByRole("dialog")).toContainText("PDF-PRINT");
  await expect(page.locator("#test-overlay")).toBeVisible();
  await expect(page.locator(".paper-workspace a[href^='mailto:']")).toHaveCount(
    0,
  );
});

test("resetting a workshop draft needs confirmation and cancel keeps the edits", async ({
  page,
}) => {
  await page.goto("/");
  await tab(page, "模板制造");
  const name = page.getByLabel("模板名称", { exact: true });
  await name.fill("未发布的模板");
  page.once("dialog", async (d) => {
    await d.dismiss();
  });
  await button(page, "新建模板").click();
  await expect(name).toHaveValue("未发布的模板");
  await page.reload();
  await tab(page, "模板制造");
  await expect(name).toHaveValue("未发布的模板");
  page.once("dialog", async (d) => {
    await d.accept();
  });
  await button(page, "新建模板").click();
  await name.fill("确认新建");
  await name.press("Control+s");
  // Read immediately behind the shortcut's queued write, without waiting for autosave.
  const savedName = await page.evaluate(() =>
    navigator.locks.request(
      "diyjobresume.templates.v1",
      () =>
        JSON.parse(localStorage.getItem("diyjobresume.template-draft.v1")!)
          .name,
    ),
  );
  expect(savedName).toBe("确认新建");
  await page.reload();
  await tab(page, "模板制造");
  await expect(name).toHaveValue("确认新建");
});

test("opening a damaged template draft never replaces the saved bytes", async ({
  page,
}) => {
  await page.goto("/");
  const draft = "diyjobresume.template-draft.v1";
  await page.evaluate((k) => localStorage.setItem(k, "{partial"), draft);
  await tab(page, "模板制造");
  const name = page.getByLabel("模板名称", { exact: true });
  await name.fill("另存一份");
  await name.press("Control+s");
  await button(page, "另存为新模板").click();
  await expect(button(page, "编辑模板 另存一份")).toBeVisible();
  expect(await page.evaluate((k) => localStorage.getItem(k), draft)).toBe(
    "{partial",
  );
});

test("a missing page stops export before the browser gets a partial document", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("diyjobresume.pdfDestination.seen", "1");
    window.print = () => {
      document.body.dataset.printed = "yes";
      window.dispatchEvent(new Event("afterprint"));
    };
  });
  await page.goto("/");
  await tab(page, "Markdown");
  await page
    .getByLabel("Markdown 简历内容")
    .fill("经历\n".repeat(80) + "最后一段");
  const papers = page.locator(".paper-workspace .resume-paper");
  await expect(papers.nth(1)).toBeAttached();
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await papers
    .last()
    .evaluate((el) => el.classList.replace("resume-paper", "incomplete-sheet"));
  await page.locator(".app-header button.primary").click();
  await expect(page.getByRole("dialog")).toContainText("PDF-LAYOUT");
  await expect(page.locator("body")).not.toHaveAttribute("data-printed", "yes");
  await page
    .locator(".incomplete-sheet")
    .evaluate((el) => el.classList.replace("incomplete-sheet", "resume-paper"));
  await button(page, "重新导出").click();
  await expect(page.locator("body")).toHaveAttribute("data-printed", "yes");
});

test("an interrupted print without afterprint releases staged pages and title on return to editing", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("diyjobresume.pdfDestination.seen", "1");
    window.print = () => {
      window.dispatchEvent(new Event("beforeprint"));
      document.body.dataset.printed = "yes";
    };
  });
  await page.goto("/");
  const original = await page.title();
  await tab(page, "自由模式");
  await page.locator(".free-canvas-host").waitFor();
  await page.locator(".app-header button.primary").click();
  await expect(page.locator("body")).toHaveAttribute("data-printed", "yes");
  await expect(page.locator(".free-print article").first()).toBeAttached();
  await title(page).click();
  await expect(page).toHaveTitle(original);
  await expect(page.locator(".free-print article")).toHaveCount(0);
  await expect(button(page, "本页 PNG")).toBeEnabled();
});
