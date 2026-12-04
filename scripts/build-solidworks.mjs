// SPDX-License-Identifier: MIT OR Apache-2.0
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../src-tauri/solidworks/', import.meta.url));
const destination = fileURLToPath(new URL('../src-tauri/resources/solidworks/', import.meta.url));

const build = spawnSync('dotnet', [
  'publish', 'Jerrivell.SolidWorks.csproj', '-c', 'Release', '-r', 'win-x64',
  '--self-contained', 'true', '--output', destination,
], { cwd: source, stdio: 'inherit', windowsHide: true });

if (build.error) throw build.error;
if (build.status !== 0) process.exit(build.status ?? 1);
rmSync(join(destination, 'Jerrivell.SolidWorks.pdb'), { force: true });

const pdmSdk = spawnSync('dotnet', ['msbuild', 'Jerrivell.SolidWorks.csproj', '-nologo', '-getProperty:PdmApiDir'], {
  cwd: source, encoding: 'utf8', windowsHide: true,
});
if (pdmSdk.error) throw pdmSdk.error;
if (pdmSdk.status !== 0) throw new Error(pdmSdk.stderr.trim() || 'Could not identify the PDM SDK directory.');
const pdmDirectory = pdmSdk.stdout.trim();
const archiveBridge = join(destination, 'Jerrivell.PdmArchive.exe');
if (pdmDirectory) {
  const frameworkCompiler = join(process.env.SystemRoot ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  if (!existsSync(frameworkCompiler)) throw new Error('The PDM archive bridge requires the Windows x64 .NET Framework C# compiler.');
  const compileBridge = spawnSync(frameworkCompiler, [
    '/nologo', '/target:exe', '/platform:x64', '/optimize+',
    `/reference:${join(pdmDirectory, 'EPDM.Interop.epdm.dll')}`,
    `/out:${archiveBridge}`, join(source, 'PdmArchiveBridge', 'Program.cs'),
  ], { cwd: source, stdio: 'inherit', windowsHide: true });
  if (compileBridge.error) throw compileBridge.error;
  if (compileBridge.status !== 0 || !existsSync(archiveBridge)) throw new Error('Could not build the PDM archive bridge.');
} else {
  rmSync(archiveBridge, { force: true });
}

const resources = readdirSync(destination, { recursive: true });
if (!resources.includes('Jerrivell.SolidWorks.exe')) {
  throw new Error('The SOLIDWORKS review executable was not published.');
}
if (resources.some(name => /(?:^|[\\/])(?:SolidWorks|EPDM)\.Interop\..+\.dll$/i.test(name))) {
  throw new Error('The SOLIDWORKS and PDM interop assemblies must be supplied by the local vendor installations.');
}

const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
const { packageFolders } = readJson(join(source, 'obj/project.assets.json'));
const { libraries } = readJson(join(destination, 'Jerrivell.SolidWorks.deps.json'));
for (const [packageId, prefix, documents] of [
  ['Microsoft.NETCore.App.Runtime.win-x64', 'dotnet-runtime', ['LICENSE.TXT', 'THIRD-PARTY-NOTICES.TXT']],
  ['Microsoft.WindowsDesktop.App.Runtime.win-x64', 'dotnet-desktop', ['LICENSE']],
]) {
  const runtime = Object.keys(libraries).find(key => key.startsWith(`runtimepack.${packageId}/`));
  const version = runtime?.split('/')[1];
  const packagePath = version && Object.keys(packageFolders)
    .map(folder => join(folder, packageId.toLowerCase(), version))
    .find(folder => documents.every(document => existsSync(join(folder, document))));
  if (!packagePath) throw new Error(`License files for ${packageId} ${version ?? ''} were not found.`);
  for (const document of documents) {
    copyFileSync(join(packagePath, document), join(destination, `${prefix}-${document}`));
  }
}
