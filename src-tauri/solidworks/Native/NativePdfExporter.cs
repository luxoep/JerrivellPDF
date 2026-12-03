using System.Text;
using System.Text.RegularExpressions;
using ConversionMaster.Core;
using SolidWorks.Interop.sldworks;
using SolidWorks.Interop.swconst;

namespace ConversionMaster.SolidWorks;

internal static class NativePdfExporter
{
    private static readonly double[] NoteHeights = [0.0028, 0.00235];
    private static readonly double[] NoteGaps = [0.003, 0.0035, 0.0045, 0.006, 0.010, 0.015, 0.020, 0.025, 0.032];
    private static readonly double[] NoteShifts = [0, 0.0015, -0.0015, 0.003, -0.003];
    private static readonly double[] LeaderGaps = [0.008, 0.013, 0.020, 0.026, 0.032, 0.040, 0.050];
    private static readonly double[] LeaderShifts = [0, 0.004, -0.004, 0.008, -0.008, 0.014, -0.014, 0.020, -0.020, 0.030, -0.030];
    private const double LineSpacing = 1.55;
    private static readonly Regex NoteTokens = new(@"\s+|[0-9A-Za-z+.\-−–/µ°²]+|.", RegexOptions.CultureInvariant);

    public static PdfResult Export(ValidationReport report, string destination, PdfContent content,
        IProgress<OperationProgress>? progress, CancellationToken cancellationToken)
    {
        destination = Path.GetFullPath(destination);
        if (!Path.GetExtension(destination).Equals(".pdf", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("请选择 .pdf 输出文件。");
        var outputFolder = Path.GetDirectoryName(destination)
            ?? throw new InvalidOperationException("PDF 路径不完整。");
        LocalDrawing.RequireAvailable(outputFolder);
        if (LocalDrawing.ExistsLocally(destination))
            throw new IOException("输出 PDF 已存在，请选择新的文件名。");
        LocalDrawing.RequireAvailable(report.Source.Path);
        LocalDrawing.RequireAvailable(report.Target.Path);
        if (SourceStamp.Read(report.Source.Path) != report.Source.Stamp ||
            SourceStamp.Read(report.Target.Path) != report.Target.Stamp)
            throw new InvalidOperationException("工程图在验证后已修改，请重新验证再导出。");

        using var session = SolidWorksSession.Connect();
        using var work = new ReviewFiles();
        progress?.Report(new OperationProgress("创建公制工程图校审副本", 12));
        File.Copy(report.Target.Path, work.Drawing, overwrite: false);
        File.SetAttributes(work.Drawing, FileAttributes.Normal);
        cancellationToken.ThrowIfCancellationRequested();

        (int Inline, int Unplaced, int LegendSheets) annotations;
        int sheetCount;
        using (var lease = session.OpenDrawing(work.Drawing, writable: true,
                   referenceFolder: Path.GetDirectoryName(report.Target.Path)))
        {
            var model = lease.Model;
            var drawing = (IDrawingDoc)model;
            session.Activate(model);
            VerifyReferences(drawing, report.Target);
            var layers = CreateLayers(model);
            progress?.Report(new OperationProgress("在公制工程图上布置旁注与图例", 32));
            annotations = Annotate(model, drawing, report, content, layers, cancellationToken);

            cancellationToken.ThrowIfCancellationRequested();
            progress?.Report(new OperationProgress("保存带原生旁注的校审副本", 68));
            model.ClearSelection2(true);
            int saveError = 0, saveWarning = 0;
            if (!model.Save3((int)swSaveAsOptions_e.swSaveAsOptions_Silent, ref saveError, ref saveWarning) || saveError != 0)
                throw new InvalidOperationException($"未能保存校审副本（错误 {saveError}，警告 {saveWarning}）。");
            cancellationToken.ThrowIfCancellationRequested();
            progress?.Report(new OperationProgress("SOLIDWORKS 正在导出 PDF", 82));
            sheetCount = ExportDrawing(session, drawing, model, work.Pdf);
        }

        cancellationToken.ThrowIfCancellationRequested();
        work.Publish(destination);
        progress?.Report(new OperationProgress("PDF 已保存", 100));
        return new PdfResult(destination, sheetCount, annotations.Inline, annotations.Unplaced, annotations.LegendSheets);
    }

    private static (int Inline, int Unplaced, int LegendSheets) Annotate(IModelDoc2 model, IDrawingDoc drawing,
        ValidationReport report, PdfContent content, Layers layers, CancellationToken cancellationToken)
    {
        var selected = report.Rows
            .Where(row => content == PdfContent.All || row.Status != CheckStatus.Passed).ToArray();
        var bySheet = selected.ToLookup(row => row.Target?.Sheet, StringComparer.OrdinalIgnoreCase);
        var targetText = report.Target.Marks.Where(mark => mark.TextBounds.HasValue)
            .ToLookup(mark => mark.Sheet, StringComparer.OrdinalIgnoreCase);
        int inline = 0;
        int legendSheets = 0;

        foreach (var sheet in report.Target.Sheets)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (!drawing.ActivateSheet(sheet.Name))
                throw new InvalidOperationException($"无法激活校审副本中的图纸页《{sheet.Name}》。");
            drawing.EditSheet();
            var occupied = new List<PaperBox>(sheet.Occupied);
            var nearbyText = targetText[sheet.Name];
            foreach (var row in bySheet[sheet.Name])
            {
                cancellationToken.ThrowIfCancellationRequested();
                if (WriteInline(model, row, row.Target!, sheet, occupied, nearbyText, layers.For(row.Status)))
                    inline++;
            }
            if (WriteLegend(model, sheet, occupied, layers, content, cancellationToken))
                legendSheets++;
        }

        return (inline, selected.Length - inline, legendSheets);
    }

    private static bool WriteInline(IModelDoc2 model, ValidationRow row, DrawingMark mark, DrawingSheet sheet,
        List<PaperBox> occupied, IEnumerable<DrawingMark> nearbyText, string layer)
    {
        bool hasReason = row.Status != CheckStatus.Passed;
        string reason = string.Join(" ", row.Reason.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries))
            .TrimEnd('。', '.').Replace('<', '〈').Replace('>', '〉');
        string text = hasReason ? $"{row.StatusLabel} · {reason}" : row.StatusLabel;
        var layouts = hasReason
            ? NoteLayouts(text).Concat(NoteLayouts(reason)).ToArray()
            : [[text]];
        if (Write(leader: false)) return true;
        return hasReason && Write(leader: true);

        bool Write(bool leader)
        {
            foreach (double height in NoteHeights)
            {
                foreach (var lines in layouts)
                {
                    var placed = TryPlace(lines, height, mark, sheet, occupied, nearbyText, leader);
                    if (placed is null) continue;
                    var annotation = AddNote(model, lines[0], placed.Position, layer, height);
                    if (placed.Leader is { } attachment && !AddLeader(annotation, attachment, placed.LeaderSide))
                    {
                        if (!annotation.Select3(false, null) || !model.Extension.DeleteSelection2(0))
                            throw new InvalidOperationException("无法移除未能定位引线的校审旁注。");
                        continue;
                    }
                    for (int index = 1; index < lines.Length; index++)
                        AddNote(model, lines[index],
                            new PaperPoint(placed.Position.X, placed.Position.Y - index * height * LineSpacing), layer, height);
                    occupied.Add(placed.Bounds);
                    return true;
                }
            }
            return false;
        }
    }

    private static IEnumerable<string[]> NoteLayouts(string text)
    {
        yield return [text];
        foreach (double width in new[] { 24.0, 17.0, 12.0, 8.0 })
        {
            var lines = WrapNote(text, width);
            if (lines.Length > 1) yield return lines;
        }
    }

    private static string[] WrapNote(string text, double width)
    {
        var lines = new List<string>();
        var line = new StringBuilder();
        double used = 0;
        foreach (Match match in NoteTokens.Matches(text))
        {
            var token = match.Value;
            bool space = string.IsNullOrWhiteSpace(token);
            if (space && line.Length == 0) continue;
            double length = TextWidth(token);
            if (!space && used + length > width && line.Length != 0)
            {
                lines.Add(line.ToString().TrimEnd());
                line.Clear();
                used = 0;
            }
            line.Append(token);
            used += length;
        }
        if (line.Length != 0) lines.Add(line.ToString().TrimEnd());
        return lines.ToArray();
    }

    private static Placement? TryPlace(string[] lines, double textHeight, DrawingMark mark, DrawingSheet sheet,
        List<PaperBox> occupied, IEnumerable<DrawingMark> nearbyText, bool leader)
    {
        var bounds = mark.TextBounds;
        if (bounds == null && mark.Anchor is { } origin)
            bounds = new PaperBox(origin.X - 0.005, origin.Y - 0.003, origin.X + 0.005, origin.Y + 0.004);
        if (bounds is not { } target) return null;

        const double margin = 0.004;
        double width = lines.Max(line => NoteWidth(line, textHeight));
        double noteBoxHeight = textHeight * (1.35 + (lines.Length - 1) * LineSpacing);
        double alignedTop = (target.Top + target.Bottom + noteBoxHeight) / 2;
        double centeredLeft = (target.Left + target.Right - width) / 2;
        double[] shifts = leader ? LeaderShifts : NoteShifts;
        double[] gaps = leader ? LeaderGaps : NoteGaps;
        var candidates = gaps.SelectMany(gap => shifts.SelectMany(shift => new PaperPoint[]
        {
            new(target.Right + gap, alignedTop + shift),
            new(target.Left - width - gap, alignedTop + shift),
            new(centeredLeft + shift, target.Top + gap + noteBoxHeight),
            new(centeredLeft + shift, target.Bottom - gap)
        }));
        foreach (var candidate in candidates)
        {
            var box = new PaperBox(candidate.X, candidate.Y - noteBoxHeight, candidate.X + width, candidate.Y).Inflate(0.0012);
            if (!HasSpace(box, sheet, occupied, margin)) continue;
            double ownDistance = SeparationSquared(box, target);
            if (!leader)
            {
                if (nearbyText.Any(other => !ReferenceEquals(other, mark) &&
                    other.TextBounds is { } otherBox && SeparationSquared(box, otherBox) < ownDistance)) continue;
                return new Placement(candidate, box);
            }

            double firstWidth = NoteWidth(lines[0], textHeight);
            bool leftLeader = (target.Left + target.Right) / 2 < candidate.X + firstWidth / 2;
            var tail = new PaperPoint(leftLeader ? candidate.X : candidate.X + firstWidth, candidate.Y - textHeight * 0.65);
            var tip = new PaperPoint(Math.Clamp(tail.X, target.Left, target.Right), Math.Clamp(tail.Y, target.Bottom, target.Top));
            if (nearbyText.Any(other => !ReferenceEquals(other, mark) &&
                    other.TextBounds is { } otherBox && Crosses(tail, tip, otherBox.Inflate(0.0005))) ||
                occupied.Skip(sheet.Occupied.Count).Any(other => Crosses(tail, tip, other))) continue;
            return new Placement(candidate, box, tip,
                leftLeader ? swLeaderSide_e.swLS_LEFT : swLeaderSide_e.swLS_RIGHT);
        }
        return null;
    }

    private static bool AddLeader(IAnnotation note, PaperPoint target, swLeaderSide_e side)
    {
        _ = note.SetLeader3((int)swLeaderStyle_e.swSTRAIGHT, (int)side, false, false, false, false);
        return note.GetLeaderCount() > 0 && note.SetLeaderAttachmentPointAtIndex(0, target.X, target.Y, 0);
    }

    private static bool Crosses(PaperPoint start, PaperPoint end, PaperBox box)
    {
        double first = 0, last = 1;
        return Clip(start.X, end.X - start.X, box.Left, box.Right) &&
               Clip(start.Y, end.Y - start.Y, box.Bottom, box.Top);

        bool Clip(double origin, double delta, double minimum, double maximum)
        {
            if (Math.Abs(delta) < 1e-9) return origin >= minimum && origin <= maximum;
            double entry = (minimum - origin) / delta;
            double exit = (maximum - origin) / delta;
            first = Math.Max(first, Math.Min(entry, exit));
            last = Math.Min(last, Math.Max(entry, exit));
            return first <= last;
        }
    }

    private sealed record Placement(PaperPoint Position, PaperBox Bounds, PaperPoint? Leader = null,
        swLeaderSide_e LeaderSide = swLeaderSide_e.swLS_SMART);

    private static double SeparationSquared(PaperBox first, PaperBox second)
    {
        double x = Math.Max(0, Math.Max(first.Left - second.Right, second.Left - first.Right));
        double y = Math.Max(0, Math.Max(first.Bottom - second.Top, second.Bottom - first.Top));
        return x * x + y * y;
    }

    private static bool WriteLegend(IModelDoc2 model, DrawingSheet sheet, List<PaperBox> occupied,
        Layers layers, PdfContent content, CancellationToken cancellationToken)
    {
        const double height = 0.0028;
        const double margin = 0.018;
        const double gap = 0.004;
        const double step = 0.006;
        const double padding = 0.0012;
        var items = new List<(string Text, string Layer)>
        {
            ("校审说明", layers.Legend),
            ("红色 差异", layers.Difference),
            ("橙色 待确认", layers.Review)
        };
        if (content == PdfContent.All) items.Add(("蓝色 通过", layers.Passed));
        double width = items.Sum(item => NoteWidth(item.Text, height)) + gap * (items.Count - 1);
        double boxHeight = height * 1.35;
        for (double y = sheet.Height - margin - padding; y >= margin + padding + boxHeight; y -= step)
        {
            cancellationToken.ThrowIfCancellationRequested();
            for (double x = margin + padding; x + width + padding <= sheet.Width - margin; x += step)
            {
                var box = new PaperBox(x, y - boxHeight, x + width, y).Inflate(padding);
                if (!HasSpace(box, sheet, occupied, margin)) continue;
                double left = x;
                foreach (var (text, layer) in items)
                {
                    AddNote(model, text, new PaperPoint(left, y), layer, height);
                    left += NoteWidth(text, height) + gap;
                }
                return true;
            }
        }
        return false;
    }

    private static double NoteWidth(string text, double height) =>
        Math.Max(0.005, TextWidth(text) * height);

    private static double TextWidth(string text) => text.Sum(character => character > 255 ? 1.23 : 0.77);

    private static bool HasSpace(PaperBox box, DrawingSheet sheet, List<PaperBox> occupied, double margin) =>
        box.Left >= margin && box.Right <= sheet.Width - margin &&
        box.Bottom >= margin && box.Top <= sheet.Height - margin && !occupied.Any(box.Intersects);

    private static Layers CreateLayers(IModelDoc2 model)
    {
        var manager = model.GetLayerManager() as ILayerMgr
            ?? throw new InvalidOperationException("工程图没有可用的图层管理器。");
        return new Layers(Create("校审-通过", 29, 100, 174), Create("校审-差异", 176, 38, 59),
            Create("校审-待确认", 168, 85, 10), Create("校审-说明", 58, 69, 82));

        string Create(string name, int red, int green, int blue)
        {
            string unique = name;
            for (int suffix = 2; manager.GetLayer(unique) is ILayer; suffix++)
                unique = $"{name}-{suffix}";
            int color = red | (green << 8) | (blue << 16);
            manager.AddLayer(unique, "ConversionMaster 校审旁注", color,
                (int)swLineStyles_e.swLineCONTINUOUS, (int)swLineWeights_e.swLW_THIN);
            var layer = manager.GetLayer(unique) as ILayer
                ?? throw new InvalidOperationException("无法创建校审图层。");
            layer.Visible = true;
            layer.Printable = true;
            return unique;
        }
    }

    private static IAnnotation AddNote(IModelDoc2 model, string text, PaperPoint position, string layer, double height)
    {
        model.ClearSelection2(true);
        var note = model.InsertNote(text) as INote
            ?? throw new InvalidOperationException("SOLIDWORKS 未能插入原生旁注。");
        var annotation = (IAnnotation)note.GetAnnotation();
        annotation.Layer = layer;
        if (annotation.GetTextFormat(0) is ITextFormat format)
        {
            format.CharHeight = height;
            format.TypeFaceName = "Microsoft YaHei";
            annotation.SetTextFormat(0, false, format);
        }
        if (!annotation.SetPosition2(position.X, position.Y, 0))
            throw new InvalidOperationException("SOLIDWORKS 无法定位校审旁注。");
        return annotation;
    }

    private static string[] SheetNames(IDrawingDoc drawing) =>
        ((Array)drawing.GetSheetNames()).OfType<string>().ToArray();

    private static void VerifyReferences(IDrawingDoc drawing, DrawingSnapshot snapshot)
    {
        var expected = snapshot.References.Where(item => !string.IsNullOrWhiteSpace(item.ModelPath))
            .ToDictionary(item => (item.Sheet, item.View));
        if (drawing.GetViews() is not Array groups)
            throw new InvalidOperationException("无法核对校审副本的视图引用。");

        foreach (var group in groups.OfType<Array>())
        {
            var views = group.OfType<IView>().ToArray();
            if (views.Length == 0) continue;
            string sheet = views[0].GetName2().Trim();
            foreach (var view in views.Skip(1))
            {
                var key = (sheet, view.GetName2().Trim());
                if (!expected.Remove(key, out var reference)) continue;
                var candidatePath = (view.ReferencedDocument as IModelDoc2)?.GetPathName();
                if (!SolidWorksSession.SamePath(candidatePath, reference.ModelPath) ||
                    (view.ReferencedConfiguration ?? "") != reference.Configuration)
                    throw new InvalidOperationException($"校审副本的模型引用与原图不同（{key.Item1} / {key.Item2}）。");
            }
        }
        if (expected.Count > 0)
            throw new InvalidOperationException("校审副本缺少原图的一部分视图。");
    }

    private static int ExportDrawing(SolidWorksSession session, IDrawingDoc drawing, IModelDoc2 model, string path)
    {
        model.ClearSelection2(true);
        model.GraphicsRedraw2();
        var pages = SheetNames(drawing);
        var pdf = session.Application.GetExportFileData((int)swExportDataFileType_e.swExportPdfData) as IExportPdfData
            ?? throw new InvalidOperationException("SOLIDWORKS 未提供 PDF 导出接口。");
        pdf.ViewPdfAfterSaving = false;
        if (!pdf.SetSheets((int)swExportDataSheetsToExport_e.swExportData_ExportSpecifiedSheets, pages))
            throw new InvalidOperationException("SOLIDWORKS 无法设置 PDF 图纸页列表。");

        const int colorOption = (int)swUserPreferenceToggle_e.swPDFExportInColor;
        bool previousColor = session.Application.GetUserPreferenceToggle(colorOption);
        try
        {
            if (!previousColor) session.Application.SetUserPreferenceToggle(colorOption, true);
            int errors = 0;
            int warnings = 0;
            bool saved = model.Extension.SaveAs(path, (int)swSaveAsVersion_e.swSaveAsCurrentVersion,
                (int)swSaveAsOptions_e.swSaveAsOptions_Silent, pdf, ref errors, ref warnings);
            if (!saved || errors != 0 || !File.Exists(path))
                throw new InvalidOperationException($"PDF 导出失败（错误 {errors}，警告 {warnings}）。");
            return pages.Length;
        }
        finally
        {
            if (!previousColor) session.Application.SetUserPreferenceToggle(colorOption, false);
        }
    }

    private sealed record Layers(string Passed, string Difference, string Review, string Legend)
    {
        public string For(CheckStatus status) => status switch
        {
            CheckStatus.Passed => Passed,
            CheckStatus.Difference => Difference,
            _ => Review
        };
    }

    private sealed class ReviewFiles : IDisposable
    {
        private readonly string _folder;

        public ReviewFiles()
        {
            _folder = Path.Combine(Path.GetTempPath(), "ConversionMaster-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(_folder);
            Drawing = Path.Combine(_folder, Path.GetFileName(_folder) + ".SLDDRW");
            Pdf = Path.Combine(_folder, "review.pdf");
        }

        public string Drawing { get; }
        public string Pdf { get; }

        public void Publish(string destination)
        {
            using (var file = File.OpenRead(Pdf))
            {
                Span<byte> prefix = stackalloc byte[5];
                if (file.Read(prefix) != 5 || !prefix.SequenceEqual("%PDF-"u8))
                    throw new InvalidOperationException("导出文件没有有效的 PDF 文件头。");
            }

            var output = Path.GetDirectoryName(destination) ?? throw new InvalidOperationException("PDF 路径不完整。");
            var pending = Path.Combine(output, $".JerrivellReview-{Guid.NewGuid():N}.pdf");
            try
            {
                File.Copy(Pdf, pending, overwrite: false);
                File.Move(pending, destination, overwrite: false);
            }
            finally
            {
                if (File.Exists(pending)) File.Delete(pending);
            }
        }

        public void Dispose()
        {
            try { Directory.Delete(_folder, recursive: true); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
    }
}
