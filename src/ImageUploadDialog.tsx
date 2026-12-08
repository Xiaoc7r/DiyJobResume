import { useEffect, useRef, useState } from "react";
import {
  X,
  GraduationCap,
  ArrowUpRight,
  UserRound,
  ImagePlus,
} from "lucide-react";
import {
  imageUploads,
  readUploadImage,
  uploadAccept,
  uploadFormats,
  type ImageUploadKind,
} from "./uploadImages";

const libraryLinks = {
  校徽: { href: "https://www.urongda.com/logos", label: "查找校徽" },
  图标: { href: "https://www.iconfont.cn/", label: "查找神秘小图标" },
} as const;

export function ImageUploadDialog({
  kind,
  current,
  onClose,
  onConfirm,
}: {
  kind: ImageUploadKind;
  current?: string;
  onClose: () => void;
  onConfirm: (
    src: string,
    name: string,
    signal: AbortSignal,
  ) => void | Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    input = useRef<HTMLInputElement>(null),
    request = useRef(0),
    confirming = useRef<AbortController | null>(null);
  const library = kind === "证件照" ? null : libraryLinks[kind];
  const Icon =
    kind === "证件照" ? UserRound : kind === "校徽" ? GraduationCap : ImagePlus;
  const [src, setSrc] = useState(""),
    [name, setName] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [adding, setAdding] = useState(false),
    [dragging, setDragging] = useState(false);
  const close = () => {
    request.current++;
    confirming.current?.abort();
    onClose();
  };
  useEffect(() => {
    dialog.current?.showModal();
    return () => {
      request.current++;
      confirming.current?.abort();
    };
  }, []);
  const load = async (file?: File) => {
    if (!file || confirming.current) return;
    const id = ++request.current;
    setError("");
    setSrc("");
    setName("");
    setBusy(true);
    try {
      const data = await readUploadImage(file, kind);
      if (id === request.current) {
        setSrc(data);
        setName(file.name);
      }
    } catch (e) {
      if (id === request.current) {
        setError(
          e instanceof DOMException || !(e instanceof Error)
            ? "这张图片无法打开，请换一张。"
            : e.message,
        );
      }
    } finally {
      if (id === request.current) setBusy(false);
    }
  };
  return (
    <dialog
      ref={dialog}
      className={`image-upload-dialog ${kind === "证件照" ? "is-photo" : kind === "图标" ? "is-icon" : "is-crest"}`}
      aria-label={`上传${kind}`}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onPaste={(e) => {
        const file = [...e.clipboardData.files].find((entry) =>
          entry.type.startsWith("image/"),
        );
        if (file) {
          e.preventDefault();
          void load(file);
        }
      }}
      onClose={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            close();
        }
      }}
    >
      <header>
        <div>
          <h2>上传{kind}</h2>
        </div>
        <button
          type="button"
          autoFocus
          aria-label={`关闭${kind}窗口`}
          onClick={close}
        >
          <X size={20} />
        </button>
      </header>
      <button
        type="button"
        className={`crest-drop ${dragging ? "dragging" : ""}`}
        aria-busy={busy || adding}
        disabled={adding}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void load(e.dataTransfer.files[0]);
        }}
      >
        {src || current ? (
          <img src={src || current} alt={`${kind}预览`} />
        ) : (
          <Icon size={36} />
        )}
        <strong>
          {busy ? "正在读取图片…" : src ? name : `选择${kind}或拖入`}
        </strong>
        <span>
          {src
            ? "重新选择"
            : `${uploadFormats(kind)} · ${imageUploads[kind].limit} MB`}
        </span>
      </button>
      <input
        ref={input}
        hidden
        type="file"
        aria-label={`${kind}文件`}
        accept={uploadAccept(kind)}
        onChange={(e) => {
          void load(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {error && (
        <p className="crest-error" role="alert">
          {error}
        </p>
      )}
      <footer>
        {library && (
          <a
            className="crest-library-link"
            href={library.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            {library.label}
            <ArrowUpRight size={14} />
          </a>
        )}
        <div>
          <button type="button" onClick={close}>
            取消
          </button>
          <button
            type="button"
            className="primary"
            disabled={!src || busy || adding}
            onClick={async () => {
              if (confirming.current) return;
              const task = new AbortController();
              confirming.current = task;
              setAdding(true);
              setError("");
              try {
                await onConfirm(src, name, task.signal);
                if (!task.signal.aborted) onClose();
              } catch (e) {
                if (!task.signal.aborted)
                  setError(
                    e instanceof Error
                      ? e.message
                      : `${kind}添加失败，请重试。`,
                  );
              } finally {
                if (!task.signal.aborted) {
                  confirming.current = null;
                  setAdding(false);
                }
              }
            }}
          >
            {adding ? "正在添加…" : "确认添加"}
          </button>
        </div>
      </footer>
    </dialog>
  );
}
