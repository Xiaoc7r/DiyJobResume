import { HelpCircle } from "lucide-react";

const help = {
  simple: {
    mode: "简单编辑",
    title: "直接编辑简历",
    paragraphs: [
      "左侧编辑区和简历纸张都能直接改字。选中文字后，可调整字号、格式、颜色和对齐方式。",
      "在右侧「整套模板」切换版式，简历内容会保留。「拼接内容」可以插入常用板块，也可以添加自己的板块。",
    ],
  },
  md: {
    mode: "Markdown",
    title: "用 Markdown 编辑简历",
    paragraphs: [
      "在左侧用 # 写标题，用 - 写无序列表，用 1. 写有序列表，用 **文字** 写粗体。也可以选中文字后加粗、添加链接或换色。",
      "上方工具栏可调整间距与字号、主题色、正文颜色和字体，也可以上传证件照、校徽。要细改简历样式，可以打开「自定义 CSS」。",
    ],
  },
  free: {
    mode: "自由模式",
    title: "自由摆放简历元素",
    paragraphs: [
      "单击选中元素；拖动中心或四角移动，拉动任意一条边调整宽高。右侧可以精确输入位置和尺寸，也能调整纸张大小。",
      "按住 Shift 点击可多选。Ctrl+Z 撤销，Ctrl+D 复制，Ctrl+G 组合，Delete 删除；双击文字可直接修改。",
    ],
  },
  maker: {
    mode: "模板制造",
    title: "做一套自己的模板",
    paragraphs: [
      "亮色区域是个人信息和板块标题的设计空间。先在右侧调整区域高度、字号，再从左侧添加线条、图形或图片，也可以用画笔绘制。",
      "在任意一个板块标题旁创作，其他标题会同步展示效果。元素可以超出虚线；做好后点右侧顶部“保存模板”，它会出现在你的整套模板最前面，套用时保留简历内容。",
    ],
  },
};

type HelpMode = keyof typeof help;
type HelpTarget = { mode: HelpMode; id: string };

export function ToolbarHelpButton({
  mode,
  id,
  open,
  onToggle,
}: HelpTarget & { open: boolean; onToggle: () => void }) {
  const label = `${help[mode].mode}使用帮助`;
  return (
    <button
      className="toolbar-help-trigger"
      type="button"
      title={label}
      aria-label={label}
      aria-expanded={open}
      aria-controls={open ? id : undefined}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onToggle}
    >
      <HelpCircle size={17} aria-hidden="true" />
    </button>
  );
}

export function ToolbarHelpPanel({
  mode,
  id,
  onDismiss,
}: HelpTarget & { onDismiss: () => void }) {
  const copy = help[mode];
  return (
    <section
      id={id}
      className="toolbar-help"
      aria-label={`${copy.mode}使用说明`}
    >
      <b>{copy.title}</b>
      {copy.paragraphs.map((text) => (
        <p key={text}>{text}</p>
      ))}
      <button type="button" onClick={onDismiss}>
        知道了
      </button>
    </section>
  );
}
