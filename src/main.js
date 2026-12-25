import { mount } from "svelte";
import App from "./App.svelte";

const target = document.getElementById("app") || document.body;

// Svelte 5 标准挂载方法，杜绝 effect_orphan
const app = mount(App, {
  target,
});

// 生产环境注册 Service Worker，使应用可安装并支持离线打开。
// 使用相对路径，兼容 GitHub Pages 的项目子路径部署。
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.warn("Service worker registration failed:", error);
    });
  });
}

export default app;
