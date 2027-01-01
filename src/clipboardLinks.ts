import { maxResumeChars } from "./flow";
import { validLink } from "./formatting";

// Plain text stays authoritative for spacing, lists and line breaks. Only
// transfer links when the visible text can be matched without guessing.
export function linkedPaste(clipboard: DataTransfer | null) {
  const plain = clipboard?.getData("text/plain") ?? "";
  if (!clipboard || plain.length > maxResumeChars) return;
  const html = clipboard.getData("text/html");
  if (!html || html.length > 1000000 || !/<a\s/i.test(html)) return;
  const template = document.createElement("template");
  template.innerHTML = html;
  const fragment = template.content;
  fragment
    .querySelectorAll("script,style,iframe,object,template,[hidden]")
    .forEach((el) => el.remove());
  const anchors = fragment.querySelectorAll("a[href]");
  if (!anchors.length || anchors.length > 500) return;
  const only = anchors[0];
  const text =
    plain ||
    (anchors.length === 1 &&
    fragment.textContent?.trim() === only.textContent?.trim()
      ? only.textContent
      : "");
  if (!text || text.length > maxResumeChars) return;
  let pos = 0,
    output = "";
  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT);
  let current = walker.nextNode();
  while (current) {
    const link = current.parentElement?.closest("a[href]");
    const label =
      (link ?? current).textContent?.replaceAll("\u00a0", " ").trim() ?? "";
    if (label) {
      const index = text.indexOf(label, pos);
      if (index < 0 || /[^\s]/.test(text.slice(pos, index))) return;
      output += text.slice(pos, index);
      const href = link?.getAttribute("href")?.trim();
      if (
        href &&
        validLink(href) &&
        !/[\r\n]/.test(label) &&
        text[index - 1] !== "[" &&
        text[index - 1] !== "!"
      ) {
        const destination = href.replaceAll("(", "%28").replaceAll(")", "%29");
        output +=
          "[" +
          label.replace(/([\\[\]*_`])/g, "\\$1") +
          "](" +
          destination +
          ")";
      } else output += text.slice(index, index + label.length);
      pos = index + label.length;
    }
    do {
      current = walker.nextNode();
    } while (current && link?.contains(current));
  }
  if (text.slice(pos).trim()) return;
  output += text.slice(pos);
  return output !== plain ? output : undefined;
}
