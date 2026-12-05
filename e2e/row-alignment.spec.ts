import { test, expect, type Locator } from "@playwright/test";

async function selectText(row: Locator) {
  await row.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    el.focus({ preventScroll: true });
    const selection = getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
  });
}

test("line alignment persists through Markdown edits, templates, undo, reload and print", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  const md = page.getByLabel("Markdown 简历内容");
  await md.fill(
    "# 我的姓名\n手机 | 邮件\n\n## 工作经历\n### 公司 | 2025\n正文一\n正文二\n正文三",
  );
  const tools = page.getByRole("toolbar", { name: "选中文字格式" });
  const setAlignment = async (label: string) => {
    await tools.getByRole("button", { name: "行对齐", exact: true }).click();
    await tools.getByRole("button", { name: label, exact: true }).click();
  };
  await md.evaluate((el: HTMLTextAreaElement) => {
    el.focus();
    el.setSelectionRange(2, 5);
    el.dispatchEvent(new Event("select", { bubbles: true }));
  });
  await setAlignment("左对齐");
  const paper = page.locator(".paper-workspace .resume-paper");
  await expect(paper.locator(".row-name")).toHaveCSS("text-align", "left");
  await expect(paper.locator(".row-contact")).toHaveCSS("text-align", "center");
  const gap = await paper.evaluate((el) => {
    const name = el.querySelector(".row-name .ink")!;
    const range = document.createRange();
    range.selectNodeContents(name);
    const crest = el.querySelector('.floating-picture:has(img[alt="校徽"])')!;
    return (
      range.getBoundingClientRect().left - crest.getBoundingClientRect().right
    );
  });
  expect(gap).toBeGreaterThan(0);

  await page.getByRole("tab", { name: "简单编辑", exact: true }).click();
  await page.getByRole("button", { name: "使用紫图模板", exact: true }).click();
  const rowSection = paper.locator(".row-section");
  await selectText(rowSection);
  await setAlignment("居中");
  const centerOffset = await rowSection.evaluate((row) => {
    const full = row.getBoundingClientRect();
    const text = row.querySelector(".ink")!.getBoundingClientRect();
    return Math.abs(text.left + text.width / 2 - full.left - full.width / 2);
  });
  expect(centerOffset).toBeLessThan(2);

  await selectText(paper.locator(".row-entry"));
  await setAlignment("右对齐");
  await expect(paper.locator(".entry-cell")).toHaveCount(2);
  for (const cell of await paper.locator(".entry-cell").all())
    await expect(cell).toHaveCSS("text-align", "right");
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(paper.locator(".row-entry")).not.toHaveAttribute(
    "data-line-align",
    "right",
  );
  await page.getByRole("button", { name: "重做", exact: true }).click();
  await expect(paper.locator(".row-entry")).toHaveAttribute(
    "data-line-align",
    "right",
  );

  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  await md.fill((await md.inputValue()).replace("我的姓名", "我的姓名修订"));
  await expect(paper.locator(".row-name")).toHaveText("我的姓名修订");
  await expect(paper.locator(".row-name")).toHaveCSS("text-align", "left");
  await md.evaluate((el: HTMLTextAreaElement) => {
    el.focus();
    el.setSelectionRange(
      el.value.indexOf("正文一"),
      el.value.indexOf("正文三"),
    );
    el.dispatchEvent(new Event("select", { bubbles: true }));
  });
  await setAlignment("居中");
  await expect(
    paper.getByText("正文一", { exact: true }).locator(".."),
  ).toHaveCSS("text-align", "center");
  await expect(
    paper.getByText("正文二", { exact: true }).locator(".."),
  ).toHaveCSS("text-align", "center");
  await expect(
    paper.getByText("正文三", { exact: true }).locator(".."),
  ).toHaveCSS("text-align", "justify");
  await expect(page.getByRole("status").first()).toContainText("已保存");
  await page.reload();
  await expect(paper.locator(".row-name")).toHaveCSS("text-align", "left");
  await page.emulateMedia({ media: "print" });
  await expect(paper.locator(".row-entry")).toHaveCSS("text-align", "right");
  await page.emulateMedia({ media: "screen" });
  await selectText(paper.locator(".row-name"));
  await setAlignment("跟随版式");
  await expect(paper.locator(".row-name")).toHaveCSS("text-align", "center");
});

test("new documents default to justified body text and show the spacing labels", async ({
  page,
}) => {
  await page.goto("/");
  const toggle = page.getByRole("button", {
    name: "正文两端对齐",
    exact: true,
  });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "间距与字号", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "间距与字号", exact: true });
  for (const label of [
    "一级标题（表头）",
    "二级标题（板块）",
    "三级标题",
    "无序列表",
    "有序列表",
  ])
    await expect(dialog.getByText(label, { exact: true })).toBeVisible();
});
