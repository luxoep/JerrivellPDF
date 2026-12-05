<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->
# Jerrivell PDF

A local, open-source Windows PDF workspace for everyday documents and mechanical drawings. Read, edit, print and compare PDFs on your device.

[English](#english) · [简体中文](#简体中文) · [0.16.2 Windows x64](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.16.2) · [Tagged releases / 已归档发行版](https://github.com/luxoep/JerrivellPDF/releases)

## English

**Stable PDF workspace.** This is the `main` branch for PDF editing, printing and PDF drawing comparison. Native SOLIDWORKS drawing review is available in the A-series trial builds. [Development branches](docs/BRANCHES.md) · [SOLIDWORKS trial installers](https://github.com/luxoep/JerrivellPDF/tree/feature/solidworks-drawing-review/installers)

### 0.16.2 · Preserve page colors and existing text spacing

Page backgrounds and existing vector colors are preserved when recoloring original text, previewing text-line edits or saving the edited PDF. Single-page regression tests cover CMYK, Indexed colors, transparency, gradients and inline images. The editor reports an error when it cannot preserve an inline image. Original text recoloring and text-line edits also preserve the character spacing of untouched text. [Download 0.16.2 for Windows x64](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.16.2)

### 0.16.1 · Tagged release

- Selection outlines stay one CSS pixel wide at any supported zoom, including page crop and drawing comparison guides.
- Selection outlines stay thin and consistent across zoom levels and portrait or landscape previews. Polygon vertices stay round and selected content remains clear.
- Image repair previews align with the full source image, including when thumbnail dimensions are rounded.
- Moving the pointer off the image clears the eraser guide without a delayed frame bringing it back.

[Release notes and downloads](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.16.1) · [Validation](docs/VALIDATION.md)

The current `main` source can include fixes newer than the published installer. See the [source history](https://github.com/luxoep/JerrivellPDF/commits/main/).

### Download and open

1. Install the [Microsoft Edge WebView2 Evergreen Runtime (x64)](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) if it is missing. The installer expects the runtime to be present.
2. Download and run the unsigned Windows x64 installer. The release includes a SHA-256 checksum list. [Stable installer download](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.16.2)
3. Open **Jerrivell PDF** from the Windows Start menu. The installed app runs independently of the development toolchain.

### Work with PDFs

| Task | What you can do |
| --- | --- |
| Read and find | Open several PDFs in tabs, view two side by side or stacked, zoom each pane independently, and highlight matches in searchable text. |
| Organize and print | Rearrange, rotate, insert, merge, split or crop pages. Add page numbers or watermarks, review export details, and choose paper, color, DPI and print sides. |
| Edit and reuse | Add text, images, marks and stamps. Edit supported original text and images. Select a drawing feature with a closed curve and reuse it in another PDF. |
| Place a signature | Draw, type or import a visual signature. Placement records the device's date, time and UTC offset. |
| Compare drawings | Open the separate comparison workspace, pair A/B pages, review highlighted differences, and export PNG or CSV reports. |

Use **Save project** for an editable `.jvp` and **Save copy** for a PDF to share. Use `.jvcmp` to resume drawing review with the original source PDFs.

Search works on readable text layers. OCR is planned. Curve cuts and erasure can leave source data in the PDF. The time on a visual signature comes from the device clock. Drawing differences are visual review aids.

### Documentation

- [Quick start](docs/QUICK_START.md) · [Build from source](docs/BUILDING.md) · [Roadmap](docs/ROADMAP.md)
- [Release history](docs/RELEASES.md) · [0.16.1 release notes](docs/RELEASE_NOTES.md) · [Release validation](docs/VALIDATION.md)
- [Publication and asset provenance](PUBLICATION.md) · [Licenses and notices](THIRD_PARTY_NOTICES.md)

The performance roadmap covers further reading improvements and optional GPU evaluation. [CPU and GPU acceleration plan](docs/ROADMAP.md#next-optimization--cpu-and-gpu-acceleration)

Report problems with the app version, Windows version and steps to reproduce. Use synthetic or authorized public samples. [GitHub Issues](https://github.com/luxoep/JerrivellPDF/issues)

## 简体中文

一个面向日常文档和机械图纸的 Windows 开源 PDF 工作台。阅读、编辑、打印和图纸对比都在本机执行。

**稳定版 PDF 工作台。** `main` 维护 PDF 编辑、打印及 PDF 图纸对比。原生 SOLIDWORKS 图纸核对可通过 A 系列试用版体验。[分支维护说明](docs/BRANCHES.md#简体中文) · [SOLIDWORKS 试用安装包](https://github.com/luxoep/JerrivellPDF/tree/feature/solidworks-drawing-review/installers)

### 0.16.2 · 修复原文编辑黑底和原有字距

给原文改色、预览文字行修改和另存为 PDF 时，保留原页面背景和已有矢量颜色。单页回归测试涵盖 CMYK、索引色、透明度、渐变和内嵌图片。无法保留内嵌图片时，编辑器会提示错误。原文改色和文字行编辑也会保留未修改文字的原有字符间距。[下载 Windows x64 稳定版 0.16.2](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.16.2)

### 0.16.1 · 已归档发行版

- 选区边框固定为 1 CSS 像素，覆盖页面裁剪及图纸对比等工具。
- 横纵预览和不同缩放下，选区轮廓保持细且一致；多边形顶点保持圆形，选中内容清晰可见。
- 图像修复预览按完整源图对齐，避免缩略图尺寸取整造成细小错位。
- 鼠标移出图像后及时清除橡皮擦引导圈，待执行帧不会让旧光标重新出现。

[发布说明与下载](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.16.1) · [发布验证](docs/VALIDATION.zh-CN.md)

当前 `main` 源码可能已包含安装包发布后的修复。[源码提交记录](https://github.com/luxoep/JerrivellPDF/commits/main/)

### 下载并打开

1. 如本机缺少运行环境，先安装 [Microsoft Edge WebView2 Evergreen Runtime（x64）](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)。安装器使用系统已有的运行环境。
2. 下载并运行尚未签名的 Windows x64 安装包。发布页提供 SHA-256 校验清单。[稳定版安装包](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.16.2)
3. 从 Windows 开始菜单打开 **Jerrivell PDF**。安装后的程序可独立运行，无需配置开发工具链。

### 常用操作

| 工作 | 可以做什么 |
| --- | --- |
| 阅读与查找 | 在选项卡打开多份 PDF，切换左右或上下分屏，各窗格独立缩放，在可检索正文上高亮命中。 |
| 整理与打印 | 调整页序、旋转、插入、合并、拆分和裁剪。添加页码或水印，检查导出内容，选择纸张、颜色、DPI 和单双面。 |
| 编辑与复用 | 新增文字、图片、标记和图章。修改受支持的原文字与图片，用闭合曲线提取图纸特征，在其他 PDF 复用。 |
| 制作签名 | 手写、键入或导入可视签名。放置时记录本机日期、时间和 UTC 偏移。 |
| 图纸对比 | 在独立工作区配对 A/B 页面，查看高亮差异，导出 PNG 或 CSV 报告。 |

用「保存项目」生成可继续编辑的 `.jvp`，用「保存副本」生成可分发的 PDF。保存 `.jvcmp` 可配合原始 PDF 继续图纸复核。

查找依赖已有文字层，离线 OCR 在规划中。曲线剪切和局部擦除可能保留底层数据。签名旁的时间来自本机时钟。图纸差异供人工复核。

### 文档入口

- [快速开始](docs/QUICK_START.zh-CN.md) · [从源码构建](docs/BUILDING.zh-CN.md) · [路线图](docs/ROADMAP.zh-CN.md)
- [版本索引](docs/RELEASES.zh-CN.md) · [0.16.1 发布说明](docs/RELEASE_NOTES.zh-CN.md) · [发布验证](docs/VALIDATION.zh-CN.md)
- [发布材料与来源](PUBLICATION.md) · [第三方声明](THIRD_PARTY_NOTICES.md)

后续继续优化多文档阅读，并评估可选的 GPU 加速。[CPU 与 GPU 加速规划](docs/ROADMAP.zh-CN.md#下一步优化--cpu-与-gpu-加速)

反馈时请附软件版本、Windows 版本和复现步骤。示例请使用合成文件或获准公开的样本。[GitHub Issues](https://github.com/luxoep/JerrivellPDF/issues)

## License / 许可

Current project code, documentation and original synthetic fixtures use **MIT OR Apache-2.0**. Third-party components retain their own terms. Historical releases retain the license shipped with each version.

当前项目代码、文档与原创合成样本采用 **MIT OR Apache-2.0**。第三方组件适用各自许可，历史发布以该版本附带的许可为准。

[Project license / 项目许可](LICENSE) · [MIT](LICENSE-MIT) · [Apache-2.0](LICENSE-APACHE) · [Third-party licenses / 第三方许可](licenses/)
