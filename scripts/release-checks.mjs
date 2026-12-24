// SPDX-License-Identifier: MIT OR Apache-2.0
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const packageInfo = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
export const version = packageInfo.version;
const alpha = /^([0-9]+\.[0-9]+\.[0-9]+)-a\.([1-9][0-9]*)$/.exec(version);
if (alpha && packageInfo.releaseLabel !== `${alpha[1]}A${alpha[2]}`) {
  throw new Error('The A-series release label must match the package version.');
}
export const executable = join(root, 'src-tauri/target/release/jerrivell-pdf.exe');
export const library = join(root, 'src-tauri/resources/pdfium/bin/pdfium.dll');
export const installer = join(root, `src-tauri/target/release/bundle/nsis/Jerrivell PDF_${version}_x64-setup.exe`);
export const gatePath = join(root, `test-results/${version}/release-gate.json`);
export const digest = path => readFile(path).then(data => createHash('sha256').update(data).digest('hex'));

// Includes shipped resources and all code/checks that establish the gate.
// Documentation and generated build/test outputs do not affect executable behavior.
export async function sourceDigest() {
  const files = ['package.json', 'package-lock.json', 'index.html', 'compare.html', 'tsconfig.json', 'vite.config.ts',
    'rust-toolchain.toml', 'LICENSE', 'LICENSE-MIT', 'LICENSE-APACHE', 'THIRD_PARTY_NOTICES.md', 'src-tauri/build.rs',
    'src-tauri/Cargo.toml', 'src-tauri/Cargo.lock', 'src-tauri/tauri.conf.json', 'src-tauri/windows-hooks.nsh'];
  async function walk(folder) {
    for (const entry of await readdir(join(root, folder), { withFileTypes: true })) {
      if (entry.name === '__pycache__' || entry.name.endsWith('.pyc') ||
          (folder === 'src-tauri/solidworks' && ['bin', 'obj'].includes(entry.name))) continue;
      const path = `${folder}/${entry.name}`;
      if (entry.isDirectory()) await walk(path);
      else if (entry.isFile()) files.push(path);
      else throw new Error(`Unexpected release input: ${path}`);
    }
  }
  for (const folder of ['src', 'src-tauri/src', 'src-tauri/solidworks', 'src-tauri/permissions', 'src-tauri/capabilities', 'src-tauri/icons',
    'src-tauri/resources/pdfium', 'licenses', 'tests', 'scripts', 'fixtures', 'tools']) await walk(folder);
  const hash = createHash('sha256');
  for (const path of files.sort()) hash.update(`${path}\0${await digest(join(root, path))}\n`);
  return hash.digest('hex');
}

export function run(command, args, env = process.env) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(command, args, { cwd: root, env, windowsHide: true, stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code, signal) => code === 0 ? resolveRun() : reject(new Error(`${command} ${args[0] ?? ''} failed (${signal ?? code})`)));
  });
}

export async function frontendChecks() {
  await run(process.execPath, ['tests/drawing-compare.mjs']);
  const names = ['compare-phase-two', 'recent-review', 'frontend-queue', 'frontend-pages-i18n', 'local-font-canvas', 'overlay-geometry',
    'original-content', 'pdf-stamp-editor', 'pdf-fragments', 'precise-editor', 'printing', 'text-selection', 'reader-experience',
    'stamp-library', 'document-tools', 'live-preview', 'workbench-experience', 'multi-region', 'image-edit-geometry', 'performance', 'preview-zoom', 'preview-raster', 'overlay-text', 'overlay-text-editor', 'text-frame', 'number-draft', 'compact-text', 'mark-paths', 'editable-overlays', 'page-rotation-editable', 'editable-project', 'project-app', 'close-document', 'windows-ui', 'solidworks-localization'];
  for (const name of names) await run(process.execPath, [`tests/${name}.mjs`]);
  return ['drawing-compare', ...names];
}

export async function integrationChecks(exe = executable, dll = library) {
  // Batch-export tests refuse overwrites; each run owns an unused output folder.
  const output = join(root, `test-results/${version}/integration-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  await mkdir(output, { recursive: true });
  const names = ['live-worker', 'pdf-fragment-workflow', 'image-edit-workflow', 'worker-smoke', 'original-worker', 'document-worker', 'project-worker', 'compare-worker', 'compare-phase-two-worker', 'compare-normalized-worker'];
  for (const name of names) await run(process.execPath, [`tests/${name}.mjs`, exe, dll, join(output, name)]);
  const result = { status: 'PASS', executable: exe, output, tests: names };
  await writeFile(join(output, 'results.json'), JSON.stringify(result, null, 2));
  return { ...result, output: relative(root, output).replaceAll('\\', '/') };
}
