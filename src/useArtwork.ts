import { useEffect, useMemo, useRef, useState } from "react";

// Preview and print share one request per immutable input. Failed requests
// are retryable, and a late result cannot replace a newer document's art.
export function useArtwork<I, T>(
  input: I | undefined,
  render: (input: I) => Promise<T>,
) {
  const [result, setResult] = useState<{
    input: I;
    value?: T;
    failed?: boolean;
  }>();
  const latest = useRef(input);
  latest.current = input;
  const ensure = useMemo(() => {
    let pending: Promise<void> | undefined;
    return async () => {
      if (input === undefined) return;
      return (pending ??= render(input).then(
        (value) => {
          if (latest.current === input) setResult({ input, value });
        },
        (error) => {
          pending = undefined;
          if (latest.current === input) setResult({ input, failed: true });
          throw error;
        },
      ));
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
  return { ensure, value: current?.value, failed: current?.failed };
}
