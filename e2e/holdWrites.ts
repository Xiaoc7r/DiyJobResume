import { expect, type Page } from "@playwright/test";
// Hold the same lock as the application to force overlapping writes without sleeps.
export async function holdWrites(page: Page, key = "diyjobresume.docs.v1") {
  await page.evaluate(
    (key) =>
      new Promise<void>((held) => {
        void navigator.locks.request(
          key,
          () =>
            new Promise<void>((release) => {
              window.addEventListener("release-test-lock", () => release(), {
                once: true,
              });
              held();
            }),
        );
      }),
    key,
  );
  return {
    waiting: async (n: number) =>
      expect
        .poll(() =>
          page.evaluate(
            async (key) =>
              (await navigator.locks.query()).pending?.filter(
                (lock) => lock.name === key,
              ).length ?? 0,
            key,
          ),
        )
        .toBeGreaterThanOrEqual(n),
    release: () =>
      page.evaluate(() => window.dispatchEvent(new Event("release-test-lock"))),
  };
}
