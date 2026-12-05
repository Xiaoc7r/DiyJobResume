import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import "./notice-toast.css";

const noticeDuration = 3000;
type Notice = { message: string; sequence: number };

export function useNotice(initialMessage = "") {
  const [notice, update] = useState<Notice | null>(
    initialMessage ? { message: initialMessage, sequence: 0 } : null,
  );
  const setNotice = useCallback((message: string) => {
    update((previous) =>
      message ? { message, sequence: (previous?.sequence ?? 0) + 1 } : null,
    );
  }, []);
  const dismissNotice = useCallback(() => update(null), []);
  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(dismissNotice, noticeDuration);
    return () => window.clearTimeout(timeout);
  }, [notice, dismissNotice]);
  return { notice, setNotice, dismissNotice };
}

export function NoticeToast({
  notice,
  onDismiss,
}: {
  notice: Notice | null;
  onDismiss: () => void;
}) {
  if (!notice) return null;
  return (
    <div className="editor-toast" key={notice.sequence} role="status">
      <span>{notice.message}</span>
      <button type="button" aria-label="关闭提示" onClick={onDismiss}>
        <X size={15} />
      </button>
    </div>
  );
}
