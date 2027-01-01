import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { prepareWebFonts } from "./webfont-build.mjs";

export default defineConfig({
  plugins: [
    react(),
    {
      // Native imports coalesce by URL, even if the original request never
      // completes. Expose the hashed entry URL for a cache-busted retry.
      name: "scene-entry",
      apply: "build",
      transform(_, id) {
        if (!id.endsWith("/src/sceneEntry.ts")) return;
        const entry = this.emitFile({
          type: "chunk",
          id: id.replace(/sceneEntry\.ts$/, "freeScene.ts"),
          preserveSignature: "allow-extension",
        });
        return `export const sceneEntry = import.meta.ROLLUP_FILE_URL_${entry};`;
      },
    },
    { name: "prepare-resume-webfonts", buildStart: prepareWebFonts },
    {
      name: "fontsource-woff2",
      enforce: "pre",
      transform(css, id) {
        if (!id.split("?")[0].endsWith(".css")) return;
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
  build: {
    rollupOptions: {
      output: {
        // Keep Fabric in the same request so a stalled dependency can
        // also be retried. FreeStudio still shares the normal module.
        manualChunks(id) {
          if (
            id.includes("/node_modules/fabric/") ||
            id.endsWith("/src/freeScene.ts") ||
            id.endsWith("/src/canvasSvg.ts")
          )
            return "freeScene";
        },
        onlyExplicitManualChunks: true,
      },
    },
    assetsInlineLimit(file) {
      if (file.includes("/.cache/diy-job-resume/subsets-v1/")) return false;
    },
  },
  optimizeDeps: { include: ["html-to-image", "react-moveable", "fabric"] },
  base: "./",
});
