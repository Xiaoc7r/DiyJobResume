import { test, expect } from "@playwright/test";
import path from "node:path";
const read = async (page: import("@playwright/test").Page) => {
  await expect(page.getByRole("status").first()).toContainText("已保存");
  return page.evaluate(() => {
    const lib = JSON.parse(localStorage.getItem("diyjobresume.docs.v1")!);
    return lib.items.find((x: any) => x.id === lib.activeId).doc;
  });
};
test("pagehide flushes the last template edit and separates work in progress", async ({
  page,
}) => {
  await page.goto("/");
  const open = page.getByRole("tab", { name: "模板制造", exact: true });
  const name = page.getByLabel("模板名称", { exact: true });
  await open.click();
  await name.fill("已发布");
  await page.getByRole("button", { name: "保存模板", exact: true }).click();
  const edit = page.getByRole("button", {
    name: "编辑模板 已发布",
    exact: true,
  });
  await expect(edit).toBeVisible();
  await open.click();
  await name.fill("未发布草稿");
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("diyjobresume.template-draft.v1")!)
          .name,
    ),
  ).toBe("未发布草稿");
  const simple = page.getByRole("tab", { name: "简单编辑", exact: true });
  await simple.click();
  await edit.click();
  await name.fill("旧模板修改中");
  await simple.click();
  await open.click();
  await expect(name).toHaveValue("未发布草稿");
  await simple.click();
  await edit.click();
  await expect(name).toHaveValue("旧模板修改中");
});
test("template workshop edits bright regions live and applies only heading and header styles", async ({
  page,
}) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const original = await read(page);
  await page.getByRole("tab", { name: "模板制造", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "保存模板", exact: true }),
  ).toBeEnabled();
  await expect(page.locator(".maker-bar")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "预览模板", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText("常用图标", { exact: true })).toHaveCount(0);
  await expect(page.getByText("文字与板块", { exact: true })).toHaveCount(0);
  await expect(page.getByText("当前纸张", { exact: true })).toHaveCount(0);
  await expect(page.locator(".maker-zone-outline")).toHaveCount(5);
  for (const row of await page.locator(".free-source-paper .row-section").all())
    await expect(row).toHaveCSS("color", "rgb(0, 0, 0)");
  const alignment = await page
    .locator(".free-page-frame")
    .evaluate((frame) => ({
      frame: frame.getBoundingClientRect().width,
      paper: frame.querySelector(".resume-paper")!.getBoundingClientRect()
        .width,
    }));
  expect(Math.abs(alignment.frame - alignment.paper)).toBeLessThan(1);
  await expect(page.locator(".free-source-paper .row-header").last()).toHaveCSS(
    "text-align",
    "center",
  );
  await page.getByRole("button", { name: "分隔线", exact: true }).click();
  await expect(
    page.locator(".free-source-paper .template-region-art.region-section svg"),
  ).toHaveCount(3);
  await page.getByLabel("板块标题区高度", { exact: true }).fill("45");
  await expect
    .poll(() =>
      page
        .locator(".maker-zone-outline")
        .nth(1)
        .getAttribute("height")
        .then((value) => Math.abs(Number(value) - 45)),
    )
    .toBeLessThan(0.03);
  await page.getByRole("button", { name: "自由模式撤销", exact: true }).click();
  await expect(page.getByLabel("板块标题区高度", { exact: true })).toHaveValue(
    "30",
  );
  await page.getByRole("button", { name: /^画布元素/ }).click();
  await page.locator(".free-object-name").first().click();
  await page.getByLabel("元素 X 位置", { exact: true }).fill("10");
  await expect(page.locator(".maker-overflow-note")).toBeVisible();
  await expect(page.locator(".region-section svg").first()).toHaveCSS(
    "overflow",
    "visible",
  );
  await page.getByLabel("元素 X 位置", { exact: true }).fill("42");
  await expect(page.locator(".maker-overflow-note")).toHaveCount(0);
  await page.getByLabel("模板名称", { exact: true }).fill("实时区域模板");
  await page.getByRole("button", { name: "添加元素", exact: true }).click();
  await page.getByRole("button", { name: "上传图标", exact: true }).click();
  const upload = page.getByRole("dialog", { name: "上传图标" });
  await upload
    .getByLabel("图标文件")
    .setInputFiles(path.resolve("src/assets/company.png"));
  await upload.getByRole("button", { name: "确认添加" }).click();
  await expect(page.getByRole("button", { name: /^画布元素/ })).toContainText(
    "2",
  );
  await expect(page.locator(".free-detail-preview")).toHaveCount(0);
  await page.getByRole("combobox", { name: "模板字体" }).click();
  await page.getByRole("option", { name: "霞鹜文楷 GB", exact: true }).click();
  await page.screenshot({ path: "../regions-workshop.png" });
  await page.getByRole("button", { name: "保存模板", exact: true }).click();
  const card = page.getByRole("button", {
    name: "使用实时区域模板模板",
    exact: true,
  });
  await expect(card).toBeVisible();
  expect((await read(page)).lines).toEqual(original.lines);
  await card.click();
  const applied = await read(page);
  expect(applied.lines).toEqual(original.lines);
  expect(applied.pictures).toEqual(original.pictures);
  expect(applied.freeform).toEqual(original.freeform);
  expect(applied.settings).toEqual(original.settings);
  await expect(
    page.locator(".paper-workspace .template-region-art.region-section svg"),
  ).toHaveCount(4);
  await page.reload();
  await expect(
    page.locator(".paper-workspace .row-name .ink").first(),
  ).toHaveCSS("font-family", /LXGW WenKai GB Screen.*Noto Serif SC/);
  await expect(
    page.locator(".paper-workspace .template-region-art.region-section svg"),
  ).toHaveCount(4);
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await expect(
    page.locator(".free-source-paper .template-region-art.region-section svg"),
  ).toHaveCount(4);
  await page.getByRole("tab", { name: "简单编辑", exact: true }).click();
  await page
    .getByRole("button", { name: "编辑模板 实时区域模板", exact: true })
    .click();
  await expect(page.getByLabel("模板名称", { exact: true })).toHaveValue(
    "实时区域模板",
  );
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  await page.getByRole("tab", { name: "模板制造", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "../regions-mobile.png" });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});
test("header choices align both name and contact independently of template selection", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "拼接内容", exact: true }).click();
  await page.getByRole("button", { name: /姓名与联系方式左对齐/ }).dblclick();
  await expect
    .poll(() =>
      page
        .locator(".paper-workspace .row-header")
        .evaluateAll((rows) =>
          rows.map((el) => getComputedStyle(el).textAlign),
        ),
    )
    .toEqual(["left", "left"]);
  await page.getByRole("tab", { name: "整套模板", exact: true }).click();
  await page.getByRole("button", { name: "使用黑线模板", exact: true }).click();
  await expect
    .poll(() =>
      page
        .locator(".paper-workspace .row-header")
        .evaluateAll((rows) =>
          rows.map((el) => getComputedStyle(el).textAlign),
        ),
    )
    .toEqual(["left", "left"]);
  await page.getByRole("tab", { name: "拼接内容", exact: true }).click();
  await page.getByRole("button", { name: /姓名与联系方式居中/ }).dblclick();
  await expect
    .poll(() =>
      page
        .locator(".paper-workspace .row-header")
        .evaluateAll((rows) =>
          rows.map((el) => getComputedStyle(el).textAlign),
        ),
    )
    .toEqual(["center", "center"]);
});
test("workshop keeps custom headings visible across pages and applies their art to future sections", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  const markdown = page.getByRole("textbox", { name: /Markdown/ });
  const original = await markdown.inputValue();
  await markdown.fill(
    original + "\n\n## 奖项荣誉\n- 校级奖学金\n\n## 志愿服务\n- 社区服务",
  );
  await page.getByRole("tab", { name: "模板制造", exact: true }).click();
  const heading = (name: string) =>
    page.locator(".maker-paper .row-section").getByText(name, { exact: true });
  await expect(heading("奖项荣誉")).toHaveCount(1);
  await expect(heading("志愿服务")).toHaveCount(1);
  await page.getByLabel("板块标题区高度", { exact: true }).fill("250");
  await expect(page.locator(".maker-preview-page").first()).toBeAttached();
  await expect(heading("奖项荣誉")).toHaveCount(1);
  await expect(heading("志愿服务")).toHaveCount(1);
  await page.getByRole("button", { name: "分隔线", exact: true }).click();
  const allCopies = page.locator(".maker-paper .region-section use");
  await expect(allCopies).toHaveCount(5);
  expect(
    new Set(
      await allCopies.evaluateAll((uses) =>
        uses.map((use) => use.getAttribute("href")),
      ),
    ).size,
  ).toBe(1);
  const geometry = page.locator(".maker-art-source g[id$='-section']");
  await expect(geometry.locator("line")).toHaveCount(1);
  await page.getByRole("button", { name: "画布元素 1", exact: true }).click();
  await page.locator(".free-object-name").first().click();
  const y = page.getByLabel("元素 Y 位置", { exact: true });
  const initialY = await y.inputValue();
  await page.getByLabel("个人信息区高度", { exact: true }).fill("150");
  await page.getByRole("button", { name: "自由模式撤销", exact: true }).click();
  await page.locator(".free-object-name").first().click();
  await expect(y).toHaveValue(initialY);

  const headerScope = page.getByRole("button", {
    name: "一级标题（表头）",
    exact: true,
  });
  await headerScope.click();
  await expect(headerScope).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "添加元素", exact: true }).click();
  await page.getByRole("button", { name: "矩形", exact: true }).click();
  const range = page.getByLabel("元素使用范围", { exact: true });
  await expect(range).toHaveValue("header");
  await page.getByRole("button", { name: "复制选中元素", exact: true }).click();
  await expect(page.getByRole("button", { name: /^画布元素/ })).toContainText(
    "3",
  );
  await expect(range).toHaveValue("header");
  await range.selectOption("section");
  await expect(range).toHaveValue("section");
  await expect(allCopies).toHaveCount(5);

  await page.getByLabel("模板名称", { exact: true }).fill("通用奖项模板");
  await page.getByRole("button", { name: "保存模板", exact: true }).click();
  await page
    .getByRole("button", { name: "使用通用奖项模板模板", exact: true })
    .click();
  await expect(
    page.locator(".paper-workspace .region-section svg"),
  ).toHaveCount(6);
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  expect(await markdown.inputValue()).toContain("校级奖学金");
  await markdown.fill(
    (await markdown.inputValue()) + "\n\n## 语言能力\n- 英语",
  );
  await expect(
    page.locator(".paper-workspace .region-section svg"),
  ).toHaveCount(7);
  await expect(
    page
      .locator(".paper-workspace .row-section")
      .getByText("语言能力", { exact: true }),
  ).toHaveCount(1);
  await page.reload();
  await expect(
    page.locator(".paper-workspace .region-section svg"),
  ).toHaveCount(7);
});
test("the brush maps a stroke on a lower heading back to the shared title design", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "模板制造", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "保存模板", exact: true }),
  ).toBeEnabled();
  const target = page.locator(".maker-zone-outline").nth(2);
  const region = await target.boundingBox();
  expect(region).not.toBeNull();
  await page.getByRole("button", { name: "画笔", exact: true }).first().click();
  await page.mouse.move(region!.x + 115, region!.y + region!.height * 0.45);
  await page.mouse.down();
  await page.mouse.move(region!.x + 158, region!.y + region!.height * 0.68, {
    steps: 8,
  });
  await page.mouse.up();
  const copies = page.locator(".maker-paper .region-section use");
  await expect(copies).toHaveCount(3);
  await expect(
    page.locator(".maker-art-source g[id$='-section'] path"),
  ).toHaveCount(1);
  await expect(page.locator(".maker-overflow-note")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^画布元素/ })).toContainText(
    "1",
  );
  await page.getByRole("button", { name: "自由模式撤销", exact: true }).click();
  await expect(copies).toHaveCount(0);
  await page.getByRole("button", { name: "自由模式重做", exact: true }).click();
  await expect(copies).toHaveCount(3);
});
