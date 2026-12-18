// SPDX-License-Identifier: MIT OR Apache-2.0
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import ts from 'typescript';

const source = await readFile(new URL('../src/compare/cad-i18n.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } });
const { cadErrorText } = await import(`data:text/javascript,${encodeURIComponent(compiled.outputText)}`);
const missing = '找不到本机模型引用《阀门 28A5335.SLDPRT》，请补齐引用后重试。';
assert.equal(cadErrorText(missing, 'zh-CN'), missing);
assert.match(cadErrorText(missing, 'en-US'), /^The referenced model ‘阀门 28A5335\.SLDPRT’ is missing locally\./);
assert.equal(cadErrorText('导出的 PDF 已移动或无法打开。', 'en-US'), 'The exported PDF moved or could not be opened.');
assert.equal(cadErrorText('CAD_CANCELLED', 'en-US'), 'CAD_CANCELLED');
assert.equal(cadErrorText('Could not find ‘工程图.SLDDRW’.', 'en-US'), 'Could not find ‘工程图.SLDDRW’.');
assert.match(cadErrorText('未识别的本机错误。', 'en-US'), /^Could not complete the drawing review/);
const denied = 'PDM_ACCESS_DENIED: [V17 · 0x80040203] private path or client detail';
assert.match(cadErrorText(denied, 'zh-CN'), /^V17 · 0x80040203 · PDM 拒绝读取/);
assert.match(cadErrorText(denied, 'en-US'), /^V17 · 0x80040203 · PDM denied access/);
assert.doesNotMatch(cadErrorText(denied, 'en-US'), /private/);
assert.match(cadErrorText('PDM_CLIENT_ERROR: [0x80004005] 错误', 'en-US'), /^0x80004005 · PDM reported/);
assert.match(cadErrorText('PDM_WINDOW_TIMEOUT: [V1] timeout', 'zh-CN'), /^V1 · .*PDM 窗口/);
for (const code of ['ARCHIVE_TIMEOUT', 'ARCHIVE_CONNECTION', 'WINDOW_TIMEOUT', 'ADDIN_REFUSED', 'INVALID_COPY',
  'VERSION_UNAVAILABLE', 'CLIENT_CANCELLED', 'CLIENT_ERROR']) {
  const message = 'PDM_' + code + ': [V22] private detail';
  assert.match(cadErrorText(message, 'en-US'), /^V22 · [A-Z]/);
  assert.doesNotMatch(cadErrorText(message, 'en-US'), /permission|private|[\u4e00-\u9fff]/i);
  assert.doesNotMatch(cadErrorText(message, 'zh-CN'), /权限|private/);
}

const mismatch = 'PDM_COPY_SIZE: [V15] [900/28] private path';
assert.match(cadErrorText(mismatch, 'en-US'), /^V15 · Expected 900 bytes, received 28 bytes\./);
assert.match(cadErrorText(mismatch, 'zh-CN'), /^V15 · 归档 900 字节，实际 28 字节。/);
assert.doesNotMatch(cadErrorText('PDM_COPY_SIZE: [V15] [900/private] private', 'zh-CN'), /private|900/);
for (const language of ['en-US', 'zh-CN']) {
  const errors = ['MISSING', 'EMPTY', 'SIZE', 'METADATA', 'BUSY', 'ACCESS', 'IO', 'WRITE',
    'CHANGED', 'READONLY', 'UNSAFE', 'UNSTABLE'].map(code =>
    cadErrorText('PDM_COPY_' + code + ': [V17] private detail', language));
  assert.equal(new Set(errors).size, errors.length);
  for (const message of errors) {
    assert.match(message, /^V17 · /);
    assert.doesNotMatch(message, /private/);
    assert.equal(/\p{Script=Han}/u.test(message), language === 'zh-CN');
  }
}

const executable = process.argv[2];
if (executable) {
  const app = spawn(resolve(executable), [], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  const cases = [
    { args: { command: 'invalid', args: { language: 'en-US' } }, expected: 'Unknown SOLIDWORKS command.' },
    { args: { command: 'invalid', args: { language: 'zh-CN' } }, expected: '未知的 SOLIDWORKS 请求。' },
    { args: { command: 'export', args: { language: 'en-US', jobId: 'localization-check' } }, expected: 'Verify the drawings before exporting a PDF.' },
    { args: { command: 'validate', args: { language: 'en-US' } }, expected: 'The SOLIDWORKS request is missing a valid jobId.' },
  ];

  try {
    const lines = createInterface({ input: app.stdout })[Symbol.asyncIterator]();
    for (const [id, entry] of cases.entries()) {
      app.stdin.write(JSON.stringify({ id, ...entry.args }) + '\n');
      let timer;
      try {
        const { value, done } = await Promise.race([lines.next(), new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('The SOLIDWORKS worker did not respond.')), 5000);
        })]);
        assert.equal(done, false, 'Worker stream ended before replying');
        assert.deepEqual(JSON.parse(value), { id, error: entry.expected });
      } finally {
        clearTimeout(timer);
      }
    }
  } finally {
    app.stdin.end();
    app.kill();
  }
}

console.log(`PASS: CAD English/Chinese error localization and verbatim drawing filenames${executable ? ', including .NET worker replies' : ''}`);
