// Hàng đợi lệnh với LUỒNG LỆNH CHUYÊN DỤNG (M5 §5.2): mọi lệnh đi qua
// một luồng duy nhất nối tiếp nhau; một lệnh không được chặn lẫn nhau
// (chỉ nối tiếp, không "độc quyền"). Lệnh quá commandTimeoutMs →
// BridgeError BRG-E010 — nhưng công việc nền VẪN chạy tiếp trên luồng
// lệnh (timeout không kill backend call; instance không tự dừng).
using System.Collections.Concurrent;

namespace VCS.Bridge.Core;

/// <summary>Hàng đợi lệnh: một luồng chuyên dụng chạy nối tiếp mọi lệnh; timeout → BRG-E010.</summary>
public class CommandDispatcher : IDisposable
{
    private class WorkItem
    {
        public Func<object?> Work = null!;
        public TaskCompletionSource<object?> Tcs = null!;
    }

    private readonly BlockingCollection<WorkItem> _queue = new BlockingCollection<WorkItem>();
    private readonly Thread _thread;
    private bool _disposed;

    public CommandDispatcher()
    {
        _thread = new Thread(Run)
        {
            IsBackground = true,
            Name = "VBP-command",
        };
        _thread.Start();
    }

    private void Run()
    {
        foreach (WorkItem item in _queue.GetConsumingEnumerable())
        {
            try
            {
                object? result = item.Work();
                item.Tcs.TrySetResult(result);
            }
            catch (Exception ex)
            {
                item.Tcs.TrySetException(ex);
            }
        }
    }

    /// <summary>
    /// Đưa công việc vào luồng lệnh và đợi kết quả (tối đa timeoutMs).
    /// Quá hạn → BridgeError BRG-E010; công việc vẫn chạy nền trên luồng lệnh.
    /// </summary>
    public async Task<object?> EnqueueAsync(Func<object?> work, int timeoutMs)
    {
        if (_disposed)
        {
            throw new ObjectDisposedException(nameof(CommandDispatcher));
        }
        WorkItem item = new WorkItem
        {
            Work = work,
            Tcs = new TaskCompletionSource<object?>(TaskCreationOptions.RunContinuationsAsynchronously),
        };
        _queue.Add(item);
        Task delayTask = Task.Delay(timeoutMs);
        Task completedTask = await Task.WhenAny(item.Tcs.Task, delayTask).ConfigureAwait(false);
        if (completedTask != item.Tcs.Task)
        {
            throw new BridgeError("BRG-E010", "lệnh VBP/1 quá thời gian chờ (" + timeoutMs + " ms)");
        }
        return await item.Tcs.Task.ConfigureAwait(false);
    }

    /// <summary>Số lệnh đang chờ trong hàng đợi (cho diag.stats).</summary>
    public int PendingCount
    {
        get { return _queue.Count; }
    }

    /// <summary>Dừng luồng lệnh (chờ công việc đang chạy xong, tối đa 5 s).</summary>
    public void Dispose()
    {
        if (_disposed)
        {
            return;
        }
        _disposed = true;
        _queue.CompleteAdding();
        _thread.Join(5000);
        _queue.Dispose();
    }
}
