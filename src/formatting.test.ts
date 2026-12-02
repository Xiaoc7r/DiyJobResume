import { describe, it, expect } from "vitest";
import { markMarkdown, changeMarkdownKind, withColumns } from "./formatting";
import { inline, lineHtml } from "./render";
import {
  initialResume,
  applyTemplate,
  parseMarkdown,
  toMarkdown,
  readResume,
  templates,
  visibleTemplates,
} from "./flow";
import { skillLines } from "./samples";
describe("selection formatting", () => {
  it("toggles marks while preserving selection and surrounding text", () => {
    for (const mark of ["bold", "italic", "underline", "strike"] as const) {
      const a = markMarkdown("甲乙丙丁", 1, 3, mark);
      expect(inline(a.source).replace(/<[^>]+>/g, "")).toBe("甲乙丙丁");
      expect(markMarkdown(a.source, a.start, a.end, mark).source).toBe(
        "甲乙丙丁",
      );
    }
  });
  it("renders nested emphasis, Chinese punctuation, underline and strike safely", () => {
    expect(inline("***重点***")).toContain("<strong>重点</strong>");
    expect(inline("**背景：**中文")).toBe("<strong>背景：</strong>中文");
    expect(inline("<u>**重点**</u> ~~删除~~")).toBe(
      "<u><strong>重点</strong></u> <s>删除</s>",
    );
    expect(inline("<u><img src=x onerror=alert(1)></u>")).not.toContain("<img");
  });
  it("adds safe links and rejects script URLs", () => {
    expect(
      inline(markMarkdown("网站", 0, 2, "link", "https://example.com").source),
    ).toContain('href="https://example.com"');
    expect(() =>
      markMarkdown("网站", 0, 2, "link", "javascript:alert(1)"),
    ).toThrow();
  });
  it("changes only the selected lines including h6 and ordered lists", () => {
    expect(changeMarkdownKind("标题\n内容\n末尾", 0, 2, "h6").source).toBe(
      "###### 标题\n内容\n末尾",
    );
    expect(changeMarkdownKind("标题\n内容\n末尾", 0, 6, "ordered").source).toBe(
      "1. 标题\n2. 内容\n末尾",
    );
    const source = "#### 四\n##### 五\n###### 六\n1. 甲\n2. 乙";
    expect(toMarkdown(parseMarkdown(source))).toBe(source);
  });
  it("keeps all column contents when reducing columns", () => {
    const l = parseMarkdown("### 公司 | 岗位 | 日期")[0];
    expect(withColumns(l, 2).text).toBe("公司 | 岗位 · 日期");
    expect(withColumns(l, 1).text).toBe("公司 · 岗位 · 日期");
    expect(lineHtml(l, undefined, "black").indexOf("公司")).toBeLessThan(
      lineHtml(l, undefined, "black").indexOf("日期"),
    );
  });
  it("accepts sub-10 and fractional font sizes through backups", () => {
    const d = initialResume();
    d.settings.types.text.size = 7.5;
    expect(readResume(d).settings.types.text.size).toBe(7.5);
  });
});
describe("requested examples", () => {
  for (const template of [
    "blue",
    "black",
    "ribbon",
    "academic",
    "teal",
    "violet",
  ] as const)
    it(template + " uses the requested project and original skills", () => {
      const doc = initialResume(template),
        source = toMarkdown(doc.lines);
      expect(source).toContain("DoVideoAI");
      expect(source).not.toContain("CityHub");
      expect(source).toContain("123 4567 8910");
      expect(readResume(doc).template).toBe(template);
      expect(source).toContain("github.com/Xiaoc7r");
      expect(source).toContain("xxiaocr@gmail.com");
      const start = doc.lines.findIndex(
        (l) => l.kind === "section" && l.text === "专业技能",
      );
      expect(
        doc.lines
          .slice(
            start + 1,
            doc.lines.findIndex(
              (l) => l.kind === "section" && l.text === "专业奖项",
            ),
          )
          .filter((l) => l.kind === "bullet")
          .map((l) => inline(l.text).replace(/<[^>]+>/g, "")),
      ).toEqual(skillLines);
      expect(
        applyTemplate(initialResume(), template).lines.map((l) => l.text),
      ).toEqual(doc.lines.map((l) => l.text));
    });
});

describe("template defaults and CSS backups", () => {
  it("uses the requested template order and common typography", () => {
    expect(visibleTemplates.map((t) => t.id)).toEqual([
      "blue",
      "ribbon",
      "noir",
      "harbor",
      "teal",
      "violet",
      "purplebar",
      "folio",
      "grove",
      "black",
      "academic",
      "blank",
      "stamp",
      "prism",
      "moon",
    ]);
    const first = initialResume();
    for (const t of templates.filter((t) => t.id !== "blank")) {
      const doc = initialResume(t.id);
      expect(toMarkdown(doc.lines)).toBe(toMarkdown(first.lines));
      expect(doc.settings.types).toEqual(first.settings.types);
    }
  });
  it("keeps the retired template readable in existing drafts", () => {
    const draft = initialResume("reexam");
    expect(readResume(JSON.parse(JSON.stringify(draft)))).toMatchObject({
      template: "reexam",
      settings: { accent: draft.settings.accent },
    });
  });
  it("preserves CSS backups and migrates older drafts without CSS", () => {
    const doc = initialResume();
    doc.settings.customCss = "code { color: red; }";
    expect(readResume(JSON.parse(JSON.stringify(doc))).settings.customCss).toBe(
      doc.settings.customCss,
    );
    const old = JSON.parse(JSON.stringify(doc));
    delete old.settings.customCss;
    expect(readResume(old).settings.customCss).toBe("");
  });
});
