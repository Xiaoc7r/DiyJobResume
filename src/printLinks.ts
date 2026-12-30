import { cancelledPrint } from "./exportName";
import { contactLinks } from "./render";

// Some floating widgets mount next to <body> and force display with an
// inline !important rule, which author print styles cannot override.
function hidePrintOverlays() {
  const restore: (() => void)[] = [];
  for (const element of document.querySelectorAll(
    "html > :not(head,body), body > :not(#root,script,style,link), #root > :not(.studio)",
  )) {
    if (!(element instanceof HTMLElement || element instanceof SVGElement))
      continue;
    const { style } = element;
    const display = style.display;
    if (display === "none") continue;
    const priority = style.getPropertyPriority("display");
    style.setProperty("display", "none", "important");
    restore.push(() => style.setProperty("display", display, priority));
  }
  return () => restore.forEach((reset) => reset());
}

// A contact may cross inline styles, but not a column, explicit link or line break.
function contactRuns(row: Element) {
  const runs: Text[][] = [];
  let current: Text[] = [];
  function visit(node: Node) {
    if (node instanceof Text) {
      if (!current.length) runs.push(current);
      current.push(node);
    } else if (node instanceof Element) {
      if (node.matches("a, code, br")) {
        current = [];
        return;
      }
      const cell = node.classList.contains("entry-cell");
      if (cell) current = [];
      node.childNodes.forEach(visit);
      if (cell) current = [];
    }
  }
  visit(row);
  return runs;
}

function linkContactRun(run: Text[], originals: Map<HTMLElement, Text>) {
  const links = contactLinks(run.map((node) => node.data).join(""));
  if (!links.length) return;
  let base = 0,
    cursor = 0;
  for (const text of run) {
    const end = base + text.length;
    while (cursor < links.length && links[cursor].lastIndex <= base) cursor++;
    if (cursor === links.length) break;
    let span: HTMLSpanElement | undefined;
    let offset = 0;
    for (let i = cursor; i < links.length && links[i].index < end; i++) {
      const { index, lastIndex, url } = links[i];
      const start = Math.max(0, index - base);
      const stop = Math.min(text.length, lastIndex - base);
      span ??= document.createElement("span");
      const a = document.createElement("a");
      a.href = url;
      a.textContent = text.data.slice(start, stop);
      a.style.cssText = "color:inherit; text-decoration:none; font:inherit";
      span.append(text.data.slice(offset, start), a);
      offset = stop;
    }
    base = end;
    if (!span) continue;
    span.append(text.data.slice(offset));
    originals.set(span, text);
    text.replaceWith(span);
  }
}

// Printed anchors become PDF URI annotations. Restore the original text nodes
// after printing so these automatic links never enter the saved Markdown.
export function installPrintLayout() {
  let restoreOverlays: (() => void) | undefined;
  const originals = new Map<HTMLElement, Text>();
  const restore = () => {
    restoreOverlays?.();
    restoreOverlays = undefined;
    for (const [span, text] of originals) span.replaceWith(text);
    originals.clear();
  };
  const prepare = () => {
    restore();
    const root = document.querySelector(
      ".studio.free-mode .free-print, .studio:not(.free-mode) .paper-workspace",
    );
    if (!root) return;
    restoreOverlays = hidePrintOverlays();
    for (const row of root.querySelectorAll(".resume-paper .flow-row")) {
      for (const run of contactRuns(row)) {
        linkContactRun(run, originals);
      }
    }
  };
  window.addEventListener("beforeprint", prepare);
  window.addEventListener("afterprint", restore);
  window.addEventListener(cancelledPrint, restore);
  return () => {
    window.removeEventListener("beforeprint", prepare);
    window.removeEventListener("afterprint", restore);
    window.removeEventListener(cancelledPrint, restore);
    restore();
  };
}
