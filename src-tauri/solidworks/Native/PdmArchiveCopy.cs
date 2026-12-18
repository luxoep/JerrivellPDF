// SPDX-License-Identifier: MIT OR Apache-2.0
using System.Diagnostics;
using System.Security.Cryptography;

namespace ConversionMaster.SolidWorks;

// A PDM check-in, or the snapshot of an explicitly selected local draft.
internal sealed record PdmArchiveCopy(string Path, int? Version, string? Digest)
{
    // Only called on the job's exact, previously empty destination. Re-open it
    // after a quiet interval so a delayed rename, writer or attribute update
    // cannot turn the first filesystem observation into a permanent failure.
    public static PdmArchiveCopy Prepare(string path, int version, long expectedSize,
        Func<FileStream> createSnapshot, CancellationToken token, TimeSpan? waitLimit = null)
    {
        if (expectedSize <= 0)
            throw new PdmHistoryException("PDM_COPY_METADATA", "PDM 未提供有效的归档大小。请刷新历史。", version: version);
        var limit = waitLimit ?? TimeSpan.FromSeconds(5);
        var clock = Stopwatch.StartNew();
        (long Length, DateTime Modified)? previous = null;
        var quietSince = TimeSpan.Zero;
        while (true)
        {
            token.ThrowIfCancellationRequested();
            PdmHistoryException problem;
            try
            {
                LocalDrawing.RequireAvailable(path);
                var info = new FileInfo(path);
                if ((File.GetAttributes(path) & FileAttributes.Directory) != 0)
                    throw Unsafe(version);
                var stamp = (info.Length, info.LastWriteTimeUtc);
                if (stamp != previous)
                {
                    previous = stamp;
                    quietSince = clock.Elapsed;
                }
                if (stamp.Length != expectedSize)
                    problem = SizeError(version, expectedSize, stamp.Length);
                else if (clock.Elapsed - quietSince < TimeSpan.FromMilliseconds(400))
                    problem = new("PDM_COPY_UNSTABLE", "取档副本仍在变化，请稍后重试。", version: version);
                else
                {
                    // FileShare.Read denies concurrent writers and replacement during verification.
                    using var input = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
                    LocalDrawing.RequireAvailable(path);
                    info.Refresh();
                    if (input.Length != expectedSize || info.LastWriteTimeUtc != stamp.LastWriteTimeUtc)
                    {
                        previous = null;
                        problem = new("PDM_COPY_UNSTABLE", "取档副本仍在变化，请稍后重试。", version: version);
                    }
                    else
                    {
                        var hash = Hash(input, token);
                        if (info.IsReadOnly) return new(path, version, hash);
                        return MakeSnapshot(input, version, hash, createSnapshot, token);
                    }
                }
            }
            catch (FileNotFoundException) { problem = Missing(version); previous = null; }
            catch (DirectoryNotFoundException) { problem = Missing(version); previous = null; }
            catch (UnauthorizedAccessException error)
            {
                problem = new("PDM_COPY_ACCESS", "无法访问本机取档副本。", error, version, error.HResult);
            }
            catch (IOException error)
            {
                problem = (error.HResult & 0xffff) is 32 or 33
                    ? new("PDM_COPY_BUSY", "其他程序正在占用取档副本。", error, version, error.HResult)
                    : new("PDM_COPY_IO", "无法读取本机取档副本。", error, version, error.HResult);
            }
            catch (InvalidOperationException error) when (error is not PdmHistoryException)
            {
                throw Unsafe(version);
            }
            if (clock.Elapsed >= limit) throw problem;
            token.WaitHandle.WaitOne(100);
        }
    }

    // Never change permissions or attributes on PDM's returned file. The
    // fallback owns a new file in the same private job and verifies its bytes.
    private static PdmArchiveCopy MakeSnapshot(FileStream input, int version, string hash,
        Func<FileStream> createSnapshot, CancellationToken token)
    {
        try
        {
            using var output = createSnapshot();
            input.Position = 0;
            var buffer = new byte[81920];
            int count;
            while ((count = input.Read(buffer)) > 0)
            {
                token.ThrowIfCancellationRequested();
                output.Write(buffer, 0, count);
            }
            output.Flush();
            output.Position = 0;
            if (output.Length != input.Length || Hash(output, token) != hash) throw Changed(version);
            token.ThrowIfCancellationRequested();
            try
            {
                File.SetAttributes(output.SafeFileHandle, FileAttributes.ReadOnly);
                if (!File.GetAttributes(output.SafeFileHandle).HasFlag(FileAttributes.ReadOnly))
                    throw new PdmHistoryException("PDM_COPY_READONLY", "无法将独立副本设为只读。", version: version);
            }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException)
            {
                throw new PdmHistoryException("PDM_COPY_READONLY", "无法将独立副本设为只读。", error, version, error.HResult);
            }
            return new(output.Name, version, hash);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            throw new PdmHistoryException("PDM_COPY_WRITE", "无法创建独立的本机校审副本。", error, version, error.HResult);
        }
    }

    private static string Hash(FileStream file, CancellationToken token)
    {
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        var buffer = new byte[81920];
        int read;
        while ((read = file.Read(buffer)) > 0)
        {
            token.ThrowIfCancellationRequested();
            hash.AppendData(buffer, 0, read);
        }
        return Convert.ToHexString(hash.GetHashAndReset());
    }

    public void Verify(string digest)
    {
        if (Version is not int number) return;
        if (digest != Digest) throw Changed(number);
        if (!File.GetAttributes(Path).HasFlag(FileAttributes.ReadOnly))
            throw new PdmHistoryException("PDM_COPY_READONLY", "校审副本的只读属性已丢失。", version: number);
    }

    private static PdmHistoryException SizeError(int version, long expected, long actual) => actual == 0
        ? new("PDM_COPY_EMPTY", "PDM 返回了空文件。", version: version)
        : new("PDM_COPY_SIZE", "归档记录与取档副本的字节数不一致。", version: version, sizes: (expected, actual));

    private static PdmHistoryException Unsafe(int version) =>
        new("PDM_COPY_UNSAFE", "取档路径含链接、离线文件或不支持的位置。", version: version);
    private static PdmHistoryException Missing(int version) =>
        new("PDM_COPY_MISSING", "PDM 没有在指定位置生成图纸副本。", version: version);
    private static PdmHistoryException Changed(int version) =>
        new("PDM_COPY_CHANGED", "取档副本内容的 SHA-256 校验不一致。", version: version);
}
