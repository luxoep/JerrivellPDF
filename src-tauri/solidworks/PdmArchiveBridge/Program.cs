// SPDX-License-Identifier: MIT OR Apache-2.0
using System;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using EPDM.Interop.epdm;

// PDM's native GetFileCopy uses the .NET Framework COM marshaller. Keep it
// isolated from the modern SOLIDWORKS worker and limit one process to one job.
internal static class Program
{
    private const int InvalidRequest = 2;
    private const int ClientUnavailable = 3;
    private const int ArchiveUnavailable = 4;
    private const int IdentityChanged = 5;
    private const int LocalIo = 6;
    private const int SessionExpired = 8;
    private const string InteropName = "EPDM.Interop.epdm";

    [STAThread]
    private static int Main(string[] args)
    {
        if (args.Length != 8 && args.Length != 10) return InvalidRequest;
        try
        {
            string interop = FixedPath(args[0]);
            if (!string.Equals(Path.GetFileName(interop), InteropName + ".dll", StringComparison.OrdinalIgnoreCase))
                return InvalidRequest;
            RequireLocal(Path.GetDirectoryName(interop));
            if ((File.GetAttributes(interop) & FileAttributes.ReparsePoint) != 0) return InvalidRequest;
            AssemblyName identity = AssemblyName.GetAssemblyName(interop);
            if (identity.Name != InteropName ||
                BitConverter.ToString(identity.GetPublicKeyToken() ?? new byte[0]) != "06-25-A0-C4-BB-5D-E1-48")
                return ClientUnavailable;

            // Resolve only the vendor interop registered and checked by the parent.
            AppDomain.CurrentDomain.AssemblyResolve += delegate(object sender, ResolveEventArgs request)
            {
                var requested = new AssemblyName(request.Name);
                return requested.Name == InteropName && identity.Version >= requested.Version
                    ? Assembly.LoadFrom(interop) : null;
            };

            string drawing = FixedPath(args[1]);
            string drawingParent = Path.GetDirectoryName(drawing);
            string scratch = FixedPath(args[5]);
            string localTemp = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Temp");
            string jobName = Path.GetFileName(scratch);
            int fileId, folderId, baseline, target = 0;
            if (!drawing.EndsWith(".slddrw", StringComparison.OrdinalIgnoreCase) ||
                !string.Equals(Path.GetDirectoryName(scratch), localTemp, StringComparison.OrdinalIgnoreCase) ||
                !Regex.IsMatch(jobName, @"\AJerrivell-PDM-[0-9a-f]{32}\z") ||
                string.IsNullOrWhiteSpace(args[2]) || !Positive(args[3], out fileId) || !Positive(args[4], out folderId) ||
                !Positive(args[6], out baseline) || args[7] != ArchiveName(jobName, baseline) ||
                (args.Length == 10 && (!Positive(args[8], out target) || target == baseline ||
                    args[9] != ArchiveName(jobName, target))))
                return InvalidRequest;

            RequireLocal(drawingParent);
            RequireLocal(scratch);
            if (Directory.GetFileSystemEntries(scratch).Length != 0) return LocalIo;
            return Copy(drawing, args[2], fileId, folderId, scratch, baseline, target);
        }
        // Relay the native HRESULT only, never client messages with vault paths.
        catch (COMException error) { return error.ErrorCode; }
        catch (TypeLoadException) { return ClientUnavailable; }
        catch (FileLoadException) { return ClientUnavailable; }
        catch (BadImageFormatException) { return ClientUnavailable; }
        catch (ArgumentException) { return InvalidRequest; }
        catch (NotSupportedException) { return InvalidRequest; }
        catch (IOException) { return LocalIo; }
        catch (UnauthorizedAccessException) { return LocalIo; }
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    private static int Copy(string drawing, string expectedVault, int fileId, int folderId, string scratch,
        int baseline, int target)
    {
        IEdmVault5 vault = new EdmVault5();
        EdmViewInfo[] views;
        ((IEdmVault8)vault).GetVaultViews(out views, false);
        if (views == null) return ClientUnavailable;
        string selectedVault = null;
        int matchingRootSize = 0;
        foreach (EdmViewInfo view in views)
        {
            if (string.IsNullOrWhiteSpace(view.mbsVaultName) || string.IsNullOrWhiteSpace(view.mbsPath)) continue;
            string root = Path.GetFullPath(view.mbsPath).TrimEnd(Path.DirectorySeparatorChar);
            if (IsWithin(root, scratch)) return LocalIo;
            if (root.Length > matchingRootSize && IsWithin(root, drawing))
            {
                matchingRootSize = root.Length;
                selectedVault = view.mbsVaultName;
            }
        }
        if (!string.Equals(selectedVault, expectedVault, StringComparison.OrdinalIgnoreCase)) return IdentityChanged;
        if (((IEdmVault11)vault).GetLoggedInWindowsUserID(selectedVault) <= 0) return SessionExpired;
        vault.LoginAuto(selectedVault, 0);
        if (!vault.IsLoggedIn) return SessionExpired;
        IEdmFolder5 folder;
        IEdmFile5 file = vault.GetFileFromPath(drawing, out folder);
        if (file == null || folder == null || file.ID != fileId || folder.ID != folderId ||
            !file.Name.EndsWith(".slddrw", StringComparison.OrdinalIgnoreCase)) return IdentityChanged;

        var versions = (IEdmEnumeratorVersion5)file;
        int result = CopyVersion(versions, scratch, baseline);
        if (result != 0 || target <= 0) return result;
        // Do not infer the active version from a transient file attribute.
        Console.Error.WriteLine("PDM_TARGET");
        return CopyVersion(versions, scratch, target);
    }

    private static int CopyVersion(IEdmEnumeratorVersion5 versions, string scratch, int number)
    {
        string name = ArchiveName(Path.GetFileName(scratch), number);
        string destination = Path.Combine(scratch, name);
        RequireLocal(scratch);
        if (File.Exists(destination) || Directory.Exists(destination)) return LocalIo;
        var version = versions.GetVersion(number);
        if (version == null || version.VersionNo != number) return ArchiveUnavailable;
        object targetFolder = scratch + Path.DirectorySeparatorChar;
        const int flags = (int)(EdmGetFlag.EdmGet_MakeReadOnly | EdmGetFlag.EdmGet_DisableRefresh);
        version.GetFileCopy(0, ref targetFolder, flags, name);
        // The worker checks the exact destination against the pinned metadata
        // after this process exits, including on clients that return writable files.
        return 0;
    }

    private static bool Positive(string value, out int number)
    {
        return int.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out number) && number > 0;
    }

    private static string ArchiveName(string jobName, int number)
    {
        return jobName + "-v" + number.ToString(CultureInfo.InvariantCulture) + ".SLDDRW";
    }

    private static bool IsWithin(string root, string path)
    {
        return path.Equals(root, StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);
    }

    private static string FixedPath(string path)
    {
        if (path.Length < 3 || path[1] != ':' || (path[2] != '\\' && path[2] != '/') || path.IndexOf(':', 2) >= 0)
            throw new ArgumentException();
        string fullPath = Path.GetFullPath(path).TrimEnd(Path.DirectorySeparatorChar);
        if (new DriveInfo(Path.GetPathRoot(fullPath)).DriveType != DriveType.Fixed) throw new ArgumentException();
        return fullPath;
    }

    private static void RequireLocal(string directory)
    {
        for (var info = new DirectoryInfo(directory); info != null; info = info.Parent)
        {
            const FileAttributes unavailable = FileAttributes.ReparsePoint | FileAttributes.Offline |
                (FileAttributes)0x00040000 | (FileAttributes)0x00400000;
            if (!info.Exists || (info.Attributes & unavailable) != 0) throw new IOException();
        }
    }
}
