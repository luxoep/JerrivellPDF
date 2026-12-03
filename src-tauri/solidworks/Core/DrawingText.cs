using System.Text;
using System.Text.RegularExpressions;

namespace ConversionMaster.Core;

public sealed record ParsedDrawingText(
    MarkKind Kind, string Signature, IReadOnlyList<Measurement> Measurements, string? ReviewReason = null);

public static partial class DrawingText
{
    private const string Unsigned = @"(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)";
    private const string Number = @"(?:[+\-−]\s*)?" + Unsigned;
    private const string Start = @"(?<![A-Za-z\d.,/])";
    private const string End = @"(?![\d.]|,\d)";
    private const string RangeEnd = @"\s*(?:[-−–—~～]|\bTO\b|至)\s*(?<last>" + Number + @")";
    private const string RangeOrValue = @"(?<first>" + Number + @")(?:" + RangeEnd + @")?";
    private const string MassOrAreaUnit = @"(?:SQ\.?\s*(?:IN(?:CH(?:ES)?)?|MM)\.?|(?:IN|MM)\s*(?:²|\^?2)|LBS?\.?|KGS?\.?)";
    private const string PrintedUnit = MassOrAreaUnit + @"|(?:IN(?:CH(?:ES)?)?|MM)|[""″]|°|DEG(?:REES?)?";
    private const string MicroUnit = @"(?:[µμu]\s*(?:in|m)|microinch(?:es)?|micro(?:meter|metre)s?)";

    public static bool IsThread(string text) => ThreadMarker().IsMatch(text);

    public static bool IsHole(string text) => HoleMarker().IsMatch(text);

    public static ParsedDrawingText? ReadNote(string text)
    {
        bool thread = IsThread(text);
        if (thread || IsHole(text)) return ReadHole(text, thread);

        var fields = new TextFields(text);
        if (UnsupportedRoughness().IsMatch(text) && Scalar().IsMatch(text))
            return fields.Result(MarkKind.Roughness, "粗糙度对照表适用于 Ra，请核对其他参数。");
        foreach (Match match in RoughnessNote().Matches(text))
        {
            if (TryReadRoughness(match.Groups["value"].Value, out var value))
                fields.Add(match.Groups["value"].Index, match.Groups["value"].Length, value);
        }
        foreach (Match match in ExplicitRoughness().Matches(text))
        {
            if (TryReadRoughness(match.Value, out var value))
                fields.Add(match.Index, match.Length, value);
        }
        AddPlating(fields);
        AddExplicitUnits(fields);
        if (fields.Count == 0)
        {
            if (RoughnessNoteMarker().IsMatch(text) && Scalar().IsMatch(text))
                return fields.Result(MarkKind.Roughness, "粗糙度参数或数值格式待确认。");
            return ReadMixedDimension(text, chamfer: false);
        }

        var kind = fields.All(MeasurementKind.Roughness) ? MarkKind.Roughness :
            fields.All(MeasurementKind.Mass) ? MarkKind.Mass :
            fields.All(MeasurementKind.Area) ? MarkKind.Area :
            fields.All(MeasurementKind.Angle) ? MarkKind.Angle : MarkKind.MixedText;
        return fields.Result(kind);
    }

    public static ParsedDrawingText? ReadQuantityCell(string heading, string text)
    {
        if (!DisplayNumber.TryRead(text, out var number)) return null;
        var units = QuantityUnit().Matches(heading);
        if (units.Count != 1) return null;
        var (kind, unit) = ReadUnit(units[0].Value);
        string title = Compact(heading.Remove(units[0].Index, units[0].Length)).Trim('(', ')', '[', ']');
        return new ParsedDrawingText(kind == MeasurementKind.Mass ? MarkKind.Mass : MarkKind.Area, title + "#",
            [new Measurement(kind, MarkLayout.Single, [number], Unit: unit)]);
    }

    public static bool HasQuantityUnit(string heading) => QuantityUnit().IsMatch(heading);

    public static ParsedDrawingText ReadHole(string text, bool thread)
    {
        var fields = new TextFields(text);
        var designations = ThreadDesignation().Matches(text);
        foreach (Match match in HoleField().Matches(text))
        {
            string role = Compact(match.Groups["role"].Value);
            bool depth = role.Contains("DEPTH") || role.EndsWith('深') || role.EndsWith("深度");
            bool threadDepth = depth && (role.StartsWith("THREAD") || role.StartsWith("螺纹") ||
                designations.Any(designation => designation.Index < match.Index));
            string label = threadDepth ? "螺纹深度" : depth ? "孔深" :
                match.Groups["sink"].Success ? "沉头直径" :
                match.Groups["bore"].Success ? "沉孔直径" : "孔径";
            fields.AddNumbers(match, HoleKind(thread, match), label);
        }

        AddExplicitUnits(fields);
        string withoutSpecs = MaskDesignations(text);
        foreach (Match match in BareRange().Matches(withoutSpecs))
        {
            // The bare range fallback keeps thread designations and quantity literals in the signature.
            if (match.Value.Contains('.')) fields.AddNumbers(match, HoleKind(thread, match), "孔径");
        }

        string? reason = fields.HasUnassignedDecimal() ? "孔说明含有无法确定用途的数值。" :
            fields.Count == 0 && !thread ? "孔说明未读到可核验的尺寸。" : null;
        return fields.Result(thread ? MarkKind.Thread : MarkKind.Dimension, reason);
    }

    public static ParsedDrawingText? ReadMixedDimension(string text, bool chamfer)
    {
        var fields = new TextFields(text);
        AddPlating(fields);
        if (chamfer && Chamfer().Match(text) is { Success: true } match)
        {
            fields.AddScalar(match.Groups["length"], MeasurementKind.Length, "倒角尺寸");
            fields.AddScalar(match.Groups["angle"], MeasurementKind.Angle, "倒角角度");
        }

        AddExplicitUnits(fields);
        if (fields.Count == 0)
        {
            var ranges = BareRange().Matches(text);
            if (ranges.Count > 1)
            {
                for (int index = 0; index < ranges.Count; index++)
                    fields.AddNumbers(ranges[index], MeasurementKind.Length, $"第{index + 1}组尺寸");
            }
            else if (ranges.Count == 1 && DiameterMarker().IsMatch(text))
            {
                fields.AddNumbers(ranges[0], MeasurementKind.Length, "");
            }
        }
        if (fields.Count == 0) return null;

        return fields.Result(MarkKind.MixedText,
            fields.HasUnassignedDecimal() ? "混排文字含有无法归组的尺寸数值。" : null);
    }

    public static ParsedDrawingText? ReadGdt(string text)
    {
        var frameStarts = GdtFrame().Matches(text);
        if (frameStarts.Count == 0) return null;
        var fields = new TextFields(text);
        for (int index = 0; index < frameStarts.Count; index++)
        {
            var start = frameStarts[index];
            int contentStart = start.Index + start.Length;
            int next = index + 1 < frameStarts.Count ? frameStarts[index + 1].Index : text.Length;
            var number = GdtTolerance().Match(text[contentStart..next]).Groups["number"];
            if (!number.Success || !DisplayNumber.TryRead(number.Value, out var value)) return null;
            fields.Add(contentStart + number.Index, number.Length,
                new Measurement(MeasurementKind.Length, MarkLayout.Single, [value], $"第{index + 1}框"));
        }

        return fields.HasUnassignedDecimal() ? null : fields.Result(MarkKind.GeometricTolerance);
    }

    public static bool TryReadRoughness(string text, out Measurement measurement)
    {
        var match = RoughnessValue().Match(text);
        if (match.Success && DisplayNumber.TryRead(match.Groups["number"].Value, out var number))
        {
            string unit = Compact(match.Groups["unit"].Value).Replace('µ', 'U').Replace('Μ', 'U');
            var type = unit.Length == 0 ? MeasurementUnit.Inferred :
                unit is "UIN" or "MICROINCH" or "MICROINCHES" ? MeasurementUnit.Microinch : MeasurementUnit.Micrometer;
            measurement = new Measurement(MeasurementKind.Roughness, MarkLayout.Single, [number], Unit: type);
            return true;
        }
        measurement = null!;
        return false;
    }

    public static string Compact(string text) =>
        Whitespace().Replace(text, "").ToUpperInvariant().Replace('×', 'X').Replace('−', '-')
            .Replace('–', '-').Replace('—', '-').Replace("：", "").Replace(":", "").Replace("=", "");

    private static MeasurementKind HoleKind(bool thread, Match match) =>
        thread && match.Groups["last"].Success ? MeasurementKind.ThreadRange : MeasurementKind.Length;

    private static void AddPlating(TextFields fields)
    {
        foreach (Match match in PlatingField().Matches(fields.Text))
        {
            string label = match.Groups["before"].Success ? "镀前尺寸" : "镀后尺寸";
            fields.AddNumbers(match, MeasurementKind.Length, label);
        }
    }

    private static void AddExplicitUnits(TextFields fields)
    {
        foreach (Match match in SuffixedUnit().Matches(fields.Text))
        {
            var (kind, unit) = ReadUnit(match.Groups["unit"].Value);
            fields.AddNumbers(match, kind, "", unit, includeUnit: true);
        }
        foreach (Match match in PrefixedUnit().Matches(fields.Text))
        {
            var (kind, unit) = ReadUnit(match.Groups["unit"].Value);
            fields.AddNumbers(match, kind, "", unit, includeUnit: true);
        }
    }

    private static (MeasurementKind, MeasurementUnit) ReadUnit(string text)
    {
        var unit = Compact(text).Replace(".", "");
        if (unit.StartsWith("LB")) return (MeasurementKind.Mass, MeasurementUnit.Pound);
        if (unit.StartsWith("KG")) return (MeasurementKind.Mass, MeasurementUnit.Kilogram);
        if (unit.StartsWith("SQ") || unit.EndsWith('2') || unit.EndsWith('²'))
            return (MeasurementKind.Area, unit.Contains("MM") ? MeasurementUnit.SquareMillimeter : MeasurementUnit.SquareInch);
        if (unit.StartsWith("DEG") || unit == "°") return (MeasurementKind.Angle, MeasurementUnit.Inferred);
        return (MeasurementKind.Length, unit == "MM" ? MeasurementUnit.Millimeter : MeasurementUnit.Inch);
    }

    private static string MaskDesignations(string text) =>
        ThreadDesignation().Replace(text, match => new string(' ', match.Length));

    private sealed record TextField(int Start, int Length, Measurement Measurement);

    private sealed class TextFields(string text)
    {
        private readonly List<TextField> _fields = [];

        public string Text { get; } = text;
        public int Count => _fields.Count;
        public bool All(MeasurementKind kind) => _fields.All(field => field.Measurement.Kind == kind);

        public void AddScalar(Group group, MeasurementKind kind, string label)
        {
            if (group.Success && DisplayNumber.TryRead(group.Value, out var number))
                Add(group.Index, group.Length, new Measurement(kind, MarkLayout.Single, [number], label));
        }

        public void AddNumbers(Match match, MeasurementKind kind, string label,
            MeasurementUnit unit = MeasurementUnit.Inferred, bool includeUnit = false)
        {
            var first = match.Groups["first"];
            if (!first.Success || !DisplayNumber.TryRead(first.Value, out var number)) return;
            var last = match.Groups["last"];
            var layout = MarkLayout.Single;
            DisplayNumber[] values = [number];
            if (last.Success)
            {
                if (!DisplayNumber.TryRead(last.Value, out var end)) return;
                values = number.Value <= end.Value ? [number, end] : [end, number];
                layout = MarkLayout.Limits;
            }

            int start = includeUnit ? match.Index : first.Index;
            int finish = includeUnit ? match.Index + match.Length :
                last.Success ? last.Index + last.Length : first.Index + first.Length;
            Add(start, finish - start, new Measurement(kind, layout, values, label, unit));
        }

        public void Add(int start, int length, Measurement value)
        {
            if (!_fields.Any(field => field.Start < start + length && start < field.Start + field.Length))
                _fields.Add(new TextField(start, length, value));
        }

        public bool HasUnassignedDecimal()
        {
            string remaining = SymbolTag().Replace(MaskDesignations(ReplaceFields()), " ");
            return Scalar().Matches(remaining).Any(match => match.Value.Contains('.') &&
                DisplayNumber.TryRead(match.Value, out var value) && value.Places > 0);
        }

        public ParsedDrawingText Result(MarkKind kind, string? reason = null) =>
            new(kind, Compact(ReplaceFields()),
                _fields.OrderBy(field => field.Start).Select(field => field.Measurement).ToArray(), reason);

        private string ReplaceFields()
        {
            var builder = new StringBuilder(Text);
            foreach (var field in _fields.OrderByDescending(field => field.Start))
                builder.Remove(field.Start, field.Length).Insert(field.Start, "#");
            return builder.ToString();
        }
    }

    [GeneratedRegex(@"\b(?:UNC|UNF|UNEF|UNS|UNJ[CF]?|NPTF?|BSPP|BSPT|THREAD(?:ED)?)\b|螺纹|\bM\d+(?:\.\d+)?(?=\s*(?:[X×]\s*\d|-\s*\d+[GH]))", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ThreadMarker();
    [GeneratedRegex(@"(?:#\s*\d+|\d+\s*/\s*\d+|\d+(?:\.\d+)?)\s*[-–]\s*\d+\s*(?:UNC|UNF|UNEF|UNS|UNJ[CF]?|NPTF?|BSPP|BSPT)(?:\s*-\s*\d[AB])?|\bM\d+(?:\.\d+)?\s*(?:[X×]\s*\d+(?:\.\d+)?(?:\s*-\s*\d+[GH])?|-\s*\d+[GH])", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ThreadDesignation();
    [GeneratedRegex(@"<HOLE-(?:DIAM|DEPTH|SINK|BORE)>", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex HoleMarker();
    [GeneratedRegex(@"(?:(?<sink><HOLE-SINK>)|(?<bore><HOLE-BORE>))?\s*(?<role><HOLE-(?:DIAM|DEPTH)>|<MOD-DIAM>|[Ø⌀]|(?:THREAD|DRILL|HOLE)\s+(?:DEPTH|DIAM(?:ETER)?)\b|螺纹深度|孔深|孔径)\s*[:=]?\s*" + RangeOrValue + End, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex HoleField();
    [GeneratedRegex(@"<MOD-DIAM>|[Ø⌀]", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex DiameterMarker();
    [GeneratedRegex(Start + @"(?<first>" + Number + @")" + RangeEnd + @"(?![A-Za-z\d.,/])", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex BareRange();
    [GeneratedRegex(Start + RangeOrValue + @"\s*(?:(?<before>BEFORE)|AFTER)\s+PLATING\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex PlatingField();
    [GeneratedRegex(Start + @"(?<length>" + Number + @")\s*[X×]\s*(?<angle>" + Number + @")\s*°", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Chamfer();
    [GeneratedRegex(Start + RangeOrValue + @"\s*(?<unit>" + PrintedUnit + @")(?![A-Za-z\d])", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex SuffixedUnit();
    [GeneratedRegex(@"(?<![A-Za-z\d])(?:\(\s*(?<unit>" + MassOrAreaUnit + @")\s*\)|(?<unit>" + MassOrAreaUnit + @"))\s*[:=]?\s*" + RangeOrValue + End, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex PrefixedUnit();
    [GeneratedRegex(@"(?<![A-Za-z\d])" + MassOrAreaUnit + @"(?![A-Za-z\d])", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex QuantityUnit();
    [GeneratedRegex(@"(?:\bRa\b|\bSURFACE\s+(?:ROUGHNESS|FINISH)\b(?:\s+Ra\b)?|粗糙度(?:\s*Ra\b)?)\s*[:=]?\s*(?<value>" + Number + @"(?:\s*" + MicroUnit + @")?)" + End, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex RoughnessNote();
    [GeneratedRegex(@"\b(?:RA|RZ|SURFACE\s+(?:ROUGHNESS|FINISH))\b|粗糙度", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex RoughnessNoteMarker();
    [GeneratedRegex(@"\b(?:RZ(?:DIN)?|RQ|RT|RMAX|RPK|RVK)\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex UnsupportedRoughness();
    [GeneratedRegex(Start + Number + @"\s*" + MicroUnit + @"(?![A-Za-z])", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ExplicitRoughness();
    [GeneratedRegex(@"^\s*(?:Ra\s*[:=]?\s*)?(?<number>" + Number + @")\s*(?<unit>" + MicroUnit + @")?\s*$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex RoughnessValue();
    [GeneratedRegex(@"<GTOL-[A-Z0-9_-]+>", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex GdtFrame();
    [GeneratedRegex(@"^(?:[\s|Ø⌀]+|<(?:MOD|CL)-[^<>]+>)*(?<number>" + Number + @")" + End, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex GdtTolerance();
    [GeneratedRegex(Start + Number + @"(?![A-Za-z\d.,/])", RegexOptions.CultureInvariant)]
    private static partial Regex Scalar();
    [GeneratedRegex(@"<[^<>]+>", RegexOptions.CultureInvariant)]
    private static partial Regex SymbolTag();
    [GeneratedRegex(@"\s+", RegexOptions.CultureInvariant)]
    private static partial Regex Whitespace();
}
