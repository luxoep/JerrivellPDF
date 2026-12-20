<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->
# Reading and editing in Jerrivell PDF 0.17.0

[English](#english) · [简体中文](#简体中文) · [Download](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.17.0) · [All tools](QUICK_START.md)

## English

### Find the page controls

The main toolbar groups **Select text** and **Text box** beside **Remove**. A filled button and the On or Off label indicate the selection mode. The left navigation, PDF view and right editor start directly below the toolbar. The layout restores 33 pixels of vertical reading space.

Use the page field at the bottom to jump to a page. Hover over the page field to see the current source file in a merged document. Select a source in the sidebar to jump to it. When multiple pages are selected, click the selection count in the status bar to clear the selection.

### Navigate by heading

When a PDF contains usable bookmarks, **Outline** opens automatically. Click a title to go to its page. A chevron folds or expands a section. Type part of a title in the filter to find a destination, including inside a folded section. Clear the filter to see the hierarchy again. Use **Pages** for thumbnails or **Find** for text in the document.

- The reader follows local page destinations. It skips remote actions and links. It does not infer titles from typography or run OCR.
- Moving pages changes the displayed page numbers. A bookmark uses the first remaining copy of its original page. A heading whose target was removed can still group its remaining children.
- Navigation uses the source PDF embedded in a project when available. If a derived page is the only remaining source, that page may have no bookmarks. A newly exported PDF may omit the source outline.
- Very large outlines are limited to 4,096 visited entries, 32 hierarchy levels and about 256 KiB of title text per document. The list renders only the visible rows and a small buffer.

### Stamp while drawing

1. Choose **Mark → Polyline**. Click the first two points on the sheet.
2. Open **Stamp** in the toolbar. Add a stamp from the side panel. Drag it into place.
3. Choose **Resume marking**, add more points and press Enter. The stamp and line remain separate objects.

Only one tool receives a pointer gesture at a time. The unfinished line stays on the same mounted page while the panel is open. Finish a stroke before changing drawing tools, switching documents, scrolling the sheet out of view or closing the file. A saved project includes committed objects only.

### Edit original text

Choose **Edit original**. Click a text object to change its content, size, font or color. Double-click supported text, or use **Edit selected line**, to work with adjacent fragments as a line. Check the selected line and adjust spacing, alignment or style. Expand **Position and overflow** for frame controls.

The line preview shows only the base page. The app reapplies editable overlays and decorations after committing the line. Review the page with its stamps and added text before exporting. Undo restores the previous page plan. Grouping uses horizontal text positions. Outlined letters, scans, rotated text and nested objects may not support line editing.

Expand **Object list** for overlapping objects, individual paths and deleted objects. The list initially shows up to 50 rows. Use **Show more** for another group. For region editing and limitations, see [Erase and extract](EDITING-0.16.3.md).

### Reopen or keep edits

| What you need | How to do it | What is retained |
| --- | --- | --- |
| Resume reading | Close a tab with `Ctrl+W`, then use `Ctrl+Shift+T` or **History** (`Ctrl+H`) | A local path, page, zoom and reading position when available. The file must still exist. |
| Continue editing later | At the close prompt, select **Keep local draft and close** | A local copy in project format with source documents, page order and editable layers. Reopen it from **Recent files** and save a project. |
| Keep a named editable file | **Save project** (`Ctrl+Shift+S`) | A portable `.jvp` in a location you choose. Keep a separate backup. |
| Share a result | **Save copy** (`Ctrl+S`) | A PDF with placed content rendered on the page. Keep the project for further editing. |

**Local storage and privacy.** The user profile remembers up to 16 recent paths by default. Turn off **Remember local paths and positions** to clear them and stop recording new paths. History does not store page images. Password-protected documents are excluded from file history and draft saving. The original files stay in place.

A draft contains document content and can be read by anyone with access to its files. Drafts are stored in the application's local data folder under `recovery-v1`. They are distinct from file history. Remove one using the trash icon and **Delete draft**. The limit is 12 drafts. An unsuccessful draft save leaves the tab open. A restored draft remains in the list until removed, even if you save it as a project. If document copies are restricted, keep a project only in a location permitted by your policy.

**Recovery boundaries.** Closing without saving discards edits. Only drafts you explicitly keep are saved. Unexpected exits, undo history, unfinished input and split arrangements are outside this release's recovery scope.

### Validation

- The updated 0.17.0 installer replaced the original 0.17.0 installation on Windows x64. The main toolbar stayed 36 CSS pixels high across 80 English and Chinese layout checks, at widths from 1,000 to 1,920 pixels. There was no gap above either editor.
- In the installed application, we switched between original editing, text boxes and text selection with the sidebar open and collapsed. We used the bottom page field to jump to page 137 of a 274-page copy, cleared the selection of all pages, changed zoom and reopened the file at page 137.

- The build passed 34 front-end groups, 98 Rust tests and 10 native integration groups. All 10 groups also passed against the upgraded Windows x64 installation. The default PDF handler stayed unchanged. The Windows dependency license check passed.
- 144 browser cases covered the interface, with simulated native calls where needed. Cases included a large outline, switching from a polyline to a stamp and back, a failed draft write, and reopening a tab at the saved page and zoom.
- During the initial 0.17.0 release check, a generated four-page document opened with a nested outline. After editing a line under a highlight and adding a stamp, closing with a draft, quitting and reopening returned to page 2. An independent read of the draft confirmed that the replacement text was selectable and both overlays had distinct IDs.
- A local 274-page test document had no usable bookmarks. The outline check agreed with a second reader on both documents. All 277 pages of a rearranged and edited export matched the expected renders when reopened. The input was unchanged.
- Print raster checks passed. The optional read-only printer check passed with OneNote (Desktop). The initial 0.17.0 test could not read Microsoft XPS Document Writer settings on this PC (Windows error 3). No physical print job was submitted.

## 简体中文

### 查找常用操作

「选字」和「文本框」已移到主工具栏的「删除」右侧。选字开启时按钮有实色底和「已开启」提示。左侧导航、阅读区和右侧编辑面板紧贴工具栏下沿，省去重复的文件名和页码栏，阅读区域增加 33 像素高度。

在底部输入页码并按 Enter 跳页。合并多份文件时，悬停在页码框上可查看当前来源文件名，也可从左侧列表切换来源。选中多页后，点击底部状态栏里的选中页数即可清除选择。

### 按标题阅读

PDF 带有可用书签时，左侧自动显示「目录」。点击标题跳到对应页面，点击箭头折叠或展开章节。输入部分标题即可筛选，包括已折叠章节中的目标。清空筛选可回到原来的层级。整理页面时切换到「页面」，搜索正文时使用「查找」。

- 只读取指向当前文件页面的书签，跳过外部动作和链接。没有可用书签时显示缩略图。当前版本不根据字号猜测章节，也不调用 OCR。
- 移动页面后目录页码同步更新。复制同一页时，书签跳到保留下来的第一份。父标题的目标页被删除时，仍可作为子章节的分组。
- 重开项目时可从内嵌源文档读取目录。如果只剩下重新生成的页面，原始书签可能不再可用。另存 PDF 也可能丢失原目录。
- 每个文件最多访问 4,096 项、32 层，标题文本总计约 256 KiB。列表只绘制可见行和少量相邻行。

### 画线过程中盖章

1. 在「标记」中选「折线」，在图上点击前两个节点。
2. 点顶部「图章」，从右侧面板添加图章，再拖到合适的位置。
3. 点击「继续标记」，补上剩余节点，按 Enter 完成。图章和折线仍能分别调整。

一次鼠标操作由一个工具接收。打开面板时，同页尚未完成的折线会暂时保留。切换绘图工具、切换文档、将该页滚出视野或关闭文件前，请先完成绘制。项目只保存已提交的内容。

### 直接编辑原文

选择「编辑原文」，单击文字即可修改内容、字号、字体或颜色。双击支持的文字，或点「编辑所在文字行」，可一起处理相邻的文字片段。确认选中的行，再调整字距、对齐和样式。需要精调时展开「位置和溢出设置」。

文字行预览只展示原文层。应用后，图章、标记、新增文字和页面装饰会重新叠加。请在主页面检查最终位置，必要时撤销。文字行按横向文字的位置组合。轮廓字、扫描图片、旋转文字和嵌套对象可能无法按行编辑。

选不到对象时，展开「对象列表」查找重叠内容、矢量线条或已删除对象。首次最多显示 50 项，点击「显示更多」继续载入。局部擦除和提取操作见[选区使用说明](EDITING-0.16.3.md#简体中文)。

### 恢复阅读与保留修改

| 目的 | 操作 | 保留的内容 |
| --- | --- | --- |
| 继续阅读 | 按 `Ctrl+W` 关闭，按 `Ctrl+Shift+T` 恢复，或按 `Ctrl+H` 查看历史记录 | 本机文件路径、页码、缩放和可取得的阅读位置。文件需仍在原处。 |
| 稍后接着编辑 | 关闭时选「保留本机草稿并关闭」 | 本机保存包含源文档、页序与可编辑图层的项目副本。从首页恢复后可另存项目。 |
| 长期保留可编辑文件 | 「保存项目」或 `Ctrl+Shift+S` | 自选位置的 `.jvp` 项目。重要项目请另行备份。 |
| 分发结果 | 「保存副本」或 `Ctrl+S` | 导出已渲染新增内容的 PDF。后续编辑请保留项目文件。 |

**本地存储与隐私。** 默认在当前用户配置中保留最近 16 个文件的路径记录。关闭「记住本机路径和阅读位置」会清空路径并停记。历史记录不存页面图像。受密码保护的文档不记入文件历史，也不提供草稿保存。原文件不受影响。

草稿含有文档内容，能够访问这些文件的人也能读取它们。文件位于应用本地数据目录下的 `recovery-v1` 文件夹，最多保留 12 份。清空路径记录不会删除草稿。要删除某份草稿，点击对应的垃圾桶，再点「删除草稿」。写入失败时选项卡会保留。恢复并另存项目后，原草稿仍在，直到手动删除。如果图纸副本受管控，请仅在获得许可时将项目保存到指定位置。

**恢复范围。** 选择「不保存」会放弃修改。只有主动保留的草稿才会写入本机。当前版本不自动恢复异常退出时尚未保存的修改，也不恢复撤销历史、未提交输入和分屏布局。

### 验证

- Windows x64 上用本次安装包覆盖安装首发 0.17.0。中英文界面共核验 80 种布局，窗口宽度覆盖 1,000 至 1,920 像素。主工具栏保持 36 个 CSS 像素高，两种编辑面板上方均无空隙。
- 在安装版中切换编辑原文、文本框和选字，测试收起和展开侧栏。使用底部页码跳转到 274 页文档副本的第 137 页，选中全部页面后从状态栏取消选择。调整缩放并关闭重开，仍定位在第 137 页。

- 构建验证通过前端 34 组、Rust 98 项和原生集成 10 组。Windows x64 覆盖升级后，安装版再次通过全部 10 组原生集成测试，默认 PDF 打开方式保持不变。Windows 依赖许可检查通过。
- 144 项浏览器用例覆盖界面交互，部分用例模拟原生调用。测试包括长目录、折线绘制中切换图章再续画、草稿写入失败以及重开后恢复页码和缩放。
- 首发版实测时，打开带嵌套书签的四页测试文档后自动显示目录。在第 2 页添加高亮和图章、修改文字行，保留草稿、退出程序、重启并恢复后回到第 2 页。独立读取草稿确认新文字可选取，高亮与图章的对象编号各自独立。
- 本机另测一份没有可用书签的 274 页文档。两种读取方式对两份文档的书签目标判断一致。调整页序并编辑后导出 277 页，重新打开逐页核对渲染结果均符合预期，原文件未改动。
- 打印图像生成通过验证。另行运行的只读打印驱动测试在 OneNote (Desktop) 上通过。首发版测试时本机无法读取 Microsoft XPS Document Writer 设置，Windows 返回错误 3。未提交实体打印任务。
