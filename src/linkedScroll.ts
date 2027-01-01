import { useEffect, useRef, useLayoutEffect, type RefObject } from "react";
import type { Line, Piece } from "./flow";

type Point = [number, number];
export function project(points: Point[], pos: number, from: 0 | 1) {
  const to = 1 - from;
  let low = 0,
    high = points.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (points[mid][from] <= pos) low = mid;
    else high = mid;
  }
  const a = points[low],
    b = points[high];
  const span = b[from] - a[from];
  return span
    ? a[to] + (b[to] - a[to]) * Math.min(1, Math.max(0, (pos - a[from]) / span))
    : a[to];
}

function anchors(editor: HTMLElement, paper: HTMLElement, lines: Line[]) {
  const leftMax = editor.scrollHeight - editor.clientHeight;
  const rightMax = paper.scrollHeight - paper.clientHeight;
  if (leftMax <= 0 || rightMax <= 0) return [];
  const offsets = new Map<string, number>();
  if (editor instanceof HTMLTextAreaElement) {
    const numbers = editor.parentElement?.querySelector(
      ".markdown-numbers > div",
    );
    if (numbers) {
      const top = numbers.getBoundingClientRect().top;
      numbers.querySelectorAll("span").forEach((node, i) => {
        if (lines[i])
          offsets.set(lines[i].id, node.getBoundingClientRect().top - top);
      });
    }
  } else {
    const origin = editor.getBoundingClientRect().top - editor.scrollTop;
    editor
      .querySelectorAll<HTMLElement>("[data-field]")
      .forEach((el) =>
        offsets.set(el.dataset.field!, el.getBoundingClientRect().top - origin),
      );
  }
  const points: Point[] = [[0, 0]];
  const origin = paper.getBoundingClientRect().top - paper.scrollTop;
  for (const row of paper.querySelectorAll<HTMLElement>("[data-line]")) {
    const left = offsets.get(row.dataset.line!);
    if (left === undefined) continue;
    const x = left - editor.clientHeight * 0.3,
      y = row.getBoundingClientRect().top - origin - paper.clientHeight * 0.3;
    const last = points.at(-1)!;
    if (x > last[0] && y > last[1] && x < leftMax && y < rightMax)
      points.push([x, y]);
  }
  points.push([leftMax, rightMax]);
  return points;
}

// Scroll only the other pane. Browser focus changes and explicit jump-to-line
// calls keep their own positioning until the next scroll gesture.
export function useLinkedScroll({
  source,
  paper,
  lines,
  pages,
  zoom,
  enabled,
}: {
  source: RefObject<HTMLElement | null>;
  paper: RefObject<HTMLElement | null>;
  lines: Line[];
  pages: Piece[][];
  zoom: number;
  enabled: boolean;
}) {
  const cache = useRef<{ lines: Line[]; points?: Point[] }>({ lines });
  useLayoutEffect(() => {
    cache.current = { lines };
  }, [lines, pages, zoom]);
  useEffect(() => {
    const left = source.current,
      right = paper.current;
    if (!enabled || !left || !right) return;
    const panes = [left, right];
    let frame = 0;
    cache.current.points = undefined;
    let origin: 0 | 1 | undefined;
    const observer = new ResizeObserver(() => {
      cache.current.points = undefined;
    });
    const stop = new AbortController();
    const options = { passive: true, signal: stop.signal };
    for (const i of [0, 1] as const) {
      const pane = panes[i];
      observer.observe(pane);
      const begin = () => {
        origin = i;
      };
      pane.addEventListener("wheel", begin, options);
      pane.addEventListener("touchmove", begin, options);
      pane.addEventListener(
        "pointerdown",
        (e) => {
          origin = e.target === pane ? i : undefined;
        },
        options,
      );
      pane.addEventListener(
        "keydown",
        (e) => {
          if (
            [
              "PageDown",
              "PageUp",
              "Home",
              "End",
              "ArrowDown",
              "ArrowUp",
            ].includes(e.key)
          )
            begin();
        },
        options,
      );
      pane.addEventListener(
        "scroll",
        () => {
          if (origin !== i || frame) return;
          frame = requestAnimationFrame(() => {
            frame = 0;
            if (origin !== i || !left.clientWidth || !right.clientWidth) return;
            const points = (cache.current.points ??= anchors(
              left,
              right,
              cache.current.lines,
            ));
            if (points.length)
              panes[1 - i].scrollTop = project(points, pane.scrollTop, i);
          });
        },
        options,
      );
    }
    return () => {
      stop.abort();
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [source, paper, enabled]);
}

export function shortTail(pages: Piece[][], height: number) {
  if (pages.length !== 2 || !pages[1].length) return;
  const used = pages[1].reduce((sum, piece) => sum + piece.height, 0);
  if (used <= height * 0.25) return pages[1][0].line.id;
}
