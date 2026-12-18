<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->
# SOLIDWORKS drawing review

[简体中文](#简体中文) · [A-series installers](../installers/) · [Development branches](BRANCHES.md)

## Check and export a drawing pair

1. Open **Drawing Review**. Select or drag in a local inch source drawing and a metric target drawing, both saved as `.SLDDRW`.
2. Select **Start validation**. The CAD worker uses your licensed installation of SOLIDWORKS 2026 to read saved sheets and annotations in read-only Detailing Mode. This workflow uses the drawing's saved evidence and does not require resolving the associated part and assembly models.
3. Filter by annotation type or verdict. Open a result to see the observed labels, exact conversion, expected value, matching evidence and decision. Items with insufficient evidence require review.
4. Export **Differences and review items** or **All annotations**. SOLIDWORKS adds notes and a legend to a temporary copy of the metric drawing and exports PDF in the original paper sizes and sheet order. Red marks indicate differences, orange marks need review and blue marks passed. The export result reports how many notes could not be placed. Choose a new filename, then open the marked PDF in Jerrivell PDF.

The rules implemented in the A-series follow ConversionMaster 0.1.3. Dimensions and geometric tolerances use one fewer displayed decimal place than the inch annotation, and rounded integers may omit trailing zeros. Thread hole ranges round the lower limit up and the upper limit down. Angular values are retained, roughness uses eight Ra equivalence groups, pre- and post-plating annotations are checked separately, and mass and area follow the decimal places displayed on the metric drawing. Confirm questionable items against the drawing and applicable engineering rules.

## Compare versions from PDM

1. Sign in to the local SOLIDWORKS PDM Professional vault view in Windows. In **Drawing Review**, switch to **PDM version history** and choose one `.SLDDRW` from that view.
2. Check the connection and cached-version information, then choose a baseline and target. Both can be any listed version. The previous available check-in is suggested when you select a target. Use **Refresh history** after a check-in. The list shows available revision labels and the current workflow state provided by PDM.
3. For a change saved locally before check-in, choose **Saved local draft** when it is available. Save your edits in SOLIDWORKS first. Unsaved editor changes are outside a file-based review.
4. Compare the selected pair and inspect the added, removed, changed and review items. Both copies must use the same identifiable drawing unit, inches or millimeters. The comparison uses saved dimensions, tolerances and notes on matching sheets and views. Review flagged items with insufficient evidence or ambiguous matches. Review geometric outline changes separately.

The version picker lists the check-ins returned by PDM. The app retrieves the exact selected numbers to private temporary files outside the vault view and opens those copies in read-only Detailing Mode. The PDM cache, checkout and workflow state stay intact. If access, archive availability or the saved drawing data prevents a version from opening, the review reports the error.

## When PDM history loads but retrieval stalls

1. Install the full **0.16.2A6** package on each affected PC and sign in to its local PDM vault view. **PDM history loaded** confirms that the list was read. Access to the contents of each selected version is checked during retrieval.
2. Watch the version and elapsed time. A first retrieval can take longer while the client loads add-ins. If a PDM window is detected, press **Alt+Tab** to inspect the message. If an add-in reports an error, follow your site's PDM support instructions. The app never dismisses those prompts for you.
3. Comparison and PDF export share the same retrieval rules. A growing transfer, a new version or opening or closing the PDM window restarts the ten-minute inactivity timer. The whole retrieval has a 30-minute limit. You can cancel during retrieval.
4. If retrieval fails, record the version and any numeric error code. For an access denial, ask the vault administrator to verify access to that check-in. For a timeout, check the client prompts and archive connection. Refresh the history if the version is missing. The app never substitutes the cached or latest drawing.

## Export an annotated PDM review PDF

1. Complete a comparison in **PDM version history**. Choose **Differences and review items** or **All annotations**, then select **Export annotated PDF** and enter a new filename.
2. Jerrivell PDF retrieves the exact target again and verifies its bytes against the drawing that was compared. SOLIDWORKS places review notes and a legend on a temporary copy of that target and exports its sheets in their original order and paper sizes. If the target is a saved local draft, save any changes and run a new comparison before exporting.
3. Use the export receipt to check the pages, placed notes and notes without a placement, then select **Open PDF** to view the result in Jerrivell PDF. A removed annotation can lack a location on the target sheet. Review those items in the results table. Red indicates a difference, orange indicates an item to review, and blue indicates unchanged annotations when you export all annotations.

## Build and verify

- A-series version names such as `0.16.2A1` and `0.16.2A2` use build versions `0.16.2-a.1` and `0.16.2-a.2`. The app and installer names use the public A-series label.
- A full Windows package build uses the .NET 10 SDK and local SOLIDWORKS 2026 interop assemblies. Set `SOLIDWORKS_API_DIR` for a custom SOLIDWORKS installation. To build with PDM history support, install PDM Professional or set `SOLIDWORKS_PDM_API_DIR` to the local directory that contains `EPDM.Interop.epdm.dll`. The packaged CAD worker includes its .NET runtime and loads the vendor interop assemblies from the workstation. [Feature branch build guide](BUILDING.md)
- PDF reading, editing and printing remain available on workstations without SOLIDWORKS. When reporting a CAD issue, record the A-series version, SOLIDWORKS version and operation. Share only synthetic or approved public files.

## 简体中文

从 Jerrivell PDF 左侧打开「图纸核对」，选择或拖入已保存到本机的英制原图和公制目标图。使用已授权的 SOLIDWORKS 2026 在出详图模式读取两份 `.SLDDRW` 中已保存的图页和标注。核对以图面证据为准，缺少关键证据的条目进入待确认。点击「开始验证」，按标注类型和结论筛选。选中条目可查看图面实标、精确换算、应为值、配对依据和判定原因。

「差异及待确认」只导出需要处理的结果。「全部标注」同时标出通过项。SOLIDWORKS 在公制图临时副本上布置旁注和页内图例，再按原纸幅及页序生成 PDF。红色说明差异，橙色说明待确认，蓝色表示通过。导出结果会提示无法放置的旁注数。输出时请选择新的文件名。可在 Jerrivell PDF 主窗口打开导出的核对结果。

已确认的规则沿用 ConversionMaster 0.1.3。尺寸及形位公差按英制实标精度减一位，圆整后的整数允许省略末尾零。螺纹孔区间下限进位、上限舍去。角度保留数值，粗糙度按八组 Ra 对照，镀前与镀后分别核对，重量和面积按公制实标的小数位校验。证据不足时进入待确认，请按原图及适用的工程规则复核。

### 对比 PDM 历史版本

1. 在 Windows 的 SOLIDWORKS PDM Professional 客户端登录本机库视图。在「图纸核对」切换到「PDM 历史版本」，从该视图选择一份 `.SLDDRW`。
2. 查看连接及本机缓存版本，再分别选择基准版与目标版。两侧都可从列表任选版本，目标变更时默认带出前一个可用签入版本。签入后可点「刷新历史」。列表显示 PDM 提供的修订标签和当前工作流状态。
3. 若修改只保存在本机、还未签入，可在「本地已保存草稿」可用时选用它。先在 SOLIDWORKS 保存编辑，再从磁盘读取。
4. 点击对比并查看新增、删除、修改和待确认项。两份图纸的单位须可识别且一致，同为英寸或毫米。结果覆盖匹配图页和视图中已保存、可读的尺寸、公差和说明。遇到证据不足或匹配有歧义的项目时，按待确认项复核。轮廓几何变化需另外复核。

版本列表以 PDM 返回的签入记录为准。程序按选中的实际版本号取档，将副本保存在库外私有临时目录并以只读详图模式打开。PDM 缓存、签出和发布状态保持原样。若权限、归档状态或图纸保存的数据导致版本无法打开，界面会提示原因。

### 能读取 PDM 历史但取档缓慢时

1. 在受影响的电脑上安装 **0.16.2A6** 完整安装包，登录本机 PDM 库视图。「已读取 PDM 历史」表示已取得版本列表。能否读取每个版本的图纸内容，要在取档时确认。
2. 查看当前取档版本和已等待时间。首次取档时，客户端可能需要较长时间加载插件。若程序提示有 PDM 窗口，按 **Alt+Tab** 切换查看。遇到插件报错时，请按照所在单位的 PDM 支持流程处理。程序不会代为确认弹窗。
3. 历史对比和导出标注 PDF 使用相同的取档规则。传输量增加、开始取下一版、PDM 窗口打开或关闭，都会重新计算 10 分钟的无进展等待时间。单次取档总时限为 30 分钟，等待时可取消。
4. 取档失败时请记录版本号和界面显示的错误码。若明确提示拒绝访问，请联系管理员核对该签入版的读取权限。若提示超时，请检查客户端提示和归档服务器连接。若找不到所选版本，请刷新历史。程序不会用本机缓存或最新版替代所选版本。

### 导出 PDM 历史对比标注 PDF

1. 在「PDM 历史版本」完成对比，选择「差异及待确认」或「全部标注」，点击「导出标注 PDF」，填写新的文件名。
2. Jerrivell PDF 重新读取所选目标并核对文件内容，确认与参与对比的目标一致。SOLIDWORKS 在目标图纸的临时副本中布置旁注和图例，按目标图的原纸幅及页序导出。若目标是本地已保存草稿，编辑后请先保存，再重新对比和导出。
3. 导出完成后查看页数、已放置旁注和未能放置的数量，点击「打开 PDF」在 Jerrivell PDF 中查看结果。目标图上没有落点的删除项可在结果表中复核。红色表示差异，橙色表示待确认，导出全部标注时用蓝色表示未变化。

### 构建和验证

- 公开版本名从 `0.16.2A1` 开始递增为 `0.16.2A2` 等。构建工具分别使用兼容的 SemVer `0.16.2-a.1`、`0.16.2-a.2`。应用设置和分发文件名使用公开版本名。
- 完整的 Windows 构建需要 .NET 10 SDK 和工作站的 SOLIDWORKS 2026 Interop 程序集。自定义安装可通过 `SOLIDWORKS_API_DIR` 指定。构建 PDM 历史功能时，需安装 PDM Professional，或将 `SOLIDWORKS_PDM_API_DIR` 指向含有 `EPDM.Interop.epdm.dll` 的本机目录。安装包提供 CAD 进程及其 .NET 运行时，厂商 Interop 程序集由工作站加载。[分支构建指南](BUILDING.zh-CN.md)
- 未安装 SOLIDWORKS 时仍可阅读、编辑和打印 PDF。报告核对问题时请注明 A 系列版本、SOLIDWORKS 版本和操作步骤，并使用合成文件或获准公开的样本。
