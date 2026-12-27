import { test, expect, type Page } from "@playwright/test";

async function seed(page: Page, source: string) {
  await page.goto("/");
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  await page.getByLabel("Markdown 简历内容").fill(source);
  await page.getByRole("tab", { name: "简单编辑", exact: true }).click();
}
async function select(
  page: Page,
  first: number,
  start: number,
  last: number,
  end: number,
) {
  await page.locator("[data-simple]").nth(first).focus();
  await page.evaluate(
    ([first, start, last, end]) => {
      const rows = document.querySelectorAll("[data-simple]");
      function point(index: number, offset: number): [Node, number] {
        const walker = document.createTreeWalker(
          rows[index],
          NodeFilter.SHOW_TEXT,
        );
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if (offset <= n.textContent!.length) return [n, offset];
          offset -= n.textContent!.length;
        }
        throw Error("invalid selection");
      }
      getSelection()!.setBaseAndExtent(
        ...point(first, start),
        ...point(last, end),
      );
    },
    [first, start, last, end],
  );
}

async function paste(page: Page, text: string) {
  await page.evaluate((text) => {
    const data = new DataTransfer();
    data.setData("text/plain", text);
    document.activeElement!.dispatchEvent(
      new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: data,
      }),
    );
  }, text);
}
test("multi-line paste replaces a backward selection once and resumes before the suffix", async ({
  page,
}) => {
  await seed(page, "# 姓名\n- **开头**旧文\n中间\n- 末尾*保留*\n## 后续");
  await select(page, 3, 2, 1, 2);
  await paste(page, "第一\r\n第二\r\n第三");
  await page.keyboard.insertText("!");
  const rows = page.locator("[data-simple]");
  await expect(rows).toHaveText([
    "姓名",
    "开头第一",
    "第二",
    "第三!保留",
    "后续",
  ]);
  await expect(rows.nth(1)).toHaveClass(/simple-bullet/);
  await expect(rows.nth(3).locator("em")).toHaveText("保留");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await expect(rows).toHaveText([
    "姓名",
    "开头旧文",
    "中间",
    "末尾保留",
    "后续",
  ]);
});
test("pasting newlines at a caret produces editable rows and supports select-all paste", async ({
  page,
}) => {
  await seed(page, "## 标题\n原尾");
  await select(page, 1, 1, 1, 1);
  await paste(page, "甲\n乙");
  await page.keyboard.insertText("!");
  const rows = page.locator("[data-simple]");
  await expect(rows).toHaveText(["标题", "原甲", "乙!尾"]);
  await page.keyboard.press("Control+a");
  await paste(page, "# 新姓名\n\n## 项目\n- [作品](https://example.org)\n");
  await page.keyboard.insertText("末行");
  await expect(rows).toHaveText(["新姓名", "项目", "作品", "末行"]);
  await expect(rows.nth(2).locator("a")).toHaveAttribute(
    "href",
    "https://example.org",
  );
});
test("mixed marks toggle as one selection without leaking syntax or breaking columns", async ({
  page,
}) => {
  await seed(
    page,
    "前**粗体**普通*斜体*后\n### 单位 | [职位](https://example.org) | 时间",
  );
  const rows = page.locator("[data-simple]");
  await select(page, 0, 1, 1, 4);
  for (const label of ["加粗", "斜体", "下划线", "删除线"]) {
    await page.getByRole("button", { name: label, exact: true }).click();
    await expect(page.locator(".paper-workspace .row-text").first()).toHaveText(
      "前粗体普通斜体后",
    );
  }
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  await page.getByRole("tab", { name: "简单编辑", exact: true }).click();
  await expect(rows.first()).toHaveText("前粗体普通斜体后");
  await expect(rows.nth(1).locator(".entry-cell")).toHaveText([
    "单位",
    "职位",
    "时间",
  ]);
  await expect(rows.nth(1).locator("a")).toHaveAttribute(
    "href",
    "https://example.org",
  );
  for (const tag of ["strong", "em", "u", "s"]) {
    expect((await rows.first().locator(tag).allTextContents()).join("")).toBe(
      "粗体普通斜体后",
    );
  }
  await select(page, 0, 1, 0, 8);
  await page.keyboard.press("Control+b");
  await expect(rows.first().locator("strong,b")).toHaveCount(0);
  await expect(rows.first()).toHaveText("前粗体普通斜体后");
});
test("PDF contains actual URI annotations for typed contacts and named links", async ({
  page,
}) => {
  await seed(
    page,
    "# 姓名\n123丨user@example.com丨https://example.org/profile\n## 项目\n[查看作品](https://example.org/work)",
  );
  await page.evaluate(() => document.fonts.ready);
  // Simulate an open page-level overlay and a focused preview frame.
  await page.evaluate(() => {
    const overlay = document.createElement("div");
    overlay.className = "test-overlay";
    overlay.style.cssText =
      "position:fixed;top:0;width:100%;height:3px;background:black";
    document.body.append(overlay);
    document.querySelector<HTMLElement>(".page-frame")!.style.outline =
      "2px solid black";
  });
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".test-overlay")).toBeHidden();
  await expect(page.locator(".page-frame").first()).toHaveCSS(
    "outline-style",
    "none",
  );
  await page.emulateMedia({ media: "screen" });
  const pdf = await page.pdf({
    printBackground: true,
    preferCSSPageSize: true,
  });
  const data = pdf.toString("latin1");
  for (const url of [
    "mailto:user@example.com",
    "https://example.org/profile",
    "https://example.org/work",
  ])
    expect(data.includes("/URI (" + url + ")"), url).toBe(true);
  await expect(page.locator(".paper-workspace a")).toHaveCount(1);
});

test("print excludes floating hosts outside the app and restores inline styles on cancel", async ({
  page,
}) => {
  await seed(page, "# 姓名\n联系 user@example.com");
  await page.evaluate(() => {
    for (const parent of [
      document.documentElement,
      document.body,
      document.getElementById("root")!,
    ]) {
      const host = document.createElement("div");
      host.className = "foreign-host";
      host.style.cssText =
        "position:fixed;top:-6px;left:50%;width:100px;height:12px;background:black;border-radius:10px";
      if (parent !== document.documentElement)
        host.style.setProperty("display", "flex", "important");
      parent.append(host);
    }
  });
  const hosts = page.locator(".foreign-host");
  await page.emulateMedia({ media: "print" });
  await expect(hosts.last()).toBeHidden();
  for (let i = 0; i < 2; i++) {
    await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
    await expect(page.locator(".foreign-host:visible")).toHaveCount(0);
    await expect(page.locator(".paper-workspace a")).toHaveCount(1);
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    await expect(page.locator(".paper-workspace a")).toHaveCount(0);
  }
  await page.emulateMedia({ media: "screen" });
  await expect(page.locator(".foreign-host:visible")).toHaveCount(3);
  await expect(hosts.first()).toHaveCSS("display", "flex");
  expect(
    await hosts
      .first()
      .evaluate((el) =>
        (el as HTMLElement).style.getPropertyPriority("display"),
      ),
  ).toBe("important");
});

test("formatted contacts keep their complete PDF destinations", async ({
  page,
}) => {
  await seed(
    page,
    "邮箱：**abc**@example.com | https://example.org/**profile**\n### [项目](https://example.org/demo) | `ignore@example.org`",
  );
  await page.evaluate(() => document.fonts.ready);
  const paper = page.locator(".paper-workspace");
  const original = await paper.innerHTML();
  const data = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
  for (const url of [
    "mailto:abc@example.com",
    "https://example.org/profile",
    "https://example.org/demo",
  ])
    expect(data.includes("/URI (" + url + ")"), url).toBe(true);
  expect(data.includes("/URI (mailto:ignore@example.org)")).toBe(false);
  expect(await paper.innerHTML()).toBe(original);
});

test("paste in the middle of a paginated paragraph preserves both ends", async ({
  page,
}) => {
  const source = "开头" + "甲".repeat(6800) + "结尾";
  await seed(page, source);
  await page.evaluate(() => document.fonts.ready);
  const part = page.locator(".paper-workspace [data-edit]").nth(1);
  await part.focus();
  const split = await part.evaluate((el) => {
    const node = el.querySelector(".ink")!.firstChild!;
    getSelection()!.setBaseAndExtent(node, 3, node, 3);
    return Number(el.getAttribute("data-part")) + 3;
  });
  expect(split).toBeGreaterThan(3);
  await paste(page, "A\n## 新板块\nB");
  const rows = page.locator("[data-simple]");
  await expect(rows).toHaveCount(3);
  await page.keyboard.insertText("!");
  await expect(rows).toHaveText([
    source.slice(0, split) + "A",
    "新板块",
    "B!" + source.slice(split),
  ]);
  await expect(rows.nth(1)).toHaveClass(/simple-section/);
});

test("backspace after a link keeps the insertion point at the join", async ({
  page,
}) => {
  await seed(page, "[前](https://example.org)\n后缀");
  await select(page, 1, 0, 1, 0);
  await page.keyboard.press("Backspace");
  await page.keyboard.insertText("!");
  await expect(page.locator("[data-simple]")).toHaveText(["前!后缀"]);
});

test("late file read cannot replace a newer edit", async ({ page }) => {
  await seed(page, "原文");
  await page.evaluate(() => {
    File.prototype.text = () =>
      new Promise<string>((resolve) =>
        window.addEventListener("finish-read", () => resolve("旧文件"), {
          once: true,
        }),
      );
  });
  await page.locator('input[accept=".json,.md,.txt"]').setInputFiles({
    name: "slow.md",
    mimeType: "text/plain",
    buffer: Buffer.from("旧文件"),
  });
  await select(page, 0, 2, 0, 2);
  await page.keyboard.insertText("新内容");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-read")));
  await expect(page.locator("[data-simple]")).toHaveText(["原文新内容"]);
});

test("Ctrl+P in free mode cleans up failed prints and supports retry", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("diyjobresume.pdfDestination.seen", "1");
    let first = true;
    window.print = () => {
      if (first) {
        first = false;
        throw new Error("print unavailable");
      }
      document.body.dataset.printed = document
        .querySelector(".free-print")
        ?.textContent?.includes("示例姓名")
        ? "yes"
        : "empty";
      window.dispatchEvent(new Event("afterprint"));
    };
  });
  await seed(page, "# 示例姓名\n## 经历\n内容");
  await page.getByRole("tab", { name: "自由模式", exact: true }).click();
  await expect(page.locator(".free-canvas-host")).toBeVisible();
  const title = await page.title();
  await page.keyboard.press("Control+p");
  await expect(page.getByText(/导出准备失败/)).toBeVisible();
  await expect(page).toHaveTitle(title);
  await expect(page.locator(".free-print .resume-paper")).toHaveCount(0);
  await expect(page.locator(".is-printing")).toHaveCount(0);
  await page.keyboard.press("Control+p");
  await expect(page.locator("body")).toHaveAttribute("data-printed", "yes");
  await expect(page.locator(".free-print .resume-paper")).toHaveCount(0);
});

test("export stops if the document changes while print layout is pending", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("diyjobresume.pdfDestination.seen", "1");
    window.print = () => {
      document.body.dataset.printed = "yes";
    };
  });
  await seed(page, "原内容");
  await page.evaluate(() => {
    const row = document.querySelector<HTMLElement>(
      ".paper-workspace [data-edit]",
    )!;
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "p", ctrlKey: true }),
    );
    row.textContent = "修改后的内容";
    row.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page.getByText("简历或模式已变化，请重新导出。")).toBeVisible();
  await expect(page.locator("body")).not.toHaveAttribute("data-printed", "yes");
  await expect(page.locator("[data-simple]")).toHaveText("修改后的内容");
});

test("typing in one row leaves untouched Markdown intact", async ({ page }) => {
  await seed(page, "__保留原来的写法__\n下方");
  const unchanged = await page
    .locator(".paper-workspace strong")
    .elementHandle();
  await select(page, 1, 2, 1, 2);
  await page.keyboard.insertText("!");
  await expect(page.locator(".paper-workspace [data-edit]").last()).toHaveText(
    "下方!",
  );
  expect(await unchanged!.evaluate((node) => node.isConnected)).toBe(true);
  await page.getByRole("tab", { name: "Markdown", exact: true }).click();
  await expect(page.getByLabel("Markdown 简历内容")).toHaveValue(
    "__保留原来的写法__\n下方!",
  );
  await page
    .getByLabel("Markdown 简历内容")
    .fill("__保留原来的写法__\n下方更新");
  expect(await unchanged!.evaluate((node) => node.isConnected)).toBe(true);
});

test("paper Enter splits at the caret and continues an ordered list", async ({
  page,
}) => {
  await seed(page, "3. 之前之后");
  const row = page.locator(".paper-workspace [data-edit]").first();
  await row.focus();
  await row.evaluate((el) => {
    const text = el.querySelector(".ink")!.firstChild!;
    getSelection()!.setBaseAndExtent(text, 2, text, 2);
  });
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("新");
  await expect(page.locator("[data-simple]")).toHaveText(["之前", "新之后"]);
  await expect(page.locator("[data-simple]").last()).toHaveAttribute(
    "data-order",
    "4",
  );
});

test("JSON backups with a BOM, uppercase extension and no lines remain editable", async ({
  page,
}) => {
  await seed(page, "原文");
  await page.locator('input[accept=".json,.md,.txt"]').setInputFiles({
    name: "empty.JSON",
    mimeType: "application/json",
    buffer: Buffer.from('\uFEFF{"version":2,"name":"空备份","lines":[]}'),
  });
  const row = page.locator(".paper-workspace [data-edit]");
  await expect(row).toHaveText("");
  await row.click();
  await page.keyboard.press("Backspace");
  await page.keyboard.insertText("新内容");
  await expect(page.locator("[data-simple]")).toHaveText("新内容");
});

test("a single-line paste cannot make a saved document unreadable", async ({
  page,
}) => {
  await seed(page, "原文");
  await select(page, 0, 2, 0, 2);
  await paste(page, "x".repeat(149999));
  await expect(page.locator("[data-simple]")).toHaveText("原文");
});

test.describe("Windows PDF destination guidance", () => {
  test.use({
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/159.0.0.0",
  });
  test("only remembers a confirmed tip and preserves the one-click path afterwards", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.print = () => {
        document.body.dataset.printed = "yes";
        window.dispatchEvent(new Event("afterprint"));
      };
    });
    await page.goto("/");
    const exportButton = page
      .locator(".app-header")
      .getByRole("button", { name: "导出 PDF", exact: true });
    await exportButton.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Microsoft Print to PDF");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(page.locator("body")).not.toHaveAttribute(
      "data-printed",
      "yes",
    );
    await exportButton.click();
    await dialog.getByRole("button", { name: "继续导出" }).click();
    await expect(page.locator("body")).toHaveAttribute("data-printed", "yes");
    await page.reload();
    await exportButton.click();
    await expect(page.locator("body")).toHaveAttribute("data-printed", "yes");
    await expect(dialog).toHaveCount(0);
  });
});
