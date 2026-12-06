import { defineConfig } from "vite";

// 画廊 / 演示页的开发服务器。库产物另由 tsdown 构建。
export default defineConfig({
  root: "gallery",
  server: { port: 5173 },
  build: {
    outDir: "../dist/gallery",
    emptyOutDir: true,
    rollupOptions: { input: { gallery: "index.html", demo: "demo/index.html" } },
  },
});
