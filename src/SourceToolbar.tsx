import { useId, useState } from "react";
import {
  Undo2,
  Redo2,
  ImagePlus,
  GraduationCap,
  Code2,
  SlidersHorizontal,
  AlignJustify,
  HelpCircle,
} from "lucide-react";
import { ToolbarStepper } from "./NumberField";
import { ToolbarColors, ToolbarFont } from "./ToolbarAppearance";
import type { Settings } from "./flow";
export function SourceToolbar({
  markdown,
  value,
  defaultAccent,
  canUndo,
  canRedo,
  onChange,
  onUndo,
  onRedo,
  onPhoto,
  onCrest,
  onCss,
  onTypes,
}: {
  markdown: boolean;
  value: Settings;
  defaultAccent: string;
  canUndo: boolean;
  canRedo: boolean;
  onChange: (patch: Partial<Settings>) => void;
  onUndo: () => void;
  onRedo: () => void;
  onPhoto: () => void;
  onCrest: () => void;
  onCss: () => void;
  onTypes: () => void;
}) {
  const [help, setHelp] = useState(false);
  const helpId = useId();
  const modeLabel = markdown ? "Markdown" : "简单编辑";
  return (
    <>
      <div
        className="format-toolbar source-toolbar"
        role="toolbar"
        aria-label="简历工具"
      >
        <div className="toolbar-group source-edit-actions">
          <button title="间距与字号" aria-label="间距与字号" onClick={onTypes}>
            <SlidersHorizontal size={17} />
          </button>
          <ToolbarColors
            value={value}
            defaultAccent={defaultAccent}
            defaultColor="#171717"
            onChange={onChange}
            showLabels={false}
          />
          <i aria-hidden="true" />
          <div className="toolbar-actions">
            <button
              title="撤销 Ctrl+Z"
              aria-label="撤销"
              disabled={!canUndo}
              onClick={onUndo}
            >
              <Undo2 size={17} />
            </button>
            <button
              title="重做 Ctrl+Shift+Z"
              aria-label="重做"
              disabled={!canRedo}
              onClick={onRedo}
            >
              <Redo2 size={17} />
            </button>
          </div>
          <i aria-hidden="true" />
          <div className="toolbar-media">
            <button
              title="上传证件照"
              aria-label="上传证件照"
              onClick={onPhoto}
            >
              <ImagePlus size={17} />
            </button>
            <button title="上传校徽" aria-label="上传校徽" onClick={onCrest}>
              <GraduationCap size={19} />
            </button>
            <button title="自定义 CSS" aria-label="自定义 CSS" onClick={onCss}>
              <Code2 size={19} />
            </button>
            <button
              title="正文两端对齐"
              aria-label="正文两端对齐"
              aria-pressed={!!value.justify}
              onClick={() => onChange({ justify: !value.justify })}
            >
              <AlignJustify size={17} />
            </button>
          </div>
        </div>
        <i className="source-group-divider" aria-hidden="true" />
        <div className="toolbar-group toolbar-metrics">
          <ToolbarStepper
            label="上下页边距"
            value={value.top}
            min={12}
            onChange={(n) => onChange({ top: n, bottom: n })}
          />
          <ToolbarStepper
            label="左右页边距"
            value={value.left}
            min={12}
            onChange={(n) => onChange({ left: n, right: n })}
          />
          <ToolbarStepper
            label="行距倍数"
            value={value.lineHeight}
            min={1}
            max={4}
            step={0.05}
            onChange={(lineHeight) => onChange({ lineHeight })}
          />
          <div className="toolbar-font-tools">
            <ToolbarFont
              value={value.font}
              label="简历字体"
              onChange={(font) => onChange({ font })}
            />
            <button
              type="button"
              aria-label={`${modeLabel}使用帮助`}
              title={`${modeLabel}使用帮助`}
              aria-expanded={help}
              aria-controls={helpId}
              onClick={() => setHelp((open) => !open)}
            >
              <HelpCircle size={17} />
            </button>
          </div>
        </div>
      </div>
      {help && (
        <section
          id={helpId}
          className="toolbar-help source-help"
          aria-label={`${modeLabel}使用说明`}
        >
          <b>{markdown ? "用 Markdown 编辑简历" : "直接编辑简历"}</b>
          <p>
            {markdown
              ? "在左侧用 # 写标题、用 - 写列表。选中文字可加粗、添加链接或换颜色，纸张会同步更新。"
              : "可在左侧编辑区或简历纸张直接改字。选中文字后，可设置标题、列表、颜色和对齐方式。"}
          </p>
          <p>
            用工具栏的加减按钮调整页边距和行距，也可以直接输入数值。主题色、正文颜色、字体和证件照、校徽都可在这行调整。
          </p>
          <button type="button" onClick={() => setHelp(false)}>
            知道了
          </button>
        </section>
      )}
    </>
  );
}
