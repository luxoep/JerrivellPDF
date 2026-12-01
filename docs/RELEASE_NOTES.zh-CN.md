<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->
# Jerrivell PDF 0.16.1

[English](RELEASE_NOTES.md) · [GitHub 发布页](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.16.1)

## 选区与预览修复

- **选区引导保持一致。** 横纵预览和不同缩放下，轮廓保持细的屏幕宽度；多边形顶点保持圆形，不随画面比例拉伸。共享选区组件用于 PDF 片段、图像裁切、页面局部擦除和特征提取。
- **选中内容更清楚。** 保留区域取消选区着色，选区外使用更淡的遮罩，便于框选时查看图纸细节。
- **图像修复预览对齐。** 将修复缩略图完整映射到源图矩形，避免尺寸取整带来的细小边距和错位。编辑区与实时结果区使用同一映射。
- **橡皮擦引导圈及时消失。** 鼠标离开图像后清除光标圈，待执行的动画帧不会重新显示旧光标。橡皮擦直径仍按源图像素计算，显示修复不改变实际笔刷宽度或导出 DPI。

## 验证

Windows x64 覆盖升级后，使用合成图纸完成安装版检查。发布门禁通过前端 34 组、Rust 93 项和原生集成 10 组。浏览器回归覆盖 36 组矩形和椭圆、24 组页面裁剪及 19 项图纸对比。 [发布验证](VALIDATION.zh-CN.md)

## 下载

| 文件 | 用途 |
| --- | --- |
| [Jerrivell.PDF_0.16.1_x64-setup.exe](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.1/Jerrivell.PDF_0.16.1_x64-setup.exe) | Windows x64 安装包 |
| [Jerrivell-PDF-0.16.1-source.zip](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.1/Jerrivell-PDF-0.16.1-source.zip) | 该版本的项目源码、锁文件、构建脚本和文档 |
| [Jerrivell-PDF-0.16.1-user-guide.zip](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.1/Jerrivell-PDF-0.16.1-user-guide.zip) | 随该版本归档的离线使用指南和许可说明 |
| [JerrivellPDF-0.16.1-third-party-sources.zip](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.1/JerrivellPDF-0.16.1-third-party-sources.zip) | 已登记的相关第三方组件对应源码 |
| [Jerrivell-PDF-0.16.1-manifest.json](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.1/Jerrivell-PDF-0.16.1-manifest.json) | Git 提交、附件名称和 SHA-256 校验值 |
| [SHA256SUMS.txt](https://github.com/luxoep/JerrivellPDF/releases/download/v0.16.1/SHA256SUMS.txt) | 发布文件的 SHA-256 校验清单 |

运行需要 Microsoft Edge WebView2 x64 Evergreen Runtime。安装包未配置代码签名，安装前请与发布校验清单核对 SHA-256。升级前先保存工作并退出旧程序。[WebView2 官方下载](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)

本版项目自有代码和文档采用 **MIT OR Apache-2.0**。第三方组件沿用各自许可。[版本许可索引](RELEASES.zh-CN.md)

[快速开始](QUICK_START.zh-CN.md) · [发布验证](VALIDATION.zh-CN.md) · [分发与来源说明](../PUBLICATION.md)
