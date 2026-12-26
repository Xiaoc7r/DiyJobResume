import { contactLinks } from "./render";

// Printed anchors become PDF URI annotations. Restore the original text nodes
// after printing so these automatic links never enter the saved Markdown.
export function installPrintLinks() {
  const originals = new Map<HTMLElement, Text>();
  const restore = () => {
    for (const [span, text] of originals) span.replaceWith(text);
    originals.clear();
  };
  const prepare = () => {
    restore();
    const root = document.querySelector(
      ".studio.free-mode .free-print, .studio:not(.free-mode) .paper-workspace",
    );
    if (!root) return;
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
