// SPDX-License-Identifier: MIT OR Apache-2.0
using System.Globalization;
using System.Text.RegularExpressions;
using ConversionMaster.Core;

namespace ConversionMaster.SolidWorks;

internal sealed class PdmHistoryException(string code, string detail, Exception? inner = null,
    int? version = null, int? nativeCode = null, (long Expected, long Actual)? sizes = null)
    : InvalidOperationException(Prefix(code, version, nativeCode, sizes) + detail, inner)
{
    public string Code { get; } = code;
    public string MessagePrefix => Prefix(Code, version, nativeCode, sizes);

    private static string Prefix(string code, int? version, int? nativeCode, (long Expected, long Actual)? sizes)
    {
        var label = version is int number ? "V" + number.ToString(CultureInfo.InvariantCulture) : "";
        if (nativeCode is int error) label += (label.Length > 0 ? " · " : "") + $"0x{error:X8}";
        var prefix = label.Length > 0 ? $"{code}: [{label}] " : $"{code}: ";
        return sizes is { } pair ? prefix + FormattableString.Invariant($"[{pair.Expected}/{pair.Actual}] ") : prefix;
    }

    public static PdmHistoryException ClientUnavailable(Exception? inner = null) =>
        new("PDM_CLIENT_UNAVAILABLE", "找不到可用的 SOLIDWORKS PDM Professional 客户端 API。", inner);

    // EdmResultErrorCodes_e values from the PDM client SDK. A readable history
    // alone says nothing about permissions, connectivity or the result of a get.
    public static PdmHistoryException NativeFailure(int error, int? version = null)
    {
        var (code, message) = unchecked((uint)error) switch
        {
            0x80040203 => ("PDM_ACCESS_DENIED", "PDM 拒绝读取，请联系管理员核对版本权限。"),
            0x8004021A => ("PDM_ADDIN_REFUSED", "PDM 加载项拒绝了此次操作。请查看客户端提示。"),
            0x80040200 or 0x80040204 => ("PDM_NOT_LOGGED_IN", "请重新登录 PDM 库。"),
            0x80040213 or 0x80040224 or 0x8004026D => ("PDM_VERSION_UNAVAILABLE", "找不到所选签入版本。请刷新历史。"),
            0x8004021E or 0x80040239 or 0x80070070 => ("PDM_LOCAL_IO", "请检查本机临时文件夹和磁盘空间。"),
            0x8004023F or 0x80040243 or 0x80040292 => ("PDM_ARCHIVE_CONNECTION", "请检查 PDM 归档服务器连接和登录状态。"),
            0x80040206 or 0x80040220 or 0x80040267 or 0x800402C6 => ("PDM_CONNECTION_FAILED", "无法连接 PDM 库。"),
            0x80040226 => ("PDM_CLIENT_CANCELLED", "PDM 客户端已取消操作。"),
            _ => ("PDM_CLIENT_ERROR", "PDM 客户端操作失败。请查看客户端提示及错误码。"),
        };
        return new(code, message, version: version, nativeCode: error);
    }
}

internal sealed class PdmArchiveMonitor
{
    // PDM may initialize add-ins before writing any bytes. One fixed deadline
    // for two downloads used to terminate healthy transfers on slow clients.
    private static readonly TimeSpan IdleLimit = TimeSpan.FromMinutes(10);
    private static readonly TimeSpan TotalLimit = TimeSpan.FromMinutes(30);
    private TimeSpan _lastActivity;
    private int _version;
    private long _highWater;
    private bool _window;

    // GetFileCopy writes Con<hex>.tmp inside the new, empty job directory
    // before publishing the requested file. Never search the vault or %TEMP%.
    public static bool IsTransferFile(string name) =>
        Regex.IsMatch(name, @"\ACon[0-9a-fA-F]{1,4}\.tmp\z", RegexOptions.CultureInvariant);

    public OperationProgress Observe(TimeSpan elapsed, int version, long bytes, bool windowVisible)
    {
        if (_version != version)
        {
            _version = version;
            _highWater = 0;
            _lastActivity = elapsed;
        }
        if (bytes > _highWater || _window != windowVisible) _lastActivity = elapsed;
        _highWater = Math.Max(bytes, _highWater);
        _window = windowVisible;
        if (elapsed >= TotalLimit || elapsed - _lastActivity >= IdleLimit)
            throw windowVisible
                ? new PdmHistoryException("PDM_WINDOW_TIMEOUT", "PDM 客户端窗口长时间未关闭。请检查客户端提示后重试。", version: version)
                : new PdmHistoryException("PDM_ARCHIVE_TIMEOUT", "PDM 取档超时。请检查客户端加载项和归档连接后重试。", version: version);

        var label = FormattableString.Invariant($"V{version} · {elapsed:mm\\:ss}");
        if (windowVisible)
            return new($"PDM {label} · 请按 Alt+Tab 查看 SOLIDWORKS PDM 窗口中的提示",
                MessageEn: $"PDM {label} · Use Alt+Tab to check the SOLIDWORKS PDM window");
        if (bytes > 0)
        {
            var size = FormattableString.Invariant($"{bytes / 1048576.0:0.0} MiB");
            return new($"正在从 PDM 取档 {label} · {size}", MessageEn: $"Retrieving from PDM {label} · {size}");
        }
        return new($"正在等待 PDM 取档 {label} · 客户端可能正在加载插件",
            MessageEn: $"Waiting for PDM {label} · The client may be loading add-ins");
    }
}
