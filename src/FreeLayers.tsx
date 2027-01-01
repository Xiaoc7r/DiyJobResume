import { loadScene } from "./loadScene";
import { memo } from "react";
import type { FreePage } from "./freeform";
import "./free-layers.css";
import { useArtwork } from "./useArtwork";

export interface LayerSvg {
  background: string;
  foreground: string;
}
const empty: LayerSvg = { background: "", foreground: "" };
async function renderLayers(pages: (FreePage | undefined)[]) {
  if (!pages.some((p) => p?.canvas.objects.length)) return [];
  return Promise.all(pages.map(renderPageLayers));
}

export async function renderPageLayers(page?: FreePage): Promise<LayerSvg> {
  if (!page?.canvas.objects.length) return empty;
  const { sceneSvg } = await loadScene();
  const [background, foreground] = await Promise.all([
    sceneSvg(page, "background"),
    sceneSvg(page, "foreground"),
  ]);
  return { background, foreground };
}
export function usePaperLayers(pages?: (FreePage | undefined)[]) {
  const resource = useArtwork(pages, renderLayers);
  return {
    ...resource,
    forPage: (index: number) => resource.value?.[index] ?? empty,
  };
}
export const FreeLayers = memo(function FreeLayers({
  plane,
  ready,
}: {
  plane: "background" | "foreground";
  ready: LayerSvg;
}) {
  return (
    <div
      aria-hidden="true"
      className={`free-layer-svg free-layer-${plane}`}
      dangerouslySetInnerHTML={{ __html: ready[plane] }}
    />
  );
});
