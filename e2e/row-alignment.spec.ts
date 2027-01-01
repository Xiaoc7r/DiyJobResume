import { withCrest } from "./crestFixture";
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
  await withCrest(page);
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
  await expect(dialog.locator(".type-row strong")).toHaveText([
    "一级标题（表头）",
    "二级标题（板块）",
    "简历正文",
    "无序列表",
    "有序列表",
    "三级标题",
    "四级标题",
    "五级标题",
    "六级标题",
  ]);
});

test("selection toolbar shares a menu for headings and lists and exposes spacing in both source modes", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  const md = page.getByLabel("Markdown 简历内容");
  await md.fill("# 姓名\n\n## 工作经历\n第一项\n第二项");
  await md.evaluate((el: HTMLTextAreaElement) => {
    el.setSelectionRange(el.value.indexOf("第一项"), el.value.length);
    el.dispatchEvent(new Event("select", { bubbles: true }));
  });
  const tools = page.getByRole("toolbar", { name: "选中文字格式" });
  const type = tools.getByRole("button", { name: "文本类型" });
  await type.click();
  await tools.getByRole("button", { name: "有序列表", exact: true }).click();
  await expect(md).toHaveValue(/1\. 第一项\n2\. 第二项$/);
  await page.getByRole("tab", { name: "简单编辑", exact: true }).click();
  await selectText(page.locator("[data-simple]").filter({ hasText: "第一项" }));
  await expect(type).toHaveText("有序列表");
  await type.click();
  const ordered = tools.getByRole("button", { name: "有序列表", exact: true });
  await expect(ordered).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(type).toBeFocused();
  await expect(type).toHaveAttribute("aria-expanded", "false");
  await type.press("Enter");
  await tools.getByRole("button", { name: "无序列表", exact: true }).click();
  await expect(page.locator(".paper-workspace .row-bullet")).toHaveText(
    "第一项",
  );
  await selectText(page.locator("[data-simple]").filter({ hasText: "第一项" }));
  await tools.getByRole("button", { name: "左右布局" }).click();
  await expect(tools.getByRole("button", { name: "普通段落" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await tools.getByRole("button", { name: "间距与字号" }).click();
  await expect(page.getByRole("dialog", { name: "间距与字号" })).toBeVisible();
});
