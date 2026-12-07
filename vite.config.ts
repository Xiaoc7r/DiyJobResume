import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [
    react(),
    {
      name: "fontsource-woff2",
      enforce: "pre",
      transform(css, id) {
        if (!id.includes("/node_modules/@fontsource/") || !id.endsWith(".css"))
          return;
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
