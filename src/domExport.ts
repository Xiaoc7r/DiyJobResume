import { toCanvas, toPng, toSvg } from "html-to-image";

import { fontCss } from "./fontEmbed";

async function paperCaptureOptions(element: HTMLElement) {
  await document.fonts.ready;
  return {
    fontEmbedCSS: await fontCss(element),
    style: { transform: "none", position: "relative", left: "0", top: "0" },
    filter: (node: HTMLElement) =>
      !node.classList?.contains("moveable-control-box") &&
      !node.classList?.contains("picture-delete") &&
      !node.classList?.contains("picture-resize") &&
      !node.classList?.contains("picture-page"),
  };
}

export async function exportPaper(element: HTMLElement, format: "png" | "svg") {
  const options = { ...(await paperCaptureOptions(element)), pixelRatio: 2 };
  return format === "png" ? toPng(element, options) : toSvg(element, options);
}

export async function captureColorSurface(element: HTMLElement) {
  return toCanvas(element, {
    ...(await paperCaptureOptions(element)),
    pixelRatio: 1,
    backgroundColor: "#fff",
  });
}
