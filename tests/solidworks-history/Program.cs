// SPDX-License-Identifier: MIT OR Apache-2.0
using ConversionMaster.Core;
using ConversionMaster.SolidWorks;
using System.Text.Json;

if (OperatingSystem.IsWindows()) ArchiveCopyTests.Run();
ConversionTests.Run();

var baseline = Snapshot([
    Dimension("DIM:diameter", ".340 +.001/-.002", .10),
    Dimension("DIM:obsolete", ".125", .30),
    Dimension("DIM:basic", ".200", .85),
    Note("Keep face free of paint", .55),
    Note("Gasket", .80),
]);
var target = Snapshot([
    Note("Gasket", .80),
    Dimension("DIM:new", ".375", .30),
    Dimension("DIM:diameter", ".340 +.002/-.002", .10),
    Note("Keep both faces free of paint", .55),
    Dimension("DIM:basic", ".200", .85) with { Signature = "basic" },
]);
var rows = Compare(baseline, target);
Require(rows.Any(row => row is { Status: DrawingHistoryStatus.Changed, Before: ".340 +.001/-.002", After: ".340 +.002/-.002" }),
    "A displayed tolerance change must remain paired by dimension identity.");
Require(rows.Any(row => row is { Status: DrawingHistoryStatus.Changed, Before: "Keep face free of paint", After: "Keep both faces free of paint" }),
    "A revised ordinary note must compare by reliable position.");
Require(rows.Any(row => row is { Status: DrawingHistoryStatus.Changed, Before: ".200", After: ".200" }),
    "A format change must be reported when the displayed digits stay the same.");
Require(rows.Any(row => row is { Status: DrawingHistoryStatus.Added, After: ".375" }),
    "A new named dimension must not inherit a removed dimension's position.");
Require(rows.Any(row => row is { Status: DrawingHistoryStatus.Removed, Before: ".125" }),
    "The removed named dimension must be reported separately.");
Require(rows.Count(row => row.Status == DrawingHistoryStatus.Unchanged) == 1,
    "Reordered capture must retain unchanged notes.");

var report = new DrawingHistoryReport("Vault", "Drawing.SLDDRW", 3, 4, "archived", "34.3.2", "BEFORE", "AFTER",
    rows, [], []) { TargetDrawing = target };
var pdfNotes = DrawingHistoryPdf.Notes(report, PdfContent.ActionItems, english: true);
Require(pdfNotes.Count == rows.Length - 1 && pdfNotes.All(note => note.Status != CheckStatus.Passed),
    "The PDF differences filter must exclude unchanged rows.");
var tolerancePdf = pdfNotes.Single(note => note.Reason == ".340 +.001/-.002 → .340 +.002/-.002");
Require(tolerancePdf.Label == "Changed" && ReferenceEquals(tolerancePdf.Target, target.Marks[2]),
    "An annotated change must retain the genuine target-side attachment point and both saved values.");
Require(pdfNotes.Single(note => note.Label == "Removed").Target is null,
    "A removed mark has no target attachment point and must count as unplaced.");
Require(DrawingHistoryPdf.Notes(report, PdfContent.All, english: true).Any(note => note.Label == "Unchanged"),
    "The all-marks PDF must retain unchanged annotations.");
Require(DrawingHistoryPdf.Heading(report, english: true) == "PDM history · V3 → V4" &&
    DrawingHistoryPdf.Heading(report with { TargetVersion = null }, english: false) == "PDM 历史对比 · V3 → 本地已保存草稿",
    "The legend must identify both archive versions or the saved draft.");
var serializedReport = JsonSerializer.Serialize(report);
Require(!serializedReport.Contains("TargetDrawing", StringComparison.Ordinal) &&
    !serializedReport.Contains("TargetMark", StringComparison.Ordinal),
    "The export snapshots and native positioning data must remain internal to the worker.");

var duplicate = Note("TYPICAL", .45);
var ambiguous = Compare(Snapshot([duplicate, duplicate]), Snapshot([duplicate, duplicate]));
Require(ambiguous.Length == 4 && ambiguous.All(row => row.Status == DrawingHistoryStatus.Review),
    "Repeated marks with indistinguishable identity and anchor must remain under review.");
Require(Compare(Snapshot([]), Snapshot([])).Any(row => row.Status == DrawingHistoryStatus.Review),
    "Missing annotation evidence cannot produce a clean comparison.");
Require(Compare(baseline, target with { Warnings = ["A table could not be read."] })
    .All(row => row.Status is not (DrawingHistoryStatus.Added or DrawingHistoryStatus.Removed)),
    "Incomplete capture must keep uncertain additions and removals under review.");
Require(Compare(baseline, target with { HistoryViews = [new("Sheet1", "Renamed")] })
    .All(row => row.Status == DrawingHistoryStatus.Review),
    "Renamed views must not produce false matches or additions.");
Require(Compare(baseline, target with { Sheets = [new("Sheet1", .4, .2, [])] })
    .Any(row => row is { Status: DrawingHistoryStatus.Changed, NameEn: "Sheet size" }),
    "Changed paper sizes must be visible in the history report.");

var stagedLeft = Path.Combine("snapshots", "Jerrivell-PDM-1-v3.SLDDRW");
var stagedRight = Path.Combine("snapshots", "Jerrivell-PDM-1-v4.SLDDRW");
var original = Path.Combine("vault", "Drawing.SLDDRW");
var linkedBefore = Snapshot([Note("File: " + stagedLeft, .45), Note("Confirm 12 mm", .75)]) with { Path = stagedLeft };
var linkedAfter = Snapshot([Note("File: " + stagedRight, .45), Note("Confirm 14 mm", .75)]) with { Path = stagedRight };
var normalized = Compare(DrawingHistoryComparison.RestoreDrawingNames(linkedBefore, original),
    DrawingHistoryComparison.RestoreDrawingNames(linkedAfter, original));
Require(normalized.Any(row => row.Status == DrawingHistoryStatus.Unchanged && row.Before == "File: " + original),
    "Filename links must keep the drawing name across archive copies.");
Require(normalized.Any(row => row is { Status: DrawingHistoryStatus.Changed, Before: "Confirm 12 mm", After: "Confirm 14 mm" }),
    "Restoring the drawing filename must preserve actual note changes.");

try
{
    Compare(baseline, target with { Unit = DrawingUnit.Millimeter });
    throw new InvalidOperationException("The history comparator must require the same units.");
}
catch (InvalidOperationException error) when (error.Message.StartsWith("PDM_HISTORY_UNIT:", StringComparison.Ordinal)) { }

var archive = new PdmArchiveMonitor();
archive.Observe(TimeSpan.Zero, 15, 0, false);
var loading = archive.Observe(TimeSpan.FromSeconds(175), 15, 0, false);
Require(loading.Message.Contains("V15 · 02:55") && loading.MessageEn!.Contains("V15 · 02:55"),
    "A slow PDM add-in can take longer than two minutes before the first byte arrives.");
var dialog = archive.Observe(TimeSpan.FromSeconds(183), 15, 0, true);
Require(dialog.Message.Contains("Alt+Tab") && dialog.MessageEn!.Contains("Alt+Tab"),
    "PDM prompts should be visible to users in both languages.");
archive.Observe(TimeSpan.FromSeconds(254), 15, 100, false);
archive.Observe(TimeSpan.FromMinutes(13), 15, 200, false);
var next = archive.Observe(TimeSpan.FromMinutes(21), 42, 0, false);
Require(next.Message.Contains("V42") && next.MessageEn!.Contains("V42"),
    "Advancing to a different version must reset the inactivity budget.");
ExpectTimeout(archive, 30, 42, 1000, false, "PDM_ARCHIVE_TIMEOUT");
var stalled = new PdmArchiveMonitor();
stalled.Observe(TimeSpan.Zero, 2, 100, false);
stalled.Observe(TimeSpan.FromMinutes(9), 2, 100, false);
ExpectTimeout(stalled, 10, 2, 100, false, "PDM_ARCHIVE_TIMEOUT");
var prompt = new PdmArchiveMonitor();
prompt.Observe(TimeSpan.Zero, 7, 0, true);
ExpectTimeout(prompt, 10, 7, 0, true, "PDM_WINDOW_TIMEOUT");
Require(PdmArchiveMonitor.IsTransferFile("Con12F4.tmp") && PdmArchiveMonitor.IsTransferFile("ConA.tmp") &&
    !PdmArchiveMonitor.IsTransferFile("Con12F4.tmp.bak") && !PdmArchiveMonitor.IsTransferFile("ConXYZ.tmp") &&
    !PdmArchiveMonitor.IsTransferFile(@"..\Con0001.tmp") && !PdmArchiveMonitor.IsTransferFile("other.tmp"),
    "Only a PDM transfer basename may qualify for cleanup in the private job folder.");
foreach (var (hr, code) in new (uint, string)[] {
    (0x80040203, "PDM_ACCESS_DENIED"), (0x8004023F, "PDM_ARCHIVE_CONNECTION"),
    (0x8004021A, "PDM_ADDIN_REFUSED"), (0x80040224, "PDM_VERSION_UNAVAILABLE"),
    (0x80040239, "PDM_LOCAL_IO"), (0x80004005, "PDM_CLIENT_ERROR"),
})
{
    var failure = PdmHistoryException.NativeFailure(unchecked((int)hr), 12);
    Require(failure.Code == code && failure.Message.StartsWith($"{code}: [V12 · 0x{hr:X8}] "),
        "The selected number and native error code should survive without guessing permissions.");
}

Console.WriteLine("PASS: SOLIDWORKS history, PDF mapping, slow PDM transfers, deadlines and diagnostics");

static void ExpectTimeout(PdmArchiveMonitor monitor, int minutes, int version, long bytes, bool window, string code)
{
    try
    {
        monitor.Observe(TimeSpan.FromMinutes(minutes), version, bytes, window);
        throw new InvalidOperationException("The PDM wait was not bounded.");
    }
    catch (PdmHistoryException error) when (error.Code == code && error.Message.Contains($"[V{version}]")) { }
}

static DrawingHistoryRow[] Compare(DrawingSnapshot baseline, DrawingSnapshot target) =>
    DrawingHistoryComparison.Compare(baseline, target, CancellationToken.None);

static DrawingSnapshot Snapshot(DrawingMark[] marks) =>
    new("drawing.SLDDRW", DrawingUnit.Inch, default, [new("Sheet1", .3, .2, [])], [], marks, [], [new("Sheet1", "Main")]);

static DrawingMark Dimension(string id, string text, double position) =>
    Mark(MarkKind.Dimension, "尺寸", "LINEAR", id, text, position);

static DrawingMark Note(string text, double position) =>
    Mark(MarkKind.MixedText, "文字标注", "NOTE", "", text, position);

static DrawingMark Mark(MarkKind kind, string name, string feature, string id, string text, double position) =>
    new("Sheet1", "Main", kind, name, id, feature, "", text, MarkLayout.Single, [],
        new PaperPoint(position * .3, .1), new PaperPoint(position, .5));

static void Require(bool condition, string message)
{
    if (!condition) throw new InvalidOperationException(message);
}
