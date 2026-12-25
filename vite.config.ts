import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

export default defineConfig({
  plugins: [
    svelte({
      compilerOptions: {
        css: "injected", // 样式直接注入 JS，不需要额外外链 CSS
      },
    }),
  ],
  define: {
    // 兼容 Octokit 等依赖中对 Node 环境常量的探测
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
  clearScreen: false,
  server: { strictPort: true },
  build: { outDir: "dist", emptyOutDir: true },
});
