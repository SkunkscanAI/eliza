import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Build-time only: bundles src/entry-server.tsx into dist-ssr/ so
// scripts/prerender.ts can render the public pages. The live image never
// receives dist-ssr. No seo plugin here - it only belongs to the main build.
export default defineConfig({
  base: "/",
  plugins: [react()],
  build: {
    ssr: "src/entry-server.tsx",
    outDir: "dist-ssr",
    emptyOutDir: true,
  },
});
