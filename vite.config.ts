import { defineConfig } from "vite";

// 画廊 / 演示页的开发服务器。库产物另由 tsdown 构建。
export default defineConfig({
  root: "gallery",
  // 相对路径：站点可能挂在子路径下（GitHub Pages 的项目页）
  base: "./",
  server: { port: 5173 },
  build: {
    outDir: "../dist/gallery",
    emptyOutDir: true,
    rollupOptions: { input: { gallery: "index.html", demo: "demo/index.html" } },
  },
});
