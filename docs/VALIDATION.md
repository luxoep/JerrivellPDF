<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->
# Jerrivell PDF 0.16.1 release validation

[简体中文](VALIDATION.zh-CN.md)

| Check | Result |
| --- | --- |
| Original feature and shared selection tools | 36 rendered rectangle and ellipse cases covered portrait and landscape pages at 100%, 605% and 800%, with display scales of 1×, 1.25× and 2×. Horizontal and vertical outlines stayed about one CSS pixel wide. Zooming kept the selected coordinates. Polygon keyboard closure also passed. |
| Page crop | All 24 rendered cases passed across four page ratios, three zooms and two display scales. The draft and committed crop outlines stayed one CSS pixel wide. Committed crop coordinates and regular annotation widths passed regression checks. |
| Drawing comparison | All 19 browser cases passed, including zoom-independent ignore boxes and round markers. The difference mask and submitted ignore geometry passed regression checks. |
| Image crop and eraser | Source tests covered repair thumbnail alignment, cursor cleanup, unchanged source-pixel brush width and native payloads. Native integration covered image edit and PDF fragment workflows. |
| Windows upgrade | Upgraded 0.16.0 to 0.16.1 with the tested NSIS installer. Verified the executable version, PDFium checksum and preserved Windows default PDF app. Used synthetic fixtures for installed-app checks. |
| Release gate | 34 front-end groups, 93 passed Rust tests and 10 native integration groups. The Windows license policy check passed. |

Installer SHA-256 `217dbdc877098c0cd47a06f793f52647f18453983f316b6dd368416fb31ade82`.

Earlier version results are available under each release tag. [0.16.0 validation](https://github.com/luxoep/JerrivellPDF/blob/v0.16.0/docs/VALIDATION.md)

[Release notes](RELEASE_NOTES.md) · [Downloads](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.16.1)
