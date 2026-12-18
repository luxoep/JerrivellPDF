// SPDX-License-Identifier: MIT OR Apache-2.0
using System.Diagnostics;
using System.Globalization;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using ConversionMaster.Core;
#if PDM_INTEROP
using EPDM.Interop.epdm;
#endif

namespace ConversionMaster.SolidWorks;

internal sealed record PdmVersionInfo(int Number, DateTime? CheckedInAt, string? RevisionLabel, string? WorkflowState);

internal sealed record PdmHistoryResult(string VaultName, string FileName, string DrawingToken, int CurrentVersion, int? LocalVersion,
    bool LocalVersionObsolete, bool CheckedOut, bool CanUseLocalDraft, IReadOnlyList<PdmVersionInfo> Versions);

internal sealed class PdmStagedComparison(PdmScratch scratch, PdmHistoryResult history, PdmArchiveCopy baseline, PdmArchiveCopy target)
    : IDisposable
{
    public PdmHistoryResult History { get; } = history;
    public PdmArchiveCopy Baseline { get; } = baseline;
    public PdmArchiveCopy Target { get; } = target;
    public int BaselineVersion => Baseline.Version!.Value;
    public int? TargetVersion => Target.Version;
    public void Dispose() => scratch.Dispose();
}

internal sealed class PdmStagedTarget(PdmScratch scratch, PdmArchiveCopy target) : IDisposable
{
    public PdmArchiveCopy Target { get; } = target;
    public void Dispose() => scratch.Dispose();
}

internal sealed class PdmScratch(string folder) : IDisposable
{
    private readonly HashSet<string> _drawings = new(StringComparer.OrdinalIgnoreCase);
    public string Folder { get; } = folder;

    public string OwnDrawing(int? version)
    {
        string suffix = version is int number ? $"v{number.ToString(CultureInfo.InvariantCulture)}" : "draft";
        string path = Path.Combine(Folder, $"{Path.GetFileName(Folder)}-{suffix}.SLDDRW");
        _drawings.Add(path);
        return path;
    }

    public void VerifyDrawings()
    {
        if (!_drawings.SetEquals(Directory.EnumerateFileSystemEntries(Folder)))
            throw new PdmHistoryException("PDM_LOCAL_IO", "取档目录中存在未预期的文件。");
    }

    public FileStream CreateSnapshot(int version)
    {
        LocalDrawing.RequireAvailable(Folder);
        var path = Path.Combine(Folder, $"{Path.GetFileName(Folder)}-review-v{version}.SLDDRW");
        var stream = new FileStream(path, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None);
        _drawings.Add(path);
        return stream;
    }

    private IEnumerable<FileInfo> Transfers() => new DirectoryInfo(Folder).EnumerateFiles("*.tmp")
        .Where(item => PdmArchiveMonitor.IsTransferFile(item.Name) &&
            (item.Attributes & FileAttributes.ReparsePoint) == 0);

    public long TransferBytes()
    {
        LocalDrawing.RequireAvailable(Folder);
        try { return Transfers().Sum(item => item.Length); }
        catch (FileNotFoundException) { return 0; } // Renamed by PDM while sampling.
    }

    public void CleanAfterFailure(Exception error)
    {
        // A locked or unsafe file can also prevent cleanup. Preserve the original
        // per-version diagnostic instead of replacing it with a generic I/O error.
        try { Dispose(); }
        catch (PdmHistoryException cleanup) { error.Data["PdmCleanup"] = cleanup.Code; }
    }

    public void Dispose()
    {
        if (!Directory.Exists(Folder)) return;
        try
        {
            LocalDrawing.RequireAvailable(Folder);
            foreach (var path in _drawings)
            {
                if (!File.Exists(path)) continue;
                LocalDrawing.RequireAvailable(path);
                var file = new FileInfo(path);
                if (file.IsReadOnly) file.IsReadOnly = false;
                file.Delete();
            }
            // Cancelling a GetFileCopy can leave a partial download. Only clean
            // PDM transfer files in this job, after the archive process exits.
            foreach (var transfer in Transfers())
            {
                LocalDrawing.RequireAvailable(transfer.FullName);
                transfer.Delete();
            }
            Directory.Delete(Folder, recursive: false);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or InvalidOperationException)
        {
            throw new PdmHistoryException("PDM_LOCAL_IO", "无法清理本次使用的图纸临时副本。", error);
        }
    }
}

internal static class PdmHistory
{
    public static PdmHistoryResult Read(string path, CancellationToken cancellationToken)
    {
#if PDM_INTEROP
        return Run(() => PdmClient.Read(path, cancellationToken), cancellationToken);
#else
        throw PdmHistoryException.ClientUnavailable();
#endif
    }

    public static PdmStagedComparison Stage(string path, string drawingToken, int baselineVersion, int? targetVersion,
        IProgress<OperationProgress>? progress, CancellationToken cancellationToken)
    {
        if (baselineVersion <= 0 || targetVersion is <= 0 || targetVersion == baselineVersion)
            throw new PdmHistoryException("PDM_INVALID_SELECTION", "请选择两个不同的版本，或选择本机已保存稿。");
#if PDM_INTEROP
        return Run(() => PdmClient.Stage(path, drawingToken, baselineVersion, targetVersion, progress, cancellationToken), cancellationToken);
#else
        throw PdmHistoryException.ClientUnavailable();
#endif
    }

    public static PdmStagedTarget StageTarget(string path, string drawingToken, int? targetVersion,
        IProgress<OperationProgress>? progress, CancellationToken cancellationToken)
    {
#if PDM_INTEROP
        return Run(() => PdmClient.StageTarget(path, drawingToken, targetVersion, progress, cancellationToken), cancellationToken);
#else
        throw PdmHistoryException.ClientUnavailable();
#endif
    }

#if PDM_INTEROP
    private static T Run<T>(Func<T> operation, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        InstalledInterop.RequirePdmAvailable();
        try { return operation(); }
        catch (Exception error) when (error is FileLoadException or BadImageFormatException or TypeLoadException or InvalidCastException)
        {
            throw PdmHistoryException.ClientUnavailable(error);
        }
        catch (COMException error)
        {
            throw PdmHistoryException.NativeFailure(error.ErrorCode);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException ||
            error is InvalidOperationException and not PdmHistoryException)
        {
            throw new PdmHistoryException("PDM_LOCAL_IO", "无法读取图纸或写入本机临时目录。", error);
        }
    }

    // Keep references to the optional vendor API behind the explicit availability check.
    private sealed class PdmClient(IEdmVault5 vault, IEdmFile5 file, IEdmFolder5 folder, string path, int userId,
        string vaultId, string[] viewRoots) : IDisposable
    {
        private readonly string[] _viewRoots = viewRoots;
        private readonly string _drawingToken = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(
            FormattableString.Invariant($"{vaultId.Trim().ToUpperInvariant()}\n{vault.Name.ToUpperInvariant()}\n{file.ID}\n{folder.ID}"))));
        private IEdmEnumeratorVersion5 Versions => (IEdmEnumeratorVersion5)file;
        private string VaultName => vault.Name;

        [MethodImpl(MethodImplOptions.NoInlining)]
        public static PdmHistoryResult Read(string path, CancellationToken cancellationToken)
        {
            using var client = Connect(path, cancellationToken);
            return client.History(cancellationToken);
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        public static PdmStagedComparison Stage(string path, string drawingToken, int baseline, int? target,
            IProgress<OperationProgress>? progress, CancellationToken cancellationToken)
        {
            using var client = Connect(path, cancellationToken);
            if (!string.Equals(client._drawingToken, drawingToken, StringComparison.Ordinal)) throw Changed();
            var history = client.History(cancellationToken);
            if (!history.Versions.Any(version => version.Number == baseline)) throw VersionUnavailable(baseline);
            if (target is int selected && !history.Versions.Any(version => version.Number == selected))
                throw VersionUnavailable(selected);
            if (target is null && !history.CanUseLocalDraft) throw DraftUnavailable();

            var scratch = client.CreateScratch();
            try
            {
                var baselinePin = client.ReadPin(baseline);
                var targetPin = target is int archived ? client.ReadPin(archived) : null;
                var (first, second) = client.CopyArchived(scratch, (scratch.OwnDrawing(baseline), baselinePin),
                    targetPin is null ? null : (scratch.OwnDrawing(target), targetPin), progress, cancellationToken);
                if (targetPin is null) second = client.CopyDraft(scratch.OwnDrawing(null), cancellationToken);

                client.VerifyIdentity();
                client.VerifyPin(baselinePin);
                if (targetPin is not null) client.VerifyPin(targetPin);
                scratch.VerifyDrawings();
                cancellationToken.ThrowIfCancellationRequested();
                return new PdmStagedComparison(scratch, history, first, second!);
            }
            catch (Exception error)
            {
                scratch.CleanAfterFailure(error);
                throw;
            }
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        public static PdmStagedTarget StageTarget(string path, string drawingToken, int? target,
            IProgress<OperationProgress>? progress, CancellationToken cancellationToken)
        {
            using var client = Connect(path, cancellationToken);
            if (!string.Equals(client._drawingToken, drawingToken, StringComparison.Ordinal)) throw Changed();
            var pin = target is int number ? client.ReadPin(number) : null;
            var scratch = client.CreateScratch();
            try
            {
                var destination = scratch.OwnDrawing(target);
                PdmArchiveCopy copy;
                if (pin is null)
                {
                    copy = client.CopyDraft(destination, cancellationToken);
                    client.VerifyIdentity();
                }
                else
                {
                    copy = client.CopyArchived(scratch, (destination, pin), null, progress, cancellationToken).First;
                    client.VerifyIdentity();
                    client.VerifyPin(pin);
                }
                scratch.VerifyDrawings();
                cancellationToken.ThrowIfCancellationRequested();
                return new PdmStagedTarget(scratch, copy);
            }
            catch (Exception error)
            {
                scratch.CleanAfterFailure(error);
                throw;
            }
        }

        private PdmScratch CreateScratch()
        {
            var tempRoot = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Temp");
            LocalDrawing.RequireAvailable(tempRoot);
            var scratch = Path.Combine(tempRoot, $"Jerrivell-PDM-{Guid.NewGuid():N}");
            if (_viewRoots.Any(root => Within(root, scratch)))
                throw new PdmHistoryException("PDM_LOCAL_IO", "临时目录必须位于 PDM 库之外。");
            Directory.CreateDirectory(scratch);
            return new PdmScratch(scratch);
        }

        private static PdmClient Connect(string selectedPath, CancellationToken cancellationToken)
        {
            cancellationToken.ThrowIfCancellationRequested();
            string fullPath;
            try
            {
                if (!Path.IsPathFullyQualified(selectedPath)) throw NotVaultDrawing();
                fullPath = Path.GetFullPath(selectedPath);
                if (!Path.GetExtension(fullPath).Equals(".slddrw", StringComparison.OrdinalIgnoreCase))
                    throw NotVaultDrawing();
                // The selected archive file may not be cached. Validate its parent, not its bytes.
                LocalDrawing.RequireAvailable(Path.GetDirectoryName(fullPath)!);
            }
            catch (Exception error) when (error is ArgumentException or IOException ||
                error is InvalidOperationException and not PdmHistoryException)
            {
                throw NotVaultDrawing(error);
            }

            IEdmVault5? vault = null;
            IEdmFile5? file = null;
            IEdmFolder5? folder = null;
            try
            {
                vault = new EdmVault5();
                ((IEdmVault8)vault).GetVaultViews(out var views, false);
                var roots = (views ?? []).Where(view => !string.IsNullOrWhiteSpace(view.mbsVaultName) &&
                        Path.IsPathFullyQualified(view.mbsPath ?? ""))
                    .Select(view => (Name: view.mbsVaultName, VaultId: view.mbsVaultID ?? "",
                        Root: Path.TrimEndingDirectorySeparator(Path.GetFullPath(view.mbsPath))))
                    .ToArray();
                var view = roots.Where(root => Within(root.Root, fullPath))
                    .OrderByDescending(root => root.Root.Length).FirstOrDefault();
                if (string.IsNullOrEmpty(view.Name)) throw NotVaultDrawing();
                var userId = ((IEdmVault11)vault).GetLoggedInWindowsUserID(view.Name);
                if (userId <= 0)
                    throw new PdmHistoryException("PDM_NOT_LOGGED_IN", "请先在 SOLIDWORKS PDM 的库视图中登录。");
                // Reuse the authenticated Explorer session only. No credentials or vault mutations.
                vault.LoginAuto(view.Name, 0);
                if (!vault.IsLoggedIn)
                    throw new PdmHistoryException("PDM_CONNECTION_FAILED", "无法使用现有 PDM 登录连接服务器。");
                cancellationToken.ThrowIfCancellationRequested();
                file = vault.GetFileFromPath(fullPath, out folder);
                if (file is null || folder is null || !file.Name.EndsWith(".slddrw", StringComparison.OrdinalIgnoreCase))
                    throw new PdmHistoryException("PDM_DRAWING_UNAVAILABLE", "找不到该 PDM 工程图，或当前账号无法读取。");
                return new PdmClient(vault, file, folder, fullPath, userId, view.VaultId,
                    roots.Select(root => root.Root).ToArray());
            }
            catch (Exception error)
            {
                Release(folder);
                Release(file);
                Release(vault);
                if (error is InvalidCastException)
                    throw PdmHistoryException.ClientUnavailable(error);
                throw;
            }
        }

        private PdmHistoryResult History(CancellationToken cancellationToken)
        {
            var current = file.CurrentVersion;
            var local = LocalVersion();
            var state = CurrentState();
            var canUseDraft = IsOwnDraft();
            var versions = new List<PdmVersionInfo>();
            IEdmPos5? position = null;
            try
            {
                position = Versions.GetFirstVersionPosition();
                while (position is not null && !position.IsNull)
                {
                    cancellationToken.ThrowIfCancellationRequested();
                    var version = Versions.GetNextVersion(position);
                    try
                    {
                        versions.Add(new PdmVersionInfo(version.VersionNo, VersionDate(version),
                            RevisionNames(version), version.VersionNo == current ? state : null));
                    }
                    finally { Release(version); }
                }
            }
            finally { Release(position); }

            if (file.CurrentVersion != current) throw Changed();
            return new PdmHistoryResult(VaultName, file.Name, _drawingToken, current, local.Number, local.Obsolete,
                file.IsLocked, canUseDraft, versions.OrderByDescending(version => version.Number).ToArray());
        }

        private (int? Number, bool Obsolete) LocalVersion()
        {
            object location = folder.ID;
            var obsolete = false;
            int number = file is IEdmFile12 advanced
                ? advanced.GetLocalVersionNo2(ref location, out obsolete)
                : file.GetLocalVersionNo(ref location);
            return (number > 0 ? number : null, obsolete);
        }

        private string? CurrentState()
        {
            IEdmState5? state = null;
            try { state = file.CurrentState; return state?.Name; }
            finally { Release(state); }
        }

        private static DateTime? VersionDate(IEdmVersion5 version) =>
            version.VersionDate is DateTime date ? date : null;

        private static string? RevisionNames(IEdmVersion5 version)
        {
            if (!version.HasRevision) return null;
            var names = new List<string>();
            var position = version.GetFirstRevisionPosition();
            try
            {
                while (position is not null && !position.IsNull)
                {
                    var revision = version.GetNextRevision(position);
                    try
                    {
                        if (!string.IsNullOrWhiteSpace(revision.Name) && !names.Contains(revision.Name))
                            names.Add(revision.Name);
                    }
                    finally { Release(revision); }
                }
            }
            finally { Release(position); }
            return names.Count == 0 ? null : string.Join(" / ", names);
        }

        private ArchivePin ReadPin(int number)
        {
            var version = ExactVersion(number);
            try { return Pin(version); }
            finally { Release(version); }
        }

        private (PdmArchiveCopy First, PdmArchiveCopy? Second) CopyArchived(PdmScratch scratch, (string Path, ArchivePin Pin) first,
            (string Path, ArchivePin Pin)? second, IProgress<OperationProgress>? progress, CancellationToken cancellationToken)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var helper = Path.Combine(AppContext.BaseDirectory, "Jerrivell.PdmArchive.exe");
            if (!File.Exists(helper)) throw PdmHistoryException.ClientUnavailable();
            LocalDrawing.RequireAvailable(helper);
            var start = new ProcessStartInfo(helper)
            {
                CreateNoWindow = true,
                UseShellExecute = false,
                RedirectStandardError = true,
                WorkingDirectory = AppContext.BaseDirectory,
            };
            foreach (var argument in new[]
            {
                InstalledInterop.PdmInteropPath(), path, VaultName,
                file.ID.ToString(CultureInfo.InvariantCulture), folder.ID.ToString(CultureInfo.InvariantCulture), scratch.Folder,
                first.Pin.Version.ToString(CultureInfo.InvariantCulture), Path.GetFileName(first.Path),
            }) start.ArgumentList.Add(argument);
            if (second is { } additional)
            {
                start.ArgumentList.Add(additional.Pin.Version.ToString(CultureInfo.InvariantCulture));
                start.ArgumentList.Add(Path.GetFileName(additional.Path));
            }

            // The vendor archive-copy API runs on .NET Framework. Its VARIANT call can
            // terminate a CoreCLR process, even though the PDM metadata calls work there.
            var activeVersion = first.Pin.Version;
            using var process = new Process { StartInfo = start };
            process.ErrorDataReceived += (_, e) =>
            {
                if (e.Data == "PDM_TARGET" && second is { } next)
                    Volatile.Write(ref activeVersion, next.Pin.Version);
            };
            if (!process.Start()) throw PdmHistoryException.ClientUnavailable();
            var clock = Stopwatch.StartNew();
            var monitor = new PdmArchiveMonitor();
            var nextCheck = TimeSpan.Zero;
            try
            {
                process.BeginErrorReadLine();
                while (!process.WaitForExit(150))
                {
                    cancellationToken.ThrowIfCancellationRequested();
                    var elapsed = clock.Elapsed;
                    if (elapsed < nextCheck) continue;
                    nextCheck = elapsed + TimeSpan.FromSeconds(1);
                    process.Refresh();
                    bool hasWindow;
                    try { hasWindow = process.MainWindowHandle != IntPtr.Zero; }
                    catch (InvalidOperationException) when (process.HasExited) { break; }
                    var update = monitor.Observe(elapsed, Volatile.Read(ref activeVersion), scratch.TransferBytes(), hasWindow);
                    progress?.Report(update);
                }
                process.WaitForExit(); // Drain the target marker even on a fast client failure.
                cancellationToken.ThrowIfCancellationRequested();
            }
            catch
            {
                try { if (!process.HasExited) process.Kill(); }
                catch (InvalidOperationException) when (process.HasExited) { }
                process.WaitForExit();
                throw;
            }
            if (process.ExitCode != 0) throw process.ExitCode switch
            {
                2 or 6 => new PdmHistoryException("PDM_LOCAL_IO", "无法在本机安全创建取档副本。", version: activeVersion),
                3 => PdmHistoryException.ClientUnavailable(),
                4 => VersionUnavailable(activeVersion),
                5 => Changed(),
                7 => new PdmHistoryException("PDM_BRIDGE_OUTDATED", "请重新安装完整版本以更新取档组件。"),
                8 => new PdmHistoryException("PDM_NOT_LOGGED_IN", "请重新登录 PDM 库。"),
                _ => PdmHistoryException.NativeFailure(process.ExitCode, activeVersion),
            };

            PdmArchiveCopy Prepare((string Path, ArchivePin Pin) item)
            {
                int number = item.Pin.Version;
                progress?.Report(new($"正在校验 PDM 副本 V{number}", MessageEn: $"Verifying PDM copy V{number}"));
                return PdmArchiveCopy.Prepare(item.Path, number, item.Pin.Size, () => scratch.CreateSnapshot(number),
                    cancellationToken);
            }
            return (Prepare(first), second is { } extra ? Prepare(extra) : null);
        }

        private IEdmVersion5 ExactVersion(int number)
        {
            try
            {
                var version = Versions.GetVersion(number);
                if (version is not null && version.VersionNo == number) return version;
                Release(version);
                throw VersionUnavailable(number);
            }
            catch (COMException error) { throw PdmHistoryException.NativeFailure(error.ErrorCode, number); }
        }

        private static ArchivePin Pin(IEdmVersion5 version) => new(version.VersionNo, VersionDate(version),
            version is IEdmVersion7 extended ? extended.FileSize2 : version.FileSize);

        private void VerifyPin(ArchivePin pin)
        {
            var version = ExactVersion(pin.Version);
            try { if (Pin(version) != pin) throw Changed(); }
            finally { Release(version); }
        }

        private void VerifyIdentity()
        {
            var currentFile = vault.GetFileFromPath(path, out var currentFolder);
            try { if (currentFile?.ID != file.ID || currentFolder?.ID != folder.ID) throw Changed(); }
            finally
            {
                Release(currentFolder);
                Release(currentFile);
            }
        }

        private bool IsOwnDraft()
        {
            if (!file.IsLocked || file.LockedByUserID != userId || file.LockedInFolderID != folder.ID ||
                !string.Equals(file.LockedOnComputer?.Split('.')[0], Environment.MachineName, StringComparison.OrdinalIgnoreCase) ||
                string.IsNullOrWhiteSpace(file.LockPath) ||
                !SolidWorksSession.SamePath(file.LockPath, path))
                return false;
            try { return LocalDrawing.ExistsLocally(path); }
            catch (Exception error) when (error is IOException or InvalidOperationException or UnauthorizedAccessException)
            {
                return false;
            }
        }

        private PdmArchiveCopy CopyDraft(string destination, CancellationToken cancellationToken)
        {
            if (!IsOwnDraft()) throw DraftUnavailable();
            var before = SourceStamp.Read(path);
            try
            {
                // Deny writers for the duration of the saved-file snapshot.
                using var input = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
                using var output = new FileStream(destination, FileMode.CreateNew, FileAccess.Write, FileShare.None);
                var buffer = new byte[81_920];
                int read;
                while ((read = input.Read(buffer)) != 0)
                {
                    cancellationToken.ThrowIfCancellationRequested();
                    output.Write(buffer, 0, read);
                }
                if (output.Length == 0 || output.Length != before.Length || SourceStamp.Read(path) != before)
                    throw Changed();
            }
            catch (IOException error) { throw DraftUnavailable(error); }
            var copy = new FileInfo(destination) { IsReadOnly = true };
            if (!IsOwnDraft() || copy.Length != before.Length || SourceStamp.Read(path) != before) throw Changed();
            return new(destination, null, null);
        }

        private static bool Within(string root, string candidate) =>
            string.Equals(root, candidate, StringComparison.OrdinalIgnoreCase) ||
            candidate.StartsWith(Path.EndsInDirectorySeparator(root) ? root : root + Path.DirectorySeparatorChar,
                StringComparison.OrdinalIgnoreCase);

        private static PdmHistoryException NotVaultDrawing(Exception? inner = null) =>
            new("PDM_NOT_VAULT_DRAWING", "请选择本机 PDM 库视图中的 .SLDDRW 工程图。", inner);

        private static PdmHistoryException VersionUnavailable(int number) =>
            new("PDM_VERSION_UNAVAILABLE", "找不到所选签入版本。请刷新历史。", version: number);

        private static PdmHistoryException DraftUnavailable(Exception? inner = null) =>
            new("PDM_DRAFT_UNAVAILABLE", "此图纸没有可以读取的本机已签出保存稿。", inner);

        private static PdmHistoryException Changed() =>
            new("PDM_CHANGED_DURING_READ", "读取期间图纸或版本已修改，请重新获取历史后再试。");

        private static void Release(object? value)
        {
            if (value is not null && Marshal.IsComObject(value)) Marshal.ReleaseComObject(value);
        }

        public void Dispose()
        {
            Release(folder);
            Release(file);
            Release(vault);
        }

        private sealed record ArchivePin(int Version, DateTime? CheckedInAt, long Size);
    }
#endif
}
