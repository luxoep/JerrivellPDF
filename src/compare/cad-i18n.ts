// SPDX-License-Identifier: MIT OR Apache-2.0
const englishErrors = new Map<string, string>([
  ['此命令仅允许图纸对比工作区。', 'This command is available from the drawing review workspace.'],
  ['外部资源阻断尚未就绪，暂不读取图纸。请关闭对比窗口后重试。', 'The offline drawing review is still starting. Close the review window and try again.'],
  ['缺少 PDF 路径。', 'Select a PDF path.'],
  ['校审状态不可用。', 'The drawing review session is unavailable.'],
  ['只能打开本次校审导出的 PDF。', 'Choose a PDF exported by this drawing review session.'],
  ['导出的 PDF 已移动或无法打开。', 'The exported PDF moved or could not be opened.'],
  ['无法重新打开 PDF 主窗口。', 'Could not reopen the main PDF window.'],
  ['无效的 SOLIDWORKS 校审命令。', 'The SOLIDWORKS drawing review command is invalid.'],
  ['对比进程状态异常。', 'The drawing review worker is unavailable.'],
  ['SOLIDWORKS 校审进程已结束。', 'The SOLIDWORKS review worker has stopped.'],
  ['对比请求未完成。', 'The drawing review request did not finish.'],
  ['无法关闭对比工作区。', 'Could not close the drawing review workspace.'],
  ['仅主工作区可打开图纸对比入口。', 'Open drawing review from the main workspace.'],
  ['无法聚焦对比工作区。', 'Could not focus the drawing review workspace.'],
  ['无法准备对比界面目录。', 'Could not prepare the drawing review data folder.'],
  ['无法打开独立对比窗口。', 'Could not open the drawing review window.'],
  ['无法启用对比界面离线保护。', 'Could not start the offline drawing review.'],
  ['SOLIDWORKS 核对进程已结束，请重新开始核对。', 'The SOLIDWORKS review worker stopped. Start the review again.'],
  ['上一次 SOLIDWORKS 任务正在结束，请稍后重试。', 'The previous SOLIDWORKS task is still closing. Try again shortly.'],
  ['SOLIDWORKS 校审组件未安装，请使用完整的 Jerrivell PDF 安装包。', 'The SOLIDWORKS review component is missing. Install the full Jerrivell PDF package.'],
  ['无法启动 SOLIDWORKS 校审组件。', 'Could not start the SOLIDWORKS review component.'],
  ['无法编码校审请求。', 'Could not encode the drawing review request.'],
  ['SOLIDWORKS 请求超过大小限制。', 'The SOLIDWORKS request exceeds the size limit.'],
]);

export function cadErrorText(error: unknown, language: 'en-US' | 'zh-CN'): string {
  const text = (error instanceof Error ? error.message : typeof error === 'string' ? error : '').trim();
  if (language === 'zh-CN') return text || '无法完成图纸校审操作。';
  const known = englishErrors.get(text);
  if (known) return known;
  // Older workers can still return this error after a partial installation. Keep its filename intact.
  const missingModel = /^找不到本机模型引用《(.+)》，请补齐引用后重试。$/u.exec(text);
  if (missingModel) return `The referenced model ‘${missingModel[1]}’ is missing locally. Restore the reference and try again.`;
  if (text && !/^\p{Script=Han}|^SOLIDWORKS\s+\p{Script=Han}/u.test(text)) return text;
  return 'Could not complete the drawing review operation. Check the drawing and try again.';
}
