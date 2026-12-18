// SPDX-License-Identifier: MIT OR Apache-2.0
using System.Security.Cryptography;
using ConversionMaster.SolidWorks;

internal static class ArchiveCopyTests
{
    public static void Run()
    {
        var dir = Directory.CreateTempSubdirectory("Jerrivell-copy-test-");
        var raw = Path.Combine(dir.FullName, "archive.SLDDRW");
        var snapshot = Path.Combine(dir.FullName, "review.SLDDRW");
        byte[] data = [1, 2, 3, 4];
        var hash = Convert.ToHexString(SHA256.HashData(data));
        FileStream Create() => new(snapshot, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None);
        PdmArchiveCopy Read(int ms = 0) => PdmArchiveCopy.Prepare(raw, 13, data.Length, Create,
            CancellationToken.None, TimeSpan.FromMilliseconds(ms));
        try
        {
            Expect("METADATA", () => PdmArchiveCopy.Prepare(raw, 13, 0, Create, CancellationToken.None));
            Expect("MISSING", () => Read());
            Expect("UNSAFE", () => PdmArchiveCopy.Prepare(dir.FullName, 13, 1, Create, CancellationToken.None));
            File.WriteAllBytes(raw, []);
            Expect("EMPTY", () => Read());
            File.WriteAllBytes(raw, [1, 2]);
            var mismatch = Expect("SIZE", () => Read());
            Require(mismatch.MessagePrefix == "PDM_COPY_SIZE: [V13] [4/2] ");
            File.WriteAllBytes(raw, data);
            Expect("UNSTABLE", () => Read());
            using (File.Open(raw, FileMode.Open, FileAccess.ReadWrite, FileShare.None))
                Expect("BUSY", () => Read(700));
            try
            {
                PdmArchiveCopy.Prepare(raw, 13, data.Length, Create, new CancellationToken(true));
                throw new Exception("Cancellation was ignored.");
            }
            catch (OperationCanceledException) { }
            Require(!File.Exists(snapshot));

            // Simulate a complete file whose read-only flag never arrives.
            var copy = Read(3000);
            Require(copy.Path == snapshot && copy.Digest == hash && !new FileInfo(raw).IsReadOnly);
            Require(new FileInfo(snapshot).IsReadOnly && File.ReadAllBytes(snapshot).SequenceEqual(data));
            copy.Verify(hash);
            Expect("WRITE", () => Read(2000)); // Never overwrite an existing file.
            File.SetAttributes(snapshot, FileAttributes.Normal);
            Expect("READONLY", () => copy.Verify(hash));
            File.WriteAllBytes(snapshot, [1, 2, 3, 5]);
            File.SetAttributes(snapshot, FileAttributes.ReadOnly);
            Expect("CHANGED", () => copy.Verify(Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(snapshot)))));
            Require(File.ReadAllBytes(raw).SequenceEqual(data));
            File.Delete(raw);

            // A delayed transfer can appear, grow and become read-only while polling.
            var writer = Task.Run(() =>
            {
                Thread.Sleep(150);
                File.WriteAllBytes(raw, [1]);
                Thread.Sleep(150);
                File.WriteAllBytes(raw, data);
                File.SetAttributes(raw, FileAttributes.ReadOnly);
            });
            var direct = Read(4000);
            writer.GetAwaiter().GetResult();
            Require(direct.Path == raw && direct.Digest == hash);
            direct.Verify(hash);
            Console.WriteLine("PDM archive copy checks passed.");
        }
        finally
        {
            foreach (var path in new[] { raw, snapshot })
            {
                if (!File.Exists(path)) continue;
                File.SetAttributes(path, FileAttributes.Normal);
                File.Delete(path);
            }
            dir.Delete();
        }
    }

    private static PdmHistoryException Expect(string code, Action action)
    {
        try { action(); }
        catch (PdmHistoryException error) when (error.Code == "PDM_COPY_" + code &&
            error.MessagePrefix.Contains("[V13")) { return error; }
        throw new Exception("Expected PDM_COPY_" + code);
    }

    private static void Require(bool ok)
    {
        if (!ok) throw new Exception("PDM archive copy check failed.");
    }
}
