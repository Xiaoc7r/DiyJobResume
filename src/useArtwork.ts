import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

// Preview and print share one request per immutable input. Failed requests
// are retryable, and a late result cannot replace a newer document's art.
export function useArtwork<I, T>(
  input: I | undefined,
  render: (input: I) => Promise<T>,
) {
  const [result, setResult] = useState<{
    input: I;
    value?: T;
    onCommit?: () => void;
    failed?: boolean;
  }>();
  const latest = useRef(input);
  latest.current = input;
  const ensure = useMemo(() => {
    let pending: Promise<void> | undefined;
    const load = async () => {
      if (input === undefined) return;
      return (pending ??= render(input).then(
        (value) => {
          if (latest.current !== input) return;
          // Building the SVG does not mean React has put it on the paper.
          // Resolve this exact request only after its DOM commit.
          return new Promise<void>((onCommit) => {
            setResult({ input, value, onCommit });
          });
        },
        (error) => {
          pending = undefined;
          if (latest.current === input) setResult({ input, failed: true });
          throw error;
        },
      ));
    };
    // A click during the initial preview download should get the same retry
    // as a click immediately after that download failed.
    return async () => {
      if (!pending) return load();
      try {
        await pending;
      } catch (error) {
        if (latest.current !== input) throw error;
        await load();
      }
    };
  }, [input, render]);
  useEffect(() => {
    if (input === undefined) setResult(undefined);
    else
      void ensure().catch(() => {
        /* The caller presents the retry action. */
      });
  }, [input, ensure]);
  const current = result?.input === input ? result : undefined;
  useLayoutEffect(() => {
    current?.onCommit?.();
  }, [current]);
  return { ensure, value: current?.value, failed: current?.failed };
}
