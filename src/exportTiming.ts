import { DocumentChanged } from "./exportName";

export class ExportTimeout extends Error {
  constructor(readonly ms: number) {
    super("Export step timed out");
  }
}
export const resourceTimeout = 15_000;

export function limited<T>(task: Promise<T>, ms: number, signal?: AbortSignal) {
  let timer: ReturnType<typeof setTimeout>;
  let abort: () => void;
  return Promise.race([
    task,
    new Promise<never>((_, reject) => {
      abort = () => reject(new DocumentChanged());
      timer = setTimeout(() => reject(new ExportTimeout(ms)), ms);
      if (signal?.aborted) abort();
      else signal?.addEventListener("abort", abort, { once: true });
    }),
  ]).finally(() => {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  });
}
