namespace ConversionMaster.Core;

public static class DrawingComparison
{
    public static ValidationReport Compare(DrawingSnapshot source, DrawingSnapshot target, string version,
        CancellationToken cancellationToken = default)
    {
        if (source.Unit != DrawingUnit.Inch || target.Unit != DrawingUnit.Millimeter)
            throw new InvalidOperationException("请选择英寸制原图和毫米制目标图。");

        var rows = new List<ValidationRow>();
        var sourceScopes = source.Marks.Select((mark, index) => new Entry(index, mark))
            .GroupBy(entry => Scope(entry.Mark)).ToDictionary(group => group.Key, group => group.ToList());
        var targetScopes = target.Marks.Select((mark, index) => new Entry(index, mark))
            .GroupBy(entry => Scope(entry.Mark)).ToDictionary(group => group.Key, group => group.ToList());

        foreach (var scope in sourceScopes.Keys.Union(targetScopes.Keys))
        {
            cancellationToken.ThrowIfCancellationRequested();
            var left = sourceScopes.GetValueOrDefault(scope) ?? [];
            var right = targetScopes.GetValueOrDefault(scope) ?? [];
            PairScope(left, right, rows);
        }

        return new ValidationReport(source, target,
            rows.OrderBy(row => row.Status).ThenBy(row => row.Location, StringComparer.OrdinalIgnoreCase).ToArray(),
            version);
    }

    private static void PairScope(List<Entry> left, List<Entry> right, List<ValidationRow> rows)
    {
        var usedLeft = new HashSet<int>();
        var usedRight = new HashSet<int>();
        var leftByIdentity = UniqueIdentities(left);
        var rightByIdentity = UniqueIdentities(right);
        foreach (var (identity, source) in leftByIdentity)
        {
            if (rightByIdentity.TryGetValue(identity, out var target))
                Pair(source, target, "同页、同视图、相同标注标识");
        }

        var leftBySignature = UniqueStructures(left.Where(entry => !usedLeft.Contains(entry.Index)));
        var rightBySignature = UniqueStructures(right.Where(entry => !usedRight.Contains(entry.Index)));
        foreach (var (signature, source) in leftBySignature)
        {
            if (rightBySignature.TryGetValue(signature, out var target))
                Pair(source, target, "同页同视图的唯一说明或公差框结构");
        }

        var remainingLeft = left.Where(entry => !usedLeft.Contains(entry.Index)).ToArray();
        var remainingRight = right.Where(entry => !usedRight.Contains(entry.Index)).ToArray();
        var nearestOnLeft = remainingRight.ToDictionary(target => target.Index, target => FindNearest(target, remainingLeft));
        var nearestOnRight = remainingLeft.ToDictionary(source => source.Index, source => FindNearest(source, remainingRight));
        foreach (var source in remainingLeft)
        {
            if (nearestOnRight[source.Index] is { } target &&
                nearestOnLeft[target.Index]?.Index == source.Index)
                Pair(source, target, "同页同视图的相互唯一位置匹配");
        }

        foreach (var source in left.Where(entry => !usedLeft.Contains(entry.Index)))
        {
            rows.Add(new ValidationRow(CheckStatus.Review, source.Mark, null, "", "",
                "公制图无可靠对应，请核对漏标或位置。", "待确认"));
        }

        foreach (var target in right.Where(entry => !usedRight.Contains(entry.Index)))
        {
            rows.Add(new ValidationRow(CheckStatus.Review, null, target.Mark, "", "",
                "英制图无可靠对应，请核对多标或位置。", "待确认"));
        }

        void Pair(Entry source, Entry target, string basis)
        {
            usedLeft.Add(source.Index);
            usedRight.Add(target.Index);
            rows.Add(ConversionRules.Evaluate(source.Mark, target.Mark, basis));
        }
    }

    private static Dictionary<string, Entry> UniqueIdentities(IEnumerable<Entry> entries) =>
        entries.Where(entry => !string.IsNullOrWhiteSpace(entry.Mark.Identity))
            .GroupBy(entry => entry.Mark.Identity, StringComparer.OrdinalIgnoreCase)
            .Where(group => group.Count() == 1)
            .ToDictionary(group => group.Key, group => group.Single(), StringComparer.OrdinalIgnoreCase);

    private static Dictionary<(string Feature, string Signature), Entry> UniqueStructures(IEnumerable<Entry> entries) =>
        entries.Where(entry => entry.Mark.Measurements is not null && entry.Mark.ReviewReason is null &&
                !string.IsNullOrWhiteSpace(entry.Mark.Signature))
            .GroupBy(entry => (entry.Mark.FeatureType, entry.Mark.Signature))
            .Where(group => group.Count() == 1)
            .ToDictionary(group => group.Key, group => group.Single());

    private static Entry? FindNearest(Entry source, IEnumerable<Entry> choices)
    {
        if (source.Mark.RelativePosition is not { } origin) return null;

        const double maximumDistance = 0.040;
        const double minimumSeparation = 0.012;
        double best = double.PositiveInfinity;
        double second = double.PositiveInfinity;
        Entry? nearest = null;

        foreach (var choice in choices)
        {
            if (choice.Mark.RelativePosition is not { } position || choice.Mark.FeatureType != source.Mark.FeatureType)
                continue;
            double dx = origin.X - position.X;
            double dy = origin.Y - position.Y;
            double distance = Math.Sqrt(dx * dx + dy * dy);
            if (distance < best)
            {
                second = best;
                best = distance;
                nearest = choice;
            }
            else if (distance < second)
            {
                second = distance;
            }
        }

        return best <= maximumDistance && second - best >= minimumSeparation ? nearest : null;
    }

    private static (string Sheet, string View, MarkKind Kind) Scope(DrawingMark mark) =>
        (mark.Sheet.Trim().ToUpperInvariant(), mark.View.Trim().ToUpperInvariant(), mark.Kind);

    private sealed record Entry(int Index, DrawingMark Mark);
}
