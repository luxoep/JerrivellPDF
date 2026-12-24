<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->
# Jerrivell PDF quick start

[简体中文](QUICK_START.zh-CN.md) · [Home](../README.md)

For the SOLIDWORKS A-series Windows x64 builds. PDF work and drawing validation run locally after installation. [Development branches](BRANCHES.md)

## Install or upgrade

1. Download the `0.16.2A8` Windows x64 installer and compare its SHA-256 with `SHA256SUMS.txt` on the branch download page. [A-series installers](../installers/)
2. Install the x64 Microsoft Edge WebView2 Evergreen Runtime separately if needed. For an offline PC, get Microsoft's standalone installer before transferring it to that PC. [WebView2 download](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)
3. Run the Jerrivell PDF installer and open **Jerrivell PDF** from the Start menu. Use the full installer on a new PC so it receives the matching PDFium runtime and license files.

Before upgrading, save open projects and exit the app. After installation, confirm `0.16.2A8` in Jerrivell PDF **Settings**. Use **Settings → Set as default PDF app** to choose the `.pdf` association in Windows. If File Explorer entries are missing, use **Settings → Repair Open with registration**. To remove the app, use **Windows Settings → Apps**.

For PDM history comparisons, upgrade each workstation with the full A8 installer and sign in to its PDM vault view. Open **Drawing Review → PDM version history** and check that the window shows **0.16.2A8**. [Copy checks](SOLIDWORKS.md#pdm-copy-checks) · [If retrieval takes time](SOLIDWORKS.md#when-pdm-history-loads-but-retrieval-stalls)

To recheck an earlier failure, select the same drawing, refresh history and choose the same baseline and target. Select **Compare versions**, then export to a new PDF and check the version numbers in the legend. If retrieval fails, record the version, message and any byte counts or error code. Leave the vault cache and its read-only flags unchanged.

## Recent files and restore

1. Before upgrading or closing, use **Save project** to keep editable work in a `.jvp` file. Recent history stores file paths, timestamps and view settings on this PC. It excludes file contents, passwords and unsaved edits. A8 starts recording visits after the upgrade.
2. From the home page or **Recent**, choose a PDF or project to open it. **Restore last workspace** reopens saved tabs with the active tab, page, zoom and split view. Open files are reused. Moved or unavailable files may need to be selected again. Protected PDFs still require their passwords.
3. In **Drawing Review → Recent**, select a completed comparison to rerun it with its saved filters and export scope. PDM refreshes the version list first. If the drawing identity, check-ins or local draft are unavailable, select the versions manually.
4. Each window has its own searchable history. Remove an entry or choose **Clear history** to forget the list and its restore selections. This leaves the files on disk.

## Open, read and search

- Choose **Open** or press `Ctrl+O` to open a PDF or `.jvp` in its own tab. Reopening an open file focuses that tab. File Explorer's **Open with**, PDF context command and **Send to** also open PDFs.
- Open two PDFs and use **Split left and right** or **Split top and bottom** beside the tabs. Each pane keeps its page, scroll position and zoom. Click the pane you want to edit.
- Press `Ctrl+F` to highlight searchable text. Click a result to jump to it. **Select text** copies an existing text layer when the PDF permits copying. Image-only scans and outlined lettering require OCR to become searchable. OCR is planned separately.
- Use `Ctrl+wheel` to zoom, scroll normally to read, or choose **Fit width** or **Page**. Press `Ctrl+W` to close the current tab.

## Organize and save pages

Drag thumbnails to reorder pages. Use the page controls to rotate, delete, duplicate or insert blank pages. **Import PDF** adds pages from another file to the current document. Use **Tools** for images to PDF, batch splitting, page numbers, watermarks and cropping.

| What you want to keep | Use |
| --- | --- |
| Editable work, including source PDFs, page order, added text, marks and fragments | **Save project** or `Ctrl+Shift+S` creates a `.jvp`. Open it to continue editing. |
| A PDF to read or share | **Save copy** or `Ctrl+S` opens the export review. Check page order and the warnings, then save the PDF. Added objects may be written as visual content. |

Save projects manually. Automatic recovery is a planned improvement. [Roadmap](ROADMAP.md)

## Edit, mark and sign

- Open **Add content** to insert text, images and stamps. Drag out a text box on the page and type into it. **Mark** adds highlights, shapes, lines and arrows.
- Use **Edit original** or **Text lines** for supported text and objects already in the PDF. What can be adjusted depends on the original document's fonts and internal structure.
- In **Add content → Sign**, draw, type your name or import a signature image. Save a template in the local library if you want to reuse it. On placement, the mark shows the device date, time and UTC offset. This is the time recorded by the device clock. Certificate-based signing is a separate workflow.
- Use **Edit original → Extract or cut feature** to outline a fragment. Choose **Freeform curve (close manually)** and click **Close curve** when ready. **Copy as fragment** keeps the source visible. **Cut as fragment** covers the original location with a white fill. Move the fragment, resize it, rotate it in 90° steps or recolor it. The paper and ink inside the outline stay opaque.
- Use **Mark → Erase page regions** to clip the visible portions of images and supported nested content. Use the image eraser for repairs to a single image. Both region erasing and cutting can leave underlying source data in the exported PDF. Treat the exported PDF as containing that data when sharing it.

## Review SOLIDWORKS drawings

1. Open **Drawing Review** and select the original inch and target metric `.SLDDRW` files saved locally. Drawing review uses licensed SOLIDWORKS 2026.
2. Select **Start validation** and open individual results to review the source and target annotations, expected values and decision.
3. Export the marked metric drawing as a PDF. Use the export summary to check whether any marks could not be placed. [Drawing review guide](SOLIDWORKS.md)

For a release review, sign in to the local vault view in the SOLIDWORKS PDM Professional client. In **Drawing Review**, open **PDM version history**, choose the `.SLDDRW` from that view, and select the baseline and target from the check-ins returned by PDM. Selecting a target suggests the previous available check-in. [PDM history workflow](SOLIDWORKS.md#compare-versions-from-pdm)

After the comparison, select an export scope and choose **Export annotated PDF**. Review the receipt for any notes without a placement and open the result in Jerrivell PDF. The exported pages come from the selected target version. [PDM export guide](SOLIDWORKS.md#export-an-annotated-pdm-review-pdf)

## Print and troubleshoot

Open **Print** to preview the result and choose pages, paper, orientation, copies, color mode, print sides and DPI. Choose single-sided, duplex long edge, duplex short edge or printer default. The Windows driver determines supported duplex and the printable area. Choose a fixed orientation for mixed pages when printing double-sided.

| Problem | What to do |
| --- | --- |
| Blank window or missing WebView2 | Install the official x64 Evergreen Runtime and launch again. |
| Missing PDFium | Reinstall from the full Jerrivell PDF installer. |
| Development preview can only show the layout | Use the Windows desktop app for PDF operations, or run the Tauri app when developing. |
| Drawing Review cannot open the drawings | Confirm that SOLIDWORKS 2026 is installed and licensed, and that both `.SLDDRW` files are saved locally. |
| PDM history shows a connection or version error | Open the same vault view in the PDM Professional client, confirm it is online and signed in, then retry the history lookup. The account needs permission to read the selected drawing versions. |

[Build from source](BUILDING.md) · [Drawing review guide](SOLIDWORKS.md) · [Development branches](BRANCHES.md)
