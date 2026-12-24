using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using ConversionMaster.Core;
using SolidWorks.Interop.sldworks;
using SolidWorks.Interop.swconst;

namespace ConversionMaster.SolidWorks;

internal static partial class DrawingReader
{
    private const int NoOption = (int)swUserPreferenceOption_e.swDetailingNoOptionSpecified;
    private const string InvalidValue = "图面文字不足以可靠提取数值和小数位。";
    private const string HistoryTextMissing = "未保存可读取的图面文字。";

    public static DrawingSnapshot Read(SolidWorksSession.DrawingLease lease, string path, SourceStamp stamp,
        bool collectGeometry, IProgress<OperationProgress>? progress, CancellationToken cancellationToken,
        bool compareHistory = false)
    {
        var model = lease.Model;
        var drawing = (IDrawingDoc)model;
        var unit = UnitFromCode(model.Extension.GetUserPreferenceInteger((int)swUserPreferenceIntegerValue_e.swUnitsLinear, NoOption));
        var warnings = new List<string>();
        if (lease.OpenError != 0 || lease.OpenWarning != 0)
            warnings.Add($"{Path.GetFileName(path)} 的打开状态为错误 {lease.OpenError}、警告 {lease.OpenWarning}。");

        var sheets = new List<DrawingSheet>();
        var references = new List<ViewReference>();
        var marks = new List<DrawingMark>();
        var historyViews = compareHistory ? new List<DrawingView>() : null;
        if (drawing.GetViews() is not Array groups || groups.Length == 0)
            throw new InvalidOperationException("SOLIDWORKS 未返回工程图的页和视图。");

        foreach (var group in groups.OfType<Array>())
        {
            cancellationToken.ThrowIfCancellationRequested();
            var views = group.OfType<IView>().ToArray();
            if (views.Length == 0) continue;
            string sheetName = views[0].GetName2().Trim();
            var sheet = drawing.Sheet[sheetName] as ISheet;
            if (sheet == null || sheet.GetName() != sheetName)
                throw new InvalidOperationException($"无法读取图纸页《{sheetName}》的尺寸。");
            double width = 0, height = 0;
            sheet.GetSize(ref width, ref height);
            if (!(width > 0 && height > 0))
                throw new InvalidOperationException($"图纸页《{sheetName}》的宽度或高度无效。");

            progress?.Report(new OperationProgress($"读取 {Path.GetFileName(path)} · {sheetName}"));
            var occupied = new List<PaperBox>();
            for (var i = 0; i < views.Length; i++)
            {
                cancellationToken.ThrowIfCancellationRequested();
                var view = views[i];
                string viewName = i == 0 ? sheetName : view.GetName2().Trim();
                historyViews?.Add(new DrawingView(sheetName, viewName));
                var bounds = ViewBounds(view, width, height, i == 0);
                if (i > 0)
                {
                    // This name is embedded in the drawing. Never resolve the
                    // pointer or use the name to look up a file on disk.
                    string modelName = Path.GetFileName(view.GetReferencedModelName()) ?? "";
                    if (modelName.Length != 0)
                        references.Add(new ViewReference(sheetName, viewName, modelName, view.ReferencedConfiguration ?? ""));
                }

                var scope = new ReadScope(sheetName, viewName, bounds, unit);
                for (IDisplayDimension? dim = view.GetFirstDisplayDimension5(); dim is not null; dim = dim.GetNext5())
                {
                    cancellationToken.ThrowIfCancellationRequested();
                    ReadMark(() => ReadDimension(scope, dim, compareHistory), MarkKind.Dimension, "尺寸");
                }

                if (view.GetGTols() is Array gdts)
                {
                    foreach (var gdt in gdts.OfType<IGtol>())
                        ReadMark(() => ReadGdt(scope, gdt, compareHistory), MarkKind.GeometricTolerance, "形位公差");
                }

                if (view.GetSFSymbols() is Array roughness)
                {
                    foreach (var symbol in roughness.OfType<ISFSymbol>())
                        ReadMark(() => ReadRoughness(scope, symbol, compareHistory), MarkKind.Roughness, "粗糙度");
                }

                IEnumerable<INote> notes = (view.GetNotes() as Array)?.OfType<INote>() ?? [];
                INote[] titleBlockNotes = [];
                if (i == 0 && sheet.SheetFormatVisible && sheet.TitleBlock is ITitleBlock titleBlock &&
                    titleBlock.GetNotes() is Array titleNotes)
                {
                    titleBlockNotes = titleNotes.OfType<INote>().ToArray();
                    notes = notes.Concat(titleBlockNotes).Distinct();
                }
                foreach (var note in notes)
                    ReadMark(() => compareHistory ? ReadHistoryNote(scope, note, titleBlockNotes.Contains(note)) :
                        ReadNote(scope, note), MarkKind.MixedText, "文字标注");

                if (view.GetTableAnnotations() is Array tables)
                {
                    foreach (var table in tables.OfType<ITableAnnotation>())
                    {
                        if (compareHistory)
                        {
                            ReadMark(() => ReadHistoryTable(scope, table, cancellationToken), MarkKind.MixedText, "图纸表格");
                            continue;
                        }
                        try { marks.AddRange(ReadTable(scope, table, occupied, collectGeometry, cancellationToken)); }
                        catch (COMException)
                        {
                            warnings.Add($"{sheetName} / {viewName} 有表格无法读取。");
                        }
                    }
                }

                if (collectGeometry && view.GetAnnotations() is Array annotations)
                {
                    foreach (var annotation in annotations.OfType<IAnnotation>())
                    {
                        cancellationToken.ThrowIfCancellationRequested();
                        CollectGeometry(annotation, width, height, occupied);
                    }
                }
                if (collectGeometry && i > 0)
                    CollectViewEdges(view, width, height, occupied);

                void ReadMark(Func<DrawingMark?> read, MarkKind kind, string name)
                {
                    cancellationToken.ThrowIfCancellationRequested();
                    try
                    {
                        var mark = read();
                        if (mark is null) return;
                        marks.Add(mark);
                        if (collectGeometry && mark.TextBounds is { } box)
                            occupied.Add(box.Inflate(0.0014));
                        else if (collectGeometry && mark.Anchor is { } anchor)
                            occupied.Add(TextBox(anchor, mark.DisplayText, 0.004, 0,
                                swTextPosition_e.swCENTER).Inflate(0.0014));
                    }
                    catch (COMException error)
                    {
                        marks.Add(scope.Mark(kind, name, "", name, "", "读取失败", MarkLayout.Single, [], null,
                            $"读取标注失败（0x{error.HResult:X8}）。"));
                    }
                }
            }

            sheets.Add(new DrawingSheet(sheetName, width, height, occupied));
        }

        if (sheets.Count == 0)
            throw new InvalidOperationException("工程图没有可读取的图纸页。");
        if (marks.Count == 0)
            warnings.Add($"《{Path.GetFileName(path)}》未读到已保存的原生标注。请确认工程图已保存详图数据。");

        return new DrawingSnapshot(path, unit, stamp, sheets, references, marks, warnings, historyViews);
    }

    private static DrawingMark? ReadDimension(ReadScope scope, IDisplayDimension display, bool compareHistory)
    {
        var annotation = display.GetAnnotation() as IAnnotation;
        if (IsHidden(annotation)) return null;
        var data = display.GetDisplayData() as IDisplayData;
        var visible = DrawingText.NormalizeAngles(DisplayText(data));
        var textBounds = TextBounds(data);
        var context = string.Join(" ", new[]
        {
            display.GetText((int)swDimensionTextParts_e.swDimensionTextPrefix),
            display.GetText((int)swDimensionTextParts_e.swDimensionTextSuffix),
            display.GetText((int)swDimensionTextParts_e.swDimensionTextCalloutAbove),
            display.GetText((int)swDimensionTextParts_e.swDimensionTextCalloutBelow)
        }.Where(piece => !string.IsNullOrWhiteSpace(piece)));
        var typed = display.GetDimension2(0) as IDimension;
        var tolerance = (swTolType_e?)typed?.Tolerance?.Type ?? swTolType_e.swTolNONE;
        var type = (swDimensionType_e)display.Type2;
        var anchor = Position(annotation);
        var identity = DimensionIdentity(typed?.FullName);
        bool angular = type is swDimensionType_e.swAngularDimension or swDimensionType_e.swAngularOrdinateDimension ||
            type != swDimensionType_e.swChamferDimension && DrawingText.IsDisplayedAngle(visible);
        var kind = angular ? MarkKind.Angle : MarkKind.Dimension;
        string name = angular ? "角度" : type switch
        {
            swDimensionType_e.swDiameterDimension or swDimensionType_e.swDiametricLinearDimension => "直径尺寸",
            swDimensionType_e.swRadialDimension or swDimensionType_e.swRadialLinearDimension => "半径尺寸",
            swDimensionType_e.swAngularDimension or swDimensionType_e.swAngularOrdinateDimension => "角度",
            swDimensionType_e.swChamferDimension => "倒角",
            _ => "尺寸"
        };

        string? reason = AnnotationIssue(annotation);
        if (compareHistory)
        {
            string historyIdentity = identity.Length == 0 ? HistoryIdentity(annotation) : $"DIM:{identity}";
            if (string.IsNullOrWhiteSpace(visible)) reason ??= HistoryTextMissing;
            string historyFormat = $"{tolerance}|{context}|{display.GetOverride()}|{display.ShowDimensionValue}";
            return scope.Mark(kind, name, historyIdentity, type.ToString(), historyFormat, visible,
                MarkLayout.Single, [], anchor, reason, textBounds);
        }

        var layout = tolerance switch
        {
            swTolType_e.swTolLIMIT => MarkLayout.Limits,
            swTolType_e.swTolBILAT => MarkLayout.Bilateral,
            swTolType_e.swTolSYMMETRIC => MarkLayout.Symmetric,
            _ => MarkLayout.Single
        };

        bool isThread = DrawingText.IsThread(visible + " " + context);
        if (isThread || display.IsHoleCallout() || DrawingText.IsHole(visible))
        {
            var hole = DrawingText.ReadHole(visible, isThread);
            return scope.Parsed(hole, isThread ? "螺纹孔说明" : "孔标注", identity,
                isThread ? "THREAD" : "HOLE", visible, anchor, reason, textBounds);
        }

        bool chamfer = type == swDimensionType_e.swChamferDimension;
        if (!angular && DrawingText.ReadMixedDimension(visible, chamfer) is { } mixed &&
            (chamfer || mixed.Measurements.Count > 1 || mixed.Measurements.Any(field => field.Label.Length != 0) ||
                (layout == MarkLayout.Single && mixed.Measurements.Any(field => field.Layout == MarkLayout.Limits))))
            return scope.Parsed(mixed, chamfer ? "倒角" : "混排尺寸", identity, type.ToString(), visible, anchor, reason, textBounds);

        if (display.GetOverride() || !display.ShowDimensionValue)
            reason ??= "尺寸值被覆盖或隐藏。";
        if (typed is null)
            reason ??= "图纸未保存可读取的尺寸或公差类型，需要复核。";
        if (!angular && !display.GetUseDocUnits() && UnitFromCode(display.GetUnits()) != scope.Unit)
            reason ??= "标注使用了与图纸不同的单位。";
        if (angular && UnsupportedAngleUnits().IsMatch(visible))
            reason ??= "角度采用弧度或度分秒格式，需要核对。";
        if ((!angular && !IsSupportedLength(type)) ||
            tolerance is not (swTolType_e.swTolNONE or swTolType_e.swTolBASIC or swTolType_e.swTolLIMIT
                or swTolType_e.swTolBILAT or swTolType_e.swTolSYMMETRIC))
        {
            reason ??= "这种尺寸或公差形式需要人工复核。";
        }

        var numericText = QuantityPrefix().Replace(visible, "");
        var values = Numbers(numericText);
        int requiredCount = layout switch
        {
            MarkLayout.Limits or MarkLayout.Symmetric => 2,
            MarkLayout.Bilateral => 3,
            _ => 1
        };
        if (values.Count != requiredCount || Fraction().IsMatch(numericText) || numericText.Contains(','))
            reason ??= InvalidValue;
        if (layout == MarkLayout.Limits) values = values.OrderBy(value => value.Value).ToList();
        if (layout == MarkLayout.Bilateral && values.Count == 3)
        {
            var tokens = NumericToken().Matches(numericText).Select(match => match.Value.Trim()).ToArray();
            if (tokens.Length == 3 && !Signed(tokens[0]) && Signed(tokens[1]) && Signed(tokens[2]))
                values = [values[0], .. values.Skip(1).OrderByDescending(value => value.Value)];
            else
                reason ??= "无法从图面确定名义值和上下公差。";
        }

        string signature = tolerance + "|" + Normalize(DrawingText.NormalizeAngles(context));
        return scope.Mark(kind, name, identity, angular ? "ANGLE" : type.ToString(), signature, visible, layout, values, anchor, reason, textBounds);
    }

    private static DrawingMark? ReadGdt(ReadScope scope, IGtol gdt, bool compareHistory)
    {
        var annotation = gdt.GetAnnotation() as IAnnotation;
        if (IsHidden(annotation)) return null;
        var data = annotation?.GetDisplayData() as IDisplayData;
        string displayed = DisplayText(data);
        var anchor = Position(annotation);
        var bounds = TextBounds(data);
        var annotationIssue = AnnotationIssue(annotation);
        string identity = compareHistory ? HistoryIdentity(annotation) : "";
        var fieldsByFrame = new List<Measurement>();
        var signatures = new List<string>();
        var formatted = new List<string>();
        string? issue = null;
        int activeFrames = 0;
        try
        {
            short frameCount = gdt.GetFrameCount();
            for (short index = 1; index <= frameCount; index++)
            {
                var fields = Strings(gdt.GetFrameValues(index));
                var symbols = Strings(gdt.GetFrameSymbols3(index));
                if (fields.All(string.IsNullOrWhiteSpace) && symbols.All(string.IsNullOrWhiteSpace)) continue;
                activeFrames++;
                var composite = gdt.GetCompositeFrame2(index);
                if (fields.Length < 5 || (symbols.Length == 0 && !composite) ||
                    !DisplayNumber.TryRead(fields[0], out var number))
                {
                    issue = "公差框数值或分框结构待确认。";
                    continue;
                }

                var values = new List<DisplayNumber> { number };
                if (!string.IsNullOrWhiteSpace(fields[1]))
                {
                    if (DisplayNumber.TryRead(fields[1], out var secondary)) values.Add(secondary);
                    else issue = "公差框的第二个公差值无法读取。";
                }

                fieldsByFrame.Add(new Measurement(MeasurementKind.Length,
                    values.Count == 1 ? MarkLayout.Single : MarkLayout.Sequence, values, $"第{activeFrames}框"));
                var diameter = Strings(gdt.GetFrameDiameterSymbols(index));
                signatures.Add(string.Join("|", symbols.Concat(diameter).Concat(fields.Skip(2)).Select(Normalize)) +
                    "|" + composite);
                var zone = (diameter.FirstOrDefault() == "True" ? "<MOD-DIAM> " : "") +
                    fields[0] + symbols.ElementAtOrDefault(1);
                formatted.Add(string.Join(" ", new[] { symbols.FirstOrDefault(), zone, fields[1] }
                    .Concat(fields.Skip(2)).Where(field => !string.IsNullOrWhiteSpace(field))));
            }
        }
        catch (COMException)
        {
            issue = "公差框结构未能从原生标注读出。";
        }

        var visible = DrawingText.ReadGdt(displayed);
        if (visible is not null && (activeFrames == 0 || visible.Measurements.Count == activeFrames) &&
            (issue is not null || fieldsByFrame.Count == 0 || fieldsByFrame.All(field => field.Values.Count == 1)))
        {
            // The display stream carries the drawn diameter and precision. The native
            // frame also carries datum modifiers and composite-frame relationships.
            if (issue is null && fieldsByFrame.Count == activeFrames && activeFrames > 0)
            {
                if (!fieldsByFrame.Select(field => field.Values[0].Value)
                        .SequenceEqual(visible.Measurements.Select(field => field.Values[0].Value)))
                    annotationIssue ??= "公差框数值或分框结构待确认。";
                visible = visible with { Signature = visible.Signature + "|" + string.Join(";", signatures) };
            }
            return scope.Parsed(visible, "形位公差", identity, "GDT", displayed, anchor, annotationIssue, bounds);
        }
        if (visible is not null && visible.Measurements.Count != activeFrames)
            issue ??= "公差框数值或分框结构待确认。";

        if (fieldsByFrame.Count == 0) issue ??= "未读到可核验的公差框数值。";
        if (string.IsNullOrEmpty(displayed)) displayed = string.Join(" · ", formatted);
        return scope.Parsed(new ParsedDrawingText(MarkKind.GeometricTolerance, string.Join("|", signatures), fieldsByFrame, issue),
            "形位公差", identity, "GDT", displayed, anchor, annotationIssue, bounds);
    }

    private static DrawingMark? ReadRoughness(ReadScope scope, ISFSymbol symbol, bool compareHistory)
    {
        var annotation = symbol.GetAnnotation() as IAnnotation;
        if (IsHidden(annotation)) return null;
        var rendered = Enumerable.Range(0, symbol.GetTextCount()).Select(symbol.GetTextAtIndex)
            .Where(text => !string.IsNullOrWhiteSpace(text)).ToArray();
        string displayed = string.Join(" / ", rendered);

        var slots = new[]
        {
            swSurfaceFinishSymbolText_e.swSFSymbolMaximumRoughness,
            swSurfaceFinishSymbolText_e.swSFSymbolMinimumRoughness,
            swSurfaceFinishSymbolText_e.swSFSymbolRoughnessValue1,
            swSurfaceFinishSymbolText_e.swSFSymbolRoughnessValue2,
            swSurfaceFinishSymbolText_e.swSFSymbolRoughnessValue3
        };
        var fields = new List<Measurement>();
        string? reason = null;
        foreach (var slot in slots)
        {
            string text = symbol.GetText((int)slot)?.Trim() ?? "";
            if (text.Length == 0) continue;
            if (DrawingText.TryReadRoughness(text, out var field))
                fields.Add(field with { Label = slot switch
                {
                    swSurfaceFinishSymbolText_e.swSFSymbolMaximumRoughness => "最大粗糙度",
                    swSurfaceFinishSymbolText_e.swSFSymbolMinimumRoughness => "最小粗糙度",
                    _ => $"粗糙度{fields.Count + 1}"
                } });
            else
                reason ??= "粗糙度参数或数值格式待确认。";
        }

        if (fields.Count == 0 && reason is null && rendered.Length == 1 &&
            DrawingText.TryReadRoughness(rendered[0], out var renderedValue))
            fields.Add(renderedValue);
        if (fields.Count == 0) reason ??= "粗糙度符号未读到 Ra 数值。";
        // Different clients store a lone printed value in either limit slot.
        // Keep both roles for a true two-limit symbol and for explicit limit text.
        if (fields.Count == 1 && rendered.Length == 1 &&
            DrawingText.TryReadRoughness(rendered[0], out var shown))
        {
            var field = fields[0];
            if (shown.Values[0].Value != field.Values[0].Value ||
                (shown.Unit != MeasurementUnit.Inferred && field.Unit != MeasurementUnit.Inferred && shown.Unit != field.Unit))
                reason ??= "粗糙度参数或数值格式待确认。";
            else if (!compareHistory)
                fields[0] = field with { Label = "Ra", Unit = shown.Unit == MeasurementUnit.Inferred ? field.Unit : shown.Unit };
        }
        string signature = $"{symbol.GetSymbol()}|{symbol.GetSymbolAllAround()}|{symbol.GetSymbolSurfaceTexture()}";
        if (compareHistory) signature += "|" + string.Join("|", fields.Select(field => field.Label));
        return scope.Parsed(new ParsedDrawingText(MarkKind.Roughness, signature, fields, reason),
            "粗糙度 Ra", compareHistory ? HistoryIdentity(annotation) : "", "SURFACE", displayed,
            Position(annotation), AnnotationIssue(annotation),
            TextBounds(annotation?.GetDisplayData() as IDisplayData));
    }

    private static DrawingMark? ReadNote(ReadScope scope, INote note)
    {
        var annotation = note.GetAnnotation() as IAnnotation;
        if (IsHidden(annotation)) return null;
        var data = annotation?.GetDisplayData() as IDisplayData;
        string text = note.GetText()?.Trim() ?? "";
        var parsed = DrawingText.ReadNote(text);
        if (parsed is null || parsed.ReviewReason is not null)
        {
            string rendered = DisplayText(data);
            if (rendered != text && DrawingText.ReadNote(rendered) is { } resolved &&
                (parsed is null || resolved.ReviewReason is null))
            {
                text = rendered;
                parsed = resolved;
            }
        }
        if (parsed is null)
        {
            if (!ResolvedNoteText(text)) text = DisplayText(data);
            if (string.IsNullOrWhiteSpace(text)) return null;
            parsed = DrawingText.PlainNote(text);
        }
        return scope.Parsed(parsed, parsed.Measurements.Count == 0 && parsed.Kind == MarkKind.MixedText
                ? "文字标注" : TextMarkName(parsed.Kind), HistoryIdentity(annotation), "NOTE", text, Position(annotation),
            AnnotationIssue(annotation), TextBounds(data));
    }

    private static DrawingMark? ReadHistoryNote(ReadScope scope, INote note, bool titleBlock)
    {
        var annotation = note.GetAnnotation() as IAnnotation;
        if (IsHidden(annotation)) return null;
        var data = annotation?.GetDisplayData() as IDisplayData;
        string text = note.GetText()?.Trim() ?? "";
        string? reason = AnnotationIssue(annotation);
        if (!ResolvedNoteText(text))
        {
            string displayed = DisplayText(data);
            if (ResolvedNoteText(displayed))
                text = displayed;
            else
                reason ??= HistoryTextMissing;
        }
        var kind = titleBlock ? MarkKind.MixedText : DrawingText.ReadNote(text)?.Kind ?? MarkKind.MixedText;
        return scope.Mark(kind, titleBlock ? "标题栏文字" : kind == MarkKind.MixedText ? "文字标注" : TextMarkName(kind),
            HistoryIdentity(annotation), "NOTE", "", text, MarkLayout.Single, [], Position(annotation), reason, TextBounds(data));
    }

    private static bool ResolvedNoteText(string text) => text.Length > 0 &&
        !text.Contains("$PRP", StringComparison.OrdinalIgnoreCase) &&
        !text.Contains("ERROR!<", StringComparison.OrdinalIgnoreCase);

    private static DrawingMark? ReadHistoryTable(ReadScope scope, ITableAnnotation table,
        CancellationToken cancellationToken)
    {
        const int maxCells = 4096;
        const int maxCharacters = 16384;
        var annotation = table.GetAnnotation() as IAnnotation;
        if (IsHidden(annotation)) return null;
        int rows = table.TotalRowCount, columns = table.TotalColumnCount;
        var visibleRows = new List<string>();
        string? reason = AnnotationIssue(annotation);
        if (rows < 1 || columns < 1 || (long)rows * columns > maxCells)
            reason ??= "表格的已保存结构无法完整读取。";
        else
        {
            var visibleColumns = Enumerable.Range(0, columns).Where(column => !table.ColumnHidden[column]).ToArray();
            int length = 0;
            for (int row = 0; row < rows; row++)
            {
                cancellationToken.ThrowIfCancellationRequested();
                if (table.RowHidden[row]) continue;
                string rowText = string.Join(" | ", visibleColumns.Select(column => table.DisplayedText2[row, column, true] ?? ""));
                length += rowText.Length + 1;
                if (length > maxCharacters)
                {
                    reason ??= "表格的已保存文字超过读取范围。";
                    break;
                }
                visibleRows.Add(rowText);
            }
        }
        string text = string.Join("\n", visibleRows);
        if (text.Length == 0) reason ??= HistoryTextMissing;
        return scope.Mark(MarkKind.MixedText, "图纸表格", HistoryIdentity(annotation), $"TABLE_{table.Type}",
            "", text, MarkLayout.Single, [], Position(annotation), reason);
    }

    private static IEnumerable<DrawingMark> ReadTable(ReadScope scope, ITableAnnotation table, List<PaperBox> occupied,
        bool collectGeometry, CancellationToken cancellationToken)
    {
        var annotation = table.GetAnnotation() as IAnnotation;
        if (IsHidden(annotation) || Position(annotation) is not { } position) yield break;
        int rows = table.TotalRowCount;
        int columns = table.TotalColumnCount;
        if (rows < 1 || columns < 1) yield break;

        var widths = Enumerable.Range(0, columns)
            .Select(column => table.ColumnHidden[column] ? 0 : table.GetColumnWidth(column)).ToArray();
        var heights = Enumerable.Range(0, rows)
            .Select(row => table.RowHidden[row] ? 0 : table.GetRowHeight(row)).ToArray();
        double width = widths.Sum(), height = heights.Sum();
        var corner = (swBOMConfigurationAnchorType_e)table.AnchorType;
        double left = position.X - (corner is swBOMConfigurationAnchorType_e.swBOMConfigurationAnchor_TopRight or
            swBOMConfigurationAnchorType_e.swBOMConfigurationAnchor_BottomRight ? width : 0);
        double top = position.Y + (corner is swBOMConfigurationAnchorType_e.swBOMConfigurationAnchor_BottomLeft or
            swBOMConfigurationAnchorType_e.swBOMConfigurationAnchor_BottomRight ? height : 0);
        if (collectGeometry) occupied.Add(new PaperBox(left, top - height, left + width, top).Inflate(0.001));

        int headerCount = Math.Clamp(table.GetHeaderCount(), 0, rows);
        var headerStyle = (swTableHeaderPosition_e)table.GetHeaderStyle();
        int headerStart = headerStyle == swTableHeaderPosition_e.swTableHeader_Bottom ? rows - headerCount : 0;
        int headerEnd = headerStyle == swTableHeaderPosition_e.swTableHeader_None ? 0 : headerStart + headerCount;
        var headings = new string?[columns];
        for (int column = 0; column < columns; column++)
        {
            if (widths[column] == 0) continue;
            for (int row = headerStart; row < headerEnd; row++)
            {
                if (heights[row] == 0) continue;
                string text = table.DisplayedText2[row, column, true] ?? "";
                if (DrawingText.HasQuantityUnit(text)) headings[column] = text;
            }
        }

        string featureType = $"TABLE_{table.Type}";
        string tableName = annotation?.GetName() ?? "";
        double cellTop = top;
        for (int row = 0; row < rows; row++)
        {
            cancellationToken.ThrowIfCancellationRequested();
            double cellBottom = cellTop - heights[row];
            if (heights[row] == 0 || (row >= headerStart && row < headerEnd))
            {
                cellTop = cellBottom;
                continue;
            }

            double cellLeft = left;
            for (int column = 0; column < columns; column++)
            {
                if (widths[column] == 0) continue;
                double cellRight = cellLeft + widths[column];
                string text = table.DisplayedText2[row, column, true]?.Trim() ?? "";
                var parsed = DrawingText.ReadNote(text);
                if (parsed is null && headings[column] is { } heading)
                {
                    parsed = DrawingText.ReadQuantityCell(heading, text);
                    if (parsed is not null) text = $"{text} ({heading})";
                }
                if (parsed?.Measurements.Any(field => field.Kind is MeasurementKind.Mass or MeasurementKind.Area) == true)
                {
                    var bounds = new PaperBox(cellLeft, cellBottom, cellRight, cellTop);
                    var center = new PaperPoint((cellLeft + cellRight) / 2, (cellBottom + cellTop) / 2);
                    string identity = tableName.Length == 0 ? "" : $"{tableName}|{row}|{column}";
                    yield return scope.Parsed(parsed, TextMarkName(parsed.Kind), identity, featureType, text, center,
                        AnnotationIssue(annotation), bounds);
                }
                cellLeft = cellRight;
            }
            cellTop = cellBottom;
        }
    }

    private static string TextMarkName(MarkKind kind) => kind switch
    {
        MarkKind.Thread => "螺纹孔说明",
        MarkKind.Dimension => "孔标注",
        MarkKind.Angle => "角度说明",
        MarkKind.Roughness => "粗糙度 Ra",
        MarkKind.GeometricTolerance => "形位公差",
        MarkKind.Mass => "重量",
        MarkKind.Area => "面积",
        _ => "混排文字"
    };

    private static string? AnnotationIssue(IAnnotation? annotation) =>
        annotation?.IsDangling() == true ? "标注已悬空。" : null;

    private static string HistoryIdentity(IAnnotation? annotation) =>
        annotation?.GetName() is { Length: > 0 } name ? $"ANN:{name}" : "";

    private static List<DisplayNumber> Numbers(string text)
    {
        var result = new List<DisplayNumber>();
        foreach (Match match in NumericToken().Matches(text))
        {
            if (DisplayNumber.TryRead(match.Value, out var number)) result.Add(number);
        }
        return result;
    }

    private static bool Signed(string value) => value.Length > 0 && value[0] is '+' or '-' or '−';

    private static string DimensionIdentity(string? fullName)
    {
        if (string.IsNullOrWhiteSpace(fullName)) return "";
        int filePart = fullName.LastIndexOf('@');
        return filePart > 0 ? fullName[..filePart] : fullName;
    }

    private static string Normalize(string text) =>
        WhiteSpace().Replace(UnitWords().Replace(text, ""), "").ToUpperInvariant();

    private static bool IsHidden(IAnnotation? annotation) =>
        annotation?.Visible == (int)swAnnotationVisibilityState_e.swAnnotationHidden;

    private static DrawingUnit UnitFromCode(int code) => (swLengthUnit_e)code switch
    {
        swLengthUnit_e.swINCHES => DrawingUnit.Inch,
        swLengthUnit_e.swMM => DrawingUnit.Millimeter,
        _ => DrawingUnit.Unknown
    };

    private static bool IsSupportedLength(swDimensionType_e type) => type is
        swDimensionType_e.swOrdinateDimension or swDimensionType_e.swLinearDimension or swDimensionType_e.swArcLengthDimension or
        swDimensionType_e.swRadialDimension or swDimensionType_e.swDiameterDimension or swDimensionType_e.swHorOrdinateDimension or
        swDimensionType_e.swVertOrdinateDimension or swDimensionType_e.swHorLinearDimension or swDimensionType_e.swVertLinearDimension or
        swDimensionType_e.swRadialLinearDimension or swDimensionType_e.swDiametricLinearDimension;

    private static PaperPoint? Position(IAnnotation? annotation) =>
        annotation?.GetPosition() is double[] { Length: >= 2 } point && double.IsFinite(point[0]) && double.IsFinite(point[1])
            ? new PaperPoint(point[0], point[1]) : null;

    private static PaperBox ViewBounds(IView view, double width, double height, bool sheetView) =>
        !sheetView && view.GetOutline() is double[] { Length: >= 4 } box && box[2] > box[0] && box[3] > box[1]
            ? new PaperBox(box[0], box[1], box[2], box[3]) : new PaperBox(0, 0, width, height);

    private static string[] Strings(object? values) =>
        values is Array array ? array.Cast<object?>().Select(value => Convert.ToString(value) ?? "").ToArray() : [];

    private static string DisplayText(IDisplayData? data) => data == null ? "" :
        string.Join(" ", Enumerable.Range(0, data.GetTextCount()).Select(data.GetTextAtIndex)
            .Where(value => !string.IsNullOrWhiteSpace(value)).Select(value => value.Trim()));

    private static void CollectGeometry(IAnnotation annotation, double width, double height, List<PaperBox> boxes)
    {
        try
        {
            if (IsHidden(annotation) || annotation.GetDisplayData() is not IDisplayData data) return;
            for (int i = 0; i < data.GetTextCount(); i++)
            {
                if (data.GetTextPositionAtIndex(i) is not double[] { Length: >= 2 } location) continue;
                var point = new PaperPoint(location[0], location[1]);
                if (point.X < 0 || point.Y < 0 || point.X > width || point.Y > height) continue;
                double size = Math.Clamp(data.GetTextHeightAtIndex(i), 0.0015, 0.020);
                boxes.Add(TextBox(point, data.GetTextAtIndex(i), size, data.GetTextAngleAtIndex(i),
                    (swTextPosition_e)data.GetTextRefPositionAtIndex(i)).Inflate(0.0014));
            }

            for (int i = 0; i < data.GetLineCount(); i++)
            {
                if (data.GetLineAtIndex2(i) is not double[] { Length: >= 10 } line) continue;
                double x1 = line[4], y1 = line[5], x2 = line[7], y2 = line[8];
                AddSegment(new PaperPoint(x1, y1), new PaperPoint(x2, y2), width, height, boxes);
            }
        }
        catch (COMException)
        {
            // The original annotation anchor still protects the text when a view cannot return its graphics.
        }
    }

    private static PaperBox? TextBounds(IDisplayData? data)
    {
        if (data is null) return null;
        PaperBox? combined = null;
        try
        {
            for (int i = 0; i < data.GetTextCount(); i++)
            {
                if (data.GetTextPositionAtIndex(i) is not double[] { Length: >= 2 } origin) continue;
                var box = TextBox(new PaperPoint(origin[0], origin[1]), data.GetTextAtIndex(i),
                    Math.Clamp(data.GetTextHeightAtIndex(i), 0.0015, 0.020), data.GetTextAngleAtIndex(i),
                    (swTextPosition_e)data.GetTextRefPositionAtIndex(i));
                combined = combined is { } previous
                    ? new PaperBox(Math.Min(previous.Left, box.Left), Math.Min(previous.Bottom, box.Bottom),
                        Math.Max(previous.Right, box.Right), Math.Max(previous.Top, box.Top))
                    : box;
            }
        }
        catch (COMException) { }
        return combined;
    }

    private static PaperBox TextBox(PaperPoint point, string text, double charHeight, double radians, swTextPosition_e reference)
    {
        double width = Math.Max(0.002, text.Sum(character => character > 255 ? 1.05 : 0.68) * charHeight);
        double height = charHeight * 1.3;
        double left = reference switch
        {
            swTextPosition_e.swUPPER_RIGHT or swTextPosition_e.swLOWER_RIGHT => -width,
            swTextPosition_e.swUPPER_CENTER or swTextPosition_e.swCENTER => -width / 2,
            _ => 0
        };
        double bottom = reference switch
        {
            swTextPosition_e.swUPPER_LEFT or swTextPosition_e.swUPPER_RIGHT or swTextPosition_e.swUPPER_CENTER => -height,
            swTextPosition_e.swCENTER => -height / 2,
            _ => 0
        };
        double sin = Math.Sin(radians), cos = Math.Cos(radians);
        PaperPoint[] corners =
        [
            Rotate(left, bottom), Rotate(left + width, bottom),
            Rotate(left, bottom + height), Rotate(left + width, bottom + height)
        ];
        return new PaperBox(corners.Min(corner => corner.X), corners.Min(corner => corner.Y),
            corners.Max(corner => corner.X), corners.Max(corner => corner.Y));

        PaperPoint Rotate(double x, double y) =>
            new(point.X + x * cos - y * sin, point.Y + x * sin + y * cos);
    }

    private static void CollectViewEdges(IView view, double width, double height, List<PaperBox> occupied)
    {
        try
        {
            // In Detailing mode these are the drawing's saved display polylines.
            if (view.ModelToViewTransform?.ArrayData is not double[] { Length: >= 13 } matrix) return;
            _ = view.GetPolylines7(1, out object geometry);
            if (geometry is not double[] lines) return;
            for (int start = 0; start + 9 <= lines.Length;)
            {
                int metadataLength = (int)lines[start + 1];
                int header = start + 2 + metadataLength;
                if (metadataLength < 0 || header + 7 > lines.Length) break;
                int vertices = (int)lines[header + 6];
                int first = header + 7;
                if (vertices < 0 || vertices > (lines.Length - first) / 3) break;
                for (int i = 1; i < vertices; i++)
                    AddSegment(Project(first + (i - 1) * 3), Project(first + i * 3), width, height, occupied);
                start = first + vertices * 3;
            }

            PaperPoint Project(int offset)
            {
                double x = lines[offset], y = lines[offset + 1], z = lines[offset + 2];
                return new PaperPoint(
                    (x * matrix[0] + y * matrix[3] + z * matrix[6]) * matrix[12] + matrix[9],
                    (x * matrix[1] + y * matrix[4] + z * matrix[7]) * matrix[12] + matrix[10]);
            }
        }
        catch (COMException)
        {
            // Some view representations expose only the annotation geometry.
        }
    }

    private static void AddSegment(PaperPoint start, PaperPoint end, double width, double height, List<PaperBox> occupied)
    {
        if (!Inside(start) || !Inside(end)) return;
        double dx = end.X - start.X, dy = end.Y - start.Y;
        int pieces = Math.Clamp((int)Math.Ceiling(Math.Min(Math.Abs(dx), Math.Abs(dy)) / 0.004), 1, 40);
        var previous = start;
        for (int part = 1; part <= pieces; part++)
        {
            var next = new PaperPoint(start.X + dx * part / pieces, start.Y + dy * part / pieces);
            occupied.Add(new PaperBox(Math.Min(previous.X, next.X), Math.Min(previous.Y, next.Y),
                Math.Max(previous.X, next.X), Math.Max(previous.Y, next.Y)).Inflate(0.001));
            previous = next;
        }

        bool Inside(PaperPoint point) => point.X >= 0 && point.X <= width && point.Y >= 0 && point.Y <= height;
    }

    private sealed record ReadScope(string Sheet, string View, PaperBox Bounds, DrawingUnit Unit)
    {
        public DrawingMark Parsed(ParsedDrawingText parsed, string name, string identity, string featureType,
            string text, PaperPoint? anchor, string? reason, PaperBox? textBounds) =>
            Mark(parsed.Kind, name, identity, featureType, parsed.Signature, text, MarkLayout.Sequence,
                parsed.Measurements.SelectMany(field => field.Values).ToArray(), anchor,
                reason ?? parsed.ReviewReason, textBounds, parsed.Measurements);

        public DrawingMark Mark(MarkKind kind, string name, string identity, string featureType, string signature,
            string text, MarkLayout layout, IReadOnlyList<DisplayNumber> values, PaperPoint? anchor, string? reason,
            PaperBox? textBounds = null, IReadOnlyList<Measurement>? measurements = null)
        {
            if (anchor is null && textBounds is { } box)
                anchor = new PaperPoint((box.Left + box.Right) / 2, (box.Bottom + box.Top) / 2);
            PaperPoint? normalized = anchor is { } position
                ? new PaperPoint((position.X - Bounds.Left) / (Bounds.Right - Bounds.Left),
                    (position.Y - Bounds.Bottom) / (Bounds.Top - Bounds.Bottom)) : null;
            return new DrawingMark(Sheet, View, kind, name, identity, featureType, signature,
                string.IsNullOrWhiteSpace(text) ? "—" : text, layout, values, anchor, normalized, reason, textBounds, measurements);
        }
    }

    [GeneratedRegex(@"(?<![\d.])(?:[+\-−]\s*)?(?:\d+(?:\.\d+)?|\.\d+)(?![\d.])", RegexOptions.CultureInvariant)]
    private static partial Regex NumericToken();
    [GeneratedRegex(@"(?<!\w)\d+\s*[X×](?=\s|[Ø⌀.(])", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex QuantityPrefix();
    [GeneratedRegex(@"\d+\s*/\s*\d+", RegexOptions.CultureInvariant)]
    private static partial Regex Fraction();
    [GeneratedRegex(@"['′]|\bRAD(?:IANS?)?\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex UnsupportedAngleUnits();
    [GeneratedRegex(@"\b(?:INCHES|INCH|MM|IN)\b|[""″]", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex UnitWords();
    [GeneratedRegex(@"\s+", RegexOptions.CultureInvariant)]
    private static partial Regex WhiteSpace();
}
