import { test, expect } from "@playwright/test";

test("document feedback floats, dismisses and expires without shifting the editor", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "使用白板模板", exact: true }).click();
  await expect(page.getByLabel("简历名称")).toHaveValue("空白简历");
  const toast = page.locator(".editor-toast");
  await expect(toast).toContainText("已新建");
  const toastBox = (await toast.boundingBox())!;
  const saveBox = (await page.locator(".save-state").boundingBox())!;
  expect(toastBox.y + toastBox.height / 2).toBeCloseTo(
    saveBox.y + saveBox.height / 2,
    0,
  );
  await expect(toast).toHaveCSS("border-radius", "0px");
  const lightToast = await toast.evaluate(
    (el) => getComputedStyle(el).backgroundColor,
  );
  const viewport = page.locator(".paper-workspace");
  const before = await viewport.boundingBox();
  await toast.getByRole("button", { name: "关闭提示" }).click();
  await expect(toast).toHaveCount(0);
  expect(await viewport.boundingBox()).toEqual(before);

  await page.getByRole("button", { name: "夜间模式", exact: true }).click();
  const menu = page.getByTitle("切换 / 新建 / 删除简历");
  await expect(menu).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await menu.hover();
  await expect(menu).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await menu.click();
  await page
    .locator(".doc-menu")
    .getByRole("menuitemradio", { name: /炒肉多示例简历QAQ/ })
    .click();
  await menu.click();
  await page
    .locator(".doc-menu")
    .getByRole("button", { name: "删除", exact: true })
    .click();
  const confirm = page
    .locator(".doc-menu")
    .getByRole("button", { name: "确定删除？", exact: true });
  await page.mouse.move(0, 0);
  await expect(confirm).toHaveCSS("background-color", "rgb(164, 69, 51)");
  await confirm.hover();
  await expect(confirm).toHaveCSS("background-color", "rgb(143, 55, 40)");
  await expect(confirm).toHaveCSS("color", "rgb(255, 255, 255)");
  await confirm.click();
  await expect(toast).toContainText("已删除「炒肉多示例简历QAQ」");
  await expect(toast).not.toHaveCSS("background-color", lightToast);
  await expect(toast).toHaveCSS("animation-duration", "3s");
  await expect(page.locator(".notice, .free-message")).toHaveCount(0);
  await expect(toast).toHaveCount(0, { timeout: 5000 });
  expect(await viewport.boundingBox()).toEqual(before);
});

test("free canvas selection is translucent and the detail viewport pans independently", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await page.getByRole("button", { name: "插入邮箱图标", exact: true }).click();
  const frame = page.locator(".free-selection-frame polygon");
  await expect(frame).toHaveAttribute("points", /[0-9]/);
  await expect(frame).toHaveCSS("fill", "rgba(184, 117, 89, 0.12)");
  const viewport = page.getByRole("group", { name: "拖动查看局部预览" });
  await page.getByLabel("局部预览倍率").selectOption("4");
  await expect(viewport).toHaveCSS("cursor", "grab");
  await expect(viewport.locator(".free-selection-frame")).toHaveCount(0);
  const sheet = viewport.locator(":scope > div");
  const transform = await sheet.evaluate((node) => node.style.transform);
  const coordinate = page.getByLabel("元素 X 位置", { exact: true });
  const x = await coordinate.inputValue();
  const box = (await viewport.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(viewport).toHaveCSS("cursor", "grabbing");
  await page.mouse.move(box.x - 25, box.y + box.height / 2 + 18, { steps: 8 });
  await page.mouse.up();
  await expect(viewport).toHaveCSS("cursor", "grab");
  await expect
    .poll(() => sheet.evaluate((node) => node.style.transform))
    .not.toBe(transform);
  await expect(coordinate).toHaveValue(x);
  const moved = await sheet.evaluate((node) => node.style.transform);
  await viewport.focus();
  await page.keyboard.press("ArrowLeft");
  await expect
    .poll(() => sheet.evaluate((node) => node.style.transform))
    .not.toBe(moved);
  await expect(coordinate).toHaveValue(x);
});

test("template workshop has its own loader, selectable samples and an uninterrupted object drag", async ({
  page,
}) => {
  let release: () => void = () => {};
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/assets\/TemplateMaker-[^/]+\.js$/, async (route) => {
    await wait;
    await route.continue();
  });
  await page.goto("/");
  await page.getByRole("tab", { name: "模板制造", exact: true }).click();
  try {
    const loading = page.getByRole("status", { name: "加载模板制造" });
    await expect(loading).toContainText("模板制造");
    await expect(
      page.getByRole("status", { name: "加载自由模式" }),
    ).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.getByRole("button", { name: "保存模板" })).toBeEnabled();
  await page.getByLabel("预览缩放", { exact: true }).fill("100");
  const sample = page.locator(".maker-paper");
  await expect(sample.locator("[contenteditable=true]")).toHaveCount(0);
  const heading = (await sample.locator(".row-name .ink").boundingBox())!;
  await page.mouse.move(
    heading.x + heading.width / 2,
    heading.y + heading.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    heading.x + heading.width / 2 + 45,
    heading.y + heading.height / 2,
    { steps: 5 },
  );
  await page.mouse.up();
  expect(await page.evaluate(() => getSelection()?.toString())).toBe("");
  await expect(page.getByRole("region", { name: "姓名样式" })).toBeVisible();
  await expect(
    sample.locator(
      ".paper-row.selected, .paper-row.flash-row, [contenteditable=true]",
    ),
  ).toHaveCount(0);

  await page.getByRole("checkbox", { name: "吸附" }).uncheck();
  await page.getByRole("button", { name: "矩形", exact: true }).click();
  const x = page.getByLabel("元素 X 位置", { exact: true });
  const y = page.getByLabel("元素 Y 位置", { exact: true });
  await x.fill("180");
  await y.fill("160");
  const canvas = page.locator(".free-canvas-host");
  const frame = canvas.locator(".free-selection-frame polygon");
  await expect(frame).toHaveCSS("fill", "rgba(184, 117, 89, 0.12)");
  const points = await frame.getAttribute("points");
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + 180, box.y + 160);
  await page.mouse.down();
  await page.mouse.move(box.x - 25, box.y + 210, { steps: 10 });
  await expect(frame).toHaveAttribute("points", /[0-9]/);
  await expect.poll(() => frame.getAttribute("points")).not.toBe(points);
  await expect(page.locator(".free-loading-state")).toHaveCount(0);
  await page.mouse.move(box.x + 245, box.y + 245, { steps: 12 });
  await page.mouse.up();
  await expect
    .poll(async () => Number(await x.inputValue()))
    .toBeCloseTo(245, 0);
  await expect
    .poll(async () => Number(await y.inputValue()))
    .toBeCloseTo(245, 0);
  await expect(frame).toHaveAttribute("points", /[0-9]/);
});
