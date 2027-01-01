import type { Page } from "@playwright/test";

// Exercise the movable crest even when the default example uses a locked photo.
export async function withCrest(page: Page) {
  await page.goto("/");
  await page.waitForFunction(
    () => localStorage.getItem("diyjobresume.docs.v1") !== null,
  );
  await page.evaluate(() => {
    const key = "diyjobresume.docs.v1";
    const library = JSON.parse(localStorage.getItem(key)!);
    Object.assign(library.items[0].doc.pictures[0], {
      label: "校徽",
      locked: false,
      x: 42,
      y: 28,
      w: 58,
      h: 58,
    });
    localStorage.setItem(key, JSON.stringify(library));
  });
  await page.reload();
}
