// Test hàng đợi lệnh (M5 §5.2): nối tiếp + timeout → BRG-E010.
using VCS.Bridge.Core;

namespace VCS.Bridge.Tests;

public class CommandDispatcherTests : IDisposable
{
    private readonly CommandDispatcher _dispatcher = new CommandDispatcher();

    public void Dispose()
    {
        _dispatcher.Dispose();
    }

    [Fact]
    public async Task Enqueue_ReturnsResult()
    {
        object? result = await _dispatcher.EnqueueAsync(() => (object?)42, 1000);
        Assert.Equal(42, result);
    }

    [Fact]
    public async Task Enqueue_RunsSequentially()
    {
        List<int> order = new List<int>();
        ManualResetEventSlim firstStarted = new ManualResetEventSlim(false);
        ManualResetEventSlim releaseFirst = new ManualResetEventSlim(false);
        Task<object?> first = _dispatcher.EnqueueAsync(() =>
        {
            firstStarted.Set();
            releaseFirst.Wait(5000);
            order.Add(1);
            return (object?)1;
        }, 5000);
        Assert.True(firstStarted.Wait(5000), "lệnh đầu phải bắt đầu chạy");
        Task<object?> second = _dispatcher.EnqueueAsync(() =>
        {
            order.Add(2);
            return (object?)2;
        }, 5000);
        await Task.Delay(100);
        Assert.Empty(order);
        releaseFirst.Set();
        Assert.Equal(1, await first);
        Assert.Equal(2, await second);
        Assert.Equal(new List<int> { 1, 2 }, order);
    }

    [Fact]
    public async Task Enqueue_Timeout_ReturnsE010_AndWorkContinues()
    {
        ManualResetEventSlim workDone = new ManualResetEventSlim(false);
        Task<object?> slow = _dispatcher.EnqueueAsync(() =>
        {
            Thread.Sleep(500);
            workDone.Set();
            return (object?)"done";
        }, 100);
        BridgeError err = await Assert.ThrowsAsync<BridgeError>(async () => await slow);
        Assert.Equal("BRG-E010", err.Code);
        Assert.True(workDone.Wait(5000), "công việc nền vẫn chạy tiếp sau timeout");
    }

    [Fact]
    public async Task Enqueue_PropagatesWorkException()
    {
        InvalidOperationException ex = await Assert.ThrowsAsync<InvalidOperationException>(async () =>
            await _dispatcher.EnqueueAsync(() => throw new InvalidOperationException("boom"), 1000));
        Assert.Equal("boom", ex.Message);
    }

    [Fact]
    public async Task Enqueue_AfterDispose_Throws()
    {
        CommandDispatcher d = new CommandDispatcher();
        d.Dispose();
        await Assert.ThrowsAsync<ObjectDisposedException>(async () =>
            await d.EnqueueAsync(() => (object?)1, 1000));
    }
}
