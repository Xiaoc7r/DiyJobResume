import { lazy, Suspense, useState } from "react";
import type { ReactNode } from "react";

// React.lazy remembers a rejected import. A retry must create a fresh loader.
export function lazyPanel<P extends object>(
  title: string,
  load: () => Promise<{ default: (props: P) => ReactNode }>,
) {
  const create = () =>
    lazy(async () => {
      try {
        const { default: Loaded } = await load();
        return {
          default: ({ content }: { content: P } & Recovery) => (
            <Loaded {...content} />
          ),
        };
      } catch {
        return {
          default: function Unavailable({
            retry,
            back,
          }: { content: P } & Recovery) {
            return (
              <section role="alert" className="panel-recovery">
                <strong>{title}未能加载</strong>
                <p>
                  请检查网络后重试。如果页面已更新，请先从「文件」下载简历备份，再刷新网页。
                </p>
                <div>
                  <button onClick={back}>返回编辑</button>
                  <button className="primary" onClick={retry}>
                    重新加载
                  </button>
                </div>
              </section>
            );
          },
        };
      }
    });
  type Recovery = { retry: () => void; back: () => void };
  return function Panel({
    fallback,
    back,
    ...props
  }: P & { fallback?: ReactNode; back: () => void }) {
    const [Component, setComponent] = useState(create);
    return (
      <Suspense fallback={fallback ?? null}>
        <Component
          content={props as P}
          back={back}
          retry={() => setComponent(create())}
        />
      </Suspense>
    );
  };
}
