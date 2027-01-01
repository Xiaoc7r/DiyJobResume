import { useEffect, useState } from "react";
import { type Line, type Resume } from "./flow";
import { colorOpen } from "./inlineColor";
import { inline, domMarkdown } from "./render";

const marks = ["strong", "em", "u", "s"] as const;
type Style = {
  kind: Line["kind"];
  align: Line["align"];
  marks: string[];
  color?: string;
};
function rendered(text: string) {
  const root = document.createElement("div");
  root.innerHTML = inline(text);
  return root;
}
export function captureFormat(line: Line, sample?: Element | null): Style {
  const root = rendered(line.text);
  // Mixed rows copy paragraph formatting. A caret inside a styled run
  // explicitly picks the emphasis and color of that run.
  const has = (selector: string) =>
    sample
      ? sample.closest(selector)
      : [...root.querySelectorAll(selector)].find(
          (el) => el.textContent === root.textContent,
        );
  return {
    kind: line.kind,
    align: line.align,
    marks: marks.filter((tag) => has(tag)),
    color:
      has("[data-inline-color]")?.getAttribute("data-inline-color") ??
      undefined,
  };
}
function paintText(text: string, style: Style) {
  if (!style.color && !style.marks.length) return text;
  const root = rendered(text);
  for (const el of root.querySelectorAll("strong,em,u,s,[data-inline-color]"))
    el.replaceWith(...el.childNodes);
  // Keep the target's link destinations, inline code, punctuation and spaces.
  const parts = Array.from(root.childNodes)
    .map(domMarkdown)
    .join("")
    .split(" | ");
  const painted = parts
    .map((part) => {
      const match = /^(\s*)(.*?)(\s*)$/s.exec(part)!;
      let body = match[2];
      if (!body) return part;
      for (const tag of style.marks) {
        if (tag === "strong") body = "**" + body + "**";
        else body = "<" + tag + ">" + body + "</" + tag + ">";
      }
      if (style.color) body = colorOpen(style.color) + body + "</span>";
      return match[1] + body + match[3];
    })
    .join(" | ");
  const result = rendered(painted);
  const links = (el: Element) =>
    JSON.stringify(
      [...el.querySelectorAll("a")].map((a) => [
        a.textContent,
        a.getAttribute("href"),
      ]),
    );
  return result.textContent === root.textContent &&
    links(result) === links(root)
    ? painted
    : text;
}
export function paintLines(doc: Resume, ids: string[], style: Style) {
  const targets = new Set(ids);
  let order = 0;
  const lines = doc.lines.map((line) => {
    if (!targets.has(line.id) || line.kind === "blank") return line;
    return {
      ...line,
      kind: style.kind,
      align: style.align,
      order: style.kind === "ordered" ? ++order : undefined,
      text: paintText(line.text, style),
    };
  });
  return { ...doc, lines };
}

function picked(doc: Resume, element: Element | null) {
  if (
    element instanceof HTMLTextAreaElement &&
    element.matches(".markdown-editor")
  ) {
    const first =
      element.value.slice(0, element.selectionStart).split("\n").length - 1;
    const count = element.value
      .slice(element.selectionStart, element.selectionEnd)
      .replace(/\n$/, "")
      .split("\n").length;
    return doc.lines
      .slice(first, first + count)
      .filter((l) => l.kind !== "blank");
  }
  const row = element?.closest<HTMLElement>(
    "[data-simple],[data-field],[data-line]",
  );
  const id = row?.dataset.simple ?? row?.dataset.field ?? row?.dataset.line;
  return id ? doc.lines.filter((l) => l.id === id) : [];
}
export function useFormatBrush(
  doc: Resume,
  mode: string,
  preview: (next: Resume, ids: string[]) => void,
  notice: (message: string) => void,
) {
  const [brush, setBrush] = useState<Style | "pick" | null>(null);
  useEffect(() => setBrush(null), [doc, mode]);
  function toggle() {
    if (brush) {
      setBrush(null);
      return;
    }
    const focus = document.activeElement;
    const node = window.getSelection()?.anchorNode;
    const sample = node instanceof Element ? node : node?.parentElement;
    const el = focus instanceof HTMLTextAreaElement ? focus : (sample ?? focus);
    const line = picked(doc, el)[0];
    setBrush(
      line
        ? captureFormat(
            line,
            el instanceof HTMLTextAreaElement ? undefined : el,
          )
        : "pick",
    );
    notice(
      line
        ? "点击目标行预览格式，Esc 取消"
        : "先点击要复制格式的行，再点击目标行",
    );
  }
  function click(e: React.MouseEvent) {
    if (
      !brush ||
      !(e.target instanceof Element) ||
      e.target.closest("button,.block-gutter")
    )
      return;
    const rows = picked(doc, e.target);
    if (!rows.length) return;
    e.preventDefault();
    e.stopPropagation();
    if (brush === "pick") {
      setBrush(
        captureFormat(
          rows[0],
          e.target instanceof HTMLTextAreaElement ? undefined : e.target,
        ),
      );
      notice("点击目标行预览格式，Esc 取消");
    } else {
      const ids = rows.map((l) => l.id);
      setBrush(null);
      preview(paintLines(doc, ids, brush), ids);
    }
  }
  return { active: !!brush, toggle, cancel: () => setBrush(null), click };
}
