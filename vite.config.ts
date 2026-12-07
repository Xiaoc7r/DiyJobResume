import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const modules = fileURLToPath(new URL("./node_modules", import.meta.url));
const fontCache = join(modules, ".cache", "diy-job-resume");
const rawFonts = [
  ["@fontpkg/chill-duan-sans-vf/ChillDuanSansVF.ttf", "chill-duan.woff2"],
  ["@fontpkg/chill-g-sans/Chill G Sans.otf", "chill-g.woff2"],
] as const;

async function prepareWebFonts() {
  await mkdir(fontCache, { recursive: true });
  for (const [input, output] of rawFonts) {
    const source = join(modules, input);
    const target = join(fontCache, output);
    const original = await stat(source);
    const cached = await stat(target).catch(() => undefined);
    if (cached && cached.mtimeMs >= original.mtimeMs) continue;
    const { compress } = await import("woff2-encoder");
    const data = await compress(await readFile(source));
    const temporary = `${target}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, data);
      await rename(temporary, target);
    } finally {
      await rm(temporary, { force: true });
    }
  }
}

export default defineConfig({
  plugins: [
    react(),
    { name: "prepare-resume-webfonts", buildStart: prepareWebFonts },
    {
      name: "fontsource-woff2",
      enforce: "pre",
      transform(css, id) {
        if (!id.endsWith(".css")) return;
        if (id.includes("/node_modules/cn-fontsource-")) {
          return css
            .replace(/local\([^)]*\),\s*/g, "")
            .replaceAll("@font-face {", "@font-face {font-display: swap;");
        }
        if (!id.includes("/node_modules/@fontsource/")) return;
        // The app targets modern browsers. Keep Fontsource's WOFF2 subsets and
        // avoid copying a second binary for each unicode range.
        return css.replace(
          /,\s*url\([^)]*\.woff\)\s*format\(['"]woff['"]\)/g,
          "",
        );
      },
    },
  ],
  optimizeDeps: { include: ["html-to-image", "react-moveable", "fabric"] },
  base: "./",
});
