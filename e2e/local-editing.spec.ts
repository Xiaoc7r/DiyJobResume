import { holdWrites } from "./holdWrites";
import { test, expect, type Page } from "@playwright/test";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const tab = (page: Page, name: string) =>
  page.getByRole("tab", { name, exact: true }).click();
const library = (page: Page) =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem("diyjobresume.docs.v1")!),
  );
async function seed(page: Page, source: string) {
  await page.goto("/");
  await tab(page, "Markdown");
  await page.locator(".markdown-editor").fill(source);
  await tab(page, "简单编辑");
}
async function openVersions(page: Page) {
  await button(page, "文件").click();
  await button(page, "历史版本").click();
  await expect(button(page, "保存当前版本")).toBeEnabled();
}
test("manual and automatic versions survive reload, restore as copies, and remain isolated", async ({
  page,
}) => {
  await seed(page, "# 第一稿\n## 教育背景");
  await expect
    .poll(async () => (await library(page)).items[0].doc.lines[0].text)
    .toBe("第一稿");
  await openVersions(page);
  await expect(page.locator(".version-list")).toContainText("自动");
  await button(page, "保存当前版本").click();
  await expect(page.locator(".version-list")).toContainText("手动");
  await button(page, "关闭历史版本").click();
  await tab(page, "Markdown");
  await page.locator(".markdown-editor").fill("# 第二稿");
  await expect
    .poll(async () => (await library(page)).items[0].doc.lines[0].text)
    .toBe("第二稿");
  await page.reload();
  await openVersions(page);
  await page.locator(".version-list button").first().click();
  await expect(page.locator("dialog pre")).toContainText("第一稿");
  const lock = await holdWrites(page);
  await button(page, "恢复为副本").click();
  await lock.waiting(1);
  await expect(page.locator("dialog")).toBeVisible();
  await expect(button(page, "恢复为副本")).toBeDisabled();
  expect((await library(page)).items).toHaveLength(1);
  await lock.release();
  await expect(page.locator("dialog")).toHaveCount(0);
  expect(
    (await library(page)).items.map(
      (i: { doc: { lines: { text: string }[] } }) => i.doc.lines[0].text,
    ),
  ).toEqual(["第一稿", "第二稿"]);
  await openVersions(page);
  await expect(page.locator(".version-list button")).toHaveCount(0);
});
test("whole library backup is atomic on bad data and quota failures", async ({
  page,
}) => {
  await seed(page, "# 备份测试");
  await expect
    .poll(async () => (await library(page)).items[0].doc.lines[0].text)
    .toBe("备份测试");
  const before = await library(page);
  await button(page, "文件").click();
  const download = page.waitForEvent("download");
  await button(page, "备份全部简历").click();
  const stream = await (await download).createReadStream();
  let source = "";
  for await (const chunk of stream) source += chunk.toString();
  const archive = JSON.parse(source);
  expect(archive.documents[0].lines[0].text).toBe("备份测试");
  const upload = (data: unknown) =>
    page.locator('input[accept=".json,.md,.txt"]').setInputFiles({
      name: "all.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
  await upload({ ...archive, documents: [...archive.documents, {}] });
  await expect(page.getByText(/第 2 份简历无法完整读取/)).toBeVisible();
  expect(await library(page)).toEqual(before);
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "diyjobresume.docs.v1") {
        Storage.prototype.setItem = write;
        throw new DOMException("full", "QuotaExceededError");
      }
      return write.call(this, key, value);
    };
  });
  await upload(archive);
  await expect(page.getByText(/空间不足，未导入/)).toBeVisible();
  expect(await library(page)).toEqual(before);
  await upload(archive);
  await expect.poll(async () => (await library(page)).items.length).toBe(2);
  expect((await library(page)).items[1]).toEqual(before.items[0]);
});
test("brush applies selected characters across surfaces immediately and undoes", async ({
  page,
}) => {
  await seed(page, "# 姓名\n左**样式**右\n[作品集](https://example.org)");
  const rows = page.locator("[data-simple]");
  await rows.nth(1).locator("strong").selectText();
  await button(page, "格式刷").click();
  const target = page.locator(".resume-paper [data-edit] a").last();
  await target.evaluate((el) => {
    const r = document.createRange();
    r.setStart(el.firstChild!, 1);
    r.setEnd(el.firstChild!, 2);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(r);
    el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  });
  await expect(rows.last().locator("a strong")).toHaveText("品");
  await expect(rows.last()).toHaveText("作品集");
  await button(page, "撤销").click();
  await expect(rows.last().locator("strong")).toHaveCount(0);
});
test("local revision previews preserve the draft until accepted", async ({
  page,
}) => {
  await seed(page, "# 原稿\n## 教育\n内容");
  const row = page.locator("[data-simple]").last();
  await row.selectText();
  const tools = page.locator(".selection-tools");
  await expect(tools).toBeVisible();
  expect((await tools.boundingBox())!.height).toBeLessThan(45);
  await button(page, "局部修改预览").click();
  await page.getByLabel("预览所选行").fill("修订内容");
  await expect(page.locator(".paper-row.ghost-row")).toHaveText("修订内容");
  await expect(row).toHaveText("内容");
  await button(page, "确认应用").click();
  await expect(row).toHaveText("修订内容");
  await button(page, "撤销").click();
  await expect(row).toHaveText("内容");
});
for (const name of ["简单编辑", "Markdown"]) {
  test(
    name + " links scroll positions both ways without stealing focus",
    async ({ page }) => {
      await seed(
        page,
        Array.from(
          { length: 150 },
          (_, i) => "经历 " + i + " 具体内容与工作职责".repeat(6),
        ).join("\n"),
      );
      await tab(page, name);
      const editor = page.locator(
          name === "Markdown" ? ".markdown-editor" : ".simple-editor",
        ),
        paper = page.locator(".paper-workspace");
      await expect(page.locator(".page-frame").nth(2)).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await editor.hover();
      await page.mouse.wheel(0, 1400);
      await expect
        .poll(() => paper.evaluate((el) => el.scrollTop))
        .toBeGreaterThan(100);
      const value = await editor.evaluate((el) => el.scrollTop);
      await paper.hover();
      await page.mouse.wheel(0, 1450);
      await expect
        .poll(() => editor.evaluate((el) => el.scrollTop))
        .toBeGreaterThan(value + 100);
    },
  );
}
test("paste carries a safe link into the rendered paper and markdown", async ({
  page,
}) => {
  await seed(page, "# 姓名\n原文");
  const row = page.locator("[data-simple]").last();
  await row.selectText();
  await row.evaluate((el) => {
    const data = new DataTransfer();
    data.setData("text/plain", "作品");
    data.setData(
      "text/html",
      '<a href="https://example.org/demo" style="font-size:55px">作品</a>',
    );
    el.dispatchEvent(
      new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: data,
      }),
    );
  });
  await expect(page.locator(".paper-workspace a")).toHaveAttribute(
    "href",
    "https://example.org/demo",
  );
  await tab(page, "Markdown");
  await expect(page.locator(".markdown-editor")).toHaveValue(
    "# 姓名\n[作品](https://example.org/demo)",
  );
});
test("short second page can be located without changing the text", async ({
  page,
}) => {
  await seed(
    page,
    Array.from({ length: 80 }, (_, i) => "经历 " + i).join("\n"),
  );
  const first = await page
    .locator(".page-frame")
    .first()
    .locator("[data-line]")
    .count();
  await tab(page, "Markdown");
  const source = Array.from({ length: first + 2 }, (_, i) => "经历 " + i).join(
    "\n",
  );
  await page.locator(".markdown-editor").fill(source);
  await page.locator(".tail-jump").click();
  await expect(
    page.locator(".page-frame").nth(1).locator("[data-line]").first(),
  ).toBeInViewport();
  await expect(page.locator(".markdown-editor")).toHaveValue(source);
});

test("automatic checkpoints stay bounded, keys are removed on startup, history stays out of backup", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "diyjobresume.agent.v1",
      JSON.stringify({
        baseUrl: "https://api.example.org",
        apiKey: "test-only",
        model: "demo",
      }),
    ),
  );
  await page.goto("/");
  await openVersions(page);
  expect(
    await page.evaluate(() => localStorage.getItem("diyjobresume.agent.v1")),
  ).not.toContain("test-only");
  for (let i = 0; i < 21; i++) {
    await button(page, "保存当前版本").click();
    await expect(button(page, "保存当前版本")).toBeEnabled();
  }
  await expect(page.locator(".version-list button")).toHaveCount(20);
  expect(JSON.stringify(await library(page))).not.toContain("test-only");
});

test("local assistant highlights changes and closes without committing the preview", async ({
  page,
}) => {
  await seed(page, "# 保留原稿\n## 项目");
  await button(page, "排版助手").click();
  await page.getByLabel("粘贴整份简历").fill("新版姓名\n教育背景\n某大学");
  await button(page, "生成排版预览").click();
  await expect(page.locator(".paper-row.ghost-row").first()).toContainText(
    "新版姓名",
  );
  await button(page, "排版助手").click();
  await expect(page.locator(".preview-banner")).toHaveCount(0);
  await expect(page.locator(".paper-row").first()).toContainText("保留原稿");
});
