<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->
# Jerrivell PDF 0.16.0

[English](RELEASE_NOTES.md) · [GitHub 发布页](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.16.0)

## 本版改进

- **裁剪预览更清晰。** 缩放停稳后请求更高分辨率的图像，等待期间保留当前画面。缩回去时可以复用清晰图像。
- **图纸对比更快。** 大瓦片使用有上限的 CPU 线程池。本机一对合成 A1 图纸在 600 DPI 下的完整分析中位耗时从 4.20 秒降至 3.17 秒，差异遮罩和区域数据一致。
- **为图纸留出更多空间。** 项目操作并入标题栏，压紧 A/B 选图、分析参数和视图工具区。
- **单双面打印。** 在纸张和颜色旁可选跟随打印机、单面、双面长边翻转及双面短边翻转。自动双面需要驱动支持。混合横纵页双面打印时请选定统一纸张方向。

## 下载

| 文件 | 用途 |
| --- | --- |
| [Jerrivell.PDF_0.16.0_x64-setup.exe](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.0/Jerrivell.PDF_0.16.0_x64-setup.exe) | Windows x64 安装包 |
| [Jerrivell-PDF-0.16.0-source.zip](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.0/Jerrivell-PDF-0.16.0-source.zip) | 该版本的项目源码、锁文件、构建脚本和文档 |
| [Jerrivell-PDF-0.16.0-user-guide.zip](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.0/Jerrivell-PDF-0.16.0-user-guide.zip) | 随该版本归档的离线使用指南和许可说明 |
| [JerrivellPDF-0.16.0-third-party-sources.zip](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.0/JerrivellPDF-0.16.0-third-party-sources.zip) | 已登记的相关第三方组件对应源码 |
| [Jerrivell-PDF-0.16.0-manifest.json](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.0/Jerrivell-PDF-0.16.0-manifest.json) | Git 提交、附件名称和 SHA-256 校验值 |
| [SHA256SUMS.txt](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.0/SHA256SUMS.txt) | 发布文件的 SHA-256 校验清单 |

运行需要 Microsoft Edge WebView2 x64 Evergreen Runtime。当前安装包未配置代码签名，安装前请核对 SHA-256。升级前先保存工作并退出旧程序。[WebView2 官方下载](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)

本版项目自有代码和文档采用 **MIT OR Apache-2.0**。第三方组件沿用各自许可。[版本许可索引](RELEASES.zh-CN.md)

[快速开始](QUICK_START.zh-CN.md) · [分屏查找与图纸编辑](0.15.0-分屏查找与图纸编辑.md) · [发布验证](VALIDATION.zh-CN.md) · [分发与来源说明](../PUBLICATION.md)
