using ConversionMaster.Core;

namespace ConversionMaster.SolidWorks;

public sealed class VerificationService : IDisposable
{
    private readonly StaWorker _worker = new();

    public Task<ValidationReport> CompareAsync(string sourcePath, string targetPath,
        IProgress<OperationProgress>? progress = null, CancellationToken cancellationToken = default)
    {
        return _worker.RunAsync(() =>
        {
            sourcePath = DrawingPath(sourcePath);
            targetPath = DrawingPath(targetPath);
            if (SolidWorksSession.SamePath(sourcePath, targetPath))
                throw new InvalidOperationException("请选择两份不同的工程图。");

            progress?.Report(new OperationProgress("连接 SOLIDWORKS，读取英制原图", 8));
            var (source, _) = Read(sourcePath, collectGeometry: false, progress, cancellationToken);
            progress?.Report(new OperationProgress("读取公制目标图", 48));
            var (target, version) = Read(targetPath, collectGeometry: true, progress, cancellationToken);
            progress?.Report(new OperationProgress("匹配标注并核对换算", 85));
            return DrawingComparison.Compare(source, target, version, cancellationToken);
        }, cancellationToken);
    }

    public Task<PdfResult> ExportPdfAsync(ValidationReport report, string destination, PdfContent content,
        IProgress<OperationProgress>? progress = null, CancellationToken cancellationToken = default, bool english = false) =>
        _worker.RunAsync(() => NativePdfExporter.Export(report, destination, content, progress, cancellationToken, english),
            cancellationToken);

    private static (DrawingSnapshot, string) Read(string path, bool collectGeometry,
        IProgress<OperationProgress>? progress, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        var before = SourceStamp.Read(path);
        using var session = SolidWorksSession.Connect();
        using var drawing = session.OpenDrawing(path);
        var snapshot = DrawingReader.Read(drawing, path, before, collectGeometry, progress, cancellationToken);
        if (before != SourceStamp.Read(path))
            throw new InvalidOperationException($"读取期间《{Path.GetFileName(path)}》已修改，请重新验证。");
        return (snapshot, session.Version);
    }

    private static string DrawingPath(string path)
    {
        if (string.IsNullOrWhiteSpace(path) || !Path.GetExtension(path).Equals(".slddrw", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("请选择 .SLDDRW 工程图。");
        var full = Path.GetFullPath(path);
        LocalDrawing.RequireAvailable(full);
        if (!File.Exists(full)) throw new FileNotFoundException($"找不到《{Path.GetFileName(path)}》。", full);
        return full;
    }

    public void Dispose() => _worker.Dispose();
}

internal static class LocalDrawing
{
    // These Windows file attributes indicate that opening can recall file content.
    private const FileAttributes RecallOnOpen = (FileAttributes)0x00040000;
    private const FileAttributes RecallOnDataAccess = (FileAttributes)0x00400000;

    public static void RequireAvailable(string path)
    {
        var root = Path.GetPathRoot(path);
        if (root is not { Length: 3 } || root[1] != ':' || path[root.Length..].Contains(':') ||
            new DriveInfo(root).DriveType != DriveType.Fixed)
            throw new InvalidOperationException("请选择本机固定磁盘上的工程图或 PDF 文件。");
        foreach (var variable in new[] { "OneDrive", "OneDriveConsumer", "OneDriveCommercial" })
        {
            var folder = System.Environment.GetEnvironmentVariable(variable);
            if (string.IsNullOrWhiteSpace(folder)) continue;
            var sync = Path.TrimEndingDirectorySeparator(folder);
            if (path.Equals(sync, StringComparison.OrdinalIgnoreCase) ||
                path.StartsWith(sync + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("请选择同步目录以外的本机工程图或 PDF 文件。");
        }
        const FileAttributes unavailable = FileAttributes.Offline | FileAttributes.ReparsePoint | RecallOnOpen | RecallOnDataAccess;
        var current = root;
        foreach (var part in path[root.Length..].Split(Path.DirectorySeparatorChar, StringSplitOptions.RemoveEmptyEntries))
        {
            current = Path.Combine(current, part);
            if ((File.GetAttributes(current) & unavailable) != 0)
                throw new InvalidOperationException($"《{Path.GetFileName(path)}》尚未存储在本机，或其路径经过链接。");
        }
    }

    public static bool ExistsLocally(string path)
    {
        try { RequireAvailable(path); return true; }
        catch (IOException error) when (error is FileNotFoundException or DirectoryNotFoundException) { return false; }
    }
}
