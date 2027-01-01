import { test, expect, type Locator } from "@playwright/test";

test("source toolbars match workshop spacing with icon-sized color chips", async ({
  page,
}) => {
  await page.goto("/");
  const box = async (locator: Locator) => (await locator.boundingBox())!;
  await page.getByRole("tab", { name: "模板制造", exact: true }).click();
  const workshop = page.getByRole("toolbar", { name: "自由画布工具" });
  const undo = workshop.getByRole("button", {
    name: "自由模式撤销",
    exact: true,
  });
  await expect(undo).toBeVisible();
  const reference = await box(undo);
  const referenceGlyph = await box(undo.locator("svg"));
  const next = await box(
    workshop.getByRole("button", { name: "自由模式重做", exact: true }),
  );
  const gap = next.x - reference.x - reference.width;
  const divider = await box(workshop.locator(":scope > i").nth(1));
  const beforeDivider = divider.x - next.x - next.width;
  const afterDivider =
    (await box(workshop.getByRole("button", { name: "复制选中元素" }))).x -
    divider.x -
    divider.width;
  const snap = await box(workshop.locator(".free-check").first());
  const grid = await box(workshop.locator(".free-check").nth(1));
  const fieldGap = grid.x - snap.x - snap.width;

  for (const mode of ["简单编辑", "Markdown"]) {
    await page.getByRole("tab", { name: mode, exact: true }).click();
    const toolbar = page.getByRole("toolbar", { name: "简历工具" });
    const first = await box(
      toolbar.getByRole("button", { name: "撤销", exact: true }),
    );
    const second = await box(
      toolbar.getByRole("button", { name: "重做", exact: true }),
    );
    const brush = await box(
      toolbar.getByRole("button", { name: "格式刷", exact: true }),
    );
    const rule = await box(toolbar.locator(".source-edit-actions > i").nth(1));
    const upload = await box(
      toolbar.getByRole("button", { name: "上传证件照", exact: true }),
    );
    expect(first.width).toBe(reference.width);
    expect(second.x - first.x - first.width).toBeCloseTo(gap);
    expect(brush.width).toBe(first.width);
    expect(brush.x - second.x - second.width).toBeCloseTo(gap);
    expect(rule.x - brush.x - brush.width).toBeCloseTo(beforeDivider);
    expect(upload.x - rule.x - rule.width).toBeCloseTo(afterDivider);

    const theme = toolbar.getByRole("button", { name: "主题颜色" });
    const body = toolbar.getByRole("button", { name: "正文颜色" });
    const themeBox = await box(theme);
    expect((await box(body)).x - themeBox.x - themeBox.width).toBeCloseTo(gap);
    for (const color of [theme, body]) {
      const chip = await box(color.locator(".color-chip"));
      expect(chip.width).toBe(referenceGlyph.width);
      expect(chip.height).toBe(referenceGlyph.height);
    }
    const controls = await Promise.all([
      ...(await toolbar.getByRole("group").all()).map(box),
      box(toolbar.getByRole("combobox", { name: "简历字体" })),
    ]);
    for (let i = 1; i < controls.length; i += 1) {
      expect(
        controls[i].x - controls[i - 1].x - controls[i - 1].width,
      ).toBeCloseTo(fieldGap);
    }
  }
});

test("header stays fixed while the editor resizes, toolbar ordering and typography settings", async ({
  page,
}) => {
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "我的简历", exact: true });
  const before = await toggle.boundingBox();
  const handle = page.getByRole("separator", {
    name: "调整编辑区宽度",
    exact: true,
  });
  const initialWidth = await page
    .locator(".editor-panel")
    .evaluate((el) => el.getBoundingClientRect().width);
  await handle.focus();
  await handle.press("ArrowRight");
  await handle.press("ArrowRight");
  expect(
    await page
      .locator(".editor-panel")
      .evaluate((el) => el.getBoundingClientRect().width),
  ).toBeGreaterThan(initialWidth);
  expect((await toggle.boundingBox())!.x).toBeCloseTo(before!.x, 1);
  await expect(page.locator(".editor-hint")).toHaveCount(0);
  expect(
    await page
      .locator(".source-toolbar button[aria-label]")
      .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label"))),
  ).toEqual([
    "间距与字号",
    "主题颜色",
    "正文颜色",
    "撤销",
    "重做",
    "格式刷",
    "上传证件照",
    "上传校徽",
    "自定义 CSS",
    "正文两端对齐",
    "减小上下页边距",
    "增大上下页边距",
    "减小左右页边距",
    "增大左右页边距",
    "减小行距倍数",
    "增大行距倍数",
    "简历字体",
    "简单编辑使用帮助",
  ]);
  await page.getByRole("button", { name: "间距与字号", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "间距与字号", exact: true });
  await expect(dialog.locator(".page-settings > *")).toHaveCount(6);
  const rows = await dialog
    .locator(".page-settings > *")
    .evaluateAll((els) => [
      ...new Set(els.map((el) => Math.round(el.getBoundingClientRect().top))),
    ]);
  expect(rows).toHaveLength(3);
  await page.screenshot({ path: "../clean-typography.png" });
  await dialog.getByRole("combobox", { name: "简历字体", exact: true }).click();
  await page.getByRole("option", { name: "思源宋体", exact: true }).click();
  await expect(page.locator(".resume-paper").first()).toHaveCSS(
    "font-family",
    /Noto Serif SC/,
  );
  await page.getByRole("button", { name: "关闭窗口", exact: true }).click();
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(page.locator(".resume-paper").first()).toHaveCSS(
    "font-family",
    /Noto Sans SC/,
  );
  await page.getByRole("button", { name: "重做", exact: true }).click();
  await expect(page.locator(".resume-paper").first()).toHaveCSS(
    "font-family",
    /Noto Serif SC/,
  );
  await page.screenshot({ path: "../clean-toolbar.png" });

  const toolbar = page.getByRole("toolbar", { name: "简历工具" });
  const metrics = toolbar.getByRole("group");
  await expect(metrics).toHaveCount(3);
  await expect(metrics).toHaveText(["", "", ""]);
  const swatch = (await toolbar
    .getByRole("button", { name: "主题颜色" })
    .boundingBox())!;
  for (const group of await metrics.all()) {
    await expect(group).toHaveCSS("border-top-width", "1px");
    const frame = (await group.boundingBox())!;
    expect(frame.height).toBe(swatch.height);
    expect(frame.y).toBe(swatch.y);
  }
  const vertical = toolbar.getByRole("spinbutton", {
    name: "上下页边距",
    exact: true,
  });
  const sides = toolbar.getByRole("spinbutton", {
    name: "左右页边距",
    exact: true,
  });
  const originalVertical = Number(await vertical.inputValue());
  const original = Number(await sides.inputValue());
  await toolbar.getByRole("button", { name: "增大上下页边距" }).click();
  await expect(vertical).toHaveValue(String(originalVertical + 1));
  await expect(sides).toHaveValue(String(original));
  await toolbar.getByRole("button", { name: "增大左右页边距" }).click();
  await expect(sides).toHaveValue(String(original + 1));
  await sides.fill("52");
  await sides.press("Enter");
  await expect(sides).toHaveValue("52");
  const spacing = toolbar.getByRole("spinbutton", {
    name: "行距倍数",
    exact: true,
  });
  const originalSpacing = Number(await spacing.inputValue());
  await toolbar.getByRole("button", { name: "增大行距倍数" }).click();
  await expect(spacing).toHaveValue(
    String(Number((originalSpacing + 0.05).toFixed(2))),
  );

  await toolbar.getByRole("button", { name: "简单编辑使用帮助" }).click();
  const simpleHelp = page.getByRole("region", { name: "简单编辑使用说明" });
  await expect(simpleHelp).toContainText("直接编辑简历");
  await expect(simpleHelp.locator("p").nth(1)).toContainText("拼接内容");
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  await expect(simpleHelp).toHaveCount(0);
  await toolbar.getByRole("button", { name: "Markdown使用帮助" }).click();
  const markdownHelp = page.getByRole("region", { name: "Markdown使用说明" });
  await expect(markdownHelp).toContainText("用 Markdown 编辑简历");
  await expect(markdownHelp.locator("p").first()).toContainText("有序列表");
  await expect(markdownHelp.locator("p").nth(1)).toContainText("自定义 CSS");
  await page.getByRole("button", { name: "知道了", exact: true }).click();
  await expect(markdownHelp).toHaveCount(0);
});

test("whiteboard creates a clean document while preserving the current resume", async ({
  page,
}) => {
  await page.goto("/");
  const original = await page.getByLabel("简历名称").inputValue();
  await page.getByRole("button", { name: "使用白板模板", exact: true }).click();
  await expect(page.getByLabel("简历名称")).toHaveValue("空白简历");
  await expect(page.locator(".resume-paper")).toHaveCount(1);
  await expect(page.locator(".floating-picture")).toHaveCount(0);
  await expect(page.locator(".resume-paper")).toHaveText("");
  await expect(page.locator(".mini-blank")).toHaveText("");
  const row = page.locator("[data-simple]").first();
  await row.fill("从白板写起");
  await expect(page.locator(".resume-paper")).toContainText("从白板写起");
  await page.getByRole("button", { name: "我的简历", exact: true }).click();
  await page.getByRole("menuitemradio", { name: original }).click();
  await expect(page.getByLabel("简历名称")).toHaveValue(original);
  await expect(page.locator(".resume-paper")).toContainText("炒肉多");
});

test("free mode has no footer and all page and export actions remain on the right", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await expect(page.locator(".free-canvas-host")).toBeVisible();
  await expect(
    page.locator(".free-footer,.free-zoom,.free-empty-selection"),
  ).toHaveCount(0);
  await expect(page.getByLabel("自由纸张颜色", { exact: true })).toHaveCount(0);
  const right = page.locator(".free-right");
  await expect(
    right.getByRole("button", { name: /^可编辑备份/ }),
  ).toBeVisible();
  await expect(right.getByRole("button", { name: /^本页 PNG/ })).toBeVisible();
  await right.getByRole("button", { name: "新增自由页", exact: true }).click();
  await expect(right.getByLabel("当前自由页")).toHaveValue("1");
  await right.getByLabel("当前自由页").selectOption("0");
  const pagination = page.getByRole("navigation", { name: "画布翻页" });
  await expect(pagination).toContainText("第 1 页");
  const bar = (await pagination.boundingBox())!;
  const paper = (await page.locator(".free-canvas-host").boundingBox())!;
  expect(paper.y).toBeGreaterThan(bar.y + bar.height);
  const heading = (await right
    .getByRole("heading", { name: "页面操作" })
    .boundingBox())!;
  const selector = (await right.getByLabel("当前自由页").boundingBox())!;
  expect(selector.x).toBeGreaterThan(heading.x + heading.width);
  expect(
    Math.abs(heading.y + heading.height / 2 - selector.y - selector.height / 2),
  ).toBeLessThan(1);
  await page.screenshot({ path: "../clean-free-sidebar.png" });
});
