// @vitest-environment jsdom
import { expect, it } from "vitest";
import { textRangeOf } from "./editorDom";
import { editableText, inline } from "./render";
import { toggleRichMark } from "./richMarks";
import { replaceRows } from "./replaceRows";
import { parseMarkdown, toMarkdown } from "./flow";

it("keeps tags, colors and links through overlapping mixed selections", () => {
  const editor = document.createElement("div");
  editor.className = "simple-editor";
  const row = document.createElement("div");
  row.dataset.simple = "row";
  editor.append(row);
  const source =
    '前**加粗**与*倾斜*，<span style="color:#123456">色彩</span>[网站](https://example.org) `SQL`后';
  row.innerHTML = inline(source);
  const text = row.textContent!;
  const tags = {
    bold: "strong",
    italic: "em",
    underline: "u",
    strike: "s",
  } as const;
  function flags(tag: string) {
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    const result: boolean[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      result.push(
        ...Array(node.textContent!.length).fill(
          !!node.parentElement?.closest(tag),
        ),
      );
    }
    return result;
  }
  const expected = Object.fromEntries(
    Object.values(tags).map((tag) => [tag, flags(tag)]),
  );
  for (const [mark, start, end] of [
    ["bold", 1, 13],
    ["italic", 0, 10],
    ["strike", 4, 12],
    ["underline", 2, 15],
    ["italic", 3, 14],
    ["strike", 1, 10],
    ["bold", 2, 7],
    ["underline", 1, 12],
    ["bold", 0, 15],
    ["bold", 0, 15],
  ] as const) {
    const target = expected[tags[mark]];
    target.fill(!target.slice(start, end).every(Boolean), start, end);
    toggleRichMark(editor, textRangeOf(editor, start, end, true)!, mark);
    const source = editableText(row);
    row.innerHTML = inline(source);
    expect(row.textContent, source).toBe(text);
    for (const [tag, values] of Object.entries(expected))
      expect(flags(tag), tag + " " + source).toEqual(values);
    expect(row.querySelector("a")?.getAttribute("href")).toBe(
      "https://example.org",
    );
    expect(row.querySelector(".inline-color")?.textContent).toBe("色彩");
    expect(
      [...row.querySelectorAll("code")].map((n) => n.textContent).join(""),
    ).toBe("SQL");
  }
});

it("preserves the two surviving row identities and counts visible text for the caret", () => {
  const lines = parseMarkdown("## 章节\n原文\n- 末尾");
  lines[0].align = "center";
  const result = replaceRows(
    lines,
    0,
    2,
    "**前**",
    "甲\r\n[链接](https://example.org)",
    "后",
  );
  expect(result.lines[0]).toMatchObject({
    id: lines[0].id,
    kind: "section",
    align: "center",
  });
  expect(result.caret).toEqual({ id: lines[2].id, offset: 2 });
  expect(toMarkdown(result.lines)).toBe(
    "## **前**甲\n- [链接](https://example.org)后",
  );
  expect(() => replaceRows(lines, 1, 1, "", "甲\n".repeat(1999), "")).toThrow(
    /2000/,
  );
  expect(toMarkdown(lines)).toBe("## 章节\n原文\n- 末尾");
});
