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
