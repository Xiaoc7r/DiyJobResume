import {
  maxResumeChars,
  maxResumeLines,
  parseMarkdown,
  toMarkdown,
  type Line,
} from "./flow";
import { editableText, lineHtml } from "./render";
import { outsideSelection } from "./editorDom";

export function fragmentText(part: DocumentFragment) {
  const el = document.createElement("div");
  el.append(part);
  return editableText(el);
}

// Paper rows contain only the current page's fragment. Keep the untouched
// Markdown on earlier/later pages, including any invisible formatting.
export function selectionRemainder(
  range: Range,
  start: HTMLElement,
  end: HTMLElement,
  first: Line,
  last: Line,
) {
  const { prefix, suffix } = outsideSelection(range, start, end);
  return {
    before:
      first.text.slice(0, Number(start.dataset.part ?? 0)) +
      fragmentText(prefix),
    after:
      fragmentText(suffix) +
      last.text.slice(Number(end.dataset.end ?? last.text.length)),
  };
}

// Offsets in the editor count visible text, excluding Markdown and column dividers.
export function replaceRows(
  lines: Line[],
  a: number,
  b: number,
  before: string,
  insert: string,
  after: string,
) {
  const original = lines[a];
  const replacement = parseMarkdown(insert);
  const first = replacement[0];
  const last = replacement.at(-1)!;
  first.id = original.id;
  if (first.kind === "text" || first.kind === "blank" || before) {
    first.kind = original.kind === "blank" ? "text" : original.kind;
    first.order = original.order;
    if (before) first.text = before + insert.split(/[\r\n]/, 1)[0];
  }
  first.align = original.align;
  if (first !== last && b !== a && after) {
    last.id = lines[b].id;
    last.align = lines[b].align;
    if (last.kind === "text" || last.kind === "blank") {
      last.kind = lines[b].kind;
      last.order = lines[b].order;
    }
  }
  if (last.kind === "blank") last.kind = "text";
  const rendered = document.createElement("div");
  rendered.innerHTML = lineHtml(last);
  const caret = { id: last.id, offset: rendered.textContent?.length ?? 0 };
  last.text += after;
  const next = [...lines.slice(0, a), ...replacement, ...lines.slice(b + 1)];
  if (next.length > maxResumeLines || toMarkdown(next).length > maxResumeChars)
    throw new Error("粘贴后超出简历限制，请控制在 2000 行、15 万字以内。");
  return { lines: next, caret };
}
