// Test logic PlcSimBackend trên fake seam (P5.4 mục 7): không cần Siemens.
// Fake seam mô phỏng đúng số đo đã chứng minh: OperatingState 1/3/5/6,
// area 32768, lag không bù trong Step (đúng cycles sync point).
using VCS.Bridge.Core;
using VCS.Bridge.PlcSim;

namespace VCS.Bridge.Tests;

public class PlcSimBackendTests
{
    private class FakeArea : IPlcSimIoArea
    {
        public byte[] Data = new byte[32768];
        public int AreaSize => Data.Length;
        public byte[] ReadBytes(int offset, int count)
        {
            byte[] r = new byte[count];
            Array.Copy(Data, offset, r, 0, count);
            return r;
        }
        public void WriteBytes(int offset, byte[] data) => Array.Copy(data, 0, Data, offset, data.Length);
    }

    private class FakeInstance : IPlcSimInstance
    {
        public string Name { get; set; } = "";
        public int OperatingState { get; set; } = 1;
        public int OperatingMode { get; set; }
        public int PowerOnCode;
        public List<string> Calls = new List<string>();
        public Dictionary<string, object> Tags = new Dictionary<string, object>
        {
            ["DB_Count.Count"] = (short)7,
            ["Motor_Run"] = true,
        };
        public FakeArea In = new FakeArea();
        public FakeArea Out = new FakeArea();
        public int SyncPoints;

        public int PowerOn(uint timeoutMs) { Calls.Add("PowerOn"); if (PowerOnCode == 0) OperatingState = 3; return PowerOnCode; }
        public void Run(uint timeoutMs) { Calls.Add("Run"); OperatingState = 5; }
        public void Stop() { Calls.Add("Stop"); OperatingState = 3; }
        public void PowerOff() { Calls.Add("PowerOff"); OperatingState = 1; }
        public int TagListDelayPolls;
        public void UpdateTagList() => Calls.Add("UpdateTagList");
        // Live 2026-12-15: TagInfos rỗng ngay sau UpdateTagList, đầy dần.
        public IReadOnlyList<string> TagNames =>
            TagListDelayPolls-- > 0 ? new List<string>() : Tags.Keys.ToList();
        public Dictionary<string, PlcSimTagInfo> TagInfoOverrides = new Dictionary<string, PlcSimTagInfo>();
        public IReadOnlyList<PlcSimTagInfo> TagInfos =>
            TagListDelayPolls-- > 0
                ? new List<PlcSimTagInfo>()
                : Tags.Select(kv => TagInfoOverrides.TryGetValue(kv.Key, out PlcSimTagInfo? o)
                    ? o
                    : new PlcSimTagInfo
                    {
                        Name = kv.Key,
                        PrimitiveType = kv.Value is bool ? "Bool" : kv.Value is ushort ? "Word" : kv.Value is byte ? "Byte" : "Int16",
                        DataType = kv.Value is bool ? "Bool" : "Int",
                    }).ToList();
        public short ReadInt16(string name) => Convert.ToInt16(Tags[name]);
        public bool ReadBool(string name) => Convert.ToBoolean(Tags[name]);
        public int ReadInt32(string name) => Convert.ToInt32(Tags[name]);
        public float ReadReal(string name) => Convert.ToSingle(Tags[name]);
        public string ReadString(string name) => Convert.ToString(Tags[name]) ?? "";
        public void WriteBool(string name, bool value) => Tags[name] = value;
        public void WriteInt16(string name, short value) => Tags[name] = value;
        public void WriteUInt16(string name, ushort value) { Calls.Add("WriteUInt16:" + name); Tags[name] = value; }
        public void WriteByte(string name, byte value) { Calls.Add("WriteByte:" + name); Tags[name] = value; }
        public ushort ReadUInt16(string name) => Convert.ToUInt16(Tags[name]);
        public byte ReadByte(string name) => Convert.ToByte(Tags[name]);
        public void WriteInt32(string name, int value) => Tags[name] = value;
        public void WriteReal(string name, float value) => Tags[name] = value;
        public void WriteString(string name, string value) => Tags[name] = value;
        public IPlcSimIoArea InputArea => In;
        public IPlcSimIoArea OutputArea => Out;
        public void RegisterSyncPointEvent() => Calls.Add("RegisterSync");
        public bool WaitSyncPoint(uint timeoutMs) => true;
        public void RunToNextSyncPoint() { SyncPoints++; OperatingState = 6; }
        public void SetScaleFactor(double factor) => Calls.Add("Scale:" + factor);
        public void SetMinCycleNs(long nanoseconds) => Calls.Add("MinCycle:" + nanoseconds);
        public long GetSystemTimeNs() => 123456789;
        public void Dispose() { }
    }

    private class FakeApi : IPlcSimApi
    {
        public Dictionary<string, FakeInstance> Instances = new Dictionary<string, FakeInstance>();
        public List<string> Destroyed = new List<string>();
        public string RuntimeVersion => "8.0.0.0";
        public bool RequiredMembersOk => true;
        public IReadOnlyList<PlcSimRegisteredInstance> ListRegistered() =>
            Instances.Keys.Select(n => new PlcSimRegisteredInstance { Name = n, Id = 0 }).ToList();
        public IPlcSimInstance Attach(string name)
        {
            if (!Instances.TryGetValue(name, out FakeInstance? inst))
            {
                throw new BridgeError("BRG-E012", "instance không tồn tại: " + name);
            }
            return inst;
        }
        public IPlcSimInstance Create(string name)
        {
            FakeInstance inst = new FakeInstance { Name = name };
            Instances[name] = inst;
            return inst;
        }
        public void Destroy(IPlcSimInstance instance)
        {
            Destroyed.Add(instance.Name);
            Instances.Remove(instance.Name);
        }
        public IReadOnlyList<string> ProbeReport() => new List<string> { "[BIND] fake" };
    }

    private static (PlcSimBackend backend, FakeApi api) Make()
    {
        FakeApi api = new FakeApi();
        api.Instances["VCS_2"] = new FakeInstance { Name = "VCS_2", OperatingState = 5 };
        return (new PlcSimBackend(api, new PlcSimOptions()), api);
    }

    [Fact]
    public void GetInfo_ReportsPlcsimRuntime()
    {
        (PlcSimBackend backend, _) = Make();
        ManagerInfo info = backend.GetInfo();
        Assert.Equal("plcsim", info.Backend);
        Assert.Equal("8.0.0.0", info.PlcsimRuntimeVersion);
    }

    [Fact]
    public void Adopt_StateMapping_RunIsRunning()
    {
        (PlcSimBackend backend, _) = Make();
        InstanceInfo info = backend.AdoptInstance("VCS_2");
        Assert.True(info.Adopted);
        Assert.True(info.Powered);
        Assert.True(info.Running);
    }

    [Fact]
    public void Adopt_Missing_ThrowsBrgE012()
    {
        (PlcSimBackend backend, _) = Make();
        BridgeError ex = Assert.Throws<BridgeError>(() => backend.AdoptInstance("KHONG_CO"));
        Assert.Equal("BRG-E012", ex.Code);
    }

    [Fact]
    public void Destroy_Adopted_Refused()
    {
        (PlcSimBackend backend, _) = Make();
        backend.AdoptInstance("VCS_2");
        BridgeError ex = Assert.Throws<BridgeError>(() => backend.DestroyInstance("VCS_2"));
        Assert.Equal("BRG-E012", ex.Code);
    }

    [Fact]
    public void Create_Destroy_OwnedWorks()
    {
        (PlcSimBackend backend, FakeApi api) = Make();
        backend.CreateInstance("VCS_P54", 10);
        backend.DestroyInstance("VCS_P54");
        Assert.Contains("VCS_P54", api.Destroyed);
    }

    [Fact]
    public void PowerOn_ErrorCode_MapsToBrg()
    {
        (PlcSimBackend backend, FakeApi api) = Make();
        api.Instances["VCS_2"].OperatingState = 1;
        api.Instances["VCS_2"].PowerOnCode = -33;
        backend.AdoptInstance("VCS_2");
        BridgeError ex = Assert.Throws<BridgeError>(() => backend.PowerOn("VCS_2"));
        Assert.Equal("BRG-E021", ex.Code);
    }

    [Fact]
    public void Run_BeforePowerOn_ThrowsBrgE011()
    {
        (PlcSimBackend backend, FakeApi api) = Make();
        api.Instances["VCS_2"].OperatingState = 1;
        backend.AdoptInstance("VCS_2");
        BridgeError ex = Assert.Throws<BridgeError>(() => backend.Run("VCS_2"));
        Assert.Equal("BRG-E011", ex.Code);
    }

    [Fact]
    public void Reset_SequenceWithoutMemoryReset()
    {
        (PlcSimBackend backend, FakeApi api) = Make();
        backend.AdoptInstance("VCS_2");
        backend.Reset("VCS_2");
        Assert.Equal(new[] { "Stop", "PowerOff", "PowerOn", "Run" }, api.Instances["VCS_2"].Calls);
    }

    [Fact]
    public void WriteTags_WordTag_UsesWriteUInt16()
    {
        // Live 2026-12-16 E11: Word ghi WriteInt16 -> TypeMismatch -29.
        (PlcSimBackend backend, FakeApi api) = Make();
        api.Instances["VCS_2"].Tags["Exp_IO.e11_w1"] = (ushort)0;
        backend.AdoptInstance("VCS_2");
        backend.UpdateTagList("VCS_2");
        backend.WriteTags("VCS_2", new[]
        {
            new SymValue { Name = "Exp_IO.e11_w1", Type = "", Value = 4660L },
        });
        Assert.Contains("WriteUInt16:Exp_IO.e11_w1", api.Instances["VCS_2"].Calls);
        Assert.Equal((ushort)4660, api.Instances["VCS_2"].Tags["Exp_IO.e11_w1"]);
    }

    [Fact]
    public void SetTimeMode_SingleStepC_SetsModeAndRegisters()
    {
        (PlcSimBackend backend, FakeApi api) = Make();
        backend.AdoptInstance("VCS_2");
        backend.SetTimeMode("singleStepC");
        Assert.Equal(1, api.Instances["VCS_2"].OperatingMode);
        Assert.Contains("RegisterSync", api.Instances["VCS_2"].Calls);
    }

    [Fact]
    public void SetTimeMode_CT_SetsMode2AndRegisters()
    {
        // T-OQ-023: SingleStep_CT=2 (probe rig 2026-12-18) nối backend;
        // lag CT đo trên rig sau, chưa khẳng định ở đây.
        (PlcSimBackend backend, FakeApi api) = Make();
        backend.AdoptInstance("VCS_2");
        backend.SetTimeMode("singleStepCT");
        Assert.Equal(2, api.Instances["VCS_2"].OperatingMode);
        Assert.Contains("RegisterSync", api.Instances["VCS_2"].Calls);
        backend.SetTimeMode("default");
        Assert.Equal(0, api.Instances["VCS_2"].OperatingMode);
    }

    [Fact]
    public void SetTimeMode_CP_StillThrowsBrgE020()
    {
        (PlcSimBackend backend, _) = Make();
        BridgeError ex = Assert.Throws<BridgeError>(() => backend.SetTimeMode("singleStepCP"));
        Assert.Equal("BRG-E020", ex.Code);
    }

    [Fact]
    public void StringTag_UnspecifiedPrim_DataTypeString_ReadWriteList()
    {
        // T-OQ-022: rig 2026-12-18 tag String PrimitiveDataType=
        // Unspecified; DataType nói String thì đọc/ghi/list phải dùng nó.
        (PlcSimBackend backend, FakeApi api) = Make();
        FakeInstance inst = api.Instances["VCS_2"];
        inst.Tags["DB_RIG_Str.strTag"] = "HELLO_RIG";
        inst.TagInfoOverrides["DB_RIG_Str.strTag"] = new PlcSimTagInfo
        {
            Name = "DB_RIG_Str.strTag", PrimitiveType = "Unspecified", DataType = "String[32]",
        };
        backend.AdoptInstance("VCS_2");
        backend.UpdateTagList("VCS_2");
        TagInfo listed = backend.ListTags("VCS_2").Single(t => t.Name == "DB_RIG_Str.strTag");
        Assert.Equal("String[32]", listed.Type);
        Assert.Equal("HELLO_RIG", backend.ReadTags("VCS_2", new[] { "DB_RIG_Str.strTag" })["DB_RIG_Str.strTag"]);
        backend.WriteTags("VCS_2", new[]
        {
            new SymValue { Name = "DB_RIG_Str.strTag", Type = "", Value = "K2-PROBE" },
        });
        Assert.Equal("K2-PROBE", inst.Tags["DB_RIG_Str.strTag"]);
    }

    [Fact]
    public void StringTag_UnspecifiedBoth_ThrowsBrgE014WithDetail()
    {
        // Không đoán: cả hai trường không nói kiểu → BRG-E014 kèm
        // nguyên văn + dump STagInfo để probe rig một lượt.
        (PlcSimBackend backend, FakeApi api) = Make();
        FakeInstance inst = api.Instances["VCS_2"];
        inst.Tags["DB_RIG_Str.strTag"] = "HELLO_RIG";
        inst.TagInfoOverrides["DB_RIG_Str.strTag"] = new PlcSimTagInfo
        {
            Name = "DB_RIG_Str.strTag", PrimitiveType = "Unspecified", DataType = "",
            Detail = "Name=DB_RIG_Str.strTag; PrimitiveDataType=Unspecified; SomeField=42",
        };
        backend.AdoptInstance("VCS_2");
        backend.UpdateTagList("VCS_2");
        BridgeError ex = Assert.Throws<BridgeError>(
            () => backend.ReadTags("VCS_2", new[] { "DB_RIG_Str.strTag" }));
        Assert.Equal("BRG-E014", ex.Code);
        Assert.Contains("PrimitiveDataType=Unspecified", ex.Message);
        Assert.Contains("SomeField=42", ex.Message);
        BridgeError ex2 = Assert.Throws<BridgeError>(() => backend.WriteTags("VCS_2", new[]
        {
            new SymValue { Name = "DB_RIG_Str.strTag", Type = "", Value = "X" },
        }));
        Assert.Equal("BRG-E014", ex2.Code);
        Assert.Contains("SomeField=42", ex2.Message);
    }

    [Fact]
    public void WStringTag_NotGuessed_ThrowsBrgE014()
    {
        (PlcSimBackend backend, FakeApi api) = Make();
        FakeInstance inst = api.Instances["VCS_2"];
        inst.Tags["DB_RIG_Str.wTag"] = "HELLO";
        inst.TagInfoOverrides["DB_RIG_Str.wTag"] = new PlcSimTagInfo
        {
            Name = "DB_RIG_Str.wTag", PrimitiveType = "Unspecified", DataType = "WString[32]",
        };
        backend.AdoptInstance("VCS_2");
        backend.UpdateTagList("VCS_2");
        BridgeError ex = Assert.Throws<BridgeError>(
            () => backend.ReadTags("VCS_2", new[] { "DB_RIG_Str.wTag" }));
        Assert.Equal("BRG-E014", ex.Code);
    }

    [Fact]
    public void SetTimeMode_Unknown_ThrowsBrgE001()
    {
        (PlcSimBackend backend, _) = Make();
        BridgeError ex = Assert.Throws<BridgeError>(() => backend.SetTimeMode("linh-tinh"));
        Assert.Equal("BRG-E001", ex.Code);
    }

    [Fact]
    public void Tags_QuotedNameResolvesToRealName()
    {
        (PlcSimBackend backend, _) = Make();
        backend.AdoptInstance("VCS_2");
        Assert.Equal(2, backend.UpdateTagList("VCS_2"));
        Dictionary<string, object?> reads = backend.ReadTags("VCS_2", new[] { "\"DB_Count\".\"Count\"" });
        Assert.Equal(7L, reads["\"DB_Count\".\"Count\""]);
    }

    [Fact]
    public void Tags_UpdateWaitsForAsyncTagList()
    {
        (PlcSimBackend backend, FakeApi api) = Make();
        api.Instances["VCS_2"].TagListDelayPolls = 3;
        backend.AdoptInstance("VCS_2");
        Assert.Equal(2, backend.UpdateTagList("VCS_2"));
    }

    [Fact]
    public void Tags_UpdateEmptyAfterTimeout_ThrowsBrgE023()
    {
        FakeApi api = new FakeApi();
        api.Instances["VCS_2"] = new FakeInstance { Name = "VCS_2", OperatingState = 5, TagListDelayPolls = int.MaxValue };
        PlcSimBackend backend = new PlcSimBackend(api, new PlcSimOptions { TagListTimeoutMs = 200 });
        backend.AdoptInstance("VCS_2");
        BridgeError ex = Assert.Throws<BridgeError>(() => backend.UpdateTagList("VCS_2"));
        Assert.Equal("BRG-E023", ex.Code);
    }

    [Fact]
    public void Tags_Missing_ThrowsBrgE013()
    {
        (PlcSimBackend backend, _) = Make();
        backend.AdoptInstance("VCS_2");
        BridgeError ex = Assert.Throws<BridgeError>(() => backend.ReadTags("VCS_2", new[] { "KhongCo" }));
        Assert.Equal("BRG-E013", ex.Code);
    }

    [Fact]
    public void ExchangeIo_LayoutIsConfigBounded_AndEchoes()
    {
        (PlcSimBackend backend, FakeApi api) = Make();
        backend.AdoptInstance("VCS_2");
        IoLayout layout = backend.GetIoLayout("VCS_2");
        Assert.Equal(1024, layout.InputBytes);
        Assert.Equal(1024, layout.OutputBytes);
        api.Instances["VCS_2"].Out.Data[0] = 0xAB;
        IoExchangeResult r = backend.ExchangeIo("VCS_2", new byte[] { 1, 2, 3 });
        Assert.Equal(1024, r.InputBytes.Length);
        Assert.Equal(1, r.InputBytes[0]);
        Assert.Equal(0xAB, r.OutputBytes[0]);
        // Input rỗng vẫn đọc đủ ảnh output (hợp đồng adapter).
        IoExchangeResult r2 = backend.ExchangeIo("VCS_2", Array.Empty<byte>());
        Assert.Equal(0xAB, r2.OutputBytes[0]);
    }

    [Fact]
    public void ExchangeIo_OversizeInput_ThrowsBrgE001()
    {
        (PlcSimBackend backend, _) = Make();
        backend.AdoptInstance("VCS_2");
        BridgeError ex = Assert.Throws<BridgeError>(() => backend.ExchangeIo("VCS_2", new byte[1025]));
        Assert.Equal("BRG-E001", ex.Code);
    }

    [Fact]
    public void Step_ExactCycles_NoLagCompensation()
    {
        (PlcSimBackend backend, FakeApi api) = Make();
        backend.AdoptInstance("VCS_2");
        backend.SetTimeMode("singleStepC");
        StepResult r = backend.Step("VCS_2", 3, new[]
        {
            new SymValue { Name = "\"DB_Count\".\"Count\"", Type = "Int", Value = 9L },
        });
        Assert.Equal(3, api.Instances["VCS_2"].SyncPoints);
        Assert.Equal(9L, r.Reads[0].Value);
        Assert.Equal(3L * 10 * 1000000L, r.VirtualTimeNs);
    }

    [Fact]
    public void Step_NotRunning_ThrowsBrgE011()
    {
        (PlcSimBackend backend, FakeApi api) = Make();
        api.Instances["VCS_2"].OperatingState = 3;
        backend.AdoptInstance("VCS_2");
        BridgeError ex = Assert.Throws<BridgeError>(() =>
            backend.Step("VCS_2", 1, Array.Empty<SymValue>()));
        Assert.Equal("BRG-E011", ex.Code);
    }

    [Fact]
    public void ListInstances_MergesRegisteredAndKnown()
    {
        (PlcSimBackend backend, _) = Make();
        IReadOnlyList<InstanceInfo> list = backend.ListInstances();
        Assert.Single(list);
        Assert.Equal("VCS_2", list[0].Id);
    }
}
