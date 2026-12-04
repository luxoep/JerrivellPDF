// SPDX-License-Identifier: MIT OR Apache-2.0
using System.Reflection;
using System.Runtime.Loader;
using System.Text.RegularExpressions;
using ConversionMaster.SolidWorks;
using Microsoft.Win32;

internal static partial class InstalledInterop
{
    private const string ProgId = @"SldWorks.Application.34\CLSID";
    private const string PdmProgId = @"ConisioLib.EdmVault\CLSID";
    private const string PdmAssembly = "EPDM.Interop.epdm";
    private const string PdmPublisher = "0625A0C4BB5DE148";
    private static readonly Dictionary<string, string> PublisherTokens = new(StringComparer.OrdinalIgnoreCase)
    {
        ["SolidWorks.Interop.sldworks"] = "7C4797C3E4EEAC03",
        ["SolidWorks.Interop.swconst"] = "19F43E188E4269D8",
    };

    public static void InstallResolver() => AssemblyLoadContext.Default.Resolving += Resolve;

    public static void RequireAvailable()
    {
        var directory = GetDirectory();
        foreach (var name in PublisherTokens.Keys)
            GetInteropFile(directory, name, PublisherTokens[name]);
    }

    private static Assembly? Resolve(AssemblyLoadContext context, AssemblyName requested)
    {
        if (requested.Name is not { } name) return null;
        if (name.Equals(PdmAssembly, StringComparison.OrdinalIgnoreCase))
            return context.LoadFromAssemblyPath(GetPdmInteropFile(requested.Version));
        if (!PublisherTokens.TryGetValue(name, out var publisher)) return null;
        return context.LoadFromAssemblyPath(GetInteropFile(GetDirectory(), name, publisher));
    }

    public static void RequirePdmAvailable() => _ = GetPdmInteropFile();

    public static string PdmInteropPath() => GetPdmInteropFile();

    private static string GetPdmInteropFile(Version? requested = null)
    {
        using var classes = RegistryKey.OpenBaseKey(RegistryHive.ClassesRoot, RegistryView.Registry64);
        using var registration = classes.OpenSubKey(PdmProgId);
        if (!Guid.TryParse(registration?.GetValue(null) as string, out var clsid))
            throw PdmHistoryException.ClientUnavailable();
        using var server = classes.OpenSubKey($@"CLSID\{clsid:B}\InprocServer32");
        var path = (server?.GetValue(null) as string)?.Trim().Trim('"');
        if (!Path.IsPathFullyQualified(path ?? "")) throw PdmHistoryException.ClientUnavailable();
        try
        {
            LocalDrawing.RequireAvailable(path!);
            var directory = Environment.GetEnvironmentVariable("SOLIDWORKS_PDM_API_DIR");
            var file = Path.Combine(string.IsNullOrWhiteSpace(directory) ? Path.GetDirectoryName(path!)! :
                Path.GetFullPath(directory), PdmAssembly + ".dll");
            LocalDrawing.RequireAvailable(file);
            var identity = AssemblyName.GetAssemblyName(file);
            if (!PdmAssembly.Equals(identity.Name, StringComparison.OrdinalIgnoreCase) ||
                Convert.ToHexString(identity.GetPublicKeyToken() ?? []) != PdmPublisher ||
                (requested is not null && (identity.Version is null || identity.Version < requested)))
                throw PdmHistoryException.ClientUnavailable();
            return file;
        }
        catch (Exception error) when (error is IOException or BadImageFormatException or ArgumentException or
            UnauthorizedAccessException || error is InvalidOperationException and not PdmHistoryException)
        {
            throw PdmHistoryException.ClientUnavailable(error);
        }
    }

    private static string GetDirectory()
    {
        if (System.Environment.GetEnvironmentVariable("SOLIDWORKS_API_DIR") is { Length: > 0 } configured)
            return Path.GetFullPath(configured);
        using var classes = RegistryKey.OpenBaseKey(RegistryHive.ClassesRoot, RegistryView.Registry64);
        using var registration = classes.OpenSubKey(ProgId);
        var classId = registration?.GetValue(null) as string;
        if (!Guid.TryParse(classId, out var clsid))
            throw new InvalidOperationException("找不到 SOLIDWORKS Design 2026 的本机 COM 注册。");
        using var server = classes.OpenSubKey($@"CLSID\{clsid:B}\LocalServer32");
        var command = server?.GetValue(null) as string ?? "";
        var path = LocalServer().Match(command).Groups["path"].Value;
        if (!Path.IsPathFullyQualified(path))
            throw new InvalidOperationException("SOLIDWORKS Design 2026 的安装路径无法识别。");
        LocalDrawing.RequireAvailable(path);
        return Path.Combine(Path.GetDirectoryName(path)!, "api", "redist");
    }

    private static string GetInteropFile(string directory, string name, string publisher)
    {
        var file = Path.Combine(directory, name + ".dll");
        try
        {
            LocalDrawing.RequireAvailable(file);
            var identity = AssemblyName.GetAssemblyName(file);
            if (!name.Equals(identity.Name, StringComparison.OrdinalIgnoreCase) || identity.Version?.Major != 34 ||
                Convert.ToHexString(identity.GetPublicKeyToken() ?? []) != publisher)
                throw new InvalidOperationException("安装目录中的 SOLIDWORKS Interop 与 2026 版不匹配。");
            return file;
        }
        catch (FileNotFoundException)
        {
            throw new InvalidOperationException("SOLIDWORKS Design 2026 的本机 API 文件不完整，请确认安装包含 api\\redist。");
        }
    }

    [GeneratedRegex(@"^\s*(?:""(?<path>[^""]+\\SLDWORKS\.exe)""|(?<path>.+?\\SLDWORKS\.exe))(?=\s|$)",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex LocalServer();
}
