import { ActiveSelection } from "fabric";
import type { FabricObject } from "fabric";
import type { FreePage } from "./freeform";
import type { LayerSvg } from "./FreeLayers";
import { prepareImageSvg } from "./canvasSvg";
import type { TemplateZone } from "./TemplateDecorations";

export type WorkshopArt = Record<TemplateZone["role"], string>;
type SceneLayers = LayerSvg & { workshop?: WorkshopArt };

const markup = new WeakMap<Element, string>();
export function setSvgContent(node: Element | null, svg: string) {
  if (!node || markup.get(node) === svg) return;
  node.innerHTML = svg;
  markup.set(node, svg);
}

// Serialize each object once, then share the layers with the canvas and detail view.
export function sceneLayers(
  objects: FabricObject[],
  page: Pick<FreePage, "width" | "height">,
  workshop = false,
): SceneLayers {
  const layers: SceneLayers = { background: "", foreground: "" };
  if (workshop) layers.workshop = { header: "", section: "" };
  for (const object of objects) {
    if (!object.visible) continue;
    const tagged = object as FabricObject & {
      plane?: string;
      templateRole?: string;
    };
    const plane = tagged.plane === "background" ? "background" : "foreground";
    prepareImageSvg(object);
    const markup = object.toSVG();
    const svg =
      object.group instanceof ActiveSelection
        ? `<g transform="matrix(${object.group.calcTransformMatrix().join(" ")})">${markup}</g>`
        : markup;
    layers[plane] += svg;
    if (layers.workshop)
      layers.workshop[
        tagged.templateRole === "header" ? "header" : "section"
      ] += svg;
  }
  for (const plane of ["background", "foreground"] as const)
    layers[plane] =
      `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${page.width} ${page.height}">${layers[plane]}</svg>`;
  return layers;
}

/** Viewport changes do not change vector markup. Invalidate only on scene edits. */
export class SceneLayerCache {
  private dirty = true;
  private width = 0;
  private height = 0;
  private layers: SceneLayers = { background: "", foreground: "" };

  invalidate = () => {
    this.dirty = true;
  };

  read(
    objects: FabricObject[],
    page: Pick<FreePage, "width" | "height">,
    workshop = false,
  ) {
    if (
      this.dirty ||
      workshop !== !!this.layers.workshop ||
      page.width !== this.width ||
      page.height !== this.height
    ) {
      this.layers = sceneLayers(objects, page, workshop);
      this.width = page.width;
      this.height = page.height;
      this.dirty = false;
    }
    return this.layers;
  }
}

export class DetailRenderer {
  private viewport?: HTMLElement;
  private sheet = document.createElement("div");
  private back = document.createElement("div");
  private source = document.createElement("div");
  private front = document.createElement("div");
  private keys: readonly unknown[] = [];
  private selection?: object;
  private zoom = 0;
  private pan = { x: 0, y: 0 };
  private position?: {
    x: number;
    y: number;
    width: number;
    height: number;
    sheetWidth: number;
    sheetHeight: number;
    scale: number;
  };

  panBy(dx: number, dy: number) {
    this.pan.x += dx;
    this.pan.y += dy;
    this.updateTransform();
  }

  private updateTransform() {
    const p = this.position;
    if (!p) return;
    const constrain = (
      offset: number,
      origin: number,
      viewport: number,
      sheet: number,
    ) => {
      const edge = viewport - sheet;
      const min =
        sheet > viewport
          ? Math.min(0, edge, origin)
          : Math.min(edge / 2, origin);
      const max =
        sheet > viewport
          ? Math.max(0, edge, origin)
          : Math.max(edge / 2, origin);
      return Math.min(max - origin, Math.max(min - origin, offset));
    };
    this.pan.x = constrain(this.pan.x, p.x, p.width, p.sheetWidth);
    this.pan.y = constrain(this.pan.y, p.y, p.height, p.sheetHeight);
    const transform = `translate(${p.x + this.pan.x}px,${p.y + this.pan.y}px) scale(${p.scale})`;
    if (this.sheet.style.transform !== transform)
      this.sheet.style.transform = transform;
  }
  render(
    viewport: HTMLElement,
    page: FreePage,
    bounds: { left: number; top: number; width: number; height: number },
    layers: LayerSvg,
    readSource: () => HTMLElement | null | undefined,
    keys: readonly unknown[],
    zoom = 0,
    selection?: object,
  ) {
    const width = viewport.clientWidth,
      height = viewport.clientHeight;
    if (!width || !height) return;
    const scale =
      zoom ||
      Math.min(
        4,
        Math.max(1, width - 24) / Math.max(1, bounds.width),
        Math.max(1, height - 24) / Math.max(1, bounds.height),
      );
    viewport.dataset.scale = String(scale);
    if (
      this.selection !== selection ||
      this.zoom !== zoom ||
      this.viewport !== viewport
    ) {
      this.selection = selection;
      this.zoom = zoom;
      this.pan = { x: 0, y: 0 };
    }
    if (this.viewport !== viewport) {
      this.viewport = viewport;
      this.back.style.cssText = this.front.style.cssText =
        "position:absolute;inset:0;pointer-events:none";
      this.source.style.display = "contents";
      this.sheet.inert = true;
      this.sheet.style.cssText =
        "position:absolute;transform-origin:0 0;pointer-events:none";
      this.sheet.replaceChildren(this.back, this.source, this.front);
      viewport.replaceChildren(this.sheet);
      this.keys = [];
    }
    this.sheet.style.width = `${page.width}px`;
    this.sheet.style.height = `${page.height}px`;
    this.sheet.style.background = page.background;
    this.position = {
      width,
      height,
      scale,
      sheetWidth: page.width * scale,
      sheetHeight: page.height * scale,
      x: width / 2 - (bounds.left + bounds.width / 2) * scale,
      y: height / 2 - (bounds.top + bounds.height / 2) * scale,
    };
    this.updateTransform();
    setSvgContent(this.back, layers.background);
    setSvgContent(this.front, layers.foreground);
    if (
      keys.length !== this.keys.length ||
      keys.some((key, i) => key !== this.keys[i])
    ) {
      const source = readSource()?.cloneNode(true) as HTMLElement | undefined;
      if (source) {
        source.style.transform = "none";
        source.style.pointerEvents = "none";
        source.classList.add("detail-source");
        source
          .querySelectorAll("[contenteditable], [data-edit], [data-line], [id]")
          .forEach((el) => {
            for (const attr of [
              "contenteditable",
              "data-edit",
              "data-line",
              "id",
            ])
              el.removeAttribute(attr);
          });
        source
          .querySelectorAll(".free-layer, .row-tools, .floating-picture")
          .forEach((el) => el.remove());
        source
          .querySelectorAll(".selected, .armed, .flash-row")
          .forEach((el) =>
            el.classList.remove("selected", "armed", "flash-row"),
          );
        this.source.replaceChildren(source);
      } else this.source.replaceChildren();
      this.keys = source ? keys : [];
    }
  }
}
