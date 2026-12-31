import { watchDraft } from "./draftEvents";
import { withWriteLock } from "./storageLock";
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
import type { FreeDocument, SourceDesign } from "./freeform";
import { lineHtml, rowStyle } from "./render";
import { resumeFonts, useResumeFont } from "./resumeFonts";
import { rowMeasurements } from "./paperLayout";
import { lineDesignResolver } from "./templateStyle";
import { buildTemplateArt } from "./templateArt";
import { setSvgContent } from "./scenePreview";
import type { WorkshopArt } from "./scenePreview";
import { TemplateDecorations, templateZones } from "./TemplateDecorations";
import type { TemplateZone } from "./TemplateDecorations";
import {
  draftKey,
  TEMPLATES_KEY,
  newTemplateId,
  readPreviewLabels,
  saveUserTemplate,
  TemplateConflictError,
} from "./templateLibrary";
import type { UserTemplate } from "./templateLibrary";
import { ToolbarColors, ToolbarFont, useFontPicker } from "./ToolbarAppearance";
import { NumericInput } from "./interaction";
import "./template-maker.css";

const sample =
  "# 示例姓名\n手机号码 | 邮箱地址 | 个人主页\n## 教育背景\n### 学校名称 | 专业与学位 | 2021.09 — 2025.06\n荣誉：国家奖学金、大学英语六级。\n## 工作经历\n### 公司名称 | 岗位名称 | 2024.07 — 至今\n负责业务模块开发与团队协作，完成需求分析、功能实现与上线交付。\n- 优化业务流程，解决实际使用中的问题。\n- 完善测试与监控，持续改进交付质量。\n## 项目经历\n### 项目名称 | 核心开发者 | 2024.01 — 2024.06\n- 负责核心功能设计、开发与验证。\n- 结合使用反馈，持续优化功能体验。\n## 专业技能\n- 熟悉相关开发工具与工作方法。\n- 具备良好的沟通与协作能力。";
const sampleDocumentLines = () =>
  parseMarkdown(sample).map((line, index) => ({
    ...line,
    id: `template-example-${index}`,
  }));
const defaultAreas = { header: 84, section: 30 };
const editableSlots = ["name", "contact", "section"] as const;
type EditableSlot = (typeof editableSlots)[number];
const slotLabels: Record<EditableSlot, string> = {
  name: "姓名",
  contact: "联系方式",
  section: "板块标题",
};
function appearanceSlots(
  settings: Settings,
  design: FreeDocument["sourceDesign"],
) {
  const fontFamily = resumeFonts[settings.font].stack.replaceAll('"', "");
  const slot = (
    role: EditableSlot,
    fontSize: number,
    color: string,
  ): SourceDesign => ({
    fontSize,
    color,
    lineHeight: settings.lineHeight,
    ...design?.[role],
    fontFamily,
  });
  return {
    name: slot("name", settings.types.name.size, settings.color),
    contact: slot(
      "contact",
      Math.round(settings.types.name.size * 5.5) / 10,
      settings.color,
    ),
    section: slot("section", settings.types.section.size, settings.accent),
  };
}
type Frames = Partial<Record<TemplateZone["role"], TemplateZone>>;
type MakerSnapshot = {
  doc: Resume;
  areas: typeof defaultAreas;
  labels: Record<string, string>;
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
  try {
    const raw = localStorage.getItem(draftKey(editing?.id));
    return { ...readDraft(editing, raw), raw };
  } catch {
    // Never allow an empty fallback to replace an unreadable draft.
    return { ...readDraft(editing, null), raw: undefined };
  }
}
function readDraft(editing: UserTemplate | undefined, raw: string | null) {
  let stored:
    | {
        doc: Resume;
        name: string;
        id: string;
        regions?: typeof defaultAreas;
        frames?: Frames;
        labels?: Record<string, string>;
        revision?: number;
      }
    | undefined;
  if (raw !== null) {
    stored = JSON.parse(raw);
    if (
      !stored?.doc ||
      typeof stored.name !== "string" ||
      typeof stored.id !== "string" ||
      (editing &&
        (stored.id !== editing.id || stored.revision !== editing.updatedAt))
    )
      throw new Error("模板草稿无法读取或版本已变化。");
  }
  let doc: Resume;
  if (stored) doc = readResume(stored.doc);
  else if (editing) doc = structuredClone(editing.draft);
  else return initialDraftFresh();
  doc.lines = sampleDocumentLines();
  doc.pictures = [];
  doc.template = "blue";
  delete doc.templateStyle;
  doc.settings.customCss = "";
  const stagedDesign = doc.freeform?.sourceDesign;
  const typography = Object.fromEntries(
    editableSlots.flatMap((role) => {
      const existing = stagedDesign?.[role];
      const saved = editing?.slots[role];
      if (existing) return [[role, existing]];
      if (!saved) return [];
      const { fontFamily: _font, ...style } = saved;
      return [[role, style]];
    }),
  );
  doc.freeform = {
    version: 1,
    base: "flow",
    source: "",
    sourceDesign: typography,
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
  const savedFrames: Frames | undefined =
    editing && !stored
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
    name: stored?.name || editing?.name || "我的模板",
    id: editing?.id || stored?.id || newTemplateId(),
    regions: stored?.regions || editing?.regions || defaultAreas,
    frames: savedFrames,
    labels: readPreviewLabels(stored?.labels || editing?.previewLabels),
  };
}
function initialDraftFresh() {
  return {
    doc: {
      version: 2,
      name: "我的模板",
      template: "blue",
      lines: sampleDocumentLines(),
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
    labels: {} as Record<string, string>,
  };
}
export function TemplateMaker({
  sourceLines,
  editing,
  modeTabs,
  canLeave,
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
  canLeave: RefObject<(() => boolean) | null>;
  apiRef: RefObject<FreeStudioApi | null>;
  onSaved: (templates: UserTemplate[], saved: UserTemplate) => void;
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
    [areas, setAreas] = useState(initial.regions),
    [labels, setLabels] = useState(initial.labels);
  const [selectedRow, setSelectedRow] = useState<string>();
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
  const current = useRef({ doc, name, id, areas, labels });
  current.current = { doc, name, id, areas, labels };
  const saved = useRef(false),
    mounted = useRef(true),
    savingNow = useRef(false),
    measureHost = useRef<HTMLDivElement>(null),
    frames = useRef(initial.frames);
  const [measurements] = useState(rowMeasurements);
  const sampleLines = useMemo(
    () => previewLines(sourceLines, doc.lines),
    [sourceLines, doc.lines],
  );
  const slotsByRow = useMemo(
    () =>
      new Map(
        sampleLines.flatMap((row, index): [string, EditableSlot][] => {
          if (row.kind === "name") return [[row.id, "name"]];
          if (index === 1) return [[row.id, "contact"]];
          if (row.kind === "section") return [[row.id, "section"]];
          return [];
        }),
      ),
    [sampleLines],
  );
  const lines = useMemo(
    () =>
      sampleLines.map((row) => {
        const role = slotsByRow.get(row.id);
        if (!role) return row;
        const label = labels[role === "section" ? row.id : role];
        return label === undefined ? row : { ...row, text: label };
      }),
    [sampleLines, slotsByRow, labels],
  );
  const selectedLine = selectedRow
    ? lines.find((row) => row.id === selectedRow)
    : undefined;
  const selectedSlot = selectedRow ? slotsByRow.get(selectedRow) : undefined;
  const pickRow = (id: string) => {
    const role = slotsByRow.get(id);
    if (!role) return;
    setScope(role === "section" ? "section" : "header");
    setSelectedRow(id);
  };
  const history = useRef<{ past: MakerSnapshot[]; future: MakerSnapshot[] }>({
    past: [],
    future: [],
  });
  const snapshot = (): MakerSnapshot => ({
    doc: current.current.doc,
    areas: current.current.areas,
    labels: current.current.labels,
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
  const slots = useMemo(
    () => appearanceSlots(doc.settings, doc.freeform?.sourceDesign),
    [doc.settings, doc.freeform?.sourceDesign],
  );
  const patchSlot = (role: EditableSlot, values: SourceDesign) => {
    const currentDoc = current.current.doc;
    const freeform = currentDoc.freeform!;
    update({
      ...currentDoc,
      freeform: {
        ...freeform,
        sourceDesign: {
          ...freeform.sourceDesign,
          [role]: { ...freeform.sourceDesign?.[role], ...values },
        },
      },
    });
  };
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
  const draftOwner = () =>
    editing?.id === current.current.id ? editing : undefined;
  const draftBase = useRef(initial.raw);
  const draftFailed = useRef(false);
  const [draftConflict, setDraftConflict] = useState(initial.raw === undefined);
  const lastPersisted = useRef({ ...current.current });
  const unchanged = () => {
    const previous = lastPersisted.current;
    const draft = current.current;
    return (
      previous.doc === draft.doc &&
      previous.areas === draft.areas &&
      previous.labels === draft.labels &&
      previous.name === draft.name &&
      previous.id === draft.id
    );
  };
  const persist = () => {
    if (saved.current) return;
    const draft = current.current;
    if (unchanged()) {
      draftFailed.current = false;
      return;
    }
    if (draftBase.current === undefined) {
      draftFailed.current = true;
      return;
    }
    try {
      const key = draftKey(draftOwner()?.id);
      const next = JSON.stringify({
        ...current.current,
        revision: draftOwner()?.updatedAt,
        regions: current.current.areas,
        frames: frames.current,
      });
      if (next === draftBase.current) {
        lastPersisted.current = { ...draft };
        draftFailed.current = false;
        return;
      }
      if (localStorage.getItem(key) !== draftBase.current) {
        if (!draftFailed.current)
          onNotice("其他窗口已更新草稿。请另存为新模板，保留两份修改。");
        draftFailed.current = true;
        setDraftConflict(true);
        return;
      }
      localStorage.setItem(key, next);
      draftBase.current = next;
      lastPersisted.current = { ...draft };
      draftFailed.current = false;
    } catch {
      draftFailed.current = true;
      onNotice("模板草稿未能保存，请检查本机空间或减少图片大小。");
    }
  };
  const queueDraft = () => {
    void withWriteLock(TEMPLATES_KEY, () => {
      if (!mounted.current || saved.current || unchanged()) return false;
      persist();
      if (draftFailed.current) return false;
    }).catch(() => {
      if (!mounted.current || saved.current) return;
      draftFailed.current = true;
      onNotice("模板草稿未能保存，请检查本机存储权限。");
    });
  };
  useEffect(() => {
    if (unchanged()) return;
    const timer = setTimeout(queueDraft, 250);
    return () => clearTimeout(timer);
  }, [doc, name, id, areas, labels]);
  useEffect(() => {
    mounted.current = true;
    if (initial.raw === undefined)
      onNotice("未能读取原模板草稿，已保留原数据。修改后请另存为新模板。");
    canLeave.current = () => {
      persist();
      return (
        !draftFailed.current ||
        saved.current ||
        window.confirm("最新模板修改尚未保存。离开会丢失这些修改，仍要离开吗？")
      );
    };
    const flushDraft = () => {
      apiRef.current?.flush();
      persist();
    };
    const unwatch = watchDraft(
      flushDraft,
      () => draftFailed.current && !saved.current,
      () => {
        apiRef.current?.flush();
        queueDraft();
      },
    );
    return () => {
      canLeave.current = null;
      mounted.current = false;
      unwatch();
      persist();
    };
  }, []);
  const travel = (back: boolean) => {
    const from = back ? history.current.past : history.current.future,
      to = back ? history.current.future : history.current.past,
      next = from.pop();
    if (next) {
      to.push(snapshot());
      frames.current = next.frames;
      current.current.doc = next.doc;
      current.current.areas = next.areas;
      current.current.labels = next.labels;
      setAreas(next.areas);
      setLabels(next.labels);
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
      if (!mounted.current) return;
      const currentFrame = frames.current;
      if (!currentFrame?.header || !currentFrame.section)
        throw new Error("画布还未准备好，请稍后再保存。");
      const pending = { ...current.current };
      const draft = pending.doc;
      const value: UserTemplate = {
        version: 1,
        id: pending.id,
        name: pending.name.trim() || "我的模板",
        regions: pending.areas,
        headerFrame: currentFrame.header,
        sectionFrame: currentFrame.section,
        slots: appearanceSlots(draft.settings, draft.freeform?.sourceDesign),
        previewLabels: pending.labels,
        drawings: draft.freeform!,
        settings: draft.settings,
        draft,
        updatedAt: Date.now(),
      };
      await buildTemplateArt(value);
      await withWriteLock(TEMPLATES_KEY, () => {
        if (!mounted.current) return;
        const latest = current.current;
        if (
          pending.id !== latest.id ||
          pending.doc !== latest.doc ||
          pending.name !== latest.name ||
          pending.areas !== latest.areas ||
          pending.labels !== latest.labels
        )
          throw new Error("模板已修改，请重新保存最新内容。");
        const owner = draftOwner();
        const key = draftKey(owner?.id);
        const changed = localStorage.getItem(key) !== draftBase.current;
        if (changed && !draftConflict) {
          draftFailed.current = true;
          setDraftConflict(true);
          throw new Error("其他窗口已更新草稿，请另存为新模板。");
        }
        if (draftConflict) value.id = newTemplateId();
        const items = saveUserTemplate(
          value,
          draftConflict ? null : (owner?.updatedAt ?? null),
        );
        saved.current = true;
        if (!draftConflict && localStorage.getItem(key) === draftBase.current)
          localStorage.removeItem(key);
        onSaved(items, items.find((item) => item.id === value.id)!);
      });
    } catch (err) {
      if (!mounted.current) return;
      if (err instanceof TemplateConflictError) {
        setDraftConflict(true);
        onNotice("模板已在其他页面修改或删除，请另存为新模板。");
        return;
      }
      onNotice(
        err instanceof DOMException && err.name === "QuotaExceededError"
          ? "本机空间不足，请减少图片大小后重试。"
          : err instanceof TypeError || err instanceof DOMException
            ? "模板未能保存，请检查网络和本机存储权限后重试。"
            : (err as Error).message,
      );
    } finally {
      savingNow.current = false;
      if (mounted.current) setSaving(false);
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
          {saving ? "保存中…" : draftConflict ? "另存为新模板" : "保存模板"}
        </button>
      </div>
      <fieldset className="maker-scope">
        <legend>绘制区域</legend>
        <div>
          {(["header", "section"] as const).map((role) => (
            <button
              key={role}
              type="button"
              aria-pressed={scope === role}
              onClick={() => {
                setScope(role);
                setSelectedRow(undefined);
              }}
            >
              {role === "header" ? "一级标题（表头）" : "二级标题（板块）"}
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
          persist();
          if (draftFailed.current || draftBase.current === undefined) {
            onNotice("当前草稿尚未安全保存，请先另存为新模板。");
            return;
          }
          let existing: string | null;
          try {
            existing = localStorage.getItem(draftKey());
          } catch {
            onNotice("无法检查已有模板草稿，请稍后重试。");
            return;
          }
          if (!draftOwner() && existing !== draftBase.current) {
            setDraftConflict(true);
            onNotice("其他窗口已更新草稿，请先另存为新模板。");
            return;
          }
          if (
            existing &&
            !window.confirm("新建会替换尚未发布的模板草稿。确认继续吗？")
          )
            return;
          draftBase.current = existing;
          setDraftConflict(false);
          const next = initialDraftFresh();
          frames.current = undefined;
          history.current = { past: [], future: [] };
          saved.current = false;
          current.current = {
            doc: next.doc,
            name: next.name,
            id: next.id,
            areas: next.regions,
            labels: next.labels,
          };
          setId(next.id);
          setName(next.name);
          setScope("section");
          setSelectedRow(undefined);
          setLabels(next.labels);
          setAreas(next.regions);
          setDoc(next.doc);
        }}
      >
        <Plus size={14} />
        新建模板
      </button>
    </section>
  );
  const inspector = selectedLine && selectedSlot && (
    <section
      className="maker-title-editor"
      aria-label={slotLabels[selectedSlot] + "样式"}
    >
      <h3>{slotLabels[selectedSlot]}样式</h3>
      <label>
        示例文字
        <input
          aria-label="模板示例文字"
          maxLength={240}
          value={selectedLine.text}
          onChange={(event) => {
            checkpoint();
            const key =
              selectedSlot === "section" ? selectedLine.id : selectedSlot;
            const next = {
              ...current.current.labels,
              [key]: event.target.value,
            };
            current.current.labels = next;
            setLabels(next);
          }}
        />
      </label>
      <div className="maker-area-controls">
        {(
          [
            ["fontSize", "字号", 1, 150, 0.5],
            ["lineHeight", "行高", 0.8, 4, 0.1],
            ["paddingTop", "上方留白", 0, 100, 1],
            ["paddingBottom", "下方留白", 0, 100, 1],
          ] as const
        ).map(([key, label, min, max, step]) => (
          <label key={key}>
            {label}
            <NumericInput
              label={label}
              min={min}
              max={max}
              step={step}
              value={
                slots[selectedSlot][key] ??
                (key === "paddingTop"
                  ? doc.settings.types[
                      selectedLine.kind === "blank" ? "text" : selectedLine.kind
                    ].before
                  : key === "paddingBottom"
                    ? doc.settings.types[
                        selectedLine.kind === "blank"
                          ? "text"
                          : selectedLine.kind
                      ].after
                    : 0)
              }
              onChange={(n) => patchSlot(selectedSlot, { [key]: n })}
            />
          </label>
        ))}
        <label>
          颜色
          <input
            type="color"
            aria-label="标题元素颜色"
            value={slots[selectedSlot].color || "#000000"}
            onChange={(event) =>
              patchSlot(selectedSlot, { color: event.target.value })
            }
          />
        </label>
      </div>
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
        {pages[page].map((piece) => {
          const line = piece.line;
          const slot = slotsByRow.get(line.id);
          return (
            <div
              className="paper-row"
              data-maker-row={slot ? line.id : undefined}
              data-selected={
                slot && selectedRow === line.id ? "true" : undefined
              }
              key={line.id + piece.start}
              style={sourceFrameStyle(designFor(line))}
            >
              <div
                className={`flow-row row-${line.kind} ${slot === "name" || slot === "contact" ? "row-header" : ""}`}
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
              {slot && (
                <button
                  className="maker-title-hit"
                  type="button"
                  aria-label={`编辑模板文字：${line.text || slotLabels[slot]}`}
                  aria-pressed={selectedRow === line.id}
                  onClick={() => {
                    pickRow(line.id);
                    if (!rightOpen) onOpenRight();
                  }}
                />
              )}
            </div>
          );
        })}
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
        propertiesAddon={
          <>
            {controls}
            {inspector}
          </>
        }
        toolbarAddon={toolbar}
        renderPaper={renderPaper}
        sourcePageCount={1}
        workshopPreview={{
          scope,
          frames: { header, section },
          pageCount: pages.length,
          onArt: reflectArt,
          activeRow: selectedRow,
          onRowPick: (id) => {
            pickRow(id);
            if (!rightOpen) onOpenRight();
          },
          onElementPick: () => setSelectedRow(undefined),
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
