import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  // Fresh browser context and local fixtures only; never read a user's browser profile.
  await page.route("**/*", (route) =>
    /^https?:\/\/127\.0\.0\.1:5194\//.test(route.request().url()) ||
    route.request().url().startsWith("data:")
      ? route.continue()
      : route.abort(),
  );
  await page.goto("/");
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.getByLabel("预览缩放", { exact: true }).fill("100");
});

const tagGeometry = async (page: import("@playwright/test").Page) =>
  page
    .locator(".resume-paper")
    .first()
    .evaluate((paper) => {
      const root = paper.getBoundingClientRect(),
        scale = root.width / 794;
      return [...paper.querySelectorAll<HTMLElement>("code")].map((code) => {
        const r = code.getBoundingClientRect(),
          s = getComputedStyle(code);
        return {
          text: code.textContent,
          x: Math.round(((r.left - root.left) / scale) * 100) / 100,
          y: Math.round(((r.top - root.top) / scale) * 100) / 100,
          width: Math.round((r.width / scale) * 100) / 100,
          height: Math.round((r.height / scale) * 100) / 100,
          bg: s.backgroundColor,
          radius: s.borderRadius,
          padding: s.padding,
          font: s.font,
          fontSize: s.fontSize,
        };
      });
    });

test("all original chips and geometry survive a round trip without being converted to canvas text", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const before = await tagGeometry(page);
  expect(before.some((t) => t.text === "985")).toBe(true);
  expect(before.some((t) => t.text === "SpringBoot")).toBe(true);
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await expect(
    page.getByRole("status", { name: "加载自由模式", exact: true }),
  ).toHaveCount(0);
  await expect(page.locator(".free-source-paper .resume-paper")).toBeVisible();
  const free = await tagGeometry(page);
  expect(free).toEqual(before);
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  expect(await tagGeometry(page)).toEqual(before);
  await page.getByRole("tab", { name: "简单编辑", exact: true }).click();
  expect(await tagGeometry(page)).toEqual(before);
  expect(errors).toEqual([]);
});

test("native canvas backing resolution follows zoom instead of scaling a bitmap with CSS", async ({
  page,
}) => {
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await expect(page.locator(".free-source-paper")).toBeVisible();
  await page.getByLabel("预览缩放", { exact: true }).fill("100");
  const dimensions = await page
    .locator(".lower-canvas")
    .evaluate((el: HTMLCanvasElement) => ({
      width: el.width,
      css: el.getBoundingClientRect().width,
      dpr: devicePixelRatio,
      transform: getComputedStyle(el.parentElement!).transform,
    }));
  expect(dimensions.css).toBe(794);
  expect(dimensions.width).toBeCloseTo(794 * dimensions.dpr, 0);
  expect(dimensions.transform).toBe("none");
});

test("source text pixels and layout survive switching while entry icons become editable SVG images", async ({
  page,
}, testInfo) => {
  let iconRects: { x: number; y: number; right: number; bottom: number }[] = [];
  const sameSourcePixels = async (before: Buffer, after: Buffer) => {
    const { loadImage, createCanvas } = await import("@napi-rs/canvas"),
      a = await loadImage(before),
      b = await loadImage(after);
    expect([b.width, b.height]).toEqual([a.width, a.height]);
    const canvas = createCanvas(a.width, a.height),
      ctx = canvas.getContext("2d");
    ctx.drawImage(a, 0, 0);
    const original = ctx.getImageData(0, 0, a.width, a.height).data;
    ctx.clearRect(0, 0, a.width, a.height);
    ctx.drawImage(b, 0, 0);
    const changed = ctx.getImageData(0, 0, a.width, a.height).data;
    let outsideDifferences = 0,
      total = 0;
    for (let i = 0; i < original.length; i += 4) {
      const x = (i / 4) % a.width,
        y = Math.floor(i / 4 / a.width),
        icon = iconRects.some(
          (r) =>
            x >= r.x - 1 &&
            x <= r.right + 1 &&
            y >= r.y - 1 &&
            y <= r.bottom + 1,
        );
      for (let channel = 0; channel < 3; channel++) {
        const diff = Math.abs(original[i + channel] - changed[i + channel]);
        total += diff;
        if (!icon && diff > 1) outsideDifferences++;
      }
    }
    // Native <img> and editable SVG images sample fractional edge pixels differently.
    // No movement or change in source text is allowed outside the four editable image rectangles.
    expect(outsideDifferences).toBe(0);
    expect(total / (a.width * a.height * 3)).toBeLessThan(0.05);
  };
  const capture = async (name: string) => {
    const free = (await page.locator(".free-canvas-host").count()) > 0;
    if (free)
      await expect(page.locator(".free-front-scene svg image")).toHaveCount(4);
    else if (name !== "before")
      await expect(
        page.locator(".free-layer-foreground svg image"),
      ).toHaveCount(3);
    // Render the live document layers in one identical screenshot container.
    // Canvas-backed and ordinary editor ancestors use different LCD/grayscale
    // compositing on Linux; that difference is unrelated to document fidelity.
    const fixture = await page.evaluateHandle((isFree) => {
      const original = document.querySelector<HTMLElement>(
        isFree ? ".free-source-paper > .resume-paper" : ".resume-paper",
      )!;
      const paper = original.cloneNode(true) as HTMLElement;
      paper.style.cssText +=
        ";position:relative;left:0;top:0;transform:none;box-shadow:none;opacity:.99";
      paper
        .querySelectorAll<HTMLElement>(".selected, .group-hover")
        .forEach((el) => el.classList.remove("selected", "group-hover"));
      if (isFree) {
        const background = document.createElement("div");
        background.className = "free-layer-svg free-layer-background";
        background.innerHTML =
          document.querySelector(".free-back-scene")!.innerHTML;
        paper.prepend(background);
        const overlay = document.createElement("div");
        overlay.className = "free-layer-svg free-layer-foreground";
        overlay.innerHTML =
          document.querySelector(".free-front-scene")!.innerHTML;
        paper.append(overlay);
      }
      const root = document.createElement("div");
      root.dataset.pixelFixture = "true";
      root.style.cssText = `position:fixed;left:0;top:0;width:${paper.style.width};height:${paper.style.height};background:white;z-index:99999;isolation:isolate;pointer-events:none`;
      root.append(paper);
      document.body.append(root);
      return root;
    }, free);
    if (name === "before")
      iconRects = await fixture.evaluate((root) =>
        [...root.querySelectorAll(".floating-picture")].map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.left, y: r.top, right: r.right, bottom: r.bottom };
        }),
      );
    const result = await page.locator("[data-pixel-fixture]").screenshot({
      path: testInfo.outputPath(name + ".png"),
      animations: "disabled",
      caret: "hide",
    });
    await fixture.evaluate((el) => el.remove());
    return result;
  };
  const before = await capture("before");
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await expect(page.locator(".free-source-paper")).toBeVisible();
  const free = await capture("free");
  await sameSourcePixels(before, free);
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  await sameSourcePixels(before, await capture("markdown"));
});

test("dragging the original text uses shared geometry and undo, without replacing the text with a bitmap", async ({
  page,
}) => {
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await page.locator(".free-source-paper .row-name").click();
  await expect(page.getByLabel("原稿 X 偏移", { exact: true })).toBeVisible();
  const handle = page.getByRole("button", {
      name: "拖动原稿元素",
      exact: true,
    }),
    box = await handle.boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await expect(handle).toHaveAttribute("data-dragging", "");
  await expect(handle).toHaveCSS("background-color", "rgb(133, 64, 44)");
  expect(await handle.evaluate((el) => getComputedStyle(el).cursor)).toContain(
    "data:image/svg+xml",
  );
  await page.mouse.move(
    box!.x + box!.width / 2 + 45,
    box!.y + box!.height / 2 + 20,
    { steps: 8 },
  );
  await page.mouse.up();
  await expect
    .poll(async () =>
      Number(
        await page.getByLabel("原稿 X 偏移", { exact: true }).inputValue(),
      ),
    )
    .toBeGreaterThan(20);
  const transform = await page
    .locator(".free-source-paper .paper-row")
    .first()
    .evaluate((el) => getComputedStyle(el).transform);
  await page.getByRole("tab", { name: "简单编辑", exact: true }).click();
  await expect(page.locator(".resume-paper .paper-row").first()).toHaveCSS(
    "transform",
    transform,
  );
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(page.locator(".resume-paper .paper-row").first()).toHaveCSS(
    "transform",
    "none",
  );
});

test("editing source text and chip styling in free mode remains editable in Markdown and survives reload", async ({
  page,
}) => {
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await page
    .locator(".free-source-paper code")
    .filter({ hasText: "985" })
    .click();
  await expect(page.getByText("标签外观", { exact: true })).toBeVisible();
  await page.getByLabel("原稿边框宽度", { exact: true }).fill("2");
  await page.getByLabel("标签圆角", { exact: true }).fill("8");
  await page.getByLabel("标签内边距", { exact: true }).fill("4");
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  const chip = page.locator(".resume-paper code").filter({ hasText: "985" });
  await expect(chip).toHaveCSS("border-radius", "8px");
  await expect(chip).toHaveCSS("border-width", "2px");
  const md = page.getByLabel("Markdown 简历内容", { exact: true });
  const source = await md.inputValue();
  await md.fill(source.replace("# 炒肉多(简历示例)", "# 浏览器测试姓名"));
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await expect(page.locator(".free-source-paper .row-name")).toHaveText(
    "浏览器测试姓名",
  );
  await expect(
    page.locator(".free-source-paper code").filter({ hasText: "985" }),
  ).toHaveCSS("border-radius", "8px");
  await page.getByRole("tab", { name: "简单编辑", exact: true }).click();
  await expect(page.getByRole("status").first()).toContainText("已保存");
  await page.reload();
  await expect(page.locator(".resume-paper .row-name")).toHaveText(
    "浏览器测试姓名",
  );
  await expect(
    page.locator(".resume-paper code").filter({ hasText: "985" }),
  ).toHaveCSS("border-radius", "8px");
});

test("new icons and background rectangles remain visible through mode changes and save/reload", async ({
  page,
}) => {
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await page.getByRole("button", { name: "插入邮箱图标", exact: true }).click();
  await page.getByRole("button", { name: "矩形", exact: true }).click();
  await page.getByRole("tab", { name: "简单编辑", exact: true }).click();
  await expect(
    page.locator(".resume-paper .free-layer-foreground svg"),
  ).toHaveCount(1);
  await expect(
    page.locator(".resume-paper .free-layer-background svg"),
  ).toHaveCount(1);
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  await expect(page.locator(".free-layer-background rect")).toHaveCount(3);
  await expect(page.getByRole("status").first()).toContainText("已保存");
  await page.reload();
  await expect(
    page.locator(".resume-paper .free-layer-background svg"),
  ).toHaveCount(1);
  await expect(
    page.locator(".resume-paper .free-layer-foreground svg"),
  ).toHaveCount(1);
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await page.getByRole("button", { name: "圆形", exact: true }).click();
  await page.getByRole("button", { name: "自由模式撤销", exact: true }).click();
  await expect(page.locator('.free-message[role="alert"]')).toHaveCount(0);
  await page.getByRole("tab", { name: "简单编辑", exact: true }).click();
  await expect(page.locator(".free-layer-background circle")).toHaveCount(0);
});

test("all six templates preserve source text metrics while template paint becomes editable", async ({
  page,
}) => {
  for (const template of [
    "炒肉多经典",
    "紫图",
    "黑线",
    "标签",
    "红序",
    "青峰",
  ]) {
    await page
      .getByRole("button", { name: `使用${template}模板`, exact: true })
      .click();
    const before = await tagGeometry(page);
    const title = await page
      .locator(".resume-paper .row-section")
      .first()
      .evaluate((el) => {
        const s = getComputedStyle(el);
        return [
          s.borderBottomWidth,
          s.borderLeftWidth,
          s.lineHeight,
          s.color,
          s.fontSize,
        ];
      });
    await page.getByRole("tab", { name: "自由模式", exact: true }).click();
    await expect(page.locator(".free-source-paper")).toBeVisible();
    expect(await tagGeometry(page), template).toEqual(before);
    expect(
      await page
        .locator(".resume-paper .row-section")
        .first()
        .evaluate((el) => {
          const s = getComputedStyle(el);
          return [
            s.borderBottomWidth,
            s.borderLeftWidth,
            s.lineHeight,
            s.color,
            s.fontSize,
          ];
        }),
      template,
    ).toEqual(title);
    await page.getByRole("button", { name: /^画布元素/ }).click();
    expect(
      await page.locator(".free-art-name").count(),
      template,
    ).toBeGreaterThan(0);
    await page.getByRole("tab", { name: "简单编辑", exact: true }).click();
  }
});

test("source, local logo and shapes are included in both image exports", async ({
  page,
}, testInfo) => {
  await page.getByLabel("简历名称").fill("我的简历投递版");
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await page.getByRole("button", { name: "插入邮箱图标", exact: true }).click();
  await page.getByRole("button", { name: "矩形", exact: true }).click();
  const { createCanvas } = await import("@napi-rs/canvas");
  const logo = createCanvas(40, 40);
  logo.getContext("2d").fillRect(0, 0, 40, 40);
  await page.getByRole("button", { name: "上传图标", exact: true }).click();
  const upload = page.getByRole("dialog", { name: "上传图标" });
  await upload.getByLabel("图标文件").setInputFiles({
    name: "测试校徽.png",
    mimeType: "image/png",
    buffer: logo.toBuffer("image/png"),
  });
  await upload.getByRole("button", { name: "确认添加" }).click();
  await expect(
    page.getByRole("heading", { name: "图片设置", exact: true }),
  ).toBeVisible();
  for (const format of ["SVG", "PNG"]) {
    const pending = page.waitForEvent("download", { timeout: 60000 });
    await page
      .getByRole("button", { name: `本页 ${format}`, exact: true })
      .click();
    const download = await pending;
    expect(download.suggestedFilename()).toBe(
      `我的简历投递版.${format.toLowerCase()}`,
    );
    const output = testInfo.outputPath(download.suggestedFilename());
    await download.saveAs(output);
    const fs = await import("node:fs/promises");
    const data = await fs.readFile(output);
    expect(data.length).toBeGreaterThan(10000);
    if (format === "SVG") {
      const svg = data.toString();
      expect(svg).toContain("SpringBoot");
      expect(svg).toContain("985");
      expect(svg).toContain("foreignObject");
      expect(svg).toContain("rect");
    } else {
      const { loadImage } = await import("@napi-rs/canvas");
      const image = await loadImage(data);
      expect(image.width).toBe(1588);
      expect(image.height).toBe(2330);
    }
    await expect(page.locator('.free-message[role="alert"]')).toHaveCount(0);
  }
});

test("custom paper dimensions are shared in all modes and restored on reload", async ({
  page,
}) => {
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await page.getByLabel("自由纸张宽度", { exact: true }).fill("900");
  await expect(page.locator(".free-source-paper>.resume-paper")).toHaveCSS(
    "width",
    "900px",
  );
  await page.getByRole("tab", { name: "简单编辑", exact: true }).click();
  await expect(page.locator(".resume-paper").first()).toHaveCSS(
    "width",
    "900px",
  );
  await expect(page.getByRole("status").first()).toContainText("已保存");
  await page.reload();
  await expect(page.locator(".resume-paper").first()).toHaveCSS(
    "width",
    "900px",
  );
});

test("mobile users can enter free mode, add an icon and return with source intact", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "编辑", exact: true }).click();
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await page.getByRole("button", { name: "添加 / 元素", exact: true }).click();
  await page.getByRole("button", { name: "插入邮箱图标", exact: true }).click();
  await page.getByRole("button", { name: "画布", exact: true }).click();
  await expect(page.locator(".free-source-paper .row-name")).toHaveText(
    "炒肉多(简历示例)",
  );
  const header = await page.locator(".app-header").evaluate((el) => ({
    brand: el.querySelector(".brand")!.getBoundingClientRect().right,
    docs: el.querySelector(".doc-switch")!.getBoundingClientRect().left,
    docsRight: el.querySelector(".doc-switch")!.getBoundingClientRect().right,
    actions: el.querySelector(".header-actions")!.getBoundingClientRect().left,
    actionsTop: el.querySelector(".header-actions")!.getBoundingClientRect()
      .top,
    docsBottom: el.querySelector(".doc-switch")!.getBoundingClientRect().bottom,
  }));
  expect(header.brand).toBeLessThanOrEqual(header.docs);
  expect(
    header.docsRight <= header.actions ||
      header.docsBottom <= header.actionsTop,
  ).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("mobile-free.png") });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test("PDF printing contains the original editable text plus decoration layers", async ({
  page,
}, testInfo) => {
  const name = await page.getByLabel("简历名称").inputValue();
  const title = await page.title();
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await page.getByRole("button", { name: "插入邮箱图标", exact: true }).click();
  await page.evaluate(() => {
    window.print = () => {
      (window as any).__printReady = true;
    };
  });
  await page
    .locator(".free-right")
    .getByRole("button", { name: "导出 PDF", exact: true })
    .click();
  if (await page.evaluate(() => navigator.userAgent.includes("Windows NT"))) {
    await page.getByRole("button", { name: "继续导出" }).click();
  }
  await expect
    .poll(() => page.evaluate(() => (window as any).__printReady))
    .toBe(true);
  expect(await page.title()).toBe(name);
  await expect(page.locator(".free-print .row-name")).toHaveText(
    "炒肉多(简历示例)",
  );
  await expect(
    page.locator(".free-print code").filter({ hasText: "985" }),
  ).toHaveCSS("border-radius", "3px");
  await expect(
    page.locator(".free-print .free-layer-foreground svg"),
  ).toHaveCount(1);
  const pdf = await page.pdf({
    path: testInfo.outputPath("resume.pdf"),
    printBackground: true,
    preferCSSPageSize: true,
  });
  expect(pdf.toString("latin1")).toContain("/Type /Font");
  expect(pdf.toString("latin1")).toContain("/ToUnicode");
  expect(pdf.toString("latin1")).toContain("/URI (https://github.com/Xiaoc7r)");
  expect(pdf.toString("latin1")).toContain("/URI (mailto:xxiaocr@gmail.com)");
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  expect(await page.title()).toBe(title);
});

test("upgrading a previous free draft keeps an accessible editable archive", async ({
  page,
}, testInfo) => {
  await expect(page.getByRole("status").first()).toContainText("已保存");
  const fixture = await page.evaluate(() => {
    const library = JSON.parse(localStorage.getItem("diyjobresume.docs.v1")!);
    library.items[0].doc.freeform = {
      version: 1,
      source: "legacy",
      pages: [
        {
          id: "old-page",
          width: 794,
          height: 1123,
          background: "#ffffff",
          canvas: {
            objects: [
              {
                type: "Textbox",
                text: "保留的旧自由稿",
                left: 30,
                top: 30,
                width: 200,
                fontSize: 16,
              },
            ],
          },
        },
      ],
    };
    return JSON.stringify(library);
  });
  await page.addInitScript(
    (value) => localStorage.setItem("diyjobresume.docs.v1", value),
    fixture,
  );
  await page.reload();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await expect(page.locator(".free-source-paper")).toBeVisible();
  await page.getByRole("tab", { name: "简单编辑", exact: true }).click();
  await page.getByRole("button", { name: "文件", exact: true }).click();
  const pending = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "下载可编辑备份", exact: true })
    .click();
  const download = await pending,
    output = testInfo.outputPath("old-draft.json");
  await download.saveAs(output);
  const fs = await import("node:fs/promises"),
    doc = JSON.parse(await fs.readFile(output, "utf8"));
  expect(doc.freeformArchive.pages[0].canvas.objects[0].text).toBe(
    "保留的旧自由稿",
  );
  expect(doc.lines[0].text).toBe("炒肉多(简历示例)");
});

test("typing directly in the original paper edits the same source in every mode", async ({
  page,
}) => {
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "插入邮箱图标", exact: true }),
  ).toBeEnabled();
  await page.locator(".free-source-paper .row-name").fill("原稿直接编辑");
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  expect(
    await page.getByLabel("Markdown 简历内容", { exact: true }).inputValue(),
  ).toContain("# 原稿直接编辑");
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await expect(page.locator(".free-source-paper .row-name")).toHaveText(
    "原稿直接编辑",
  );
});
