// SPDX-License-Identifier: MIT OR Apache-2.0
using System.Globalization;
using System.Security.Cryptography;

namespace ConversionMaster.Core;

internal sealed record PdfDrawingNote(CheckStatus Status, DrawingMark? Target, string Label, string Reason);

internal static class DrawingHistoryPdf
{
    public static IReadOnlyList<PdfDrawingNote> Notes(DrawingHistoryReport history, PdfContent content, bool english) =>
        history.Rows.Where(row => content == PdfContent.All || row.Status != DrawingHistoryStatus.Unchanged)
            .Select(row => Note(row, english)).ToArray();

    public static string Heading(DrawingHistoryReport history, bool english)
    {
        var target = history.TargetVersion is int version
            ? $"V{version}"
            : english ? "Saved local draft" : "本地已保存草稿";
        return $"{(english ? "PDM history" : "PDM 历史对比")} · V{history.BaselineVersion} → {target}";
    }

    public static string HashDrawing(string path)
    {
        using var input = File.OpenRead(path);
        return Convert.ToHexString(SHA256.HashData(input));
    }

    private static PdfDrawingNote Note(DrawingHistoryRow row, bool english)
    {
        var (status, label) = row.Status switch
        {
            DrawingHistoryStatus.Added => (CheckStatus.Difference, english ? "Added" : "新增"),
            DrawingHistoryStatus.Removed => (CheckStatus.Difference, english ? "Removed" : "删除"),
            DrawingHistoryStatus.Changed => (CheckStatus.Difference, english ? "Changed" : "修改"),
            DrawingHistoryStatus.Review => (CheckStatus.Review, english ? "Needs review" : "待确认"),
            _ => (CheckStatus.Passed, english ? "Unchanged" : "未变化"),
        };
        var evidence = row.Status switch
        {
            DrawingHistoryStatus.Added => Short(row.After),
            DrawingHistoryStatus.Removed => Short(row.Before),
            DrawingHistoryStatus.Changed when row.Before != row.After => $"{Short(row.Before)} → {Short(row.After)}",
            DrawingHistoryStatus.Unchanged => "",
            _ => english ? row.ReasonEn ?? "" : row.Reason ?? "",
        };
        var target = row.Status == DrawingHistoryStatus.Removed ? null : row.TargetMark;
        return new PdfDrawingNote(status, target, label, evidence);
    }

    private static string Short(string value)
    {
        var text = value.ReplaceLineEndings(" ").Trim();
        var starts = StringInfo.ParseCombiningCharacters(text);
        return starts.Length > 72 ? text[..starts[72]] + "…" : text;
    }
}
