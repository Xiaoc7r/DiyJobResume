import { useId, useState, type ReactNode } from "react";
import {
  Paintbrush,
  Undo2,
  Redo2,
  ImagePlus,
  GraduationCap,
  Code2,
  SlidersHorizontal,
  AlignJustify,
} from "lucide-react";
import { ToolbarStepper } from "./NumberField";
import {
  ToolbarColors,
  ToolbarFont,
  type FontPicker,
} from "./ToolbarAppearance";
import { ToolbarHelpButton, ToolbarHelpPanel } from "./ToolbarHelp";
import type { Settings } from "./flow";
export function SourceToolbar({
  children,
  markdown,
  value,
  defaultAccent,
  canUndo,
  canRedo,
  onChange,
  onUndo,
  onRedo,
  brush,
  onPhoto,
  onCrest,
  onCss,
  onTypes,
  fontPicker,
}: {
  children: ReactNode;
  markdown: boolean;
  value: Settings;
  defaultAccent: string;
  canUndo: boolean;
  canRedo: boolean;
  onChange: (patch: Partial<Settings>) => void;
  onUndo: () => void;
  onRedo: () => void;
  brush: { active: boolean; toggle: () => void };
  onPhoto: () => void;
  onCrest: () => void;
  onCss: () => void;
  onTypes: () => void;
  fontPicker: FontPicker;
}) {
  const [help, setHelp] = useState(false);
  const helpId = useId();
  const helpMode = markdown ? "md" : "simple";
  return (
    <>
      <div className="preview-toolbar">
        {children}
        <div
          className="format-toolbar source-toolbar"
          role="toolbar"
          aria-label="简历工具"
        >
          <div className="toolbar-group source-edit-actions">
            <button
              title="间距与字号"
              aria-label="间距与字号"
              onClick={onTypes}
            >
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
              <button
                title="格式刷 · 复制文字格式"
                aria-label="格式刷"
                aria-pressed={brush.active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={brush.toggle}
              >
                <Paintbrush size={17} />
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
              <button
                title="自定义 CSS"
                aria-label="自定义 CSS"
                onClick={onCss}
              >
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
              <ToolbarFont picker={fontPicker} label="简历字体" />
              <ToolbarHelpButton
                mode={helpMode}
                id={helpId}
                open={help}
                onToggle={() => setHelp((open) => !open)}
              />
            </div>
          </div>
        </div>
      </div>
      {help && (
        <ToolbarHelpPanel
          mode={helpMode}
          id={helpId}
          onDismiss={() => setHelp(false)}
        />
      )}
    </>
  );
}
