import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { MouseEvent } from "react";
import "./theme-transition.css";

export function revealRadius(
  x: number,
  y: number,
  width: number,
  height: number,
) {
  return Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) + 2;
}

export function useAppearance() {
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem("diyjobresume.appearance") === "dark";
    } catch {
      return false;
    }
  });
  const desired = useRef(dark);
  const cancelReveal = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);
  useEffect(() => {
    try {
      localStorage.setItem("diyjobresume.appearance", dark ? "dark" : "light");
    } catch {}
  }, [dark]);
  useEffect(() => () => cancelReveal.current?.(), []);

  const toggle = (event: MouseEvent<HTMLButtonElement>) => {
    const next = !desired.current;
    desired.current = next;
    const apply = () => flushSync(() => setDark(next));
    const interrupted = cancelReveal.current;
    if (
      interrupted ||
      !document.startViewTransition ||
      matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.hidden
    ) {
      interrupted?.();
      apply();
      return;
    }

    const root = document.documentElement;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    const radius = revealRadius(x, y, innerWidth, innerHeight);
    root.style.setProperty("--theme-reveal-origin", `${x}px ${y}px`);
    root.style.setProperty("--theme-reveal-radius", `${radius}px`);
    root.dataset.themeReveal = "";
    const clearStyle = () => {
      delete root.dataset.themeReveal;
      root.style.removeProperty("--theme-reveal-origin");
      root.style.removeProperty("--theme-reveal-radius");
    };

    // A single viewport snapshot retains the paper's scroll clipping.
    let transition: ViewTransition;
    try {
      transition = document.startViewTransition(() => {
        if (cancelReveal.current === cancel) apply();
      });
    } catch {
      clearStyle();
      apply();
      return;
    }

    const finish = () => {
      if (cancelReveal.current !== cancel) return;
      window.clearTimeout(deadline);
      clearStyle();
      cancelReveal.current = null;
    };
    const cancel = () => {
      transition.skipTransition();
      finish();
    };
    cancelReveal.current = cancel;
    // Recover if the browser stops delivering compositor frames.
    const deadline = window.setTimeout(() => {
      cancel();
      apply();
    }, 1800);
    void transition.ready.catch(() => {});
    void transition.finished.then(finish, finish);
  };

  return { dark, toggle };
}
