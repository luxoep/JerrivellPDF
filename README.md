<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->
# Jerrivell PDF

An open-source PDF workspace for Windows x64. Read, edit, print and compare documents and mechanical drawings locally.

[Download 0.17.0 for Windows x64](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.17.0) · [Quick start](docs/QUICK_START.md) · [English](#english) · [简体中文](#简体中文) · [All releases / 历史版本](https://github.com/luxoep/JerrivellPDF/releases)

## English

### Download and open

1. Save open projects and exit Jerrivell PDF before upgrading. If your PC needs [Microsoft Edge WebView2 Evergreen Runtime (x64)](https://developer.microsoft.com/en-us/microsoft-edge/webview2/), install it first.
2. Get `Jerrivell.PDF_0.17.0_x64-setup.exe` from the [stable release](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.17.0). The installer is unsigned. [Check its SHA-256](PUBLICATION.md#english) against the release's `SHA256SUMS.txt`.
3. Run the installer, open **Jerrivell PDF** from Start and press `Ctrl+O` to open a PDF. The installed app works without the development tools.

### What's new in 0.17.0

**Layout update, same version.** The updated installer puts **Select text** and **Text box** next to **Remove** and docks both editors below the toolbar. If you already have 0.17.0, save your work, exit the app and run the current installer to get this layout. [Match the source and installer](PUBLICATION.md#english)

- **Navigate a long PDF.** Files with usable bookmarks open in **Outline**. Filter headings or switch to **Pages** for thumbnails. Use the page number at the bottom to jump directly to a page.
- **Stamp while marking.** With **Mark** active, open **Stamp**, place the stamp, move it and choose **Resume marking**. You can even finish a polyline you started before stamping.
- **Edit on the page.** In **Edit original**, click text to edit an object or double-click to edit the line. Expand **Object list** for hard-to-reach objects. Line edits retain editable stamps and marks.
- **Return to a document.** Press `Ctrl+Shift+T` to reopen a closed tab or `Ctrl+H` for history. When closing an edited file, choose **Keep local draft and close** to retain its editable contents. [Workspace guide](docs/WORKSPACE-0.17.0.md)

**Privacy.** Clipping, white covers and cuts can leave text searchable and other content recoverable. Never rely on these tools to redact confidential data. [Editing guide and limitations](docs/EDITING-0.16.3.md)

### Work with PDFs

| Task | Where to start |
| --- | --- |
| Read and find | Open PDFs in tabs. Split left/right or top/bottom and zoom each pane independently with `Ctrl+wheel`. Use `Ctrl+F` to highlight matches in searchable text. OCR is planned. |
| Organize pages | Drag thumbnails to reorder pages. Rotate, insert or duplicate pages, use **Import PDF** to merge files, and open **Tools** to split, crop, number or watermark pages. |
| Edit and reuse | Add text, images, marks and stamps. Use **Edit original** for supported objects or **Extract or cut feature** to reuse a drawing detail in another PDF. |
| Place a signature | Draw, type or import a visual signature. The date, time and UTC offset come from the device clock. |
| Compare drawings | Open **Compare**, pair pages, review highlighted differences and export PNG or CSV. Save a `.jvcmp` and keep both source PDFs to resume review. |
| Print | Preview pages and select paper, color, resolution and single-sided or duplex printing as supported by the printer. |

Use **Save project** (`Ctrl+Shift+S`) to continue editing a `.jvp`. Use **Save copy** (`Ctrl+S`) to check the page order and export a PDF to share.

### Documentation

- [Workspace and recovery](docs/WORKSPACE-0.17.0.md) · [Validation](docs/WORKSPACE-0.17.0.md#validation) · [Region editing](docs/EDITING-0.16.3.md)
- [Quick start](docs/QUICK_START.md) · [Build from source](docs/BUILDING.md) · [Roadmap](docs/ROADMAP.md) · [CPU and GPU acceleration plan](docs/ROADMAP.md#next-optimization--cpu-and-gpu-acceleration)
- [Release history](docs/RELEASES.md) · [0.16.2 colors and text spacing](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.16.2) · [0.16.1 selection fixes](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.16.1) ([notes](docs/RELEASE_NOTES.md), [validation](docs/VALIDATION.md))
- [Publication and asset provenance](PUBLICATION.md) · [Licenses and notices](THIRD_PARTY_NOTICES.md) · [Source history](https://github.com/luxoep/JerrivellPDF/commits/main/)

The stable `main` branch handles PDFs, including PDF drawing comparison. For native SOLIDWORKS drawings, see [development branches](docs/BRANCHES.md) and [A-series trial installers](https://github.com/luxoep/JerrivellPDF/tree/feature/solidworks-drawing-review/installers). Save your projects before switching builds.

Report issues with the app version, Windows version and steps to reproduce. Share only synthetic files or samples approved for public use. [GitHub Issues](https://github.com/luxoep/JerrivellPDF/issues)

## 简体中文

Jerrivell PDF 是面向日常文档和机械图纸的 Windows x64 开源 PDF 工具。阅读、编辑、打印和图纸对比都在本机完成。

### 下载并打开

1. 升级前保存已打开的项目并退出应用。如果电脑缺少 [Microsoft Edge WebView2 Evergreen Runtime（x64）](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)，请先安装。
2. 从 [0.17.0 稳定版发布页](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.17.0) 下载 `Jerrivell.PDF_0.17.0_x64-setup.exe`。安装包尚未签名，请对照同一发布页的 `SHA256SUMS.txt` [校验 SHA-256](PUBLICATION.md#简体中文)。
3. 运行安装包，从开始菜单打开 **Jerrivell PDF**，按 `Ctrl+O` 打开 PDF。使用安装版无需配置开发工具。

### 0.17.0 更新内容

**本次布局更新沿用 0.17.0。** 「选字」与「文本框」移到「删除」右侧，编辑面板紧贴工具栏。已经安装 0.17.0 的用户可保存工作并退出程序，再用当前安装包覆盖安装。[核对源码与安装包](PUBLICATION.md#简体中文)

- **长文档按目录阅读。** 有可用书签时自动展开「目录」，可按标题筛选。切换到「页面」查看缩略图。在底部输入页码即可跳页。
- **边标记边盖章。** 在「标记」中打开「图章」，放置并移动后点「继续标记」。画到一半的折线也能接着画。
- **在页面上改文字。** 进入「编辑原文」，单击文字修改对象，双击编辑所在行。难以点选的内容可从「对象列表」选择。修改文字行后图章和标记仍可单独编辑。
- **快速恢复。** 按 `Ctrl+Shift+T` 重开上次关闭的文档，按 `Ctrl+H` 查看历史记录。关闭有修改的文档时，选「保留本机草稿并关闭」可留存可编辑内容。[工作区指南](docs/WORKSPACE-0.17.0.md#简体中文)

**保密提醒。** 裁掉图片内容、白底覆盖和剪切特征后，原文字仍可能被搜索，其他内容也可能恢复。请勿用这些功能做保密脱敏。[操作说明与限制](docs/EDITING-0.16.3.md#简体中文)

### 常用操作

| 工作 | 从哪里开始 |
| --- | --- |
| 阅读与查找 | 在多个选项卡打开 PDF，选择左右或上下分屏，用 `Ctrl+滚轮` 独立缩放各窗格。按 `Ctrl+F` 查找并高亮已有文字层中的内容。离线 OCR 在规划中。 |
| 整理页面 | 拖动缩略图调整页序，旋转、插入或复制页面。用「添加 PDF」合并文件，在「工具」中拆分、裁剪、加页码或水印。 |
| 编辑与复用 | 新增文字、图片、标记和图章。在「编辑原文」中修改支持的对象，用「提取或剪切特征」把图纸细节复用到其他 PDF。 |
| 制作签名 | 手写、键入或导入可视签名。签名日期、时间和 UTC 偏移来自本机时钟。 |
| 图纸对比 | 打开「对比」，配对页面、复核高亮差异并导出 PNG 或 CSV。保存 `.jvcmp` 并保留两份源 PDF，方便下次继续复核。 |
| 打印 | 预览后选择纸张、颜色、分辨率和打印机支持的单双面方式。 |

以后还要修改时，用「保存项目」(`Ctrl+Shift+S`) 生成 `.jvp`。需要分发时，用「保存副本」(`Ctrl+S`) 检查页序并导出 PDF。

### 文档入口

- [工作区与恢复](docs/WORKSPACE-0.17.0.md#简体中文) · [验证记录](docs/WORKSPACE-0.17.0.md#验证) · [局部编辑](docs/EDITING-0.16.3.md#简体中文)
- [快速开始](docs/QUICK_START.zh-CN.md) · [从源码构建](docs/BUILDING.zh-CN.md) · [路线图](docs/ROADMAP.zh-CN.md) · [CPU 与 GPU 加速规划](docs/ROADMAP.zh-CN.md#下一步优化--cpu-与-gpu-加速)
- [版本索引](docs/RELEASES.zh-CN.md) · [0.16.2 背景颜色与原有字距](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.16.2) · [0.16.1 选区修复](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.16.1)（[说明](docs/RELEASE_NOTES.zh-CN.md)、[验证](docs/VALIDATION.zh-CN.md)）
- [发布材料与来源](PUBLICATION.md) · [第三方声明](THIRD_PARTY_NOTICES.md) · [源码提交记录](https://github.com/luxoep/JerrivellPDF/commits/main/)

稳定版 `main` 处理 PDF 文档和 PDF 图纸对比。原生 SOLIDWORKS 图纸核对请查看[分支维护说明](docs/BRANCHES.md#简体中文)及 [A 系列试用安装包](https://github.com/luxoep/JerrivellPDF/tree/feature/solidworks-drawing-review/installers)。切换版本前请先保存项目。

反馈时请附软件版本、Windows 版本和复现步骤。示例请使用合成文件或获准公开的样本。[GitHub Issues](https://github.com/luxoep/JerrivellPDF/issues)

## License / 许可

Current project code, documentation and original synthetic fixtures use **MIT OR Apache-2.0**. Third-party components retain their own terms. Historical releases retain the license shipped with each version.

当前项目代码、文档与原创合成样本采用 **MIT OR Apache-2.0**。第三方组件适用各自许可，历史发布以该版本附带的许可为准。

[Project license / 项目许可](LICENSE) · [MIT](LICENSE-MIT) · [Apache-2.0](LICENSE-APACHE) · [Third-party licenses / 第三方许可](licenses/)
