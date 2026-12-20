<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->
# Jerrivell PDF publication / 发布

[English](#english) · [简体中文](#简体中文) · [GitHub 0.17.0 release / 0.17.0 发布页](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.17.0)

## English

The Windows x64 installer was tested as an in-place upgrade. [0.17.0 validation](docs/WORKSPACE-0.17.0.md#validation)

The layout update keeps version 0.17.0. For the exact source used by the updated installer, use the **Jerrivell-PDF-0.17.0-source.zip** attachment or check out the full `commit` in the release manifest. The original `v0.17.0` tag and GitHub's automatic source archives still describe the first build, `693d749`. The guide ZIP includes updated offline documentation.

The Windows installer bundles the matching PDFium runtime and license notices. The source archive includes the app source, original synthetic test fixtures, lockfiles, build scripts, notices and public documentation. The build scripts fetch and verify the pinned PDFium runtime. The separate third-party source supplement provides the recorded corresponding source archives and upstream licenses for the covered components. [Build guide](docs/BUILDING.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

Compare a downloaded file's SHA-256 with `SHA256SUMS.txt`. The release manifest records the public Git revision and the checksums of the versioned artifacts. This PowerShell command checks the installer from the download folder.

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath 'Jerrivell.PDF_0.17.0_x64-setup.exe'
```

The 0.17.0 project's own code, documentation and original synthetic fixtures use **MIT OR Apache-2.0**. Third-party components keep their own terms. Earlier releases retain their original licenses. [License](LICENSE) · [MIT](LICENSE-MIT) · [Apache-2.0](LICENSE-APACHE) · [Release history](docs/RELEASES.md) · [0.17.0 validation](docs/WORKSPACE-0.17.0.md#validation)

## 简体中文

已在本机核对校验值并进行 Windows x64 覆盖安装测试。[0.17.0 验证记录](docs/WORKSPACE-0.17.0.md#验证)

本次布局更新沿用 0.17.0。需要构建与当前安装包相同的源码时，请下载附件 **Jerrivell-PDF-0.17.0-source.zip**，或检出发布清单中 `commit` 字段对应的完整提交。原始标签 `v0.17.0` 和 GitHub 自动生成的源码压缩包保留首发提交 `693d749`。使用指南压缩包已同步更新。

安装包内含匹配的 PDFium 运行库和许可声明。源码包包含应用代码、原创合成测试样本、锁文件、构建脚本、许可声明和公开文档。构建脚本会获取并核验固定版本的 PDFium。第三方源码补充包单独提供已登记的对应源码归档和上游许可。[构建说明](docs/BUILDING.zh-CN.md) · [第三方声明](THIRD_PARTY_NOTICES.md)

下载后，将文件的 SHA-256 与 `SHA256SUMS.txt` 比对。发布清单记录公开 Git 提交及各版本文件的校验值。可以在下载目录按上面的 PowerShell 命令核对安装包。

0.17.0 的项目自有代码、文档和原创合成样本采用 **MIT OR Apache-2.0**。第三方组件沿用各自许可，历史版本沿用发布时附带的许可。[项目许可](LICENSE) · [MIT](LICENSE-MIT) · [Apache-2.0](LICENSE-APACHE) · [版本索引](docs/RELEASES.zh-CN.md) · [0.17.0 发布验证](docs/WORKSPACE-0.17.0.md#验证)

## 0.17.0 downloads / 下载文件

| File / 文件 | Use / 用途 |
| --- | --- |
| [Jerrivell.PDF_0.17.0_x64-setup.exe](https://github.com/luxoep/JerrivellPDF/releases/download/v0.17.0/Jerrivell.PDF_0.17.0_x64-setup.exe) | Windows x64 installer · Windows x64 安装包 |
| [Jerrivell-PDF-0.17.0-source.zip](https://github.com/luxoep/JerrivellPDF/releases/download/v0.17.0/Jerrivell-PDF-0.17.0-source.zip) | Versioned project source, lockfiles, build scripts and docs · 该版本的项目源码、锁文件、构建脚本和文档 |
| [Jerrivell-PDF-0.17.0-user-guide.zip](https://github.com/luxoep/JerrivellPDF/releases/download/v0.17.0/Jerrivell-PDF-0.17.0-user-guide.zip) | Offline user guide and license information for this release · 随该版本归档的离线使用指南和许可说明 |
| [JerrivellPDF-0.17.0-third-party-sources.zip](https://github.com/luxoep/JerrivellPDF/releases/download/v0.17.0/JerrivellPDF-0.17.0-third-party-sources.zip) | Recorded corresponding source for covered third-party components · 已登记的相关第三方组件对应源码 |
| [Jerrivell-PDF-0.17.0-manifest.json](https://github.com/luxoep/JerrivellPDF/releases/download/v0.17.0/Jerrivell-PDF-0.17.0-manifest.json) | Git revision, asset names and SHA-256 digests · Git 提交、附件名称和 SHA-256 校验值 |
| [SHA256SUMS.txt](https://github.com/luxoep/JerrivellPDF/releases/download/v0.17.0/SHA256SUMS.txt) | SHA-256 checksums for release files · 发布文件的 SHA-256 校验清单 |
