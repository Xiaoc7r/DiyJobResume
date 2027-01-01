import { limited, resourceTimeout } from "./exportTiming";
import { sceneEntry } from "./sceneEntry";

type Scene = typeof import("./freeScene");
let pending: Promise<Scene> | undefined;
let retry = 0;

export function loadScene() {
  if (pending) return pending;
  const url = new URL(sceneEntry);
  if (retry) url.searchParams.set("scene-retry", String(retry));
  pending = limited(
    import(/* @vite-ignore */ url.href) as Promise<Scene>,
    resourceTimeout,
  ).catch((error) => {
    pending = undefined;
    retry++;
    throw error;
  });
  return pending;
}
