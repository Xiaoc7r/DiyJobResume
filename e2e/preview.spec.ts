import { test, expect } from "@playwright/test";

test("large previews remain scrollable and free mode shares zoom with an unobstructed detail view", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const zoom = () => page.getByLabel("预览缩放", { exact: true });
  await zoom().fill("180");
  const checkEdges = async (scrollSelector: string, paperSelector: string) => {
    const result = await page
      .locator(scrollSelector)
      .evaluate((area, selector) => {
        const paper = area.querySelector(selector)!;
        area.scrollLeft = 0;
        const left =
          paper.getBoundingClientRect().left -
          area.getBoundingClientRect().left;
        area.scrollLeft = area.scrollWidth;
        const right =
          area.getBoundingClientRect().right -
          paper.getBoundingClientRect().right;
        return { left, right, overflow: area.scrollWidth > area.clientWidth };
      }, paperSelector);
    expect(result.overflow).toBe(true);
    expect(result.left).toBeGreaterThanOrEqual(0);
    expect(result.right).toBeGreaterThanOrEqual(0);
  };
  await checkEdges(".paper-workspace", ".page-frame");
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await expect(zoom()).toHaveValue("180");
  await checkEdges(".free-canvas-scroll", ".free-page-frame");
  await zoom().fill("100");
  await page.getByRole("button", { name: /^画布元素/ }).click();
  const decoration = page
    .locator(".free-object-name")
    .filter({ hasText: "标题色带" })
    .first();
  await decoration.click();
  await expect(page.locator(".free-detail-viewport svg image")).toHaveCount(4);
  await expect(
    page.locator(
      ".free-detail-viewport canvas, .free-detail-viewport .moveable-control-box",
    ),
  ).toHaveCount(0);
  // The supplied example decorations start locked; unlock the selected item before moving it.
  await page
    .getByRole("button", { name: "解锁元素", exact: true })
    .first()
    .click();
  const before = await page
    .locator(".free-detail-viewport > div")
    .getAttribute("style");
  // Keyboard movement uses the same live transform path as dragging.
  await decoration.press("ArrowRight");
  await expect
    .poll(() =>
      page.locator(".free-detail-viewport > div").getAttribute("style"),
    )
    .not.toBe(before);
  await page.screenshot({ path: "../preview-desktop.png" });
  await zoom().fill("135");
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  await expect(zoom()).toHaveValue("135");
  await page.getByRole("tab", { name: "简单编辑", exact: true }).click();
  await expect(zoom()).toHaveValue("135");
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await expect(zoom()).toHaveValue("135");
  await page.setViewportSize({ width: 768, height: 900 });
  await expect(zoom()).toBeVisible();
  await checkEdges(".free-canvas-scroll", ".free-page-frame");
  await page.screenshot({ path: "../preview-tablet.png" });
  expect(errors).toEqual([]);
});

test("template paint appears in the detail preview and accepts precise edits", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "使用青峰模板", exact: true }).click();
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await page.getByRole("button", { name: /^画布元素/ }).click();
  await page
    .locator(".free-art-name")
    .filter({
      hasText: "教育背景 · 分隔线",
    })
    .click();
  const viewport = page.locator(".free-detail-viewport");
  await expect(viewport.locator("linearGradient")).toHaveCount(4);
  await expect
    .poll(async () => Number(await viewport.getAttribute("data-scale")))
    .toBeLessThan(1);
  await expect(viewport.locator(".detail-source")).toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)",
  );
  await page.getByLabel("局部预览倍率").selectOption("3");
  await expect(viewport).toHaveAttribute("data-scale", "3");
  const x = page.getByLabel("元素 X 位置", { exact: true });
  const original = await x.inputValue();
  await x.fill("44.25");
  await x.press("Escape");
  await expect(x).toHaveValue(original);
  await x.fill("44.25");
  await x.press("Enter");
  await expect(x).toHaveValue("44.25");
  await page.getByRole("tab", { name: "简单编辑", exact: true }).click();
  await expect(
    page.locator(".paper-workspace .free-layer-background linearGradient"),
  ).toHaveCount(4);
});
