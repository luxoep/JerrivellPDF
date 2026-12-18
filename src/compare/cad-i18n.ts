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

const pdmErrors = new Map<string, [string, string]>([
  ['PDM_CLIENT_UNAVAILABLE', ['未找到可用的 SOLIDWORKS PDM Professional 客户端。', 'A SOLIDWORKS PDM Professional client is unavailable.']],
  ['PDM_NOT_VAULT_DRAWING', ['请选择本机 PDM 库视图中的 .SLDDRW 工程图。', 'Choose a .SLDDRW drawing from a local PDM vault view.']],
  ['PDM_NOT_LOGGED_IN', ['请先在文件资源管理器中登录 PDM 库，然后刷新历史。', 'Sign in to the PDM vault in File Explorer, then refresh the history.']],
  ['PDM_CONNECTION_FAILED', ['无法连接 PDM 库。请检查客户端连接状态后重试。', 'Could not connect to the PDM vault. Check the client connection and try again.']],
  ['PDM_DRAWING_UNAVAILABLE', ['无法从 PDM 读取此图纸。请检查文件位置和读取权限。', 'Could not read this drawing from PDM. Check its location and your read permissions.']],
  ['PDM_VERSION_UNAVAILABLE', ['未找到所选签入版本，请刷新历史后重新选择。', 'The selected check-in was not found. Refresh the history and select it again.']],
  ['PDM_ACCESS_DENIED', ['PDM 拒绝读取，请联系管理员核对版本权限。', 'PDM denied access. Ask your administrator to check version permissions.']],
  ['PDM_ADDIN_REFUSED', ['PDM 加载项拒绝了此次操作，请查看客户端提示。', 'A PDM add-in refused this operation. Check the client message.']],
  ['PDM_ARCHIVE_CONNECTION', ['无法连接 PDM 归档服务器，请检查网络和登录状态。', 'Could not connect to the PDM archive server. Check the network and sign-in status.']],
  ['PDM_ARCHIVE_TIMEOUT', ['PDM 取档超时，请检查客户端加载项和归档服务器连接后重试。', 'PDM retrieval timed out. Check client add-ins and the archive server connection, then try again.']],
  ['PDM_WINDOW_TIMEOUT', ['取档超时时 PDM 窗口仍未关闭，请在 PDM 客户端检查提示后重试。', 'A PDM window was still open when retrieval timed out. Check the client message and try again.']],
  ['PDM_CLIENT_CANCELLED', ['PDM 客户端已取消操作。', 'The PDM client cancelled the operation.']],
  ['PDM_CLIENT_ERROR', ['PDM 客户端操作失败，请查看客户端提示并记录错误码。', 'PDM reported an error. Check the client message and record the error code.']],
  ['PDM_COPY_METADATA', ['归档大小无效。请刷新历史，仍失败时请管理员检查版本记录。', 'The archived size is invalid. Refresh history or ask the administrator to check this version.']],
  ['PDM_COPY_MISSING', ['PDM 未生成图纸副本。请检查客户端提示并重新取档。', 'PDM did not create the drawing copy. Check the client message and retrieve it again.']],
  ['PDM_COPY_EMPTY', ['PDM 返回了空文件。请重新取档，若重复出现请检查归档。', 'PDM returned an empty file. Retrieve it again and check the archive if this persists.']],
  ['PDM_COPY_SIZE', ['副本大小与归档记录不符，已停止读取。请重新取档。', 'The copy size differs from the archive record. Reading stopped. Retrieve the version again.']],
  ['PDM_COPY_UNSTABLE', ['副本仍在写入或变化。请稍后重试。', 'The copy is still being written or changing. Try again shortly.']],
  ['PDM_COPY_ACCESS', ['本机拒绝访问取档副本。请检查临时目录的访问权限。', 'Access to the local copy was denied. Check the temporary folder permissions.']],
  ['PDM_COPY_BUSY', ['其他程序正在占用取档副本。请稍后重试。', 'Another program is using the copy. Try again shortly.']],
  ['PDM_COPY_IO', ['读取本机取档副本失败。请检查临时目录和磁盘状态。', 'Could not read the local copy. Check the temporary folder and disk.']],
  ['PDM_COPY_UNSAFE', ['取档位置含链接、离线文件或异常路径。请使用本机非同步临时目录。', 'The copy has a linked, offline or unsupported path. Use a local temporary folder outside synced storage.']],
  ['PDM_COPY_WRITE', ['无法创建独立校审副本。请检查本机临时目录的写入权限和磁盘空间。', 'Could not create the review copy. Check write access to the temporary folder and free disk space.']],
  ['PDM_COPY_READONLY', ['无法保持校审副本只读。请检查本机临时目录的文件属性设置。', 'Could not keep the review copy read-only. Check file attribute settings in the temporary folder.']],
  ['PDM_COPY_CHANGED', ['取档副本的 SHA-256 校验不一致，已停止读取。请重新取档。', 'The copy failed SHA-256 verification. Reading stopped. Retrieve the version again.']],
  ['PDM_BRIDGE_OUTDATED', ['取档组件版本不匹配。请使用完整安装包重新安装。', 'The archive helper is out of date. Reinstall using the complete installer.']],
  ['PDM_INVALID_COPY', ['PDM 返回的副本未通过完整性或只读检查，请重新取档。', 'The PDM copy failed the size or read-only check. Retrieve it again.']],
  ['PDM_DRAFT_UNAVAILABLE', ['无法读取本地已保存草稿。请确认图纸由你签出并已保存在本机。', 'The saved local draft is unavailable. Check that you have the drawing checked out and saved on this computer.']],
  ['PDM_CHANGED_DURING_READ', ['读取期间图纸版本发生变化。请刷新历史并重新对比。', 'The drawing version changed during reading. Refresh the history and compare again.']],
  ['PDM_LOCAL_IO', ['无法在本机暂存 PDM 图纸版本。请检查临时文件夹和磁盘空间。', 'Could not stage the PDM drawing versions. Check the temporary folder and available disk space.']],
  ['PDM_INVALID_SELECTION', ['请选择可用的基准版本和另一目标版本。', 'Choose an available baseline and a different target version.']],
  ['PDM_VERSION_SELECTION', ['请选择可用的基准版本和另一目标版本。', 'Choose an available baseline and a different target version.']],
  ['PDM_HISTORY_UNIT', ['无法确认两版使用相同的英寸或毫米单位。', 'The two versions could not be confirmed to use identical inch or millimeter units.']],
]);

export function cadErrorText(error: unknown, language: 'en-US' | 'zh-CN'): string {
  const text = (error instanceof Error ? error.message : typeof error === 'string' ? error : '').trim();
  const pdmCode = /^PDM_[A-Z_]+\b/u.exec(text)?.[0];
  const pdmMessage = pdmCode ? pdmErrors.get(pdmCode) : undefined;
  if (pdmMessage) {
    // Only copy structured numeric fields, never private client messages or paths.
    const label = /^PDM_[A-Z_]+: \[(V[1-9]\d{0,9}(?: · 0x[\dA-F]{8})?|0x[\dA-F]{8})\] /u.exec(text)?.[1];
    const sizes = pdmCode === 'PDM_COPY_SIZE'
      ? /^PDM_COPY_SIZE: \[V[1-9]\d{0,9}\] \[(\d{1,19})\/(\d{1,19})\] /u.exec(text) : null;
    const english = language === 'en-US';
    const detail = !sizes ? '' : english
      ? `Expected ${sizes[1]} bytes, received ${sizes[2]} bytes. `
      : `归档 ${sizes[1]} 字节，实际 ${sizes[2]} 字节。`;
    return (label ? label + ' · ' : '') + detail + pdmMessage[english ? 1 : 0];
  }
  if (language === 'zh-CN') return text || '无法完成图纸校审操作。';
  const known = englishErrors.get(text);
  if (known) return known;
  // Older workers can still return this error after a partial installation. Keep its filename intact.
  const missingModel = /^找不到本机模型引用《(.+)》，请补齐引用后重试。$/u.exec(text);
  if (missingModel) return `The referenced model ‘${missingModel[1]}’ is missing locally. Restore the reference and try again.`;
  if (text && !/^\p{Script=Han}|^SOLIDWORKS\s+\p{Script=Han}/u.test(text)) return text;
  return 'Could not complete the drawing review operation. Check the drawing and try again.';
}
