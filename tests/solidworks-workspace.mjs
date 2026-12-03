// SPDX-License-Identifier: MIT OR Apache-2.0
// Uses the local Native-inch/Native-mm tolerance fixture and its complete model reference.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { access, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';

const timeout = 120_000;
const metersToPoints = 72 / 0.0254;

function jsonWorker(executable, args = []) {
  const child = spawn(executable, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  const closed = new Promise(resolve => child.once('close', resolve));
  const requests = new Map();
  const progress = new Map();
  const lines = createInterface({ input: child.stdout });
  let nextId = 0;
  let stderr = '';
  let failure;

  function fail(error) {
    failure ??= error;
    for (const request of requests.values()) {
      clearTimeout(request.timer);
      request.reject(error);
    }
    requests.clear();
  }

  lines.on('line', line => {
    let message;
    try { message = JSON.parse(line); }
    catch { return fail(Error(`Invalid worker response: ${line}`)); }
    if (message.progress) {
      progress.set(message.progress.jobId, message.progress);
      return;
    }
    const request = requests.get(message.id);
    if (!request) return;
    requests.delete(message.id);
    clearTimeout(request.timer);
    if (message.error) request.reject(Error(typeof message.error === 'string' ? message.error : JSON.stringify(message.error)));
    else request.resolve(message.result);
  });
  child.stderr.on('data', data => { stderr += data; });
  child.on('error', fail);
  child.on('exit', code => fail(Error(`Worker exited (${code}) ${stderr.trim()}`)));
  child.stdin.on('error', fail);

  return {
    progress,
    call(command, args = {}) {
      if (failure) return Promise.reject(failure);
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => fail(Error(`${command} timed out`)), timeout);
        requests.set(id, { resolve, reject, timer });
        child.stdin.write(`${JSON.stringify({ id, command, args })}\n`);
      });
    },
    async close() {
      if (!child.stdin.destroyed) child.stdin.end();
      const kill = setTimeout(() => child.kill(), 5_000);
      await closed;
      clearTimeout(kill);
    },
  };
}

const digest = async file => createHash('sha256').update(await readFile(file)).digest('hex');
const validateArgs = (source, target) => ({ source, target, jobId: randomUUID() });

function closeTo(actual, expected, tolerance) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance, `${actual} vs ${expected}`);
}

async function verifyPdf(pdfWorker, target, output) {
  const file = await pdfWorker.call('open_document', { path: output });
  assert.equal(file.pageCount, target.sheets.length);
  for (const [pageIndex, sheet] of target.sheets.entries()) {
    const page = { documentId: file.id, pageIndex, rotation: 0 };
    closeTo(file.pages[pageIndex].width, sheet.width * metersToPoints, 3);
    closeTo(file.pages[pageIndex].height, sheet.height * metersToPoints, 3);
    const rendering = await pdfWorker.call('render_page', { page, targetWidth: 1000 });
    assert.match(rendering.dataUrl, /^data:image\/png;base64,/);
  }
  const original = await pdfWorker.call('search_document', { documentId: file.id, query: '13.59' });
  assert.ok(original.some(page => page.matchCount > 0), 'The metric drawing must retain its searchable original dimension');
  const contents = await pdfWorker.call('inspect_page_content', { page: { documentId: file.id, pageIndex: 0, rotation: 0 } });
  return new Set(contents.objects.map(object => object.fillColor?.toLowerCase()).filter(Boolean));
}

function verifyNativeRows(report) {
  assert.deepEqual([report.passed, report.differences, report.review], [1, 1, 1]);
  assert.equal(report.rows.length, 3);
  assert.equal(new Set(report.rows.map(row => row.id)).size, 3);
  assert.match(report.solidWorksVersion, /^\d+\.\d+/);
  const difference = report.rows.find(row => row.status === 'difference');
  assert.match(difference.sourceLabel, /0\.335/);
  assert.match(difference.targetLabel, /8\.509/);
  assert.match(difference.expectedLabel, /8\.51/);
  const review = report.rows.find(row => row.status === 'review');
  assert.match(review.targetLabel, /96\.00|被覆盖|覆写/);
  assert.match(review.reason, /覆盖|覆写|隐藏|override|hidden/i);
  const passed = report.rows.find(row => row.status === 'passed');
  assert.match(passed.sourceLabel, /0\.535/);
  assert.match(passed.sourceLabel, /0\.005/);
  assert.match(passed.targetLabel, /13\.59/);
  assert.match(passed.targetLabel, /0\.13/);
  assert.match(passed.exact, /13\.589/);
  assert.match(passed.exact, /0\.127/);
  for (const row of report.rows) {
    assert.ok(row.matchBasis.trim().length > 0, 'Each paired row explains its pairing');
    assert.ok(row.targetAnchor.x > 0 && row.targetAnchor.y > 0, 'Each row has a metric anchor');
  }
}

async function native(worker, pdfExecutable, pdfium, fixture, output) {
  const source = path.join(fixture, 'Native-inch.SLDDRW');
  const target = path.join(fixture, 'Native-mm.SLDDRW');
  const model = path.join(fixture, 'box.sldprt');
  const inputs = [source, target, model];
  const before = await Promise.all(inputs.map(digest));
  const cad = jsonWorker(worker);
  const pdf = jsonWorker(pdfExecutable, ['--pdf-worker', '--pdfium-path', pdfium]);
  try {
    assert.equal((await pdf.call('get_backend_status')).engineReady, true);
    await assert.rejects(cad.call('validate', validateArgs(source, source)));
    const canceled = validateArgs(source, target);
    const [, cancellation] = await Promise.all([
      assert.rejects(cad.call('validate', canceled), /CAD_CANCELLED/),
      cad.call('cancel', { jobId: canceled.jobId }),
    ]);
    assert.equal(cancellation.accepted, true);

    const request = validateArgs(source, target);
    const report = await cad.call('validate', request);
    assert.ok(cad.progress.has(request.jobId), 'The live CAD request emitted progress');
    verifyNativeRows(report);
    for (const [drawing, expectedPath, unit] of [[report.source, source, 'inch'], [report.target, target, 'millimeter']]) {
      assert.equal((await realpath(drawing.path)).toLowerCase(), (await realpath(expectedPath)).toLowerCase());
      assert.equal(drawing.unit, unit);
      assert.equal(drawing.sheets.length, 1);
      assert.ok(drawing.references.length > 0);
      for (const reference of drawing.references) {
        assert.equal((await realpath(reference.modelPath)).toLowerCase(), (await realpath(model)).toLowerCase());
        assert.ok(reference.configuration.trim().length > 0);
      }
    }

    const outputModes = [['actionItems', 2], ['all', 3]];
    for (const [scope, expectedMarks] of outputModes) {
      const destination = path.join(output, `${scope}-中文.pdf`);
      const exported = await cad.call('export', { path: destination, scope, jobId: randomUUID() });
      assert.equal(path.normalize(exported.path).toLowerCase(), path.normalize(destination).toLowerCase());
      assert.deepEqual([exported.sheetCount, exported.inlineCount, exported.unplacedCount, exported.legendSheetCount], [1, expectedMarks, 0, 1]);
      const inks = await verifyPdf(pdf, report.target, destination);
      assert.ok(inks.has('#b0263b'), `${scope}: red difference`);
      assert.ok(inks.has('#a8550a'), `${scope}: orange review`);
      assert.equal(inks.has('#1d64ae'), scope === 'all', `${scope}: blue pass only in the full export`);
      const previous = await digest(destination);
      await assert.rejects(cad.call('export', { path: destination, scope, jobId: randomUUID() }), /已存在|exists/i);
      assert.equal(await digest(destination), previous, 'A prior PDF remains intact after a conflicting export');
    }

    await cad.call('clear');
    const blocked = path.join(output, 'report-cleared.pdf');
    await assert.rejects(cad.call('export', { path: blocked, scope: 'all', jobId: randomUUID() }));
    await assert.rejects(access(blocked), { code: 'ENOENT' });
    console.log('PASS: CAD worker cancel/retry, precision and override status, tolerance evidence, model references, both native color PDF export scopes, and clearing results');
  } finally {
    await Promise.all([cad.close(), pdf.close()]);
    assert.deepEqual(await Promise.all(inputs.map(digest)), before, 'A source drawing or model changed');
  }
}

const args = process.argv.slice(2);
if (args.length !== 4) {
  console.error('Usage: node tests/solidworks-workspace.mjs <Jerrivell.SolidWorks.exe> <jerrivell-pdf.exe> <pdfium.dll> <fixture-dir>');
  process.exitCode = 2;
} else {
  const temporaryRoot = await realpath(tmpdir());
  const temporary = await mkdtemp(path.join(temporaryRoot, 'jerrivell-workspace-test-'));
  try {
    await native(...args.map(file => path.resolve(file)), temporary);
  } finally {
    const resolved = await realpath(temporary);
    if (path.dirname(resolved) !== temporaryRoot || !path.basename(resolved).startsWith('jerrivell-workspace-test-')) {
      throw Error(`Unexpected test output location: ${resolved}`);
    }
    await rm(resolved, { recursive: true });
  }
}
