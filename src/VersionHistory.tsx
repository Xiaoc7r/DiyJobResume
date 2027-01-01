import { useEffect, useRef, useState } from "react";
import { History, X, Save } from "lucide-react";
import {
  getVersion,
  listVersions,
  saveVersion,
  versionLimit,
  type VersionKey,
} from "./versions";
import type { Resume } from "./flow";
import { inline } from "./render";
import { downloadResume } from "./exportName";

function summary(doc: Resume) {
  const fragment = document.createElement("template");
  fragment.innerHTML = doc.lines
    .filter((line) => line.kind !== "blank")
    .map((line) => inline(line.text))
    .join("\n");
  return fragment.content.textContent || "空白简历";
}

export default function VersionHistory({
  id,
  current,
  restore,
  close,
}: {
  id: string;
  current: () => Resume;
  restore: (doc: Resume) => Promise<boolean>;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [keys, setKeys] = useState<VersionKey[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [chosen, setChosen] = useState<{
    key: VersionKey;
    doc: Resume;
    text: string;
  }>();
  const load = async () => setKeys(await listVersions(id));
  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch {
      setError("历史版本不可用，请检查浏览器存储空间，或先下载备份。");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    void perform(load);
    return () => el.close();
  }, [id]);
  return (
    <dialog
      className="modal version-history"
      ref={dialog}
      aria-labelledby="version-title"
      onCancel={close}
    >
      <div className="modal-heading">
        <h2 id="version-title">历史版本</h2>
        <button aria-label="关闭历史版本" onClick={close}>
          <X size={17} />
        </button>
      </div>
      <p>
        有修改时每隔约 5 分钟自动留存，最近 {versionLimit}{" "}
        份保存在本机。恢复会新建副本，保留原稿。
      </p>
      <button
        className="primary"
        disabled={busy}
        onClick={() =>
          void perform(async () => {
            await saveVersion(id, current(), true);
            setChosen(undefined);
            await load();
          })
        }
      >
        <Save size={15} />
        保存当前版本
      </button>
      {error && <p role="alert">{error}</p>}
      {!busy && !keys.length && !error && <p>还没有历史版本。</p>}
      <div className="version-list">
        {keys.map((key) => (
          <button
            key={key[1]}
            disabled={busy}
            aria-pressed={chosen?.key === key}
            onClick={() =>
              void perform(async () => {
                const doc = await getVersion(key);
                setChosen({ key, doc, text: summary(doc) });
              })
            }
          >
            <History size={15} />
            {new Date(key[1]).toLocaleString("zh-CN", { hour12: false })}
            <small>{key[2] === "manual" ? "手动" : "自动"}</small>
          </button>
        ))}
      </div>
      {chosen && (
        <>
          <strong>{chosen.doc.name}</strong>
          <pre>{chosen.text}</pre>
          <footer>
            <button disabled={busy} onClick={() => downloadResume(chosen.doc)}>
              下载此版本
            </button>
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                void perform(async () => {
                  if (!(await restore(chosen.doc)))
                    setError(
                      "未能恢复副本。请先下载此版本，再检查本机空间或其他窗口的修改。",
                    );
                })
              }
            >
              恢复为副本
            </button>
          </footer>
        </>
      )}
    </dialog>
  );
}
