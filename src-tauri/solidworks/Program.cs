// SPDX-License-Identifier: MIT OR Apache-2.0
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using ConversionMaster.Core;
using ConversionMaster.SolidWorks;

internal static class Program
{
    private static async Task Main()
    {
        Console.InputEncoding = new UTF8Encoding(false);
        Console.OutputEncoding = new UTF8Encoding(false);
        InstalledInterop.InstallResolver();
        using var worker = new CadWorker(Console.In, Console.Out);
        await worker.RunAsync();
    }
}

internal sealed class CadWorker(TextReader input, TextWriter output) : IDisposable
{
    private const int MaxRequestLength = 65_536;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    private readonly object _state = new();
    private readonly object _output = new();
    private VerificationService? _service;
    private CompletedReview? _latest;
    private Job? _active;

    public async Task RunAsync()
    {
        try
        {
            while (await input.ReadLineAsync() is { } line)
                if (!string.IsNullOrWhiteSpace(line)) Receive(line);
        }
        finally
        {
            Task? pending;
            lock (_state)
            {
                _active?.Cancellation.Cancel();
                pending = _active?.Completion;
            }
            if (pending is not null) await pending;
        }
    }

    private void Receive(string line)
    {
        JsonElement? id = null;
        bool english = false;
        try
        {
            if (line.Length > MaxRequestLength) throw new InvalidDataException("SOLIDWORKS 请求过大。");
            using var document = JsonDocument.Parse(line, new JsonDocumentOptions { MaxDepth = 12 });
            if (document.RootElement.ValueKind != JsonValueKind.Object)
                throw new InvalidDataException("SOLIDWORKS 请求格式无效。");
            var request = document.RootElement;
            if (!request.TryGetProperty("id", out var requestId) ||
                requestId.ValueKind is not (JsonValueKind.String or JsonValueKind.Number))
                throw new InvalidDataException("SOLIDWORKS 请求编号无效。");
            id = requestId.Clone();
            var args = request.TryGetProperty("args", out var value) ? value.Clone() : default;
            english = WantsEnglish(args);
            var command = Required(request, "command");
            switch (command)
            {
                case "validate":
                case "export":
                case "pdm_history":
                case "pdm_compare":
                    Start(id.Value, command, args, english);
                    break;
                case "cancel":
                    Send(new { id, result = new { accepted = Cancel(Required(args, "jobId")) } });
                    break;
                case "clear":
                    Clear();
                    Send(new { id, result = new { cleared = true } });
                    break;
                default:
                    throw new InvalidDataException("未知的 SOLIDWORKS 请求。");
            }
        }
        catch (Exception error) when (error is JsonException or InvalidDataException or InvalidOperationException)
        {
            Send(new { id, error = english ? CadLocalization.Error(error) : error.Message });
        }
    }

    private void Start(JsonElement id, string command, JsonElement args, bool english)
    {
        lock (_state)
        {
            if (_active is not null) throw new InvalidOperationException("已有 SOLIDWORKS 任务正在运行。");
            var job = new Job(Required(args, "jobId"));
            if (command != "export") _latest = null;
            var report = _latest;
            _active = job;
            job.Completion = Task.Run(() => ExecuteAsync(job, id, command, args, report, english));
        }
    }

    private async Task ExecuteAsync(Job job, JsonElement id, string command, JsonElement args, CompletedReview? cached, bool english)
    {
        object? reply = null;
        string? failure = null;
        CompletedReview? completed = null;
        try
        {
            var token = job.Cancellation.Token;
            var progress = new DirectProgress(item => Send(new
            {
                progress = new
                {
                    jobId = job.Id,
                    message = item.Message,
                    messageEn = item.MessageEn ?? CadLocalization.Progress(item.Message, command == "export"),
                    percent = item.Percent,
                },
            }));
            token.ThrowIfCancellationRequested();
            switch (command)
            {
                case "validate":
                {
                    var source = Required(args, "source");
                    var target = Required(args, "target");
                    InstalledInterop.RequireAvailable();
                    _service ??= new VerificationService();
                    var report = await _service.CompareAsync(source, target, progress, token);
                    token.ThrowIfCancellationRequested();
                    completed = new ConversionReview(job.Id, report);
                    reply = ReportResult(report);
                    break;
                }
                case "pdm_history":
                    _service ??= new VerificationService();
                    reply = await _service.ReadPdmHistoryAsync(Required(args, "path"), progress, token);
                    token.ThrowIfCancellationRequested();
                    break;
                case "pdm_compare":
                {
                    string path = Required(args, "path");
                    string drawingToken = Required(args, "drawingToken");
                    var (baseline, target) = HistoryVersions(args);
                    InstalledInterop.RequireAvailable();
                    _service ??= new VerificationService();
                    var report = await _service.ComparePdmAsync(path, drawingToken, baseline, target, progress, token);
                    token.ThrowIfCancellationRequested();
                    completed = new PdmReview(job.Id, report, path, drawingToken);
                    reply = report;
                    break;
                }
                case "export":
                {
                    if (cached is null || _service is null)
                        throw new InvalidOperationException("请先完成工程图验证，再导出 PDF。");
                    if (args.TryGetProperty("comparisonId", out var comparisonId)
                        ? comparisonId.ValueKind != JsonValueKind.String || comparisonId.GetString() != cached.Id
                        : cached is PdmReview)
                        throw new InvalidOperationException("当前对比结果已失效，请重新对比再导出 PDF。");
                    var scope = Required(args, "scope") switch
                    {
                        "actionItems" => PdfContent.ActionItems,
                        "all" => PdfContent.All,
                        _ => throw new InvalidDataException("PDF 导出范围无效。"),
                    };
                    var destination = Required(args, "path");
                    reply = cached is PdmReview history
                        ? await _service.ExportPdmPdfAsync(history.Report, history.Path, history.DrawingToken,
                            destination, scope, progress, token, english)
                        : await _service.ExportPdfAsync(((ConversionReview)cached).Report, destination,
                            scope, progress, token, english);
                    break;
                }
                default:
                    throw new InvalidDataException("未知的 SOLIDWORKS 请求。");
            }
        }
        catch (OperationCanceledException) when (job.Cancellation.IsCancellationRequested)
        {
            failure = "CAD_CANCELLED";
        }
        catch (Exception error)
        {
            failure = english ? CadLocalization.Error(error) : error.Message;
        }

        lock (_state)
        {
            if (command != "export" && job.Cancellation.IsCancellationRequested) failure = "CAD_CANCELLED";
            if (command is "validate" or "pdm_compare")
                _latest = failure is null ? completed : null;
            _active = null;
            job.Cancellation.Dispose();
            if (failure is null) Send(new { id, result = reply });
            else Send(new { id, error = failure });
        }
    }

    private bool Cancel(string jobId)
    {
        lock (_state)
        {
            if (_active is not { } job || job.Id != jobId) return false;
            job.Cancellation.Cancel();
            return true;
        }
    }

    private void Clear()
    {
        lock (_state)
        {
            if (_active is not null) throw new InvalidOperationException("请等待当前 SOLIDWORKS 任务完成。");
            _latest = null;
        }
    }

    private void Send(object value)
    {
        var line = JsonSerializer.Serialize(value, Json);
        lock (_output)
        {
            try
            {
                output.WriteLine(line);
                output.Flush();
            }
            catch (IOException)
            {
                // The host may close stdout when it closes stdin to shut the worker down.
            }
        }
    }

    private static string Required(JsonElement value, string key)
    {
        if (value.ValueKind != JsonValueKind.Object || !value.TryGetProperty(key, out var property) ||
            property.ValueKind != JsonValueKind.String || property.GetString() is not { Length: > 0 } text ||
            string.IsNullOrWhiteSpace(text))
            throw new InvalidDataException($"SOLIDWORKS 请求缺少有效的 {key}。");
        return text;
    }

    private static bool WantsEnglish(JsonElement args) => args.ValueKind == JsonValueKind.Object &&
        args.TryGetProperty("language", out var language) && language.ValueKind == JsonValueKind.String &&
        language.GetString() == "en-US";

    private static (int Baseline, int? Target) HistoryVersions(JsonElement args)
    {
        if (args.ValueKind == JsonValueKind.Object && args.TryGetProperty("baselineVersion", out var baseline) &&
            baseline.ValueKind == JsonValueKind.Number && baseline.TryGetInt32(out int version) && version > 0 &&
            args.TryGetProperty("targetVersion", out var target))
        {
            if (target.ValueKind == JsonValueKind.String && target.GetString() == "localDraft") return (version, null);
            if (target.ValueKind == JsonValueKind.Number && target.TryGetInt32(out int other) && other > 0 && other != version)
                return (version, other);
        }
        throw new InvalidDataException("PDM_VERSION_SELECTION: 请选择两个不同的签入版本，或选择本地已保存草稿。");
    }

    private static object ReportResult(ValidationReport report) => new
    {
        report.SolidWorksVersion,
        report.Passed,
        report.Differences,
        report.Review,
        source = SnapshotResult(report.Source),
        target = SnapshotResult(report.Target),
        rows = report.Rows.Select((row, index) => new
        {
            id = index + 1,
            row.Status,
            row.StatusLabel,
            row.Category,
            row.Name,
            row.Location,
            row.SourceLabel,
            row.TargetLabel,
            row.ExpectedLabel,
            row.Expected,
            row.Exact,
            row.Reason,
            row.MatchBasis,
            english = new
            {
                name = CadLocalization.Name(row),
                statusLabel = CadLocalization.Status(row.Status),
                sourceLabel = CadLocalization.DrawingLabel(row.Source),
                targetLabel = CadLocalization.DrawingLabel(row.Target),
                expectedLabel = CadLocalization.Values(row.ExpectedLabel),
                expected = CadLocalization.Values(row.Expected),
                exact = CadLocalization.Values(row.Exact),
                reason = CadLocalization.Evidence(row.Reason),
                matchBasis = CadLocalization.Evidence(row.MatchBasis),
            },
            targetAnchor = row.Target?.Anchor is { } anchor ? new { anchor.X, anchor.Y, sheet = row.Target.Sheet } : null,
        }),
    };

    private static object SnapshotResult(DrawingSnapshot snapshot) => new
    {
        snapshot.Path,
        snapshot.Unit,
        sheets = snapshot.Sheets.Select(sheet => new { sheet.Name, sheet.Width, sheet.Height }),
        references = snapshot.References.Select(reference => new
        {
            reference.Sheet, reference.View, reference.ModelPath, reference.Configuration,
        }),
        snapshot.Warnings,
        warningsEn = snapshot.Warnings.Select(CadLocalization.Warning),
    };

    public void Dispose() => _service?.Dispose();
    private abstract record CompletedReview(string Id);
    private sealed record ConversionReview(string Id, ValidationReport Report) : CompletedReview(Id);
    private sealed record PdmReview(string Id, DrawingHistoryReport Report, string Path, string DrawingToken) : CompletedReview(Id);


    private sealed record Job(string Id)
    {
        public CancellationTokenSource Cancellation { get; } = new();
        public Task? Completion { get; set; }
    }

    private sealed class DirectProgress(Action<OperationProgress> report) : IProgress<OperationProgress>
    {
        public void Report(OperationProgress value) => report(value);
    }
}
