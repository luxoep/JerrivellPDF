using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace ConversionMaster.SolidWorks;

internal sealed class StaWorker : IDisposable
{
    private readonly TaskCompletionSource<Control> _dispatcher = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private bool _disposed;

    public StaWorker()
    {
        var thread = new Thread(Pump) { IsBackground = true, Name = "SOLIDWORKS COM" };
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
    }

    public async Task<T> RunAsync<T>(Func<T> work, CancellationToken cancellationToken)
    {
        ObjectDisposedException.ThrowIf(_disposed, this);
        var dispatcher = await _dispatcher.Task.ConfigureAwait(false);
        cancellationToken.ThrowIfCancellationRequested();
        var completion = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        dispatcher.BeginInvoke(() =>
        {
            try
            {
                cancellationToken.ThrowIfCancellationRequested();
                completion.TrySetResult(work());
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                completion.TrySetCanceled(cancellationToken);
            }
            catch (Exception error)
            {
                completion.TrySetException(error);
            }
        });

        return await completion.Task.ConfigureAwait(false);
    }

    private void Pump()
    {
        try
        {
            using var control = new Control();
            _ = control.Handle;
            var filter = new OleMessageFilter();
            int registered = CoRegisterMessageFilter(filter, out var previous);
            try
            {
                _dispatcher.TrySetResult(control);
                Application.Run();
            }
            finally
            {
                if (registered >= 0) CoRegisterMessageFilter(previous, out _);
                GC.KeepAlive(filter);
            }
        }
        catch (Exception exception)
        {
            _dispatcher.TrySetException(exception);
        }
    }

    public void Dispose()
    {
        if (_disposed) return;
        _disposed = true;
        _ = _dispatcher.Task.ContinueWith(task =>
        {
            if (task.IsCompletedSuccessfully && !task.Result.IsDisposed)
                task.Result.BeginInvoke(Application.ExitThread);
        }, TaskScheduler.Default);
    }

    [DllImport("ole32.dll")]
    private static extern int CoRegisterMessageFilter(IOleMessageFilter? newFilter, out IOleMessageFilter? oldFilter);

    [ComImport, Guid("00000016-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IOleMessageFilter
    {
        [PreserveSig]
        int HandleInComingCall(int callType, IntPtr caller, int elapsed, IntPtr info);
        [PreserveSig]
        int RetryRejectedCall(IntPtr callee, int elapsed, int rejectType);
        [PreserveSig]
        int MessagePending(IntPtr callee, int elapsed, int pendingType);
    }

    [ComVisible(true)]
    private sealed class OleMessageFilter : IOleMessageFilter
    {
        public int HandleInComingCall(int callType, IntPtr caller, int elapsed, IntPtr info) => 0;
        public int RetryRejectedCall(IntPtr callee, int elapsed, int rejectType) => rejectType == 2 && elapsed < 2_000 ? 120 : -1;
        public int MessagePending(IntPtr callee, int elapsed, int pendingType) => 2;
    }
}
