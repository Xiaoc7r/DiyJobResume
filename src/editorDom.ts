export function cursorOffset(el: HTMLElement) {
  const selection = window.getSelection();
  if (!selection?.rangeCount || !el.contains(selection.anchorNode)) return null;
  const range = selection.getRangeAt(0).cloneRange();
  range.selectNodeContents(el);
  range.setEnd(selection.anchorNode!, selection.anchorOffset);
  return range.toString().length;
}
export function placeCursor(el: HTMLElement, offset: number) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const len = node.textContent?.length || 0;
    if (offset <= len) {
      const range = document.createRange();
      range.setStart(node, offset);
      range.collapse(true);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      return;
    }
    offset -= len;
    node = walker.nextNode();
  }
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}
export function textRangeOf(
  root: HTMLElement,
  start: number,
  end: number,
  forwardStart = false,
) {
  const length = root.textContent?.length || 0;
  start = Math.max(0, Math.min(length, start));
  end = Math.max(start, Math.min(length, end));
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode(),
    pos = 0,
    startNode: Node | null = null,
    startOffset = 0,
    endNode: Node | null = null,
    endOffset = 0;
  while (node) {
    const len = node.textContent?.length || 0;
    if (
      !startNode &&
      (start < pos + len || (!forwardStart && start === pos + len))
    ) {
      startNode = node;
      startOffset = start - pos;
    }
    if (startNode && end <= pos + len) {
      endNode = node;
      endOffset = Math.min(len, Math.max(0, end - pos));
      break;
    }
    pos += len;
    node = walker.nextNode();
  }
  if (!startNode || !endNode) return null;
  if (!root.isConnected && !root.childNodes.length) return null;
  const range = document.createRange();
  range.setStart(
    startNode,
    Math.min(startOffset, startNode.textContent?.length || 0),
  );
  range.setEnd(endNode, endOffset);
  return range;
}

export function rangeOffsets(root: HTMLElement, range: Range) {
  const prefix = document.createRange();
  prefix.selectNodeContents(root);
  prefix.setEnd(range.startContainer, range.startOffset);
  const start = prefix.toString().length;
  prefix.setEnd(range.endContainer, range.endOffset);
  return { start, end: prefix.toString().length };
}

// Resolve selections whose boundaries can be the editing host itself (Ctrl+A).
export function selectedRows(range: Range, root: ParentNode, selector: string) {
  return [...root.querySelectorAll<HTMLElement>(selector)].filter((row) =>
    range.intersectsNode(row),
  );
}
export function outsideSelection(
  range: Range,
  first: HTMLElement,
  last: HTMLElement,
) {
  const prefix = document.createRange(),
    suffix = document.createRange();
  prefix.selectNodeContents(first);
  suffix.selectNodeContents(last);
  if (first.contains(range.startContainer))
    prefix.setEnd(range.startContainer, range.startOffset);
  else prefix.collapse(true);
  if (last.contains(range.endContainer))
    suffix.setStart(range.endContainer, range.endOffset);
  else suffix.collapse(false);
  return { prefix: prefix.cloneContents(), suffix: suffix.cloneContents() };
}

type PaperCaret = {
  id: string;
  text: string;
  offset: number;
  atFragmentStart: boolean;
};

function paperParts(id: string) {
  return [
    ...document.querySelectorAll<HTMLElement>(
      `[data-edit="${CSS.escape(id)}"]`,
    ),
  ];
}

export function capturePaperCaret(active: HTMLElement): PaperCaret | null {
  const id = active.dataset.edit;
  if (!id) return null;
  const offset = cursorOffset(active);
  if (offset === null) return null;
  const parts = paperParts(id);
  const activeIndex = parts.indexOf(active);
  if (activeIndex < 0) return null;
  const texts = parts.map((part) => part.textContent ?? "");
  return {
    id,
    text: texts.join(""),
    offset: texts.slice(0, activeIndex).join("").length + offset,
    atFragmentStart: offset === 0,
  };
}

// The rendered text can lose literal Markdown delimiters or entry separators.
export function offsetAfterRendering(
  before: string,
  after: string,
  offset: number,
) {
  if (before === after) return offset;
  let prefix = 0;
  while (
    prefix < before.length &&
    prefix < after.length &&
    before[prefix] === after[prefix]
  )
    prefix++;
  if (offset <= prefix) return offset;

  let beforeEnd = before.length;
  let afterEnd = after.length;
  while (
    beforeEnd > prefix &&
    afterEnd > prefix &&
    before[beforeEnd - 1] === after[afterEnd - 1]
  ) {
    beforeEnd--;
    afterEnd--;
  }
  return offset >= beforeEnd
    ? afterEnd + (offset - beforeEnd)
    : Math.min(offset, afterEnd);
}

export function restorePaperCaret(
  caret: PaperCaret | Pick<PaperCaret, "id" | "offset">,
) {
  const parts = paperParts(caret.id);
  const texts = parts.map((part) => part.textContent ?? "");
  let offset =
    "text" in caret
      ? offsetAfterRendering(caret.text, texts.join(""), caret.offset)
      : caret.offset;
  const atStart = "atFragmentStart" in caret && caret.atFragmentStart;
  for (const [index, part] of parts.entries()) {
    const length = texts[index].length;
    if (
      offset < length ||
      (offset === length && !atStart) ||
      index === parts.length - 1
    ) {
      part.focus({ preventScroll: true });
      placeCursor(part, Math.min(offset, length));
      return;
    }
    offset -= length;
  }
}

export function mdCaretTop(el: HTMLTextAreaElement, position: number) {
  const style = window.getComputedStyle(el),
    mirror = document.createElement("div");
  [
    "font-family",
    "font-size",
    "font-weight",
    "font-style",
    "letter-spacing",
    "line-height",
    "text-transform",
    "text-indent",
    "padding-top",
    "padding-right",
    "padding-bottom",
    "padding-left",
    "border-top-width",
    "border-right-width",
    "border-bottom-width",
    "border-left-width",
    "box-sizing",
    "tab-size",
  ].forEach((name) =>
    mirror.style.setProperty(name, style.getPropertyValue(name)),
  );
  mirror.style.position = "absolute";
  mirror.style.top = "0";
  mirror.style.left = "0";
  mirror.style.visibility = "hidden";
  mirror.style.whiteSpace = "pre-wrap";
  mirror.style.overflowWrap = "break-word";
  mirror.style.width = el.clientWidth + "px";
  mirror.textContent = el.value.slice(0, position);
  const marker = document.createElement("span");
  marker.textContent = "\u200b";
  mirror.appendChild(marker);
  document.body.appendChild(mirror);
  // 用两个 rect 的差，避免 offsetTop 在不同浏览器里对 padding 解释不一致
  const top =
    marker.getBoundingClientRect().top - mirror.getBoundingClientRect().top;
  mirror.remove();
  return top;
}
