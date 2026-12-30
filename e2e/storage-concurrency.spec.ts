import { test, expect, type Page } from "@playwright/test";

test("switching color controls by pointer or keyboard cancels the previous sampler", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "主题颜色", exact: true }).click();
  await page.getByRole("button", { name: "画布取色", exact: true }).click();
  await page.getByRole("button", { name: "正文颜色", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "主题调色板", exact: true }),
  ).toHaveCount(0);
  await expect(page.locator("body")).not.toHaveClass(/color-picking/);
  await page.getByRole("button", { name: "画布取色", exact: true }).click();
  await page.getByRole("button", { name: "主题颜色", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("dialog", { name: "正文调色板", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("dialog", { name: "主题调色板", exact: true }),
  ).toBeVisible();
  await expect(page.locator("body")).not.toHaveClass(/color-picking/);
});

test("a stale tab preserves another tab's resume and keeps conflicting local text available", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await expect(page.getByRole("status").first()).toContainText("已保存");
  const second = await context.newPage();
  await second.goto("/");
  await expect(second.getByRole("status").first()).toContainText("已保存");
  await page.getByLabel("简历名称", { exact: true }).fill("标签一已保存的内容");
  await expect(page.getByRole("status").first()).toContainText("已保存");
  await second
    .getByLabel("简历名称", { exact: true })
    .fill("标签二未覆盖的内容");
  await expect(second.getByRole("status").first()).toContainText("保存失败");
  await expect(second.getByText(/另一标签页已修改这份简历/)).toBeVisible();
  await expect(second.getByLabel("简历名称", { exact: true })).toHaveValue(
    "标签二未覆盖的内容",
  );
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("diyjobresume.docs.v1")!).items[0].name,
    ),
  ).toBe("标签一已保存的内容");
  await second.close();
});

test("AI panel is fetched on demand and aborts a connectivity check when closed", async ({
  page,
}) => {
  const chunks: string[] = [];
  page.on("request", (request) => {
    if (/\/assets\/AgentPanel-[^/]+\.js/.test(request.url()))
      chunks.push(request.url());
  });
  await page.goto("/");
  await expect(page.getByLabel("简历名称", { exact: true })).toBeVisible();
  expect(chunks).toEqual([]);
  await page.getByRole("button", { name: "排版助手", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "接口设置", exact: true }),
  ).toBeVisible();
  expect(chunks).toHaveLength(1);
  await page.getByRole("button", { name: "接口设置", exact: true }).click();
  await page
    .getByLabel("接口地址", { exact: true })
    .fill("https://ai-test.invalid/v1");
  await page.evaluate(() => {
    const original = window.fetch;
    window.fetch = (input, options) => {
      if (!String(input).startsWith("https://ai-test.invalid"))
        return original(input, options);
      (window as any).pendingAI = true;
      return new Promise((_resolve, reject) => {
        options?.signal?.addEventListener(
          "abort",
          () => {
            (window as any).aiAborted = true;
            reject(new DOMException("Aborted", "AbortError"));
          },
          { once: true },
        );
      });
    };
  });
  await page.getByRole("button", { name: "测试连接", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).pendingAI))
    .toBe(true);
  await page.getByRole("button", { name: "关闭排版助手", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).aiAborted))
    .toBe(true);
});

const docsKey = "diyjobresume.docs.v1";
const nameField = (p: Page) => p.getByLabel("简历名称", { exact: true });
const action = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const names = (p: Page) =>
  p.evaluate(
    (key) =>
      JSON.parse(localStorage.getItem(key)!).items.map(
        (item: { doc: { name: string } }) => item.doc.name,
      ),
    docsKey,
  );
async function openReady(p: Page) {
  await p.goto("/");
  await expect(p.locator(".save-state")).toHaveText("已保存到本机");
}

// Hold the same lock as the application to force overlapping writes without sleeps.
async function holdWrites(page: Page, key = docsKey) {
  await page.evaluate(
    (key) =>
      new Promise<void>((held) => {
        void navigator.locks.request(
          key,
          () =>
            new Promise<void>((release) => {
              window.addEventListener("release-test-lock", () => release(), {
                once: true,
              });
              held();
            }),
        );
      }),
    key,
  );
  return {
    waiting: async (n: number) =>
      expect
        .poll(() =>
          page.evaluate(
            async (key) =>
              (await navigator.locks.query()).pending?.filter(
                (lock) => lock.name === key,
              ).length ?? 0,
            key,
          ),
        )
        .toBeGreaterThanOrEqual(n),
    release: () =>
      page.evaluate(() => window.dispatchEvent(new Event("release-test-lock"))),
  };
}

test("simultaneous saves serialize, preserve both revisions on request and never replay stale text", async ({
  page,
  context,
}) => {
  await openReady(page);
  const other = await context.newPage();
  await openReady(other);
  const original = await names(page);
  const lock = await holdWrites(page);
  await nameField(page).fill("窗口一初稿");
  await nameField(page).press("Control+s");
  await lock.waiting(1);
  await nameField(other).fill("窗口二原稿");
  await nameField(other).press("Control+s");
  await lock.waiting(2);
  await nameField(page).fill("窗口一终稿");
  expect(await names(page)).toEqual(original);
  await lock.release();
  await expect(action(other, "另存副本")).toBeVisible();
  await expect(nameField(other)).toHaveValue("窗口二原稿");
  expect(await names(page)).toEqual(["窗口一终稿"]);
  await action(other, "另存副本").click();
  await expect(nameField(other)).toHaveValue("窗口二原稿 副本");
  await expect(other.locator(".save-state")).toHaveText("已保存到本机");
  await other.reload();
  await expect(nameField(other)).toHaveValue("窗口二原稿 副本");
  expect(await names(page)).toEqual(["窗口二原稿 副本", "窗口一终稿"]);
});

test("two tabs committing different documents keep both changes without a conflict", async ({
  page,
  context,
}) => {
  await openReady(page);
  const first = await nameField(page).inputValue();
  await action(page, "我的简历").click();
  await action(page, "新建").click();
  await expect(nameField(page)).not.toHaveValue(first);
  const other = await context.newPage();
  await openReady(other);
  await action(page, "我的简历").click();
  await page.getByRole("menuitemradio", { name: first }).click();
  await expect(nameField(page)).toHaveValue(first);
  const lock = await holdWrites(page);
  await nameField(page).fill("甲文档");
  await nameField(other).fill("乙文档");
  await lock.waiting(2);
  await lock.release();
  for (const p of [page, other])
    await expect(p.locator(".save-state")).toHaveText("已保存到本机");
  await expect.poll(() => names(page)).toEqual(["乙文档", "甲文档"]);
});

test("a delayed delete never discards edits made while waiting for storage", async ({
  page,
}) => {
  await openReady(page);
  const before = await nameField(page).inputValue();
  await action(page, "我的简历").click();
  await action(page, "新建").click();
  await expect(nameField(page)).not.toHaveValue(before);
  const lock = await holdWrites(page);
  await action(page, "我的简历").click();
  await action(page, "删除").click();
  await action(page, "确定删除？").click();
  await lock.waiting(1);
  await nameField(page).fill("删除前的修改");
  await lock.release();
  await expect.poll(() => names(page)).toEqual(["删除前的修改", before]);
});

test("without Web Locks an edited draft deleted in another tab can only return as a new copy", async ({
  page,
  context,
}) => {
  await context.addInitScript(() =>
    Object.defineProperty(navigator, "locks", { value: undefined }),
  );
  await openReady(page);
  const first = await nameField(page).inputValue();
  await action(page, "我的简历").click();
  await action(page, "新建").click();
  await expect(nameField(page)).not.toHaveValue(first);
  const other = await context.newPage();
  await openReady(other);
  await action(page, "我的简历").click();
  await action(page, "删除").click();
  await action(page, "确定删除？").click();
  await expect(nameField(page)).toHaveValue(first);
  await nameField(other).fill("仍在编辑");
  await action(other, "另存副本").click();
  await expect.poll(() => names(page)).toEqual(["仍在编辑 副本", first]);
});

test("manual workshop saves wait for the same lock and use the latest design", async ({
  page,
}) => {
  await openReady(page);
  await page.getByRole("tab", { name: "模板制造" }).click();
  const name = page.getByLabel("模板名称", { exact: true });
  await expect(name).toBeVisible();
  const lock = await holdWrites(page, "diyjobresume.templates.v1");
  const draftName = () =>
    page.evaluate(
      () =>
        JSON.parse(
          localStorage.getItem("diyjobresume.template-draft.v1") ?? "null",
        )?.name,
    );
  const initial = await draftName();
  await name.fill("设计初稿");
  await name.press("Control+s");
  expect(await draftName()).toBe(initial);
  await lock.waiting(1);
  await name.fill("设计终稿");
  await lock.release();
  await expect.poll(draftName).toBe("设计终稿");
});

test("workshop autosaves use the template lock and allow both conflicting designs to be saved", async ({
  page,
  context,
}) => {
  await openReady(page);
  const other = await context.newPage();
  await openReady(other);
  const lock = await holdWrites(page, "diyjobresume.templates.v1");
  for (const [i, p] of [page, other].entries()) {
    await p.getByRole("tab", { name: "模板制造" }).click();
    await p.getByLabel("模板名称", { exact: true }).fill("设计" + i);
    await lock.waiting(i + 1);
  }
  await lock.release();
  await expect(action(other, "另存为新模板")).toBeVisible();
  await action(page, "保存模板").click();
  await expect(action(page, "编辑模板 设计0")).toBeVisible();
  await action(other, "另存为新模板").click();
  await expect(action(other, "编辑模板 设计1")).toBeVisible();
  await expect(action(other, "编辑模板 设计0")).toBeVisible();
});

test("a cleared browser library can start fresh without reviving the old document", async ({
  page,
}) => {
  await openReady(page);
  await nameField(page).fill("原有草稿");
  await expect(page.locator(".save-state")).toHaveText("已保存到本机");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await nameField(page).fill("重建后");
  await expect.poll(() => names(page)).toEqual(["重建后"]);
});

test("when IndexedDB is unavailable the editor keeps saving and checks other tabs", async ({
  context,
  page,
}) => {
  await context.addInitScript(() =>
    Object.defineProperty(window, "indexedDB", {
      get() {
        throw new DOMException("blocked", "SecurityError");
      },
    }),
  );
  await openReady(page);
  const other = await context.newPage();
  await openReady(other);
  await nameField(page).fill("已写入");
  await expect.poll(() => names(other)).toEqual(["已写入"]);
  await nameField(other).fill("保留这份");
  await expect(action(other, "另存副本")).toBeVisible();
  expect(await names(page)).toEqual(["已写入"]);
});
