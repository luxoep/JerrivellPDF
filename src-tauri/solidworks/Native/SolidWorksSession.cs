using System.Diagnostics;
using System.Runtime.InteropServices;
using SolidWorks.Interop.sldworks;
using SolidWorks.Interop.swconst;

namespace ConversionMaster.SolidWorks;

internal sealed class SolidWorksSession : IDisposable
{
    private readonly bool _ownsApplication;
    private readonly int _processId;
    private readonly string? _previousActivePath;
    private readonly string _previousDirectory;

    private SolidWorksSession(ISldWorks application, int processId, bool ownsApplication, string revision)
    {
        Application = application;
        _processId = processId;
        _ownsApplication = ownsApplication;
        Version = revision;
        _previousActivePath = (application.ActiveDoc as IModelDoc2)?.GetPathName();
        _previousDirectory = application.GetCurrentWorkingDirectory();
    }

    public ISldWorks Application { get; }
    public string Version { get; }

    public static SolidWorksSession Connect()
    {
        var type = Type.GetTypeFromProgID("SldWorks.Application.34", throwOnError: false)
            ?? throw new InvalidOperationException("找不到 SOLIDWORKS Design 2026 的 COM 注册。");

        var running = Process.GetProcessesByName("SLDWORKS");
        var existing = running.Select(process => process.Id).ToHashSet();
        foreach (var process in running) process.Dispose();

        var classId = type.GUID;
        int status = GetActiveObject(ref classId, IntPtr.Zero, out var active);
        var app = (status >= 0 ? active as ISldWorks : null)
            ?? Activator.CreateInstance(type) as ISldWorks
            ?? throw new InvalidOperationException("无法启动 SOLIDWORKS。请检查本机许可和安装状态。");

        int processId = app.GetProcessID();
        bool ownsApplication = !existing.Contains(processId) && !app.UserControl;
        string revision = app.RevisionNumber();
        if (!revision.StartsWith("34.", StringComparison.Ordinal))
        {
            if (ownsApplication && app.GetDocumentCount() == 0) app.ExitApp();
            throw new InvalidOperationException($"COM 当前连接版本为 {revision}。第一版需要 SOLIDWORKS Design 2026。");
        }

        return new SolidWorksSession(app, processId, ownsApplication, revision);
    }

    public DrawingLease OpenDrawing(string path, bool writable = false, string? referenceFolder = null)
    {
        var folder = referenceFolder ?? Path.GetDirectoryName(path)!;
        VerifyLocalDependencies(path, folder);
        if (Application.GetOpenDocumentByName(path) is IModelDoc2 existing)
        {
            if (writable || !SamePath(existing.GetPathName(), path))
                throw new InvalidOperationException("SOLIDWORKS 中存在同名工程图。关闭同名图纸后重试。");
            if (existing.GetSaveFlag())
                throw new InvalidOperationException($"《{Path.GetFileName(path)}》有未保存的修改。请保存后重新验证。");
            CheckDrawingMode(existing, path);
            return new DrawingLease(this, existing, false, 0, 0);
        }

        int flags = (int)swOpenDocOptions_e.swOpenDocOptions_Silent;
        if (!writable) flags |= (int)swOpenDocOptions_e.swOpenDocOptions_ReadOnly;
        int error = 0;
        int warning = 0;
        IModelDoc2? model;

        const int searchOption = (int)swUserPreferenceToggle_e.swUseFolderSearchRules;
        var searchRules = Application.GetUserPreferenceToggle(searchOption);
        try
        {
            if (searchRules) Application.SetUserPreferenceToggle(searchOption, false);
            Application.SetCurrentWorkingDirectory(folder);
            model = Application.OpenDoc6(path, (int)swDocumentTypes_e.swDocDRAWING, flags, "", ref error, ref warning);
        }
        finally
        {
            if (!string.IsNullOrWhiteSpace(_previousDirectory))
                Application.SetCurrentWorkingDirectory(_previousDirectory);
            if (searchRules) Application.SetUserPreferenceToggle(searchOption, true);
        }

        if (model is null || !SamePath(model.GetPathName(), path))
            throw new InvalidOperationException($"无法打开《{Path.GetFileName(path)}》。SOLIDWORKS 返回错误 {error}、警告 {warning}。");

        var lease = new DrawingLease(this, model, true, error, warning);
        try
        {
            CheckDrawingMode(model, path);
            if (writable && model.IsOpenedReadOnly())
                throw new InvalidOperationException("校审副本以只读方式打开。");
            return lease;
        }
        catch
        {
            lease.Dispose();
            throw;
        }
    }

    private void VerifyLocalDependencies(string drawing, string drawingFolder)
    {
        var visited = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var pending = new Queue<string>();
        pending.Enqueue(drawing);
        while (pending.TryDequeue(out var document))
        {
            if (!visited.Add(document)) continue;
            LocalDrawing.RequireAvailable(document);
            var folder = SamePath(document, drawing) ? drawingFolder : Path.GetDirectoryName(document)!;
            var references = (Application.GetDocumentDependencies2(document, false, false, false) as Array)?
                .OfType<string>().ToArray() ?? [];
            if (references.Length % 2 != 0)
                throw new InvalidOperationException("SOLIDWORKS 没有返回完整的模型引用路径。");
            for (var index = 1; index < references.Length; index += 2)
            {
                var stored = Path.GetFullPath(references[index], folder);
                if (LocalDrawing.ExistsLocally(stored))
                {
                    pending.Enqueue(stored);
                    continue;
                }
                var companion = Path.Combine(folder, Path.GetFileName(stored));
                if (!LocalDrawing.ExistsLocally(companion))
                    throw new InvalidOperationException($"找不到本机模型引用《{Path.GetFileName(stored)}》，请补齐引用后重试。");
                pending.Enqueue(companion);
            }
        }
    }

    public void Activate(IModelDoc2 model)
    {
        int error = 0;
        var active = Application.ActivateDoc3(model.GetTitle(), false,
            (int)swRebuildOnActivation_e.swDontRebuildActiveDoc, ref error) as IModelDoc2;
        if (active is null || !SamePath(active.GetPathName(), model.GetPathName()))
            throw new InvalidOperationException($"SOLIDWORKS 无法激活校审副本（{error}）。");
    }

    public void Dispose()
    {
        try
        {
            if (!_ownsApplication)
            {
                if (!string.IsNullOrWhiteSpace(_previousActivePath) &&
                    Application.GetOpenDocumentByName(_previousActivePath) is IModelDoc2 previous &&
                    SamePath(previous.GetPathName(), _previousActivePath) &&
                    !SamePath((Application.ActiveDoc as IModelDoc2)?.GetPathName(), _previousActivePath))
                    Activate(previous);
                return;
            }

            if (Application.GetProcessID() != _processId || Application.UserControl) return;
            if (Application.GetDocuments() is Array documents)
            {
                foreach (var model in documents.OfType<IModelDoc2>())
                {
                    if ((model.IsOpenedReadOnly() || !model.GetSaveFlag()) && !string.IsNullOrWhiteSpace(model.GetPathName()))
                        Application.CloseDoc(model.GetTitle());
                }
            }
            if (Application.GetDocumentCount() == 0) Application.ExitApp();
        }
        catch (COMException)
        {
            // The automation process may already have stopped after closing its last document.
        }
        catch (InvalidOperationException)
        {
            // Restoring the previously active drawing is best effort.
        }
    }

    internal static bool SamePath(string? left, string? right) =>
        !string.IsNullOrEmpty(left) && !string.IsNullOrEmpty(right) &&
        string.Equals(Path.GetFullPath(left), Path.GetFullPath(right), StringComparison.OrdinalIgnoreCase);

    private static void CheckDrawingMode(IModelDoc2 model, string path)
    {
        if (model is not IDrawingDoc drawing || model.IsOpenedViewOnly() || drawing.IsDetailingMode())
            throw new InvalidOperationException($"《{Path.GetFileName(path)}》需要使用完整解析模式打开。");
    }

    [DllImport("oleaut32.dll")]
    private static extern int GetActiveObject(ref Guid clsid, IntPtr unused,
        [MarshalAs(UnmanagedType.IUnknown)] out object? activeObject);

    internal sealed class DrawingLease(
        SolidWorksSession session, IModelDoc2 model, bool owned, int openError, int openWarning) : IDisposable
    {
        public IModelDoc2 Model { get; } = model;
        public int OpenError { get; } = openError;
        public int OpenWarning { get; } = openWarning;

        public void Dispose()
        {
            if (!owned) return;
            try { session.Application.CloseDoc(Model.GetTitle()); }
            catch (COMException) { }
        }
    }
}
