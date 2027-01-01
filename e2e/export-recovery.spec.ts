import { test, expect, type Page } from "@playwright/test";

const mode = (page: Page, name: string) =>
  page.getByRole("tab", { name, exact: true }).click();
const print = (page: Page) =>
  page.locator(".app-header button.primary").click();
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const source = (page: Page) => page.getByLabel("Markdown 简历内容");
const dialog = (page: Page) => page.getByRole("dialog");

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("diyjobresume.pdfDestination.seen", "1");
    window.print = () => {
      const body = document.body.dataset;
      body.prints = String(Number(body.prints || 0) + 1);
      body.images = String(
        document.querySelectorAll(".free-layer-foreground svg image").length,
      );
      window.dispatchEvent(new Event("afterprint"));
    };
  });
});

test("a failed layer can be retried without printing a partial resume or sharing private text", async ({
  page,
}) => {
  let offline = true;
  await page.route("**/assets/freeScene-*.js*", (r) =>
    offline ? r.fulfill({ status: 404 }) : r.continue(),
  );
  await page.goto("/");
  await page.getByLabel("简历名称", { exact: true }).fill("私密文件名");
  await expect(page.locator(".art-error")).toBeVisible();
  await print(page);
  await expect(dialog(page)).toContainText("PDF-LAYER");
  await expect(page.locator("body")).not.toHaveAttribute("data-prints", "1");
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          document.body.dataset.report = text;
        },
      },
    }),
  );
  await button(page, "复制诊断信息").click();
  const report = await page.locator("body").getAttribute("data-report");
  expect(report).toContain("PDF-LAYER");
  expect(report).not.toMatch(/私密文件名|@|https|炒肉多/);
  await button(page, "取消").click();
  await button(page, "文件").click();
  await button(page, "上次导出问题").click();
  offline = false;
  await button(page, "重新导出").click();
  await expect(page.locator("body")).toHaveAttribute("data-images", "3");
  await expect(page.locator(".free-layer-background svg rect")).toHaveCount(2);
  await expect(
    page.locator(".art-error,.editor-toast,[role=dialog]"),
  ).toHaveCount(0);
});

for (const [name, chunk] of [
  ["自由模式", "FreeStudio"],
  ["模板制造", "TemplateMaker"],
]) {
  test(
    name + " catches failed imports and can reopen without losing edits",
    async ({ page }) => {
      let offline = true;
      await page.route("**/assets/" + chunk + "-*.js", (route) =>
        offline ? route.fulfill({ status: 404 }) : route.continue(),
      );
      await page.goto("/");
      const title = page.getByLabel("简历名称", { exact: true });
      await title.fill("保留我的编辑");
      await mode(page, name);
      await expect(page.getByRole("alert")).toContainText(name + "未能加载");
      offline = false;
      await button(page, "重新加载").click();
      await expect(page.locator(".free-canvas-host")).toBeVisible();
      await mode(page, "简单编辑");
      await expect(title).toHaveValue("保留我的编辑");
    },
  );
}

test("failed font subsets warn before printing, recover when the network returns", async ({
  page,
}) => {
  let offline = true;
  await page.route("**/*.woff2*", (r) => (offline ? r.abort() : r.continue()));
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await print(page);
  await expect(dialog(page)).toContainText("PDF-FONT");
  await expect(page.locator("body")).not.toHaveAttribute("data-prints", "1");
  offline = false;
  await button(page, "重新导出").click();
  await expect(page.locator("body")).toHaveAttribute("data-prints", "1");
});

test("free print queued during startup waits for the canvas and checks placeholders", async ({
  page,
}) => {
  let release!: () => void;
  const wait = new Promise<void>((r) => (release = r));
  await page.route("**/assets/FreeStudio-*.js", async (r) => {
    await wait;
    await r.continue();
  });
  await page.goto("/");
  await mode(page, "Markdown");
  await source(page).fill("# 姓名\n## 工作经历\n[填写公司]");
  await mode(page, "自由模式");
  await print(page);
  await expect(page.locator(".app-header button.primary")).toBeDisabled();
  release();
  await expect(dialog(page)).toContainText("1 处内容");
  await button(page, "仍然导出 PDF").click();
  await expect(page.locator("body")).toHaveAttribute("data-prints", "1");
  await expect(page.locator(".free-print article")).toHaveCount(0);
});

test("slow free print times out, does not duplicate or print stale edits", async ({
  page,
}) => {
  await page.goto("/");
  await mode(page, "自由模式");
  await expect(button(page, "插入邮箱图标")).toBeEnabled();
  await page.evaluate(() =>
    Object.defineProperty(document.fonts, "ready", {
      configurable: true,
      get: () => new Promise(() => {}),
    }),
  );
  await print(page);
  await expect(page.locator(".app-header button.primary")).toContainText(
    "检查字体",
  );
  await page.keyboard.press("Control+p");
  await expect(dialog(page)).toContainText("PDF-FONT", { timeout: 20_000 });
  await expect(dialog(page)).toContainText("等待超时");
  await button(page, "返回修改").click();
  await print(page);
  await expect(page.locator(".app-header button.primary")).toContainText(
    "检查字体",
  );
  await page.getByLabel("简历名称", { exact: true }).fill("已改名");
  await expect(page.locator(".editor-toast")).toContainText("简历或模式已变化");
  await expect(page.locator("body")).not.toHaveAttribute("data-prints", "1");
});

for (const width of [390, 1100]) {
  test(
    "storage failures keep backup accessible at " + width + "px",
    async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/");
      await expect(page.locator(".save-state")).toHaveText("已保存到本机");
      await page.evaluate(() => {
        const write = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) {
          if (k === "diyjobresume.docs.v1")
            throw new DOMException("quota", "QuotaExceededError");
          write.call(this, k, v);
        };
      });
      const mobile = page.locator(".mobile-nav button").first();
      if (await mobile.isVisible()) await mobile.click();
      await mode(page, "Markdown");
      await source(page).fill("# 未保存的新内容");
      await expect(button(page, "下载备份")).toBeInViewport();
      expect(
        await page.evaluate(() =>
          window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
        ),
      ).toBe(false);
      const download = page.waitForEvent("download");
      await button(page, "下载备份").click();
      const content = await (await download).createReadStream();
      let data = "";
      content.setEncoding("utf8");
      for await (const chunk of content) data += chunk;
      expect(JSON.parse(data).lines[0].text).toBe("未保存的新内容");
    },
  );
}

test("replacing sample Markdown removes only example decorations and supports undo", async ({
  page,
}) => {
  await page.goto("/");
  await mode(page, "自由模式");
  await button(page, "插入邮箱图标").click();
  await mode(page, "Markdown");
  await source(page).fill("# 我的简历\n## 荣誉\n奖学金");
  await expect(page.locator(".free-layer-foreground svg image")).toHaveCount(0);
  await expect(page.locator(".free-layer-background rect")).toHaveCount(0);
  await expect(page.locator(".free-layer-foreground svg")).toHaveCount(1);
  await page.keyboard.press("Control+z");
  await expect(page.locator(".free-layer-foreground svg image")).toHaveCount(3);
});

test("a stale template window cannot overwrite a newer draft, even on exit", async ({
  page,
  context,
}) => {
  const draft = () =>
    page.evaluate(
      () =>
        JSON.parse(
          localStorage.getItem("diyjobresume.template-draft.v1") || "{}",
        ).name,
    );
  await page.goto("/");
  await mode(page, "模板制造");
  await page.getByLabel("模板名称").fill("初稿");
  await expect.poll(draft).toBe("初稿");
  const second = await context.newPage();
  await second.goto("/");
  await mode(second, "模板制造");
  await second.getByLabel("模板名称").fill("新版");
  await expect.poll(draft).toBe("新版");
  await page.getByLabel("模板名称").fill("旧窗口继续修改");
  await expect(button(page, "另存为新模板")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  expect(await draft()).toBe("新版");
  await button(page, "另存为新模板").click();
  await expect(button(page, "编辑模板 旧窗口继续修改")).toBeVisible();
  expect(await draft()).toBe("新版");
});

test("a broken picture is located before export and rechecked after repair", async ({
  page,
}) => {
  await page.goto("/");
  const image = page.locator(".paper-workspace .floating-picture img").first();
  await expect(image).toBeVisible();
  const url = await image.getAttribute("src");
  await image.evaluate((el: HTMLImageElement) => {
    el.src = "data:image/png;base64,YWJj";
  });
  await print(page);
  await expect(dialog(page)).toContainText("PDF-IMAGE");
  await expect(dialog(page)).toContainText("第 1 页");
  await image.evaluate((el: HTMLImageElement, src) => {
    el.src = src!;
  }, url);
  await button(page, "重新导出").click();
  await expect(page.locator("body")).toHaveAttribute("data-prints", "1");
});
test("the print dialog can be retried and PDF help remains available", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() => {
    const native = window.print;
    window.print = () => {
      window.print = native;
      throw new Error("secret raw error");
    };
  });
  await print(page);
  await expect(dialog(page)).toContainText("PDF-PRINT");
  await expect(dialog(page)).not.toContainText("secret raw error");
  await button(page, "重新导出").click();
  await expect(page.locator("body")).toHaveAttribute("data-prints", "1");
  await button(page, "使用帮助").click();
  await button(page, "PDF 导出帮助").click();
  await expect(dialog(page)).toContainText("另存为 PDF");
  await page.keyboard.press("Escape");
  await button(page, "文件").click();
  await expect(button(page, "上次导出问题")).toHaveCount(0);
});

test("a cold export waits for slow font subsets and artwork without a second click", async ({
  page,
}) => {
  const hold = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));
  await page.route("**/*.woff2*", async (route) => {
    await hold(6500);
    await route.continue();
  });
  await page.route("**/assets/freeScene-*.js*", async (route) => {
    await hold(12000);
    await route.continue();
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await print(page);
  await expect(page.locator("body")).toHaveAttribute("data-prints", "1", {
    timeout: 20_000,
  });
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator("body")).toHaveAttribute("data-images", "3");
  expect(await page.evaluate(() => document.fonts.status)).toBe("loaded");
});

test("an in-flight preview failure retries once for the pending print", async ({
  page,
}) => {
  let release!: () => void;
  const hold = new Promise<void>((resolve) => (release = resolve));
  let requests = 0;
  await page.route("**/assets/freeScene-*.js*", async (route) => {
    if (++requests === 1) {
      await hold;
      await route.abort();
    } else await route.continue();
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await print(page);
  try {
    await expect(page.locator(".app-header button.primary")).toContainText(
      "加载图层",
    );
  } finally {
    release();
  }
  await expect(page.locator("body")).toHaveAttribute("data-images", "3");
  expect(requests).toBe(2);
  await expect(page.locator("body")).toHaveAttribute("data-prints", "1");
});

test("a saved optional font cannot silently print a fallback after stylesheet failure", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() => {
    const key = "diyjobresume.docs.v1";
    const data = JSON.parse(localStorage.getItem(key)!);
    data.items[0].doc.settings.font = "pingfang";
    localStorage.setItem(key, JSON.stringify(data));
  });
  let blocked = true;
  await page.route("**/assets/chill-duan-*.css*", (route) =>
    blocked ? route.abort() : route.continue(),
  );
  await page.reload();
  await print(page);
  await expect(dialog(page)).toContainText("PDF-FONT");
  await expect(page.locator("body")).not.toHaveAttribute("data-prints", "1");
  blocked = false;
  await page.evaluate(() => {
    const print = window.print;
    window.print = () => {
      document.body.dataset.chill = String(
        [...document.fonts].some(
          (f) => f.family.includes("Chill Text Sans") && f.status === "loaded",
        ),
      );
      print();
    };
  });
  await button(page, "重新导出").click();
  await expect(page.locator("body")).toHaveAttribute("data-prints", "1");
  await expect(page.locator("body")).toHaveAttribute("data-chill", "true");
  await expect(page.locator('link[href*="chill-duan-"]')).toHaveCount(1);
});

test("a suspended layout frame cannot permanently lock PDF export", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".free-layer-foreground svg image")).toHaveCount(3);
  await page.evaluate(() => {
    const frame = window.requestAnimationFrame;
    window.requestAnimationFrame = () => 0;
    document
      .querySelector<HTMLButtonElement>(".app-header button.primary")!
      .click();
    window.requestAnimationFrame = frame;
  });
  await expect(dialog(page)).toContainText("PDF-LAYOUT", { timeout: 8000 });
  await expect(dialog(page)).toContainText("等待超时");
  await expect(page.locator("body")).not.toHaveAttribute("data-prints", "1");
  await button(page, "重新导出").click();
  await expect(page.locator("body")).toHaveAttribute("data-prints", "1");
});

test("printing waits for the recovered SVG to be committed even if frames run first", async ({
  page,
}) => {
  let blocked = true;
  await page.route("**/assets/freeScene-*.js*", (r) =>
    blocked ? r.abort() : r.continue(),
  );
  await page.goto("/");
  await expect(page.locator(".art-error")).toBeVisible();
  await print(page);
  await expect(dialog(page)).toContainText("PDF-LAYER");
  blocked = false;
  // Run frame callbacks ahead of React's next scheduled render. Count
  // images inside window.print, not once the next screen update arrives.
  await page.evaluate(() => {
    const frame = window.requestAnimationFrame;
    const print = window.print;
    window.print = () => {
      window.requestAnimationFrame = frame;
      print();
    };
    window.requestAnimationFrame = (callback) => {
      queueMicrotask(() => callback(performance.now()));
      return 0;
    };
    document
      .querySelector<HTMLButtonElement>(".export-review .primary")!
      .click();
  });
  await expect(page.locator("body")).toHaveAttribute("data-prints", "1");
  await expect(page.locator("body")).toHaveAttribute("data-images", "3");
});

test("a stalled scene can recover without waiting for its original request", async ({
  page,
}) => {
  let requests = 0;
  await page.route("**/assets/freeScene-*.js*", (route) => {
    if (++requests === 1) return;
    return route.continue();
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await print(page);
  await expect(page.locator("body[data-prints], .export-review")).toHaveCount(
    1,
    { timeout: 21000 },
  );
  if (await dialog(page).count()) {
    await expect(dialog(page)).toContainText("PDF-LAYER");
    await button(page, "重新导出").click();
  }
  await expect(page.locator("body")).toHaveAttribute("data-images", "3", {
    timeout: 5000,
  });
  await expect(page.locator("body")).toHaveAttribute("data-prints", "1");
  expect(requests).toBe(2);
});

test("font retry replaces only the stalled subset and waits for its replacement", async ({
  page,
}) => {
  let stalled = "",
    retries = 0;
  await page.route("**/*.woff2*", (route) => {
    const url = new URL(route.request().url());
    if (!stalled) {
      stalled = url.pathname;
      return;
    }
    if (url.searchParams.has("font-retry")) {
      expect(url.pathname).toBe(stalled);
      retries++;
    }
    return route.continue();
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await print(page);
  await expect(dialog(page)).toContainText("PDF-FONT", { timeout: 21000 });
  await expect(dialog(page)).toContainText("等待超时");
  await page.evaluate(() => {
    const print = window.print;
    window.print = () => {
      document.body.dataset.incomplete = String(
        [...document.fonts].filter(
          (f) => f.status === "error" || f.status === "loading",
        ).length,
      );
      print();
    };
  });
  await button(page, "重新导出").click();
  await expect(page.locator("body")).toHaveAttribute("data-prints", "1", {
    timeout: 5000,
  });
  await expect(page.locator("body")).toHaveAttribute("data-incomplete", "0");
  expect(retries).toBe(1);
});

test("the startup fallback lets a reader reopen the editor after a failed download", async ({
  page,
}) => {
  await page.route("**/assets/index-*.js", (route) => route.abort(), {
    times: 1,
  });
  await page.goto("/");
  const reload = page.getByRole("link", { name: "重新加载", exact: true });
  await expect(reload).toBeVisible({ timeout: 17000 });
  await reload.click();
  await expect(page.locator(".app-header button.primary")).toBeVisible();
  await expect(reload).toHaveCount(0);
});
