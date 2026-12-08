import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CSSProperties, ReactNode, RefObject } from "react";
import { Save, Plus } from "lucide-react";
import FreeStudio from "./FreeStudio";
import type { FreeStudioApi } from "./FreeStudio";
import {
  PAGE,
  defaultSettings,
  parseMarkdown,
  paginate,
  readResume,
} from "./flow";
import type { Line, Resume, Piece, Settings } from "./flow";
import {
  blankFreePage,
  sourceContentStyle,
  sourceFrameStyle,
} from "./freeform";
import type { FreeDocument } from "./freeform";
import { lineHtml, rowStyle } from "./render";
import { resumeFonts, useResumeFont } from "./resumeFonts";
import { rowMeasurements } from "./paperLayout";
import { lineDesignResolver } from "./templateStyle";
import type { TemplateStyle } from "./templateStyle";
import { buildTemplateArt } from "./templateArt";
import { setSvgContent } from "./scenePreview";
import type { WorkshopArt } from "./scenePreview";
import { TemplateDecorations, templateZones } from "./TemplateDecorations";
import type { TemplateZone } from "./TemplateDecorations";
import {
  MAKER_DRAFT_KEY,
  newTemplateId,
  saveUserTemplate,
} from "./templateLibrary";
import type { UserTemplate } from "./templateLibrary";
import { ToolbarColors, ToolbarFont, useFontPicker } from "./ToolbarAppearance";
import { NumericInput } from "./interaction";
import "./template-maker.css";

const sample =
  "# 示例姓名\n手机号码 | 邮箱地址 | 个人主页\n## 教育背景\n### 学校名称 | 专业与学位 | 2021.09 — 2025.06\n荣誉：国家奖学金、大学英语六级。\n## 工作经历\n### 公司名称 | 岗位名称 | 2024.07 — 至今\n负责业务模块开发与团队协作，完成需求分析、功能实现与上线交付。\n- 优化业务流程，解决实际使用中的问题。\n- 完善测试与监控，持续改进交付质量。\n## 项目经历\n### 项目名称 | 核心开发者 | 2024.01 — 2024.06\n- 负责核心功能设计、开发与验证。\n- 结合使用反馈，持续优化功能体验。\n## 专业技能\n- 熟悉相关开发工具与工作方法。\n- 具备良好的沟通与协作能力。";
const defaultAreas = { header: 84, section: 30 };
type Frames = Partial<Record<TemplateZone["role"], TemplateZone>>;
type MakerSnapshot = {
  doc: Resume;
  areas: typeof defaultAreas;
  frames?: Frames;
};

function previewLines(source: readonly Line[], sample: Line[]) {
  const titles = source.filter((line) => line.kind === "section");
  if (!titles.length) return sample;
  const firstSection = sample.findIndex((line) => line.kind === "section");
  const examples = new Map<string, Line[]>();
  let body: Line[] = [];
  for (const line of sample.slice(firstSection)) {
    if (line.kind === "section") {
      body = [];
      examples.set(line.text, body);
    } else body.push(line);
  }
  return [
    ...sample.slice(0, firstSection),
    ...titles.flatMap((title) => {
      const exampleTitle = title.text === "实习经历" ? "工作经历" : title.text;
      const example = examples.get(exampleTitle);
      return [
        title,
        ...(example || [{ kind: "bullet", text: "示例内容" } as const]).map(
          (line, index) => ({
            ...line,
            id: `maker-example-${title.id}-${index}`,
          }),
        ),
      ];
    }),
  ];
}
function initialDraft(editing?: UserTemplate) {
  let stored:
    | {
        doc: Resume;
        name: string;
        id: string;
        regions?: typeof defaultAreas;
        frames?: Frames;
      }
    | undefined;
  if (!editing)
    try {
      stored =
        JSON.parse(localStorage.getItem(MAKER_DRAFT_KEY) || "null") ||
        undefined;
    } catch {}
  let doc: Resume;
  try {
    doc = editing
      ? structuredClone(editing.draft)
      : stored?.doc
        ? readResume(stored.doc)
        : {
            version: 2,
            name: "我的模板",
            template: "blue",
            lines: [],
            pictures: [],
            settings: {
              ...defaultSettings(),
              accent: "#000000",
              color: "#000000",
              top: 30,
              bottom: 30,
              left: 42,
              right: 42,
            },
            freeform: {
              version: 1,
              base: "flow",
              source: "",
              sourceDesign: {},
              pages: [blankFreePage()],
            },
          };
  } catch {
    stored = undefined;
    return initialDraftFresh();
  }
  doc.lines = parseMarkdown(sample);
  doc.pictures = [];
  doc.template = "blue";
  delete doc.templateStyle;
  doc.settings.customCss = "";
  doc.freeform = {
    version: 1,
    base: "flow",
    source: "",
    sourceDesign: {},
    pages: [
      {
        ...(doc.freeform?.pages[0] || blankFreePage()),
        ...PAGE,
        background: "#ffffff",
      },
    ],
  };
  doc.freeform.pages[0].canvas.objects =
    doc.freeform.pages[0].canvas.objects.map((o) => ({
      ...o,
      templateRole:
        o.templateRole === "header" || o.templateRole === "page"
          ? "header"
          : "section",
    }));
  const savedFrames: Frames | undefined = editing
    ? {
        header: editing.headerFrame && {
          ...editing.headerFrame,
          role: "header",
        },
        section: { ...editing.sectionFrame, role: "section" },
      }
    : stored?.frames;
  return {
    doc,
    name: editing?.name || stored?.name || "我的模板",
    id: editing?.id || stored?.id || newTemplateId(),
    regions: editing?.regions || stored?.regions || defaultAreas,
    frames: savedFrames,
  };
}
function initialDraftFresh() {
  return {
    doc: {
      version: 2,
      name: "我的模板",
      template: "blue",
      lines: parseMarkdown(sample),
      pictures: [],
      settings: {
        ...defaultSettings(),
        accent: "#000000",
        color: "#000000",
        top: 30,
        bottom: 30,
        left: 42,
        right: 42,
      },
      freeform: {
        version: 1,
        base: "flow",
        source: "",
        sourceDesign: {},
        pages: [blankFreePage()],
      },
    } as Resume,
    name: "我的模板",
    id: newTemplateId(),
    regions: defaultAreas,
    frames: undefined,
  };
}
export function TemplateMaker({
  sourceLines,
  editing,
  modeTabs,
  apiRef,
  onSaved,
  onNotice,
  zoom,
  onZoom,
  fit,
  onFitZoom,
  onFit,
  leftOpen,
  rightOpen,
  onCloseLeft,
  onCloseRight,
  onOpenLeft,
  onOpenRight,
  onResizeLeft,
  onNudgeLeft,
}: {
  sourceLines: readonly Line[];
  editing?: UserTemplate;
  modeTabs: ReactNode;
  apiRef: RefObject<FreeStudioApi | null>;
  onSaved: (templates: UserTemplate[]) => void;
  onNotice: (message: string) => void;
  zoom: number;
  onZoom: (zoom: number) => void;
  fit: boolean;
  onFitZoom: (zoom: number) => void;
  onFit: () => void;
  leftOpen: boolean;
  rightOpen: boolean;
  onCloseLeft: () => void;
  onCloseRight: () => void;
  onOpenLeft: () => void;
  onOpenRight: () => void;
  onResizeLeft: (event: React.PointerEvent) => void;
  onNudgeLeft: (delta: number) => void;
}) {
  const [initial] = useState(() => initialDraft(editing));
  const [doc, setDoc] = useState(initial.doc),
    [name, setName] = useState(initial.name),
    [id, setId] = useState(initial.id),
    [areas, setAreas] = useState(initial.regions);
  const [pages, setPages] = useState<Piece[][]>([[]]),
    [saving, setSaving] = useState(false);
  const fontVersion = useResumeFont(doc.settings.font);
  const [scope, setScope] = useState<TemplateZone["role"]>("section");
  const [visibleArt, setVisibleArt] = useState({
    header: false,
    section: false,
    overflowing: false,
  });
  const artId = useId();
  const headerArt = useRef<SVGGElement>(null),
    sectionArt = useRef<SVGGElement>(null);
  const reflectArt = (art: WorkshopArt, overflowing: boolean) => {
    setSvgContent(headerArt.current, art.header);
    setSvgContent(sectionArt.current, art.section);
    const header = !!art.header;
    const section = !!art.section;
    setVisibleArt((old) =>
      old.header === header &&
      old.section === section &&
      old.overflowing === overflowing
        ? old
        : { header, section, overflowing },
    );
  };
  const current = useRef({ doc, name, id, areas });
  current.current = { doc, name, id, areas };
  const saved = useRef(false),
    savingNow = useRef(false),
    measureHost = useRef<HTMLDivElement>(null),
    frames = useRef(initial.frames);
  const [measurements] = useState(rowMeasurements);
  const lines = useMemo(
    () => previewLines(sourceLines, doc.lines),
    [sourceLines, doc.lines],
  );
  const history = useRef<{ past: MakerSnapshot[]; future: MakerSnapshot[] }>({
    past: [],
    future: [],
  });
  const snapshot = (): MakerSnapshot => ({
    doc: current.current.doc,
    areas: current.current.areas,
    frames: frames.current,
  });
  const checkpoint = () => {
    const { past } = history.current;
    past.push(snapshot());
    if (past.length > 30) past.shift();
    history.current.future = [];
  };
  const update = (next: Resume) => {
    if (saved.current || next === current.current.doc) return;
    if (
      next.lines === current.current.doc.lines &&
      next.settings === current.current.doc.settings &&
      JSON.stringify(next.freeform, (key, value) =>
        key === "templateBounds" ? undefined : value,
      ) ===
        JSON.stringify(current.current.doc.freeform, (key, value) =>
          key === "templateBounds" ? undefined : value,
        )
    )
      return;
    checkpoint();
    current.current.doc = next;
    setDoc(next);
  };
  const patch = (patch: Partial<Settings>) => {
    apiRef.current?.flush();
    update({
      ...current.current.doc,
      settings: { ...current.current.doc.settings, ...patch },
    });
  };
  const fontPicker = useFontPicker({
    scope: id,
    value: doc.settings.font,
    getText: () => lines.map((line) => line.text).join("\n"),
    onNotice,
    onChange: (font) => patch({ font }),
  });
  const slots = useMemo<TemplateStyle["slots"]>(
    () => ({
      name: {
        fontSize: doc.settings.types.name.size,
        fontFamily: resumeFonts[doc.settings.font].stack.replaceAll('"', ""),
        color: doc.settings.color,
        lineHeight: doc.settings.lineHeight,
      },
      contact: {
        fontSize: Math.round(doc.settings.types.name.size * 0.55 * 10) / 10,
        fontFamily: resumeFonts[doc.settings.font].stack.replaceAll('"', ""),
        color: doc.settings.color,
        lineHeight: doc.settings.lineHeight,
      },
      section: {
        fontSize: doc.settings.types.section.size,
        fontFamily: resumeFonts[doc.settings.font].stack.replaceAll('"', ""),
        color: doc.settings.accent,
        lineHeight: doc.settings.lineHeight,
      },
    }),
    [doc.settings],
  );
  const designFor = useMemo(
    () =>
      lineDesignResolver({
        lines,
        settings: doc.settings,
        templateStyle: { regions: areas, slots },
      }),
    [lines, doc.settings, areas, slots],
  );
  const paperStyle = {
    fontFamily: resumeFonts.sans.stack,
    color: "#000000",
    "--ink": "#000000",
    "--accent": doc.settings.accent,
    "--header-align": "center",
  } as CSSProperties;
  useLayoutEffect(() => {
    const parent = measureHost.current;
    if (!parent) return;
    const node =
      (parent.firstElementChild as HTMLDivElement | null) ||
      parent.appendChild(document.createElement("div"));
    measurements.prepare([doc.settings, designFor, fontVersion]);
    setPages(
      paginate(
        lines,
        PAGE.height - doc.settings.top - doc.settings.bottom,
        (line, text, continued) =>
          measurements.measure(
            node,
            doc.settings,
            "blue",
            false,
            line,
            text,
            continued,
            designFor(line),
          ),
      ),
    );
  }, [doc.settings, lines, designFor, fontVersion, measurements]);
  const pageZones = useMemo(
    () =>
      pages.map((pieces) =>
        templateZones(pieces, doc.settings, PAGE.width, designFor),
      ),
    [pages, doc.settings, designFor],
  );
  const zones = pageZones[0];
  const header = zones.find((z) => z.role === "header"),
    section = zones.find((z) => z.role === "section");
  useLayoutEffect(() => {
    if (!header || !section) return;
    const previous = frames.current;
    frames.current = { header, section };
    if (!previous) return;
    const freeform = current.current.doc.freeform!;
    const page = freeform.pages[0];
    const objects = page.canvas.objects;
    let changed = false;
    const moved = objects.map((o) => {
      const role = o.templateRole === "header" ? "header" : "section",
        before = previous[role],
        after = role === "header" ? header : section;
      if (!before) return o;
      const dx = after.x - before.x,
        dy = after.y - before.y;
      if (Math.abs(dx) + Math.abs(dy) < 0.01) return o;
      changed = true;
      return {
        ...o,
        left: Number(o.left || 0) + dx,
        top: Number(o.top || 0) + dy,
        ...(o.templateBounds
          ? {
              templateBounds: {
                ...(o.templateBounds as object),
                left: Number((o.templateBounds as { left: number }).left) + dx,
                top: Number((o.templateBounds as { top: number }).top) + dy,
              },
            }
          : {}),
      };
    });
    if (changed) {
      current.current.doc = {
        ...current.current.doc,
        freeform: {
          ...freeform,
          pages: [{ ...page, canvas: { ...page.canvas, objects: moved } }],
        },
      };
      setDoc(current.current.doc);
    }
  }, [
    header?.x,
    header?.y,
    header?.width,
    header?.height,
    section?.x,
    section?.y,
    section?.width,
    section?.height,
  ]);
  const persist = () => {
    if (saved.current) return;
    try {
      localStorage.setItem(
        MAKER_DRAFT_KEY,
        JSON.stringify({
          ...current.current,
          regions: current.current.areas,
          frames: frames.current,
        }),
      );
    } catch {
      onNotice("模板草稿未能保存，请减少图片大小后重试。");
    }
  };
  useEffect(() => {
    const timer = setTimeout(persist, 250);
    return () => clearTimeout(timer);
  }, [doc, name, id, areas]);
  useEffect(() => () => persist(), []);
  const travel = (back: boolean) => {
    const from = back ? history.current.past : history.current.future,
      to = back ? history.current.future : history.current.past,
      next = from.pop();
    if (next) {
      to.push(snapshot());
      frames.current = next.frames;
      current.current.doc = next.doc;
      current.current.areas = next.areas;
      setAreas(next.areas);
      setDoc(next.doc);
    }
  };
  const save = async () => {
    if (savingNow.current) return;
    savingNow.current = true;
    setSaving(true);
    try {
      apiRef.current?.flush();
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      const currentFrame = frames.current;
      if (!currentFrame?.header || !currentFrame.section)
        throw new Error("画布还未准备好，请稍后再保存。");
      const draft = current.current.doc;
      const value: UserTemplate = {
        version: 1,
        id: current.current.id,
        name: current.current.name.trim() || "我的模板",
        regions: current.current.areas,
        headerFrame: currentFrame.header,
        sectionFrame: currentFrame.section,
        slots,
        drawings: draft.freeform!,
        settings: draft.settings,
        draft,
        updatedAt: Date.now(),
      };
      await buildTemplateArt(value);
      const items = saveUserTemplate(value);
      saved.current = true;
      localStorage.removeItem(MAKER_DRAFT_KEY);
      onSaved(items);
    } catch (err) {
      onNotice(
        err instanceof DOMException && err.name === "QuotaExceededError"
          ? "本机空间不足，请减少图片大小后重试。"
          : (err as Error).message,
      );
    } finally {
      savingNow.current = false;
      setSaving(false);
    }
  };
  const controls = (
    <section className="maker-save-controls">
      <div className="maker-save-line">
        <input
          aria-label="模板名称"
          maxLength={60}
          value={name}
          onChange={(e) => {
            saved.current = false;
            setName(e.target.value);
          }}
        />
        <button
          className="primary"
          disabled={saving || !!fontPicker.pending || !header || !section}
          onClick={() => void save()}
        >
          <Save size={15} />
          {saving ? "保存中…" : "保存模板"}
        </button>
      </div>
      <fieldset className="maker-scope">
        <legend>绘制区域</legend>
        <div>
          {(["section", "header"] as const).map((role) => (
            <button
              key={role}
              type="button"
              aria-pressed={scope === role}
              onClick={() => setScope(role)}
            >
              {role === "header" ? "个人信息" : "板块标题"}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="maker-area-controls">
        {(
          [
            ["header", "个人信息区高度"],
            ["section", "板块标题区高度"],
          ] as const
        ).map(([key, label]) => (
          <label key={key}>
            {label}
            <NumericInput
              label={label}
              min={12}
              max={300}
              value={areas[key]}
              onChange={(n) => {
                apiRef.current?.flush();
                saved.current = false;
                if (current.current.areas[key] === n) return;
                checkpoint();
                current.current.areas = { ...current.current.areas, [key]: n };
                setAreas(current.current.areas);
              }}
            />
          </label>
        ))}
        {(
          [
            ["name", "个人信息字号"],
            ["section", "板块标题字号"],
          ] as const
        ).map(([key, label]) => (
          <label key={key}>
            {label}
            <NumericInput
              label={label}
              min={1}
              max={100}
              value={doc.settings.types[key].size}
              onChange={(size) =>
                patch({
                  types: {
                    ...doc.settings.types,
                    [key]: { ...doc.settings.types[key], size },
                  },
                })
              }
            />
          </label>
        ))}
      </div>
      {visibleArt.overflowing && (
        <small className="maker-overflow-note" role="status">
          有元素超出设计区，仍可保存
        </small>
      )}
      <button
        className="maker-new"
        onClick={() => {
          apiRef.current?.flush();
          const next = initialDraftFresh();
          frames.current = undefined;
          history.current = { past: [], future: [] };
          saved.current = false;
          current.current = {
            doc: next.doc,
            name: next.name,
            id: next.id,
            areas: next.regions,
          };
          setId(next.id);
          setName(next.name);
          setScope("section");
          setAreas(next.regions);
          setDoc(next.doc);
        }}
      >
        <Plus size={14} />
        新建模板
      </button>
    </section>
  );
  const toolbar = (
    <>
      <i aria-hidden="true" />
      <div className="toolbar-appearance">
        <ToolbarColors
          value={doc.settings}
          defaultAccent="#000000"
          defaultColor="#000000"
          onChange={patch}
        />
        <ToolbarFont picker={fontPicker} label="模板字体" />
      </div>
    </>
  );
  const renderPaper = (page: number, scale = 1) => {
    const paperZones = pageZones[page];
    const mask = `${artId}-mask-${page}`;
    return (
      <article
        className="resume-paper template-blue has-template-art has-region-template maker-paper"
        inert
        data-page={page}
        style={{
          ...paperStyle,
          ...PAGE,
          transform: scale === 1 ? undefined : `scale(${scale})`,
          padding: `${doc.settings.top}px ${doc.settings.right}px ${doc.settings.bottom}px ${doc.settings.left}px`,
        }}
      >
        <TemplateDecorations
          zones={paperZones}
          preview={{
            id: artId,
            frames: { header, section },
            visible: visibleArt,
          }}
          editing={page === 0}
        />
        {pages[page].map((piece) => (
          <div
            className="paper-row"
            key={piece.line.id + piece.start}
            style={sourceFrameStyle(designFor(piece.line))}
          >
            <div
              className={`flow-row row-${piece.line.kind} ${piece.line.kind === "name" || piece.line.text.startsWith("手机") ? "row-header" : ""}`}
              style={{
                ...rowStyle(piece.line, doc.settings, piece.continued),
                ...sourceContentStyle(designFor(piece.line)),
              }}
              dangerouslySetInnerHTML={{
                __html: lineHtml(
                  piece.line,
                  piece.line.text.slice(piece.start, piece.end),
                ),
              }}
            />
          </div>
        ))}
        <svg
          className="maker-zone-guides"
          width={PAGE.width}
          height={PAGE.height}
          aria-hidden
        >
          <defs>
            <mask id={mask}>
              <rect width={PAGE.width} height={PAGE.height} fill="white" />
              {paperZones.map((zone, i) => (
                <rect
                  key={i}
                  x={zone.x}
                  y={zone.y}
                  width={zone.width}
                  height={zone.height}
                  fill="black"
                />
              ))}
            </mask>
          </defs>
          <rect
            width={PAGE.width}
            height={PAGE.height}
            fill="#000000"
            opacity=".26"
            mask={`url(#${mask})`}
          />
          {paperZones.map((zone, i) => (
            <rect
              key={i}
              className="maker-zone-outline"
              data-scope={
                page === 0 &&
                zone.role === scope &&
                (zone === header || zone === section)
                  ? "active"
                  : undefined
              }
              x={zone.x}
              y={zone.y}
              width={zone.width}
              height={zone.height}
            />
          ))}
        </svg>
      </article>
    );
  };
  return (
    <div className="template-maker region-workshop">
      <svg className="maker-art-source" width="0" height="0" aria-hidden="true">
        <defs>
          <g ref={headerArt} id={`${artId}-header`} />
          <g ref={sectionArt} id={`${artId}-section`} />
        </defs>
      </svg>
      <FreeStudio
        key={id}
        doc={doc}
        apiRef={apiRef}
        onChange={(freeform: FreeDocument) =>
          update({ ...current.current.doc, freeform })
        }
        onMode={() => {}}
        onNotice={onNotice}
        workshop
        modeTabs={modeTabs}
        propertiesAddon={controls}
        toolbarAddon={toolbar}
        renderPaper={renderPaper}
        sourcePageCount={1}
        workshopPreview={{
          scope,
          frames: { header, section },
          pageCount: pages.length,
          onArt: reflectArt,
          onPoint: (x, y) => {
            const hit = zones.find(
              (zone) =>
                x >= zone.x &&
                x <= zone.x + zone.width &&
                y >= zone.y &&
                y <= zone.y + zone.height,
            );
            if (!hit) return;
            setScope(hit.role);
            return {
              role: hit.role,
              offsetY:
                hit.role === "section" ? hit.y - (section?.y ?? hit.y) : 0,
            };
          },
        }}
        leftOpen={leftOpen}
        rightOpen={rightOpen}
        onCloseLeft={onCloseLeft}
        onCloseRight={onCloseRight}
        onOpenLeft={onOpenLeft}
        onOpenRight={onOpenRight}
        previewZoom={zoom}
        fitPreview={fit}
        onFitZoom={onFitZoom}
        onFitPreview={onFit}
        onZoomChange={onZoom}
        onResizeLeft={onResizeLeft}
        onNudgeLeft={onNudgeLeft}
        onUndo={() => travel(true)}
        onRedo={() => travel(false)}
        canUndo={!!history.current.past.length}
        canRedo={!!history.current.future.length}
      />
      <div
        ref={measureHost}
        className="measure-host template-blue has-template-art"
        aria-hidden
        style={{
          ...paperStyle,
          width: PAGE.width - doc.settings.left - doc.settings.right,
        }}
      />
    </div>
  );
}
