<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->
# Roadmap

[简体中文](ROADMAP.zh-CN.md) · [Project home](../README.md)

Jerrivell PDF 0.16.3 improves same-page edits and object inspection on dense pages. Erasing and feature extraction now share adjustable selections. The versions below are planning targets. [Current release](RELEASES.md) · [Editing and validation](EDITING-0.16.3.md#validation)

## Feature roadmap

### 0.17.0 · Local autosave and recovery

- Save a bounded local recovery draft for each edited tab. Keep drafts separate from the source PDF and the last explicitly saved `.jvp`. Let users clear drafts or disable recovery for a document.
- Restore page order, editable objects and their assets, split-view layout, reading position and zoom. On the next launch, show the document and draft time so users can choose what to restore.
- Validate each complete snapshot before replacing the current draft. Use the last complete draft if writing is interrupted.

**Acceptance check.** Open two PDFs in split view, reorder pages in one and edit a recolorable cutout in the other. End the app unexpectedly. On restart, restore both drafts and verify that the cutout can still be recolored and moved. Compare the source PDFs and explicitly saved projects byte for byte.

### 0.17.1 · Precise original-content selection and sharper previews

- Build on the eight handles, arrow-key adjustments and one-pixel guides in 0.16.3. Add millimetre fields for the position and size of rectangular and elliptical selections.
- The preview already requests a sharper image after zooming. Explore rendering only visible tiles of large drawings to bound memory use and keep selections in page coordinates.

**Acceptance check.** Adjust the same area at 100%, 605% and 800% on landscape, portrait and rotated pages. Verify that the final copy or cut follows the confirmed page coordinates and can be undone in one step.

### 0.18 · Multi-page drawing review and PDF reports

- Save multiple page pairs in a single `.jvcmp` with per-pair findings, review states, notes and ignore regions. Keep existing single-pair projects readable.
- Start with a PDF report for one pair, then include multiple reviewed pairs in one report. Include numbered findings, side-by-side detail crops, review notes, ignore regions, paper-size mode, analysis settings, and a list of failed or unpaired pages. Let users choose whether to include full-page images.

**Acceptance check.** Compare a multi-page drawing set, review findings, save the project, reopen it and finish the review. Verify that the report preserves the finding numbers and notes and distinguishes reviewed findings, pending reviews and incomplete analyses.

### Later · Bookmarks and native PDF annotations

- Start with a tree view for document outlines and navigation to their destination pages. Handle nested bookmarks and unavailable destinations.
- Preserve bookmark targets when pages are moved or reused in exports. Check destinations after reordering, merging or deleting pages.
- Add native text highlights and notes with appearances that survive export. Verify that both their appearance and their editable properties can be reopened in Jerrivell PDF and a second PDF reader.

**Acceptance check.** Reorder and delete pages in a document with nested bookmarks, then reopen the export and verify bookmark navigation and annotation editing in both readers.

### Later · Offline OCR

- Start with an explicitly selected image or outlined-text region in a separate local job. Preview recognized text and highlight locations before adding page-wide or batch workflows.
- Test Chinese and English scans, outlined drawing text and rotated pages separately. Keep native text available and label recognized results.
- Review the engine and language data licenses separately. Keep processing on the device, provide progress and cancellation, and validate coordinate alignment before writing a searchable text layer.

**Acceptance check.** Validate text accuracy and highlight placement on authorized samples for each document type. Cancel a job midway and verify that the document and original PDF remain usable.

## Next optimization · CPU and GPU acceleration

Version 0.16.0 shipped higher-resolution page crop previews and CPU-parallel drawing tiles. Use 0.16.3 as the baseline for profiling, multi-document improvements and optional GPU evaluation.

### 1. Measure the pipeline and improve reading

- Time PDFium rendering, PNG encoding, inter-process transfer, and decoding and display in WebView2 separately. Measure time to the first sharp page and the 95th-percentile latency of tab switching and settling after zoom. Repeat with several documents open, including split view and an active comparison job.
- Extend the existing foreground queue to give the current viewport priority over thumbnails and background work. Cancel obsolete requests and discard stale responses. Use measurements to decide whether to reduce PNG encoding work or replace Base64 transfer with local binary transfer.
- Apply the page crop preview's zoom-aware rendering to original-content feature extraction. Size the raster to the visible area and display scale, and apply a memory budget to renders and the cache.

### 2. Use CPU cores for independent work

- Parallelize independent pixel classification and image processing with a bounded CPU thread pool. Preserve cross-tile merging and stable region ordering in drawing comparison. Measure whether separate read-only PDFium worker processes improve throughput for independent pages. Keep writes to each editable document ordered and tied to its current revision.
- Keep batch work cancellable and responsive to interactive requests. Include rotated and scanned pages, differing paper sizes, and changes as small as a few pixels around tile boundaries in the comparison baseline.

### 3. Evaluate optional GPU compute for drawing comparison

- Prototype local pixel difference and alignment scoring with `wgpu` and Direct3D 12 if those stages dominate the CPU baseline. Include transfers to and from GPU memory, tile assembly and report generation in the total time. Keep a bounded tile size and fall back to CPU when the adapter is unsupported or GPU execution fails.
- Use the CPU result as the reference for difference masks, region coordinates and PNG/CSV output. Adopt GPU compute only if it improves total time for representative large 300/600 DPI drawing pairs while preserving those results. Record peak memory use alongside timings.

**Acceptance checks.** Compare 0.16.3 and the optimized build with the same files, settings and machine. Check that 100% previews stop redrawing at rest, high zoom recovers fine line detail, and the reader stays responsive while a background job runs. Record median and 95th-percentile interaction latency, total comparison time and peak memory. Verify that cancellation leaves source files intact and that project reopening and export still pass.

All processing and measurement run locally. Publish only synthetic or authorized public fixtures and results. Prefer MIT or Apache-2.0 for new dependencies and run the project's license checks on added crates, enabled backends and distributed dependencies before shipping.
