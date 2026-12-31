import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { prepareWebFonts } from "./webfont-build.mjs";

export default defineConfig({
  plugins: [
    react(),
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
    assetsInlineLimit(file) {
      if (file.includes("/.cache/diy-job-resume/subsets-v1/")) return false;
    },
  },
  optimizeDeps: { include: ["html-to-image", "react-moveable", "fabric"] },
  base: "./",
});
