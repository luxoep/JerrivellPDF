// SPDX-License-Identifier: MIT OR Apache-2.0
namespace ConversionMaster.SolidWorks;

internal static class LocalDrawing
{
    // These Windows file attributes indicate that opening can recall file content.
    private const FileAttributes RecallOnOpen = (FileAttributes)0x00040000;
    private const FileAttributes RecallOnDataAccess = (FileAttributes)0x00400000;

    public static void RequireAvailable(string path)
    {
        var root = Path.GetPathRoot(path);
        if (root is not { Length: 3 } || root[1] != ':' || path[root.Length..].Contains(':') ||
            new DriveInfo(root).DriveType != DriveType.Fixed)
            throw new InvalidOperationException("请选择本机固定磁盘上的工程图或 PDF 文件。");
        foreach (var variable in new[] { "OneDrive", "OneDriveConsumer", "OneDriveCommercial" })
        {
            var folder = System.Environment.GetEnvironmentVariable(variable);
            if (string.IsNullOrWhiteSpace(folder)) continue;
            var sync = Path.TrimEndingDirectorySeparator(folder);
            if (path.Equals(sync, StringComparison.OrdinalIgnoreCase) ||
                path.StartsWith(sync + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("请选择同步目录以外的本机工程图或 PDF 文件。");
        }
        const FileAttributes unavailable = FileAttributes.Offline | FileAttributes.ReparsePoint | RecallOnOpen | RecallOnDataAccess;
        var current = root;
        foreach (var part in path[root.Length..].Split(Path.DirectorySeparatorChar, StringSplitOptions.RemoveEmptyEntries))
        {
            current = Path.Combine(current, part);
            if ((File.GetAttributes(current) & unavailable) != 0)
                throw new InvalidOperationException($"《{Path.GetFileName(path)}》尚未存储在本机，或其路径经过链接。");
        }
    }

    public static bool ExistsLocally(string path)
    {
        try { RequireAvailable(path); return true; }
        catch (IOException error) when (error is FileNotFoundException or DirectoryNotFoundException) { return false; }
    }
}
