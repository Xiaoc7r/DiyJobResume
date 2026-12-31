// A mobile browser can discard a hidden tab without firing pagehide.
// Flush while the document is still live, then guard navigation on failure.
export function watchDraft(
  flush: () => void,
  unsaved: () => boolean,
  manual = flush,
) {
  const hidden = () => {
    if (document.hidden) flush();
  };
  const guard = (event: BeforeUnloadEvent) => {
    flush();
    if (!unsaved()) return;
    event.preventDefault();
    event.returnValue = true;
  };
  const shortcut = (event: KeyboardEvent) => {
    if (
      !(event.ctrlKey || event.metaKey) ||
      event.shiftKey ||
      event.altKey ||
      event.key.toLowerCase() !== "s"
    )
      return;
    event.preventDefault();
    if (!event.repeat) manual();
  };
  document.addEventListener("visibilitychange", hidden);
  window.addEventListener("pagehide", flush);
  window.addEventListener("beforeunload", guard);
  window.addEventListener("keydown", shortcut);
  return () => {
    document.removeEventListener("visibilitychange", hidden);
    window.removeEventListener("pagehide", flush);
    window.removeEventListener("beforeunload", guard);
    window.removeEventListener("keydown", shortcut);
  };
}
