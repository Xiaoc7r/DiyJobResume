import { useEffect, useState } from "react";
import type { Resume, Line } from "./flow";
import { rangeOffsets, textRangeOf, selectedRows } from "./editorDom";
import { editableText, lineHtml } from "./render";
import { characterStyle, rewriteMarks, type CharacterStyle } from "./richMarks";

type Slice = { id: string; start: number; end: number };
function render(line: Line, text = line.text) {
  const el = document.createElement("div");
  el.dataset.edit = line.id;
  el.innerHTML = lineHtml(line, text);
  return el;
}
function selection(doc: Resume): Slice[] {
  const el = document.activeElement;
  if (el instanceof HTMLTextAreaElement && el.matches(".markdown-editor")) {
    let pos = 0;
    const parts: Slice[] = [];
    el.value.split("\n").forEach((raw, i) => {
      const line = doc.lines[i],
        base = pos;
      pos += raw.length + 1;
      if (!line || el.selectionEnd <= base || el.selectionStart >= pos - 1)
        return;
      const textStart = base + Math.max(0, raw.indexOf(line.text));
      const visible = (offset: number) => {
        const prefix = line.text.slice(0, Math.max(0, offset - textStart));
        const body =
          line.kind === "entry" ? prefix.replaceAll(" | ", "") : prefix;
        return body.replace(/<[^>]+>|\]\([^)]+\)|\[|\*\*?|~~|`|__/g, "").length;
      };
      const start = visible(el.selectionStart),
        end = visible(el.selectionEnd);
      if (end > start) parts.push({ id: line.id, start, end });
    });
    return parts;
  }
  const sel = window.getSelection();
  if (!sel?.rangeCount || sel.isCollapsed) return [];
  const range = sel.getRangeAt(0);
  const result: Slice[] = [];
  for (const row of selectedRows(
    range,
    document,
    "[data-simple],[data-edit]",
  )) {
    const id = row.dataset.simple || row.dataset.edit!;
    const clipped = range.cloneRange();
    if (!row.contains(range.startContainer)) clipped.setStart(row, 0);
    if (!row.contains(range.endContainer))
      clipped.setEnd(row, row.childNodes.length);
    const { start, end } = rangeOffsets(row, clipped);
    if (end <= start) continue;
    const part = Number(row.dataset.part) || 0;
    const line = part && doc.lines.find((l) => l.id === id);
    const offset = line
      ? render(line, line.text.slice(0, part)).textContent!.length
      : 0;
    const previous = result.at(-1);
    if (previous?.id === id) previous.end = offset + end;
    else result.push({ id, start: offset + start, end: offset + end });
  }
  return result;
}
export function captureFormat(line: Line, start: number) {
  const root = render(line);
  const node = textRangeOf(root, start, start + 1, true)?.startContainer;
  return node?.parentElement ? characterStyle(node.parentElement) : null;
}
export function paintSelection(
  doc: Resume,
  parts: Slice[],
  style: CharacterStyle,
) {
  const targets = new Map(parts.map((part) => [part.id, part]));
  const lines = doc.lines.map((line) => {
    const part = targets.get(line.id);
    if (!part) return line;
    const root = render(line);
    const range = textRangeOf(root, part.start, part.end, true);
    if (!range || range.collapsed) return line;
    rewriteMarks(root, range, style);
    const text = editableText(root);
    if (text === line.text) return line;
    const check = render(line, text);
    const links = (el: HTMLElement) =>
      JSON.stringify(
        [...el.querySelectorAll("a")].map((a) => [
          a.textContent,
          a.getAttribute("href"),
        ]),
      );
    if (check.textContent !== root.textContent || links(check) !== links(root))
      return line;
    return { ...line, text };
  });
  return lines.some((line, i) => line !== doc.lines[i])
    ? { ...doc, lines }
    : doc;
}
export function useFormatBrush(
  doc: Resume,
  mode: string,
  commit: (next: Resume) => void,
  notice: (message: string) => void,
) {
  const [brush, setBrush] = useState<CharacterStyle | null>(null);
  useEffect(() => setBrush(null), [doc, mode]);
  const cancel = () => setBrush(null);
  function toggle() {
    if (brush) return cancel();
    const first = selection(doc)[0];
    const line = doc.lines.find((l) => l.id === first?.id);
    if (!line) return notice("请先选中要复制格式的文字");
    setBrush(captureFormat(line, first.start));
  }
  function apply(e: React.SyntheticEvent) {
    if (
      !brush ||
      !(e.target instanceof Element) ||
      !e.target.closest(".simple-editor,.paper-workspace,.markdown-editor")
    )
      return;
    const parts = selection(doc);
    if (!parts.length) return;
    cancel();
    const next = paintSelection(doc, parts, brush);
    if (next !== doc) {
      window.getSelection()?.removeAllRanges();
      commit(next);
    }
  }
  return {
    active: !!brush,
    toggle,
    cancel,
    apply,
    keyUp: (e: React.KeyboardEvent) => {
      if (e.key === "Shift") apply(e);
    },
  };
}
