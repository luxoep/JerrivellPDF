<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->
# SOLIDWORKS 图纸核对 · Drawing review

从 Jerrivell PDF 左侧打开「图纸核对」，选择或拖入已保存到本机的英制原图和公制目标图。使用已授权的 SOLIDWORKS 2026 在出详图模式读取两份 `.SLDDRW` 中已保存的图页和标注。核对以图面证据为准，缺少关键证据的条目进入待确认。点击「开始验证」，按标注类型和结论筛选。选中条目可查看图面实标、精确换算、应为值、配对依据和判定原因。

「差异及待确认」只导出需要处理的结果。「全部标注」同时标出通过项。SOLIDWORKS 在公制图临时副本上布置旁注和页内图例，再按原纸幅及页序生成 PDF。红色说明差异，橙色说明待确认，蓝色表示通过。导出结果会提示无法放置的旁注数。已存在的 PDF 保留原样，请选择新的文件名。可在 Jerrivell PDF 主窗口打开导出的核对结果。

已确认的规则沿用 ConversionMaster 0.1.3。尺寸及形位公差按英制实标精度减一位，圆整后的整数允许省略末尾零。螺纹孔区间下限进位、上限舍去。角度保留数值，粗糙度按八组 Ra 对照，镀前与镀后分别核对，重量和面积按公制实标的小数位校验。证据不全的标注进入待确认。

Open **Drawing Review** and select the inch and metric `.SLDDRW` files. The workspace uses a licensed local SOLIDWORKS 2026 installation to read saved sheets and annotations in Detailing Mode. Drawing evidence determines the result. Items with insufficient evidence require review. Review matches, expected conversions and reasons, then export differences and review items or export all results. The marked PDF uses the metric drawing's original sheets.

公开版本名从 `0.16.2A1` 开始递增为 `0.16.2A2` 等，构建工具分别使用兼容的 SemVer `0.16.2-a.1`、`0.16.2-a.2`。应用设置和分发文件名使用公开版本名。

## 构建和验证 · Build and verify

- Build the full Windows package with the .NET 10 SDK and the locally installed SOLIDWORKS 2026 interop assemblies. Set `SOLIDWORKS_API_DIR` for a custom vendor installation path.
- `npm.cmd run build:solidworks` publishes the self-contained CAD worker used by development builds. The Windows installer includes this worker and its .NET runtime. The vendor interop assemblies load from the workstation's SOLIDWORKS installation.
- PDF reading, editing and printing use the PDF engine and are available on workstations without SOLIDWORKS. The CAD worker starts when a drawing is checked.
