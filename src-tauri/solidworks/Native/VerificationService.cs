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

    internal Task<PdmHistoryResult> ReadPdmHistoryAsync(string path,
        IProgress<OperationProgress>? progress = null, CancellationToken cancellationToken = default) =>
        _worker.RunAsync(() =>
        {
            progress?.Report(new OperationProgress("读取 PDM 签入版本", 12));
            return PdmHistory.Read(path, cancellationToken);
        }, cancellationToken);

    internal Task<DrawingHistoryReport> ComparePdmAsync(string path, string drawingToken, int baselineVersion, int? targetVersion,
        IProgress<OperationProgress>? progress = null, CancellationToken cancellationToken = default) =>
        _worker.RunAsync(() =>
        {
            progress?.Report(new OperationProgress("从 PDM 读取所选版本", 8));
            using var staged = PdmHistory.Stage(path, drawingToken, baselineVersion, targetVersion, progress, cancellationToken);

            progress?.Report(new OperationProgress("读取历史基准工程图", 32));
            var (baseline, _, baselineHash) = ReadHistory(staged.Baseline, cancellationToken);
            progress?.Report(new OperationProgress("读取历史目标工程图", 62));
            var (target, solidWorksVersion, targetHash) = ReadHistory(staged.Target, cancellationToken, collectGeometry: true);

            progress?.Report(new OperationProgress("匹配已保存的图纸标注", 86));
            var originalPath = Path.GetFullPath(path);
            baseline = DrawingHistoryComparison.RestoreDrawingNames(baseline, originalPath);
            target = DrawingHistoryComparison.RestoreDrawingNames(target, originalPath);
            var rows = DrawingHistoryComparison.Compare(baseline, target, cancellationToken);
            string baseLabel = $"V{staged.BaselineVersion}";
            string? targetLabel = staged.TargetVersion is { } version ? $"V{version}" : null;
            var warnings = baseline.Warnings.Select(warning => $"{baseLabel} · {warning}")
                .Concat(target.Warnings.Select(warning => $"{targetLabel ?? "本地已保存草稿"} · {warning}")).ToArray();
            var warningsEn = baseline.Warnings.Select(warning => $"{baseLabel} · {CadLocalization.Warning(warning)}")
                .Concat(target.Warnings.Select(warning => $"{targetLabel ?? "Saved local draft"} · {CadLocalization.Warning(warning)}")).ToArray();

            return new DrawingHistoryReport(staged.History.VaultName, staged.History.FileName, staged.BaselineVersion,
                staged.TargetVersion, staged.TargetVersion is null ? "localDraft" : "archived", solidWorksVersion,
                baselineHash, targetHash, rows, warnings, warningsEn)
            {
                TargetDrawing = target,
            };
        }, cancellationToken);

    internal Task<PdfResult> ExportPdmPdfAsync(DrawingHistoryReport history, string originalPath, string drawingToken,
        string destination, PdfContent content, IProgress<OperationProgress>? progress = null,
        CancellationToken cancellationToken = default, bool english = false) =>
        _worker.RunAsync(() =>
        {
            var target = history.TargetDrawing
                ?? throw new InvalidOperationException("PDM_HISTORY_EXPORT_NOT_READY: 请先完成 PDM 历史对比再导出 PDF。");
            destination = NativePdfExporter.RequireDestination(destination);
            progress?.Report(new OperationProgress("从 PDM 重新读取目标工程图", 5));
            using var staged = PdmHistory.StageTarget(originalPath, drawingToken, history.TargetVersion, progress, cancellationToken);
            var targetPath = DrawingPath(staged.Target.Path);
            var stamp = SourceStamp.Read(targetPath);
            var digest = DrawingHistoryPdf.HashDrawing(targetPath);
            staged.Target.Verify(digest);
            if (digest != history.TargetHash)
                throw ChangedHistoryInput();
            cancellationToken.ThrowIfCancellationRequested();
            return NativePdfExporter.ExportHistory(history, target with { Path = targetPath, Stamp = stamp },
                destination, content, progress, cancellationToken, english);
        }, cancellationToken);

    private static (DrawingSnapshot, string, string) ReadHistory(PdmArchiveCopy copy, CancellationToken cancellationToken,
        bool collectGeometry = false)
    {
        var path = DrawingPath(copy.Path);
        string digest = DrawingHistoryPdf.HashDrawing(path);
        copy.Verify(digest);
        cancellationToken.ThrowIfCancellationRequested();
        var (snapshot, version) = Read(path, collectGeometry, null, cancellationToken, compareHistory: true);
        var after = DrawingHistoryPdf.HashDrawing(path);
        copy.Verify(after);
        if (digest != after) throw ChangedHistoryInput();
        return (snapshot, version, digest);
    }

    internal static InvalidOperationException ChangedHistoryInput() =>
        new("PDM_HISTORY_INPUT_CHANGED: 本次使用的图纸副本在读取期间发生变化，请重新比较。");

    private static (DrawingSnapshot, string) Read(string path, bool collectGeometry,
        IProgress<OperationProgress>? progress, CancellationToken cancellationToken, bool compareHistory = false)
    {
        cancellationToken.ThrowIfCancellationRequested();
        var before = SourceStamp.Read(path);
        using var session = SolidWorksSession.Connect();
        using var drawing = session.OpenDrawing(path);
        var snapshot = DrawingReader.Read(drawing, path, before, collectGeometry, progress, cancellationToken, compareHistory);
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
