import { watchDraft } from "./draftEvents";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import {
  Github,
  Mail,
  Download,
  Upload,
  X,
  Plus,
  ArrowUpRight,
  GripVertical,
  Check,
  ChevronDown,
  FileText,
  HelpCircle,
  Sparkles,
  PanelLeft,
  PanelRight,
  FilePlus2,
  Copy,
  Trash2,
  SunMoon,
  PanelTop,
  List,
} from "lucide-react";
import {
  PAGE,
  initialResume,
  readResume,
  toMarkdown,
  exceedsTextLimit,
  maxResumeChars,
  maxResumeLines,
  parseMarkdown,
  templates,
  visibleTemplates,
  applyTemplate,
  modules,
  insertModule,
  kindLabels,
  uid,
  paginate,
  moveGroupToBoundary,
  resolveDropBoundary,
  blockRange,
  groupEnd,
} from "./flow";
import type {
  Resume,
  Line,
  Piece,
  Settings,
  Picture,
  Kind,
  Template,
} from "./flow";
import { lineHtml, editableText, rowStyle } from "./render";
import { resumeFonts, useResumeFont } from "./resumeFonts";
import { ResumeFontSelect, useFontPicker } from "./ToolbarAppearance";
import { SelectionTools, paragraphOptions } from "./SelectionTools";
import { toggleRichMark } from "./richMarks";
import { selectionRemainder, replaceRows } from "./replaceRows";
import { withColumns } from "./formatting";
import { NumericInput, holdDrag, trackPointer } from "./interaction";
import "./ui-theme.css";
import { MarkdownNumbers } from "./MarkdownNumbers";
import { STARTER_PAGE, reconcileExample } from "./starter";
import { rowMeasurements } from "./paperLayout";
import { useAppearance } from "./useAppearance";
import { NumberField } from "./NumberField";
import { installPrintLayout } from "./printLinks";
import { exportFilename } from "./exportName";
import { TemplateDecorations, templateZones } from "./TemplateDecorations";
import { SourceToolbar } from "./SourceToolbar";
import { flowPaperCount } from "./freeform";
import { headerLines, lineDesignResolver } from "./templateStyle";
import { useTemplateArt } from "./templateArt";
import {
  applyUserTemplate,
  loadUserTemplates,
  removeUserTemplate,
} from "./templateLibrary";
import type { UserTemplate } from "./templateLibrary";
import { UserTemplateCard } from "./UserTemplateCard";
import "./template-maker.css";
import "./builtin-templates.css";
import "./canvas-bindings.css";
import {
  pageWithTemplateArt,
  pictureBackground,
  templateKey,
} from "./canvasBindingModel";
import { PreviewZoom } from "./PreviewZoom";
import { ImageUploadDialog } from "./ImageUploadDialog";
import { XiaohongshuIcon } from "./BrandIcons";
import { FreeLoading } from "./FreeLoading";
import { NoticeToast, useNotice } from "./NoticeToast";
import { useHelpBeacon } from "./useHelpBeacon";

import {
  blankResume,
  cloneResume,
  loadLibrary,
  saveLibrary,
  largeLibrary,
  LibraryConflictError,
  LibraryReadError,
  uniqueName,
} from "./docs";
import type { DocEntry } from "./docs";
import { CustomCss, compileCustomCss } from "./CustomCss";
import { usePdfExport } from "./usePdfExport";
import { ExportReview, pdfDestinationHint } from "./ExportReview";
import type { FreeStudioApi } from "./FreeStudio";
import type { FreeDocument, SourceDesign } from "./freeform";
import {
  applySourceContentStyle,
  sourceContentStyle,
  sourceFrameStyle,
} from "./freeform";
import { FreeLayers, usePaperLayers } from "./FreeLayers";
import type { LayerSvg } from "./FreeLayers";
import { readViewPrefs, saveViewPrefs } from "./viewPrefs";
import {
  cursorOffset,
  placeCursor,
  textRangeOf,
  selectedRows,
  capturePaperCaret,
  restorePaperCaret,
} from "./editorDom";
import { lazyPanel } from "./LazyPanel";
const ProductTour = lazyPanel("使用指引", async () => ({
  default: (await import("./ProductTour")).ProductTour,
}));
const FreeStudio = lazyPanel("自由模式", () => import("./FreeStudio"));
const typePanelRows = (
  [
    "name",
    "section",
    "text",
    "bullet",
    "ordered",
    "entry",
    "h4",
    "h5",
    "h6",
  ] as const
).map((kind) => ({
  kind,
  label: kind === "text" ? "简历正文" : kindLabels[kind],
}));
const AgentPanel = lazyPanel("排版助手", async () => ({
  default: (await import("./AgentPanel")).AgentPanel,
}));
const TemplateMaker = lazyPanel("模板制造", async () => ({
  default: (await import("./TemplateMaker")).TemplateMaker,
}));

function saveFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type })),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function mdCaretTop(el: HTMLTextAreaElement, position: number) {
  const style = window.getComputedStyle(el),
    mirror = document.createElement("div");
  [
    "font-family",
    "font-size",
    "font-weight",
    "font-style",
    "letter-spacing",
    "line-height",
    "text-transform",
    "text-indent",
    "padding-top",
    "padding-right",
    "padding-bottom",
    "padding-left",
    "border-top-width",
    "border-right-width",
    "border-bottom-width",
    "border-left-width",
    "box-sizing",
    "tab-size",
  ].forEach((name) =>
    mirror.style.setProperty(name, style.getPropertyValue(name)),
  );
  mirror.style.position = "absolute";
  mirror.style.top = "0";
  mirror.style.left = "0";
  mirror.style.visibility = "hidden";
  mirror.style.whiteSpace = "pre-wrap";
  mirror.style.overflowWrap = "break-word";
  mirror.style.width = el.clientWidth + "px";
  mirror.textContent = el.value.slice(0, position);
  const marker = document.createElement("span");
  marker.textContent = "\u200b";
  mirror.appendChild(marker);
  document.body.appendChild(mirror);
  // 用两个 rect 的差，避免 offsetTop 在不同浏览器里对 padding 解释不一致
  const top =
    marker.getBoundingClientRect().top - mirror.getBoundingClientRect().top;
  mirror.remove();
  return top;
}
function SimpleInput({
  line,
  index,
  onChange,
  onFocus,
  onEnter,
  onSlash,
  onBackspace,
}: {
  line: Line;
  index: number;
  onChange: (value: string) => void;
  onFocus: () => void;
  onEnter: () => void;
  onSlash: () => void;
  onBackspace: () => void;
}) {
  const el = useRef<HTMLDivElement>(null),
    composing = useRef(false),
    html = lineHtml(line);
  useLayoutEffect(() => {
    if (
      el.current &&
      !composing.current &&
      (editableText(el.current) !== line.text ||
        !!el.current.querySelector(":scope > .entry-cell") !==
          (line.kind === "entry" && line.text.includes(" | ")))
    ) {
      const offset = el.current.contains(
        window.getSelection()?.anchorNode || null,
      )
        ? cursorOffset(el.current)
        : null;
      el.current.innerHTML = html;
      if (offset !== null) placeCursor(el.current, offset);
    }
  }, [html, line]);
  const flush = () => {
    if (el.current && !composing.current) onChange(editableText(el.current));
  };
  return (
    <div
      ref={el}
      data-simple={line.id}
      tabIndex={0}
      data-order={line.order || 1}
      className={`simple-input simple-${line.kind}`}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label={`${kindLabels[line.kind]} ${index + 1}`}
      onFocus={onFocus}
      onInput={flush}
      onKeyDown={(e) => {
        if (e.key === "/" && !line.text && !e.nativeEvent.isComposing) {
          e.preventDefault();
          onSlash();
          return;
        }
        if (
          e.key === "Backspace" &&
          !e.nativeEvent.isComposing &&
          (cursorOffset(e.currentTarget) === 0 ||
            !e.currentTarget.textContent) &&
          window.getSelection()?.isCollapsed
        ) {
          e.preventDefault();
          onBackspace();
          return;
        }
        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
          const range = window.getSelection()?.rangeCount
            ? window.getSelection()!.getRangeAt(0)
            : null;
          if (
            range &&
            (!e.currentTarget.contains(range.startContainer) ||
              !e.currentTarget.contains(range.endContainer))
          )
            return;
          e.preventDefault();
          if (e.shiftKey) document.execCommand("insertLineBreak");
          else onEnter();
        }
      }}
      onCompositionStart={() => {
        composing.current = true;
      }}
      onCompositionEnd={() => {
        composing.current = false;
        flush();
      }}
    />
  );
}
function Editable({
  piece,
  stale,
  template,
  contact,
  settings,
  selected,
  armed,
  onSelect,
  onChange,
  onEnter,
  onRemove,
  onDrop,
  onMove,
  onBlur,
  ghost = false,
  flashing = false,
  allowDrop,
  design,
  freeMode = false,
  header = false,
}: {
  piece: Piece;
  stale: boolean;
  design?: SourceDesign;
  freeMode?: boolean;
  header?: boolean;
  template: Template;
  contact: boolean;
  settings: Settings;
  selected: boolean;
  armed: boolean;
  onSelect: () => void;
  onChange: (text: string) => void;
  onEnter: (row: HTMLElement) => void;
  onRemove: () => void;
  onDrop: (id: string) => void;
  onMove: (target: string, after: boolean) => void;
  onBlur: () => void;
  ghost?: boolean;
  flashing?: boolean;
  allowDrop: (lineId: string) => ((id: string) => boolean) | undefined;
}) {
  const el = useRef<HTMLDivElement>(null);
  const composing = useRef(false);
  const renderedHtml = useRef("");
  const text = piece.line.text.slice(piece.start, piece.end);
  const html = lineHtml(piece.line, text, template);
  // Frame geometry changes independently of the editable text and inline tags.
  const tags = design?.tags;
  useLayoutEffect(() => {
    const row = el.current;
    // Keep the browser's edit intact until the new pagination is ready to read it.
    if (!row || stale || composing.current) return;
    if (
      (renderedHtml.current !== html && row.innerHTML !== html) ||
      editableText(row) !== text
    ) {
      const offset = document.activeElement === row ? cursorOffset(row) : null;
      row.innerHTML = html;
      if (offset !== null) placeCursor(row, offset);
    }
    renderedHtml.current = html;
    row.querySelectorAll<HTMLElement>("code").forEach((code, i) => {
      code.dataset.freeTag = String(i);
      code.removeAttribute("style");
      applySourceContentStyle(code, tags?.[i]);
    });
  }, [html, text, stale, tags, piece.line]);
  const flush = () => {
    if (el.current && !composing.current) onChange(editableText(el.current));
  };
  return (
    <div
      className={`paper-row ${ghost ? "ghost-row" : ""} ${selected ? "selected" : ""} ${armed ? "armed" : ""} ${flashing ? "flash-row" : ""}`}
      style={sourceFrameStyle(design)}
      data-preview={ghost ? "true" : undefined}
      onPointerDown={(e) => {
        if (!ghost && !freeMode)
          holdDrag(e, piece.line.id, onMove, 350, allowDrop(piece.line.id));
      }}
      data-line={piece.line.id}
      data-start={piece.start}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("application/x-resume-line")) {
          e.preventDefault();
          e.currentTarget.classList.add("drop-target");
        }
      }}
      onDragLeave={(e) => e.currentTarget.classList.remove("drop-target")}
      onDrop={(e) => {
        e.preventDefault();
        e.currentTarget.classList.remove("drop-target");
        onDrop(e.dataTransfer.getData("application/x-resume-line"));
      }}
    >
      <div
        ref={el}
        data-edit={piece.line.id}
        data-order={piece.line.order || 1}
        data-part={piece.start}
        data-end={piece.end}
        data-line-align={piece.line.align}
        role="textbox"
        aria-label={`简历${kindLabels[piece.line.kind]}：${piece.line.text.slice(0, 25)}`}
        contentEditable={!ghost}
        suppressContentEditableWarning
        className={`flow-row row-${piece.line.kind} ${contact ? "row-contact" : ""} ${piece.continued ? "continued" : ""} ${header ? "row-header" : ""}`}
        style={{
          ...rowStyle(piece.line, settings, piece.continued),
          ...sourceContentStyle(design),
        }}
        onFocus={onSelect}
        onClick={onSelect}
        onInput={flush}
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={() => {
          composing.current = false;
          flush();
        }}
        onPaste={(e) => {
          e.preventDefault();
          document.execCommand(
            "insertText",
            false,
            e.clipboardData.getData("text/plain"),
          );
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter" && !e.shiftKey) {
            const selection = window.getSelection();
            if (
              selection?.rangeCount &&
              !e.currentTarget.contains(
                selection.getRangeAt(0).commonAncestorContainer,
              )
            )
              return;
            e.preventDefault();
            onEnter(e.currentTarget);
          }
          if (e.key === "Backspace" && !e.currentTarget.textContent) {
            e.preventDefault();
            onRemove();
          }
          if (e.key === "Escape") {
            e.currentTarget.blur();
            onBlur();
          }
        }}
      />
    </div>
  );
}
function AppearanceToggle() {
  const { dark, toggle: toggleAppearance } = useAppearance();
  return (
    <button
      className="icon-button theme-toggle"
      aria-label="夜间模式"
      aria-pressed={dark}
      title={dark ? "切换日间模式" : "切换夜间模式"}
      onClick={toggleAppearance}
    >
      <SunMoon size={20} />
    </button>
  );
}

export default function Studio() {
  useEffect(installPrintLayout, []);

  const [tourOpen, setTourOpen] = useState(false);
  const helpBeacon = useHelpBeacon();
  const [boot] = useState(loadLibrary),
    [docs, setDocs] = useState(boot.library.items),
    [activeId, setActiveId] = useState(boot.library.activeId);
  const docsRef = useRef(docs);
  docsRef.current = docs;
  const lastFreePages = useRef(new Map<string, number>());
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;
  const [doc, setDoc] = useState(
    () =>
      boot.library.items.find((item) => item.id === boot.library.activeId)!.doc,
  );
  const freeApi = useRef<FreeStudioApi | null>(null);
  const freeEntryLayout = useRef<{
    id: string;
    layout: Pick<
      Resume,
      "settings" | "template" | "templateStyle" | "pictures" | "freeform"
    >;
  } | null>(null);
  const [freeEntering, setFreeEntering] = useState(false);
  const ref = useRef(doc);
  ref.current = doc;
  const [past, setPast] = useState<Resume[]>([]),
    [future, setFuture] = useState<Resume[]>([]),
    lastGroup = useRef({ key: "", time: 0 });
  const { notice, setNotice, dismissNotice } = useNotice(boot.notice);
  const saveFailed = useRef(!!boot.readBlocked);
  const warnedSize = useRef(false);
  const [saved, setSaved] = useState(
      boot.readBlocked ? "读取失败，未保存" : "已保存到本机",
    ),
    [mode, setMode] = useState<"simple" | "md" | "free" | "maker">("simple"),
    [tab, setTab] = useState<"templates" | "modules">("templates");
  const [selected, setSelected] = useState(""),
    [armed, setArmed] = useState(""),
    [leftWidth, setLeftWidth] = useState(() =>
      Math.min(
        window.innerWidth * 0.6,
        readViewPrefs().leftWidth ??
          Math.min(760, Math.max(360, window.innerWidth * 0.26)),
      ),
    ),
    [zoom, setZoom] = useState(() => readViewPrefs().zoom ?? 1),
    [autoZoom, setAutoZoom] = useState(
      () => readViewPrefs().autoZoom ?? readViewPrefs().zoom === undefined,
    ),
    [modal, setModal] = useState<"type" | null>(null),
    [fileMenu, setFileMenu] = useState(false),
    [docMenu, setDocMenu] = useState(false),
    [confirmDelete, setConfirmDelete] = useState(false),
    [mobile, setMobile] = useState<"editor" | "preview" | "library">("preview");
  const pointerSession = useRef<(() => void) | null>(null);
  useLayoutEffect(
    () => () => {
      pointerSession.current?.();
      pointerSession.current = null;
    },
    [activeId, mode],
  );
  useEffect(() => {
    const save = () => saveViewPrefs({ zoom, leftWidth, autoZoom });
    const timer = window.setTimeout(save, 100);
    window.addEventListener("pagehide", save);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", save);
    };
  }, [zoom, leftWidth, autoZoom]);
  const [pages, setPages] = useState<Piece[][]>([[]]),
    [picSelection, setPicSelection] = useState("");
  const [hovered, setHovered] = useState(""),
    [hoverGroup, setHoverGroup] = useState(""),
    [flash, setFlash] = useState("");
  const [panelPosition, setPanelPosition] = useState({ x: 16, y: 82 });
  const [cssOpen, setCssOpen] = useState(false);
  const [uploadKind, setUploadKind] = useState<"证件照" | "校徽" | null>(null);
  const [contactOpen, setContactOpen] = useState(false);
  const exportButton = useRef<HTMLButtonElement>(null);
  const importRequest = useRef(0);
  const [userTemplates, setUserTemplates] = useState(loadUserTemplates);
  const [editingTemplate, setEditingTemplate] = useState<UserTemplate>();
  const canLeaveMaker = useRef<(() => boolean) | null>(null);
  const [makerSession, setMakerSession] = useState(0);
  const [agentOpen, setAgentOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(true);
  const [editorOpen, setEditorOpen] = useState(true);
  const rightWidth = 248;
  const pinnedPreview = useRef(false);
  const agentPreviewApi = useRef<{
    accept: () => void;
    reject: () => void;
  } | null>(null);
  const registerAgentPreview = useCallback(
    (api: { accept: () => void; reject: () => void } | null) => {
      agentPreviewApi.current = api;
    },
    [],
  );
  const [preview, setPreview] = useState<{
    key: string;
    doc: Resume;
    ids: string[];
    label: string;
    kind?: "agent";
  } | null>(null);
  const [blockMenu, setBlockMenu] = useState<{
    id: string;
    x: number;
    y: number;
  } | null>(null);
  const view = preview?.doc ?? doc;
  const fontVersion = useResumeFont(
    view.settings.font,
    view.templateStyle?.slots,
  );
  const viewLinesById = useMemo(
    () => new Map(view.lines.map((line) => [line.id, line])),
    [view.lines],
  );
  const decoratedPages = useMemo(
    () =>
      view.freeform?.pages.map((page, index) =>
        pageWithTemplateArt(view, page, index),
      ),
    [
      view.freeform?.pages,
      view.freeform?.templateArt,
      view.template,
      view.templateStyle?.id,
    ],
  );
  const templateArt = useTemplateArt(view.templateStyle);
  const paperLayers = usePaperLayers(
    (mode === "simple" || mode === "md") && view.freeform?.base === "flow"
      ? decoratedPages
      : undefined,
  );
  const prepareArtwork = () =>
    Promise.all([templateArt.ensure(), paperLayers.ensure()]);
  const designFor = useMemo(
    () => lineDesignResolver(view),
    [
      view.lines,
      view.settings,
      view.templateStyle,
      view.freeform?.sourceDesign,
      view.freeform?.templateSourceDesign,
    ],
  );
  const headerIds = useMemo(
    () => new Set(headerLines(view.lines).map((line) => line.id)),
    [view.lines],
  );
  const pageCount = flowPaperCount(view.freeform, view.pictures, pages.length);
  const sourceRows = useMemo(
    () =>
      pages.map((pieces) =>
        pieces
          .filter(({ line, start }) => line.kind === "section" && start === 0)
          .map(({ line }) => line),
      ),
    [pages],
  );
  const paperWidth =
    view.freeform?.base === "flow" ? view.freeform.pages[0].width : PAGE.width;
  const paperHeight =
    view.freeform?.base === "flow"
      ? view.freeform.pages[0].height
      : PAGE.height;
  const customCss = useMemo(() => {
    try {
      return compileCustomCss(view.settings.customCss);
    } catch {
      return "";
    }
  }, [view.settings.customCss]);
  const previewScroll = useRef<number | null>(null),
    previewReveal = useRef(false);
  const measureRef = useRef<HTMLDivElement>(null),
    workspace = useRef<HTMLDivElement>(null),
    mdRef = useRef<HTMLTextAreaElement>(null),
    fileRef = useRef<HTMLInputElement>(null),
    editorRef = useRef<HTMLDivElement>(null);
  const pendingCaret = useRef<ReturnType<typeof capturePaperCaret>>(null);
  const pendingPaperEdit = useRef<{ id: string; offset: number } | null>(null);
  const pendingSimpleCaret = useRef<{ id: string; offset: number } | null>(
    null,
  );
  useLayoutEffect(() => {
    const caret = pendingSimpleCaret.current;
    if (!caret || mode !== "simple") return;
    const el = editorRef.current?.querySelector<HTMLElement>(
      `[data-simple="${caret.id}"]`,
    );
    if (!el) return;
    pendingSimpleCaret.current = null;
    el.focus({ preventScroll: true });
    placeCursor(el, caret.offset);
  }, [doc.lines, mode]);
  const flashTimer = useRef(0);
  const mdSyncing = useRef(false);
  const markWord = useRef<HTMLDivElement>(null),
    markBar = useRef<HTMLDivElement>(null);
  const caretMark = useRef<{ id: string; offset: number } | null>(null);
  const markTimer = useRef(0);
  const mdMarkRef = useRef<HTMLDivElement>(null),
    mdMarkTimer = useRef(0),
    mdShowTimer = useRef(0);
  const markScrolling = useRef(false);
  const pendingMdMark = useRef<{
    start: number;
    length: number;
    target: number;
  } | null>(null);
  useEffect(() => () => window.clearTimeout(flashTimer.current), []);
  const contactId = view.lines.find(
    (line, index) =>
      line.kind === "text" && view.lines[index - 1]?.kind === "name",
  )?.id;
  const headerPictures = doc.pictures.filter(
    (picture) =>
      !picture.hidden &&
      !picture.anchor &&
      picture.page === 0 &&
      picture.y < 150,
  );
  const pictureBottom = Math.max(
    0,
    ...headerPictures.map((picture) => picture.y + picture.h + 8),
  );
  const photoInsetLimit = Math.max(
    0,
    (paperWidth - view.settings.left - view.settings.right) / 3,
  );
  const headerLeftInset = Math.min(
    photoInsetLimit,
    Math.max(
      0,
      ...headerPictures
        .filter((p) => p.x + p.w / 2 < paperWidth / 2)
        .map((p) => p.x + p.w + 10 - view.settings.left),
    ),
  );
  const headerRightInset = Math.min(
    photoInsetLimit,
    Math.max(
      0,
      ...headerPictures
        .filter((p) => p.x + p.w / 2 >= paperWidth / 2)
        .map((p) => paperWidth - view.settings.right - p.x + 10),
    ),
  );
  const nameType = doc.settings.types.name;
  const headerContactHeight = Math.max(
    0,
    pictureBottom -
      doc.settings.top -
      nameType.before -
      nameType.after -
      nameType.size * doc.settings.lineHeight,
  );
  const historyUpdate = (next: Resume, group = "") => {
    if (next === ref.current) return true;
    if (next.lines !== ref.current.lines && exceedsTextLimit(next.lines)) {
      setNotice("修改后超过 2000 行或 15 万字，已保留原稿。请精简内容再试。");
      pendingSimpleCaret.current = pendingPaperEdit.current = null;
      // Reconcile any contenteditable DOM already changed by the browser.
      const original = ref.current;
      const restored = {
        ...original,
        lines: original.lines.map((line) => ({ ...line })),
      };
      ref.current = restored;
      setDoc(restored);
      return false;
    }
    pinnedPreview.current = false;
    setPreview(null);
    previewScroll.current = null;
    const previous = ref.current;
    next = reconcileExample(previous, next);
    const now = Date.now();
    if (
      !group ||
      lastGroup.current.key !== group ||
      now - lastGroup.current.time > 900
    )
      setPast((p) => [...p, previous].slice(-60));
    lastGroup.current = { key: group, time: now };
    setFuture([]);
    ref.current = next;
    setDoc(next);
    return true;
  };
  useEffect(() => {
    const replaceSelection = (event: InputEvent | ClipboardEvent) => {
      const selection = window.getSelection();
      if (!selection?.rangeCount) return;
      const paste = event instanceof ClipboardEvent;
      const pasted = paste
        ? event.clipboardData?.getData("text/plain")
        : undefined;
      if (selection.isCollapsed && !paste) return;
      const range = selection.getRangeAt(0);
      const anchor =
        range.commonAncestorContainer instanceof Element
          ? range.commonAncestorContainer
          : range.commonAncestorContainer.parentElement;
      const simple = anchor?.closest(".simple-editor");
      const host = simple || anchor?.closest(".paper-workspace");
      if (!(event.target instanceof Node && host?.contains(event.target)))
        return;
      const multiline = paste && /[\r\n]/.test(pasted ?? "");
      if (
        paste &&
        pasted &&
        !multiline &&
        toMarkdown(ref.current.lines).length -
          range.toString().length +
          pasted.length >
          maxResumeChars
      ) {
        event.preventDefault();
        event.stopPropagation();
        setNotice("内容过长，请控制在 15 万字以内。");
        return;
      }
      if (!simple && selection.isCollapsed && !multiline) return;
      const rows = selectedRows(
        range,
        simple || document,
        simple ? "[data-simple]" : ".paper-workspace [data-edit]",
      );
      const start = rows[0],
        end = rows.at(-1);
      if (!start || !end) return;
      if (
        start === end &&
        start.contains(range.startContainer) &&
        end.contains(range.endContainer) &&
        !multiline
      ) {
        if (simple && paste) {
          event.preventDefault();
          event.stopPropagation();
          if (pasted) document.execCommand("insertText", false, pasted);
        }
        return;
      }
      const side = simple ? "simple" : "edit";
      const current = ref.current,
        a = current.lines.findIndex((l) => l.id === start.dataset[side]),
        b = current.lines.findIndex((l) => l.id === end.dataset[side]);
      if (a < 0 || b < a) return;
      if (
        event instanceof InputEvent &&
        !/^(delete|insert)/.test(event.inputType)
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      const { before, after } = selectionRemainder(
        range,
        start,
        end,
        current.lines[a],
        current.lines[b],
      );
      const insert = paste
        ? pasted
        : ["insertParagraph", "insertLineBreak"].includes(event.inputType)
          ? "\n"
          : event.inputType.startsWith("insert")
            ? event.data
            : "";
      if (insert == null || (paste && !insert)) return;
      try {
        const { lines, caret } = replaceRows(
          current.lines,
          a,
          b,
          before,
          insert,
          after,
        );
        if (simple) pendingSimpleCaret.current = caret;
        else pendingPaperEdit.current = caret;
        historyUpdate({ ...current, lines });
      } catch (error) {
        setNotice((error as Error).message);
      }
    };
    document.addEventListener("beforeinput", replaceSelection, true);
    document.addEventListener("paste", replaceSelection, true);
    return () => {
      document.removeEventListener("beforeinput", replaceSelection, true);
      document.removeEventListener("paste", replaceSelection, true);
    };
  }, []);
  const updateLine = (id: string, text: string) => {
    const current = ref.current;
    if (current.lines.find((l) => l.id === id)?.text === text) return;
    historyUpdate(
      {
        ...current,
        lines: current.lines.map((l) =>
          l.id === id
            ? {
                ...l,
                kind: l.kind === "blank" ? ("text" as Kind) : l.kind,
                text,
              }
            : l,
        ),
      },
      id,
    );
  };
  const undo = () => {
    if (!past.length) return;
    pinnedPreview.current = false;
    setPreview(null);
    previewScroll.current = null;
    const previous = ref.current;
    setFuture((f) => [previous, ...f]);
    setDoc(past.at(-1)!);
    ref.current = past.at(-1)!;
    setPast((p) => p.slice(0, -1));
    lastGroup.current = { key: "", time: 0 };
  };
  const redo = () => {
    if (!future.length) return;
    pinnedPreview.current = false;
    setPreview(null);
    previewScroll.current = null;
    const previous = ref.current;
    setPast((p) => [...p, previous]);
    setDoc(future[0]);
    ref.current = future[0];
    setFuture((f) => f.slice(1));
    lastGroup.current = { key: "", time: 0 };
  };
  const settings = (patch: Partial<Settings>) =>
    historyUpdate(
      { ...ref.current, settings: { ...ref.current.settings, ...patch } },
      "settings",
    );
  const fontPicker = useFontPicker({
    scope: activeId,
    value: doc.settings.font,
    getText: () => ref.current.lines.map((line) => line.text).join("\n"),
    onNotice: setNotice,
    onChange: (font) => settings({ font }),
  });
  function reportSaveFailure(error: unknown) {
    if (!saveFailed.current)
      setNotice(
        error instanceof LibraryConflictError
          ? error.message
          : error instanceof DOMException && error.name === "QuotaExceededError"
            ? "本机存储空间不足，请先下载备份，再清理不用的简历。"
            : "浏览器未能保存最新修改，请先下载备份。",
      );
    saveFailed.current = true;
    setSaved(
      error instanceof LibraryReadError ? "读取失败，未保存" : "保存失败",
    );
  }
  function savedLocally() {
    saveFailed.current = false;
    setSaved("已保存到本机");
    if (!largeLibrary()) warnedSize.current = false;
    else if (!warnedSize.current) {
      warnedSize.current = true;
      setNotice("本机简历占用空间较多，建议在「文件」中下载可编辑备份。");
    }
  }
  function downloadBackup() {
    freeApi.current?.flush();
    saveFile(
      exportFilename(ref.current.name, "json"),
      JSON.stringify(ref.current, null, 2),
      "application/json",
    );
    setFileMenu(false);
  }
  // 把当前文档写回简历列表（切文档、新建、删除前也会调用一次）
  const flushSave = () => {
    freeApi.current?.flush();
    const current = ref.current,
      name = current.name.trim() || "未命名简历",
      id = activeIdRef.current;
    const existing = docsRef.current.find((item) => item.id === id);
    const items =
      existing?.doc === current && existing.name === name
        ? docsRef.current
        : docsRef.current.map((item) =>
            item.id === id
              ? { ...item, name, updatedAt: Date.now(), doc: current }
              : item,
          );
    docsRef.current = items;
    setDocs(items);
    try {
      const saved = saveLibrary({ activeId: id, items });
      docsRef.current = saved.items;
      setDocs(saved.items);
      savedLocally();
    } catch (error) {
      reportSaveFailure(error);
    }
    return docsRef.current;
  };
  useEffect(() => {
    if (boot.readBlocked && doc === boot.library.items[0].doc) return;
    if (!saveFailed.current) setSaved("保存中…");
    let pending = true;
    const save = () => {
      try {
        flushSave();
        pending = false;
      } catch (error) {
        reportSaveFailure(error);
      }
    };
    const t = setTimeout(save, 400);
    const unwatch = watchDraft(
      () => {
        try {
          freeApi.current?.flush();
          if (pending || saveFailed.current || ref.current !== doc) {
            clearTimeout(t);
            save();
          }
        } catch (error) {
          reportSaveFailure(error);
        }
      },
      () => saveFailed.current,
    );
    return () => {
      clearTimeout(t);
      unwatch();
    };
  }, [doc]);

  // Keep the entry layout outside document history so undo cannot change the restore point.
  const rememberFreeEntry = (id: string, doc: Resume) => {
    const { settings, template, templateStyle, pictures, freeform } = doc;
    freeEntryLayout.current = {
      id,
      layout: structuredClone({
        settings,
        template,
        templateStyle,
        pictures,
        freeform,
      }),
    };
  };
  // 换到某一份：撤销栈、预览、选中都按文档隔离，避免跨文档撤销
  const activate = (entry: DocEntry, items: DocEntry[]) => {
    try {
      const saved = saveLibrary({ activeId: entry.id, items });
      items = saved.items;
      entry = items.find((item) => item.id === entry.id)!;
    } catch (error) {
      reportSaveFailure(error);
      if (
        !(
          error instanceof LibraryConflictError ||
          error instanceof LibraryReadError
        )
      )
        setNotice("无法保存，未切换或删除简历。请先下载备份。");
      return false;
    }
    const stayInFree = entry.doc.freeform && mode === "free";
    pendingPaperEdit.current =
      pendingSimpleCaret.current =
      pendingCaret.current =
        null;
    pdf.close();
    if (stayInFree) rememberFreeEntry(entry.id, entry.doc);
    else freeEntryLayout.current = null;
    setMode(stayInFree ? "free" : "simple");
    docsRef.current = items;
    setDocs(items);
    activeIdRef.current = entry.id;
    setActiveId(entry.id);
    ref.current = entry.doc;
    setDoc(entry.doc);
    setPast([]);
    setFuture([]);
    lastGroup.current = { key: "", time: 0 };
    pinnedPreview.current = false;
    setPreview(null);
    previewScroll.current = null;
    setSelected("");
    setDocMenu(false);
    setConfirmDelete(false);
    savedLocally();
    return true;
  };
  const openDoc = (id: string) => {
    setDocMenu(false);
    setConfirmDelete(false);
    if (id === activeIdRef.current) return;
    flushSave();
    const target = docsRef.current.find((item) => item.id === id);
    if (target) activate(target, docsRef.current);
  };
  const createDoc = (mode: "blank" | "copy", template = doc.template) => {
    flushSave();
    const items = docsRef.current,
      name = uniqueName(
        items.map((item) => item.name),
        mode === "blank"
          ? template === "blank"
            ? "空白简历"
            : "未命名简历"
          : `${ref.current.name || "简历"} 副本`,
      ),
      next =
        mode === "blank"
          ? blankResume(template, name)
          : cloneResume(ref.current, name),
      entry: DocEntry = { id: uid(), name, updatedAt: Date.now(), doc: next };
    if (!activate(entry, [entry, ...items])) return;
    setNotice(`已新建「${name}」`);
  };
  const importDoc = (incoming: Resume) => {
    flushSave();
    const items = docsRef.current,
      name = uniqueName(
        items.map((item) => item.name),
        (incoming.name || "导入的简历").slice(0, 40),
      ),
      entry: DocEntry = {
        id: uid(),
        name,
        updatedAt: Date.now(),
        doc: { ...incoming, name },
      };
    if (!activate(entry, [entry, ...items])) return;
    setNotice(`已导入「${name}」`);
  };
  const removeDoc = () => {
    if (docsRef.current.length < 2) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const index = docsRef.current.findIndex(
      (item) => item.id === activeIdRef.current,
    );
    const removed = docsRef.current[index];
    const remaining = docsRef.current.filter((item) => item.id !== removed.id);
    if (!activate(remaining[Math.max(0, index - 1)], remaining)) return;
    setNotice(`已删除「${removed.name}」`);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === "p"
      ) {
        e.preventDefault();
        if (mode === "maker") setNotice("请先保存模板，再导出简历。");
        else if (!e.repeat && !pdf.review) exportButton.current?.click();
        return;
      }
      if (
        mode === "free" ||
        mode === "maker" ||
        uploadKind ||
        (e.target as Element)?.closest(".color-popover")
      )
        return;
      const command = (e.ctrlKey || e.metaKey) && !e.altKey && !e.isComposing;
      const shortcut = e.key.toLowerCase();
      if (command && (shortcut === "z" || shortcut === "y")) {
        const target = e.target;
        if (
          target instanceof Element &&
          (target.closest('[role="dialog"], .agent-side') ||
            (target.matches("input,textarea,select") &&
              target !== mdRef.current &&
              !target.matches(".document-name")))
        )
          return;
        e.preventDefault();
        if (e.shiftKey || shortcut === "y") redo();
        else undo();
      }
      if (e.key === "Escape") {
        if (cssOpen) {
          setCssOpen(false);
          return;
        }
        pdf.close();
        setModal(null);
        setArmed("");
        setPicSelection("");
        setFileMenu(false);
        setDocMenu(false);
        setConfirmDelete(false);
        setBlockMenu(null);
        cancelPreview();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  // 「简历列表」下拉：点别处收起，点列表自己不算
  useEffect(() => {
    if (!docMenu) return;
    const close = (e: PointerEvent) => {
      if ((e.target as HTMLElement | null)?.closest(".doc-switch")) return;
      setDocMenu(false);
      setConfirmDelete(false);
    };
    const timer = window.setTimeout(
      () => document.addEventListener("pointerdown", close),
      0,
    );
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", close);
    };
  }, [docMenu]);
  // 「文件」下拉：点页面任何其他地方都收起（点菜单自己和触发按钮不关）
  useEffect(() => {
    if (!fileMenu) return;
    const close = (e: PointerEvent) => {
      if ((e.target as HTMLElement | null)?.closest(".file-wrap")) return;
      setFileMenu(false);
    };
    const timer = window.setTimeout(
      () => document.addEventListener("pointerdown", close),
      0,
    );
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", close);
    };
  }, [fileMenu]);
  const measureNode = useRef<HTMLDivElement | null>(null);
  const [measurements] = useState(() => rowMeasurements());
  const measureHost = () => {
    const host = measureRef.current;
    if (!host) return null;
    if (!measureNode.current)
      measureNode.current = document.createElement("div");
    if (measureNode.current.parentElement !== host)
      host.replaceChildren(measureNode.current);
    return measureNode.current;
  };
  useLayoutEffect(() => {
    const node = measureHost();
    if (!node) return;
    measurements.prepare([
      node,
      view.settings,
      view.template,
      view.templateStyle,
      paperWidth,
      fontVersion,
      headerContactHeight,
      headerLeftInset,
      headerRightInset,
      contactId,
      view.freeform?.sourceDesign,
      view.freeform?.templateSourceDesign,
    ]);
    const measure = (line: Line, text: string, continued: boolean) =>
      measurements.measure(
        node,
        view.settings,
        view.template,
        line.id === contactId,
        line,
        text,
        continued,
        designFor(line),
      );
    const active = document.activeElement;
    pendingCaret.current =
      !preview && active instanceof HTMLElement
        ? capturePaperCaret(active)
        : null;
    setPages(
      paginate(
        view.lines,
        paperHeight - view.settings.top - view.settings.bottom,
        measure,
      ),
    );
  }, [
    view.lines,
    view.settings,
    view.template,
    view.templateStyle,
    paperWidth,
    paperHeight,
    fontVersion,
    view.freeform?.sourceDesign,
    view.freeform?.templateSourceDesign,
    headerContactHeight,
    headerLeftInset,
    headerRightInset,
    contactId,
  ]);
  useLayoutEffect(() => {
    if (preview && previewReveal.current) {
      previewReveal.current = false;
      const ghost = workspace.current?.querySelector<HTMLElement>(
        '[data-preview="true"]',
      );
      if (ghost && workspace.current) {
        const host = workspace.current;
        host.scrollTop +=
          ghost.getBoundingClientRect().top -
          host.getBoundingClientRect().top -
          80;
      }
    }
    const caret = pendingPaperEdit.current ?? pendingCaret.current;
    pendingPaperEdit.current = null;
    pendingCaret.current = null;
    if (caret) restorePaperCaret(caret);
  }, [pages]);
  useLayoutEffect(() => {
    const el = workspace.current;
    if (!el || mode === "free") return;
    const fit = () => {
      if (autoZoom && el.clientWidth > 0)
        setZoom(
          Math.max(
            0.2,
            Math.min(
              2,
              (el.clientWidth -
                parseFloat(getComputedStyle(el).paddingLeft) -
                parseFloat(getComputedStyle(el).paddingRight) -
                2) /
                paperWidth,
            ),
          ),
        );
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [autoZoom, leftWidth, mobile, paperWidth, mode]);
  // Markdown 里把「跳到的那一行」画一条高亮带（不抢焦点，右边还能继续编辑）
  const showMdLineMark = (
    el: HTMLTextAreaElement,
    start: number,
    length: number,
    scrollTop = el.scrollTop,
  ) => {
    const mark = mdMarkRef.current;
    if (!mark) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const style = window.getComputedStyle(el),
      borderTop = parseFloat(style.borderTopWidth) || 0,
      borderLeft = parseFloat(style.borderLeftWidth) || 0,
      padLeft = parseFloat(style.paddingLeft) || 0,
      padRight = parseFloat(style.paddingRight) || 0,
      lineHeight = parseFloat(style.lineHeight) || 20,
      top = mdCaretTop(el, start),
      // 下一行行首的位置就是本行底边（长行折行也能盖全）
      next = mdCaretTop(el, Math.min(el.value.length, start + length + 1));
    Object.assign(mark.style, {
      display: "block",
      left: rect.left + borderLeft + padLeft + "px",
      top: rect.top + borderTop + top - scrollTop + "px",
      width: Math.max(0, el.clientWidth - padLeft - padRight) + "px",
      height: (next > top ? next - top : lineHeight) + "px",
    });
    // 重新触发一次动画，连续点击也能看到亮
    mark.classList.remove("flash");
    void mark.offsetWidth;
    mark.classList.add("flash");
    window.clearTimeout(mdMarkTimer.current);
    mdMarkTimer.current = window.setTimeout(() => {
      if (mdMarkRef.current) mdMarkRef.current.style.display = "none";
    }, 1400);
  };
  const showPendingMdMark = (el: HTMLTextAreaElement) => {
    const pending = pendingMdMark.current;
    if (!pending) return;
    pendingMdMark.current = null;
    markScrolling.current = false;
    showMdLineMark(el, pending.start, pending.length, pending.target);
  };
  const locate = (id: string) => {
    setSelected(id);
    flashLine(id);
    if (mode === "simple") {
      const scroller = editorRef.current,
        row = scroller?.querySelector<HTMLElement>(`[data-field="${id}"]`);
      if (!scroller || !row) return;
      const box = scroller.getBoundingClientRect(),
        at = row.getBoundingClientRect();
      scroller.scrollTo({
        top: Math.max(0, scroller.scrollTop + at.top - box.top - 6),
        behavior: "smooth",
      });
    } else {
      const lines = ref.current.lines,
        index = lines.findIndex((l) => l.id === id),
        el = mdRef.current;
      if (index < 0 || !el) return;
      const start = toMarkdown(lines.slice(0, index)).length + (index ? 1 : 0),
        length = toMarkdown([lines[index]]).length,
        reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        top = mdCaretTop(el, start),
        target = Math.min(
          Math.max(0, el.scrollHeight - el.clientHeight),
          Math.max(0, top - Math.min(24, el.clientHeight / 4)),
        );
      mdSyncing.current = true;
      el.setSelectionRange(start, start + length);
      window.setTimeout(() => {
        mdSyncing.current = false;
      }, 150);
      // 平滑滚动，滚到位（滚动事件停下来）之后再亮，避免高亮带悬在半路
      pendingMdMark.current = { start, length, target };
      markScrolling.current = true;
      el.scrollTo({ top: target, behavior: reduced ? "auto" : "smooth" });
      if (mdMarkRef.current) mdMarkRef.current.style.display = "none";
      window.clearTimeout(mdShowTimer.current);
      // 本来就在目标位置、压根不会滚的情况，也要亮
      mdShowTimer.current = window.setTimeout(
        () => showPendingMdMark(el),
        reduced ? 0 : 170,
      );
    }
  };
  const flashLine = (id: string) => {
    if (flashTimer.current) window.clearTimeout(flashTimer.current);
    setFlash(id);
    flashTimer.current = window.setTimeout(() => setFlash(""), 1200);
  };
  const scrollPaperTo = (id: string) => {
    const scroller = workspace.current,
      row = scroller?.querySelector<HTMLElement>(`[data-line="${id}"]`);
    if (!scroller || !row) return;
    const box = scroller.getBoundingClientRect(),
      at = row.getBoundingClientRect();
    // 已经在视野里就不动，避免编辑时来回抖
    if (at.top >= box.top + 8 && at.bottom <= box.bottom - 8) return;
    scroller.scrollTo({
      top: Math.max(
        0,
        scroller.scrollTop + at.top - box.top - (box.height - at.height) / 2,
      ),
      behavior: "smooth",
    });
  };
  const revealInPaper = (id: string, switchView = false) => {
    setSelected(id);
    setPicSelection("");
    flashLine(id);
    if (switchView && window.innerWidth <= 900 && mobile !== "preview") {
      setMobile("preview");
      window.setTimeout(() => scrollPaperTo(id), 90);
    } else scrollPaperTo(id);
  };
  // Markdown 模式下：光标在哪一行，右边纸张就滚到对应的那块
  const jumpFromCaret = () => {
    const el = mdRef.current;
    if (!el || mdSyncing.current) return;
    window.clearTimeout(mdShowTimer.current);
    pendingMdMark.current = null;
    markScrolling.current = false;
    if (mdMarkRef.current) mdMarkRef.current.style.display = "none";
    const lines = ref.current.lines;
    if (!lines.length) return;
    // 按每行在 Markdown 里占的字符数累加，兼容行内换行
    const caret = el.selectionStart ?? 0;
    let start = 0,
      at = 0;
    for (let i = 0; i < lines.length; i++) {
      at = i;
      const len = toMarkdown([lines[i]]).length;
      if (caret <= start + len) break;
      start += len + 1;
    }
    let index = at;
    while (index < lines.length && lines[index].kind === "blank") index++;
    if (index >= lines.length) {
      index = at;
      while (index > 0 && lines[index].kind === "blank") index--;
    }
    const id = lines[index]?.id;
    if (!id) return;
    setSelected(id);
    scrollPaperTo(id);
  };
  // 光标同步：左边编辑器里光标在哪，右边纸张同一个字上也标出来
  const hideCaretMark = () => {
    if (markWord.current) markWord.current.style.display = "none";
    if (markBar.current) markBar.current.style.display = "none";
  };
  const clearCaretMark = () => {
    caretMark.current = null;
    hideCaretMark();
  };
  const showCaretMark = (id: string, offset: number) => {
    const row = workspace.current?.querySelector<HTMLElement>(
        `[data-edit="${id}"]`,
      ),
      word = markWord.current,
      bar = markBar.current;
    caretMark.current = { id, offset };
    if (!row || !word || !bar) return hideCaretMark();
    const text = row.textContent || "";
    if (!text) return hideCaretMark();
    const at = Math.max(0, Math.min(offset, text.length));
    const boundary =
      /[\s\u3000，。、；：！？,.;:!?()（）【】\[\]{}<>|/·"'“”‘’]/;
    const isWord = (c: string) => c && !boundary.test(c);
    let from = at,
      to = at;
    while (from > 0 && isWord(text[from - 1])) from--;
    while (to < text.length && isWord(text[to])) to++;
    if (from === to) {
      from = Math.min(at, Math.max(0, text.length - 1));
      to = Math.min(text.length, from + 1);
    }
    const wordRect = textRangeOf(row, from, to)?.getBoundingClientRect(),
      caretRect = textRangeOf(row, at, at)?.getBoundingClientRect();
    if (!wordRect) return hideCaretMark();
    Object.assign(word.style, {
      display: "block",
      left: wordRect.left + "px",
      top: wordRect.top + "px",
      width: Math.max(2, wordRect.width) + "px",
      height: wordRect.height + "px",
    });
    Object.assign(bar.style, {
      display: "block",
      left:
        (caretRect && caretRect.height ? caretRect.left : wordRect.left) + "px",
      top:
        (caretRect && caretRect.height ? caretRect.top : wordRect.top) + "px",
      height:
        (caretRect && caretRect.height ? caretRect.height : wordRect.height) +
        "px",
    });
  };
  // Markdown 模式下把 textarea 光标换算成「第几行 + 第几个可见字符」
  const mdCaretSpot = () => {
    const el = mdRef.current,
      lines = ref.current.lines;
    if (!el || !lines.length || document.activeElement !== el) return null;
    const caret = el.selectionStart ?? 0;
    let start = 0,
      at = 0,
      within = 0;
    for (let i = 0; i < lines.length; i++) {
      at = i;
      const md = toMarkdown([lines[i]]);
      if (caret <= start + md.length) {
        within = Math.max(0, caret - start);
        break;
      }
      start += md.length + 1;
    }
    const visible = toMarkdown([lines[at]])
      .slice(0, within)
      .replace(/^(#{1,6}|[-*+]|\d+\.)\s+/, "")
      .replace(/\*\*|__|~~|`|<u>|<\/u>|\*|_/g, "").length;
    return { id: lines[at].id, offset: visible };
  };
  useEffect(() => {
    const sync = () => {
      if (mode === "simple") {
        const holder = (
          document.activeElement as HTMLElement | null
        )?.closest?.("[data-simple]") as HTMLElement | null;
        if (!holder?.dataset.simple) return clearCaretMark();
        showCaretMark(holder.dataset.simple, cursorOffset(holder) ?? 0);
        return;
      }
      const spot = mdCaretSpot();
      if (spot) showCaretMark(spot.id, spot.offset);
      else clearCaretMark();
    };
    document.addEventListener("selectionchange", sync);
    return () => {
      document.removeEventListener("selectionchange", sync);
      clearCaretMark();
    };
  }, [mode]);
  // 重新排版或缩放后，标记得重新按新位置算一遍
  useEffect(() => {
    const mark = caretMark.current;
    if (mark) showCaretMark(mark.id, mark.offset);
  }, [pages, zoom]);
  const addLine = (
    after: string,
    kind: Kind = "text",
    side: "simple" | "paper" = "paper",
    columns = 1,
  ) => {
    const lines = [...ref.current.lines],
      index = lines.findIndex((l) => l.id === after),
      line: Line = {
        id: uid(),
        kind,
        text: columns > 1 ? Array(columns).fill("").join(" | ") : "",
        ...(kind === "ordered"
          ? { order: (lines[index]?.order || 0) + 1 }
          : {}),
      };
    lines.splice(index + 1, 0, line);
    if (!historyUpdate({ ...ref.current, lines })) return;
    setSelected(line.id);
    setTimeout(() => {
      document
        .querySelector<HTMLElement>(
          `[data-${side === "simple" ? "simple" : "edit"}="${line.id}"]`,
        )
        ?.focus();
    }, 50);
  };
  const removeLine = (id: string) => {
    if (!ref.current.lines.some((l) => l.id !== id && l.kind !== "blank"))
      return;
    historyUpdate({
      ...ref.current,
      lines: ref.current.lines.filter((l) => l.id !== id),
    });
    setArmed("");
  };
  const updatePiece = (piece: Piece, text: string) => {
    const line = ref.current.lines.find((l) => l.id === piece.line.id);
    if (line)
      updateLine(
        line.id,
        line.text.slice(0, piece.start) + text + line.text.slice(piece.end),
      );
  };
  const source = useMemo(() => toMarkdown(doc.lines), [doc.lines]),
    currentTemplate = templates.find((t) => t.id === doc.template)!;
  const resumeStyle = {
    "--accent": view.settings.accent,
    "--ink": view.settings.color,
    "--paper-margin-left": view.settings.left + "px",
    "--header-contact-height": headerContactHeight + "px",
    "--header-left-inset": headerLeftInset + "px",
    "--header-right-inset": headerRightInset + "px",
    "--body-align": view.settings.justify ? "justify" : "start",
    "--header-align":
      view.settings.headerAlign === "template"
        ? "center"
        : view.settings.headerAlign,
    fontFamily: resumeFonts[view.settings.font].stack,
    "--noir-section-font":
      view.settings.font === "sans"
        ? undefined
        : resumeFonts[view.settings.font].stack,
    color: view.settings.color,
  } as CSSProperties;
  const resizeSidebar = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    pointerSession.current?.();
    const start = e.clientX,
      width = leftWidth;
    pointerSession.current = trackPointer(
      e,
      (event) =>
        setLeftWidth(
          Math.max(
            260,
            Math.min(window.innerWidth * 0.6, width + event.clientX - start),
          ),
        ),
      () => {
        pointerSession.current = null;
      },
    );
  };
  const dragPicture = (e: ReactPointerEvent, pic: Picture, resize = false) => {
    e.preventDefault();
    e.stopPropagation();
    if (pic.locked || e.button !== 0) return;
    pointerSession.current?.();
    setPicSelection(pic.id);
    const base = ref.current,
      startX = e.clientX,
      startY = e.clientY;
    setPast((p) => [...p, base].slice(-60));
    setFuture([]);
    const target = e.currentTarget;
    const move = (event: PointerEvent) => {
      const paper = target.closest(".resume-paper") as HTMLElement | null;
      const scale = paper
        ? paper.getBoundingClientRect().width / paperWidth
        : zoom;
      const dx = (event.clientX - startX) / scale,
        dy = (event.clientY - startY) / scale;
      const patch = resize
        ? {
            w: Math.max(24, Math.min(300, paperWidth - pic.x, pic.w + dx)),
            h: Math.max(24, Math.min(300, paperHeight - pic.y, pic.h + dy)),
          }
        : {
            x: Math.max(0, Math.min(paperWidth - pic.w, pic.x + dx)),
            y: Math.max(0, Math.min(paperHeight - pic.h, pic.y + dy)),
          };
      const next = {
        ...ref.current,
        pictures: ref.current.pictures.map((p) =>
          p.id === pic.id ? { ...p, ...patch, anchor: undefined } : p,
        ),
      };
      ref.current = next;
      setDoc(next);
    };
    pointerSession.current = trackPointer(e, move, () => {
      pointerSession.current = null;
    });
  };
  const sectionStart = (id: string) => {
    const lines = ref.current.lines;
    let index = lines.findIndex((l) => l.id === id);
    for (let i = index; i >= 0; i--)
      if (lines[i].kind === "section") return lines[i].id;
    return id;
  };
  const hoveredIds = useMemo(() => {
    if (!hoverGroup) return;
    const start = doc.lines.findIndex((line) => line.id === hoverGroup);
    if (start < 0) return;
    return new Set(
      doc.lines.slice(start, groupEnd(doc.lines, start)).map((line) => line.id),
    );
  }, [doc.lines, hoverGroup]);
  const inHoveredGroup = (id: string) => hoveredIds?.has(id) ?? false;
  // 把 dragId 这块挪到 target 那一行前面（after=true 表示挪到它后面）
  const dropLineAt = (dragId: string, target: string, after: boolean) => {
    const lines = ref.current.lines,
      at = lines.findIndex((l) => l.id === target);
    if (at < 0) return;
    const boundary = resolveDropBoundary(
      lines,
      dragId,
      after ? groupEnd(lines, at) : at,
    );
    const next = moveGroupToBoundary(ref.current, dragId, boundary);
    if (next !== ref.current) historyUpdate(next);
  };
  // 普通行只允许落在自己板块内，拖动时的落点提示也只认这些行
  const blockAllow = (lineId: string) => {
    const lines = ref.current.lines,
      from = lines.findIndex((l) => l.id === lineId);
    if (from < 0 || lines[from].kind === "section") return undefined;
    const { start, end } = blockRange(lines, from),
      ids = new Set(lines.slice(start + 1, end).map((l) => l.id));
    return (id: string) => ids.has(id);
  };
  const backspaceLine = (id: string) => {
    const lines = [...ref.current.lines],
      i = lines.findIndex((l) => l.id === id);
    if (i < 0) return;
    if (i === 0) {
      if (lines[i].kind !== "text") {
        lines[i] = { ...lines[i], kind: "text" };
        historyUpdate({ ...ref.current, lines });
      }
      return;
    }
    let previousIndex = i - 1;
    while (previousIndex > 0 && lines[previousIndex].kind === "blank")
      previousIndex--;
    const previous = lines[previousIndex],
      offset =
        editorRef.current?.querySelector<HTMLElement>(
          '[data-simple="' + CSS.escape(previous.id) + '"]',
        )?.textContent?.length ?? 0;
    lines[previousIndex] = {
      ...previous,
      kind: previous.kind === "blank" ? "text" : previous.kind,
      text: previous.text + lines[i].text,
    };
    lines.splice(previousIndex + 1, i - previousIndex);
    pendingSimpleCaret.current = { id: previous.id, offset };
    historyUpdate({ ...ref.current, lines });
  };
  const simpleComposing = useRef(false);
  const syncSimple = (formattedRows?: HTMLElement[]) => {
    if (simpleComposing.current) return;
    const current = ref.current,
      values = new Map(
        (
          formattedRows ??
          Array.from(
            editorRef.current?.querySelectorAll<HTMLElement>("[data-simple]") ??
              [],
          )
        ).map((el) => [el.dataset.simple!, editableText(el)]),
      );
    let changed = false;
    const lines = current.lines.map((line) => {
      const value = values.get(line.id);
      if (value === undefined || value === line.text) return line;
      changed = true;
      return {
        ...line,
        kind: line.kind === "blank" ? ("text" as Kind) : line.kind,
        text: value,
      };
    });
    if (changed)
      historyUpdate({ ...current, lines }, formattedRows ? "" : "simple-input");
  };
  const simpleCaretRow = () => {
    const node = window.getSelection()?.anchorNode;
    const element = node instanceof Element ? node : node?.parentElement;
    return element?.closest<HTMLElement>("[data-simple]");
  };
  const syncTyping = () => {
    if (simpleComposing.current) return;
    const row = simpleCaretRow();
    if (
      row &&
      editorRef.current?.contains(row) &&
      window.getSelection()?.isCollapsed
    )
      updateLine(row.dataset.simple!, editableText(row));
    else syncSimple();
  };
  const splitRow = (id: string, paperRow?: HTMLElement) => {
    const row =
        paperRow ??
        editorRef.current?.querySelector<HTMLElement>(`[data-simple="${id}"]`),
      selection = window.getSelection();
    if (!row || !selection?.rangeCount) return;
    const current = ref.current,
      at = current.lines.findIndex((line) => line.id === id);
    if (at < 0) return;
    if (current.lines.length >= maxResumeLines) {
      setNotice("内容超过 2000 行，请拆分为不同简历。");
      return;
    }
    const range = selection.getRangeAt(0);
    const line = current.lines[at],
      { before, after } = selectionRemainder(range, row, row, line, line),
      next: Line = {
        id: uid(),
        kind: ["bullet", "ordered"].includes(line.kind) ? line.kind : "text",
        text: after,
        ...(line.kind === "ordered" ? { order: (line.order || 1) + 1 } : {}),
      };
    const pending = paperRow ? pendingPaperEdit : pendingSimpleCaret;
    pending.current = { id: next.id, offset: 0 };
    historyUpdate({
      ...current,
      lines: [
        ...current.lines.slice(0, at),
        { ...line, text: before },
        next,
        ...current.lines.slice(at + 1),
      ],
    });
  };
  const simpleKeys = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (
      e.defaultPrevented ||
      e.nativeEvent.isComposing ||
      (e.target as Element).closest("button")
    )
      return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
      const key = e.key.toLowerCase();
      const selection = window.getSelection();
      if (
        selection?.rangeCount &&
        !selection.isCollapsed &&
        (key === "b" || key === "i" || key === "u")
      ) {
        const range = selection.getRangeAt(0);
        if (!e.currentTarget.contains(range.commonAncestorContainer)) return;
        e.preventDefault();
        const changedRows = toggleRichMark(
          e.currentTarget,
          range,
          key === "b" ? "bold" : key === "i" ? "italic" : "underline",
        );
        syncSimple(changedRows);
        return;
      }
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
      e.preventDefault();
      const range = document.createRange();
      range.selectNodeContents(e.currentTarget);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      return;
    }
    const row = simpleCaretRow();
    if (!row) return;
    const line = ref.current.lines.find(
      (line) => line.id === row.dataset.simple,
    );
    if (!line) return;
    const selection = window.getSelection(),
      range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    if (e.key === "Enter") {
      // Let beforeinput handle ranges spanning rows without letting the browser remove React containers.
      if (
        range &&
        (!row.contains(range.startContainer) ||
          !row.contains(range.endContainer))
      )
        return;
      e.preventDefault();
      if (e.shiftKey) document.execCommand("insertLineBreak");
      else splitRow(line.id);
    } else if (
      e.key === "Backspace" &&
      selection?.isCollapsed &&
      cursorOffset(row) === 0
    ) {
      e.preventDefault();
      backspaceLine(line.id);
    } else if (
      e.key === "Delete" &&
      selection?.isCollapsed &&
      cursorOffset(row) === (row.textContent?.length || 0)
    ) {
      e.preventDefault();
      const lines = [...ref.current.lines],
        at = lines.findIndex((l) => l.id === line.id);
      let next = at + 1;
      while (next < lines.length && lines[next].kind === "blank") next++;
      if (next < lines.length) {
        const offset = row.textContent?.length || 0;
        lines[at] = { ...lines[at], text: lines[at].text + lines[next].text };
        lines.splice(at + 1, next - at);
        pendingSimpleCaret.current = { id: line.id, offset };
        historyUpdate({ ...ref.current, lines });
      }
    } else if (e.key === "/" && !line.text) {
      e.preventDefault();
      openBlockMenu(line.id);
    }
  };
  const dragPanel = (e: ReactPointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    const el = e.currentTarget as HTMLElement,
      startX = e.clientX,
      startY = e.clientY,
      base = panelPosition;
    el.setPointerCapture(e.pointerId);
    const move = (event: PointerEvent) =>
      setPanelPosition({
        x: Math.max(
          0,
          Math.min(window.innerWidth - 240, base.x + event.clientX - startX),
        ),
        y: Math.max(
          0,
          Math.min(window.innerHeight - 80, base.y + event.clientY - startY),
        ),
      });
    const end = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", end);
      el.removeEventListener("pointercancel", end);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  };
  const updateFreeform = (data: FreeDocument, pictures?: Picture[]) => {
    if (activeIdRef.current !== activeId) return;
    const next = {
      ...ref.current,
      freeform: data,
      ...(pictures ? { pictures } : {}),
    };
    historyUpdate(next);
  };
  const restoreFreeLayout = () => {
    const entry = freeEntryLayout.current;
    if (entry?.id !== activeIdRef.current) return;
    historyUpdate({ ...ref.current, ...structuredClone(entry.layout) });
  };
  const enterFree = async (rebuild = false) => {
    if (freeEntering) return;
    setAutoZoom(false);
    (document.activeElement as HTMLElement)?.blur();
    cancelPreview();
    const open = (ready: Resume) => {
      rememberFreeEntry(activeIdRef.current, ready);
      ref.current = ready;
      setDoc(ready);
      setMode("free");
    };
    if (ref.current.freeform?.base === "flow" && !rebuild) {
      open(ref.current);
      return;
    }
    if (
      ref.current.freeform &&
      !rebuild &&
      !window.confirm(
        "将按当前简历启用无损编辑，旧自由稿会完整保留为备份。取消可继续编辑旧稿。是否继续？",
      )
    ) {
      open(ref.current);
      return;
    }
    setFreeEntering(true);
    setMobile("preview");
    const sourceDoc = ref.current,
      sourceId = activeIdRef.current;
    const assertCurrent = () => {
      if (activeIdRef.current !== sourceId || ref.current !== sourceDoc)
        throw new Error("简历内容已变化，请重新进入自由模式，最新编辑已保留。");
    };
    try {
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
      const { captureFreeform, promoteAnchoredPictures } = await import(
        "./freeCapture"
      );
      const root = workspace.current;
      if (!root) throw new Error("请先返回简历预览，再进入自由模式。");
      assertCurrent();
      const captured = await captureFreeform(root, sourceDoc);
      assertCurrent();
      const prepared = await promoteAnchoredPictures(root, sourceDoc, captured);
      assertCurrent();
      open({
        ...sourceDoc,
        ...(sourceDoc.freeform && !sourceDoc.freeformArchive
          ? { freeformArchive: sourceDoc.freeform }
          : {}),
        freeform: prepared.freeform,
        pictures: prepared.pictures,
      });
    } catch (e) {
      setNotice(
        e instanceof Error &&
          !(e instanceof TypeError) &&
          !(e instanceof DOMException)
          ? e.message
          : "自由模式未能加载。请检查网络后重试，原简历已保留。",
      );
    } finally {
      setFreeEntering(false);
    }
  };
  const cancelPreview = () => {
    if (agentPreviewApi.current) {
      agentPreviewApi.current.reject();
      return;
    }
    pinnedPreview.current = false;
    setPreview(null);
    previewReveal.current = false;
    const savedScroll = previewScroll.current;
    previewScroll.current = null;
    if (savedScroll !== null && workspace.current)
      workspace.current.scrollTop = savedScroll;
  };
  const leavePreview = () => {
    if (!pinnedPreview.current) cancelPreview();
  };
  const beginPreview = (
    key: string,
    next: Resume,
    label: string,
    ids?: string[],
  ) => {
    if (preview?.key === key || pinnedPreview.current) return;
    // 别的预览（模板/模块）接管画面时，让助手的接受/不接受按钮失效，避免误报“已放弃”
    agentPreviewApi.current = null;
    if (previewScroll.current === null)
      previewScroll.current = workspace.current?.scrollTop ?? 0;
    previewReveal.current = true;
    setPreview({
      key,
      doc: next,
      label,
      ids:
        ids ??
        next.lines
          .filter((l) => !doc.lines.some((old) => old.id === l.id))
          .map((l) => l.id),
    });
  };
  const previewModule = (name: string, body: string, label: string) => {
    const next = insertModule(ref.current, name, body, name === "自定义板块");
    const addedAt = next.lines.findIndex(
      (l) => !ref.current.lines.some((old) => old.id === l.id),
    );
    const destination =
      [...next.lines.slice(0, addedAt + 1)]
        .reverse()
        .find((l) => l.kind === "section")?.text ?? name;
    beginPreview(
      name + label,
      next,
      `将在「${destination}」末尾加入「${label}」`,
    );
  };
  const confirmModule = (name: string, body: string, label: string) => {
    const next =
      preview?.key === name + label
        ? preview.doc
        : insertModule(ref.current, name, body, name === "自定义板块");
    pinnedPreview.current = false;
    setPreview(null);
    previewScroll.current = null;
    previewReveal.current = false;
    if (!historyUpdate(next)) return;
    const added = next.lines.find(
      (l) => !doc.lines.some((old) => old.id === l.id),
    );
    if (added) {
      setSelected(added.id);
      setTimeout(() => locate(added.id), 50);
    }
  };
  const headerFormat = (align: "left" | "center") => {
    const current = ref.current;
    const ids = new Set(headerLines(current.lines).map(({ id }) => id));
    const sourceDesign = current.freeform?.sourceDesign;
    const shifted =
      sourceDesign && [...ids].filter((id) => sourceDesign[id]?.dx);
    const freeform =
      shifted?.length && current.freeform
        ? {
            ...current.freeform,
            sourceDesign: {
              ...sourceDesign,
              ...Object.fromEntries(
                shifted.map((id) => {
                  const { dx: _offset, ...other } = sourceDesign![id];
                  return [id, other];
                }),
              ),
            },
          }
        : current.freeform;
    return {
      ...current,
      freeform,
      settings: { ...current.settings, headerAlign: align },
      lines: current.lines.map((line) => {
        if (!ids.has(line.id) || !line.align) return line;
        const { align: _alignment, ...rest } = line;
        return rest;
      }),
    };
  };
  const previewHeader = (align: "left" | "center") =>
    beginPreview(
      "header-" + align,
      headerFormat(align),
      "预览表头" + (align === "left" ? "左对齐" : "居中"),
      [...headerIds],
    );
  const confirmHeader = (align: "left" | "center") => {
    pinnedPreview.current = false;
    setPreview(null);
    previewScroll.current = null;
    previewReveal.current = false;
    historyUpdate(headerFormat(align));
  };
  const confirmPreview = () => {
    if (!preview) return;
    if (agentPreviewApi.current) {
      agentPreviewApi.current.accept();
      return;
    }
    const next = preview.doc;
    previewScroll.current = null;
    previewReveal.current = false;
    setPreview(null);
    historyUpdate(next);
  };
  const openBlockMenu = (id: string) => {
    const el = editorRef.current?.querySelector<HTMLElement>(
        `[data-field="${id}"]`,
      ),
      rect = el?.getBoundingClientRect();
    setBlockMenu({
      id,
      x: rect?.left ?? 30,
      y: Math.min(window.innerHeight - 330, rect?.top ?? 120),
    });
  };
  const chooseBlock = (kind: Kind, columns = 1) => {
    if (!blockMenu) return;
    const line = doc.lines.find((l) => l.id === blockMenu.id);
    if (line && !line.text) {
      historyUpdate({
        ...doc,
        lines: doc.lines.map((l) =>
          l.id === line.id
            ? {
                ...l,
                kind,
                text: columns > 1 ? Array(columns).fill("").join(" | ") : "",
              }
            : l,
        ),
      });
      setTimeout(
        () =>
          document
            .querySelector<HTMLElement>(`[data-simple="${line.id}"]`)
            ?.focus(),
        30,
      );
    } else addLine(blockMenu.id, kind, "simple", columns);
    setBlockMenu(null);
  };
  const renderPaper = (
    page: number,
    scale = 1,
    options: { hideDecorations?: boolean; layers?: LayerSvg } = {},
  ) => {
    const pieces = pages[page] || [];
    const visiblePictures = view.pictures.flatMap((p) => {
      if (p.anchor) {
        let top = view.settings.top;
        for (let pi = 0; pi < pages.length; pi++) {
          top = view.settings.top;
          for (const piece of pages[pi]) {
            if (piece.line.id === p.anchor && piece.start === 0) {
              const design = view.freeform?.sourceDesign?.[p.anchor];
              return pi === page
                ? [
                    {
                      ...p,
                      x: p.x + (design?.dx || 0),
                      y: top + p.y + (design?.dy || 0),
                    },
                  ]
                : [];
            }
            top += piece.height;
          }
        }
        return [];
      }
      return Math.min(p.page, pageCount - 1) === page ? [p] : [];
    });
    return (
      <article
        className={`resume-paper template-${view.template} ${view.templateStyle ? "has-template-art" : ""} ${view.templateStyle?.regions ? "has-region-template" : ""} ${options.hideDecorations || view.freeform?.templateArt?.[templateKey(view)]?.[page] != null ? "bound-template-art" : ""}`}
        data-page={page}
        data-header-align={view.settings.headerAlign}
        onMouseLeave={
          mode === "free"
            ? undefined
            : () => {
                setSelected("");
                setHoverGroup("");
              }
        }
        style={{
          ...resumeStyle,
          ...templateArt.style,
          backgroundColor:
            view.freeform?.base === "flow"
              ? view.freeform.pages[page]?.background
              : undefined,
          width: paperWidth,
          height: paperHeight,
          padding: `${view.settings.top}px ${view.settings.right}px ${view.settings.bottom}px ${view.settings.left}px`,
          transform: scale === 1 ? undefined : `scale(${scale})`,
        }}
      >
        {view.templateStyle?.regions && (
          <TemplateDecorations
            template={view.templateStyle}
            zones={templateZones(pieces, view.settings, paperWidth, designFor)}
            art={templateArt}
          />
        )}
        {view.templateStyle && (
          <div
            className="template-page-decoration"
            aria-hidden="true"
            style={{ backgroundImage: templateArt.page }}
          />
        )}
        {view.freeform?.base === "flow" && !options.hideDecorations && (
          <FreeLayers
            plane="background"
            ready={options.layers ?? paperLayers.forPage(page)}
          />
        )}
        {pieces.map((piece) => (
          <Editable
            key={piece.line.id + "-" + piece.start}
            piece={piece}
            stale={viewLinesById.get(piece.line.id) !== piece.line}
            freeMode={mode === "free"}
            design={designFor(piece.line)}
            header={headerIds.has(piece.line.id)}
            template={view.template}
            contact={piece.line.id === contactId}
            settings={view.settings}
            ghost={preview?.ids.includes(piece.line.id)}
            flashing={flash === piece.line.id}
            allowDrop={blockAllow}
            selected={
              selected === piece.line.id ||
              hovered === piece.line.id ||
              inHoveredGroup(piece.line.id)
            }
            armed={armed === piece.line.id}
            onSelect={() => {
              if (armed !== piece.line.id) setArmed("");
              locate(piece.line.id);
              setPicSelection("");
            }}
            onChange={(text) => updatePiece(piece, text)}
            onEnter={(row) => splitRow(piece.line.id, row)}
            onRemove={() => removeLine(piece.line.id)}
            onDrop={(id) => {
              if (id) dropLineAt(id, piece.line.id, false);
              setArmed("");
            }}
            onMove={(target, after) => {
              dropLineAt(piece.line.id, target, after);
              setArmed("");
            }}
            onBlur={() => setArmed("")}
          />
        ))}
        {visiblePictures.map((p) => (
          <div
            key={p.id}
            data-picture-id={p.id}
            data-anchor={p.anchor}
            className={`floating-picture ${picSelection === p.id ? "chosen" : ""}`}
            style={{
              left: p.x,
              top: p.y,
              width: p.w,
              height: p.h,
              visibility:
                options.hideDecorations || p.hidden ? "hidden" : undefined,
              backgroundColor: pictureBackground(p, view),
              borderRadius:
                p.label.includes("校徽") &&
                pictureBackground(p, view) !== "transparent"
                  ? "50%"
                  : "0",
              transform: p.angle ? `rotate(${p.angle}deg)` : undefined,
              transformOrigin: "top left",
            }}
            onPointerDown={(e) => dragPicture(e, p)}
            tabIndex={0}
            role="img"
            aria-label={p.label + "，拖动调整位置"}
            onKeyDown={(e) => {
              if (p.locked) return;
              if (e.key === "Delete") {
                historyUpdate({
                  ...doc,
                  pictures: doc.pictures.filter((x) => x.id !== p.id),
                });
              }
              if (
                ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(
                  e.key,
                )
              ) {
                e.preventDefault();
                historyUpdate(
                  {
                    ...doc,
                    pictures: doc.pictures.map((x) =>
                      x.id === p.id
                        ? {
                            ...x,
                            x: Math.max(
                              0,
                              Math.min(
                                paperWidth - x.w,
                                x.x +
                                  (e.key === "ArrowLeft"
                                    ? -2
                                    : e.key === "ArrowRight"
                                      ? 2
                                      : 0),
                              ),
                            ),
                            y: Math.max(
                              0,
                              Math.min(
                                paperHeight - x.h,
                                x.y +
                                  (e.key === "ArrowUp"
                                    ? -2
                                    : e.key === "ArrowDown"
                                      ? 2
                                      : 0),
                              ),
                            ),
                          }
                        : x,
                    ),
                  },
                  "picture",
                );
              }
            }}
          >
            <img src={p.src} alt={p.label} draggable={false} />
            {picSelection === p.id && (
              <>
                <button
                  className="picture-delete"
                  aria-label={"删除" + p.label}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() =>
                    historyUpdate({
                      ...doc,
                      pictures: doc.pictures.filter((x) => x.id !== p.id),
                    })
                  }
                >
                  <X size={16} />
                </button>
                <button
                  className="picture-resize"
                  aria-label={"调整" + p.label + "大小"}
                  onPointerDown={(e) => dragPicture(e, p, true)}
                />
              </>
            )}
          </div>
        ))}
        {view.freeform?.base === "flow" && !options.hideDecorations && (
          <FreeLayers
            plane="foreground"
            ready={options.layers ?? paperLayers.forPage(page)}
          />
        )}
      </article>
    );
  };
  const openMaker = (template?: UserTemplate) => {
    freeApi.current?.flush();
    setEditingTemplate(template);
    setMakerSession((value) => value + 1);
    setPreview(null);
    setAgentOpen(false);
    setEditorOpen(true);
    setLibraryOpen(true);
    setFileMenu(false);
    setMode("maker");
  };
  const changeMode = (next: "simple" | "md" | "free" | "maker") => {
    if (next === mode) return;
    freeApi.current?.flush();
    if (mode === "maker" && canLeaveMaker.current && !canLeaveMaker.current())
      return;
    if (next === "maker") {
      openMaker();
      return;
    }
    setEditorOpen(true);
    if (next === "free") {
      if (mode === "maker" && !ref.current.freeform) {
        setMode("simple");
        requestAnimationFrame(() =>
          requestAnimationFrame(() => void enterFree()),
        );
      } else void enterFree();
    } else setMode(next);
  };
  const pdf = usePdfExport({
    mode,
    activeId,
    doc: ref,
    workspace,
    freeApi,
    prepareArtwork,
    cancelPreview,
    onNotice: setNotice,
    dismissNotice,
    saveFailed,
    pageCount,
  });
  const renderModeTabs = () => (
    <div className="mode-tabs" role="tablist" aria-label="编辑方式">
      {(
        [
          ["simple", "简单编辑"],
          ["md", "Markdown"],
          ["free", "自由模式"],
          ["maker", "模板制造"],
        ] as const
      ).map(([value, label]) => (
        <button
          key={value}
          role="tab"
          aria-selected={mode === value}
          disabled={freeEntering}
          onClick={() => changeMode(value)}
        >
          {label}
        </button>
      ))}
    </div>
  );
  const renderAgentSide = () => (
    <aside
      className={`library-panel agent-side ${mode === "free" || mobile === "library" ? "mobile-active" : ""}`}
      style={{ width: rightWidth, minWidth: rightWidth }}
      aria-label="排版助手"
    >
      <AgentPanel
        back={() => setAgentOpen(false)}
        fallback={
          <div role="status" className="agent-panel">
            载入中…
          </div>
        }
        key={activeId}
        docked
        doc={doc}
        docId={activeId}
        pageCount={pages.length}
        onApply={(next, base) => {
          if (activeIdRef.current !== activeId || ref.current !== base)
            return false;
          return historyUpdate(next);
        }}
        onPreview={(next) => {
          if (activeIdRef.current !== activeId) return;
          pinnedPreview.current = false;
          previewScroll.current = workspace.current?.scrollTop ?? 0;
          previewReveal.current = false;
          setPreview({
            key: "agent",
            doc: next,
            ids: [],
            label: "排版助手建议",
            kind: "agent",
          });
        }}
        onClearPreview={() => {
          agentPreviewApi.current = null;
          setPreview(null);
          previewScroll.current = null;
        }}
        registerPreviewApi={registerAgentPreview}
        onClose={() => {
          agentPreviewApi.current = null;
          setPreview(null);
          setAgentOpen(false);
          setLibraryOpen(true);
        }}
      />
    </aside>
  );
  return (
    <div
      className={`studio ${mode === "free" || mode === "maker" ? "free-mode" : ""}`}
      style={{ "--editor-width": leftWidth + "px" } as CSSProperties}
    >
      <style>{mode === "maker" ? "" : customCss}</style>
      {view.freeform?.base === "flow" && (
        <style>{`@media print{@page{size:${(paperWidth * 25.4) / 96}mm ${(paperHeight * 25.4) / 96}mm;margin:0}html,body,#root,.studio,.workbench,.preview-panel,.paper-workspace,.page-frame{width:${(paperWidth * 25.4) / 96}mm!important}.page-frame{height:${(paperHeight * 25.4) / 96}mm!important}}`}</style>
      )}
      {cssOpen && (
        <CustomCss
          value={doc.settings.customCss}
          onApply={(css) => settings({ customCss: css })}
          onClose={() => setCssOpen(false)}
        />
      )}
      <header className="app-header">
        <a className="brand" href="./">
          <FileText size={23} />
          <span>
            DiyJobResume<small>在线简历编辑器</small>
          </span>
        </a>
        <div className="doc-switch">
          <input
            className="document-name"
            maxLength={100}
            aria-label="简历名称"
            disabled={mode === "maker"}
            value={doc.name}
            onChange={(e) =>
              historyUpdate({ ...doc, name: e.target.value }, "name")
            }
          />
          <button
            className="doc-toggle"
            aria-label="我的简历"
            disabled={mode === "maker"}
            title="切换 / 新建 / 删除简历"
            aria-expanded={docMenu}
            onClick={() => {
              setDocMenu((open) => !open);
              setConfirmDelete(false);
              setFileMenu(false);
            }}
          >
            <ChevronDown size={14} />
            <small>{docs.length}</small>
          </button>
          {docMenu && (
            <div className="doc-menu" role="menu" aria-label="我的简历">
              <div className="doc-menu-head">我的简历（{docs.length}）</div>
              <div className="doc-list">
                {docs.map((item) => (
                  <button
                    key={item.id}
                    role="menuitemradio"
                    aria-checked={item.id === activeId}
                    className={item.id === activeId ? "active" : ""}
                    title={item.name}
                    onClick={() => openDoc(item.id)}
                  >
                    <span>{item.name}</span>
                    {item.id === activeId && <Check size={13} />}
                  </button>
                ))}
              </div>
              <div className="doc-actions">
                <button
                  onClick={() => createDoc("blank")}
                  title="新建一份空白简历"
                >
                  <FilePlus2 size={14} />
                  新建
                </button>
                <button onClick={() => createDoc("copy")} title="复制当前这份">
                  <Copy size={14} />
                  复制
                </button>
                <button
                  className={confirmDelete ? "danger confirm" : "danger"}
                  disabled={docs.length < 2}
                  onClick={removeDoc}
                  title={
                    docs.length < 2 ? "至少保留一份简历" : "删除当前这份简历"
                  }
                >
                  <Trash2 size={14} />
                  {confirmDelete ? "确定删除？" : "删除"}
                </button>
              </div>
            </div>
          )}
        </div>
        <span
          className={`save-state ${saved.includes("失败") ? "error" : ""}`}
          role="status"
        >
          {saved}
          {saved.includes("失败") && (
            <button onClick={downloadBackup}>下载备份</button>
          )}
        </span>
        <div className="header-actions">
          <AppearanceToggle />
          <a
            className="icon-button github-link"
            href="https://github.com/Xiaoc7r/DiyJobResume"
            target="_blank"
            rel="noopener noreferrer"
            title="GitHub 仓库"
            aria-label="GitHub 仓库"
          >
            <Github size={20} />
          </a>
          <div className="contact-wrap">
            <button
              className="icon-button"
              title="联系方式"
              aria-label="联系方式"
              aria-expanded={contactOpen}
              onClick={() => setContactOpen(!contactOpen)}
            >
              <Mail size={19} />
            </button>
            {contactOpen && (
              <div className="contact-popover">
                <span>联系炒肉多</span>
                <a href="mailto:xxiaocr@gmail.com">
                  <Mail size={18} />
                  <div>
                    <strong>邮箱</strong>
                    <small>xxiaocr@gmail.com</small>
                  </div>
                </a>
                <a
                  href="https://www.xiaohongshu.com/search_result?keyword=%E7%82%92%E8%82%89%E5%A4%9A"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <XiaohongshuIcon size={20} />
                  <div>
                    <strong>小红书</strong>
                    <small>搜索「炒肉多」</small>
                  </div>
                </a>
              </div>
            )}
          </div>

          <button
            className="icon-button agent-mode"
            title="打开 AI 排版助手：用一句话让它调排版"
            aria-label="排版助手"
            aria-pressed={agentOpen}
            disabled={mode === "maker"}
            onClick={() => {
              freeApi.current?.flush();
              setMobile("library");
              if (agentOpen) {
                setAgentOpen(false);
                setLibraryOpen(true);
              } else {
                setAgentOpen(true);
                setLibraryOpen(false);
              }
            }}
          >
            <Sparkles size={18} />
          </button>
          <button
            className={`icon-button help-beacon ${helpBeacon.unseen ? "is-unseen" : ""}`}
            title="使用帮助"
            aria-label="使用帮助"
            onClick={() => {
              helpBeacon.acknowledge();
              setTourOpen(true);
            }}
          >
            <HelpCircle size={18} />
          </button>
          <div className="file-wrap">
            <button
              disabled={mode === "maker"}
              onClick={() => setFileMenu(!fileMenu)}
            >
              文件
              <ChevronDown size={13} />
            </button>
            {fileMenu && (
              <div className="file-menu">
                {pdf.lastFailure && (
                  <button
                    onClick={() => {
                      setFileMenu(false);
                      pdf.reopen();
                    }}
                  >
                    <HelpCircle size={15} />
                    上次导出问题
                  </button>
                )}
                <button onClick={downloadBackup}>
                  <Download size={15} />
                  下载可编辑备份
                </button>
                <button
                  onClick={() => {
                    saveFile(
                      exportFilename(doc.name, "md"),
                      source,
                      "text/markdown",
                    );
                    setFileMenu(false);
                  }}
                >
                  <Download size={15} />
                  导出板块稿 Markdown
                </button>
                <button
                  onClick={() => {
                    fileRef.current?.click();
                    setFileMenu(false);
                  }}
                >
                  <Upload size={15} />
                  导入备份 / Markdown
                </button>
              </div>
            )}
          </div>
          <button
            className="primary"
            title={pdfDestinationHint}
            ref={exportButton}
            aria-busy={!!pdf.progress}
            disabled={
              !!pdf.progress || !!fontPicker.pending || mode === "maker"
            }
            onClick={() => void pdf.request()}
          >
            <Download size={16} />
            {pdf.progress || "导出 PDF"}
          </button>
        </div>
        <NoticeToast notice={notice} onDismiss={dismissNotice} />
      </header>
      {!editorOpen && (
        <button
          className="edge-tab edge-left"
          aria-label="展开编辑区"
          title="展开编辑区"
          onClick={() => {
            setEditorOpen(true);
            setMobile("editor");
          }}
        >
          <PanelLeft size={17} />
        </button>
      )}
      {!libraryOpen && !agentOpen && (
        <button
          className="edge-tab edge-right"
          aria-label="展开右侧面板"
          title="展开右侧面板"
          onClick={() => {
            setLibraryOpen(true);
            setMobile("library");
          }}
        >
          <PanelRight size={17} />
        </button>
      )}
      {mode === "maker" ? (
        <TemplateMaker
          fallback={<FreeLoading mode="模板制造" />}
          back={() => changeMode("simple")}
          key={makerSession}
          canLeave={canLeaveMaker}
          sourceLines={doc.lines}
          editing={editingTemplate}
          modeTabs={renderModeTabs()}
          apiRef={freeApi}
          onSaved={(items, template) => {
            const existed = userTemplates.some(
              (item) => item.id === template.id,
            );
            setUserTemplates(items);
            historyUpdate(applyUserTemplate(ref.current, template));
            setNotice(`已${existed ? "保存" : "新建"}「${template.name}」`);
            setMode("simple");
            setLibraryOpen(true);
            setTab("templates");
            setMobile("preview");
          }}
          onNotice={setNotice}
          zoom={zoom}
          fit={autoZoom}
          onFitZoom={setZoom}
          onFit={() => setAutoZoom(true)}
          onZoom={(value) => {
            setAutoZoom(false);
            setZoom(value);
          }}
          leftOpen={editorOpen}
          rightOpen={libraryOpen}
          onCloseLeft={() => setEditorOpen(false)}
          onCloseRight={() => setLibraryOpen(false)}
          onOpenLeft={() => setEditorOpen(true)}
          onOpenRight={() => setLibraryOpen(true)}
          onResizeLeft={resizeSidebar}
          onNudgeLeft={(delta) =>
            setLeftWidth((width) =>
              Math.max(260, Math.min(window.innerWidth * 0.6, width + delta)),
            )
          }
        />
      ) : mode === "free" && doc.freeform ? (
        <FreeStudio
          fallback={<FreeLoading />}
          back={() => changeMode("simple")}
          key={activeId}
          onBackup={downloadBackup}
          onRequestPrint={() => void pdf.request()}
          doc={doc}
          apiRef={freeApi}
          modeTabs={renderModeTabs()}
          onChange={updateFreeform}
          onNotice={setNotice}
          renderPaper={renderPaper}
          sourcePageCount={pages.length}
          sourceRows={sourceRows}
          initialPage={lastFreePages.current.get(activeId)}
          onPageChange={(page) => lastFreePages.current.set(activeId, page)}
          onUndo={undo}
          onRedo={redo}
          canUndo={!!past.length}
          canRedo={!!future.length}
          onSourceText={(id, value) => updateLine(id, value)}
          onMode={(next) => {
            freeApi.current?.flush();
            setMode(next);
            setEditorOpen(true);
          }}
          leftOpen={editorOpen}
          rightOpen={libraryOpen || agentOpen}
          onCloseLeft={() => setEditorOpen(false)}
          onCloseRight={() => {
            setLibraryOpen(false);
            setAgentOpen(false);
          }}
          onOpenLeft={() => setEditorOpen(true)}
          onOpenRight={() => setLibraryOpen(true)}
          rightPanel={agentOpen ? renderAgentSide() : undefined}
          onResizeLeft={resizeSidebar}
          onNudgeLeft={(delta) =>
            setLeftWidth((width) =>
              Math.max(260, Math.min(window.innerWidth * 0.6, width + delta)),
            )
          }
          previewZoom={zoom}
          fitPreview={autoZoom}
          onFitZoom={setZoom}
          onFitPreview={() => setAutoZoom(true)}
          onZoomChange={(value) => {
            setAutoZoom(false);
            setZoom(value);
          }}
          onRestore={restoreFreeLayout}
        />
      ) : (
        <div className="workbench">
          {editorOpen && (
            <>
              <aside
                className={`editor-panel ${mobile === "editor" ? "mobile-active" : ""}`}
              >
                <div className="editor-heading">
                  {renderModeTabs()}
                  <div className="history-buttons">
                    <button
                      title="收起编辑区"
                      aria-label="收起编辑区"
                      onClick={() => setEditorOpen(false)}
                    >
                      <PanelLeft size={16} />
                    </button>
                  </div>
                </div>
                {mode === "md" ? (
                  <div className="markdown-pane">
                    <MarkdownNumbers text={source} editor={mdRef} />
                    <textarea
                      ref={mdRef}
                      className="markdown-editor"
                      spellCheck={false}
                      aria-label="Markdown 简历内容"
                      value={source}
                      onClick={jumpFromCaret}
                      onSelect={jumpFromCaret}
                      onScroll={() => {
                        if (markScrolling.current) {
                          const el = mdRef.current;
                          window.clearTimeout(mdShowTimer.current);
                          mdShowTimer.current = window.setTimeout(() => {
                            if (el) showPendingMdMark(el);
                          }, 130);
                          return;
                        }
                        if (mdMarkRef.current)
                          mdMarkRef.current.style.display = "none";
                      }}
                      onKeyUp={(e) => {
                        if (
                          [
                            "ArrowUp",
                            "ArrowDown",
                            "PageUp",
                            "PageDown",
                            "Home",
                            "End",
                          ].includes(e.key)
                        )
                          jumpFromCaret();
                      }}
                      onChange={(e) => {
                        try {
                          historyUpdate(
                            {
                              ...doc,
                              lines: parseMarkdown(e.target.value, doc.lines),
                            },
                            "markdown",
                          );
                        } catch (err) {
                          setNotice((err as Error).message);
                        }
                      }}
                    />
                  </div>
                ) : (
                  <div
                    ref={editorRef}
                    className="simple-editor"
                    contentEditable
                    suppressContentEditableWarning
                    role="textbox"
                    aria-label="简单编辑内容"
                    aria-multiline="true"
                    onInput={syncTyping}
                    onKeyDown={simpleKeys}
                    onCompositionStart={() => {
                      simpleComposing.current = true;
                    }}
                    onCompositionEnd={() => {
                      simpleComposing.current = false;
                      syncTyping();
                    }}
                    onMouseDown={(e) => {
                      if (e.target === e.currentTarget) {
                        e.preventDefault();
                        const row =
                          e.currentTarget.querySelector<HTMLElement>(
                            "[data-simple]:last-child",
                          ) ||
                          [
                            ...e.currentTarget.querySelectorAll<HTMLElement>(
                              "[data-simple]",
                            ),
                          ].at(-1);
                        if (row) {
                          row.focus();
                          placeCursor(row, row.textContent?.length || 0);
                        }
                      }
                    }}
                  >
                    {(doc.lines.some((l) => l.kind !== "blank")
                      ? doc.lines.filter((l) => l.kind !== "blank")
                      : [{ ...doc.lines[0], kind: "text" as Kind }]
                    ).map((line, index) => (
                      <div
                        key={line.id}
                        data-field={line.id}
                        className={`edit-field field-${line.kind} ${selected === line.id ? "active" : ""} ${hovered === line.id ? "hovered" : ""} ${flash === line.id ? "flash-line" : ""}`}
                        onMouseEnter={() => setHovered(line.id)}
                        onMouseLeave={() => setHovered("")}
                        onClick={(e) => {
                          if ((e.target as HTMLElement).closest("button"))
                            return;
                          setSelected(line.id);
                          scrollPaperTo(line.id);
                        }}
                        onPointerDown={(e) =>
                          holdDrag(
                            e,
                            line.id,
                            (target, after) =>
                              dropLineAt(line.id, target, after),
                            350,
                            blockAllow(line.id),
                          )
                        }
                      >
                        <div className="block-gutter" contentEditable={false}>
                          <div>
                            <button
                              aria-label={`添加内容 ${index + 1}`}
                              title="选择要添加的内容"
                              onClick={() => openBlockMenu(line.id)}
                            >
                              <Plus size={13} />
                            </button>
                          </div>
                        </div>
                        <SimpleInput
                          line={line}
                          index={index}
                          onFocus={() => {
                            setSelected(line.id);
                            revealInPaper(line.id);
                          }}
                          onChange={(value) => updateLine(line.id, value)}
                          onEnter={() => splitRow(line.id)}
                          onSlash={() => openBlockMenu(line.id)}
                          onBackspace={() => backspaceLine(line.id)}
                        />
                      </div>
                    ))}
                  </div>
                )}
                <footer className="editor-footer">
                  内容自动保存到本机 · 无需登录
                </footer>
              </aside>
              <div
                role="separator"
                aria-label="调整编辑区宽度"
                aria-orientation="vertical"
                aria-valuenow={Math.round(leftWidth)}
                tabIndex={0}
                className="panel-resizer"
                onPointerDown={resizeSidebar}
                onKeyDown={(e) => {
                  if (e.key === "ArrowLeft")
                    setLeftWidth((w) => Math.max(260, w - 20));
                  if (e.key === "ArrowRight")
                    setLeftWidth((w) =>
                      Math.min(window.innerWidth * 0.6, w + 20),
                    );
                }}
              >
                <GripVertical size={12} />
              </div>
            </>
          )}
          <main
            className={`preview-panel ${mobile === "preview" ? "mobile-active" : ""}`}
          >
            {freeEntering && <FreeLoading overlay />}
            <SourceToolbar
              key={mode}
              fontPicker={fontPicker}
              markdown={mode === "md"}
              value={doc.settings}
              defaultAccent={currentTemplate.color}
              canUndo={!!past.length}
              canRedo={!!future.length}
              onChange={settings}
              onUndo={undo}
              onRedo={redo}
              onPhoto={() => setUploadKind("证件照")}
              onCrest={() => setUploadKind("校徽")}
              onCss={() => setCssOpen(true)}
              onTypes={() => setModal("type")}
            >
              <PreviewZoom
                value={zoom}
                onChange={(value) => {
                  setAutoZoom(false);
                  setZoom(value);
                }}
                onFit={() => setAutoZoom(true)}
              />
            </SourceToolbar>
            {preview && (
              <div className="preview-banner" role="status">
                <span>
                  <b>{preview.kind === "agent" ? "排版预览" : "插入预览"}</b>{" "}
                  {preview.label}
                  {preview.kind === "agent"
                    ? "。这是助手改完的效果，确认后才写进简历。"
                    : "。单击固定预览，双击卡片直接加入。"}
                </span>
                <button onClick={confirmPreview}>
                  {preview.kind === "agent" ? "接受" : "确认应用"}
                </button>
                <button onClick={cancelPreview}>
                  {preview.kind === "agent" ? "不接受" : "取消"}
                </button>
              </div>
            )}
            <div
              ref={workspace}
              onMouseMove={(e) => {
                const row = (e.target as HTMLElement).closest<HTMLElement>(
                  "[data-line]",
                );
                setHoverGroup(row ? sectionStart(row.dataset.line!) : "");
              }}
              onMouseLeave={() => {
                setHoverGroup("");
                setSelected("");
              }}
              onScroll={() => {
                if (!caretMark.current) return;
                hideCaretMark();
                window.clearTimeout(markTimer.current);
                markTimer.current = window.setTimeout(() => {
                  const mark = caretMark.current;
                  if (mark) showCaretMark(mark.id, mark.offset);
                }, 240);
              }}
              className="paper-workspace"
              onClick={(e) => {
                if (
                  !(e.target as Element).closest(
                    ".paper-row, .floating-picture",
                  )
                ) {
                  setSelected("");
                  setArmed("");
                  setPicSelection("");
                  setHoverGroup("");
                  hideCaretMark();
                }
              }}
            >
              {(templateArt.failed || paperLayers.failed) && (
                <div className="art-error" role="alert">
                  装饰图层未能加载
                  <button
                    onClick={() =>
                      void prepareArtwork().catch(() =>
                        setNotice("图层仍未加载，请检查网络后重试。"),
                      )
                    }
                  >
                    重新加载
                  </button>
                </div>
              )}
              {Array.from(
                {
                  length: pageCount,
                },
                (_, page) => (
                  <div
                    className="page-frame"
                    key={page}
                    style={{
                      width: paperWidth * zoom,
                      height: paperHeight * zoom,
                    }}
                  >
                    <span className="page-caption">第 {page + 1} 页</span>
                    {renderPaper(page, zoom)}
                  </div>
                ),
              )}
            </div>
          </main>
          {agentOpen
            ? renderAgentSide()
            : libraryOpen && (
                <aside
                  className={`library-panel ${mobile === "library" ? "mobile-active" : ""}`}
                  style={{ width: rightWidth, minWidth: rightWidth }}
                >
                  <div className="library-heading">
                    <div className="library-heading-row">
                      <div className="library-title">
                        <h2>简历样式</h2>
                        <span
                          className="current-style"
                          title={
                            doc.templateStyle?.name || currentTemplate.name
                          }
                        >
                          <i
                            aria-hidden="true"
                            style={{
                              background:
                                doc.templateStyle?.slots.section?.color ||
                                doc.settings.accent,
                            }}
                          />
                          <span>
                            {doc.templateStyle?.name || currentTemplate.name}
                          </span>
                        </span>
                      </div>
                      <button
                        className="icon-button"
                        title="收起样式面板"
                        aria-label="收起样式面板"
                        onClick={() => setLibraryOpen(false)}
                      >
                        <PanelRight size={16} />
                      </button>
                    </div>
                  </div>
                  <div
                    className="library-tabs"
                    role="tablist"
                    aria-label="模板与内容"
                  >
                    <button
                      role="tab"
                      aria-selected={tab === "templates"}
                      onClick={() => setTab("templates")}
                    >
                      整套模板
                    </button>
                    <button
                      role="tab"
                      aria-selected={tab === "modules"}
                      onClick={() => setTab("modules")}
                    >
                      拼接内容
                    </button>
                  </div>
                  <div
                    className={
                      tab === "modules"
                        ? "library-scroll module-library"
                        : "library-scroll"
                    }
                  >
                    {tab === "templates" ? (
                      <>
                        {userTemplates.map((template) => (
                          <UserTemplateCard
                            key={template.id}
                            template={template}
                            selected={doc.templateStyle?.id === template.id}
                            onUse={() =>
                              historyUpdate(
                                applyUserTemplate(ref.current, template),
                              )
                            }
                            onEdit={() => openMaker(template)}
                            onDelete={() => {
                              try {
                                setUserTemplates(
                                  removeUserTemplate(
                                    template.id,
                                    template.updatedAt,
                                  ),
                                );
                              } catch (error) {
                                setNotice((error as Error).message);
                              }
                            }}
                          />
                        ))}
                        {visibleTemplates.map((t, index) => (
                          <button
                            className={`template-card ${doc.template === t.id && !doc.templateStyle ? "active" : ""}`}
                            key={t.id}
                            aria-label={"使用" + t.name + "模板"}
                            onClick={() =>
                              t.id === "blank"
                                ? createDoc("blank", "blank")
                                : historyUpdate(applyTemplate(doc, t.id))
                            }
                          >
                            <div
                              className={`mini-paper mini-${t.id}`}
                              style={
                                {
                                  "--mini-accent": t.color,
                                  aspectRatio:
                                    t.id === "blank"
                                      ? `${PAGE.width} / ${PAGE.height}`
                                      : `${STARTER_PAGE.width} / ${STARTER_PAGE.height}`,
                                } as CSSProperties
                              }
                            >
                              {t.id !== "blank" && (
                                <>
                                  <strong>炒肉多</strong>
                                  <small>
                                    123 4567 8910 | xxiaocr@gmail.com
                                  </small>
                                  {[
                                    "教育背景",
                                    "实习经历",
                                    "项目经历",
                                    "专业技能",
                                  ].map((s, i) => (
                                    <div key={s}>
                                      <b>{s}</b>
                                      <span />
                                      <span />
                                      <span className={i === 1 ? "long" : ""} />
                                    </div>
                                  ))}
                                </>
                              )}
                            </div>
                            <div className="template-name">
                              {t.name}
                              {doc.template === t.id && !doc.templateStyle && (
                                <Check size={15} />
                              )}
                            </div>
                            <div className="template-card-footer">
                              <p>{t.desc}</p>
                              <span
                                className="template-card-index"
                                aria-hidden="true"
                              >
                                {String(index + 1).padStart(2, "0")}
                              </span>
                            </div>
                          </button>
                        ))}
                        <button
                          className="custom-module"
                          onClick={() => {
                            historyUpdate(initialResume(doc.template));
                            setNotice("已载入当前模板示例，可撤销回到原稿。");
                          }}
                        >
                          {doc.template === "blank"
                            ? "清空当前白板"
                            : "载入当前模板示例"}
                        </button>
                      </>
                    ) : (
                      <>
                        <section className="module-group">
                          <h3>
                            <PanelTop size={15} aria-hidden="true" />
                            第一标题 · 表头
                          </h3>
                          {(
                            [
                              [
                                "center",
                                "姓名与联系方式居中",
                                "对称整齐，突出姓名",
                              ],
                              [
                                "left",
                                "姓名与联系方式左对齐",
                                "文字共用左边线，方便顺读",
                              ],
                            ] as const
                          ).map(([align, label, description]) => (
                            <button
                              key={align}
                              aria-pressed={
                                (doc.settings.headerAlign === "template"
                                  ? "center"
                                  : doc.settings.headerAlign) === align
                              }
                              onMouseEnter={() => previewHeader(align)}
                              onFocus={() => previewHeader(align)}
                              onMouseLeave={leavePreview}
                              onClick={() => {
                                pinnedPreview.current = false;
                                previewHeader(align);
                                pinnedPreview.current = true;
                                if (window.innerWidth <= 900)
                                  setMobile("preview");
                              }}
                              onDoubleClick={() => confirmHeader(align)}
                            >
                              <span>
                                <strong>{label}</strong>
                                <small>{description}</small>
                              </span>
                              {(doc.settings.headerAlign === "template"
                                ? "center"
                                : doc.settings.headerAlign) === align && (
                                <Check size={15} />
                              )}
                            </button>
                          ))}
                        </section>
                        <section className="module-group module-sections">
                          <h3>
                            <List size={15} aria-hidden="true" />
                            第二标题 · 板块
                          </h3>
                          <button
                            className="custom-section"
                            onMouseEnter={() =>
                              previewModule(
                                "自定义板块",
                                "填写你的补充经历。",
                                "自定义内容",
                              )
                            }
                            onFocus={() =>
                              previewModule(
                                "自定义板块",
                                "填写你的补充经历。",
                                "自定义内容",
                              )
                            }
                            onMouseLeave={leavePreview}
                            onClick={() => {
                              pinnedPreview.current = false;
                              previewModule(
                                "自定义板块",
                                "填写你的补充经历。",
                                "自定义内容",
                              );
                              pinnedPreview.current = true;
                              if (window.innerWidth <= 900)
                                setMobile("preview");
                            }}
                            onDoubleClick={() =>
                              confirmModule(
                                "自定义板块",
                                "填写你的补充经历。",
                                "自定义内容",
                              )
                            }
                            title="单击固定预览 · 双击加入"
                          >
                            <Plus size={18} />
                            添加自定义板块
                          </button>
                          {modules.map((module) => (
                            <section
                              className="module-variants"
                              key={module.name}
                            >
                              <h4>{module.name}</h4>
                              {module.variants.map((v) => (
                                <button
                                  key={v.name}
                                  onMouseEnter={() =>
                                    previewModule(module.name, v.body, v.name)
                                  }
                                  onFocus={() =>
                                    previewModule(module.name, v.body, v.name)
                                  }
                                  onMouseLeave={leavePreview}
                                  onClick={() => {
                                    pinnedPreview.current = false;
                                    previewModule(module.name, v.body, v.name);
                                    pinnedPreview.current = true;
                                    if (window.innerWidth <= 900)
                                      setMobile("preview");
                                  }}
                                  onDoubleClick={() =>
                                    confirmModule(module.name, v.body, v.name)
                                  }
                                  className={
                                    preview?.key === module.name + v.name
                                      ? "previewing"
                                      : ""
                                  }
                                  title="单击固定预览 · 双击加入"
                                >
                                  <span>
                                    <strong>{v.name}</strong>
                                    {v.description && (
                                      <small>{v.description}</small>
                                    )}
                                  </span>
                                  <Plus size={16} />
                                </button>
                              ))}
                            </section>
                          ))}
                        </section>
                        <button
                          className="custom-module module-maker-link"
                          type="button"
                          onClick={() => openMaker()}
                        >
                          自己设计模板 <ArrowUpRight size={14} />
                        </button>
                      </>
                    )}
                  </div>
                </aside>
              )}
        </div>
      )}
      {mode !== "free" && mode !== "maker" && (
        <nav className="mobile-nav">
          <button
            className={mobile === "editor" ? "active" : ""}
            onClick={() => {
              setEditorOpen(true);
              setMobile("editor");
            }}
          >
            <PanelLeft size={17} />
            编辑
          </button>
          <button
            className={mobile === "preview" ? "active" : ""}
            onClick={() => setMobile("preview")}
          >
            <FileText size={17} />
            简历
          </button>
          <button
            className={mobile === "library" ? "active" : ""}
            onClick={() => {
              if (!agentOpen) setLibraryOpen(true);
              setMobile("library");
            }}
          >
            <PanelRight size={17} />
            模板与内容
          </button>
        </nav>
      )}
      <div ref={markWord} className="caret-word" aria-hidden="true" />
      <div ref={markBar} className="caret-bar" aria-hidden="true" />
      <div ref={mdMarkRef} className="md-line-mark" aria-hidden="true" />
      {mode !== "maker" && (
        <SelectionTools
          lines={doc.lines}
          defaultColor={doc.settings.color}
          onRichChange={syncSimple}
          onOpenTypes={() => setModal("type")}
          onSource={(value, start, end, focus = true) => {
            if (value === toMarkdown(ref.current.lines)) return;
            let lines: Line[];
            try {
              lines = parseMarkdown(value, ref.current.lines);
            } catch (error) {
              setNotice((error as Error).message);
              return;
            }
            historyUpdate(
              {
                ...ref.current,
                lines,
              },
              "format",
            );
            requestAnimationFrame(() => {
              if (focus) mdRef.current?.focus();
              mdRef.current?.setSelectionRange(start, end);
            });
          }}
          onAlign={(ids, align) => {
            const current = ref.current;
            const selectedLines = new Set(ids);
            const lines = current.lines.map((line) =>
              selectedLines.has(line.id) && line.align !== align
                ? { ...line, align }
                : line,
            );
            if (lines.some((line, index) => line !== current.lines[index]))
              historyUpdate({ ...current, lines });
          }}
          onKind={(ids, kind) => {
            let order = 0;
            historyUpdate({
              ...ref.current,
              lines: ref.current.lines.map((l) =>
                ids.includes(l.id)
                  ? {
                      ...l,
                      kind,
                      ...(kind === "ordered" ? { order: ++order } : {}),
                    }
                  : l,
              ),
            });
          }}
          onColumns={(id, count) =>
            historyUpdate({
              ...ref.current,
              lines: ref.current.lines.map((l) =>
                l.id === id ? withColumns(l, count) : l,
              ),
            })
          }
        />
      )}
      {blockMenu && (
        <>
          <div
            className="block-menu-dismiss"
            onPointerDown={() => setBlockMenu(null)}
          />
          <div
            className="block-menu"
            role="menu"
            aria-label="添加内容菜单"
            style={{ left: blockMenu.x, top: Math.max(90, blockMenu.y) }}
          >
            {paragraphOptions.map((p) => (
              <button
                key={p.kind}
                role="menuitem"
                onClick={() => chooseBlock(p.kind)}
              >
                {p.label}
              </button>
            ))}
            <button role="menuitem" onClick={() => chooseBlock("bullet")}>
              无序列表
            </button>
            <button role="menuitem" onClick={() => chooseBlock("ordered")}>
              有序列表
            </button>
            <button role="menuitem" onClick={() => chooseBlock("entry", 2)}>
              左右两栏
            </button>
            <button role="menuitem" onClick={() => chooseBlock("entry", 3)}>
              左 · 中 · 右三栏
            </button>
          </div>
        </>
      )}
      <div
        ref={measureRef}
        data-header-align={view.settings.headerAlign}
        className={`measure-host template-${view.template} ${view.templateStyle ? "has-template-art" : ""} ${view.templateStyle?.regions ? "has-region-template" : ""}`}
        aria-hidden="true"
        style={{
          ...resumeStyle,
          width: Math.max(
            1,
            paperWidth - view.settings.left - view.settings.right,
          ),
        }}
      />
      <input
        hidden
        ref={fileRef}
        type="file"
        accept=".json,.md,.txt"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          const request = ++importRequest.current;
          const target = ref.current,
            targetId = activeIdRef.current;
          try {
            if (file.size > 22000000)
              throw new Error("文件超过 22 MB，请选择较小的备份。");
            if (!/\.(json|md|txt)$/i.test(file.name))
              throw new Error("请选择 JSON、Markdown 或 TXT 文件。");
            const text = (await file.text()).replace(/^\uFEFF/, "");
            if (request !== importRequest.current) return;
            if (target !== ref.current || targetId !== activeIdRef.current)
              throw new Error("简历已切换或修改，已取消导入，请重新选择文件。");
            if (/\.json$/i.test(file.name)) {
              // 备份文件当成一份新简历，不覆盖当前这份
              importDoc(readResume(JSON.parse(text)));
            } else {
              historyUpdate({
                ...target,
                lines: parseMarkdown(text, target.lines),
              });
              setNotice("已导入正文，原来的内容可通过撤销恢复。");
            }
          } catch (error) {
            if (request === importRequest.current)
              setNotice(
                error instanceof SyntaxError
                  ? "无法读取这份备份，请选择完整的 JSON 文件。当前简历未改变。"
                  : error instanceof DOMException || error instanceof TypeError
                    ? "文件无法读取，请检查文件是否完整。当前简历未改变。"
                    : (error as Error).message,
              );
          }
        }}
      />
      {pdf.review && (
        <ExportReview
          {...pdf.review}
          showDestinationTip={pdf.showTip}
          onClose={pdf.close}
          onRetry={() => void pdf.request()}
          onBackup={downloadBackup}
          onLocate={(issue) => {
            pdf.close();
            if (mode === "free") {
              const page = issue.lineId
                ? pages.findIndex((p) =>
                    p.some((piece) => piece.line.id === issue.lineId),
                  )
                : issue.page;
              freeApi.current?.showPage(Math.max(0, page ?? 0));
              return;
            }
            setMobile("preview");
            if (issue.lineId) setSelected(issue.lineId);
            requestAnimationFrame(() => {
              const selector = issue.lineId
                ? `[data-line="${CSS.escape(issue.lineId)}"]`
                : `[data-page="${Math.min(issue.page ?? 0, pages.length - 1)}"]`;
              workspace.current
                ?.querySelector(selector)
                ?.scrollIntoView({ block: "center", behavior: "smooth" });
            });
          }}
          onContinue={pdf.proceed}
        />
      )}
      {uploadKind && (
        <ImageUploadDialog
          kind={uploadKind}
          current={doc.pictures.find((p) => p.label.includes(uploadKind))?.src}
          onClose={() => setUploadKind(null)}
          onConfirm={(src) => {
            const current = ref.current,
              picture = current.pictures.find((p) =>
                p.label.includes(uploadKind),
              );
            if (!picture && current.pictures.length >= 10)
              throw new Error("一份简历最多放置 10 张图片。");
            historyUpdate({
              ...current,
              pictures: picture
                ? current.pictures.map((p) =>
                    p.id === picture.id ? { ...p, src } : p,
                  )
                : [
                    ...current.pictures,
                    {
                      id: uid(),
                      label: uploadKind,
                      src,
                      page: 0,
                      x:
                        uploadKind === "证件照"
                          ? Math.max(
                              0,
                              paperWidth - current.settings.right - 72,
                            )
                          : current.settings.left,
                      y: 20,
                      w: uploadKind === "证件照" ? 72 : 60,
                      h: uploadKind === "证件照" ? 96 : 60,
                    },
                  ],
            });
          }}
        />
      )}
      {tourOpen && (
        <ProductTour
          back={() => setTourOpen(false)}
          onClose={() => setTourOpen(false)}
        />
      )}
      {modal && (
        <div
          className={`modal-backdrop ${modal === "type" ? "type-backdrop" : ""}`}
          onClick={() => setModal(null)}
        >
          <section
            className={`modal ${modal === "type" ? "type-panel" : ""}`}
            style={
              modal === "type"
                ? {
                    left: Math.min(
                      panelPosition.x,
                      Math.max(
                        0,
                        window.innerWidth -
                          Math.min(390, window.innerWidth - 24) -
                          16,
                      ),
                    ),
                    top: Math.min(
                      panelPosition.y,
                      Math.max(0, window.innerHeight - 100),
                    ),
                  }
                : undefined
            }
            role="dialog"
            aria-modal="true"
            aria-label={modal === "type" ? "间距与字号" : "使用帮助"}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="modal-heading"
              onPointerDown={modal === "type" ? dragPanel : undefined}
            >
              <div>
                <h2>{modal === "type" ? "间距与字号" : "这个网站怎么用"}</h2>
              </div>
              <button
                autoFocus
                aria-label="关闭窗口"
                onClick={() => setModal(null)}
              >
                <X size={20} />
              </button>
            </div>
            {modal === "type" ? (
              <>
                <div className="type-grid">
                  <span>内容类型</span>
                  <span>上间距</span>
                  <span>下间距</span>
                  <span>字号</span>
                  {typePanelRows.map(({ kind: k, label }) => (
                    <div className="type-row" key={k}>
                      <strong>{label}</strong>
                      {(["before", "after", "size"] as const).map((field) => (
                        <NumericInput
                          key={field}
                          label={`${label}${field === "before" ? "上间距" : field === "after" ? "下间距" : "字号"}`}
                          value={doc.settings.types[k][field]}
                          min={field === "size" ? 1 : 0}
                          max={field === "size" ? 300 : 40}
                          step={field === "size" ? 0.5 : 1}
                          onChange={(n) =>
                            settings({
                              types: {
                                ...doc.settings.types,
                                [k]: { ...doc.settings.types[k], [field]: n },
                              },
                            })
                          }
                        />
                      ))}
                    </div>
                  ))}
                </div>
                <div className="page-settings">
                  <NumberField
                    label="行距倍数"
                    value={doc.settings.lineHeight}
                    min={1.1}
                    max={2.2}
                    step={0.05}
                    onChange={(n) => settings({ lineHeight: n })}
                  />
                  {(["top", "bottom", "left", "right"] as const).map(
                    (key, i) => (
                      <NumberField
                        key={key}
                        label={
                          ["上页边距", "下页边距", "左页边距", "右页边距"][i]
                        }
                        value={doc.settings[key]}
                        min={12}
                        onChange={(n) => settings({ [key]: n })}
                      />
                    ),
                  )}
                  <label className="number-label">
                    <span>字体</span>{" "}
                    <ResumeFontSelect picker={fontPicker} label="简历字体" />
                  </label>
                </div>
                <button className="primary" onClick={() => setModal(null)}>
                  完成调整
                </button>
              </>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}
