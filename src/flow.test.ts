import { describe, it, expect } from "vitest";
import {
  initialResume,
  parseMarkdown,
  toMarkdown,
  readResume,
  applyTemplate,
  insertModule,
  paginate,
  currentPieces,
  moveGroup,
  moveGroupToBoundary,
  snapToBlockBoundary,
  resolveDropBoundary,
  blockRange,
} from "./flow";
import { inline } from "./render";
const measure = (_: unknown, text: string) =>
  Math.max(20, Math.ceil(text.length / 20) * 20);
describe("continuous document", () => {
  it("adds and removes pages solely from content", () => {
    const lines = parseMarkdown(
      Array.from({ length: 20 }, (_, i) => "- 第" + i + "项").join("\n"),
    );
    expect(paginate(lines, 100, measure)).toHaveLength(4);
    expect(paginate(lines.slice(0, 2), 100, measure)).toHaveLength(1);
    expect(paginate([], 100, measure)).toEqual([[]]);
  });
  it("splits a paragraph without losing or duplicating any text", () => {
    const text = "这是跨页段落😀".repeat(90),
      lines = parseMarkdown(text),
      pages = paginate(lines, 100, measure);
    expect(pages.length).toBeGreaterThan(3);
    expect(
      pages
        .flat()
        .map((p) => p.line.text.slice(p.start, p.end))
        .join(""),
    ).toBe(text);
    for (const page of pages)
      expect(page.reduce((n, p) => n + p.height, 0)).toBeLessThanOrEqual(100);
  });
  it("keeps a heading with the following short paragraph", () => {
    const lines = parseMarkdown("填充\n填充\n填充\n填充\n## 标题\n正文");
    const pages = paginate(lines, 100, measure);
    expect(pages[1].map((p) => p.line.text)).toEqual(["标题", "正文"]);
  });
  it("shows the latest line before the stale pages are repaginated", () => {
    const text = "这是跨页段落".repeat(60),
      lines = parseMarkdown(text),
      pages = paginate(lines, 100, measure),
      stale = pages.flat();
    expect(stale.length).toBeGreaterThan(1);
    // 分页还没重算：lines 已经带着新输入，片段仍指向旧行。
    const typed = lines.map((line) => ({ ...line, text: line.text + "abc" })),
      fresh = currentPieces(stale, typed);
    expect(fresh.map((p) => p.line)).toEqual(
      Array(stale.length).fill(typed[0]),
    );
    // 中间段的起止不变，只有末段的 end 跟到新的行尾，拼起来仍是完整的新文本。
    expect(fresh.map((p) => p.line.text.slice(p.start, p.end)).join("")).toBe(
      typed[0].text,
    );
    expect(fresh[0].start).toBe(0);
    expect(fresh.slice(0, -1).map((p) => p.end)).toEqual(
      stale.slice(0, -1).map((p) => p.end),
    );
    expect(fresh.at(-1)!.end).toBe(typed[0].text.length);
  });
  it("keeps pieces whose line is unchanged or missing", () => {
    const lines = parseMarkdown("第一行\n第二行"),
      page = paginate(lines, 100, measure)[0],
      [first, second] = lines;
    expect(currentPieces(page, lines)).toEqual(page);
    const shorter = [{ ...first, text: "第一" }, second];
    const fresh = currentPieces(page, shorter);
    expect(fresh[0]).toMatchObject({ line: shorter[0], end: 2 });
    expect(fresh[1]).toBe(page[1]);
    expect(currentPieces(page, [])).toEqual(page);
    expect(currentPieces([], lines)).toEqual([]);
  });
  it("ignores blank lines for page count", () =>
    expect(paginate(parseMarkdown("\n".repeat(100)), 100, measure)).toEqual([
      [],
    ]));
  it("roundtrips the supported markdown without changing content", () => {
    const doc = initialResume();
    expect(toMarkdown(parseMarkdown(toMarkdown(doc.lines)))).toBe(
      toMarkdown(doc.lines),
    );
  });
  it("keeps stable line ids after an inserted source line", () => {
    const a = parseMarkdown("# 名字\n## 教育\n学校");
    const b = parseMarkdown("# 名字\n联系方式\n## 教育\n学校", a);
    expect(b[2].id).toBe(a[1].id);
    expect(b[3].id).toBe(a[2].id);
  });
  it("template changes preserve edited content and images", () => {
    const doc = initialResume();
    doc.lines[0].text = "自定义姓名";
    for (const template of ["blue", "black", "ribbon"] as const) {
      const next = applyTemplate(doc, template);
      expect(next.lines).toEqual(doc.lines);
      expect(next.pictures).toEqual(doc.pictures);
    }
  });
  it("adds an entry under its existing heading, inheriting global style", () => {
    const doc = initialResume(),
      next = insertModule(doc, "工作经历", "### 新公司 | 2025\n- 新职责");
    expect(
      next.lines.filter((l) => l.kind === "section" && l.text === "实习经历"),
    ).toHaveLength(1);
    expect(
      next.lines.findIndex((l) => l.text === "新公司 | 2025"),
    ).toBeLessThan(next.lines.findIndex((l) => l.text === "项目经历"));
    expect(next.settings).toEqual(doc.settings);
  });
  it("snaps a section heading to block boundaries instead of landing inside another section", () => {
    const doc = initialResume();
    doc.lines = parseMarkdown("# 姓名\n## A\n### A1\nA正文\n## B\nB正文");
    const start = doc.lines[4].id;
    const boundary = snapToBlockBoundary(doc.lines, 2);
    expect(boundary).toBe(1);
    const next = moveGroupToBoundary(doc, start, boundary);
    expect(toMarkdown(next.lines)).toBe(
      "# 姓名\n## B\nB正文\n## A\n### A1\nA正文",
    );
  });
  it("ignores the dragged block's own range when snapping", () => {
    const doc = initialResume();
    doc.lines = parseMarkdown("# 姓名\n## A\n### A1\nA正文\n## B\nB正文");
    expect(snapToBlockBoundary(doc.lines, 2, doc.lines[4].id)).toBe(1);
  });
  it("keeps a normal line inside its own section", () => {
    const doc = initialResume();
    doc.lines = parseMarkdown("# 姓名\n## A\n- a1\n- a2\n## B\n- b1");
    const a1 = doc.lines[2].id;
    expect(blockRange(doc.lines, 2)).toEqual({ start: 1, end: 4 });
    // 想拖进 B 板块（下标 5 之前）→ 被限制在 A 板块末尾
    expect(resolveDropBoundary(doc.lines, a1, 5)).toBe(4);
    const next = moveGroupToBoundary(doc, a1, 4);
    expect(toMarkdown(next.lines)).toBe("# 姓名\n## A\n- a2\n- a1\n## B\n- b1");
  });
  it("does not let a normal line jump above its own section title", () => {
    const doc = initialResume();
    doc.lines = parseMarkdown("# 姓名\n## A\n- a1\n- a2\n## B\n- b1");
    const a2 = doc.lines[3].id;
    expect(resolveDropBoundary(doc.lines, a2, 0)).toBe(2);
    const next = moveGroupToBoundary(doc, a2, 2);
    expect(toMarkdown(next.lines)).toBe("# 姓名\n## A\n- a2\n- a1\n## B\n- b1");
  });
  it("keeps an already-valid block boundary untouched", () => {
    const doc = initialResume();
    doc.lines = parseMarkdown("# 姓名\n## A\n### A1\nA正文\n## B\nB正文");
    expect(snapToBlockBoundary(doc.lines, 4)).toBe(4);
    expect(snapToBlockBoundary(doc.lines, 0)).toBe(0);
  });
  it("drags a section together with its contents", () => {
    const doc = initialResume();
    doc.lines = parseMarkdown("# 姓名\n## A\n### A1\nA正文\n## B\nB正文");
    const next = moveGroup(doc, doc.lines[4].id, doc.lines[1].id);
    expect(toMarkdown(next.lines)).toBe(
      "# 姓名\n## B\nB正文\n## A\n### A1\nA正文",
    );
  });
  it("migrates v1 without inventing manual pages", () => {
    const doc = readResume({
      version: 1,
      name: "旧简历",
      pages: 8,
      blocks: [
        { kind: "header", title: "旧名字", body: "旧邮箱", page: 0, y: 0 },
        { kind: "skills", title: "技能", body: "• Java", page: 6, y: 50 },
      ],
    });
    expect(toMarkdown(doc.lines)).toContain("# 旧名字");
    expect(toMarkdown(doc.lines)).toContain("- Java");
    expect("pages" in doc).toBe(false);
  });
  it("validates imports and clamps typography", () => {
    const d = initialResume();
    expect(() =>
      readResume({ version: 2, lines: [{ kind: "script", text: "x" }] }),
    ).toThrow();
    d.settings.top = -90;
    d.settings.types.text.size = 500;
    expect(readResume(d).settings.top).toBe(12);
    expect(readResume(d).settings.types.text.size).toBe(300);
  });
  it("roundtrips editable JSON backups", () => {
    const d = initialResume();
    expect(readResume(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });
  it("renders inline formatting while escaping HTML and rejecting unsafe links", () => {
    expect(inline("**重点**")).toBe("<strong>重点</strong>");
    expect(inline("<img src=x onerror=alert(1)>")).toContain("&lt;img");
    expect(inline("[x](javascript:alert(1))")).not.toContain("<a");
  });
});

it("starts the whiteboard empty and preserves typed content across template changes", () => {
  const board = initialResume("blank");
  expect(board.name).toBe("空白简历");
  expect(board.pictures).toEqual([]);
  expect(toMarkdown(board.lines)).toBe("");
  const typed = { ...board, lines: parseMarkdown("# 我的名字\n\n我的经历") };
  expect(toMarkdown(applyTemplate(typed, "blue").lines)).toBe(
    "# 我的名字\n\n我的经历",
  );
  expect(toMarkdown(readResume(JSON.parse(JSON.stringify(typed))).lines)).toBe(
    "# 我的名字\n\n我的经历",
  );
});

it("creates independent QAQ examples with six canvas objects and no private history", () => {
  const first = initialResume(),
    second = initialResume();
  expect(first.name).toBe("炒肉多示例简历QAQ");
  expect(first.freeform!.pages[0]).toMatchObject({ width: 794, height: 1165 });
  expect(first.freeform!.pages[0].canvas.objects).toHaveLength(6);
  expect(first.freeformArchive).toBeUndefined();
  expect(first.freeformBaseline).toBeUndefined();
  expect(first.lines[0].id).not.toBe(second.lines[0].id);
  const contact = first.lines.find((line) =>
    line.text.includes("xxiaocr@gmail.com"),
  )!;
  expect(first.freeform!.sourceDesign![contact.id]).toEqual({
    dx: 12,
    fontSize: 14,
  });
  expect(Object.keys(first.freeform!.sourceDesign!)).toHaveLength(3);
  expect(
    Object.keys(first.freeform!.sourceDesign!).every((id) =>
      first.lines.some((line) => line.id === id),
    ),
  ).toBe(true);
});
it("reading an older source-only draft does not add the example decorations", () => {
  const old = initialResume();
  delete old.freeform;
  expect(readResume(old).freeform).toBeUndefined();
});

it("preserves explicit row alignment across Markdown changes and validated backups", () => {
  const doc = initialResume("blank");
  doc.lines = parseMarkdown("# 姓名\n## 教育背景\n正文");
  doc.lines[0].align = "left";
  doc.lines[1].align = "center";
  doc.lines[2].align = "right";
  const updated = parseMarkdown("# 修改姓名\n## 教育背景\n正文", doc.lines);
  expect(updated.map((line) => line.align)).toEqual([
    "left",
    "center",
    "right",
  ]);
  const backup = JSON.parse(JSON.stringify({ ...doc, lines: updated }));
  expect(readResume(backup).lines.map((line) => line.align)).toEqual([
    "left",
    "center",
    "right",
  ]);
  backup.lines[0].align = "invalid";
  expect(readResume(backup).lines[0].align).toBeUndefined();
});
