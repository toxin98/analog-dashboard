编辑管理所有拍摄胶卷的元数据

创建github仓库作为数据库，创建单个仓库的PAT

## 本地运行

下载仓库放到存有所有扫描件的地方

## cloudflare worker

从该仓库开始

## Codespaces 远程开发

仓库包含 `.devcontainer` 配置。推送配置后，在 GitHub 仓库页面选择 **Code → Codespaces → Create codespace on main**，即可在云端 Linux 环境开发，无需在本机安装 Rust。

Codespace 创建完成后运行：

```sh
npm run dev -- --host 0.0.0.0
```

通过 VS Code 的 Ports 面板打开 5173 端口预览前端。Tauri 桌面窗口依赖图形桌面，Codespaces 主要用于编辑、前端预览和 Linux 编译。

## Windows 云端构建

`.github/workflows/build-windows.yml` 可以手动触发，也会在推送 `v*` 标签时运行。构建完成后，在 Actions 运行记录的 Artifacts 下载 Windows 可执行文件。
