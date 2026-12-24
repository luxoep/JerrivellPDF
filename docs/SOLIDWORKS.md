<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->
# SOLIDWORKS drawing review

[简体中文](#简体中文) · [A-series installers](../installers/) · [Development branches](BRANCHES.md)

## Check and export a drawing pair

1. Open **Drawing Review**. Select or drag in a local inch source drawing and a metric target drawing, both saved as `.SLDDRW`.
2. Select **Start validation**. The CAD worker uses your licensed installation of SOLIDWORKS 2026 to read saved sheets and annotations in read-only Detailing Mode. This workflow uses the drawing's saved evidence and does not require resolving the associated part and assembly models.
3. Filter by annotation type or verdict. Open a result to see the observed labels, exact conversion, expected value, matching evidence and decision. Items with insufficient evidence require review.
4. Export **Differences and review items** or **All annotations**. SOLIDWORKS adds notes and a legend to a temporary copy of the metric drawing and exports PDF in the original paper sizes and sheet order. Red marks indicate differences, orange marks need review and blue marks passed. The export result reports how many notes could not be placed. Choose a new filename, then open the marked PDF in Jerrivell PDF.

The rules implemented in the A-series follow ConversionMaster 0.1.3. Dimensions and geometric tolerances use one fewer displayed decimal place than the inch annotation, and rounded integers may omit trailing zeros. Thread hole ranges round the lower limit up and the upper limit down. Angular values are retained, roughness uses eight Ra equivalence groups, pre- and post-plating annotations are checked separately, and mass and area follow the decimal places displayed on the metric drawing. Confirm questionable items against the drawing and applicable engineering rules.

## Reading the results

- **Ra** uses the following µin → µm pairs. 500 → 12.5, 250 → 6.3, 125 → 3.2, 63 → 1.6, 48 → 1.2, 32 → 0.8, 16 → 0.4 and 4 → 0.1. The exact column uses 0.0254. The expected column uses the table. A single printed value can occupy either native limit slot. Separate printed limits keep their roles. Unlabelled numeric notes, unknown parameters and values outside the table need review.
- **Angles** keep their original degrees. Decimal equivalents such as 90° and 90.00° match. The reader recognizes the SOLIDWORKS degree tag, decimal angle tolerances and mixed diameter/angle notes. Check overridden values and degrees/minutes/seconds manually.
- **GD&T** shows readable frames in drawing order. Compare the symbol, diameter indicator, tolerance, material modifiers and datum order. Multi-frame values are converted individually. If a frame cannot be displayed faithfully, inspect the original annotation.
- **Notes and threads** preserve wording, identifiers, quantities, thread family, pitch or threads per inch, and class. Only the associated dimensional fields are converted. For example, 3/8-16 UNC-2B stays unchanged while a .307–.326 in hole range becomes 7.80–8.28 mm. Read drill and thread depths separately. A changed title-block date appears as a text difference.

The inch-to-millimeter rules apply to drawing pairs. PDM history checks saved annotations in the same unit. **Recent** reruns a completed review on the files currently available. [Restore instructions](QUICK_START.md#recent-files-and-restore)

## Compare versions from PDM

1. Sign in to the local SOLIDWORKS PDM Professional vault view in Windows. In **Drawing Review**, switch to **PDM version history** and choose one `.SLDDRW` from that view.
2. Check the connection and cached-version information, then choose a baseline and target. Both can be any listed version. The previous available check-in is suggested when you select a target. Use **Refresh history** after a check-in. The list shows available revision labels and the current workflow state provided by PDM.
3. For a change saved locally before check-in, choose **Saved local draft** when it is available. Save your edits in SOLIDWORKS first. Unsaved editor changes are outside a file-based review.
4. Compare the selected pair and inspect the added, removed, changed and review items. Both copies must use the same identifiable drawing unit, inches or millimeters. The comparison uses saved dimensions, tolerances and notes on matching sheets and views. Review flagged items with insufficient evidence or ambiguous matches. Review geometric outline changes separately.

The version picker lists the check-ins returned by PDM. The app retrieves the exact selected numbers to private temporary files outside the vault view and opens those copies in read-only Detailing Mode. The PDM cache, checkout and workflow state stay intact. If access, archive availability or the saved drawing data prevents a version from opening, the review reports the error.

## When PDM history loads but retrieval stalls

1. Install the full **0.16.2A8** package on each affected PC and sign in to its local PDM vault view. **PDM history loaded** confirms that the list was read. Access to the contents of each selected version is checked during retrieval.
2. Watch the version and elapsed time. A first retrieval can take longer while the client loads add-ins. If a PDM window is detected, press **Alt+Tab** to inspect the message. If an add-in reports an error, follow your site's PDM support instructions. The app never dismisses those prompts for you.
3. Comparison and PDF export share the same retrieval rules. A growing transfer, a new version or opening or closing the PDM window restarts the ten-minute inactivity timer. The whole retrieval has a 30-minute limit. You can cancel during retrieval.
4. If retrieval fails, record the version and any numeric error code. For an access denial, ask the vault administrator to verify access to that check-in. For a timeout, check the client prompts and archive connection. Refresh the history if the version is missing. The app never substitutes the cached or latest drawing.

## PDM copy checks

After the PDM client returns, Jerrivell PDF allows up to five seconds per version for the file to appear and settle. It checks the selected version, check-in time and byte count. The file must be local, nonempty and readable without a concurrent writer. If the copy is still writable, Jerrivell PDF creates a separate read-only file outside the vault and compares its SHA-256 with the retrieved bytes. The app checks the hash before and after reading and checks the target again for export. This detects changes after retrieval. It does not certify the contents of the server archive.

| Message | Next step |
| --- | --- |
| Missing, empty or still changing | Check PDM client prompts and retry. If it repeats, ask the administrator to verify that check-in. |
| Invalid archive size, byte count mismatch or SHA-256 mismatch | Refresh history and retrieve again. Record the version and any expected and received byte counts. The app stops before using a failed copy. |
| File busy or local access denied | Wait for the other program to release the file or check access to the Windows temporary folder. Vault access errors are reported separately. |
| Unsupported path, write failure or read-only failure | Check free disk space and temporary folder access. Use local storage outside synced folders and links. Leave the vault drawing and its cached attributes unchanged. |

**A7 verification.** On one Windows workstation, two real drawing pairs were compared using the installed build and again with the retrieved temporary files deliberately left writable in an isolated test. All four version hashes and both sets of comparison results matched. The annotated PDFs rendered identically at 96 dpi for each pair. The tests covered both export scopes and left the local drawing files, cached versions and checkout states unchanged. Check the export receipt for notes without a placement.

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

### 如何阅读结果

- **Ra 粗糙度**按八组 µin → µm 对照。500 → 12.5、250 → 6.3、125 → 3.2、63 → 1.6、48 → 1.2、32 → 0.8、16 → 0.4、4 → 0.1。「精确换算」使用 0.0254，「公制应为」使用对照表。单值符号兼容上下限栏位差异，双值保留上下限含义。缺少参数依据的纯数字说明、其他参数和表外值需人工确认。
- **角度**保持原始度数，90° 与 90.00° 等值。识别 SOLIDWORKS 度数标记、十进制角度公差，以及同一说明中的直径和角度。覆盖值和度分秒格式仍需复核。
- **形位公差**按图面顺序显示可读的公差框，核对形位符号、直径标记、公差值、材料条件修饰符和基准顺序。多框逐个换算，不能可靠还原的内容请查看原标注。
- **文字与螺纹孔**核对措辞、编号、孔数量、螺纹系列、牙数或螺距及等级，仅换算关联的尺寸。例如 3/8-16 UNC-2B 保持原规格，孔径 .307–.326 in 对应 7.80–8.28 mm。孔深和螺纹深度分别核对。标题栏日期变化属于文字差异。

英制转公制规则用于两张图纸之间的核对。PDM 历史对比仍按相同单位检查两个版本保存的标注。「最近」会使用当前可读取的文件重新运行已完成的对比。[恢复指引](QUICK_START.zh-CN.md#最近访问与恢复)

### 对比 PDM 历史版本

1. 在 Windows 的 SOLIDWORKS PDM Professional 客户端登录本机库视图。在「图纸核对」切换到「PDM 历史版本」，从该视图选择一份 `.SLDDRW`。
2. 查看连接及本机缓存版本，再分别选择基准版与目标版。两侧都可从列表任选版本，目标变更时默认带出前一个可用签入版本。签入后可点「刷新历史」。列表显示 PDM 提供的修订标签和当前工作流状态。
3. 若修改只保存在本机、还未签入，可在「本地已保存草稿」可用时选用它。先在 SOLIDWORKS 保存编辑，再从磁盘读取。
4. 点击对比并查看新增、删除、修改和待确认项。两份图纸的单位须可识别且一致，同为英寸或毫米。结果覆盖匹配图页和视图中已保存、可读的尺寸、公差和说明。遇到证据不足或匹配有歧义的项目时，按待确认项复核。轮廓几何变化需另外复核。

版本列表以 PDM 返回的签入记录为准。程序按选中的实际版本号取档，将副本保存在库外私有临时目录并以只读详图模式打开。PDM 缓存、签出和发布状态保持原样。若权限、归档状态或图纸保存的数据导致版本无法打开，界面会提示原因。

### 能读取 PDM 历史但取档缓慢时

1. 在受影响的电脑上安装 **0.16.2A8** 完整安装包，登录本机 PDM 库视图。「已读取 PDM 历史」表示已取得版本列表。能否读取每个版本的图纸内容，要在取档时确认。
2. 查看当前取档版本和已等待时间。首次取档时，客户端可能需要较长时间加载插件。若程序提示有 PDM 窗口，按 **Alt+Tab** 切换查看。遇到插件报错时，请按照所在单位的 PDM 支持流程处理。程序不会代为确认弹窗。
3. 历史对比和导出标注 PDF 使用相同的取档规则。传输量增加、开始取下一版、PDM 窗口打开或关闭，都会重新计算 10 分钟的无进展等待时间。单次取档总时限为 30 分钟，等待时可取消。
4. 取档失败时请记录版本号和界面显示的错误码。若明确提示拒绝访问，请联系管理员核对该签入版的读取权限。若提示超时，请检查客户端提示和归档服务器连接。若找不到所选版本，请刷新历史。程序不会用本机缓存或最新版替代所选版本。

### PDM 副本校验

PDM 客户端返回后，程序为每个版本最多等待 5 秒，确认文件已生成且写入稳定。程序核对所选版本号、签入时间和字节数，要求副本位于本机、非空且读取时没有其他程序写入。若副本仍可写，程序会在库外创建独立只读副本，核对两者的 SHA-256。程序还会在读取前后校验文件，导出时重新校验目标版。这些检查可以发现取档后的内容变化，无法证明服务器上的原始归档本身正确。

| 界面提示 | 建议操作 |
| --- | --- |
| 未生成、空文件或仍在变化 | 查看 PDM 客户端提示并重试。若反复出现，请管理员检查对应签入版。 |
| 归档大小无效、字节数不符或 SHA-256 不一致 | 刷新历史后重新取档，记录版本号和提示中的归档、实际字节数。校验失败的文件不会继续用于校审。 |
| 文件占用或本机拒绝访问 | 等待其他程序释放文件，或检查 Windows 临时目录的访问权限。PDM 库拒绝访问会单独提示。 |
| 路径不支持、创建失败或无法保持只读 | 检查本机剩余空间和临时目录权限，确认目录位于本机且不经过同步目录或链接。请保留库内原图和缓存的文件属性。 |

**A7 实测范围。** 在一台 Windows 工作站上，分别用安装版直接取档和在隔离测试中将临时副本设为可写，完成两张真实工程图的历史对比。四个版本的文件校验值和两组对比结果均一致。两种导出范围都经过测试，每张图两次导出的 PDF 按 96 DPI 渲染后逐像素一致。本机图纸文件、缓存版本和签出状态均未变化。未放置的旁注数量请查看导出结果。

### 导出 PDM 历史对比标注 PDF

1. 在「PDM 历史版本」完成对比，选择「差异及待确认」或「全部标注」，点击「导出标注 PDF」，填写新的文件名。
2. Jerrivell PDF 重新读取所选目标并核对文件内容，确认与参与对比的目标一致。SOLIDWORKS 在目标图纸的临时副本中布置旁注和图例，按目标图的原纸幅及页序导出。若目标是本地已保存草稿，编辑后请先保存，再重新对比和导出。
3. 导出完成后查看页数、已放置旁注和未能放置的数量，点击「打开 PDF」在 Jerrivell PDF 中查看结果。目标图上没有落点的删除项可在结果表中复核。红色表示差异，橙色表示待确认，导出全部标注时用蓝色表示未变化。

### 构建和验证

- 公开版本名从 `0.16.2A1` 开始递增为 `0.16.2A2` 等。构建工具分别使用兼容的 SemVer `0.16.2-a.1`、`0.16.2-a.2`。应用设置和分发文件名使用公开版本名。
- 完整的 Windows 构建需要 .NET 10 SDK 和工作站的 SOLIDWORKS 2026 Interop 程序集。自定义安装可通过 `SOLIDWORKS_API_DIR` 指定。构建 PDM 历史功能时，需安装 PDM Professional，或将 `SOLIDWORKS_PDM_API_DIR` 指向含有 `EPDM.Interop.epdm.dll` 的本机目录。安装包提供 CAD 进程及其 .NET 运行时，厂商 Interop 程序集由工作站加载。[分支构建指南](BUILDING.zh-CN.md)
- 未安装 SOLIDWORKS 时仍可阅读、编辑和打印 PDF。报告核对问题时请注明 A 系列版本、SOLIDWORKS 版本和操作步骤，并使用合成文件或获准公开的样本。
