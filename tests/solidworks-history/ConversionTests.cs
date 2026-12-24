// SPDX-License-Identifier: MIT OR Apache-2.0
using ConversionMaster.Core;

internal static class ConversionTests
{
    private static DrawingMark Read(string text)
    {
        var p = DrawingText.ReadNote(text) ?? DrawingText.PlainNote(text);
        return new("Sheet", "View", p.Kind, "Note", "", "NOTE", p.Signature, text, MarkLayout.Sequence,
            p.Measurements.SelectMany(f => f.Values).ToList(), null, null, p.ReviewReason, Measurements: p.Measurements);
    }

    private static void Check(string source, string target, CheckStatus status, string? expected = null)
    {
        var row = ConversionRules.Evaluate(Read(source), Read(target), "test");
        if (row.Status != status || (expected != null && !row.Expected.Contains(expected)))
            throw new Exception($"{source} -> {target} yielded {row.Status} / {row.Reason} / {row.Expected}");
    }

    public static void Run()
    {
        const CheckStatus pass = CheckStatus.Passed, diff = CheckStatus.Difference, review = CheckStatus.Review;
        foreach (var (inch, mm) in new[] { ("500","12.5"), ("250","6.3"), ("125","3.2"), ("63","1.6"),
            ("48","1.2"), ("32","0.8"), ("16","0.4"), ("4","0.1") })
            Check($"Ra{inch}", $"{mm} μm Ra", pass, mm);
        Check("Ra 125 µin", "Ra 3.1 µm", diff, "3.2");
        Check("Ra 125", "Ra 3.2 µin", diff);
        Check("Ra 128", "Ra 3.2", review);
        Check("Rz125", "Rz3.2", review);
        Check("2.647 <MOD-DEG>", "2.6470°", pass, "2.647°");
        Check("90 DEG", "89°", diff);
        Check("90° ± .5°", "90.00 +/- 0.50 DEG", pass, "±0.5");
        Check("90° ± .5°", "90° ± .4°", diff);
        Check("45°30′", "45°30′", review);
        Check("CHORD LENGTH (.412) AT 90°", "CHORD LENGTH (10.46) AT 90.00°", pass, "10.46");
        if (!DrawingText.IsDisplayedAngle("5.294 <MOD-DEG>") || DrawingText.IsDisplayedAngle(".030 X 45°"))
            throw new Exception("Angle classification");
        const string gdt = "<GTOL-POSI> <MOD-DIAM> .030 <CL-M> D <CL-M> <GTOL-PERP> <MOD-DIAM> .003 <CL-M> B";
        const string metric = "⌖ | ⌀0.76Ⓜ | DⓂ ⟂ | ⌀0.08Ⓜ | B";
        Check(gdt, metric, pass, "第2框 0.08");
        Check(gdt, metric.Replace("DⓂ", "D"), diff);
        Check(gdt, metric.Replace("0.08", "0.09"), diff);
        Check(gdt, metric.Replace("⟂", "∥"), diff);
        Check("REMOVE  ALL\nBURRS", "REMOVE ALL BURRS", pass);
        Check("A B", "AB", diff);
        Check("INCHES", "MILLIMETERS", pass);
        Check("250", "6.3", review, "6.3");
        Check(".032", "0.81", review, "0.81");
        Check("PLATE .0020-.0025 THICK", "PLATE 0.051-0.064 THICK", review);
        Check("ON <MOD-DIAM>8.915 AT 90<MOD-DEG>", "ON ⌀226.44 AT 90°", pass, "226.44");
        Check("2X <HOLE-DIAM>.307-.326 <HOLE-DEPTH> .81\n3/8-16 UNC-2B <HOLE-DEPTH> .56",
            "2X <HOLE-DIAM>7.80-8.28 <HOLE-DEPTH> 20.6\n3/8-16 UNC-2B <HOLE-DEPTH> 14.2", pass, "螺纹深度 14.2");
        Check("NOTE 1. CLEAN", "NOTE 2. CLEAN", diff);
        const string thread = "4X 1/4-20 UNC-2B <HOLE-DIAM>.201-.205 IN THREAD DEPTH .500 IN";
        const string correct = "4× 1/4 - 20 UNC - 2B <HOLE-DIAM>5.11-5.20 mm THREAD DEPTH 12.70 mm";
        Check(thread, correct, pass, "5.11");
        Check(thread, correct, pass, "1/4-20 UNC-2B");
        foreach (var changed in new[] { correct.Replace("4×","2×"), correct.Replace("20 UNC","28 UNF"),
            correct.Replace("2B","3B"), correct.Replace("5.11","5.10"), correct.Replace("12.70","12.60") })
            Check(thread, changed, diff);
        Check("M10x1.5-6H THRU", "M10 × 1.5 - 6H THRU", pass);
        Check("M10x1.5-6H THRU", "M10x1.25-6H THRU", diff);
        Check("#10-32 UNF-2B", "#10-24 UNC-2B", diff);
        Console.WriteLine("PASS: Ra, angles, GD&T, text and thread specifications");
    }
}
