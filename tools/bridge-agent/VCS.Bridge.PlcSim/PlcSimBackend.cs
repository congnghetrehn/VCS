// Backend PlcSim thật (P5.4): logic IBackend trên seam IPlcSimApi.
// Mọi lời gọi Siemens marshal qua một thread API chuyên trách
// (VCS-PlcSim-API, MTA như console T-002 đã PASS — plan mục 3.3).
// Lockstep: Step chạy đúng `cycles` sync point ở SingleStep_C/CT; lag
// 1 cycle của PLC thật (F-014) lộ rõ, không bù lặng (tier C câu 3 = A).
using System.Collections.Concurrent;
using System.Linq;
using VCS.Bridge.Core;

namespace VCS.Bridge.PlcSim;

public class PlcSimBackend : IBackend, IDisposable
{
    private readonly IPlcSimApi _api;
    private readonly PlcSimOptions _options;
    private readonly BridgeLogger? _log;
    private readonly ApiThread _thread = new ApiThread();
    private readonly Dictionary<string, Entry> _instances = new Dictionary<string, Entry>();
    private string _timeMode = "default";

    private class Entry
    {
        public IPlcSimInstance Instance = null!;
        public bool Adopted;
        public int ScanPeriodMs = 10;
        public long ScanCount;
        public long VirtualTimeNs;
        public HashSet<string> TagNames = new HashSet<string>();
        public Dictionary<string, PlcSimTagInfo> TagTypes = new Dictionary<string, PlcSimTagInfo>();
        public bool TagListLoaded;
    }

    public PlcSimBackend(IPlcSimApi api, PlcSimOptions options, BridgeLogger? log = null)
    {
        _api = api;
        _options = options;
        _log = log;
    }

    public string BackendKind => "plcsim";
    public string AgentVersion => "0.1.0";
    public event EventHandler<BackendEventArgs>? BackendEvent;

    private T OnApi<T>(Func<T> work) => _thread.Run(work);
    private void OnApi(Action work) => _thread.Run(() => { work(); return 0; });

    public ManagerInfo GetInfo() => OnApi(() => new ManagerInfo
    {
        AgentVersion = AgentVersion,
        Backend = BackendKind,
        ApiVersion = "vbp/1",
        PlcsimRuntimeVersion = _api.RuntimeVersion,
    });

    public IReadOnlyList<InstanceInfo> ListInstances() => OnApi(() =>
    {
        List<InstanceInfo> result = new List<InstanceInfo>();
        HashSet<string> seen = new HashSet<string>();
        foreach (PlcSimRegisteredInstance reg in _api.ListRegistered())
        {
            seen.Add(reg.Name);
            result.Add(_instances.TryGetValue(reg.Name, out Entry? e)
                ? ToInfo(reg.Name, e)
                : new InstanceInfo { Id = reg.Name, Created = true });
        }
        foreach (KeyValuePair<string, Entry> kv in _instances)
        {
            if (!seen.Contains(kv.Key))
            {
                result.Add(ToInfo(kv.Key, kv.Value));
            }
        }
        return (IReadOnlyList<InstanceInfo>)result;
    });

    public InstanceInfo CreateInstance(string id, int scanPeriodMs) => OnApi(() =>
    {
        if (string.IsNullOrEmpty(id))
        {
            throw new BridgeError("BRG-E001", "instance.create thiếu id (string)");
        }
        if (scanPeriodMs <= 0)
        {
            throw new BridgeError("BRG-E001", "scanPeriodMs phải > 0, nhận " + scanPeriodMs);
        }
        if (_instances.ContainsKey(id))
        {
            throw new BridgeError("BRG-E001", "instance đã tồn tại: " + id);
        }
        IPlcSimInstance inst = _api.Create(id);
        Entry e = new Entry { Instance = inst, Adopted = false, ScanPeriodMs = scanPeriodMs };
        _instances[id] = e;
        ApplyTimeMode(e);
        return ToInfo(id, e);
    });

    public InstanceInfo AdoptInstance(string id) => OnApi(() =>
    {
        if (_instances.TryGetValue(id, out Entry? existing))
        {
            existing.Adopted = true;
            return ToInfo(id, existing);
        }
        IPlcSimInstance inst = _api.Attach(id);
        Entry e = new Entry { Instance = inst, Adopted = true };
        _instances[id] = e;
        ApplyTimeMode(e);
        return ToInfo(id, e);
    });

    public void DestroyInstance(string id) => OnApi(() =>
    {
        Entry e = Require(id);
        if (e.Adopted)
        {
            throw new BridgeError("BRG-E012", "instance đã adopt không thuộc sở hữu của agent: " + id);
        }
        _api.Destroy(e.Instance);
        e.Instance.Dispose();
        _instances.Remove(id);
    });

    public InstanceInfo GetInstanceState(string id) => OnApi(() => ToInfo(id, Require(id)));

    public InstanceInfo PowerOn(string id) => OnApi(() =>
    {
        Entry e = Require(id);
        int code = e.Instance.PowerOn(60000);
        PlcSimErrors.CheckRuntimeError(code, "PowerOn(" + id + ")");
        return ToInfo(id, e);
    });

    public InstanceInfo PowerOff(string id) => OnApi(() =>
    {
        Entry e = Require(id);
        e.Instance.PowerOff();
        return ToInfo(id, e);
    });

    public InstanceInfo Run(string id) => OnApi(() =>
    {
        Entry e = Require(id);
        if (e.Instance.OperatingState == 1)
        {
            throw new BridgeError("BRG-E011", "instance chưa power-on: " + id);
        }
        e.Instance.Run(60000);
        return ToInfo(id, e);
    });

    public InstanceInfo Stop(string id) => OnApi(() =>
    {
        Entry e = Require(id);
        e.Instance.Stop();
        return ToInfo(id, e);
    });

    public InstanceInfo Reset(string id) => OnApi(() =>
    {
        // Spec §6.8: Stop → PowerOff → PowerOn → Run. CẤM MemoryReset
        // (xóa chương trình, F-015).
        Entry e = Require(id);
        DateTime started = DateTime.UtcNow;
        e.Instance.Stop();
        e.Instance.PowerOff();
        int code = e.Instance.PowerOn(60000);
        PlcSimErrors.CheckRuntimeError(code, "Reset/PowerOn(" + id + ")");
        e.Instance.Run(60000);
        e.ScanCount = 0;
        e.VirtualTimeNs = 0;
        _log?.Info("instance.reset " + id + " xong trong "
            + (long)(DateTime.UtcNow - started).TotalMilliseconds + " ms (chương trình giữ nguyên)");
        return ToInfo(id, e);
    });

    public void SetTimeMode(string mode) => OnApi(() =>
    {
        if (string.IsNullOrEmpty(mode))
        {
            throw new BridgeError("BRG-E001", "time.setMode cần mode (string)");
        }
        if (mode != "default" && mode != "singleStepC" && mode != "singleStepCT" && mode != "singleStepCP")
        {
            throw new BridgeError("BRG-E001", "time.setMode mode không rõ: " + mode);
        }
        if (mode == "singleStepCP")
        {
            // Probe rig 2026-12-18: EOperatingMode có CP=6 nhưng chưa
            // nối/đo (T-OQ-023 chỉ nối CT=2); CP giữ BRG-E020 tường minh.
            throw PlcSimErrors.MissingMember("EOperatingMode." + mode,
                "singleStepCP chưa nối backend; chỉ Default/SingleStep_C/SingleStep_CT dùng được.");
        }
        _timeMode = mode;
        foreach (Entry e in _instances.Values)
        {
            ApplyTimeMode(e);
        }
    });

    public void SetScale(double factor) => OnApi(() =>
    {
        if (!(factor > 0))
        {
            throw new BridgeError("BRG-E001", "time.setScale cần factor là số > 0");
        }
        foreach (Entry e in _instances.Values)
        {
            e.Instance.SetScaleFactor(factor);
        }
        if (_instances.Count == 0)
        {
            throw PlcSimErrors.MissingMember("ScaleFactor",
                "Chưa có instance nào để đặt scale; adopt/create instance trước.");
        }
    });

    public void SetMinCycle(long nanoseconds) => OnApi(() =>
    {
        if (nanoseconds < 0)
        {
            throw new BridgeError("BRG-E001", "time.setMinCycle: ns phải >= 0");
        }
        foreach (Entry e in _instances.Values)
        {
            e.Instance.SetMinCycleNs(nanoseconds);
        }
        if (_instances.Count == 0)
        {
            throw PlcSimErrors.MissingMember("OverwrittenMinimalCycleTime_ns",
                "Chưa có instance nào để đặt chu kỳ tối thiểu; adopt/create instance trước.");
        }
    });

    public long GetSystemTimeNs() => OnApi(() =>
    {
        foreach (Entry e in _instances.Values)
        {
            return e.Instance.GetSystemTimeNs();
        }
        return 0;
    });

    public int UpdateTagList(string id) => OnApi(() =>
    {
        Entry e = Require(id);
        RefreshTagList(e);
        BackendEvent?.Invoke(this, new BackendEventArgs { Event = "tagListUpdated" });
        return e.TagNames.Count;
    });

    public IReadOnlyList<TagInfo> ListTags(string id) => OnApi(() =>
    {
        Entry e = Require(id);
        if (!e.TagListLoaded)
        {
            RefreshTagList(e);
        }
        List<TagInfo> result = new List<TagInfo>();
        foreach (string name in e.TagNames)
        {
            // Type = kiểu hiệu dụng từ STagInfo: PrimitiveDataType, trừ
            // khi nó là Unspecified/rỗng thì DataType (T-OQ-022: tag
            // String rig 2026-12-18 có PrimitiveDataType=Unspecified nên
            // tags.list không hiện kiểu String cho client tìm).
            string type = e.TagTypes.TryGetValue(name, out PlcSimTagInfo? ti) ? EffectiveType(ti) : "";
            result.Add(new TagInfo { Name = name, Type = type, Address = "" });
        }
        result.Sort((a, b) => string.CompareOrdinal(a.Name, b.Name));
        return (IReadOnlyList<TagInfo>)result;
    });

    public Dictionary<string, object?> ReadTags(string id, IReadOnlyList<string> refs) => OnApi(() =>
    {
        Entry e = Require(id);
        Dictionary<string, object?> result = new Dictionary<string, object?>();
        foreach (string r in refs)
        {
            result[r] = ReadTag(e, r, null);
        }
        return result;
    });

    public void WriteTags(string id, IReadOnlyList<SymValue> writes) => OnApi(() =>
    {
        Entry e = Require(id);
        foreach (SymValue w in writes)
        {
            WriteTag(e, w);
        }
    });

    public object? MemRead(string id, string reference) => OnApi(() => ReadTag(Require(id), reference, null));

    public void MemWrite(string id, string reference, object? value) => OnApi(() =>
        WriteTag(Require(id), new SymValue { Name = reference, Type = "", Value = value }));

    public IoLayout GetIoLayout(string id) => OnApi(() =>
    {
        Entry e = Require(id);
        return Layout(e);
    });

    public IoExchangeResult ExchangeIo(string id, byte[] input) => OnApi(() =>
    {
        Entry e = Require(id);
        IoLayout layout = Layout(e);
        if (input.Length > layout.InputBytes)
        {
            throw new BridgeError("BRG-E001",
                "ảnh input " + input.Length + " byte vượt kích thước vùng I " + layout.InputBytes);
        }
        if (input.Length > 0)
        {
            e.Instance.InputArea.WriteBytes(0, input);
        }
        byte[] inEcho = e.Instance.InputArea.ReadBytes(0, layout.InputBytes);
        byte[] outImage = e.Instance.OutputArea.ReadBytes(0, layout.OutputBytes);
        return new IoExchangeResult { InputBytes = inEcho, OutputBytes = outImage };
    });

    public StepResult Step(string id, int cycles, IReadOnlyList<SymValue> writes) => OnApi(() =>
    {
        Entry e = Require(id);
        int state = e.Instance.OperatingState;
        if (state != 5 && state != 6)
        {
            throw new BridgeError("BRG-E011", "instance chưa chạy: " + id);
        }
        if (cycles < 1)
        {
            throw new BridgeError("BRG-E001", "step cycles phải ≥ 1");
        }
        foreach (SymValue w in writes)
        {
            WriteTag(e, w);
        }
        // Đúng `cycles` sync point (tier C câu 3 = A): input ghi lúc
        // frozen trễ một cycle (F-014) — lag lộ rõ, không bù cycles+1.
        for (int i = 0; i < cycles; i++)
        {
            e.Instance.RunToNextSyncPoint();
            e.Instance.WaitSyncPoint(5000);
        }
        e.ScanCount += cycles;
        e.VirtualTimeNs += (long)cycles * e.ScanPeriodMs * 1000000L;
        List<SymValue> reads = new List<SymValue>();
        foreach (SymValue w in writes)
        {
            object? value = ReadTag(e, w.Name, w.Type);
            reads.Add(new SymValue { Name = w.Name, Type = w.Type, Value = value });
        }
        return new StepResult { VirtualTimeNs = e.VirtualTimeNs, Reads = reads };
    });

    public void Dispose()
    {
        _thread.Dispose();
    }

    // -- nội bộ ----------------------------------------------------------

    private Entry Require(string id)
    {
        if (!_instances.TryGetValue(id, out Entry? e))
        {
            throw new BridgeError("BRG-E012", "instance không tồn tại: " + id
                + " — adopt/create trước (instances.list để xem instance đã đăng ký)");
        }
        return e;
    }

    private void ApplyTimeMode(Entry e)
    {
        // EOperatingMode (probe rig 2026-12-18, OQ-472): Default=0,
        // SingleStep_C=1, SingleStep_CT=2. Lag CT chưa đo — retest rig.
        e.Instance.OperatingMode = _timeMode == "singleStepC" ? 1
            : _timeMode == "singleStepCT" ? 2 : 0;
        if (_timeMode == "singleStepC" || _timeMode == "singleStepCT")
        {
            e.Instance.RegisterSyncPointEvent();
        }
    }

    private IoLayout Layout(Entry e)
    {
        return new IoLayout
        {
            InputBytes = Math.Min(_options.IoInputBytes, e.Instance.InputArea.AreaSize),
            OutputBytes = Math.Min(_options.IoOutputBytes, e.Instance.OutputArea.AreaSize),
        };
    }

    private InstanceInfo ToInfo(string id, Entry e)
    {
        int state = e.Instance.OperatingState;
        return new InstanceInfo
        {
            Id = id,
            Created = true,
            Powered = state != 1,
            Running = state == 5 || state == 6,
            Adopted = e.Adopted,
            ScanPeriodMs = e.ScanPeriodMs,
            VirtualTimeNs = e.VirtualTimeNs,
            ScanCount = e.ScanCount,
        };
    }


    // Live rig 2026-12-15: UpdateTagList() bất đồng bộ — TagInfos rỗng
    // khi đọc ngay sau lệnh, tag list chỉ đầy sau đó. Chờ poll tới khi
    // có tag (timeout rõ ràng, không trả 0 im lặng).
    private void RefreshTagList(Entry e)
    {
        e.Instance.UpdateTagList();
        int timeoutMs = Math.Max(0, _options.TagListTimeoutMs);
        int waited = 0;
        while (true)
        {
            e.TagTypes = e.Instance.TagInfos.ToDictionary(t => t.Name, t => t);
            e.TagNames = new HashSet<string>(e.TagTypes.Keys);
            if (e.TagNames.Count > 0)
            {
                e.TagListLoaded = true;
                return;
            }
            if (waited >= timeoutMs)
            {
                throw new BridgeError("BRG-E023",
                    "tag list của instance vẫn rỗng sau " + timeoutMs
                    + " ms chờ UpdateTagList — kiểm tra chương trình đã download vào instance chưa, "
                    + "CPU có đang RUN không, rồi gọi tags.update lại.");
            }
            Thread.Sleep(100);
            waited += 100;
        }
    }

    private string ResolveName(Entry e, string requested)
    {
        if (!e.TagListLoaded)
        {
            RefreshTagList(e);
        }
        string? resolved = PlcSimNames.Resolve(requested, e.TagNames);
        if (resolved == null)
        {
            throw new BridgeError("BRG-E013",
                "tag không tồn tại: " + requested + " (đã thử cả dạng bỏ ngoặc kép \""
                + PlcSimNames.StripQuotes(requested) + "\") — gọi tags.update nếu vừa download");
        }
        return resolved;
    }

    private object? ReadTag(Entry e, string requested, string? typeHint)
    {
        string name = ResolveName(e, requested);
        switch (typeHint)
        {
            case "Bool": return e.Instance.ReadBool(name);
            case "Real": return (double)e.Instance.ReadReal(name);
            case "String": return e.Instance.ReadString(name);
            case "Int":
                return (long)e.Instance.ReadInt16(name);
            case null:
            case "":
                // Không hint: theo PrimitiveDataType thật của tag.
                // Live 2026-12-15: đoán Int16 cho mọi tag → TypeMismatch (-29).
                return ReadByTagType(e, name, requested);
            default:
                throw new BridgeError("BRG-E014", "kiểu tag không hỗ trợ đọc: " + typeHint + " (" + requested + ")");
        }
    }


    // T-OQ-022: suy kiểu dùng CHUNG cho đọc/ghi/list từ cả
    // PrimitiveDataType lẫn DataType của STagInfo. Rig 2026-12-18: tag
    // String có PrimitiveDataType=Unspecified; đường ghi cũ chỉ xét
    // PrimitiveDataType nên BRG-E014 dù DataType có thể đã nói String.
    // Không đoán: cả hai trường không nói rõ kiểu → BRG-E014 kèm
    // nguyên văn hai trường + dump STagInfo (Detail) để probe một lượt.
    private static string EffectiveType(PlcSimTagInfo ti)
    {
        string prim = ti.PrimitiveType ?? "";
        if (prim.Length > 0 && prim != "Unspecified")
        {
            return prim;
        }
        return ti.DataType ?? "";
    }

    private static string InferSymType(PlcSimTagInfo? ti)
    {
        string t = (ti?.PrimitiveType ?? "") + "/" + (ti?.DataType ?? "");
        if (t.Contains("WString"))
        {
            return ""; // WString chưa chứng minh ReadString — không đoán.
        }
        if (t.Contains("Bool")) return "Bool";
        if (t.Contains("String")) return "String";
        if (t.Contains("Float") || t.Contains("Real")) return "Real";
        if (t.Contains("Int") || t.Contains("Word") || t.Contains("Byte")) return "Int";
        return "";
    }

    private static BridgeError UnsupportedTagType(string verb, PlcSimTagInfo? ti, string requested)
    {
        string detail = ti != null && !string.IsNullOrEmpty(ti.Detail)
            ? " STagInfo={" + ti.Detail + "}" : "";
        return new BridgeError("BRG-E014",
            "kiểu tag chưa hỗ trợ " + verb + ": PrimitiveDataType=" + (ti?.PrimitiveType ?? "")
            + " DataType=" + (ti?.DataType ?? "") + detail
            + " (" + requested + ") — gửi nguyên văn lỗi này để bổ sung mapping.");
    }

    private object? ReadByTagType(Entry e, string name, string requested)
    {
        e.TagTypes.TryGetValue(name, out PlcSimTagInfo? ti);
        string t = (ti?.PrimitiveType ?? "") + "/" + (ti?.DataType ?? "");
        switch (InferSymType(ti))
        {
            case "Bool": return e.Instance.ReadBool(name);
            case "Real": return (double)e.Instance.ReadReal(name);
            case "String": return e.Instance.ReadString(name);
            case "Int":
                if (t.Contains("Int32") || t.Contains("DInt") || t.Contains("UInt32") || t.Contains("DWord"))
                    return (long)e.Instance.ReadInt32(name);
                if (t.Contains("Word") || t.Contains("UInt16")) return (long)e.Instance.ReadUInt16(name);
                if (t.Contains("Byte")) return (long)e.Instance.ReadByte(name);
                return (long)e.Instance.ReadInt16(name);
            default:
                throw UnsupportedTagType("đọc", ti, requested);
        }
    }

    private void WriteTag(Entry e, SymValue w)
    {
        string name = ResolveName(e, w.Name);
        // tags.write VBP/1 không mang type: suy từ STagInfo thật
        // (cả PrimitiveDataType lẫn DataType — T-OQ-022).
        string type = w.Type;
        if (string.IsNullOrEmpty(type))
        {
            e.TagTypes.TryGetValue(name, out PlcSimTagInfo? ti);
            type = InferSymType(ti);
            if (type == "")
            {
                throw UnsupportedTagType("ghi", ti, w.Name);
            }
        }
        switch (type)
        {
            case "Bool":
                e.Instance.WriteBool(name, Convert.ToBoolean(w.Value));
                break;
            case "Real":
                e.Instance.WriteReal(name, Convert.ToSingle(w.Value));
                break;
            case "String":
                e.Instance.WriteString(name, Convert.ToString(w.Value) ?? "");
                break;
            case "Int":
                long v = Convert.ToInt64(w.Value);
                string prim = e.TagTypes.TryGetValue(name, out PlcSimTagInfo? ti2)
                    ? ti2.PrimitiveType + "/" + ti2.DataType : "";
                if (prim.Contains("Word") || prim.Contains("UInt16"))
                {
                    e.Instance.WriteUInt16(name, (ushort)v);
                }
                else if (prim.Contains("Byte"))
                {
                    e.Instance.WriteByte(name, (byte)v);
                }
                else if (prim.Contains("32") || v < short.MinValue || v > short.MaxValue)
                {
                    e.Instance.WriteInt32(name, (int)v);
                }
                else
                {
                    e.Instance.WriteInt16(name, (short)v);
                }
                break;
            default:
                throw new BridgeError("BRG-E014",
                    "kiểu tag không hỗ trợ ghi: \"" + w.Type + "\" (" + w.Name + ") — cần Bool/Int/Real/String");
        }
    }

    /// <summary>Một thread API chuyên trách; lệnh xếp hàng nối tiếp.</summary>
    private class ApiThread : IDisposable
    {
        private readonly BlockingCollection<Action> _queue = new BlockingCollection<Action>();
        private readonly Thread _thread;

        public ApiThread()
        {
            _thread = new Thread(Loop) { Name = "VCS-PlcSim-API", IsBackground = true };
            if (System.Runtime.InteropServices.RuntimeInformation.IsOSPlatform(
                    System.Runtime.InteropServices.OSPlatform.Windows))
            {
                _thread.SetApartmentState(ApartmentState.MTA);
            }
            _thread.Start();
        }

        private void Loop()
        {
            foreach (Action work in _queue.GetConsumingEnumerable())
            {
                work();
            }
        }

        public T Run<T>(Func<T> work)
        {
            T result = default!;
            Exception? error = null;
            using ManualResetEventSlim done = new ManualResetEventSlim(false);
            _queue.Add(() =>
            {
                try
                {
                    result = work();
                }
                catch (Exception ex)
                {
                    error = ex;
                }
                finally
                {
                    done.Set();
                }
            });
            done.Wait();
            if (error != null)
            {
                throw error;
            }
            return result;
        }

        public void Dispose()
        {
            _queue.CompleteAdding();
        }
    }
}
