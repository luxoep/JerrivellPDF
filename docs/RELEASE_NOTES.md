<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->
# Jerrivell PDF 0.16.1

[简体中文](RELEASE_NOTES.zh-CN.md) · [GitHub release](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.16.1)

## Selection and preview fixes

- **Consistent selection guides.** Region outlines keep a one-CSS-pixel screen-space width across zoom levels and portrait or landscape previews. Polygon vertices stay round instead of stretching with the preview. This shared selector is used for PDF fragments, image crops, page-region erasure and feature extraction.
- **Clear selected content.** Kept regions have no selection tint, with lighter shading outside the selection so drawing details remain visible while selecting.
- **Page crop and drawing comparison.** Crop guides, comparison ignore regions, difference locators and alignment points use one-pixel outlines.
- **Aligned image repair previews.** The full repair thumbnail maps to the source image rectangle, avoiding small gaps or shifts from rounded thumbnail dimensions. The editor and live-result pane use the same mapping.
- **Clean eraser hover guides.** Leaving the image clears the guide circle, including a hover update waiting for the next animation frame. Eraser diameter continues to use source-image pixels; the guide fix does not change brush width or export DPI.

## Validation

The Windows x64 upgrade passed installed-app checks on a synthetic drawing. The release gate passed 34 front-end groups, 93 Rust tests and 10 native integration groups. Browser verification included 36 rectangle and ellipse cases, 24 page crop cases and 19 comparison cases. [Validation record](VALIDATION.md)

## Downloads

| File | Use |
| --- | --- |
| [Jerrivell.PDF_0.16.1_x64-setup.exe](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.1/Jerrivell.PDF_0.16.1_x64-setup.exe) | Windows x64 installer |
| [Jerrivell-PDF-0.16.1-source.zip](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.1/Jerrivell-PDF-0.16.1-source.zip) | Versioned project source, lockfiles, build scripts and docs |
| [Jerrivell-PDF-0.16.1-user-guide.zip](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.1/Jerrivell-PDF-0.16.1-user-guide.zip) | Offline user guide and license information for this release |
| [JerrivellPDF-0.16.1-third-party-sources.zip](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.1/JerrivellPDF-0.16.1-third-party-sources.zip) | Recorded corresponding source for covered third-party components |
| [Jerrivell-PDF-0.16.1-manifest.json](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.1/Jerrivell-PDF-0.16.1-manifest.json) | Git revision, asset names and SHA-256 digests |
| [SHA256SUMS.txt](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.1/SHA256SUMS.txt) | SHA-256 checksums for release files |

Jerrivell PDF requires the Microsoft Edge WebView2 x64 Evergreen Runtime. The installer is unsigned. Compare its SHA-256 with the release checksum list. Before upgrading, save your work and close the running app. [Official WebView2 download](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)

The project's own code and documentation use **MIT OR Apache-2.0** for this version. Third-party components retain their own licenses. [Version and license index](RELEASES.md)

[Quick start](QUICK_START.md) · [Release validation](VALIDATION.md) · [Publication and provenance](../PUBLICATION.md)
