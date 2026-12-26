import { rangeOffsets, textRangeOf, selectedRows } from "./editorDom";
import type { TextMark } from "./formatting";

type Mark = Exclude<TextMark, "link">;
const marks = {
  bold: "strong,b",
  italic: "em,i",
  underline: "u",
  strike: "s,strike,del",
  code: "code",
};
const keys = Object.keys(marks) as (keyof typeof marks)[];
const selectors = Object.values(marks).join(",");
type Run = {
  node: Text;
  from: number;
  to: number;
  styles: Set<keyof typeof marks>;
};

// Only rebuild inline marks. Leave links, colors, cells and React-owned rows intact.
export function toggleRichMark(root: HTMLElement, range: Range, mark: Mark) {
  const offsets = rangeOffsets(root, range);
  const rows = root.matches("[data-edit]")
    ? [root]
    : selectedRows(range, root, "[data-simple]");
  const runs: Run[] = [];
  for (const row of rows) {
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!(node instanceof Text) || !node.length) continue;
      const parent = node.parentElement!;
      const styles = new Set(keys.filter((key) => parent.closest(marks[key])));
      const from = node === range.startContainer ? range.startOffset : 0;
      const to = node === range.endContainer ? range.endOffset : node.length;
      if (range.intersectsNode(node) && from < to)
        runs.push({ node, from, to, styles });
      else if (styles.size) runs.push({ node, from: 0, to: 0, styles });
    }
  }
  const selected = runs.filter((p) => p.to > p.from);
  if (!selected.length) return [];
  const enable = selected.some((p) => !p.styles.has(mark));
  for (const row of rows) {
    for (const wrapper of row.querySelectorAll(selectors))
      wrapper.replaceWith(...wrapper.childNodes);
  }
  for (const { node, from, to, styles } of runs) {
    const fragment = document.createDocumentFragment();
    function append(text: string, selected: boolean) {
      if (!text) return;
      let parent: DocumentFragment | HTMLElement = fragment;
      // Consistent ordering keeps code innermost and merges adjacent runs.
      for (const key of keys) {
        if (!(selected && key === mark ? enable : styles.has(key))) continue;
        const tag = marks[key].split(",")[0];
        const previous: ChildNode | null =
          parent.lastChild ??
          (parent === fragment ? node.previousSibling : null);
        if (previous instanceof HTMLElement && previous.localName === tag) {
          parent = previous;
        } else {
          const wrapper: HTMLElement = document.createElement(tag);
          parent.append(wrapper);
          parent = wrapper;
        }
      }
      parent.append(text);
    }
    append(node.data.slice(0, from), false);
    append(node.data.slice(from, to), true);
    append(node.data.slice(to), false);
    node.replaceWith(fragment);
  }
  const next = textRangeOf(root, offsets.start, offsets.end, true);
  const selection = window.getSelection();
  if (next && selection) {
    selection.removeAllRanges();
    selection.addRange(next);
  }
  return rows;
}
