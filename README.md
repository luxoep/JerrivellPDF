<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->
# Jerrivell PDF

A local, open-source Windows workspace for PDF editing and SOLIDWORKS drawing review. Read, edit and print PDFs, and check the unit conversion between two native `.SLDDRW` files.

[English](#english) · [简体中文](#简体中文) · [A-series installers / A 系列安装包](installers/) · [Stable installer / 稳定版安装包](https://github.com/luxoep/JerrivellPDF/tree/main/installers)

## English

**SOLIDWORKS trial branch.** A-series builds use the drawing review workspace for native `.SLDDRW` files. For the regular PDF-to-PDF comparison workspace and stable installers, use `main`. [Development branches](docs/BRANCHES.md)

### 0.16.2A8 · Drawing checks and recent workspaces

- Compare Ra finishes against eight agreed pairs, keep angle values in degrees and read GD&T frames with their tolerance zones, modifiers and ordered datums.
- Check note text, thread specifications, hole limits, drill depth and thread depth separately. The evidence panel highlights changed text.
- Choose **Recent** in either window. Reopen saved PDFs or projects with page, zoom and split view, or rerun a drawing pair with its filters and export scope. PDM selections are checked against the current vault before comparing.

[Windows x64 installer](installers/) · [Upgrade and restore](docs/QUICK_START.md#recent-files-and-restore) · [Drawing checks](docs/SOLIDWORKS.md#reading-the-results)

### 0.16.2A7 · Verified copies for PDM history

Comparison and annotated PDF export now wait for the retrieved file to settle. If PDM leaves a complete copy writable, Jerrivell PDF creates a separate read-only copy outside the vault and checks that its SHA-256 matches. Errors identify the affected version and distinguish missing, empty, locked and incomplete copies. A size mismatch shows the expected and received byte counts. [Windows x64 installer](installers/) · [Installation](docs/QUICK_START.md) · [Copy checks](docs/SOLIDWORKS.md#pdm-copy-checks)

### 0.16.2A6 · PDM retrieval on slower workstations

Version comparison and annotated PDF export now allow time for PDM add-ins to load and large drawings to transfer. You can see the version being retrieved, elapsed time and prompts to check the PDM window. Timeouts and access denials have separate messages. [Windows x64 installer](installers/) · [PDM troubleshooting](docs/SOLIDWORKS.md#when-pdm-history-loads-but-retrieval-stalls)

### 0.16.2A5 · Annotated PDF from PDM history

After comparing two versions, select **Differences and review items** or **All annotations**, then choose **Export annotated PDF**. The PDF uses the selected target drawing with its original sheet order and paper sizes. The export reports annotations that could not be placed and lets you open the result in Jerrivell PDF. [Download for Windows x64](installers/) · [PDM export guide](docs/SOLIDWORKS.md#export-an-annotated-pdm-review-pdf)

### 0.16.2A4 · PDM drawing history comparison

Select a SOLIDWORKS drawing in a registered PDM Professional vault view, then choose the baseline and target from the check-ins returned by PDM. When you select a target, the picker suggests the previous available check-in and lets you change both selections. The review shows added, removed, and changed drawing annotations, with uncertain matches flagged for review. The Windows client session supplies read access to the two drawing snapshots. [Windows installation](docs/QUICK_START.md) · [Drawing review guide](docs/SOLIDWORKS.md)

### 0.16.2A3 · Preserve PDF backgrounds during text edits

Page backgrounds and existing vector colors are preserved when recoloring original text, previewing text-line edits or saving the edited PDF. Single-page regression tests cover CMYK, Indexed colors, transparency, gradients and inline images. The editor reports an error when it cannot preserve an inline image. [Download 0.16.2A3 for Windows x64](installers/)

### 0.16.2A2 · Original content editor

The **Edit original content** panel keeps the object controls within reach and gives the inspector a single scroll area. Text editing, font settings, image tools and position fields adapt to narrower panels and shorter windows. Source text remains available to inspect and copy.

### 0.16.2A1 · SOLIDWORKS drawing review

Open **Drawing Review** and select an inch and a metric `.SLDDRW`. Licensed SOLIDWORKS 2026 reads dimensions, annotations and tolerances saved in the drawings in read-only Detailing mode, without resolving linked parts or assemblies. Results, evidence and marked PDF legends are available in English and Simplified Chinese. The results table fills the available window, and evidence opens on demand. [Drawing review guide](docs/SOLIDWORKS.md)

### Stable PDF baseline 0.16.1

- Selection outlines stay one CSS pixel wide at any supported zoom, including page crop and drawing comparison guides.
- Selection outlines stay thin and consistent across zoom levels and portrait or landscape previews. Polygon vertices stay round and selected content remains clear.
- Image repair previews align with the full source image, including when thumbnail dimensions are rounded.
- Moving the pointer off the image clears the eraser guide without a delayed frame bringing it back.

[Release notes and downloads](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.16.1) · [Validation](docs/VALIDATION.md)

### Download and open

1. Install the [Microsoft Edge WebView2 Evergreen Runtime (x64)](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) if it is missing. The installer expects the runtime to be present.
2. Download and run the unsigned Windows x64 installer. The branch download page includes SHA-256 checksums. [A-series installers](installers/) · [Stable installer](https://github.com/luxoep/JerrivellPDF/tree/main/installers)
3. Open **Jerrivell PDF** from the Windows Start menu. The installed app runs independently of the development toolchain.

### Work with PDFs

| Task | What you can do |
| --- | --- |
| Read and find | Open several PDFs in tabs, view two side by side or stacked, zoom each pane independently, and highlight matches in searchable text. |
| Organize and print | Rearrange, rotate, insert, merge, split or crop pages. Add page numbers or watermarks, review export details, and choose paper, color, DPI and print sides. |
| Edit and reuse | Add text, images, marks and stamps. Edit supported original text and images. Select a drawing feature with a closed curve and reuse it in another PDF. |
| Place a signature | Draw, type or import a visual signature. Placement records the device's date, time and UTC offset. |
| Review SOLIDWORKS drawings | Compare an inch and a metric `.SLDDRW` and export a marked PDF with the confirmed unit-conversion rules. |

Use **Save project** for an editable `.jvp` and **Save copy** for a PDF to share.

Search works on readable text layers. OCR is planned. Curve cuts and erasure can leave source data in the PDF. The time on a visual signature comes from the device clock. Drawing differences are visual review aids.

### Documentation

- [Quick start](docs/QUICK_START.md) · [Build from source](docs/BUILDING.md) · [Roadmap](docs/ROADMAP.md)
- [Stable release history](https://github.com/luxoep/JerrivellPDF/blob/main/docs/RELEASES.md) · [0.16.1 release notes](docs/RELEASE_NOTES.md) · [0.16.1 validation](docs/VALIDATION.md)
- [Publication and asset provenance](PUBLICATION.md) · [Licenses and notices](THIRD_PARTY_NOTICES.md)

The performance roadmap covers further reading improvements and optional GPU evaluation. [CPU and GPU acceleration plan](docs/ROADMAP.md#next-optimization--cpu-and-gpu-acceleration)

Report problems with the app version, Windows version and steps to reproduce. Use synthetic or authorized public samples. [GitHub Issues](https://github.com/luxoep/JerrivellPDF/issues)

## 简体中文

一个面向 PDF 文档和 SOLIDWORKS 工程图的 Windows 开源工作台。PDF 阅读、编辑、打印及工程图单位核对都在本机执行。

**SOLIDWORKS 试用分支。** A 系列在「图纸核对」工作区处理原生 `.SLDDRW`。常规 PDF 对 PDF 的对比工作区及稳定版安装包由 `main` 提供。[分支维护说明](docs/BRANCHES.md#简体中文)

### 0.16.2A8 · 图纸核对与工作区恢复

- 按约定的八组对照值校验 Ra，角度按度数核对。形位公差按框显示公差区、修饰符和有序基准。
- 分别核对说明文字、螺纹规格、孔径范围、孔深及螺纹深度，详情中高亮变化的文字。
- 两个窗口都可点击「最近」。PDF 可重开已保存文件和项目，恢复页码、缩放与分屏。图纸会重新核对并恢复筛选和导出范围。PDM 先核实库内文件和所选版本。

[Windows x64 安装包](installers/) · [升级与恢复](docs/QUICK_START.zh-CN.md#最近访问与恢复) · [图纸核对说明](docs/SOLIDWORKS.md#如何阅读结果)

### 0.16.2A7 · 改进 PDM 取档兼容性与完整性校验

历史对比和导出标注 PDF 时，程序会等待取档副本写入稳定。若 PDM 返回的完整副本仍可写，程序会在库外创建独立只读副本，核对两份文件的 SHA-256。报错会标出具体版本，区分未生成、空文件、文件占用和大小不符等原因。大小不符时会显示归档与实际字节数。[Windows x64 安装包](installers/) · [安装指引](docs/QUICK_START.zh-CN.md) · [副本校验说明](docs/SOLIDWORKS.md#pdm-副本校验)

### 0.16.2A6 · 改进慢速环境下的 PDM 取档

历史对比和导出标注 PDF 时，程序会为 PDM 加载插件和传输较大图纸留出时间，并显示当前版本、已等待时间和客户端窗口提示。超时与权限拒绝会分别说明。[Windows x64 安装包](installers/) · [PDM 取档排查](docs/SOLIDWORKS.md#能读取-pdm-历史但取档缓慢时)

### 0.16.2A5 · 导出 PDM 历史对比标注 PDF

完成版本对比后，选择「差异及待确认」或「全部标注」，再点击「导出标注 PDF」。底图取自所选目标版本，保留原纸幅和页序。导出后可查看未能放置的旁注数量，并在 Jerrivell PDF 中打开结果。[下载 Windows x64 安装包](installers/) · [PDM 导出说明](docs/SOLIDWORKS.md#导出-pdm-历史对比标注-pdf)

### 0.16.2A4 · PDM 图纸历史版本对比

在已注册的 PDM Professional 库视图中选一份 `.SLDDRW`，从 PDM 返回的签入记录中选择基准版和目标版。选定目标后默认建议前一个可用签入版本，两侧都可手动切换。结果按新增、删除和修改列出图纸标注，配对或读取证据不足的项目进入待确认。图纸副本通过 Windows 上已有的 PDM 登录读取。[Windows 安装指引](docs/QUICK_START.zh-CN.md) · [图纸核对指南](docs/SOLIDWORKS.md#简体中文)

### 0.16.2A3 · 修复原文编辑黑底

给原文改色、预览文字行修改和另存为 PDF 时，保留原页面背景和已有矢量颜色。单页回归测试涵盖 CMYK、索引色、透明度、渐变和内嵌图片。无法保留内嵌图片时，编辑器会提示错误。[下载 Windows x64 试用版 0.16.2A3](installers/)

### 0.16.2A2 · 编辑原文

「编辑原文」面板将对象控件保留在易于操作的位置，属性区统一滚动。文字编辑、字体设置、图像工具和位置字段适配窄面板及较矮窗口，来源原文可展开查看和复制。

### 0.16.2A1 · SOLIDWORKS 图纸核对

打开「图纸核对」，选择英制和公制的两份 `.SLDDRW`。程序使用本机已授权的 SOLIDWORKS 2026，以只读详图模式读取图纸内保存的尺寸、标注和公差，无需解析关联零件或装配体。核对结果、判定依据及标注 PDF 图例支持中英文切换。结果表随窗口展开，依据面板按需打开。[图纸核对说明](docs/SOLIDWORKS.md#简体中文)

### 稳定版基础功能 0.16.1

- 选区边框固定为 1 CSS 像素，覆盖页面裁剪及图纸对比等工具。
- 横纵预览和不同缩放下，选区轮廓保持细且一致；多边形顶点保持圆形，选中内容清晰可见。
- 图像修复预览按完整源图对齐，避免缩略图尺寸取整造成细小错位。
- 鼠标移出图像后及时清除橡皮擦引导圈，待执行帧不会让旧光标重新出现。

[发布说明与下载](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.16.1) · [发布验证](docs/VALIDATION.zh-CN.md)

### 下载并打开

1. 如本机缺少运行环境，先安装 [Microsoft Edge WebView2 Evergreen Runtime（x64）](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)。安装器使用系统已有的运行环境。
2. 下载并运行未签名的 Windows x64 安装包。分支下载页提供 SHA-256 校验值。[A 系列安装包](installers/) · [稳定版安装包](https://github.com/luxoep/JerrivellPDF/tree/main/installers)
3. 从 Windows 开始菜单打开 **Jerrivell PDF**。安装后的程序可独立运行，无需配置开发工具链。

### 常用操作

| 工作 | 可以做什么 |
| --- | --- |
| 阅读与查找 | 在选项卡打开多份 PDF，切换左右或上下分屏，各窗格独立缩放，在可检索正文上高亮命中。 |
| 整理与打印 | 调整页序、旋转、插入、合并、拆分和裁剪。添加页码或水印，检查导出内容，选择纸张、颜色、DPI 和单双面。 |
| 编辑与复用 | 新增文字、图片、标记和图章。修改受支持的原文字与图片，用闭合曲线提取图纸特征，在其他 PDF 复用。 |
| 制作签名 | 手写、键入或导入可视签名。放置时记录本机日期、时间和 UTC 偏移。 |
| SOLIDWORKS 图纸核对 | 原生读取英制和公制 `.SLDDRW`，按已确认的规则核对并导出公制标注 PDF。 |

用「保存项目」生成可继续编辑的 `.jvp`，用「保存副本」生成可分发的 PDF。

查找依赖已有文字层，离线 OCR 在规划中。曲线剪切和局部擦除可能保留底层数据。签名旁的时间来自本机时钟。图纸差异供人工复核。

### 文档入口

- [快速开始](docs/QUICK_START.zh-CN.md) · [从源码构建](docs/BUILDING.zh-CN.md) · [路线图](docs/ROADMAP.zh-CN.md)
- [稳定版索引](https://github.com/luxoep/JerrivellPDF/blob/main/docs/RELEASES.zh-CN.md) · [0.16.1 发布说明](docs/RELEASE_NOTES.zh-CN.md) · [0.16.1 发布验证](docs/VALIDATION.zh-CN.md)
- [发布材料与来源](PUBLICATION.md) · [第三方声明](THIRD_PARTY_NOTICES.md)

后续继续优化多文档阅读，并评估可选的 GPU 加速。[CPU 与 GPU 加速规划](docs/ROADMAP.zh-CN.md#下一步优化--cpu-与-gpu-加速)

反馈时请附软件版本、Windows 版本和复现步骤。示例请使用合成文件或获准公开的样本。[GitHub Issues](https://github.com/luxoep/JerrivellPDF/issues)

## License / 许可

Current project code, documentation and original synthetic fixtures use **MIT OR Apache-2.0**. Third-party components retain their own terms. Historical releases retain the license shipped with each version.

当前项目代码、文档与原创合成样本采用 **MIT OR Apache-2.0**。第三方组件适用各自许可，历史发布以该版本附带的许可为准。

[Project license / 项目许可](LICENSE) · [MIT](LICENSE-MIT) · [Apache-2.0](LICENSE-APACHE) · [Third-party licenses / 第三方许可](licenses/)
