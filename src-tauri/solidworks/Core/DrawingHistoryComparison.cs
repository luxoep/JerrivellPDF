// SPDX-License-Identifier: MIT OR Apache-2.0
using System.Globalization;

namespace ConversionMaster.Core;

internal enum DrawingHistoryStatus { Changed, Added, Removed, Review, Unchanged }

internal sealed record DrawingHistoryRow(int Id, DrawingHistoryStatus Status, MarkKind Kind,
    string Name, string NameEn, string Location, string Before, string After, string? Reason = null,
    string? ReasonEn = null)
{
    internal DrawingMark? TargetMark { get; init; }
}

internal sealed record DrawingHistoryReport(string VaultName, string FileName, int BaselineVersion,
    int? TargetVersion, string TargetKind, string SolidWorksVersion, string BaselineHash, string TargetHash,
    IReadOnlyList<DrawingHistoryRow> Rows, IReadOnlyList<string> Warnings, IReadOnlyList<string> WarningsEn)
{
    internal DrawingSnapshot? TargetDrawing { get; init; }
}

internal static class DrawingHistoryComparison
{
    private const double AnchorRange = 0.035;
    private const double AnchorSeparation = 0.012;
    private const double MovementThreshold = 0.001;

    internal static DrawingSnapshot RestoreDrawingNames(DrawingSnapshot snapshot, string originalPath)
    {
        var stagedName = Path.GetFileName(snapshot.Path);
        var originalName = Path.GetFileName(originalPath);
        var stagedStem = Path.GetFileNameWithoutExtension(stagedName);
        var originalStem = Path.GetFileNameWithoutExtension(originalName);

        string Restore(string text) => text.Replace(snapshot.Path, originalPath, StringComparison.OrdinalIgnoreCase)
            .Replace(stagedName, originalName, StringComparison.OrdinalIgnoreCase)
            .Replace(stagedStem, originalStem, StringComparison.OrdinalIgnoreCase);

        // SOLIDWORKS evaluates filename-linked drawing text when it opens each copy.
        return snapshot with
        {
            Marks = snapshot.Marks.Select(mark => mark with
            {
                DisplayText = Restore(mark.DisplayText),
                Signature = Restore(mark.Signature),
            }).ToArray(),
            Warnings = snapshot.Warnings.Select(Restore).ToArray(),
        };
    }

    public static DrawingHistoryRow[] Compare(DrawingSnapshot baseline, DrawingSnapshot target,
        CancellationToken cancellationToken)
    {
        if (baseline.Unit == DrawingUnit.Unknown || baseline.Unit != target.Unit)
            throw new InvalidOperationException("PDM_HISTORY_UNIT: 两个版本必须使用相同且可确认的英寸或毫米单位。");

        var rows = new List<DrawingHistoryRow>();
        var baselineViews = ViewScopes(baseline);
        var targetViews = ViewScopes(target);
        foreach (var view in baselineViews.Keys.Union(targetViews.Keys))
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (baselineViews.GetValueOrDefault(view) == 1 && targetViews.GetValueOrDefault(view) == 1) continue;
            rows.Add(Coverage(view.Location, "图纸页或视图缺失、改名或重名，对应范围需要人工确认。",
                "A sheet or view is missing, renamed, or duplicated. Review its correspondence manually."));
        }

        if (baseline.Marks.Count == 0 || target.Marks.Count == 0)
            rows.Add(Coverage("", "至少一个版本没有可读的已保存标注，无法确认图面是否一致。",
                "At least one version has no readable saved annotations. Drawing equivalence cannot be established."));
        if (baseline.Warnings.Count > 0 || target.Warnings.Count > 0)
            rows.Add(Coverage("", "读取时收到工程图警告，请先确认标注覆盖范围。",
                "SOLIDWORKS reported drawing warnings. Confirm the annotation coverage."));

        AddSheetSizeChanges(baseline, target, rows);
        var leftScopes = baseline.Marks.ToLookup(mark => (ViewOf(mark.Sheet, mark.View), mark.Kind));
        var rightScopes = target.Marks.ToLookup(mark => (ViewOf(mark.Sheet, mark.View), mark.Kind));
        var incompleteViews = baseline.Marks.Concat(target.Marks).Where(mark => !Readable(mark))
            .Select(mark => ViewOf(mark.Sheet, mark.View)).ToHashSet();
        bool complete = baseline.Marks.Count > 0 && target.Marks.Count > 0 &&
            baseline.Warnings.Count == 0 && target.Warnings.Count == 0;

        foreach (var scope in leftScopes.Select(group => group.Key).Union(rightScopes.Select(group => group.Key)))
        {
            cancellationToken.ThrowIfCancellationRequested();
            bool shared = baselineViews.GetValueOrDefault(scope.Item1) == 1 && targetViews.GetValueOrDefault(scope.Item1) == 1;
            var left = leftScopes[scope].ToArray();
            var right = rightScopes[scope].ToArray();
            if (shared)
                Pair(left, right, complete && !incompleteViews.Contains(scope.Item1), rows, cancellationToken);
            else
            {
                foreach (var mark in left) rows.Add(Unmatched(mark, null, review: true));
                foreach (var mark in right) rows.Add(Unmatched(null, mark, review: true));
            }
        }

        return rows.OrderBy(row => row.Status).ThenBy(row => row.Location, StringComparer.OrdinalIgnoreCase)
            .Select((row, index) => row with { Id = index + 1 }).ToArray();
    }

    private static void Pair(DrawingMark[] baseline, DrawingMark[] target, bool complete,
        List<DrawingHistoryRow> rows, CancellationToken cancellationToken)
    {
        var left = baseline.Select((mark, index) => new Entry(index, mark)).ToList();
        var right = target.Select((mark, index) => new Entry(index, mark)).ToList();

        var identityRight = Unique(right, IdentityKey);
        foreach (var (key, source) in Unique(left, IdentityKey))
        {
            if (!identityRight.TryGetValue(key, out var candidate)) continue;
            // SOLIDWORKS sometimes reassigns generic annotation names. A named
            // drawing dimension can retain its identity after moving on paper.
            if (StableIdentity(source.Mark) || Close(source.Mark, candidate.Mark) ||
                (Visible(source.Mark, candidate.Mark) && source.Mark.Anchor is null && candidate.Mark.Anchor is null))
                Record(source, candidate);
        }

        var exactRight = Unique(right, TextKey);
        foreach (var (key, source) in Unique(left, TextKey))
        {
            if (exactRight.TryGetValue(key, out var candidate) &&
                Compatible(source.Mark, candidate.Mark) && Close(source.Mark, candidate.Mark))
                Record(source, candidate);
        }

        // Compute reciprocal neighbors before removing any of their candidates.
        var nearbyLeft = Nearest(left, right, cancellationToken);
        var nearbyRight = Nearest(right, left, cancellationToken);
        foreach (var source in left.ToArray())
        {
            if (nearbyLeft.TryGetValue(source.Index, out var candidate) &&
                nearbyRight.TryGetValue(candidate.Index, out var other) && other.Index == source.Index)
                Record(source, candidate);
        }

        foreach (var entry in left)
            rows.Add(Unmatched(entry.Mark, null, !complete || !Readable(entry.Mark) ||
                right.Any(candidate => Compatible(entry.Mark, candidate.Mark))));
        foreach (var entry in right)
            rows.Add(Unmatched(null, entry.Mark, !complete || !Readable(entry.Mark) ||
                left.Any(candidate => Compatible(entry.Mark, candidate.Mark))));

        void Record(Entry source, Entry candidate)
        {
            left.Remove(source);
            right.Remove(candidate);
            var before = source.Mark;
            var after = candidate.Mark;
            if (!Readable(before) || !Readable(after))
            {
                rows.Add(MarkRow(DrawingHistoryStatus.Review, before, after, "此标注的图面证据不完整。",
                    "Saved drawing evidence for this annotation is incomplete."));
                return;
            }

            bool changed = !Visible(before, after);
            bool moved = before.Anchor is { } a && after.Anchor is { } b &&
                Math.Max(Math.Abs(a.X - b.X), Math.Abs(a.Y - b.Y)) >= MovementThreshold;
            if (changed)
                rows.Add(MarkRow(DrawingHistoryStatus.Changed, before, after, "图面内容或标注格式有变化。",
                    "The saved annotation content or format changed."));
            else if (moved)
                rows.Add(MarkRow(DrawingHistoryStatus.Changed, before, after, "标注在图纸上的位置有变化。",
                    "The saved annotation position on the sheet changed."));
            else
                rows.Add(MarkRow(DrawingHistoryStatus.Unchanged, before, after));
        }

    }

    private static Dictionary<string, Entry> Unique(IEnumerable<Entry> entries, Func<DrawingMark, string?> key) =>
        entries.Select(entry => (Key: key(entry.Mark), Entry: entry))
            .Where(item => item.Key is not null).GroupBy(item => item.Key!, StringComparer.Ordinal)
            .Where(group => group.Count() == 1).ToDictionary(group => group.Key, group => group.Single().Entry,
                StringComparer.Ordinal);

    private static Dictionary<int, Entry> Nearest(List<Entry> subjects, List<Entry> candidates,
        CancellationToken cancellationToken)
    {
        var matches = new Dictionary<int, Entry>();
        var candidateTypes = candidates.Where(entry => Readable(entry.Mark) && entry.Mark.RelativePosition is not null)
            .ToLookup(entry => entry.Mark.FeatureType);
        foreach (var subject in subjects)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (!Readable(subject.Mark) || subject.Mark.RelativePosition is not { } anchor) continue;
            double best = double.PositiveInfinity, next = double.PositiveInfinity;
            Entry? nearest = null;
            foreach (var candidate in candidateTypes[subject.Mark.FeatureType])
            {
                if (!Compatible(subject.Mark, candidate.Mark) || candidate.Mark.RelativePosition is not { } point) continue;
                double distance = Distance(anchor, point);
                if (distance < best)
                {
                    next = best;
                    best = distance;
                    nearest = candidate;
                }
                else if (distance < next) next = distance;
            }
            if (nearest is not null && best <= AnchorRange && next - best >= AnchorSeparation)
                matches.Add(subject.Index, nearest);
        }
        return matches;
    }

    private static bool Close(DrawingMark a, DrawingMark b) =>
        a.RelativePosition is { } left && b.RelativePosition is { } right && Distance(left, right) <= AnchorRange;

    private static double Distance(PaperPoint a, PaperPoint b) =>
        Math.Sqrt((a.X - b.X) * (a.X - b.X) + (a.Y - b.Y) * (a.Y - b.Y));

    private static bool Readable(DrawingMark mark) => mark.ReviewReason is null && mark.DisplayText is not ("" or "—");

    private static string Display(DrawingMark mark) => mark.DisplayText.ReplaceLineEndings("\n").Trim();

    private static bool Visible(DrawingMark left, DrawingMark right) =>
        Display(left) == Display(right) && left.Signature == right.Signature;

    private static bool StableIdentity(DrawingMark mark) => mark.Identity.StartsWith("DIM:", StringComparison.Ordinal);

    private static bool Compatible(DrawingMark left, DrawingMark right) => left.FeatureType == right.FeatureType &&
        (!StableIdentity(left) || !StableIdentity(right) || left.Identity == right.Identity);

    private static string? IdentityKey(DrawingMark mark) => string.IsNullOrWhiteSpace(mark.Identity) ? null :
        mark.FeatureType + "\0" + mark.Identity.ToUpperInvariant();

    private static string? TextKey(DrawingMark mark) => !Readable(mark) ? null :
        mark.FeatureType + "\0" + mark.Signature + "\0" + Display(mark);

    private static Dictionary<ViewScope, int> ViewScopes(DrawingSnapshot snapshot) =>
        (snapshot.HistoryViews ?? []).GroupBy(view => ViewOf(view.Sheet, view.Name))
            .ToDictionary(group => group.Key, group => group.Count());

    private static ViewScope ViewOf(string sheet, string view) =>
        new(sheet.Trim().ToUpperInvariant(), view.Trim().ToUpperInvariant());

    private static void AddSheetSizeChanges(DrawingSnapshot baseline, DrawingSnapshot target,
        List<DrawingHistoryRow> rows)
    {
        var targetSheets = target.Sheets.ToLookup(sheet => sheet.Name, StringComparer.OrdinalIgnoreCase);
        foreach (var group in baseline.Sheets.GroupBy(sheet => sheet.Name, StringComparer.OrdinalIgnoreCase))
        {
            if (group.Count() != 1 || targetSheets[group.Key].Count() != 1) continue;
            var before = group.Single();
            var after = targetSheets[group.Key].Single();
            if (Math.Abs(before.Width - after.Width) >= 0.0001 || Math.Abs(before.Height - after.Height) >= 0.0001)
                rows.Add(new(0, DrawingHistoryStatus.Changed, MarkKind.MixedText, "图纸页尺寸", "Sheet size", after.Name,
                    SheetSize(before), SheetSize(after), "工程图纸幅有变化。", "The drawing sheet size changed."));
        }

        static string SheetSize(DrawingSheet sheet) => string.Create(CultureInfo.InvariantCulture,
            $"{sheet.Width * 1000:0.###} × {sheet.Height * 1000:0.###} mm");
    }

    private static DrawingHistoryRow Coverage(string location, string reason, string reasonEn) =>
        new(0, DrawingHistoryStatus.Review, MarkKind.MixedText, "图纸覆盖", "Drawing coverage", location, "", "", reason, reasonEn);

    private static DrawingHistoryRow Unmatched(DrawingMark? before, DrawingMark? after, bool review) => review
        ? MarkRow(DrawingHistoryStatus.Review, before, after, "未找到可靠对应标注，请核对所在页和视图。",
            "No reliable counterpart was found. Check the sheet and view.")
        : MarkRow(before is null ? DrawingHistoryStatus.Added : DrawingHistoryStatus.Removed, before, after);

    private static DrawingHistoryRow MarkRow(DrawingHistoryStatus status, DrawingMark? before, DrawingMark? after,
        string? reason = null, string? reasonEn = null)
    {
        var mark = after ?? before!;
        return new(0, status, mark.Kind, mark.Name, EnglishName(mark), mark.Location,
            before is null ? "" : Display(before), after is null ? "" : Display(after), reason, reasonEn)
        {
            TargetMark = after,
        };
    }

    private static string EnglishName(DrawingMark mark) => mark.Name switch
    {
        "直径尺寸" => "Diameter",
        "半径尺寸" => "Radius",
        "倒角" => "Chamfer",
        "图纸表格" => "Drawing table",
        "标题栏文字" => "Title-block note",
        _ => mark.Kind switch
        {
            MarkKind.Angle => "Angle",
            MarkKind.GeometricTolerance => "Geometric tolerance",
            MarkKind.Roughness => "Surface roughness",
            MarkKind.Thread => "Threaded hole note",
            MarkKind.MixedText => "Drawing note",
            _ => "Dimension",
        },
    };

    private sealed record Entry(int Index, DrawingMark Mark);
    private readonly record struct ViewScope(string Sheet, string View)
    {
        public string Location => Sheet == View ? Sheet : $"{Sheet} / {View}";
    }
}
