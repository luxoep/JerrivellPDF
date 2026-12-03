// SPDX-License-Identifier: MIT OR Apache-2.0
using System.Reflection;
using System.Runtime.Loader;
using System.Text.RegularExpressions;
using ConversionMaster.SolidWorks;
using Microsoft.Win32;

internal static partial class InstalledInterop
{
    private const string ProgId = @"SldWorks.Application.34\CLSID";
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
        if (requested.Name is not { } name || !PublisherTokens.TryGetValue(name, out var publisher)) return null;
        return context.LoadFromAssemblyPath(GetInteropFile(GetDirectory(), name, publisher));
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
