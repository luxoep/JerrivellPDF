<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->
# Jerrivell PDF 0.16.0 release validation

[简体中文](VALIDATION.zh-CN.md)

The Windows x64 build passed 33 front-end check groups, 93 Rust tests, 10 native integration groups and the dependency license gate. The release installer was installed and tested on the same Windows PC. [Build guide](BUILDING.md)

| Area | Checks |
| --- | --- |
| Crop preview | Observed a sharp replacement frame at 800% in the installed app. The previous frame stayed visible during rendering. Forty-eight layout cases had no idle redraw loop. |
| Comparison layout | Checked both languages across three window sizes, with 18 browser cases. The installed app located a known small change and opened its detail view. |
| CPU comparison | Ran each DPI three times per version on a Ryzen 5 3500X with one synthetic A1 pair. Median job time at 150, 300 and 600 DPI changed from 277 to 212 ms, 1053 to 786 ms and 4.20 to 3.17 s. Both versions returned matching masks, coordinates and counts. |
| Printing | Checked print-side selection in the installed app, cancelled the native print dialog and verified rejection by drivers without automatic duplex support. Verified A4 raster output at 150, 300 and 600 DPI. Physical duplex output remains unverified. |
| Existing workflows | The native regression covers page operations, editing, export, project round trips, fragment workflows and drawing comparison. |

The benchmark measures a complete native comparison job with one vector drawing pair. Actual latency varies with the drawing and computer. GPU compute remains in the roadmap.

[Release notes](RELEASE_NOTES.md) · [Installer, corresponding source and checksums](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.16.0)
