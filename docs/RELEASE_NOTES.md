<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->
# Jerrivell PDF 0.16.0

[简体中文](RELEASE_NOTES.zh-CN.md) · [GitHub release](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.16.0)

## Improvements

- **Sharper crop previews.** Zooming requests a higher-resolution image after the view settles. The current image stays visible during the upgrade and the sharper image can be reused when zooming out.
- **Faster drawing comparison.** Large tiles use a bounded CPU pool. In a local test on one synthetic A1 drawing pair, the median complete 600 DPI job fell from 4.20 s to 3.17 s. Both versions returned identical masks and region data.
- **More room for drawings.** Project commands move into the title bar. The A/B inputs, analysis settings and view toolbar take less vertical space.
- **Print sides.** Choose the printer default, single-sided, duplex long edge or duplex short edge alongside paper and color. The selected driver must accept the duplex setting. Use a fixed paper orientation for mixed portrait and landscape pages when printing double-sided.

## Downloads

| File | Use |
| --- | --- |
| [Jerrivell.PDF_0.16.0_x64-setup.exe](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.0/Jerrivell.PDF_0.16.0_x64-setup.exe) | Windows x64 installer |
| [Jerrivell-PDF-0.16.0-source.zip](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.0/Jerrivell-PDF-0.16.0-source.zip) | Versioned project source, lockfiles, build scripts and docs |
| [Jerrivell-PDF-0.16.0-user-guide.zip](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.0/Jerrivell-PDF-0.16.0-user-guide.zip) | Offline user guide and license information for this release |
| [JerrivellPDF-0.16.0-third-party-sources.zip](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.0/JerrivellPDF-0.16.0-third-party-sources.zip) | Recorded corresponding source for covered third-party components |
| [Jerrivell-PDF-0.16.0-manifest.json](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.0/Jerrivell-PDF-0.16.0-manifest.json) | Git revision, asset names and SHA-256 digests |
| [SHA256SUMS.txt](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.0/SHA256SUMS.txt) | SHA-256 checksums for release files |

Jerrivell PDF requires the Microsoft Edge WebView2 x64 Evergreen Runtime. The 0.16.0 installer is unsigned. Check its SHA-256 before installing. Before upgrading, save your work and close the running app. [Official WebView2 download](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)

The project's own code and documentation use **MIT OR Apache-2.0** for this version. Third-party components retain their own licenses. [Version and license index](RELEASES.md)

[Quick start](QUICK_START.md) · [Release validation](VALIDATION.md) · [Publication and provenance](../PUBLICATION.md)
