[English](../../README.md) · 简体中文 · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

> 本页是译文。如与[英文版 README](../../README.md) 不一致，以英文版为准。

# ViewRight

**一个窗口，所有文档。** 一款本地优先的桌面应用，可在 Windows 和 macOS 上打开、编辑和搜索 Markdown、Word、PDF、HTML、图片和文本文件。无需账号，不用云端。

![ViewRight：一个窗口，所有文档](../../docs/launch/assets/viewright-banner.png)

[官网](https://viewright.cc) · [下载](https://viewright.cc/downloads/) · [功能详解](../../docs/FEATURES.md) · [更新日志](../../CHANGELOG.md) · [参与贡献](../../CONTRIBUTING.md)

> **目前提供下载的版本比这里的源代码旧，功能也更少。** 例如，[下载页面](https://viewright.cc/downloads/)上写明 PDF 为只读。下表描述的是这里的源代码，版本 0.1.167。

## 可以打开的内容

| 格式 | 你可以做什么 |
|---|---|
| Markdown、MDX | 以精心排版的页面形式阅读；可直接在页面上编辑，也可编辑源码 |
| Word（DOCX） | 阅读和编辑，可显示批注、修订、页眉和页脚（编辑功能为实验性） |
| PDF | 编辑现有文本、添加文本、高亮、手绘、加盖图章、填写表单、签名、重排和提取页面、对扫描页进行 OCR |
| HTML | 可交互的预览或禁用脚本的预览、按块编辑、源码 |
| 图片（PNG、JPEG、WebP、GIF、BMP、SVG、AVIF、ICO、HEIC、TIFF） | 查看图片，并逐张浏览文件夹中的图片；裁剪、旋转、调整图像、更改尺寸、添加文字、导出 |
| 文本和代码（TXT、JSON、YAML、CSV、日志、TS、Python、SQL 等） | 以纯文本编辑；CSV 可显示为表格，JSON 可显示为树状结构，代码支持着色和折叠 |
| 网址 | 在沙盒标签页中打开网页或本地开发服务器 |

## 亮点

- **读起来像正式文档的 Markdown。** 提示框、步骤列表、对比和常见问题都会渲染为组件。支持表格、脚注、大纲、代码高亮（Shiki）、数学公式（KaTeX）和图表（Mermaid）。页面和源码可以并排显示。
- **处处通用的查找栏。** 所有格式都用同一个快捷键，可以跨已打开的标签页查找，也可以在整个文件夹的文本文件中查找。
- **专为同时处理多个文件而设计。** 支持标签页、两份文档并排显示、固定文件和文件夹，还能恢复会话，找回未保存的草稿。
- **命令面板**（Ctrl/Cmd+Shift+P）、浅色和深色主题、九种强调色。
- **命令行工具。** `viewright-cli info <file>` 描述一个文件，`viewright-cli open <file>` 在应用中打开它，`viewright-cli contract --json` 则为脚本和智能体描述这两个命令。
- **下载体积小。** 基于 [Tauri](https://tauri.app) 构建，因此使用系统自带的 WebView（macOS 上为 WebKit，Windows 上为 WebView2），而不是随应用附带一个浏览器。

## 目前尚不支持的功能

- PDF：不支持段落重排、插入页面、编辑图片或矢量对象，也不支持从右到左文字和复杂文种的文本整形（shaping）。
- DOCX：结构复杂的真实文件还需要更多测试，在此之前请不要依赖它。
- 没有 Linux、iOS 或 Android 版本。

## 隐私

你的文档始终留在你的电脑上。没有账号，没有数据分析，也没有遥测。应用只能读取你打开或选择的内容；Rust 端会检查每一个路径。可选的诊断日志只保存在本机，可以在“设置”中关闭。

应用仅在以下情况使用网络：

- 检查更新：在你主动检查时（如果你开启了相应选项，启动时也会检查）；
- 你指定的网络内容：“打开 URL”、你在文档中点击的链接，以及你打开的 Markdown 或 HTML 中的远程资源（Markdown 中的远程图片在你允许之前会一直被阻止）；
- 在 Windows 上，如果缺少 Microsoft 的 WebView2，安装过程中会下载它。

## 安装

从 [viewright.cc/downloads](https://viewright.cc/downloads/) 下载。该页面列出了每个安装程序的版本和 SHA-256。

- **Windows**：适用于 Windows 10 和 11 的 x64 安装程序，已签名。
- **macOS**：DMG，已签名并经过公证。

## 免费且开源

应用免费提供全部功能，每次更新也都免费：无需软件授权，没有试用期，没有功能限制，也不需要账号。

## 从源码构建

**全新克隆的仓库目前还无法构建：** 它锁定的部分 [RightKit](https://github.com/bogusyogi/rightkit) 版本尚未发布。剩余工作见 [state.md](../../state.md)。

你需要 Node.js、pnpm 12.29 或更新版本、`rust-toolchain.toml` 中指定的 Rust 工具链、适用于你的系统的 [Tauri 前置依赖](https://tauri.app/start/prerequisites/)，以及来自 [RustRight](https://github.com/bogusyogi/rustright) 的构建工具 `gate`。

```bash
pnpm install --frozen-lockfile
pnpm exec tsc --noEmit                 # types
pnpm exec biome lint <changed files>   # lint
gate preflight .                       # repository rules, formatting, lockfiles
gate build . --workspace src-tauri --release  # Rust and frontend build
```

应用的行为由用户旅程测试来验证，即驱动真实应用走完用户操作路径的端到端测试；见 [docs/TESTING.md](../../docs/TESTING.md)。

## 项目构成

应用由 React 和 TypeScript 界面加 Rust 后端组成。大部分逻辑位于 [RightKit](https://github.com/bogusyogi/rightkit)，这是一组采用 Apache-2.0 许可证的共享软件包，涵盖文档编辑器、文件宿主、更新和设置。本仓库存放 ViewRight 特有的内容：界面、样式、文案和配置。

| 文件夹 | 内容 |
|---|---|
| `src/` | 界面、样式、主题、文案 |
| `src-tauri/` | Rust 后端、命令行工具和 Tauri 配置 |
| `qa/` | 针对真实应用的用户旅程测试 |
| `functions/`、`workers/` | 用于更新和候补名单的小型 Cloudflare 函数 |
| `legal/` | 隐私声明和第三方声明 |

## 安全

请以非公开方式报告漏洞；见 [SECURITY.md](../../SECURITY.md)。

## 许可证

[Apache License 2.0](../../LICENSE)；另见 [NOTICE](../../NOTICE)。随附的第三方组件保留各自的许可证，列于[第三方声明](../../legal/THIRD_PARTY_NOTICES.md)。ViewRight 的名称和标志不在该许可证的授权范围内。

由 [Orthic Labs](https://orthiclabs.com) 开发，该名称是 Rotten Hand LLC 对外经营使用的商号。
