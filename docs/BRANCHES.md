<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->
# Development branches

[简体中文](#简体中文)

| Branch | Purpose | Where to get it |
| --- | --- | --- |
| [`main`](https://github.com/luxoep/JerrivellPDF/tree/main) | Stable PDF maintenance, including regular PDF drawing comparison | [Stable Windows installer](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.17.0) |
| [`feature/solidworks-drawing-review`](https://github.com/luxoep/JerrivellPDF/tree/feature/solidworks-drawing-review) | A-series trial builds for checking inch-to-millimeter conversion between native SOLIDWORKS drawings | [A-series Windows installers](https://github.com/luxoep/JerrivellPDF/tree/feature/solidworks-drawing-review/installers) · [Drawing review guide](https://github.com/luxoep/JerrivellPDF/blob/feature/solidworks-drawing-review/docs/SOLIDWORKS.md) |

Stable 0.17.0 is available through GitHub Releases and the [main installer directory](../installers/). [Previous stable release, 0.16.3](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.16.3). The SOLIDWORKS branch offers the 0.16.2A3 trial in its branch installer directory. Both distributions provide SHA-256 checksums.

The A-series and stable installers use the same Windows application identity. Treat switching builds as a replacement install. Save and close open projects first and keep the stable installer to switch back. To test both builds independently, use separate Windows test environments.

## Working across branches

- Open a focused change against the branch where it belongs. Use **base `main`** for stable fixes and **base `feature/solidworks-drawing-review`** for SOLIDWORKS work.
- If a correction is useful on both lines, carry over its isolated commit or make a scoped patch and test it on each branch. Record the original commit in the follow-up. A feature-wide merge calls for a separate decision and validation.
- GitHub may show **Compare & pull request** after a recent push. You can leave the banner alone while developing in parallel. When a contribution is ready for review, open a pull request and check its base, compare branch and changed files before submitting it. [Creating a pull request](https://docs.github.com/en/pull-requests/how-tos/create-pull-requests/creating-a-pull-request)
- Use synthetic or approved public files in commits, issues, screenshots, and release assets.

## 简体中文

| 分支 | 用途 | 下载入口 |
| --- | --- | --- |
| [`main`](https://github.com/luxoep/JerrivellPDF/tree/main) | 维护稳定版 PDF 功能，包括常规 PDF 图纸对比 | [Windows 稳定版安装包](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.17.0) |
| [`feature/solidworks-drawing-review`](https://github.com/luxoep/JerrivellPDF/tree/feature/solidworks-drawing-review) | A 系列试用版，用于核对原生 SOLIDWORKS 工程图的英寸转毫米结果 | [A 系列 Windows 安装包](https://github.com/luxoep/JerrivellPDF/tree/feature/solidworks-drawing-review/installers) · [图纸核对指南](https://github.com/luxoep/JerrivellPDF/blob/feature/solidworks-drawing-review/docs/SOLIDWORKS.md#简体中文) |

稳定版 0.17.0 可从 GitHub Releases 和[主线安装包目录](../installers/)下载。[上一版 0.16.3](https://github.com/luxoep/JerrivellPDF/releases/tag/v0.16.3) 仍可下载。SOLIDWORKS 试用版 0.16.2A3 可从对应分支的安装包目录下载。两个安装包均提供 SHA-256 校验值。

A 系列与稳定版使用同一 Windows 应用标识。切换时按替换安装处理。先保存项目并退出应用，保留稳定版安装包以便切回。需要独立测试两版时，使用不同的 Windows 测试环境。

### 并行维护流程

- 稳定版修复以 `main` 为目标分支。SOLIDWORKS 功能以 `feature/solidworks-drawing-review` 为目标分支。
- 两边都需要某项修复时，只移植对应的独立提交或等效补丁，在两条线分别测试，并记录原提交。整个功能分支合并需另行决定和验证。
- 分支刚推送时，GitHub 可能显示 **Compare & pull request**。并行开发期间可忽略提示。准备提交审查时再开拉取请求，先检查目标分支、来源分支和变更文件。[GitHub 拉取请求说明](https://docs.github.com/en/pull-requests/how-tos/create-pull-requests/creating-a-pull-request)
- 提交、问题、截图和发布附件只使用合成文件或获准公开的样本。
