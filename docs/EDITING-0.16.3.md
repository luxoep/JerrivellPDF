<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->
# Editing a page in Jerrivell PDF 0.16.3

[English](#english) · [简体中文](#简体中文) · [Quick start](QUICK_START.md) · [Release files](../PUBLICATION.md)

## English

### Choose the right tool

| What you need | Tool | Result |
| --- | --- | --- |
| Hide part of a scanned image and keep independent text and lines | **Edit original → Erase page regions → Clip images** | A clip exposes the material underneath without resampling the whole page. Text or lines inside an embedded drawing may be part of the clipped group. |
| Hide a note that mixes text, lines and images on white paper | **White cover** in the same dialog | A white shape covers the base content. Toggle the preview to check the edges. A white patch will stand out on colored paper. |
| Remove one recognized object | **Edit original** | Select a supported object and press `Delete`. Check the selected object first, especially on imported drawings. |
| Repair pixels in a single picture | Select an editable image in **Edit original** and open **Image crop / eraser** | Work on the image itself. Do this before clipping the image if you need both changes. |
| Reuse a detail elsewhere | **Edit original → Extract or cut feature** | Copy keeps the source visible. Cut covers its location with white. The fragment retains the paper within its outline. |

**Keep a separate original.** Clips, white fills and cuts can leave hidden, searchable or recoverable data in the document. Never use them to redact confidential information. Keep the project file private as well.

### Adjust a selection

1. Save a project checkpoint with `Ctrl+Shift+S` before changing the base page. Open **Erase page regions** from **Edit original** or **Mark**. Added marks, overlays, page numbers and watermarks are hidden while you select the base content. They remain in the workspace.
2. Choose a rectangle, ellipse, polygon, lasso or freeform curve. For a curve, release to pause, draw the next segment, then close the outline with **Close curve** or `Enter`. Press `Esc` to cancel an unfinished outline.
3. Use `Ctrl+wheel` to inspect the edges. Drag a region to move it, or use any of its eight handles to resize it. With the preview focused, use arrow keys to nudge the selection and `Shift` with an arrow for a larger step.
4. **Add regions** allows up to 16 regions per operation. Hold `Shift` while starting inside an existing region. Use **Active region** to reach an obscured selection. Remove just that selection with `Delete`. Use `Ctrl+Z` and `Ctrl+Y` to undo and redo selection changes.
5. Apply once. In the reader, `Ctrl+Z` undoes the whole operation. Use **Save project** to continue working and **Save copy** to export a PDF. A project can reopen a modified page, but its editing history and the individual handles of applied regions are not saved.

**If clipping has no visible effect**, check whether the target is independent text or a vector path. Select the object directly or use **White cover** for white paper. The orange selection shows the area being targeted. It cannot predict the exact material underneath an image. For an existing mark, edit the mark itself.

### How the reader updates

- The reader retains the last complete image and its corresponding overlays during an edit to the same sheet. The incoming page and foreground images decode together. A thumbnail cannot replace the sharp frame during the edit. A failed decode evicts the failed entry so **Retry** can request fresh pixels.
- Selecting an object keeps the reading view. Moving it starts a separate drag preview. Rust prepares one temporary page and renders the lower, moving, upper and foreground layers. Pointer movement repositions the prepared layers in the viewer.
- During object inspection, PDFium analyzes text once per immutable page state. The editor releases that snapshot before changing objects and skips the second inspection when the page has no edits.
- The sidebar groups edited pages by the original document, even if two files have the same name. Thumbnails and the export list show the source page number. The separate internal PDF used to render a replacement page does not add an entry. New projects store these groups using project-local page IDs. Older projects with no such information may still list a previously generated page separately.

### Validation

For a full-page text preview, select a line in the text line editor, scroll to the bottom of the settings column and click **Generate result preview**.

**Scope.** The Windows x64 release passed 34 frontend test groups, 97 Rust tests and 10 native integration groups. We reran the native groups with the installed executable and bundled PDFium. We checked exported files independently in seven groups including print rasterization. The installation kept the existing Windows default PDF handler.

| Test | Observed result |
| --- | --- |
| Browser UI | 138 cases with synthetic documents or native responses, plus three object-edit cases. At display scale factors of 1, 2 and 3, delaying the replacement raster produced one switch from the previous image to the new image during the sampled edit. No blank frame was observed. None of the 48 preview layouts redrew continuously at rest. |
| Local document | The installed app opened a private copy of a 274-page file. We checked selection, object movement, two-region white cover, undo and redo. Native tests verified search and rendered all 274 thumbnails. The original file hash was unchanged. |
| Color, text and clipping | Ten color and spacing scenarios passed, including CMYK, indexed colors, shadings and a multipage file. Two erase modes across four rotations left sampled pixels outside their selections unchanged. A three-region image clip retained the original 6,593 × 1,289 image and searchable text. The clipped image could no longer be edited directly with the pixel tool. |
| Project and export | A 277-page project reopened, accepted another edit and reopened again. The exported PDF matched the expected renders on all 277 pages. Eight pages were checked at 600 pixels wide and the other 269 at 120 pixels wide. This test does not check every pixel at every zoom. |
| Drawing comparison | A separate local drawing compared equal to itself at 150, 300 and 600 DPI. The tool detected a controlled change on a copy. The main reader still rendered after comparison closed. |

**Local performance sample.** Each cell shows the median of three timed native requests in milliseconds on the same Windows PC, on page 137 with 952 objects. Both builds used the same PDFium. The returned data matched by hash. These numbers exclude file opening and display time and do not predict performance on other files.

| Operation | 0.16.2 (ms) | 0.16.3 (ms) |
| --- | ---: | ---: |
| Inspect objects before editing | 2,884.8 | 51.1 |
| Inspect objects after a color edit | 2,977.9 | 91.1 |
| Prepare layers for a 1,200-pixel-wide drag preview | 3,086.5 | 91.6 |

**Printing limits.** Preview, raster output and the OneNote desktop driver check passed. The driver accepted single-sided settings and declined unsupported duplex settings before submission. The separate Windows XPS driver failed to return its settings with Windows error 3. We did not change that driver, send print jobs or test output on paper. Results apply to this PC and the tested documents.

## 简体中文

### 按需求选择工具

| 需要处理的内容 | 入口 | 效果和限制 |
| --- | --- | --- |
| 清掉扫描图的一部分，同时保留独立文字和线条 | 「编辑原文 → 页面局部擦除 → 裁掉图片内容」 | 裁掉选区内的图片显示，露出下层，整页不重新采样。嵌入图形内部的文字和线条可能随整组一起被裁掉。 |
| 白纸上的文字、线条和图片混在一起 | 同一窗口中的「白底覆盖」 | 在底页上覆盖白色形状。可切换预览检查边缘。彩色背景上会留下白块。 |
| 删除能单独选中的对象 | 「编辑原文」 | 先核对选中的对象，再按 `Delete` 删除。导入的图纸可能把多条线合成同一个对象。 |
| 修补一张图片内的像素 | 在「编辑原文」中选中可编辑图片，打开「图片裁切 / 橡皮擦」 | 直接处理图片。若还要裁掉图片内容，建议先修补，再裁切。 |
| 将图纸细节复用到别处 | 「编辑原文 → 提取或剪切特征」 | 复制会保留原位置的内容，剪切会用白色遮住原位置。片段内部保留原纸底。 |

**请另存原件。** 裁掉、覆盖或剪切后，原内容仍可能被搜索或恢复。请勿用这些工具给敏感信息脱敏，项目文件也要按原文件的保密要求保管。

### 调整选区

1. 修改底页前先按 `Ctrl+Shift+S` 保存一份项目。从「编辑原文」或「标记」打开「页面局部擦除」。选区窗口暂时隐藏已添加的标记、文字、图片、页码和水印，应用后这些内容仍保留在工作区。
2. 选择矩形、椭圆、多边形、自由套索或自由曲线。画曲线时可松手暂停，再接着画。完成后点「闭合曲线」或按 `Enter`，按 `Esc` 可取消尚未完成的轮廓。
3. 用 `Ctrl+滚轮` 放大查看边缘。拖动选区移动，拖动八个控制点调整大小。焦点在预览内时，用方向键微调，按住 `Shift` 加方向键可加大步长。
4. 开启「叠加选区」后，一次最多处理 16 个区域。想从已有选区内部起画，按住 `Shift` 再拖动。重叠时用「当前选区」切换，按 `Delete` 仅移除当前区域。`Ctrl+Z` 撤销，`Ctrl+Y` 重做。
5. 应用后，主界面的 `Ctrl+Z` 可一次撤销整组操作。以后还要编辑时选「保存项目」，需要导出 PDF 时选「保存副本」。项目能重新打开修改后的页面，撤销历史和已应用选区的控制点不会随项目保存。

**如果裁掉图片后看不出变化**，先检查目标是否为独立文字或矢量线条。可直接编辑对象，白纸上也可选「白底覆盖」。橙色范围表示选区，裁掉后具体露出什么取决于下层内容。要改已添加的标记，请直接选中该标记。

### 页面更新原理

- 编辑同一页时，阅读器保留上一张完整画面及其匹配的叠加内容。新底图和前景全部解码后再一起显示，避免低清缩略图插入中间。解码失败时清除对应的缓存，点「重试」会重新请求画面。
- 单击只选中对象，实际拖动才启用拖动预览。Rust 在同一张临时页面上分层绘制底层、移动对象、上层和前景，鼠标移动时由界面调整这些图层的位置。
- 检查原有对象时，同一页面状态只解析一次文字层。修改对象前先释放这份结果。没有原文修改的页面省去第二次检查。
- 左栏按原文档分组，即使有两个同名 PDF，也能分开显示。缩略图和导出列表保留来源页码。替换单页时生成的内部 PDF 不会多占一项。新保存的项目通过项目内的页面标识保存分组。旧项目若缺少这部分信息，以前生成的页面仍可能单独列出。

### 验证

文字行编辑的整页预览需要手动生成。选中文字行后，滚动到参数栏底部，点击「生成结果预览」。

**测试范围。** Windows x64 版本通过了 34 组前端检查、97 项 Rust 测试和 10 组原生集成测试。安装后又用实装程序和随附的 PDFium 重跑了 10 组集成测试。另做 7 组导出文件独立检查，包含打印图像。覆盖安装保留了 Windows 原有的 PDF 默认打开方式。

| 测试内容 | 观察结果 |
| --- | --- |
| 界面 | 用合成文档或模拟后端响应完成 138 个用例，另测 3 个原文编辑用例。在 1、2、3 倍显示缩放下人为延迟底图，采样期间只从旧图切换到新图一次，未观察到空白帧。48 种预览布局静置后均未持续重绘。 |
| 本地多页文档 | 用安装版打开 274 页文档副本，检查选区、对象移动、两处白底覆盖、撤销与重做。原生测试验证了搜索并生成了全部 274 页的缩略图。原文件校验值未变。 |
| 颜色、文字与局部擦除 | 10 组颜色和字距测试通过，覆盖 CMYK、索引色、渐变和多页文档。两种擦除方式分别验证四个旋转角度，选区外采样像素未变。三处图片裁切保留了 6,593 × 1,289 原图及可搜索文字。裁切后该图片无法再直接用像素工具编辑。 |
| 项目与导出 | 277 页项目重开后可继续修改、保存和再次打开。导出的 277 页 PDF 与预期画面逐页一致。前 8 页按 600 像素宽核对，余下 269 页按 120 像素宽核对。检查范围未覆盖所有缩放倍率的全部像素。 |
| 图纸对比 | 另一份本地图纸在 150、300、600 DPI 下与自身对比均无差异。改动副本后能检出变化，关闭对比后主阅读器仍可渲染。 |

**本机性能样本。** 使用相同电脑、相同 PDFium 和同一文件的第 137 页，共 952 个对象。每项计时 3 次，表内为中位数。两版返回内容的校验值相同。耗时只覆盖原生请求，不含打开文件和屏幕显示时间，其他文档的表现会不同。

| 操作 | 0.16.2（毫秒） | 0.16.3（毫秒） |
| --- | ---: | ---: |
| 检查原有对象 | 2,884.8 | 51.1 |
| 改色后再次检查 | 2,977.9 | 91.1 |
| 生成宽 1,200 像素的拖动预览图层 | 3,086.5 | 91.6 |

**打印限制。** 打印预览、打印图像和 OneNote 桌面驱动检查通过。驱动接受单面设置，对不支持的双面请求在提交前给出提示。另测 Windows XPS 驱动时，系统读取设置返回错误 3。未修改该驱动、未发送打印任务，也未验证实体出纸。以上结果只代表本机和本次测试的文件。
