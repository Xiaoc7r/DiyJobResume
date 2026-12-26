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
    const nodes: Text[] = [];
    for (const row of root.querySelectorAll(".resume-paper .flow-row")) {
      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node instanceof Text && !node.parentElement?.closest("a, code"))
          nodes.push(node);
      }
    }
    for (const text of nodes) {
      const links = contactLinks(text.data);
      if (!links.length) continue;
      const span = document.createElement("span");
      let offset = 0;
      for (const { index, lastIndex, url } of links) {
        const a = document.createElement("a");
        a.href = url;
        a.textContent = text.data.slice(index, lastIndex);
        a.style.cssText = "color:inherit; text-decoration:none; font:inherit";
        span.append(text.data.slice(offset, index), a);
        offset = lastIndex;
      }
      span.append(text.data.slice(offset));
      originals.set(span, text);
      text.replaceWith(span);
    }
  };
  window.addEventListener("beforeprint", prepare);
  window.addEventListener("afterprint", restore);
  return () => {
    window.removeEventListener("beforeprint", prepare);
    window.removeEventListener("afterprint", restore);
    restore();
  };
}
