export function FreeLoading({
  overlay = false,
  mode = "自由模式",
}: {
  overlay?: boolean;
  mode?: "自由模式" | "模板制造";
}) {
  return (
    <div
      className={`free-loading-state ${overlay ? "is-overlay" : ""}`}
      role="status"
      aria-label={`加载${mode}`}
    >
      <div>
        <span className="loading-wordmark">DiyJobResume</span>
        <span className="loading-caption">{mode}</span>
        <i className="loading-line" aria-hidden="true" />
      </div>
    </div>
  );
}
