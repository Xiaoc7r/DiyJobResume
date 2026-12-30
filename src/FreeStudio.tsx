import { lineDesign } from "./templateStyle";
import type { Line } from "./flow";
import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type {
  CSSProperties,
  RefObject,
  ReactNode,
  SetStateAction,
  PointerEvent as ReactPointerEvent,
} from "react";
import {
  Canvas,
  StaticCanvas,
  FabricObject,
  Textbox,
  IText,
  Rect,
  Circle,
  Triangle,
  Line as FabricLine,
  Group,
  ActiveSelection,
  FabricImage,
  loadSVGFromString,
  util,
  filters,
  PencilBrush,
} from "fabric";
import type { TextStyleDeclaration } from "fabric";
import {
  Type,
  Square,
  RectangleHorizontal,
  Spline,
  Circle as CircleIcon,
  Minus,
  ImagePlus,
  Shapes,
  MousePointer2,
  Hand,
  Copy,
  Trash2,
  Group as GroupIcon,
  Ungroup,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  Undo2,
  Redo2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  ChevronsUp,
  ChevronsDown,
  Grid2X2,
  Download,
  RotateCcw,
  Mail,
  Phone,
  Github,
  GraduationCap,
  BriefcaseBusiness,
  Award,
  MapPin,
  Globe,
  Code2,
  Link,
  ArrowRight,
  Pencil,
  PanelLeft,
  PanelRight,
  MessagesSquare,
  Send,
  Linkedin,
  FolderOpen,
} from "lucide-react";
import { GiteeIcon, DouyinIcon, QQIcon } from "./BrandIcons";
import {
  makeWorkshopShape,
  workshopShapes,
  makeCanvasShape,
} from "./workshopShapes";
import { NumericInput, trackPointer } from "./interaction";
import { DocumentChanged, exportFilename, printResume } from "./exportName";
import { FreeLoading } from "./FreeLoading";
import { ImageUploadDialog } from "./ImageUploadDialog";
import { PreviewZoom } from "./PreviewZoom";
import { loadResumeFonts } from "./resumeFonts";
import { ToolbarHelpButton, ToolbarHelpPanel } from "./ToolbarHelp";
import { cloneSceneObjects } from "./freeScene";
import { SourceInspector } from "./SourceInspector";
import type { SourceSelection } from "./SourceInspector";
import type { SourceDesign } from "./freeform";
import type { LayerSvg } from "./FreeLayers";
import { syncFlowPages, blankFreePage, freeText } from "./freeform";
import type { FreeDocument, FreePage } from "./freeform";
import type { Resume } from "./flow";
import "./free-studio.css";
import { DetailRenderer, SceneLayerCache, setSvgContent } from "./scenePreview";
import type { WorkshopArt } from "./scenePreview";
import type { TemplateZone } from "./TemplateDecorations";
import {
  CanvasBindings,
  setPictureClip,
  pictureBackground,
} from "./canvasBindings";
import { pageWithTemplateArt } from "./canvasBindingModel";
import {
  configureCanvasControls,
  elementMoveCursor,
  setElementSize,
} from "./canvasControls";
import type { Picture } from "./flow";

type Item = FabricObject & {
  id?: string;
  label?: string;
  link?: string;
  plane?: "background" | "foreground";
};
export interface FreeStudioApi {
  flush: () => void;
  undo: () => void;
  redo: () => void;
  print: () => Promise<void>;
  ready: () => boolean;
  preparePrint: (signal: AbortSignal) => Promise<{
    root: HTMLElement;
    assertCurrent: () => void;
    clear: () => void;
  }>;
  showPage: (index: number) => void;
}
interface Props {
  doc: Resume;
  apiRef: RefObject<FreeStudioApi | null>;
  onChange: (data: FreeDocument, pictures?: Picture[]) => void;
  onMode: (mode: "simple" | "md") => void;
  onNotice?: (message: string) => void;
  onBackup?: () => void;
  onRequestPrint?: () => void;
  onRebuild?: () => void;
  modeTabs?: ReactNode;
  propertiesAddon?: ReactNode;
  workshop?: boolean;
  toolbarAddon?: ReactNode;
  workshopPreview?: {
    scope: TemplateZone["role"];
    frames: Partial<Record<TemplateZone["role"], TemplateZone>>;
    onPoint: (
      x: number,
      y: number,
    ) => { role: TemplateZone["role"]; offsetY: number } | undefined;
    onArt: (art: WorkshopArt, overflowing: boolean) => void;
    activeRow?: string;
    onRowPick: (id: string) => void;
    onElementPick: () => void;
    pageCount: number;
  };
  leftOpen?: boolean;
  rightOpen?: boolean;
  onCloseLeft?: () => void;
  onCloseRight?: () => void;
  onOpenLeft?: () => void;
  onOpenRight?: () => void;
  rightPanel?: ReactNode;
  onResizeLeft?: (event: ReactPointerEvent) => void;
  onNudgeLeft?: (delta: number) => void;
  renderPaper?: (
    page: number,
    scale?: number,
    options?: { hideDecorations?: boolean; layers?: LayerSvg },
  ) => ReactNode;
  previewZoom?: number;
  fitPreview?: boolean;
  onFitZoom?: (value: number) => void;
  onFitPreview?: () => void;
  onZoomChange?: (value: number) => void;
  onRestore?: () => void;
  sourcePageCount?: number;
  initialPage?: number;
  onPageChange?: (index: number) => void;
  sourceRows?: readonly Line[][];
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onSourceText?: (id: string, text: string) => void;
}

const base = {
  originX: "left" as const,
  originY: "top" as const,
  cornerColor: "#b8755970",
  borderColor: "#b8755980",
  cornerStyle: "circle" as const,
  transparentCorners: true,
  cornerSize: 7,
  padding: 2,
};
const iconSet = {
  邮箱: Mail,
  电话: Phone,
  教育: GraduationCap,
  工作: BriefcaseBusiness,
  奖项: Award,
  Base地: MapPin,
  网站: Globe,
  链接: Link,
  GitHub: Github,
  Gitee: GiteeIcon,
  微信: MessagesSquare,
  QQ: QQIcon,
  LinkedIn: Linkedin,
  Telegram: Send,
  抖音: DouyinIcon,
  作品集: FolderOpen,
};
const cloneData = <T,>(data: T): T => structuredClone(data);
const isText = (o?: FabricObject | null): o is Textbox => o instanceof IText;
const download = (name: string, content: string, type: string) => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};
function Tool({
  name,
  children,
  onClick,
  pressed,
  disabled,
}: {
  name: string;
  children: React.ReactNode;
  onClick: () => void;
  pressed?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      title={name}
      aria-label={name}
      aria-pressed={pressed}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export default function FreeStudio({
  doc,
  apiRef,
  onChange,
  onMode,
  modeTabs,
  propertiesAddon,
  workshop = false,
  onNotice,
  onBackup,
  onRequestPrint,
  toolbarAddon,
  workshopPreview,
  leftOpen = true,
  rightOpen = true,
  onCloseLeft,
  onCloseRight,
  onOpenLeft,
  onOpenRight,
  rightPanel,
  renderPaper,
  previewZoom,
  fitPreview,
  onFitZoom,
  onFitPreview,
  onZoomChange,
  onRestore,
  onResizeLeft,
  onNudgeLeft,
  sourcePageCount = 0,
  initialPage = 0,
  onPageChange,
  sourceRows,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onSourceText,
}: Props) {
  const host = useRef<HTMLDivElement>(null),
    scroll = useRef<HTMLDivElement>(null),
    flowRoot = useRef<HTMLDivElement>(null);
  const scene = useRef<Canvas | null>(null),
    model = useRef<FreeDocument>(undefined!),
    activePage = useRef(0);
  if (!model.current) {
    model.current = cloneData(doc.freeform!);
    if (!workshop)
      model.current = syncFlowPages(
        model.current,
        doc.pictures,
        sourcePageCount,
      );
    activePage.current = Math.min(initialPage, model.current.pages.length - 1);
  }
  const docRef = useRef(doc);
  docRef.current = doc;
  const [bindings] = useState(() => new CanvasBindings());
  const pendingPictures = useRef(doc.pictures),
    emittedPictures = useRef(doc.pictures);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const history = useRef<string[]>([]),
    cursor = useRef(0),
    loading = useRef(false),
    alive = useRef(true);
  if (!history.current.length)
    history.current.push(JSON.stringify(model.current));
  const updateRef = useRef<() => void>(() => {}),
    commitRef = useRef<() => void>(() => {});
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [imageUpload, setImageUpload] = useState(false);
  const clipboard = useRef<Item[]>([]),
    guides = useRef({ x: -1, y: -1 }),
    panning = useRef<{
      x: number;
      y: number;
      left: number;
      top: number;
    } | null>(null);
  const emitted = useRef(doc.freeform);
  const loadAbort = useRef<AbortController | null>(null);
  const [layerCache] = useState(() => new SceneLayerCache());
  const copyRequest = useRef(0);
  const pageTask = () => {
    const controller = loadAbort.current,
      canvas = scene.current;
    return () =>
      alive.current &&
      !loading.current &&
      scene.current === canvas &&
      loadAbort.current === controller &&
      !controller?.signal.aborted;
  };
  const publish = (data: FreeDocument) => {
    const next = cloneData(data);
    emitted.current = next;
    emittedPictures.current = pendingPictures.current;
    onChangeRef.current(next, pendingPictures.current);
  };
  const [brushWidth, setBrushWidth] = useState(2);
  const workshopRef = useRef(workshopPreview);
  workshopRef.current = workshopPreview;
  const frontLayer = useRef<HTMLDivElement>(null);
  const backLayer = useRef<HTMLDivElement>(null);
  const detailPreview = useRef<HTMLDivElement>(null);
  const detailPan = useRef<(() => void) | null>(null);
  const selectionFrame = useRef<SVGPolygonElement>(null);
  useEffect(() => () => detailPan.current?.(), []);
  const [detailZoom, setDetailZoom] = useState(0);
  const updateDetailPreview = useRef<() => void>(() => {});
  const [sourceSelection, setSourceSelection] =
    useState<SourceSelection | null>(null);
  const flowBase = doc.freeform?.base === "flow" && !!renderPaper;
  const sharedHistory = flowBase && !!onUndo && !!onRedo;
  const zoomRef = useRef(0.75),
    toolRef = useRef<"select" | "hand" | "draw">("select");
  const [pageIndex, setPageIndex] = useState(activePage.current),
    [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(true);
  const [localZoom, setLocalZoom] = useState(0.75);
  const zoom = previewZoom ?? localZoom;
  const setZoom = (value: SetStateAction<number>) => {
    const next = typeof value === "function" ? value(zoomRef.current) : value;
    zoomRef.current = next;
    setLocalZoom(next);
    onZoomChange?.(next);
  };
  const [autoFit, setAutoFit] = useState(previewZoom === undefined),
    [tool, setTool] = useState<"select" | "hand" | "draw">("select");
  const [leftTab, setLeftTab] = useState<"insert" | "objects">("insert"),
    [mobilePanel, setMobilePanel] = useState<
      "canvas" | "insert" | "properties"
    >("canvas");
  const hasAssistant = !!rightPanel;
  useEffect(() => {
    if (hasAssistant) setMobilePanel("properties");
  }, [hasAssistant]);
  const openState = useRef({ left: leftOpen, right: rightOpen });
  useEffect(() => {
    if (leftOpen && !openState.current.left) setMobilePanel("insert");
    if (rightOpen && !openState.current.right) setMobilePanel("properties");
    openState.current = { left: leftOpen, right: rightOpen };
  }, [leftOpen, rightOpen]);
  const [keepRatio, setKeepRatio] = useState(true);
  const [grid, setGrid] = useState(true),
    [snap, setSnap] = useState(true),
    snapRef = useRef(snap);
  snapRef.current = snap;
  const [help, setHelp] = useState(false),
    [confirm, setConfirm] = useState<"delete-page" | null>(null);
  const helpId = useId();
  const helpMode = workshop ? "maker" : "free";
  const [printPages, setPrintPages] = useState<
      { svg: string; page: FreePage; layers?: LayerSvg; sourceIndex?: number }[]
    >([]),
    [printing, setPrinting] = useState(false);
  const exportInFlight = useRef(false);
  const [tableRows, setTableRows] = useState(3),
    [tableCols, setTableCols] = useState(2);
  const [selection, setSelection] = useState<Item[]>([]);
  const page = model.current.pages[pageIndex] || model.current.pages[0];
  const pageCount = model.current.pages.length;
  const one = selection.length === 1 ? selection[0] : undefined,
    text = isText(one) ? one : undefined;
  const selectedTextStyle =
    text?.isEditing && text.selectionEnd > text.selectionStart
      ? text.getSelectionStyles()[0] || {}
      : {};
  const textWeight = selectedTextStyle.fontWeight ?? text?.fontWeight;
  const textItalic =
    (selectedTextStyle.fontStyle ?? text?.fontStyle) === "italic";
  const textUnderline = selectedTextStyle.underline ?? text?.underline;
  const textStrike = selectedTextStyle.linethrough ?? text?.linethrough;

  zoomRef.current = zoom;
  toolRef.current = tool;

  const detailRenderer = useRef<DetailRenderer | null>(null);
  const renderedLayers = useRef<ReturnType<SceneLayerCache["read"]>>({
    background: "",
    foreground: "",
  });
  updateDetailPreview.current = () => {
    const c = scene.current,
      viewport = detailPreview.current;
    const selected = c?.getActiveObject();
    if (!c || !viewport || !selected) return;
    detailRenderer.current ??= new DetailRenderer();
    detailRenderer.current.render(
      viewport,
      model.current.pages[activePage.current],
      selected.getBoundingRect(),
      renderedLayers.current,
      () =>
        host.current?.querySelector<HTMLElement>(
          ".free-source-paper > .resume-paper",
        ),
      [
        doc.lines,
        doc.settings,
        doc.template,
        doc.templateStyle,
        doc.pictures,
        doc.freeform?.sourceDesign,
        model.current.pages[activePage.current].width,
        model.current.pages[activePage.current].height,
        activePage.current,
        sourcePageCount,
      ],
      detailZoom,
      selected,
    );
  };
  useEffect(() => {
    const viewport = detailPreview.current;
    if (!viewport || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => updateDetailPreview.current());
    observer.observe(viewport);
    scene.current?.requestRenderAll();
    return () => observer.disconnect();
  }, [selection.length > 0, rightOpen, mobilePanel]);
  useEffect(() => {
    updateDetailPreview.current();
  }, [selection, zoom, detailZoom, doc]);
  const reflect = () => {
    const active = scene.current?.getActiveObject();
    if (active) configureCanvasControls(active);
    const selected = (scene.current?.getActiveObjects() || []) as Item[];
    setSelection(selected);
    if (selected.length) {
      setSourceSelection(null);
      workshopRef.current?.onElementPick();
    }
    setRevision((n) => n + 1);
  };
  updateRef.current = reflect;
  const snapshot = () => {
    const c = scene.current;
    if (c && workshop && !loading.current)
      c.getObjects().forEach((o) =>
        o.set("templateBounds", o.getBoundingRect()),
      );
    if (c && !loading.current && !loadFailed.current) {
      if (!workshop && flowBase)
        pendingPictures.current = bindings.snapshot(
          c,
          { ...docRef.current, pictures: pendingPictures.current },
          model.current,
          activePage.current,
        );
      else
        model.current.pages[activePage.current].canvas = {
          version: "7.4.0",
          objects: (c.toObject() as FreePage["canvas"]).objects,
        };
    }
    return model.current;
  };
  const record = (data: FreeDocument) => {
    const serialized = JSON.stringify(data);
    if (
      serialized === history.current[cursor.current] &&
      pendingPictures.current === docRef.current.pictures
    )
      return;
    if (sharedHistory) {
      // The parent already owns undo and redo. Keep only the comparison point.
      history.current = [serialized];
    } else {
      history.current = history.current.slice(0, cursor.current + 1);
      history.current.push(serialized);
      while (
        history.current.length > 40 ||
        (history.current.length > 2 &&
          history.current.reduce((n, s) => n + s.length, 0) > 30000000)
      )
        history.current.shift();
    }
    cursor.current = history.current.length - 1;
    publish(data);
  };
  const commit = () => {
    clearTimeout(timer.current);
    timer.current = undefined;
    if (loading.current || loadFailed.current || !alive.current) return;
    record(snapshot());
    reflect();
  };
  // All edits except in-progress text are committed synchronously. Serializing
  // a restored canvas here would turn hydration into a new edit and erase redo.
  const flush = () => {
    if (timer.current !== undefined) commitRef.current();
  };
  commitRef.current = commit;
  const loadFailed = useRef(false);
  const loadPage = async (index: number) => {
    const c = scene.current;
    if (!c) return;
    loadAbort.current?.abort();
    bindings.cancel();
    const controller = new AbortController();
    loadAbort.current = controller;
    layerCache.invalidate();
    loading.current = true;
    setBusy(true);
    c.discardActiveObject();
    setSourceSelection(null);
    activePage.current = index;
    setPageIndex(index);
    onPageChange?.(index);
    try {
      const p = model.current.pages[index];
      await c.loadFromJSON(p.canvas, undefined, { signal: controller.signal });
      if (!alive.current || scene.current !== c || controller.signal.aborted)
        return;
      c.backgroundColor = flowBase ? "" : p.background;
      c.setDimensions({
        width: p.width * zoomRef.current,
        height: p.height * zoomRef.current,
      });
      c.setZoom(zoomRef.current);
      c.getObjects().forEach((o) => {
        o.set({ ...base });
        o.setCoords();
      });
      if (flowBase && !workshop) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        if (!alive.current || controller.signal.aborted || scene.current !== c)
          return;
        await bindings.install(
          c,
          { ...docRef.current, pictures: pendingPictures.current },
          model.current,
          index,
          host.current?.querySelector(".free-source-paper > .resume-paper") ||
            null,
          base,
        );
      }
      if (!alive.current || controller.signal.aborted || scene.current !== c)
        return;
      loadFailed.current = false;
      c.getObjects().forEach(configureCanvasControls);
      layerCache.invalidate();
      setSelection([]);
      c.requestRenderAll();
    } catch {
      if (scene.current === c && !controller.signal.aborted) {
        loadFailed.current = true;
        onNotice?.("这页暂时无法打开。原始自由稿仍在，可从文件菜单下载备份。");
      }
    } finally {
      if (scene.current === c && loadAbort.current === controller) {
        loading.current = false;
        if (alive.current) {
          setBusy(false);
          reflect();
        }
      }
    }
  };
  const jumpToPage = (index: number) => {
    if (
      loading.current ||
      index === activePage.current ||
      index < 0 ||
      index >= model.current.pages.length
    )
      return;
    flush();
    if (scroll.current) scroll.current.scrollTop = 0;
    void loadPage(index);
  };
  const travel = async (direction: number) => {
    if (loading.current) return;
    if (flowBase && onUndo && onRedo) {
      flush();
      direction < 0 ? onUndo() : onRedo();
      return;
    }
    commit();
    const next = cursor.current + direction;
    if (next < 0 || next >= history.current.length) return;
    cursor.current = next;
    model.current = JSON.parse(history.current[next]);
    await loadPage(
      Math.min(activePage.current, model.current.pages.length - 1),
    );
    publish(model.current);
    reflect();
  };
  const withScene = (action: (c: Canvas) => void) => {
    const c = scene.current;
    if (!c || loading.current || loadFailed.current) return;
    action(c);
    layerCache.invalidate();
    c.getObjects().forEach((o) => o.setCoords());
    c.requestRenderAll();
    commit();
  };
  const selectObject = (object: Item) => {
    const c = scene.current;
    if (!c || loading.current) return;
    c.discardActiveObject();
    c.setActiveObject(object);
    c.requestRenderAll();
    reflect();
    const paper = host.current?.getBoundingClientRect();
    const viewport = scroll.current?.getBoundingClientRect();
    if (paper && viewport) {
      const b = object.getBoundingRect();
      const scale = zoomRef.current;
      const x = paper.left + b.left * scale;
      const y = paper.top + b.top * scale;
      const w = b.width * scale;
      const h = b.height * scale;
      scroll.current?.scrollBy(
        x > viewport.right || x + w < viewport.left
          ? x + w / 2 - (viewport.left + viewport.width / 2)
          : 0,
        y > viewport.bottom || y + h < viewport.top
          ? y + h / 2 - (viewport.top + viewport.height / 2)
          : 0,
      );
    }
    setMobilePanel("properties");
  };
  const add = (
    items: Item[],
    label: string,
    group = false,
    keepPlacement = false,
  ) => {
    withScene((c) => {
      c.discardActiveObject();
      const objects: Item[] = group
        ? [
            new Group(items, {
              ...base,
              subTargetCheck: true,
              interactive: true,
            }),
          ]
        : items;
      objects.forEach((o) => {
        const setup = workshopRef.current;
        const placement =
          !keepPlacement && setup ? setup.frames[setup.scope] : undefined;
        if (placement) {
          const box = o.getBoundingRect(),
            factor = Math.min(
              1,
              placement.height / Math.max(1, box.height),
              placement.width / Math.max(1, box.width),
            );
          o.set({
            left: placement.x,
            top: placement.y + (label === "分隔线" ? placement.height - 2 : 0),
            scaleX:
              label === "分隔线"
                ? (o.scaleX * placement.width) / Math.max(1, box.width)
                : o.scaleX * factor,
            scaleY: o.scaleY * factor,
          });
        }
        o.set({
          ...(placement ? { templateRole: placement.role } : {}),
          ...base,
          id: crypto.randomUUID(),
          label: o.label || label,
          plane:
            flowBase &&
            (o instanceof Rect ||
              o instanceof Circle ||
              o instanceof Triangle ||
              o instanceof FabricLine)
              ? "background"
              : "foreground",
        });
        configureCanvasControls(o);
        c.add(o);
      });
      c.setActiveObject(
        objects.length === 1
          ? objects[0]
          : new ActiveSelection(objects, { ...base, canvas: c }),
      );
    });
    setTool("select");
    setMobilePanel("canvas");
  };
  const insertText = (value = "在这里写下你的内容", size = 16) =>
    add(
      [
        new Textbox(value, {
          ...base,
          left: 60,
          top: 80,
          width: Math.min(340, page.width - 100),
          fontFamily: "Noto Sans SC",
          fontSize: size,
          fill: "#171717",
          splitByGrapheme: true,
          lineHeight: 1.4,
        }),
      ],
      value.slice(0, 18),
    );
  const patch = (values: Record<string, unknown>) =>
    withScene((c) => {
      c.getActiveObjects().forEach((o) => {
        if (isText(o) && o.isEditing && o.selectionEnd > o.selectionStart)
          o.setSelectionStyles(values as TextStyleDeclaration);
        else {
          o.set(values);
          if (o instanceof Group) {
            const paint = Object.fromEntries(
              Object.entries(values).filter(([k]) =>
                ["fill", "stroke", "strokeWidth", "strokeDashArray"].includes(
                  k,
                ),
              ),
            );
            const paintChildren = (group: Group) =>
              group.getObjects().forEach((child) => {
                child.set(paint);
                if (child instanceof Group) paintChildren(child);
              });
            if (Object.keys(paint).length) paintChildren(o);
          }
          if (isText(o))
            for (const line of Object.values(o.styles))
              for (const style of Object.values(line)) {
                for (const key of [
                  "fontSize",
                  "fontWeight",
                  "fontStyle",
                  "underline",
                  "linethrough",
                  "fill",
                  "fontFamily",
                ])
                  if (key in values)
                    Object.assign(style, { [key]: values[key] });
              }
        }
        o.setCoords();
      });
    });
  const remove = () =>
    withScene((c) => {
      const selected = c.getActiveObjects();
      c.discardActiveObject();
      selected.forEach((o) => {
        if (o.group && !(o.group instanceof ActiveSelection)) o.group.remove(o);
        else c.remove(o);
      });
    });
  const copy = async (duplicate = false) => {
    const c = scene.current;
    const objects = (c?.getActiveObjects() as Item[]) || [];
    if (!objects.length || loading.current) return;
    const current = pageTask(),
      request = ++copyRequest.current;
    // ActiveSelection children use group-relative coordinates. Restore page coordinates first.
    const multiple = objects.length > 1;
    if (multiple) c!.discardActiveObject();
    try {
      const copies = await cloneSceneObjects(objects);
      if (!alive.current || request !== copyRequest.current) {
        copies.forEach((object) => object.dispose());
        return;
      }
      clipboard.current.forEach((object) => object.dispose());
      clipboard.current = copies;
      if (duplicate && current()) await paste();
    } catch {
      if (current()) onNotice?.("复制未完成，请重新选择元素后重试。");
    } finally {
      if (
        multiple &&
        request === copyRequest.current &&
        current() &&
        !c!.getActiveObject()
      ) {
        c!.setActiveObject(
          new ActiveSelection(objects, { ...base, canvas: c! }),
        );
        c!.requestRenderAll();
      }
    }
  };
  const paste = async () => {
    if (!clipboard.current.length || loading.current) return;
    const current = pageTask();
    let objects: Item[];
    try {
      objects = await cloneSceneObjects(clipboard.current);
    } catch {
      if (current()) onNotice?.("粘贴未完成，请重新复制后重试。");
      return;
    }
    if (!current()) {
      objects.forEach((object) => object.dispose());
      return;
    }
    objects.forEach((o) =>
      o.set({
        left: o.left + 16,
        top: o.top + 16,
        label: `${o.label || "元素"}副本`,
        lockMovementX: false,
        lockMovementY: false,
        lockScalingX: false,
        lockScalingY: false,
        lockRotation: false,
        hasControls: true,
      }),
    );
    add(objects, "副本", false, true);
  };
  const workshopRole = (object: FabricObject) =>
    (object as Item & { templateRole?: string }).templateRole === "header"
      ? "header"
      : "section";
  const canGroup = (objects: FabricObject[]) =>
    objects.length > 1 &&
    (!workshop ||
      objects.every(
        (object) => workshopRole(object) === workshopRole(objects[0]),
      ));
  const groupSelection = () =>
    withScene((c) => {
      const objects = c.getActiveObjects();
      if (!canGroup(objects)) return;
      c.discardActiveObject();
      c.remove(...objects);
      const g = new Group(objects, {
        ...base,
        subTargetCheck: true,
        interactive: true,
      });
      g.set({
        id: crypto.randomUUID(),
        label: "组合",
        ...(workshop ? { templateRole: workshopRole(objects[0]) } : {}),
      } as object);
      c.add(g);
      c.setActiveObject(g);
    });
  const ungroup = () =>
    withScene((c) => {
      const o = c.getActiveObject();
      if (!(o instanceof Group) || o instanceof ActiveSelection) return;
      c.discardActiveObject();
      const children = o.removeAll();
      c.remove(o);
      children.forEach((v) =>
        v.set({
          ...base,
          id: crypto.randomUUID(),
          ...(workshop ? { templateRole: workshopRole(o) } : {}),
        }),
      );
      c.add(...children);
      c.setActiveObject(new ActiveSelection(children, { ...base, canvas: c }));
    });
  const align = (
    axis: "left" | "center" | "right" | "top" | "middle" | "bottom",
  ) =>
    withScene((c) => {
      const objects = c.getActiveObjects();
      if (!objects.length) return;
      c.discardActiveObject();
      const rects = objects.map((o) => o.getBoundingRect());
      const box =
        objects.length === 1
          ? { left: 0, top: 0, width: page.width, height: page.height }
          : {
              left: Math.min(...rects.map((r) => r.left)),
              top: Math.min(...rects.map((r) => r.top)),
              width:
                Math.max(...rects.map((r) => r.left + r.width)) -
                Math.min(...rects.map((r) => r.left)),
              height:
                Math.max(...rects.map((r) => r.top + r.height)) -
                Math.min(...rects.map((r) => r.top)),
            };
      objects.forEach((o) => {
        const r = o.getBoundingRect();
        if (axis === "left") o.left += box.left - r.left;
        if (axis === "right") o.left += box.left + box.width - r.left - r.width;
        if (axis === "center")
          o.left += box.left + (box.width - r.width) / 2 - r.left;
        if (axis === "top") o.top += box.top - r.top;
        if (axis === "bottom") o.top += box.top + box.height - r.top - r.height;
        if (axis === "middle")
          o.top += box.top + (box.height - r.height) / 2 - r.top;
        o.setCoords();
      });
      c.setActiveObject(
        objects.length === 1
          ? objects[0]
          : new ActiveSelection(objects, { ...base, canvas: c }),
      );
    });
  const distribute = (horizontal: boolean) =>
    withScene((c) => {
      const objects = c.getActiveObjects();
      if (objects.length < 3) return;
      c.discardActiveObject();
      objects.sort((a, b) =>
        horizontal
          ? a.getBoundingRect().left - b.getBoundingRect().left
          : a.getBoundingRect().top - b.getBoundingRect().top,
      );
      const rects = objects.map((o) => o.getBoundingRect()),
        first = rects[0],
        last = rects.at(-1)!;
      const extent = horizontal
        ? last.left + last.width - first.left
        : last.top + last.height - first.top;
      const gap =
        (extent -
          rects.reduce((n, r) => n + (horizontal ? r.width : r.height), 0)) /
        (objects.length - 1);
      let position = horizontal ? first.left : first.top;
      objects.forEach((o, i) => {
        if (horizontal) o.left += position - rects[i].left;
        else o.top += position - rects[i].top;
        position += (horizontal ? rects[i].width : rects[i].height) + gap;
        o.setCoords();
      });
      c.setActiveObject(new ActiveSelection(objects, { ...base, canvas: c }));
    });
  const order = (action: "front" | "back" | "up" | "down") =>
    withScene((c) => {
      c.getActiveObjects().forEach((o) => {
        if (action === "front") c.bringObjectToFront(o);
        if (action === "back") c.sendObjectToBack(o);
        if (action === "up") c.bringObjectForward(o);
        if (action === "down") c.sendObjectBackwards(o);
      });
    });
  const insertIcon = async (name: keyof typeof iconSet) => {
    const current = pageTask();
    // Lucide nodes are static application assets, never user-provided SVG markup.
    const Icon = iconSet[name];
    const { createRoot } = await import("react-dom/client");
    const rootNode = document.createElement("div");
    const root = createRoot(rootNode);
    flushSync(() =>
      root.render(
        <Icon
          size={28}
          color={name === "QQ" ? "#171717" : doc.settings.accent}
        />,
      ),
    );
    const markup = rootNode.innerHTML;
    root.unmount();
    const result = await loadSVGFromString(markup);
    if (!current()) {
      result.objects.forEach((object) => object?.dispose());
      return;
    }
    const object = util.groupSVGElements(
      result.objects.filter((o): o is FabricObject => !!o),
      result.options,
    );
    object.set({ ...base, left: 60, top: 80 });
    object.scaleToWidth(28);
    add([object], name);
  };
  const addUploadedImage = async (
    src: string,
    name: string,
    signal: AbortSignal,
  ) => {
    const current = pageTask();
    if (!scene.current || !current()) throw new Error("画布尚未就绪，请重试。");
    const image = await FabricImage.fromURL(src);
    if (signal.aborted || !current()) {
      image.dispose();
      if (!signal.aborted)
        throw new Error("页面已切换，请确认添加位置后重试。");
      return;
    }
    image.set({ ...base, left: 60, top: 80 });
    image.scaleToWidth(Math.min(180, image.width));
    add([image], name);
  };
  const insertTable = () => {
    const objects: Item[] = [],
      w = Math.min(560, page.width - 100) / tableCols,
      h = 38;
    for (let r = 0; r < tableRows; r++)
      for (let col = 0; col < tableCols; col++) {
        objects.push(
          new Rect({
            ...base,
            left: 50 + col * w,
            top: 100 + r * h,
            width: w,
            height: h,
            fill: r === 0 ? "#eef2f6" : "#ffffff",
            stroke: "#bbc2ca",
            strokeWidth: 1,
          }),
        );
        objects.push(
          new Textbox(r === 0 ? `栏目 ${col + 1}` : "填写内容", {
            ...base,
            left: 58 + col * w,
            top: 108 + r * h,
            width: w - 16,
            fontSize: 13,
            fontFamily: "Noto Sans SC",
            fill: "#171717",
            splitByGrapheme: true,
          }),
        );
      }
    add(objects, "表格", true);
  };
  const insertBlock = (columns: boolean) => {
    const heading = new Textbox("经历标题", {
      ...base,
      left: 50,
      top: 80,
      width: page.width - 100,
      fontFamily: "Noto Sans SC",
      fontSize: 19,
      fontWeight: 700,
      fill: doc.settings.accent,
    });
    const rule = new Rect({
      ...base,
      left: 50,
      top: 111,
      width: page.width - 100,
      height: 1,
      fill: doc.settings.accent,
    });
    const first = new Textbox(
      columns
        ? "左侧内容\n填写经历、职责或技能。"
        : "公司 / 项目名称                         起止时间\n• 写下你的具体贡献\n• 用真实结果说明工作成果",
      {
        ...base,
        left: 50,
        top: 124,
        width: columns ? (page.width - 120) / 2 : page.width - 100,
        fontSize: 14,
        fontFamily: "Noto Sans SC",
        fill: "#171717",
        lineHeight: 1.5,
        splitByGrapheme: true,
      },
    );
    const objects: Item[] = [heading, rule, first];
    if (columns)
      objects.push(
        new Textbox("右侧内容\n填写补充说明。", {
          ...base,
          left: page.width / 2 + 10,
          top: 124,
          width: (page.width - 120) / 2,
          fontSize: 14,
          fontFamily: "Noto Sans SC",
          fill: "#171717",
          lineHeight: 1.5,
          splitByGrapheme: true,
        }),
      );
    add(objects, columns ? "双栏板块" : "经历板块", true);
  };
  const newPage = async (duplicate = false) => {
    if (model.current.pages.length >= 20 || loading.current) return;
    snapshot();
    const next = duplicate
      ? cloneData(page)
      : { ...blankFreePage(), width: page.width, height: page.height };
    next.id = crypto.randomUUID();
    next.keepBlank = true;
    const destination = flowBase ? model.current.pages.length : pageIndex + 1;
    model.current.pages.splice(destination, 0, next);
    record(model.current);
    await loadPage(destination);
  };
  const moveToPage = (index: number) => {
    if (index === pageIndex || index < 0) return;
    withScene((c) => {
      const objects = c.getActiveObjects();
      c.discardActiveObject();
      model.current.pages[index].canvas.objects.push(
        ...objects.map((o) => o.toObject()),
      );
      c.remove(...objects);
    });
  };
  const makeSvg = async (p: FreePage) =>
    (await import("./freeScene")).sceneSvg(p);
  // Export spans font and SVG loads. Never mix an old drawing with new text.
  const beginExport = () => {
    flush();
    const sourceDoc = { ...docRef.current, freeform: model.current };
    const revision = emitted.current;
    const assertCurrent = () => {
      if (
        !alive.current ||
        emitted.current !== revision ||
        docRef.current.lines !== sourceDoc.lines ||
        docRef.current.settings !== sourceDoc.settings ||
        docRef.current.templateStyle !== sourceDoc.templateStyle ||
        docRef.current.name !== sourceDoc.name
      )
        throw new DocumentChanged();
    };
    return { sourceDoc, assertCurrent };
  };
  const exportImage = async (format: "png" | "svg") => {
    if (loading.current || loadFailed.current || exportInFlight.current) return;
    exportInFlight.current = true;
    setBusy(true);
    try {
      const { sourceDoc, assertCurrent } = beginExport();
      const data = sourceDoc.freeform;
      const index = activePage.current;
      const filename = exportFilename(
        sourceDoc.name,
        format,
        data.pages.length > 1 ? index : undefined,
      );
      const exportPage = cloneData(
        pageWithTemplateArt(sourceDoc, data.pages[index], index)!,
      );
      let url: string;
      if (flowBase) {
        await loadResumeFonts(
          sourceDoc.settings.font,
          sourceDoc.templateStyle?.slots,
        );
        const p = exportPage;
        const { sceneSvg } = await import("./freeScene");
        const layers = {
          background: await sceneSvg(p, "background"),
          foreground: await sceneSvg(p, "foreground"),
        };
        assertCurrent();
        flushSync(() =>
          setPrintPages([{ svg: "", page: p, layers, sourceIndex: index }]),
        );
        const root = flowRoot.current!;
        root.style.cssText =
          "display:block;position:fixed;left:-20000px;top:0;pointer-events:none";
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
        const paper = root.querySelector<HTMLElement>(".resume-paper");
        if (!paper) throw new Error("原稿尚未准备好");
        url = await (await import("./domExport")).exportPaper(paper, format);
      } else if (format === "svg") {
        const svg = await makeSvg(exportPage);
        assertCurrent();
        download(filename, svg, "image/svg+xml");
        return;
      } else {
        const c = new StaticCanvas(undefined, {
          width: exportPage.width,
          height: exportPage.height,
        });
        try {
          await c.loadFromJSON(exportPage.canvas);
          c.backgroundColor = exportPage.background;
          url = c.toDataURL({ format: "png", multiplier: 2 });
        } finally {
          await c.dispose();
        }
      }
      assertCurrent();
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
    } catch (error) {
      if (alive.current)
        onNotice?.(
          error instanceof DocumentChanged
            ? error.message
            : "本页图片未能生成，请检查图层和图片后重试。",
        );
    } finally {
      if (flowRoot.current) flowRoot.current.style.cssText = "";
      setPrintPages([]);
      exportInFlight.current = false;
      setBusy(false);
    }
  };
  const setSourceDesign = (patch: Partial<SourceDesign>, frame = false) => {
    if (!sourceSelection) return;
    const id = sourceSelection.id;
    const data = model.current;
    const template = docRef.current.templateStyle;
    const scope = template?.regions ? template.id : undefined;
    const styles = scope
      ? data.templateSourceDesign?.[scope]
      : data.sourceDesign;
    const current = styles?.[id] || {};
    let design: SourceDesign;
    if (sourceSelection.tag !== undefined && !frame)
      design = {
        ...current,
        tags: {
          ...current.tags,
          [sourceSelection.tag]: {
            ...current.tags?.[sourceSelection.tag],
            ...patch,
          },
        },
      };
    else design = { ...current, ...patch };
    const next = { ...styles, [id]: design };
    if (scope)
      data.templateSourceDesign = {
        ...data.templateSourceDesign,
        [scope]: next,
      };
    else data.sourceDesign = next;
    commit();
  };
  const selectedSourceLine =
    sourceSelection && doc.lines.find((line) => line.id === sourceSelection.id);
  const selectedSourceDesign = selectedSourceLine
    ? lineDesign({ ...doc, freeform: model.current }, selectedSourceLine)
    : {};
  const clearPrint = () => {
    setPrinting(false);
    setPrintPages([]);
  };
  const ready = () =>
    !!scene.current &&
    !loading.current &&
    !loadFailed.current &&
    !exportInFlight.current;
  const preparePrint = async (signal: AbortSignal) => {
    if (!ready()) throw new DocumentChanged();
    exportInFlight.current = true;
    setBusy(true);
    const unlock = () => {
      exportInFlight.current = false;
      if (alive.current) setBusy(false);
    };
    signal.addEventListener("abort", unlock, { once: true });
    try {
      const { sourceDoc, assertCurrent: checkSource } = beginExport();
      const assertCurrent = () => {
        signal.throwIfAborted();
        checkSource();
      };
      const data = sourceDoc.freeform;
      const exportPages = cloneData(
        data.pages.map((p, i) => pageWithTemplateArt(sourceDoc, p, i)!),
      );
      const result: typeof printPages = [];
      const { sceneSvg } = await import("./freeScene");
      for (const p of exportPages) {
        assertCurrent();
        if (!flowBase) {
          result.push({ page: p, svg: await sceneSvg(p) });
          continue;
        }
        const [background, foreground] = await Promise.all([
          sceneSvg(p, "background"),
          sceneSvg(p, "foreground"),
        ]);
        result.push({ page: p, svg: "", layers: { background, foreground } });
      }
      // The 20-page cap applies to editable canvases, not the source document.
      if (flowBase && sourcePageCount > result.length) {
        const { width, height } = data.pages[0];
        while (result.length < sourcePageCount)
          result.push({
            svg: "",
            page: { ...blankFreePage(), width, height },
            layers: { background: "", foreground: "" },
          });
      }
      assertCurrent();
      flushSync(() => {
        setPrintPages(result);
        setPrinting(true);
      });
      return {
        root: flowRoot.current!,
        assertCurrent: checkSource,
        clear: clearPrint,
      };
    } finally {
      signal.removeEventListener("abort", unlock);
      if (!signal.aborted) unlock();
    }
  };
  const print = async () => {
    if (onRequestPrint) return onRequestPrint();
    if (!ready()) return;
    const prepared = await preparePrint(new AbortController().signal);
    try {
      prepared.assertCurrent();
      printResume(docRef.current.name);
    } catch (error) {
      prepared.clear();
      throw error;
    }
  };
  const api = {
    print,
    flush,
    undo: () => {
      void travel(-1);
    },
    redo: () => {
      void travel(1);
    },
    ready,
    preparePrint,
    showPage: jumpToPage,
  };
  apiRef.current = api;

  useEffect(() => {
    alive.current = true;
    const el = document.createElement("canvas");
    host.current!.appendChild(el);
    const c = new Canvas(el, {
      width: page.width,
      height: page.height,
      backgroundColor: "#ffffff",
      preserveObjectStacking: true,
      enablePointerEvents: workshop,
      moveCursor: elementMoveCursor,
      hoverCursor: elementMoveCursor,
      selectionColor: "#b8755915",
      selectionBorderColor: "#b8755980",
      enableRetinaScaling: true,
    });
    scene.current = c;
    const invalidate = () => layerCache.invalidate();
    let strokePlacement: ReturnType<
      NonNullable<Props["workshopPreview"]>["onPoint"]
    >;
    const modified = () => {
      invalidate();
      commitRef.current();
    };
    const select = () => {
      // ActiveSelection temporarily changes child coordinates and group transforms.
      invalidate();
      updateRef.current();
    };
    for (const event of [
      "object:added",
      "object:removed",
      "object:moving",
      "object:scaling",
      "object:rotating",
      "object:skewing",
      "text:changed",
    ] as const)
      c.on(event, invalidate);
    c.on("object:modified", modified);
    const hidden: Item[] = [];
    c.on("before:render", () => {
      if (!flowBase) return;
      hidden.length = 0;
      c.getObjects().forEach((item) => {
        const o = item as Item;
        if (o.visible && o.plane !== "background") {
          hidden.push(o);
          o.visible = false;
        }
      });
    });
    c.on("after:render", () => {
      hidden.forEach((o) => {
        o.visible = true;
      });
      if (flowBase || detailPreview.current) {
        const p = model.current.pages[activePage.current];
        const previous = renderedLayers.current;
        const layers = layerCache.read(c.getObjects(), p, workshop);
        renderedLayers.current = layers;
        const setup = workshopRef.current;
        if (setup && layers.workshop && layers !== previous) {
          const overflowing = c.getObjects().some((object) => {
            const region = setup.frames[workshopRole(object)];
            if (!object.visible || !region) return false;
            const { left, top, width, height } = object.getBoundingRect();
            return (
              left < region.x - 1 ||
              top < region.y - 1 ||
              left + width > region.x + region.width + 1 ||
              top + height > region.y + region.height + 1
            );
          });
          setup.onArt(layers.workshop, overflowing);
        }
      }
      // Read detail viewport geometry before writing any SVG layer DOM.
      updateDetailPreview.current();
      const active = c.getActiveObject();
      const points =
        active?.visible && toolRef.current === "select"
          ? active
              .getCoords()
              .map((point) => {
                const screen = util.transformPoint(point, c.viewportTransform);
                return screen.x + "," + screen.y;
              })
              .join(" ")
          : "";
      const frame = selectionFrame.current;
      if (frame && frame.getAttribute("points") !== points)
        frame.setAttribute("points", points);
      if (flowBase) {
        setSvgContent(backLayer.current, renderedLayers.current.background);
        setSvgContent(frontLayer.current, renderedLayers.current.foreground);
      }
      if (flowBase) {
        if (workshop || toolRef.current !== "select") {
          c.upperCanvasEl.style.clipPath = "";
          return;
        }
        const z = zoomRef.current,
          paths: string[] = [];
        const rectangle = (x: number, y: number, w: number, h: number) =>
          paths.push(`M${x * z} ${y * z}h${w * z}v${h * z}h${-w * z}Z`);
        const active = new Set(c.getActiveObjects());
        c.getObjects()
          .filter((o) => o.visible)
          .forEach((item) => {
            const r = item.getBoundingRect(),
              pad = active.has(item) ? 42 : 4;
            if ((item as Item).plane === "background") {
              if (active.has(item))
                rectangle(
                  r.left + r.width / 2 - 7 / z,
                  r.top + r.height / 2 - 7 / z,
                  14 / z,
                  14 / z,
                );
              rectangle(r.left - pad, r.top - pad, r.width + pad * 2, pad + 5);
              rectangle(
                r.left - pad,
                r.top + r.height - 5,
                r.width + pad * 2,
                pad + 5,
              );
              rectangle(r.left - pad, r.top, pad + 5, r.height);
              rectangle(r.left + r.width - 5, r.top, pad + 5, r.height);
            } else
              rectangle(
                r.left - pad,
                r.top - pad,
                r.width + pad * 2,
                r.height + pad * 2,
              );
          });
        c.upperCanvasEl.style.clipPath = paths.length
          ? `path('${paths.join(" ")}')`
          : "inset(50%)";
      }
    });
    c.on("selection:created", select);
    c.on("selection:updated", select);
    c.on("selection:cleared", select);
    c.on("text:changed", () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => commitRef.current(), 180);
    });
    c.on("text:editing:exited", modified);
    c.on("text:selection:changed", select);
    c.freeDrawingBrush = new PencilBrush(c);
    c.freeDrawingBrush.color = doc.settings.accent;
    c.freeDrawingBrush.width = 2;
    c.on("path:created", ({ path }) => {
      if (workshop) {
        path.set({
          templateRole:
            strokePlacement?.role || workshopRef.current?.scope || "section",
          top: path.top - (strokePlacement?.offsetY || 0),
        });
        strokePlacement = undefined;
        path.setCoords();
      }
      path.set({ ...base, id: crypto.randomUUID(), label: "手绘线条" });
      modified();
    });
    if (workshop) {
      c.on("before:transform", ({ e }) => {
        if (e instanceof PointerEvent && e.isPrimary)
          c.upperCanvasEl.setPointerCapture(e.pointerId);
      });
      c.on("mouse:down", ({ e, target }) => {
        const tool = toolRef.current;
        if (tool === "hand" || (target && tool !== "draw")) return;
        const { x, y } = c.getScenePoint(e);
        const hit = workshopRef.current?.onPoint(x, y);
        if (tool === "draw") strokePlacement = hit;
        if (tool === "select") {
          const point = "clientX" in e ? e : e.changedTouches[0];
          if (!point) return;
          const row = [
            ...(host.current?.querySelectorAll<HTMLElement>(
              "[data-maker-row]",
            ) || []),
          ].find((element) => {
            const box = element.getBoundingClientRect();
            return (
              point.clientX >= box.left &&
              point.clientX <= box.right &&
              point.clientY >= box.top &&
              point.clientY <= box.bottom
            );
          });
          if (row?.dataset.makerRow) {
            workshopRef.current?.onRowPick(row.dataset.makerRow);
            setMobilePanel("properties");
          } else workshopRef.current?.onElementPick();
        }
      });
    }
    c.on("object:moving", ({ target }) => {
      if (!snapRef.current) return;
      const p = model.current.pages[activePage.current],
        r = target.getBoundingRect();
      const xs = [0, 42, p.width / 2, p.width - 42, p.width],
        ys = [0, 31, p.height / 2, p.height - 31, p.height];
      const active = new Set(c.getActiveObjects());
      c.getObjects()
        .filter((o) => o !== target && !active.has(o))
        .forEach((o) => {
          const b = o.getBoundingRect();
          xs.push(b.left, b.left + b.width / 2, b.left + b.width);
          ys.push(b.top, b.top + b.height / 2, b.top + b.height);
        });
      guides.current = { x: -1, y: -1 };
      for (const [axis, targets, points] of [
        ["x", xs, [r.left, r.left + r.width / 2, r.left + r.width]],
        ["y", ys, [r.top, r.top + r.height / 2, r.top + r.height]],
      ] as const) {
        let delta = 5,
          found: number | undefined;
        for (const guide of targets)
          for (const point of points)
            if (Math.abs(guide - point) < Math.abs(delta)) {
              delta = guide - point;
              found = guide;
            }
        if (found !== undefined) {
          if (axis === "x") target.left += delta;
          else target.top += delta;
          guides.current[axis] = found;
        }
      }
      const v = host.current?.querySelector<HTMLElement>(".free-guide-v"),
        h = host.current?.querySelector<HTMLElement>(".free-guide-h");
      if (v) {
        v.style.display = guides.current.x < 0 ? "none" : "block";
        v.style.left = guides.current.x * zoomRef.current + "px";
      }
      if (h) {
        h.style.display = guides.current.y < 0 ? "none" : "block";
        h.style.top = guides.current.y * zoomRef.current + "px";
      }
    });
    c.on("mouse:up", () => {
      host.current
        ?.querySelectorAll<HTMLElement>(".free-guide")
        .forEach((el) => {
          el.style.display = "none";
        });
    });
    void loadPage(activePage.current);
    return () => {
      flush();
      alive.current = false;
      loadAbort.current?.abort();
      clipboard.current.forEach((object) => object.dispose());
      clipboard.current = [];
      bindings.cancel();
      clearTimeout(timer.current);
      apiRef.current = null;
      if (scene.current === c) scene.current = null;
      void c.dispose().then(() => el.remove());
    };
  }, []);
  useEffect(() => {
    if (
      !flowBase ||
      !doc.freeform ||
      (emitted.current === doc.freeform &&
        emittedPictures.current === doc.pictures)
    )
      return;
    emitted.current = doc.freeform;
    emittedPictures.current = doc.pictures;
    pendingPictures.current = doc.pictures;
    model.current = cloneData(doc.freeform);
    if (!workshop)
      model.current = syncFlowPages(
        model.current,
        doc.pictures,
        sourcePageCount,
      );
    if (sharedHistory) history.current = [JSON.stringify(model.current)];
    void loadPage(Math.min(activePage.current, model.current.pages.length - 1));
  }, [doc.freeform, doc.pictures]);
  const activeWorkshopRow = workshopPreview?.activeRow;
  useEffect(() => {
    if (!activeWorkshopRow) return;
    scene.current?.discardActiveObject();
    scene.current?.requestRenderAll();
    setMobilePanel("properties");
  }, [activeWorkshopRow]);
  const headerZone = workshopPreview?.frames.header;
  const sectionZone = workshopPreview?.frames.section;
  useEffect(() => {
    if (!workshop) return;
    layerCache.invalidate();
    scene.current?.requestRenderAll();
  }, [
    headerZone?.x,
    headerZone?.y,
    headerZone?.width,
    headerZone?.height,
    sectionZone?.x,
    sectionZone?.y,
    sectionZone?.width,
    sectionZone?.height,
  ]);
  useEffect(() => {
    if (!flowBase || workshop || !scene.current || loading.current) return;
    const frame = requestAnimationFrame(() => {
      const c = scene.current;
      if (!c || loading.current) return;
      void bindings
        .install(
          c,
          docRef.current,
          model.current,
          activePage.current,
          host.current?.querySelector(".free-source-paper > .resume-paper") ||
            null,
          base,
          false,
        )
        .then(() => {
          if (alive.current) {
            layerCache.invalidate();
            c.getObjects().forEach(configureCanvasControls);
            reflect();
            c.requestRenderAll();
          }
        })
        .catch(() => onNotice?.("模板装饰未能更新，可切换模式后重试。"));
    });
    return () => cancelAnimationFrame(frame);
  }, [
    doc.lines,
    doc.settings,
    doc.template,
    doc.templateStyle,
    doc.pictures,
    page.width,
    page.height,
  ]);
  useEffect(() => {
    if (!sourceSelection || !flowBase) return;
    const row = host.current?.querySelector<HTMLElement>(
      `[data-line="${sourceSelection.id}"]`,
    );
    const target =
      sourceSelection.tag === undefined
        ? row
        : row?.querySelector<HTMLElement>(
            `code[data-free-tag="${sourceSelection.tag}"]`,
          );
    if (!target) setSourceSelection(null);
    else if (target !== sourceSelection.target)
      setSourceSelection({ ...sourceSelection, target });
  }, [doc.lines]);
  useEffect(() => {
    if (scene.current?.freeDrawingBrush) {
      scene.current.freeDrawingBrush.color = doc.settings.accent;
      scene.current.freeDrawingBrush.width = brushWidth;
    }
  }, [doc.settings.accent, brushWidth]);
  useEffect(() => {
    const c = scene.current;
    if (!c) return;
    c.isDrawingMode = tool === "draw";
    c.selection = tool === "select";
    c.skipTargetFind = tool === "hand";
    c.defaultCursor = tool === "hand" ? "grab" : "default";
    c.requestRenderAll();
  }, [tool]);
  useEffect(() => {
    const c = scene.current;
    if (!c) return;
    c.setDimensions({ width: page.width * zoom, height: page.height * zoom });
    c.setZoom(zoom);
    c.requestRenderAll();
  }, [zoom, page.width, page.height]);
  useEffect(() => {
    if (!flowBase || workshop) return;
    const before = model.current;
    const next = syncFlowPages(
      before,
      docRef.current.pictures,
      sourcePageCount,
    );
    if (next !== before) {
      model.current = next;
      if (activePage.current >= next.pages.length)
        void loadPage(next.pages.length - 1);
      else setRevision((value) => value + 1);
    }
    if (sourcePageCount > 20)
      onNotice?.("自由模式可编辑前 20 页，导出 PDF 会保留全部正文。");
  }, [sourcePageCount]);
  useEffect(() => {
    if (!(previewZoom === undefined ? autoFit : fitPreview) || !scroll.current)
      return;
    const fit = () => {
      const area = scroll.current!;
      if (area.clientWidth <= 0) return;
      const value = Math.min(
        2,
        Math.max(
          0.2,
          (area.clientWidth -
            parseFloat(getComputedStyle(area).paddingLeft) -
            parseFloat(getComputedStyle(area).paddingRight) -
            2) /
            page.width,
        ),
      );
      if (onFitZoom) onFitZoom(value);
      else setZoom(value);
    };
    const observer = new ResizeObserver(fit);
    observer.observe(scroll.current);
    fit();
    return () => observer.disconnect();
  }, [autoFit, page.width, mobilePanel, fitPreview]);
  useEffect(() => {
    window.addEventListener("afterprint", clearPrint);
    return () => window.removeEventListener("afterprint", clearPrint);
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement,
        editing = scene.current
          ?.getActiveObjects()
          .some((o) => isText(o) && o.isEditing);
      if (
        target.closest('input,textarea,select,[contenteditable="true"]') ||
        editing ||
        loading.current ||
        loadFailed.current
      )
        return;
      const command = e.ctrlKey || e.metaKey;
      if (
        command &&
        ["z", "y", "d", "g", "c", "v", "a"].includes(e.key.toLowerCase())
      )
        e.preventDefault();
      if (command && e.key.toLowerCase() === "z") {
        void travel(e.shiftKey ? 1 : -1);
        return;
      }
      if (command && e.key.toLowerCase() === "y") {
        void travel(1);
        return;
      }
      if (command && e.key.toLowerCase() === "d") {
        void copy(true);
        return;
      }
      if (command && e.key.toLowerCase() === "c") {
        void copy();
        return;
      }
      if (command && e.key.toLowerCase() === "v") {
        void paste();
        return;
      }
      if (command && e.key.toLowerCase() === "g") {
        e.shiftKey ? ungroup() : groupSelection();
        return;
      }
      if (command && e.key.toLowerCase() === "a") {
        const c = scene.current!;
        c.discardActiveObject();
        c.setActiveObject(
          new ActiveSelection(
            c.getObjects().filter((o) => o.selectable && o.visible),
            { canvas: c },
          ),
        );
        c.requestRenderAll();
        reflect();
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        if (!scene.current?.getActiveObject()) return;
        e.preventDefault();
        remove();
      }
      if (e.key === "Escape") {
        scene.current?.discardActiveObject();
        scene.current?.requestRenderAll();
        setConfirm(null);
        setHelp(false);
        setSourceSelection(null);
        reflect();
      }
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
        const active = scene.current?.getActiveObject();
        if (!active || active.lockMovementX) return;
        e.preventDefault();
        const step = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
        withScene((c) => {
          const o = c.getActiveObject();
          if (!o || o.lockMovementX) return;
          if (e.key === "ArrowLeft") o.left -= step;
          if (e.key === "ArrowRight") o.left += step;
          if (e.key === "ArrowUp") o.top -= step;
          if (e.key === "ArrowDown") o.top += step;
        });
      }
    };
    window.addEventListener("keydown", key);

    return () => {
      window.removeEventListener("keydown", key);
    };
  });

  const objects = (scene.current?.getObjects() || []) as Item[];
  const overflowCount = objects.filter((o) => {
    const r = o.getBoundingRect();
    return (
      o.visible &&
      (r.left < -1 ||
        r.top < -1 ||
        r.left + r.width > page.width + 1 ||
        r.top + r.height > page.height + 1)
    );
  }).length;
  useEffect(() => {
    if (!workshop && !busy && overflowCount > 0)
      onNotice?.(`有 ${overflowCount} 个元素超出纸张，导出时会被裁切。`);
  }, [busy, onNotice, overflowCount, workshop]);
  void revision;
  return (
    <div
      className={`free-studio ${printing ? "is-printing" : ""}`}
      data-panel={mobilePanel}
      style={
        {
          "--free-left-width": leftOpen ? "var(--editor-width, 300px)" : "0px",
          "--free-right-width": rightOpen ? "248px" : "0px",
        } as CSSProperties
      }
    >
      {loadFailed.current && !busy && (
        <div className="canvas-recovery" role="alert">
          <span>此页未能完整加载。已暂停画布编辑，原稿仍保留。</span>
          {modeTabs}
          <button onClick={() => void loadPage(activePage.current)}>
            重新加载
          </button>
        </div>
      )}
      {leftOpen && (
        <aside
          className={`free-left ${mobilePanel === "insert" ? "free-mobile-show" : ""}`}
        >
          <div className="editor-heading">
            {loadFailed.current && !busy
              ? null
              : modeTabs || (
                  <div
                    className="mode-tabs"
                    role="tablist"
                    aria-label="编辑方式"
                  >
                    <button
                      role="tab"
                      aria-selected={false}
                      onClick={() => {
                        commit();
                        onMode("simple");
                      }}
                    >
                      简单编辑
                    </button>
                    <button
                      role="tab"
                      aria-selected={false}
                      onClick={() => {
                        commit();
                        onMode("md");
                      }}
                    >
                      Markdown
                    </button>
                    <button role="tab" aria-selected={true}>
                      自由模式
                    </button>
                  </div>
                )}
            {onCloseLeft && (
              <button
                className="icon-button"
                aria-label="收起编辑区"
                title="收起编辑区"
                onClick={onCloseLeft}
              >
                <PanelLeft size={16} />
              </button>
            )}
          </div>
          <div className="free-library-tabs">
            <button
              aria-pressed={leftTab === "insert"}
              onClick={() => setLeftTab("insert")}
            >
              添加元素
            </button>
            <button
              aria-pressed={leftTab === "objects"}
              onClick={() => setLeftTab("objects")}
            >
              画布元素 <span>{objects.length}</span>
            </button>
          </div>
          <div className="free-side-scroll">
            {leftTab === "insert" ? (
              <>
                {!workshop && (
                  <>
                    <section>
                      <h3>常用图标</h3>
                      <div className="free-icons">
                        {Object.entries(iconSet).map(([name, Icon]) => (
                          <button
                            key={name}
                            title={name}
                            aria-label={`插入${name}图标`}
                            disabled={busy}
                            onClick={() => {
                              void insertIcon(
                                name as keyof typeof iconSet,
                              ).catch(() =>
                                onNotice?.("图标未能添加，请重试。"),
                              );
                            }}
                          >
                            <Icon size={20} />
                            <span>{name}</span>
                          </button>
                        ))}
                      </div>
                    </section>
                  </>
                )}
                <section>
                  <h3>图片与图形</h3>
                  <div className="free-inserts">
                    <button
                      className="free-upload-primary"
                      disabled={busy}
                      onClick={() => setImageUpload(true)}
                    >
                      <ImagePlus size={19} />
                      <span>上传图标</span>
                    </button>
                    {[
                      ["分隔线", Minus],
                      ["矩形", Square],
                      ["圆角矩形", RectangleHorizontal],
                      ["圆形", CircleIcon],
                      ["标题色带", RectangleHorizontal],
                      ["虚线", Minus],
                      ["箭头", ArrowRight],
                      ["曲线", Spline],
                      ["三角形", Shapes],
                    ].map(([label, Icon]) => {
                      const name = label as string,
                        ShapeIcon = Icon as typeof Minus;
                      return (
                        <button
                          key={name}
                          disabled={busy}
                          onClick={() =>
                            add(
                              [
                                makeCanvasShape(
                                  name,
                                  doc.settings.accent,
                                  page.width,
                                ),
                              ],
                              name,
                            )
                          }
                        >
                          <ShapeIcon size={19} />
                          <span>{name}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
                {workshop && (
                  <section>
                    <h3>绘图工具</h3>
                    <div className="free-inserts">
                      <button
                        onClick={() => setTool("draw")}
                        aria-pressed={tool === "draw"}
                      >
                        <Pencil size={18} />
                        画笔
                      </button>
                      <button onClick={() => setTool("select")}>
                        <MousePointer2 size={18} />
                        选择与移动
                      </button>
                      {workshopShapes
                        .filter(
                          (name) =>
                            !["圆角矩形", "虚线", "箭头", "曲线"].includes(
                              name,
                            ),
                        )
                        .map((name) => (
                          <button
                            key={name}
                            disabled={busy}
                            onClick={() =>
                              add(
                                [makeWorkshopShape(name, doc.settings.accent)],
                                name,
                              )
                            }
                          >
                            <Shapes size={18} />
                            {name}
                          </button>
                        ))}
                    </div>
                    <label className="free-full-label">
                      画笔粗细
                      <NumericInput
                        label="画笔粗细"
                        value={brushWidth}
                        min={1}
                        max={60}
                        onChange={setBrushWidth}
                      />
                    </label>
                  </section>
                )}
                {!workshop && (
                  <>
                    <section>
                      <h3>文字与板块</h3>
                      <div className="free-inserts">
                        <button disabled={busy} onClick={() => insertText()}>
                          <Type size={19} />
                          <span>文字</span>
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => insertText("板块标题", 22)}
                        >
                          <Type size={23} />
                          <span>标题</span>
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => insertBlock(false)}
                        >
                          <BriefcaseBusiness size={19} />
                          <span>经历板块</span>
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => insertBlock(true)}
                        >
                          <Grid2X2 size={19} />
                          <span>双栏板块</span>
                        </button>
                      </div>
                    </section>
                  </>
                )}
                {!workshop && (
                  <>
                    <section>
                      <h3>表格</h3>
                      <div className="free-table-size">
                        <NumericInput
                          label="表格行数"
                          value={tableRows}
                          min={1}
                          max={12}
                          onChange={setTableRows}
                        />
                        <span>行 ×</span>
                        <NumericInput
                          label="表格列数"
                          value={tableCols}
                          min={1}
                          max={6}
                          onChange={setTableCols}
                        />
                        <span>列</span>
                        <button disabled={busy} onClick={insertTable}>
                          插入
                        </button>
                      </div>
                      <p>组合可整体移动，解组后可分别编辑文字和单元格。</p>
                    </section>
                  </>
                )}
              </>
            ) : (
              <section>
                <h3>当前页元素</h3>
                <p>点击定位；锁定可防止误拖，隐藏的元素不参与导出。</p>
                <div className="free-object-list">
                  {[...objects]
                    .reverse()
                    .filter((o) => bindings.get(o)?.kind !== "template")
                    .map((o, i) => (
                      <div
                        key={o.id || i}
                        className={selection.includes(o) ? "selected" : ""}
                      >
                        <button
                          className="free-object-name"
                          onClick={() => selectObject(o)}
                        >
                          {isText(o) ? (
                            <Type size={14} />
                          ) : (
                            <Shapes size={14} />
                          )}
                          <span>
                            {o.label ||
                              (isText(o) ? o.text.slice(0, 20) : "元素")}
                            {(bindings.get(o)?.kind === "picture" ||
                              (o instanceof FabricImage &&
                                /校徽|证件照/.test(o.get("label") || ""))) && (
                              <small className="free-binding-note">
                                {o.backgroundColor
                                  ? ["#ffffff", "rgb(255,255,255)"].includes(
                                      o.backgroundColor.replaceAll(" ", ""),
                                    )
                                    ? "白底"
                                    : "有底色"
                                  : "透明底"}
                              </small>
                            )}
                          </span>
                        </button>
                        <Tool
                          name={o.visible ? "隐藏元素" : "显示元素"}
                          onClick={() =>
                            withScene(() => {
                              o.visible = !o.visible;
                            })
                          }
                        >
                          {o.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                        </Tool>
                        <Tool
                          name={o.lockMovementX ? "解锁元素" : "锁定元素"}
                          onClick={() =>
                            withScene(() => {
                              const lock = !o.lockMovementX;
                              o.set({
                                lockMovementX: lock,
                                lockMovementY: lock,
                                lockScalingX: lock,
                                lockScalingY: lock,
                                lockRotation: lock,
                                hasControls: !lock,
                              });
                            })
                          }
                        >
                          {o.lockMovementX ? (
                            <Lock size={13} />
                          ) : (
                            <Unlock size={13} />
                          )}
                        </Tool>
                      </div>
                    ))}
                </div>
                {objects.some((o) => bindings.get(o)?.kind === "template") && (
                  <div className="free-template-list">
                    <h3>模板装饰</h3>
                    <div className="free-object-list">
                      {objects
                        .filter((o) => bindings.get(o)?.kind === "template")
                        .map((o, i) => (
                          <div
                            key={o.id || i}
                            className={selection.includes(o) ? "selected" : ""}
                          >
                            <button
                              className="free-art-name"
                              onClick={() => selectObject(o)}
                            >
                              <Shapes size={14} />
                              <span>{o.label || "模板装饰"}</span>
                            </button>
                            <Tool
                              name={o.visible ? "隐藏模板元素" : "显示模板元素"}
                              onClick={() =>
                                withScene(() => {
                                  o.visible = !o.visible;
                                })
                              }
                            >
                              {o.visible ? (
                                <Eye size={13} />
                              ) : (
                                <EyeOff size={13} />
                              )}
                            </Tool>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
                {!!sourceRows?.some((rows) => rows.length) && (
                  <div className="free-template-list free-source-list">
                    <h3>板块标题</h3>
                    <div className="free-object-list">
                      {sourceRows
                        .slice(0, model.current.pages.length)
                        .flatMap((rows, index) =>
                          rows.map((row) => {
                            const label = row.text.trim() || "未命名板块";
                            return (
                              <div
                                key={row.id}
                                className={
                                  sourceSelection?.id === row.id
                                    ? "selected"
                                    : ""
                                }
                              >
                                <button
                                  className="free-source-row"
                                  type="button"
                                  aria-label={label}
                                  disabled={busy}
                                  onClick={async () => {
                                    if (index !== activePage.current) {
                                      flush();
                                      await loadPage(index);
                                    }
                                    if (
                                      activePage.current !== index ||
                                      loading.current
                                    )
                                      return;
                                    const target =
                                      host.current?.querySelector<HTMLElement>(
                                        `[data-line="${CSS.escape(row.id)}"]`,
                                      );
                                    if (!target) return;
                                    scene.current?.discardActiveObject();
                                    scene.current?.requestRenderAll();
                                    setSourceSelection({ id: row.id, target });
                                    target.scrollIntoView({
                                      block: "nearest",
                                      inline: "nearest",
                                    });
                                    setMobilePanel("properties");
                                  }}
                                >
                                  <Type size={14} />
                                  <span>{label}</span>
                                  {model.current.pages.length > 1 && (
                                    <small>第 {index + 1} 页</small>
                                  )}
                                </button>
                              </div>
                            );
                          }),
                        )}
                    </div>
                  </div>
                )}
              </section>
            )}
          </div>
          {onResizeLeft && (
            <div
              className="free-left-resizer"
              role="separator"
              aria-label="调整编辑区宽度"
              aria-orientation="vertical"
              tabIndex={0}
              onPointerDown={onResizeLeft}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") onNudgeLeft?.(-20);
                if (e.key === "ArrowRight") onNudgeLeft?.(20);
              }}
            />
          )}
        </aside>
      )}
      <main
        className={`free-main ${mobilePanel === "canvas" ? "free-mobile-show" : ""}`}
      >
        <div className="preview-toolbar free-preview-toolbar">
          <PreviewZoom
            value={zoom}
            onChange={(value) => {
              setAutoFit(false);
              setZoom(value);
            }}
            onFit={() => {
              if (onFitPreview) {
                onFitPreview();
                return;
              }
              if (scroll.current)
                setZoom(
                  Math.min(
                    2,
                    Math.max(
                      0.2,
                      (scroll.current.clientWidth -
                        parseFloat(
                          getComputedStyle(scroll.current).paddingLeft,
                        ) -
                        parseFloat(
                          getComputedStyle(scroll.current).paddingRight,
                        ) -
                        2) /
                        page.width,
                    ),
                  ),
                );
              setAutoFit(previewZoom === undefined);
            }}
          />
          <div
            className="format-toolbar free-toolbar"
            role="toolbar"
            aria-label="自由画布工具"
          >
            <Tool
              name="选择与编辑"
              pressed={tool === "select"}
              onClick={() => setTool("select")}
            >
              <MousePointer2 size={17} />
            </Tool>
            <Tool
              name="手绘线条"
              pressed={tool === "draw"}
              onClick={() => setTool("draw")}
            >
              <Pencil size={17} />
            </Tool>
            <Tool
              name="拖动画布"
              pressed={tool === "hand"}
              onClick={() => setTool("hand")}
            >
              <Hand size={17} />
            </Tool>
            <i />
            <Tool
              name="自由模式撤销"
              disabled={
                (flowBase && onUndo ? !canUndo : cursor.current < 1) || busy
              }
              onClick={() => {
                void travel(-1);
              }}
            >
              <Undo2 size={17} />
            </Tool>
            <Tool
              name="自由模式重做"
              disabled={
                (flowBase && onRedo
                  ? !canRedo
                  : cursor.current >= history.current.length - 1) || busy
              }
              onClick={() => {
                void travel(1);
              }}
            >
              <Redo2 size={17} />
            </Tool>
            <i />
            <Tool
              name="复制选中元素"
              disabled={!selection.length || busy}
              onClick={() => {
                void copy(true);
              }}
            >
              <Copy size={17} />
            </Tool>
            <Tool
              name="删除选中元素"
              disabled={!selection.length || busy}
              onClick={remove}
            >
              <Trash2 size={17} />
            </Tool>
            <Tool
              name="组合 Ctrl+G"
              disabled={!canGroup(selection) || busy}
              onClick={groupSelection}
            >
              <GroupIcon size={17} />
            </Tool>
            <Tool
              name="解组 Ctrl+Shift+G"
              disabled={!(one instanceof Group) || busy}
              onClick={ungroup}
            >
              <Ungroup size={17} />
            </Tool>
            <i />
            <label className="free-check">
              <input
                type="checkbox"
                checked={snap}
                onChange={(e) => setSnap(e.target.checked)}
              />
              吸附
            </label>
            <label className="free-check">
              <input
                type="checkbox"
                checked={grid}
                onChange={(e) => setGrid(e.target.checked)}
              />
              网格
            </label>
            {toolbarAddon}
            {onRestore && (
              <button
                className="free-restore"
                title="恢复本次进入自由模式时的排版，保留文字内容，可撤销"
                onClick={() => {
                  flush();
                  onRestore();
                }}
              >
                <RotateCcw size={15} />
                恢复原排版
              </button>
            )}
            <ToolbarHelpButton
              mode={helpMode}
              id={helpId}
              open={help}
              onToggle={() => setHelp((v) => !v)}
            />
          </div>
        </div>
        {help && (
          <ToolbarHelpPanel
            mode={helpMode}
            id={helpId}
            onDismiss={() => setHelp(false)}
          />
        )}
        {!workshop && pageCount > 1 && (
          <nav className="free-page-navigation" aria-label="画布翻页">
            <Tool
              name="上一页"
              disabled={busy || pageIndex === 0}
              onClick={() => jumpToPage(pageIndex - 1)}
            >
              <ChevronLeft size={15} />
            </Tool>
            <span aria-live="polite">
              第 {pageIndex + 1} 页 / 共 {pageCount} 页
            </span>
            <Tool
              name="下一页"
              disabled={busy || pageIndex === pageCount - 1}
              onClick={() => jumpToPage(pageIndex + 1)}
            >
              <ChevronRight size={15} />
            </Tool>
          </nav>
        )}
        <div
          className="free-canvas-scroll"
          ref={scroll}
          onPointerDown={(e) => {
            if (tool !== "hand") return;
            const el = e.currentTarget;
            panning.current = {
              x: e.clientX,
              y: e.clientY,
              left: el.scrollLeft,
              top: el.scrollTop,
            };
            el.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!panning.current) return;
            e.currentTarget.scrollLeft =
              panning.current.left + panning.current.x - e.clientX;
            e.currentTarget.scrollTop =
              panning.current.top + panning.current.y - e.clientY;
          }}
          onPointerUp={() => {
            panning.current = null;
          }}
          onPointerCancel={() => {
            panning.current = null;
          }}
        >
          <div
            className="free-page-frame"
            style={{ width: page.width * zoom, height: page.height * zoom }}
          >
            {(workshop || pageCount === 1) && (
              <span className="free-page-label">
                第 {pageIndex + 1} 页 / 共{" "}
                {workshopPreview?.pageCount || pageCount} 页
              </span>
            )}
            <div
              className={`free-canvas-host ${grid ? "with-grid" : ""} ${flowBase ? "with-source" : ""}`}
              onPointerDownCapture={(e) => {
                if (workshop || !flowBase) return;
                const row = (e.target as HTMLElement).closest<HTMLElement>(
                  "[data-line]",
                );
                if (!row) {
                  setSourceSelection(null);
                  return;
                }
                const tag = (e.target as HTMLElement).closest<HTMLElement>(
                  "code[data-free-tag]",
                );
                scene.current?.discardActiveObject();
                scene.current?.requestRenderAll();
                setSourceSelection({
                  id: row.dataset.line!,
                  ...(tag ? { tag: tag.dataset.freeTag } : {}),
                  target: tag || row,
                });
              }}
              ref={host}
              style={
                {
                  width: page.width * zoom,
                  height: page.height * zoom,
                  "--grid-step": `${20 * zoom}px`,
                  background: page.background,
                } as CSSProperties
              }
            >
              {flowBase && <div ref={backLayer} className="free-back-scene" />}
              {flowBase && (
                <div className="free-source-paper">
                  {renderPaper?.(pageIndex, zoom, { hideDecorations: true })}
                </div>
              )}
              {flowBase && (
                <div ref={frontLayer} className="free-front-scene" />
              )}
              <svg
                className="free-selection-frame"
                aria-hidden="true"
                width="100%"
                height="100%"
              >
                <polygon ref={selectionFrame} />
              </svg>
              <div className="free-guide free-guide-v" />
              <div className="free-guide free-guide-h" />
            </div>
          </div>
          {workshopPreview &&
            Array.from(
              { length: workshopPreview.pageCount - 1 },
              (_, index) => (
                <div
                  key={index}
                  className="free-page-frame maker-preview-page"
                  style={{
                    width: page.width * zoom,
                    height: page.height * zoom,
                  }}
                >
                  <span className="free-page-label">
                    第 {index + 2} 页 · 模板预览
                  </span>
                  <div className="free-source-paper">
                    {renderPaper?.(index + 1, zoom)}
                  </div>
                </div>
              ),
            )}
          {busy && (
            <FreeLoading overlay mode={workshop ? "模板制造" : "自由模式"} />
          )}
        </div>
      </main>
      {rightOpen &&
        (rightPanel || (
          <aside
            className={`free-right ${mobilePanel === "properties" ? "free-mobile-show" : ""}`}
          >
            <div className="free-properties-heading">
              <h2>
                {workshop
                  ? "画布设置"
                  : selection.length
                    ? selection.length > 1
                      ? `已选择 ${selection.length} 个元素`
                      : text
                        ? "文字设置"
                        : one instanceof FabricImage
                          ? "图片设置"
                          : "元素设置"
                    : "画布设置"}
              </h2>
              {onCloseRight && (
                <button
                  className="icon-button"
                  aria-label="收起样式面板"
                  title="收起样式面板"
                  onClick={onCloseRight}
                >
                  <PanelRight size={16} />
                </button>
              )}
            </div>
            <div className="free-side-scroll">
              {propertiesAddon}
              {workshopPreview && one && (
                <label className="maker-object-scope">
                  用于
                  <select
                    aria-label="元素使用范围"
                    value={workshopRole(one)}
                    onChange={(e) => {
                      const role = e.target.value as TemplateZone["role"];
                      const from = workshopPreview.frames[workshopRole(one)];
                      const to = workshopPreview.frames[role];
                      if (from && to)
                        patch({
                          templateRole: role,
                          left: one.left + to.x - from.x,
                          top: one.top + to.y - from.y,
                        });
                    }}
                  >
                    <option value="section">每个板块标题</option>
                    <option value="header">个人信息区</option>
                  </select>
                </label>
              )}
              {!workshop && selection.length > 0 && (
                <div className="free-detail-preview">
                  <div className="free-detail-heading">
                    <h3>局部预览</h3>
                    <select
                      aria-label="局部预览倍率"
                      value={detailZoom}
                      onChange={(e) => setDetailZoom(Number(e.target.value))}
                    >
                      <option value={0}>自动适配</option>
                      {[0.5, 1, 2, 3, 4, 6, 8].map((scale) => (
                        <option key={scale} value={scale}>
                          {scale}×
                        </option>
                      ))}
                    </select>
                  </div>
                  <div
                    ref={detailPreview}
                    className="free-detail-viewport"
                    aria-label="拖动查看局部预览"
                    role="group"
                    tabIndex={0}
                    onPointerDown={(event) => {
                      if (event.button !== 0) return;
                      event.preventDefault();
                      const viewport = event.currentTarget;
                      let { clientX: x, clientY: y } = event;
                      detailPan.current?.();
                      viewport.dataset.panning = "";
                      detailPan.current = trackPointer(
                        event,
                        (move) => {
                          detailRenderer.current?.panBy(
                            move.clientX - x,
                            move.clientY - y,
                          );
                          x = move.clientX;
                          y = move.clientY;
                        },
                        () => {
                          delete viewport.dataset.panning;
                          detailPan.current = null;
                        },
                      );
                    }}
                    onKeyDown={(event) => {
                      const offsets: Record<string, [number, number]> = {
                        ArrowLeft: [24, 0],
                        ArrowRight: [-24, 0],
                        ArrowUp: [0, 24],
                        ArrowDown: [0, -24],
                      };
                      const offset = offsets[event.key];
                      if (!offset) return;
                      event.preventDefault();
                      event.stopPropagation();
                      detailRenderer.current?.panBy(...offset);
                    }}
                  />
                </div>
              )}
              {sourceSelection && flowBase && !workshop ? (
                <SourceInspector
                  selection={sourceSelection}
                  container={host.current}
                  line={selectedSourceLine || undefined}
                  design={
                    sourceSelection.tag !== undefined
                      ? selectedSourceDesign.tags?.[sourceSelection.tag] || {}
                      : selectedSourceDesign
                  }
                  onChange={setSourceDesign}
                  onFrame={(patch) => setSourceDesign(patch, true)}
                  onText={(value) => onSourceText?.(sourceSelection.id, value)}
                />
              ) : selection.length ? (
                <>
                  <section>
                    <h3>位置与尺寸</h3>
                    {one ? (
                      <div className="free-property-grid">
                        {(
                          ["left", "top", "width", "height", "angle"] as const
                        ).map((key, i) => (
                          <label key={key}>
                            <span>
                              {
                                [
                                  "X 位置",
                                  "Y 位置",
                                  "宽度",
                                  "高度",
                                  "旋转角度",
                                ][i]
                              }
                            </span>
                            <NumericInput
                              label={
                                [
                                  "元素 X 位置",
                                  "元素 Y 位置",
                                  "元素宽度",
                                  "元素高度",
                                  "元素旋转角度",
                                ][i]
                              }
                              value={
                                key === "width"
                                  ? one.getScaledWidth()
                                  : key === "height"
                                    ? one.getScaledHeight()
                                    : one[key]
                              }
                              min={
                                key === "width" || key === "height"
                                  ? 0.01
                                  : -5000
                              }
                              max={5000}
                              step={1}
                              disabled={
                                key === "angle"
                                  ? one.lockRotation
                                  : key === "width"
                                    ? one.lockScalingX
                                    : key === "height"
                                      ? one.lockScalingY
                                      : key === "left"
                                        ? one.lockMovementX
                                        : one.lockMovementY
                              }
                              onChange={(n) =>
                                withScene(() => {
                                  if (key === "width" || key === "height")
                                    setElementSize(one, key, n, keepRatio);
                                  else one.set({ [key]: n });
                                })
                              }
                            />
                          </label>
                        ))}
                      </div>
                    ) : (
                      <p>多选时使用下方对齐、分布和组合操作。</p>
                    )}
                    <label className="free-check">
                      <input
                        type="checkbox"
                        checked={keepRatio}
                        onChange={(e) => setKeepRatio(e.target.checked)}
                      />
                      调整尺寸时锁定比例
                    </label>
                  </section>
                  {text && (
                    <section>
                      <h3>文字</h3>
                      <label className="free-full-label">
                        内容
                        <textarea
                          aria-label="自由元素文字内容"
                          value={text.text}
                          onChange={(e) =>
                            patch({
                              text: e.target.value,
                              label: e.target.value.slice(0, 24),
                            })
                          }
                        />
                      </label>
                      <div className="free-text-tools">
                        <Tool
                          name="加粗"
                          pressed={textWeight === 700 || textWeight === "bold"}
                          onClick={() =>
                            patch({
                              fontWeight:
                                textWeight === 700 || textWeight === "bold"
                                  ? 400
                                  : 700,
                            })
                          }
                        >
                          <Bold size={16} />
                        </Tool>
                        <Tool
                          name="斜体"
                          pressed={textItalic}
                          onClick={() =>
                            patch({
                              fontStyle: textItalic ? "normal" : "italic",
                            })
                          }
                        >
                          <Italic size={16} />
                        </Tool>
                        <Tool
                          name="下划线"
                          pressed={textUnderline}
                          onClick={() => patch({ underline: !textUnderline })}
                        >
                          <Underline size={16} />
                        </Tool>
                        <Tool
                          name="删除线"
                          pressed={textStrike}
                          onClick={() => patch({ linethrough: !textStrike })}
                        >
                          <Strikethrough size={16} />
                        </Tool>
                      </div>
                      <label className="free-full-label">
                        字体
                        <select
                          aria-label="自由文字字体"
                          value={
                            selectedTextStyle.fontFamily ?? text.fontFamily
                          }
                          onChange={(e) =>
                            patch({ fontFamily: e.target.value })
                          }
                        >
                          <option>Noto Sans SC</option>
                          <option>Noto Serif SC</option>
                          <option>Nunito</option>
                          <option>Times New Roman</option>
                          <option>Microsoft YaHei</option>
                        </select>
                      </label>
                      <div className="free-property-grid">
                        <label>
                          字号
                          <NumericInput
                            label="自由文字字号"
                            value={selectedTextStyle.fontSize ?? text.fontSize}
                            min={1}
                            max={300}
                            step={0.5}
                            onChange={(n) => patch({ fontSize: n })}
                          />
                        </label>
                        <label>
                          行距
                          <NumericInput
                            label="自由文字行距"
                            value={text.lineHeight}
                            min={0.5}
                            max={4}
                            step={0.05}
                            onChange={(n) => patch({ lineHeight: n })}
                          />
                        </label>
                        <label>
                          字距
                          <NumericInput
                            label="自由文字字距"
                            value={text.charSpacing}
                            min={-100}
                            max={1000}
                            step={10}
                            onChange={(n) => patch({ charSpacing: n })}
                          />
                        </label>
                      </div>
                      <div className="free-text-tools">
                        <Tool
                          name="文字左对齐"
                          pressed={text.textAlign === "left"}
                          onClick={() => patch({ textAlign: "left" })}
                        >
                          <AlignLeft size={16} />
                        </Tool>
                        <Tool
                          name="文字居中"
                          pressed={text.textAlign === "center"}
                          onClick={() => patch({ textAlign: "center" })}
                        >
                          <AlignCenter size={16} />
                        </Tool>
                        <Tool
                          name="文字右对齐"
                          pressed={text.textAlign === "right"}
                          onClick={() => patch({ textAlign: "right" })}
                        >
                          <AlignRight size={16} />
                        </Tool>
                      </div>
                    </section>
                  )}
                  <section>
                    <h3>外观</h3>
                    <div className="free-property-grid">
                      <label>
                        填充
                        <input
                          type="color"
                          aria-label="元素填充颜色"
                          value={
                            typeof one?.fill === "string" &&
                            /^#[a-f\d]{6}$/i.test(one.fill)
                              ? one.fill
                              : "#171717"
                          }
                          onChange={(e) => patch({ fill: e.target.value })}
                        />
                      </label>
                      <label>
                        描边
                        <input
                          type="color"
                          aria-label="元素描边颜色"
                          value={
                            typeof one?.stroke === "string" &&
                            /^#[a-f\d]{6}$/i.test(one.stroke)
                              ? one.stroke
                              : "#0756a5"
                          }
                          onChange={(e) => patch({ stroke: e.target.value })}
                        />
                      </label>
                      <label>
                        描边宽度
                        <NumericInput
                          label="描边宽度"
                          value={one?.strokeWidth || 0}
                          min={0}
                          max={40}
                          step={0.5}
                          onChange={(n) => patch({ strokeWidth: n })}
                        />
                      </label>
                      <label>
                        不透明度 %
                        <NumericInput
                          label="元素不透明度"
                          value={Math.round((one?.opacity ?? 1) * 100)}
                          min={0}
                          max={100}
                          onChange={(n) => patch({ opacity: n / 100 })}
                        />
                      </label>
                      {one instanceof Rect && (
                        <label>
                          圆角
                          <NumericInput
                            label="矩形圆角"
                            value={one.rx}
                            min={0}
                            max={200}
                            onChange={(n) => patch({ rx: n, ry: n })}
                          />
                        </label>
                      )}
                    </div>
                    <div className="free-text-tools">
                      <button onClick={() => patch({ fill: "transparent" })}>
                        无填充
                      </button>
                      <button onClick={() => patch({ strokeWidth: 0 })}>
                        无描边
                      </button>
                      <button
                        onClick={() =>
                          patch({
                            strokeDashArray: one?.strokeDashArray
                              ? null
                              : [6, 4],
                          })
                        }
                      >
                        切换虚线
                      </button>
                    </div>
                  </section>
                  {one instanceof FabricImage && (
                    <section>
                      <h3>图片处理</h3>
                      <div
                        className="free-text-tools"
                        role="group"
                        aria-label="图片背景"
                      >
                        <button
                          onClick={() =>
                            withScene(() => {
                              one.set({
                                backgroundColor: "",
                                resetPictureBackground: false,
                              });
                              setPictureClip(
                                one,
                                String(one.get("label") || ""),
                                "transparent",
                              );
                            })
                          }
                        >
                          透明底
                        </button>
                        <button
                          onClick={() =>
                            withScene(() => {
                              one.set({
                                backgroundColor: "#ffffff",
                                resetPictureBackground: false,
                              });
                              setPictureClip(
                                one,
                                String(one.get("label") || ""),
                                "#ffffff",
                              );
                            })
                          }
                        >
                          白底
                        </button>
                        {bindings.get(one)?.kind === "picture" && (
                          <button
                            onClick={() =>
                              withScene(() => {
                                const b = bindings.get(one);
                                if (b?.kind !== "picture") return;
                                const bg = pictureBackground(
                                  { ...b.original, background: undefined },
                                  docRef.current,
                                );
                                one.set({
                                  backgroundColor:
                                    bg === "transparent" ? "" : bg,
                                  resetPictureBackground: true,
                                });
                                setPictureClip(one, b.original.label, bg);
                              })
                            }
                          >
                            随模板
                          </button>
                        )}
                      </div>
                      <div className="free-text-tools">
                        <button
                          onClick={() =>
                            withScene(() => {
                              const size = one.getOriginalSize(),
                                side = Math.min(size.width, size.height),
                                display = Math.min(
                                  one.getScaledWidth(),
                                  one.getScaledHeight(),
                                );
                              one.set({
                                cropX: (size.width - side) / 2,
                                cropY: (size.height - side) / 2,
                                width: side,
                                height: side,
                                scaleX: display / side,
                                scaleY: display / side,
                              });
                            })
                          }
                        >
                          居中裁为正方形
                        </button>
                        <button
                          onClick={() =>
                            withScene(() => {
                              const size = one.getOriginalSize(),
                                display = one.getScaledWidth();
                              one.set({
                                cropX: 0,
                                cropY: 0,
                                width: size.width,
                                height: size.height,
                                scaleX: display / size.width,
                                scaleY: display / size.width,
                              });
                            })
                          }
                        >
                          还原裁剪
                        </button>
                        <button
                          onClick={() =>
                            withScene(() => {
                              one.filters = one.filters.length
                                ? []
                                : [new filters.Grayscale()];
                              one.applyFilters();
                            })
                          }
                        >
                          切换黑白
                        </button>
                      </div>
                    </section>
                  )}
                  <section>
                    <h3>对齐与分布</h3>
                    <div className="free-align">
                      {(
                        [
                          "left",
                          "center",
                          "right",
                          "top",
                          "middle",
                          "bottom",
                        ] as const
                      ).map((axis, i) => (
                        <button key={axis} onClick={() => align(axis)}>
                          {
                            [
                              "左对齐",
                              "水平居中",
                              "右对齐",
                              "顶端对齐",
                              "垂直居中",
                              "底端对齐",
                            ][i]
                          }
                        </button>
                      ))}
                      <button
                        disabled={selection.length < 3}
                        onClick={() => distribute(true)}
                      >
                        水平等距
                      </button>
                      <button
                        disabled={selection.length < 3}
                        onClick={() => distribute(false)}
                      >
                        垂直等距
                      </button>
                    </div>
                  </section>
                  <section>
                    <h3>链接与方向</h3>
                    {one && (
                      <label className="free-full-label">
                        点击导出 SVG 中的元素可打开链接
                        <input
                          aria-label="元素链接"
                          type="url"
                          placeholder="https://… 或 mailto:…"
                          defaultValue={one.link || ""}
                          key={one.id}
                          onBlur={(e) => {
                            const value = e.target.value.trim();
                            if (
                              !value ||
                              /^(https?:\/\/|mailto:)[^\s<>"']+$/i.test(value)
                            )
                              patch({ link: value });
                            else
                              onNotice?.(
                                "链接需以 https://、http:// 或 mailto: 开头。",
                              );
                          }}
                        />
                      </label>
                    )}
                    <div className="free-text-tools">
                      <button onClick={() => patch({ flipX: !one?.flipX })}>
                        水平翻转
                      </button>
                      <button onClick={() => patch({ flipY: !one?.flipY })}>
                        垂直翻转
                      </button>
                    </div>
                  </section>
                  <section>
                    <h3>层级与保护</h3>
                    {flowBase && (
                      <label className="free-full-label">
                        与正文的关系
                        <select
                          aria-label="图层位置"
                          value={one?.plane || "foreground"}
                          onChange={(e) => patch({ plane: e.target.value })}
                        >
                          <option value="foreground">
                            在正文前面（图标、图片）
                          </option>
                          <option value="background">
                            在正文后面（底色、方框）
                          </option>
                        </select>
                      </label>
                    )}
                    <div className="free-text-tools">
                      <Tool name="置于顶层" onClick={() => order("front")}>
                        <ChevronsUp size={16} />
                      </Tool>
                      <Tool name="上移一层" onClick={() => order("up")}>
                        <ArrowUp size={16} />
                      </Tool>
                      <Tool name="下移一层" onClick={() => order("down")}>
                        <ArrowDown size={16} />
                      </Tool>
                      <Tool name="置于底层" onClick={() => order("back")}>
                        <ChevronsDown size={16} />
                      </Tool>
                      <Tool
                        name="切换元素锁定"
                        pressed={!!one?.lockMovementX}
                        onClick={() => {
                          const lock = !one?.lockMovementX;
                          patch({
                            lockMovementX: lock,
                            lockMovementY: lock,
                            lockScalingX: lock,
                            lockScalingY: lock,
                            lockRotation: lock,
                            hasControls: !lock,
                          });
                        }}
                      >
                        <Lock size={16} />
                      </Tool>
                    </div>
                    <p>锁定元素仍可从“画布元素”中选中并解锁。</p>
                    {model.current.pages.length > 1 && (
                      <label className="free-full-label">
                        移动到其他页
                        <select
                          aria-label="移动选中元素到页"
                          value=""
                          onChange={(e) => moveToPage(Number(e.target.value))}
                        >
                          <option value="" disabled>
                            选择目标页
                          </option>
                          {model.current.pages.map(
                            (p, i) =>
                              i !== pageIndex && (
                                <option key={p.id} value={i}>
                                  第 {i + 1} 页
                                </option>
                              ),
                          )}
                        </select>
                      </label>
                    )}
                  </section>
                </>
              ) : (
                <>
                  {!workshop && (
                    <>
                      <section>
                        <h3>当前纸张</h3>
                        <label className="free-full-label">
                          纸张
                          <select
                            aria-label="自由画布纸张"
                            value={
                              page.width === 794 && page.height === 1123
                                ? "a4"
                                : page.width === 1123 && page.height === 794
                                  ? "landscape"
                                  : "custom"
                            }
                            onChange={(e) => {
                              if (e.target.value === "custom") return;
                              withScene((c) => {
                                const p = model.current.pages[pageIndex];
                                p.width = e.target.value === "a4" ? 794 : 1123;
                                p.height = e.target.value === "a4" ? 1123 : 794;
                                if (flowBase)
                                  model.current.pages.forEach((other) => {
                                    other.width = p.width;
                                    other.height = p.height;
                                  });
                                c.setDimensions({
                                  width: p.width * zoomRef.current,
                                  height: p.height * zoomRef.current,
                                });
                              });
                            }}
                          >
                            <option value="a4">A4 竖版</option>
                            <option value="landscape">A4 横版</option>
                            <option value="custom">自定义尺寸</option>
                          </select>
                        </label>
                        <div className="free-property-grid">
                          {(["width", "height"] as const).map((key, i) => (
                            <label key={key}>
                              {["宽度 px", "高度 px"][i]}
                              <NumericInput
                                label={["自由纸张宽度", "自由纸张高度"][i]}
                                value={page[key]}
                                min={100}
                                max={5000}
                                onChange={(n) =>
                                  withScene((c) => {
                                    model.current.pages[pageIndex][key] = n;
                                    if (flowBase)
                                      model.current.pages.forEach((other) => {
                                        other[key] = n;
                                      });
                                    c.setDimensions({
                                      width:
                                        model.current.pages[pageIndex].width *
                                        zoomRef.current,
                                      height:
                                        model.current.pages[pageIndex].height *
                                        zoomRef.current,
                                    });
                                  })
                                }
                              />
                            </label>
                          ))}
                        </div>
                      </section>
                    </>
                  )}
                </>
              )}
              {!workshop && (
                <>
                  <section>
                    <div className="free-page-actions-heading">
                      <h3>页面操作</h3>
                      {pageCount > 1 && (
                        <select
                          aria-label="当前自由页"
                          value={pageIndex}
                          disabled={busy}
                          onChange={(e) => jumpToPage(Number(e.target.value))}
                        >
                          {model.current.pages.map((p, i) => (
                            <option key={p.id} value={i}>
                              第 {i + 1} 页
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <div className="free-actions-list">
                      <button
                        aria-label="新增自由页"
                        disabled={busy || model.current.pages.length >= 20}
                        onClick={() => {
                          void newPage();
                        }}
                      >
                        <Plus size={16} />
                        <span>新增页面</span>
                      </button>
                      <button
                        disabled={busy || model.current.pages.length >= 20}
                        onClick={() => {
                          void newPage(true);
                        }}
                      >
                        <Copy size={16} />
                        <span>复制本页</span>
                      </button>
                      <button
                        className="danger"
                        disabled={
                          busy || (!flowBase && model.current.pages.length < 2)
                        }
                        onClick={() => setConfirm("delete-page")}
                      >
                        <Trash2 size={16} />
                        <span>
                          {flowBase && pageIndex < sourcePageCount
                            ? "清空本页装饰"
                            : "删除本页"}
                        </span>
                      </button>
                    </div>
                  </section>
                  <section>
                    <h3>导出与备份</h3>
                    <div className="free-actions-list free-export-list">
                      <button
                        aria-label="导出 PDF"
                        aria-describedby="free-export-hint-0"
                        disabled={busy}
                        onClick={print}
                      >
                        <Download size={14} />
                        <span>
                          <strong>导出 PDF</strong>
                          <small id="free-export-hint-0">
                            选择「另存为 PDF」保留链接
                          </small>
                        </span>
                      </button>
                      <button
                        aria-label="本页 SVG"
                        aria-describedby="free-export-hint-1"
                        disabled={busy}
                        onClick={() => {
                          void exportImage("svg");
                        }}
                      >
                        <Code2 size={16} />
                        <span>
                          <strong>本页 SVG</strong>
                          <small id="free-export-hint-1">
                            矢量格式，便于后续设计
                          </small>
                        </span>
                      </button>
                      <button
                        aria-label="本页 PNG"
                        aria-describedby="free-export-hint-2"
                        disabled={busy}
                        onClick={() => {
                          void exportImage("png");
                        }}
                      >
                        <ImagePlus size={16} />
                        <span>
                          <strong>本页 PNG</strong>
                          <small id="free-export-hint-2">
                            保存为图片，便于分享
                          </small>
                        </span>
                      </button>
                      <button
                        aria-label="可编辑备份"
                        aria-describedby="free-export-hint-3"
                        onClick={() => {
                          if (onBackup) return onBackup();
                          flush();
                          download(
                            exportFilename(doc.name, "json"),
                            JSON.stringify(
                              {
                                ...doc,
                                pictures: pendingPictures.current,
                                freeform: model.current,
                              },
                              null,
                              2,
                            ),
                            "application/json",
                          );
                        }}
                      >
                        <Download size={16} />
                        <span>
                          <strong>可编辑备份</strong>
                          <small id="free-export-hint-3">
                            保存全部内容与排版，可重新导入
                          </small>
                        </span>
                      </button>
                      <button
                        aria-label="导出文字"
                        aria-describedby="free-export-hint-4"
                        onClick={() => {
                          flush();
                          download(
                            exportFilename(doc.name, "txt"),
                            (flowBase
                              ? doc.lines.map((l) => l.text).join("\n") + "\n"
                              : "") + freeText(model.current),
                            "text/plain",
                          );
                        }}
                      >
                        <Type size={16} />
                        <span>
                          <strong>导出文字</strong>
                          <small id="free-export-hint-4">
                            提取正文，便于复制与整理
                          </small>
                        </span>
                      </button>
                    </div>
                  </section>
                </>
              )}
            </div>
          </aside>
        ))}
      <nav className="free-mobile-nav" aria-label="自由模式面板">
        <button
          aria-pressed={mobilePanel === "insert"}
          onClick={() => {
            onOpenLeft?.();
            setMobilePanel("insert");
          }}
        >
          添加 / 元素
        </button>
        <button
          aria-pressed={mobilePanel === "canvas"}
          onClick={() => setMobilePanel("canvas")}
        >
          画布
        </button>
        <button
          aria-pressed={mobilePanel === "properties"}
          onClick={() => {
            onOpenRight?.();
            setMobilePanel("properties");
          }}
        >
          属性
        </button>
      </nav>
      {imageUpload && (
        <ImageUploadDialog
          kind="图标"
          onConfirm={addUploadedImage}
          onClose={() => setImageUpload(false)}
        />
      )}
      {confirm && (
        <div className="free-confirm-backdrop">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="free-confirm-title"
          >
            <h2 id="free-confirm-title">
              {flowBase && pageIndex < sourcePageCount
                ? "清空本页装饰？"
                : "删除当前自由页？"}
            </h2>
            <p>
              {flowBase && pageIndex < sourcePageCount
                ? "只清空本页新增的图形、图标和图片，原简历正文保留；可以撤销。"
                : "本页的元素会一起删除，操作后可以撤销。其他页面保持不变。"}
            </p>
            <div>
              <button autoFocus onClick={() => setConfirm(null)}>
                取消
              </button>
              <button
                className="primary"
                onClick={async () => {
                  const action = confirm;
                  setConfirm(null);
                  snapshot();
                  if (action === "delete-page") {
                    if (flowBase && pageIndex < sourcePageCount)
                      model.current.pages[pageIndex].canvas.objects = [];
                    else {
                      const data = model.current;
                      data.pages.splice(pageIndex, 1);
                      for (const pages of Object.values(data.templateArt || {}))
                        pages.splice(pageIndex, 1);
                      for (const rows of Object.values(
                        data.templateArtRows || {},
                      ))
                        rows.splice(pageIndex, 1);
                      if (flowBase)
                        pendingPictures.current =
                          pendingPictures.current.flatMap((picture) =>
                            picture.anchor || picture.page < pageIndex
                              ? [picture]
                              : picture.page === pageIndex
                                ? []
                                : [{ ...picture, page: picture.page - 1 }],
                          );
                    }
                    record(model.current);
                    await loadPage(
                      Math.min(pageIndex, model.current.pages.length - 1),
                    );
                  }
                }}
              >
                确认删除
              </button>
            </div>
          </section>
        </div>
      )}
      <div className="free-print" ref={flowRoot} aria-hidden="true">
        <style>
          {printPages
            .map(
              ({ page: p }, i) =>
                `@page freepage${i}{size:${(p.width * 25.4) / 96}mm ${(p.height * 25.4) / 96}mm;margin:0}`,
            )
            .join("")}
        </style>
        {printPages.map(({ svg, page: p, layers, sourceIndex }, i) => (
          <article
            key={p.id}
            style={
              {
                page: `freepage${i}`,
                width: (p.width * 25.4) / 96 + "mm",
                height: (p.height * 25.4) / 96 + "mm",
              } as CSSProperties
            }
          >
            {flowBase ? (
              renderPaper?.(sourceIndex ?? i, 1, { layers })
            ) : (
              <div dangerouslySetInnerHTML={{ __html: svg }} />
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
