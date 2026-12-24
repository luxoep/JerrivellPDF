using System.Globalization;

namespace ConversionMaster.Core;

public static class ConversionRules
{
    private const decimal MillimetersPerInch = 25.4m;
    private const decimal KilogramsPerPound = 0.45359237m;
    private const decimal SquareMillimetersPerSquareInch = MillimetersPerInch * MillimetersPerInch;

    private static readonly Dictionary<decimal, decimal> RoughnessTable = new()
    {
        [500] = 12.5m, [250] = 6.3m, [125] = 3.2m, [63] = 1.6m,
        [48] = 1.2m, [32] = 0.8m, [16] = 0.4m, [4] = 0.1m
    };

    public static ValidationRow Evaluate(DrawingMark source, DrawingMark target, string matchBasis)
    {
        if (source.ReviewReason is not null || target.ReviewReason is not null)
        {
            // Compare a visible overridden angle, but never certify an override
            // as a verified model value even when the printed numbers agree.
            if (source.Kind == MarkKind.Angle && target.Kind == MarkKind.Angle &&
                source.ReviewReason is null or "尺寸值被覆盖或隐藏。" &&
                target.ReviewReason is null or "尺寸值被覆盖或隐藏。" &&
                source.Layout == target.Layout && source.Values.Count is > 0 &&
                source.Values.Count == target.Values.Count && Fields(source).Count == 1 && Fields(target).Count == 1)
            {
                var angle = CheckAngle(Fields(source)[0], Fields(target)[0]);
                return Row(angle.Status == CheckStatus.Difference ? CheckStatus.Difference : CheckStatus.Review,
                    angle.Reason + " 尺寸值被覆盖或隐藏。", angle.Expected, angle.Exact);
            }
            if (source.ReviewReason == target.ReviewReason)
                return Row(CheckStatus.Review, source.ReviewReason!);
            var reasons = new List<string>();
            if (source.ReviewReason is { } leftReason) reasons.Add("英制图" + leftReason);
            if (target.ReviewReason is { } rightReason) reasons.Add("公制图" + rightReason);
            return Row(CheckStatus.Review, string.Join(" ", reasons));
        }

        bool structureChanged = source.Kind != target.Kind || source.Layout != target.Layout ||
            source.FeatureType != target.FeatureType || source.Signature != target.Signature;
        string structureReason = source.Kind switch
        {
            MarkKind.GeometricTolerance => "公差框的形位符号、修饰符、基准或分框结构不同。",
            MarkKind.Thread => "螺纹规格、孔数量或说明文字不同。",
            MarkKind.Roughness => "粗糙度的参数、符号或数值栏位不同。",
            MarkKind.MixedText when source.FeatureType == "NOTE" => "说明文字、编号或尺寸分组不同。",
            _ => "标注文字、符号或尺寸分组不同。"
        };

        var original = Fields(source);
        var actual = Fields(target);
        if (original.Count != actual.Count || original.Zip(actual).Any(pair =>
                pair.First.Kind != pair.Second.Kind || pair.First.Layout != pair.Second.Layout ||
                pair.First.Label != pair.Second.Label || pair.First.Values.Count != pair.Second.Values.Count))
        {
            return structureChanged
                ? Row(CheckStatus.Difference, structureReason)
                : Row(CheckStatus.Review, "图面数值分组无法对应。");
        }

        if (original.Count == 0)
        {
            if (source is { FeatureType: "NOTE", Kind: MarkKind.MixedText } && target.FeatureType == "NOTE")
            {
                if (source.Signature.ToUpperInvariant() is "INCH" or "INCHES" or "英寸" &&
                    target.Signature.ToUpperInvariant() is "MILLIMETERS" or "MILLIMETRES" or "MM" or "毫米")
                    return Row(CheckStatus.Passed, "图纸单位说明已转换。");
                // A detached number may be a dimension, a finish or an identifier.
                // Offer a candidate without certifying the meaning of the number.
                if (structureChanged && DisplayNumber.TryRead(source.Signature, out var inch) &&
                    DisplayNumber.TryRead(target.Signature, out var mm) && (inch.Places > 0 || mm.Places > 0))
                {
                    bool ra = inch.Places == 0 && RoughnessTable.ContainsKey(inch.Value);
                    var kind = ra ? MeasurementKind.Roughness : MeasurementKind.Length;
                    var hint = CheckField(new(kind, MarkLayout.Single, [inch]), new(kind, MarkLayout.Single, [mm]));
                    return Row(CheckStatus.Review, ra ? "纯数字说明可能为 Ra，请核对参数和单位。" :
                        "纯数字说明可能为尺寸，请核对含义和单位。", hint.Expected, hint.Exact);
                }
            }
            if (structureChanged) return Row(CheckStatus.Difference, structureReason);
            if (source is { FeatureType: "NOTE", Kind: MarkKind.MixedText } && source.Signature.Length > 0)
                return Row(CheckStatus.Passed, "说明文字一致。");
            return source.Kind == MarkKind.Thread && source.Measurements is not null && target.Measurements is not null
                ? Row(CheckStatus.Passed, "螺纹规格及说明文字一致。")
                : Row(CheckStatus.Review, "未读到可核验的数值。");
        }

        var checks = original.Zip(actual, CheckField).ToArray();
        string expected = Join(checks.Select((check, index) => Labeled(original[index], check.Expected)));
        string exact = Join(checks.Select((check, index) => Labeled(original[index], check.Exact)));
        var issues = checks.Select((check, index) => (check, field: original[index]))
            .Where(item => item.check.Status != CheckStatus.Passed)
            .Select(item => Labeled(item.field, item.check.Reason)).Distinct().ToList();
        if (structureChanged) issues.Insert(0, structureReason);
        var status = structureChanged || checks.Any(check => check.Status == CheckStatus.Difference)
            ? CheckStatus.Difference : checks.Min(check => check.Status);
        string reason = issues.Count == 0
            ? Join(checks.Select(check => check.Reason).Distinct()) : string.Join(" ", issues);
        return Row(status, reason, expected, exact);

        ValidationRow Row(CheckStatus status, string reason, string expected = "", string exact = "")
        {
            if (source.Kind == MarkKind.Thread && DrawingText.ThreadSpec(source.DisplayText) is { Length: > 0 } spec)
                expected = Join(["螺纹规格 " + spec, expected]);
            return new(status, source, target, expected, exact, reason, matchBasis);
        }
    }

    private static IReadOnlyList<Measurement> Fields(DrawingMark mark) =>
        mark.Measurements ?? (mark.Values.Count == 0 ? [] : [new Measurement(mark.Kind switch
        {
            MarkKind.Angle => MeasurementKind.Angle,
            MarkKind.Thread => MeasurementKind.ThreadRange,
            MarkKind.Roughness => MeasurementKind.Roughness,
            MarkKind.Mass => MeasurementKind.Mass,
            MarkKind.Area => MeasurementKind.Area,
            _ => MeasurementKind.Length
        }, mark.Layout, mark.Values)]);

    private static FieldCheck CheckField(Measurement source, Measurement target)
    {
        var (sourceUnit, targetUnit, unitLabel) = source.Kind switch
        {
            MeasurementKind.Angle => (MeasurementUnit.Inferred, MeasurementUnit.Inferred, "°"),
            MeasurementKind.Roughness => (MeasurementUnit.Microinch, MeasurementUnit.Micrometer, "µm"),
            MeasurementKind.Mass => (MeasurementUnit.Pound, MeasurementUnit.Kilogram, "kg"),
            MeasurementKind.Area => (MeasurementUnit.SquareInch, MeasurementUnit.SquareMillimeter, "mm²"),
            _ => (MeasurementUnit.Inch, MeasurementUnit.Millimeter, "mm")
        };
        if (source.Unit != MeasurementUnit.Inferred && source.Unit != sourceUnit)
            return Review("英制标注的单位与换算方向不符。");

        var check = source.Kind switch
        {
            MeasurementKind.Angle => CheckAngle(source, target),
            MeasurementKind.Roughness => CheckRoughness(source, target),
            _ => CheckConverted(source, target, unitLabel)
        };
        if (target.Unit != MeasurementUnit.Inferred && target.Unit != targetUnit)
        {
            string expectation = check.Expected.Length == 0 ? "" : $"，应为 {check.Expected}";
            return check with { Status = CheckStatus.Difference, Reason = $"公制标注单位应为 {unitLabel}{expectation}。" };
        }
        return check;
    }

    private static FieldCheck CheckAngle(Measurement source, Measurement target)
    {
        string expected = Format(source.Layout, source.Values.Select(value => value.Format()), "°");
        bool matches = source.Values.Zip(target.Values).All(pair => pair.First.Value == pair.Second.Value);
        return matches
            ? new(CheckStatus.Passed, expected, expected, "角度值一致。")
            : new(CheckStatus.Difference, expected, expected, $"角度应保持 {expected}。");
    }

    private static FieldCheck CheckRoughness(Measurement source, Measurement target)
    {
        var expected = new List<decimal>();
        foreach (var number in source.Values)
        {
            if (!RoughnessTable.TryGetValue(number.Value, out var value))
                return Review($"粗糙度对照表未覆盖 {number.Format()} µin。");
            expected.Add(value);
        }

        string label = Format(source.Layout, expected.Select(value => value.ToString("0.0", CultureInfo.InvariantCulture)), "µm");
        string exact = Format(source.Layout, source.Values.Select(value => ExactNumber(value.Value * 0.0254m)), "µm");
        return expected.SequenceEqual(target.Values.Select(value => value.Value))
            ? new(CheckStatus.Passed, label, exact, "符合粗糙度对照表。")
            : new(CheckStatus.Difference, label, exact, $"粗糙度对照值应为 {label}。");
    }

    private static FieldCheck CheckConverted(Measurement source, Measurement target, string unit)
    {
        bool thread = source.Kind == MeasurementKind.ThreadRange;
        bool targetPrecision = source.Kind is MeasurementKind.Mass or MeasurementKind.Area;
        decimal factor = source.Kind switch
        {
            MeasurementKind.Mass => KilogramsPerPound,
            MeasurementKind.Area => SquareMillimetersPerSquareInch,
            _ => MillimetersPerInch
        };
        if (thread && (source.Layout != MarkLayout.Limits || source.Values.Count != 2))
            return Review("螺纹孔区间缺少明确上下限。");

        var exact = source.Values.Select(number => number.Value * factor).ToArray();
        string exactLabel = Format(source.Layout, exact.Select(ExactNumber), unit);
        var expected = new DisplayNumber[exact.Length];
        for (int index = 0; index < exact.Length; index++)
        {
            int places = targetPrecision ? target.Values[index].Places : source.Values[index].Places - 1;
            if (places < 0)
                return Review("英制标注无小数位，目标精度待确认。", exactLabel);

            decimal power = PowerOfTen(places);
            decimal scaled = exact[index] * power;
            decimal rounded;
            if (thread)
                rounded = (index == 0 ? decimal.Ceiling(scaled) : decimal.Floor(scaled)) / power;
            else
            {
                if (Math.Abs(scaled - decimal.Truncate(scaled)) == 0.5m)
                    return Review("换算值处于舍入中点，圆整方式待确认。", exactLabel);
                rounded = decimal.Round(exact[index], places);
            }
            expected[index] = new DisplayNumber(rounded, places);
        }

        string expectedLabel = Format(source.Layout, expected.Select(value =>
            value.IsInteger ? value.Value.ToString("F0", CultureInfo.InvariantCulture) : value.Format()), unit);
        if (thread)
        {
            bool lowerOutside = target.Values[0].Value < exact[0];
            bool upperOutside = target.Values[1].Value > exact[1];
            if (expected[0].Value > expected[1].Value)
                return Review("公制精度无法表示区间内的上下限。", exactLabel);
            if (lowerOutside || upperOutside)
            {
                string side = lowerOutside && upperOutside ? "上下限" : lowerOutside ? "下限" : "上限";
                return new(CheckStatus.Difference, expectedLabel, exactLabel, $"{side}外扩，应为 {expectedLabel}。");
            }
        }

        bool valuesMatch = expected.Zip(target.Values).All(pair => pair.First.Value == pair.Second.Value);
        bool placesMatch = targetPrecision || expected.Zip(target.Values).All(pair =>
            pair.First.Places == pair.Second.Places ||
            (pair.First.IsInteger && pair.Second.IsInteger && pair.Second.Places == 0));
        if (valuesMatch && placesMatch)
            return new(CheckStatus.Passed, expectedLabel, exactLabel, thread ? "上下限按规则向内圆整。" :
                targetPrecision ? "符合单位换算及公制图显示精度。" : "数值与显示精度符合规则。");

        string issue = valuesMatch ? "公制精度不符" :
            thread ? "螺纹区间向内圆整不符" : placesMatch ? "换算值不符" : "换算值和精度不符";
        return new(CheckStatus.Difference, expectedLabel, exactLabel, $"{issue}，应为 {expectedLabel}。");
    }

    private static FieldCheck Review(string reason, string exact = "") => new(CheckStatus.Review, "", exact, reason);

    private static string Join(IEnumerable<string> values) =>
        string.Join(" · ", values.Where(value => value.Length != 0));

    private static string Labeled(Measurement field, string value) =>
        field.Label.Length == 0 || value.Length == 0 ? value : $"{field.Label} {value}";

    private static string ExactNumber(decimal value) => value.ToString("0.############################", CultureInfo.InvariantCulture);

    private static string Format(MarkLayout layout, IEnumerable<string> values, string unit)
    {
        var parts = values.ToArray();
        var text = layout switch
        {
            MarkLayout.Limits => $"{parts[0]}–{parts[1]}",
            MarkLayout.Symmetric => $"{parts[0]} ±{parts[1]}",
            MarkLayout.Bilateral => $"{parts[0]} ({Signed(parts[1])}/{Signed(parts[2])})",
            _ => string.Join(" / ", parts)
        };
        return unit == "°" ? text + unit : $"{text} {unit}";
    }

    private static string Signed(string value) => value.StartsWith('-') ? value : "+" + value;

    private static decimal PowerOfTen(int places)
    {
        decimal factor = 1;
        for (int index = 0; index < places; index++) factor *= 10;
        return factor;
    }

    private sealed record FieldCheck(CheckStatus Status, string Expected, string Exact, string Reason);
}
