using System.Globalization;

namespace ConversionMaster.Core;

public enum DrawingUnit { Unknown, Inch, Millimeter }
public enum MarkKind { Dimension, Thread, GeometricTolerance, Roughness, Angle, Mass, Area, MixedText }
public enum MarkLayout { Single, Limits, Symmetric, Bilateral, Sequence }
public enum MeasurementKind { Length, Angle, ThreadRange, Roughness, Mass, Area }
public enum MeasurementUnit { Inferred, Inch, Millimeter, Microinch, Micrometer, Pound, Kilogram, SquareInch, SquareMillimeter }
public enum CheckStatus { Difference, Review, Passed }

public readonly record struct PaperPoint(double X, double Y);

public readonly record struct PaperBox(double Left, double Bottom, double Right, double Top)
{
    public bool Intersects(PaperBox other) =>
        Left < other.Right && Right > other.Left && Bottom < other.Top && Top > other.Bottom;

    public PaperBox Inflate(double margin) =>
        new(Left - margin, Bottom - margin, Right + margin, Top + margin);
}

public readonly record struct SourceStamp(long Length, DateTime LastWriteUtc)
{
    public static SourceStamp Read(string path)
    {
        var file = new FileInfo(path);
        return new SourceStamp(file.Length, file.LastWriteTimeUtc);
    }
}

public readonly record struct DisplayNumber(decimal Value, int Places)
{
    public bool IsInteger => Value == decimal.Truncate(Value);

    public static bool TryRead(string value, out DisplayNumber result)
    {
        var text = value.Trim().Replace('−', '-').Replace(" ", "");
        int comma = text.LastIndexOf(',');
        if (comma >= 0)
        {
            var whole = text.Split('.')[0].TrimStart('+', '-').Split(',');
            int decimalPoint = text.IndexOf('.');
            if (whole[0].Length is 0 or > 3 || whole.Skip(1).Any(group => group.Length != 3) ||
                (decimalPoint >= 0 && comma > decimalPoint))
            {
                result = default;
                return false;
            }
            text = text.Replace(",", "");
        }
        var point = text.IndexOf('.');
        int places = point < 0 ? 0 : text.Length - point - 1;
        if (places <= 12 &&
            decimal.TryParse(text, NumberStyles.AllowDecimalPoint | NumberStyles.AllowLeadingSign,
                CultureInfo.InvariantCulture, out decimal number) &&
            Math.Abs(number) < 1_000_000_000m)
        {
            result = new DisplayNumber(number, places);
            return true;
        }

        result = default;
        return false;
    }

    public string Format() => Value.ToString("F" + Places, CultureInfo.InvariantCulture);
}

public sealed record Measurement(
    MeasurementKind Kind,
    MarkLayout Layout,
    IReadOnlyList<DisplayNumber> Values,
    string Label = "",
    MeasurementUnit Unit = MeasurementUnit.Inferred);

public sealed record DrawingMark(
    string Sheet,
    string View,
    MarkKind Kind,
    string Name,
    string Identity,
    string FeatureType,
    string Signature,
    string DisplayText,
    MarkLayout Layout,
    IReadOnlyList<DisplayNumber> Values,
    PaperPoint? Anchor,
    PaperPoint? RelativePosition,
    string? ReviewReason = null,
    PaperBox? TextBounds = null,
    IReadOnlyList<Measurement>? Measurements = null)
{
    public string Location => string.IsNullOrWhiteSpace(View) || View == Sheet
        ? Sheet
        : $"{Sheet} / {View}";
}

public sealed record DrawingSheet(
    string Name,
    double Width,
    double Height,
    IReadOnlyList<PaperBox> Occupied);

public sealed record ViewReference(string Sheet, string View, string ModelPath, string Configuration);

public sealed record DrawingView(string Sheet, string Name);

public sealed record DrawingSnapshot(
    string Path,
    DrawingUnit Unit,
    SourceStamp Stamp,
    IReadOnlyList<DrawingSheet> Sheets,
    IReadOnlyList<ViewReference> References,
    IReadOnlyList<DrawingMark> Marks,
    IReadOnlyList<string> Warnings,
    IReadOnlyList<DrawingView>? HistoryViews = null);

public sealed record ValidationRow(
    CheckStatus Status,
    DrawingMark? Source,
    DrawingMark? Target,
    string Expected,
    string Exact,
    string Reason,
    string MatchBasis)
{
    public string StatusLabel => Status switch
    {
        CheckStatus.Difference => "差异",
        CheckStatus.Review => "待确认",
        _ => "通过"
    };

    public string Name => (Source ?? Target)?.Name ?? "图纸标注";
    public MarkKind Category => (Target ?? Source)?.Kind ?? MarkKind.Dimension;
    public string Location => (Target ?? Source)?.Location ?? "";
    public string SourceLabel => Source?.DisplayText ?? "—";
    public string TargetLabel => Target?.DisplayText ?? "—";
    public string ExpectedLabel => Expected.Length == 0 ? "—" : Expected;
}

public sealed record ValidationReport(
    DrawingSnapshot Source,
    DrawingSnapshot Target,
    IReadOnlyList<ValidationRow> Rows,
    string SolidWorksVersion)
{
    public int Passed => Rows.Count(row => row.Status == CheckStatus.Passed);
    public int Differences => Rows.Count(row => row.Status == CheckStatus.Difference);
    public int Review => Rows.Count(row => row.Status == CheckStatus.Review);
}

public enum PdfContent { ActionItems, All }

public sealed record PdfResult(string Path, int SheetCount, int InlineCount, int UnplacedCount, int LegendSheetCount);

public sealed record OperationProgress(string Message, int? Percent = null, string? MessageEn = null);
