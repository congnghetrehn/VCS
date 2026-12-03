// Test FakeBackend (M5 §5.5): lifecycle, tag, E011–E015, step, io.exchange, time.
using VCS.Bridge.Core;
using VCS.Bridge.Fake;

namespace VCS.Bridge.Tests;

public class FakeBackendTests
{
    private static FakeBackend RunningBackend(string id = "plc-1", int scanMs = 10)
    {
        FakeBackend backend = new FakeBackend();
        backend.CreateInstance(id, scanMs);
        backend.PowerOn(id);
        backend.Run(id);
        return backend;
    }

    private static BridgeError AssertBridgeError(string code, Action action)
    {
        BridgeError err = Assert.Throws<BridgeError>(action);
        Assert.Equal(code, err.Code);
        return err;
    }

    [Fact]
    public void GetInfo_Fake()
    {
        ManagerInfo info = new FakeBackend().GetInfo();
        Assert.Equal("fake", info.Backend);
        Assert.Equal("vbp/1", info.ApiVersion);
        Assert.False(string.IsNullOrEmpty(info.AgentVersion));
        Assert.Null(info.PlcsimRuntimeVersion);
    }

    [Fact]
    public void Lifecycle_States()
    {
        FakeBackend backend = new FakeBackend();
        InstanceInfo created = backend.CreateInstance("plc-1", 10);
        Assert.False(created.Powered);
        Assert.False(created.Running);
        Assert.Equal(0L, created.VirtualTimeNs);
        Assert.Equal(0L, created.ScanCount);

        backend.PowerOn("plc-1");
        Assert.True(backend.GetInstanceState("plc-1").Powered);
        Assert.False(backend.GetInstanceState("plc-1").Running);

        backend.Run("plc-1");
        Assert.True(backend.GetInstanceState("plc-1").Running);

        backend.Stop("plc-1");
        Assert.False(backend.GetInstanceState("plc-1").Running);
        Assert.True(backend.GetInstanceState("plc-1").Powered);

        backend.PowerOff("plc-1");
        Assert.False(backend.GetInstanceState("plc-1").Powered);

        backend.PowerOn("plc-1");
        backend.Run("plc-1");
        InstanceInfo reset = backend.Reset("plc-1");
        Assert.True(reset.Powered);
        Assert.True(reset.Running);
        Assert.Equal(0L, reset.VirtualTimeNs);
        Assert.Equal(0L, reset.ScanCount);

        backend.DestroyInstance("plc-1");
        AssertBridgeError("BRG-E012", () => backend.GetInstanceState("plc-1"));
    }

    [Fact]
    public void Create_Duplicate_E001()
    {
        FakeBackend backend = new FakeBackend();
        backend.CreateInstance("plc-1", 10);
        AssertBridgeError("BRG-E001", () => backend.CreateInstance("plc-1", 10));
        AssertBridgeError("BRG-E001", () => backend.CreateInstance("plc-2", 0));
        AssertBridgeError("BRG-E001", () => backend.CreateInstance("", 10));
    }

    [Fact]
    public void Run_WithoutPower_E011()
    {
        FakeBackend backend = new FakeBackend();
        backend.CreateInstance("plc-1", 10);
        AssertBridgeError("BRG-E011", () => backend.Run("plc-1"));
    }

    [Fact]
    public void UnknownInstance_E012()
    {
        FakeBackend backend = new FakeBackend();
        AssertBridgeError("BRG-E012", () => backend.GetInstanceState("nope"));
        AssertBridgeError("BRG-E012", () => backend.PowerOn("nope"));
        AssertBridgeError("BRG-E012", () => backend.Run("nope"));
        AssertBridgeError("BRG-E012", () => backend.DestroyInstance("nope"));
        AssertBridgeError("BRG-E012", () => backend.AdoptInstance("nope"));
        AssertBridgeError("BRG-E012", () => backend.ListTags("nope"));
    }

    [Fact]
    public void Adopt_And_DestroyAdopted_E012()
    {
        FakeBackend backend = new FakeBackend();
        backend.CreateInstance("plc-1", 10);
        InstanceInfo adopted = backend.AdoptInstance("plc-1");
        Assert.True(adopted.Adopted);
        AssertBridgeError("BRG-E012", () => backend.DestroyInstance("plc-1"));
        Assert.True(backend.ListInstances().Count == 1);
    }

    [Fact]
    public void ListTags_Default()
    {
        FakeBackend backend = new FakeBackend();
        backend.CreateInstance("plc-1", 10);
        var tags = backend.ListTags("plc-1");
        Assert.Equal(4, tags.Count);
        Assert.Equal("IN_START", tags[0].Name);
        Assert.Equal("Bool", tags[0].Type);
        Assert.Equal("%I0.0", tags[0].Address);
        Assert.Equal("CNT", tags[3].Name);
        Assert.Equal("Int", tags[3].Type);
        Assert.Equal("%MW2", tags[3].Address);
        IoLayout layout = backend.GetIoLayout("plc-1");
        Assert.Equal(1, layout.InputBytes);
        Assert.Equal(1, layout.OutputBytes);
    }

    [Fact]
    public void TagsReadWrite_Types()
    {
        FakeBackend backend = RunningBackend();
        backend.WriteTags("plc-1", new List<SymValue> { new SymValue { Name = "IN_START", Type = "Bool", Value = true } });
        var values = backend.ReadTags("plc-1", new List<string> { "IN_START", "RUN", "CNT" });
        Assert.Equal(true, values["IN_START"]);
        Assert.Equal(false, values["RUN"]);
        Assert.Equal(0L, values["CNT"]);

        backend.WriteTags("plc-1", new List<SymValue> { new SymValue { Name = "CNT", Type = "Int", Value = 123L } });
        Assert.Equal(123L, backend.ReadTags("plc-1", new List<string> { "CNT" })["CNT"]);
    }

    [Fact]
    public void TagsReadWrite_Unknown_E013_TypeMismatch_E014()
    {
        FakeBackend backend = RunningBackend();
        AssertBridgeError("BRG-E013", () => backend.ReadTags("plc-1", new List<string> { "NOPE" }));
        AssertBridgeError("BRG-E013", () => backend.WriteTags("plc-1", new List<SymValue> { new SymValue { Name = "NOPE", Type = "Bool", Value = true } }));
        AssertBridgeError("BRG-E014", () => backend.WriteTags("plc-1", new List<SymValue> { new SymValue { Name = "IN_START", Type = "Bool", Value = 1L } }));
        AssertBridgeError("BRG-E014", () => backend.WriteTags("plc-1", new List<SymValue> { new SymValue { Name = "CNT", Type = "Int", Value = 1.5 } }));
        AssertBridgeError("BRG-E014", () => backend.WriteTags("plc-1", new List<SymValue> { new SymValue { Name = "CNT", Type = "Bool", Value = true } }));
        AssertBridgeError("BRG-E014", () => backend.MemWrite("plc-1", "IN_START", "khong phai bool"));
    }

    [Fact]
    public void MemReadWrite_ByAddress()
    {
        FakeBackend backend = RunningBackend();
        backend.MemWrite("plc-1", "%MW2", 42L);
        Assert.Equal(42L, backend.MemRead("plc-1", "%MW2"));
        Assert.Equal(42L, backend.MemRead("plc-1", "CNT"));
        backend.MemWrite("plc-1", "%I0.0", true);
        Assert.Equal(true, backend.MemRead("plc-1", "%I0.0"));
        AssertBridgeError("BRG-E013", () => backend.MemRead("plc-1", "%MW999"));
        AssertBridgeError("BRG-E013", () => backend.MemRead("plc-1", "KHONG_CO"));
    }

    [Fact]
    public void Step_EchoesReads_And_AdvancesVirtualTime()
    {
        FakeBackend backend = RunningBackend("plc-1", 10);
        StepResult res = backend.Step("plc-1", 2, new List<SymValue>
        {
            new SymValue { Name = "IN_START", Type = "Bool", Value = true },
        });
        Assert.Equal(20_000_000L, res.VirtualTimeNs);
        Assert.Single(res.Reads);
        Assert.Equal("IN_START", res.Reads[0].Name);
        Assert.Equal(true, res.Reads[0].Value);
        Assert.Equal(2L, backend.MemRead("plc-1", "CNT"));
        Assert.Equal(true, backend.MemRead("plc-1", "RUN"));
        Assert.Equal(20_000_000L, backend.GetSystemTimeNs());
    }

    [Fact]
    public void Step_NotRunning_E011_CyclesZero_E001()
    {
        FakeBackend backend = new FakeBackend();
        backend.CreateInstance("plc-1", 10);
        backend.PowerOn("plc-1");
        AssertBridgeError("BRG-E011", () => backend.Step("plc-1", 1, new List<SymValue>()));
        backend.Run("plc-1");
        AssertBridgeError("BRG-E001", () => backend.Step("plc-1", 0, new List<SymValue>()));
    }

    [Fact]
    public void ExchangeIo_EchoAndOutput_TooLong_E001()
    {
        FakeBackend backend = RunningBackend();
        IoExchangeResult res = backend.ExchangeIo("plc-1", new byte[] { 0x01 });
        Assert.Equal(new byte[] { 0x01 }, res.InputBytes);
        Assert.Equal(new byte[] { 0x00 }, res.OutputBytes);
        // Ghi IN_START qua ảnh → step → RUN bật.
        backend.Step("plc-1", 1, new List<SymValue>());
        Assert.Equal(true, backend.MemRead("plc-1", "RUN"));
        AssertBridgeError("BRG-E001", () => backend.ExchangeIo("plc-1", new byte[] { 0x01, 0x02 }));
    }

    [Fact]
    public void StaleTags_E015_UntilTagsUpdate()
    {
        FakeBackend backend = RunningBackend();
        bool eventSeen = false;
        string? eventInstance = null;
        backend.BackendEvent += (sender, e) =>
        {
            if (e.Event == "tagListUpdated")
            {
                eventSeen = true;
                eventInstance = e.Data.GetProperty("instance").GetString();
            }
        };
        var remaining = new List<FakeTagDef>
        {
            new FakeTagDef { Name = "IN_START", Type = "Bool", Address = FakeAddress.Parse("%I0.0") },
            new FakeTagDef { Name = "IN_STOP", Type = "Bool", Address = FakeAddress.Parse("%I0.1") },
            new FakeTagDef { Name = "RUN", Type = "Bool", Address = FakeAddress.Parse("%Q0.0") },
        };
        backend.ReplaceTags("plc-1", remaining);
        Assert.True(eventSeen);
        Assert.Equal("plc-1", eventInstance);

        AssertBridgeError("BRG-E015", () => backend.ReadTags("plc-1", new List<string> { "CNT" }));
        AssertBridgeError("BRG-E015", () => backend.WriteTags("plc-1", new List<SymValue> { new SymValue { Name = "CNT", Type = "Int", Value = 1L } }));
        // Tag còn lại vẫn đọc/ghi bình thường.
        Assert.Equal(false, backend.ReadTags("plc-1", new List<string> { "RUN" })["RUN"]);

        int count = backend.UpdateTagList("plc-1");
        Assert.Equal(3, count);
        // Sau tags.update, CNT không còn stale nữa mà là không tồn tại → E013.
        AssertBridgeError("BRG-E013", () => backend.ReadTags("plc-1", new List<string> { "CNT" }));
    }

    [Fact]
    public void ReplaceTags_OnlyAffectsThatInstance()
    {
        FakeBackend backend = RunningBackend("plc-1");
        backend.CreateInstance("plc-2", 10);
        var remaining = new List<FakeTagDef>
        {
            new FakeTagDef { Name = "IN_START", Type = "Bool", Address = FakeAddress.Parse("%I0.0") },
        };
        backend.ReplaceTags("plc-1", remaining);
        AssertBridgeError("BRG-E015", () => backend.ReadTags("plc-1", new List<string> { "CNT" }));
        Assert.Equal(0L, backend.ReadTags("plc-2", new List<string> { "CNT" })["CNT"]);
    }

    [Fact]
    public void TimeModeScaleMinCycle_Validation()
    {
        FakeBackend backend = new FakeBackend();
        AssertBridgeError("BRG-E001", () => backend.SetTimeMode(""));
        AssertBridgeError("BRG-E001", () => backend.SetScale(0));
        AssertBridgeError("BRG-E001", () => backend.SetScale(-1));
        AssertBridgeError("BRG-E001", () => backend.SetMinCycle(-1));
        backend.SetTimeMode("realtime");
        backend.SetScale(2.5);
        backend.SetMinCycle(1_000_000);
        Assert.Equal(0L, backend.GetSystemTimeNs());
    }

    [Fact]
    public void SetScript_OnlyAffectsNewInstances()
    {
        FakeBackend backend = RunningBackend("plc-1");
        string json = @"{""tags"": [{""name"": ""X"", ""type"": ""Bool"", ""address"": ""%I0.0""}], ""rules"": []}";
        backend.SetScript(FakeScript.Parse(json));
        backend.CreateInstance("plc-2", 10);
        Assert.Single(backend.ListTags("plc-2"));
        Assert.Equal("X", backend.ListTags("plc-2")[0].Name);
        Assert.Equal(4, backend.ListTags("plc-1").Count);
    }
}
