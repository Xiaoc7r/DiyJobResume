import { test, expect, type Page } from "@playwright/test";

const mode = (page: Page, name: string) =>
  page.getByRole("tab", { name, exact: true });
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const source = (page: Page) =>
  page.getByRole("textbox", { name: "Markdown 简历内容", exact: true });

test("custom headings follow source edits and generated pages shrink without deleting manual pages", async ({
  page,
}) => {
  await page.goto("/");
  await mode(page, "拼接内容").click();
  await button(page, "添加自定义板块").dblclick();
  const simpleHeading = page
    .locator("[data-simple]")
    .filter({ hasText: "自定义板块" })
    .first();
  await simpleHeading.fill("技能证书");
  await page
    .locator(".paper-workspace .row-section")
    .filter({ hasText: "技能证书" })
    .fill("个人荣誉");
  await mode(page, "自由模式").click();
  await page.getByRole("button", { name: /^画布元素/ }).click();
  await button(page, "个人荣誉").click();
  await expect(page.getByLabel("原稿内容", { exact: true })).toHaveValue(
    "个人荣誉",
  );

  await mode(page, "Markdown").click();
  const short =
    "# 秦晓明\n13800000000 | resume@example.test\n## 核心技能\n- 经验概述";
  const long =
    short +
    "\n" +
    Array.from({ length: 65 }, (_, i) => "- 可编辑经历 " + (i + 1)).join("\n") +
    "\n## 开源项目\n- 项目链接";
  await source(page).fill(long);
  const papers = page.locator(".paper-workspace .resume-paper");
  await expect(papers.nth(1)).toBeVisible();
  const last = (await papers.count()) - 1;
  await mode(page, "自由模式").click();
  const jump = page.getByLabel("当前自由页", { exact: true });
  await jump.selectOption(String(last));
  await page.getByRole("button", { name: /^画布元素/ }).click();
  await expect(button(page, "开源项目")).toBeVisible();
  await button(page, "开源项目").click();
  await expect(page.getByLabel("原稿内容", { exact: true })).toHaveValue(
    "开源项目",
  );
  await mode(page, "Markdown").click();
  await mode(page, "自由模式").click();
  await expect(jump).toHaveValue(String(last));

  await mode(page, "Markdown").click();
  await source(page).fill(short);
  await expect(papers).toHaveCount(1);
  await mode(page, "自由模式").click();
  await expect(jump).toHaveCount(0);
  await button(page, "新增自由页").click();
  await expect(jump).toHaveValue("1");
  await mode(page, "Markdown").click();
  await expect(papers).toHaveCount(2);
  await page.reload();
  await expect(papers).toHaveCount(2);
  await mode(page, "自由模式").click();
  await button(page, "下一页").click();
  await expect(jump).toHaveValue("1");
  await button(page, "删除本页").click();
  await button(page, "确认删除").click();
  await mode(page, "Markdown").click();
  await expect(papers).toHaveCount(1);
});

test("free PDF keeps source pages beyond the editable canvas limit", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("diyjobresume.pdfDestination.seen", "1");
    window.print = () => {
      const papers = document.querySelectorAll(".free-print .resume-paper");
      document.body.dataset.printCount = String(papers.length);
      document.body.dataset.last = papers[papers.length - 1]?.textContent ?? "";
      window.dispatchEvent(new Event("afterprint"));
    };
  });
  await page.goto("/");
  await mode(page, "自由模式").click();
  await expect(page.locator(".free-canvas-host")).toBeVisible();
  await mode(page, "Markdown").click();
  await source(page).fill("经历\n".repeat(1150) + "结束标记");
  const papers = page.locator(".paper-workspace .resume-paper");
  await expect(papers.nth(20)).toBeAttached();
  const count = await papers.count();
  await mode(page, "自由模式").click();
  await expect(page.locator(".free-canvas-host")).toBeVisible();
  await page
    .locator(".app-header")
    .getByRole("button", { name: "导出 PDF" })
    .click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-print-count",
    String(count),
  );
  await expect(page.locator("body")).toHaveAttribute("data-last", /结束标记/);
});

test("the header format aligns both left edges and workshop text styles apply on save without leaking", async ({
  page,
}) => {
  await page.goto("/");
  await mode(page, "拼接内容").click();
  await expect(
    page.getByRole("heading", { name: "第一标题 · 表头" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "第二标题 · 板块" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /姓名与联系方式左对齐/ }).dblclick();
  await expect
    .poll(async () => {
      const edges = await page
        .locator(".paper-workspace .row-header .ink")
        .evaluateAll((nodes) =>
          nodes.slice(0, 2).map((node) => node.getBoundingClientRect().left),
        );
      return edges.length === 2 ? Math.abs(edges[1] - edges[0]) : Infinity;
    })
    .toBeLessThan(0.6);

  const section = page.locator(".paper-workspace .row-section").first();
  const baseSize = await section.evaluate(
    (node) => getComputedStyle(node).fontSize,
  );
  await button(page, "自己设计模板").click();
  await button(page, "保存模板").waitFor();
  await page
    .getByRole("button", { name: /编辑模板文字：手机号码/ })
    .first()
    .press("Enter");
  await page
    .getByRole("region", { name: "联系方式样式" })
    .getByLabel("字号", { exact: true })
    .fill("12");
  await page.getByLabel("板块标题区高度", { exact: true }).fill("46");
  const example = page
    .locator(".maker-paper [data-maker-row]")
    .filter({ hasText: "教育背景" })
    .first();
  await example.scrollIntoViewIfNeeded();
  const rect = await example.boundingBox();
  expect(rect).not.toBeNull();
  await page.mouse.click(rect!.x + 20, rect!.y + rect!.height / 2);
  const inspector = page.getByRole("region", {
    name: "板块标题样式",
    exact: true,
  });
  await expect(inspector).toBeVisible();
  await inspector.getByLabel("模板示例文字").fill("预览学业信息");
  await inspector.getByLabel("字号", { exact: true }).fill("27");
  await inspector.getByLabel("上方留白", { exact: true }).fill("4");
  await expect(page.locator(".maker-paper .row-section").first()).toContainText(
    "预览学业信息",
  );
  await page.getByLabel("模板名称", { exact: true }).fill("青空手稿");
  await button(page, "保存模板").click();
  await expect(
    page.getByText("已新建「青空手稿」", { exact: true }),
  ).toBeVisible();
  await expect(button(page, "使用青空手稿模板")).toHaveClass(/active/);
  await expect(section).toHaveText("教育背景");
  await expect(section).toHaveCSS("font-size", "27px");
  await expect(section).toHaveCSS("padding-top", "4px");
  const contact = page
    .locator(".paper-workspace .row-header:not(.row-name)")
    .first();
  await expect(contact).toHaveCSS("font-size", "12px");
  await mode(page, "自由模式").click();
  await page.getByRole("button", { name: /^画布元素/ }).click();
  await button(page, "教育背景").click();
  await page.getByLabel("原稿字号", { exact: true }).fill("25");
  await mode(page, "简单编辑").click();
  await expect(section).toHaveCSS("font-size", "25px");
  await button(page, "使用炒肉多经典模板").click();
  await expect(section).toHaveCSS("font-size", baseSize);
  await expect(contact).toHaveCSS("font-size", "14px");
  await button(page, "使用青空手稿模板").click();
  await expect(section).toHaveCSS("font-size", "25px");
  await page.reload();
  await expect(section).toHaveCSS("font-size", "25px");
  await expect(contact).toHaveCSS("font-size", "12px");
});
