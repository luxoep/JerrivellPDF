<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->
# Jerrivell PDF 0.16.1 发布验证

[English](VALIDATION.md)

| 检查 | 结果 |
| --- | --- |
| 原文特征和共享选区 | 36 组矩形和椭圆像素检查覆盖横纵页面、100%、605%、800% 缩放以及 1×、1.25×、2× 显示倍数。水平与垂直描边约为 1 CSS 像素，缩放后选区坐标一致。多边形按 Enter 闭合测试通过。 |
| 页面裁剪 | 24 组像素检查通过，覆盖四种页面比例、三档缩放、两种显示倍数。草稿和已完成边框为 1 CSS 像素，裁剪提交坐标及普通标记线宽回归通过。 |
| 图纸对比 | 19 项浏览器检查通过，覆盖缩放时的忽略区边框、圆形定位点、差异遮罩及忽略区提交坐标。 |
| 图像裁切与橡皮擦 | 源码测试覆盖修复缩略图对齐、光标清理、以源像素计的笔刷宽度与原生参数。原生集成覆盖图像编辑和 PDF 片段流程。 |
| Windows 升级 | 使用验收后的 NSIS 安装包从 0.16.0 覆盖升级至 0.16.1。已核对版本、PDFium 校验值及系统默认 PDF 应用，实机操作使用合成样本。 |
| 发布门禁 | 前端 34 组、Rust 93 项、原生集成 10 组和 Windows 许可策略验证通过。 |

安装包 SHA-256 为 `217dbdc877098c0cd47a06f793f52647f18453983f316b6dd368416fb31ade82`。

历史结果保存在各自发布标签。[0.16.0 发布验证](https://github.com/luxoep/JerrivellPDF/blob/v0.16.0/docs/VALIDATION.zh-CN.md)

[发布说明](RELEASE_NOTES.zh-CN.md) · [安装包及附件](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.16.1)
