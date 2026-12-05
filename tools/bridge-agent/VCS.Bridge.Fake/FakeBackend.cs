// Fake backend (M5 §5.5, P5.3): giả lập PLCSIM bằng bộ nhớ I/Q/M +
// script logic JSON. Không gọi API Siemens thật (D3 — PlcSim backend
// thuộc P5.4). Mọi lỗi ném BridgeError với mã BRG-* đúng catalog.
// BRG-E015 (tag list stale) có throw site thật ở đây: đọc/ghi tag đã bị
// xóa bởi download giả lập (ReplaceTags) → E015 cho tới khi tags.update.
using System.Text.Json;
using VCS.Bridge.Core;

namespace VCS.Bridge.Fake;

public class FakeBackend : IBackend
{
    public string BackendKind
    {
        get { return "fake"; }
    }

    public string AgentVersion
    {
        get { return "0.1.0"; }
    }

    public event EventHandler<BackendEventArgs>? BackendEvent;

    private readonly object _lock = new object();
    private readonly Dictionary<string, FakeInstance> _instances = new Dictionary<string, FakeInstance>();
    private FakeScript _script = FakeDefaultScript.Parse();
    private string _timeMode = "virtual";
    private double _scaleFactor = 1.0;
    private long _minCycleNs;

    public ManagerInfo GetInfo()
    {
        return new ManagerInfo
        {
            AgentVersion = AgentVersion,
            Backend = BackendKind,
            ApiVersion = "vbp/1",
        };
    }

    public IReadOnlyList<InstanceInfo> ListInstances()
    {
        lock (_lock)
        {
            List<InstanceInfo> list = new List<InstanceInfo>();
            foreach (FakeInstance inst in _instances.Values)
            {
                list.Add(inst.ToInstanceInfo());
            }
            return list;
        }
    }

    public InstanceInfo CreateInstance(string id, int scanPeriodMs)
    {
        lock (_lock)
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
            FakeInstance inst = new FakeInstance(id, scanPeriodMs, _script.Clone());
            _instances[id] = inst;
            return inst.ToInstanceInfo();
        }
    }

    public InstanceInfo AdoptInstance(string id)
    {
        lock (_lock)
        {
            FakeInstance inst = RequireInstance(id);
            inst.Adopted = true;
            return inst.ToInstanceInfo();
        }
    }

    public void DestroyInstance(string id)
    {
        lock (_lock)
        {
            FakeInstance inst = RequireInstance(id);
            if (inst.Adopted)
            {
                throw new BridgeError("BRG-E012", "instance đã adopt không thuộc sở hữu của agent: " + id);
            }
            _instances.Remove(id);
        }
    }

    public InstanceInfo GetInstanceState(string id)
    {
        lock (_lock)
        {
            return RequireInstance(id).ToInstanceInfo();
        }
    }

    public InstanceInfo PowerOn(string id)
    {
        lock (_lock)
        {
            FakeInstance inst = RequireInstance(id);
            inst.Powered = true;
            return inst.ToInstanceInfo();
        }
    }

    public InstanceInfo PowerOff(string id)
    {
        lock (_lock)
        {
            FakeInstance inst = RequireInstance(id);
            inst.Running = false;
            inst.Powered = false;
            return inst.ToInstanceInfo();
        }
    }

    public InstanceInfo Run(string id)
    {
        lock (_lock)
        {
            FakeInstance inst = RequireInstance(id);
            if (!inst.Powered)
            {
                throw new BridgeError("BRG-E011", "instance chưa power-on: " + id);
            }
            inst.Running = true;
            return inst.ToInstanceInfo();
        }
    }

    public InstanceInfo Stop(string id)
    {
        lock (_lock)
        {
            FakeInstance inst = RequireInstance(id);
            inst.Running = false;
            return inst.ToInstanceInfo();
        }
    }

    public InstanceInfo Reset(string id)
    {
        lock (_lock)
        {
            // Stop → PowerOff → cold reset → PowerOn → Run (kết thúc ở running).
            FakeInstance inst = RequireInstance(id);
            inst.Running = false;
            inst.Powered = false;
            inst.Reset();
            inst.Powered = true;
            inst.Running = true;
            return inst.ToInstanceInfo();
        }
    }

    public void SetTimeMode(string mode)
    {
        lock (_lock)
        {
            if (string.IsNullOrEmpty(mode))
            {
                throw new BridgeError("BRG-E001", "time.setMode cần mode (string)");
            }
            _timeMode = mode;
        }
    }

    public void SetScale(double factor)
    {
        lock (_lock)
        {
            if (!(factor > 0))
            {
                throw new BridgeError("BRG-E001", "time.setScale cần factor là số > 0");
            }
            _scaleFactor = factor;
        }
    }

    public void SetMinCycle(long nanoseconds)
    {
        lock (_lock)
        {
            if (nanoseconds < 0)
            {
                throw new BridgeError("BRG-E001", "time.setMinCycle: ns phải >= 0");
            }
            _minCycleNs = nanoseconds;
        }
    }

    public long GetSystemTimeNs()
    {
        lock (_lock)
        {
            long max = 0;
            foreach (FakeInstance inst in _instances.Values)
            {
                if (inst.ToInstanceInfo().VirtualTimeNs > max)
                {
                    max = inst.ToInstanceInfo().VirtualTimeNs;
                }
            }
            return max;
        }
    }

    public int UpdateTagList(string id)
    {
        lock (_lock)
        {
            FakeInstance inst = RequireInstance(id);
            inst.StaleTags.Clear();
            return inst.Script.Tags.Count;
        }
    }

    public IReadOnlyList<TagInfo> ListTags(string id)
    {
        lock (_lock)
        {
            FakeInstance inst = RequireInstance(id);
            List<TagInfo> list = new List<TagInfo>();
            foreach (FakeTagDef t in inst.Script.Tags)
            {
                list.Add(new TagInfo
                {
                    Name = t.Name,
                    Type = t.Type,
                    Address = t.Address != null ? t.Address.ToString() : "",
                });
            }
            return list;
        }
    }

    public Dictionary<string, object?> ReadTags(string id, IReadOnlyList<string> refs)
    {
        lock (_lock)
        {
            FakeInstance inst = RequireInstance(id);
            Dictionary<string, object?> result = new Dictionary<string, object?>();
            foreach (string r in refs)
            {
                result[r] = ReadTag(inst, r);
            }
            return result;
        }
    }

    public void WriteTags(string id, IReadOnlyList<SymValue> writes)
    {
        lock (_lock)
        {
            FakeInstance inst = RequireInstance(id);
            foreach (SymValue w in writes)
            {
                WriteTag(inst, w);
            }
        }
    }

    public object? MemRead(string id, string reference)
    {
        lock (_lock)
        {
            FakeInstance inst = RequireInstance(id);
            return ReadTag(inst, reference);
        }
    }

    public void MemWrite(string id, string reference, object? value)
    {
        lock (_lock)
        {
            FakeInstance inst = RequireInstance(id);
            WriteTag(inst, new SymValue { Name = reference, Type = "", Value = value });
        }
    }

    public IoLayout GetIoLayout(string id)
    {
        lock (_lock)
        {
            FakeInstance inst = RequireInstance(id);
            return new IoLayout
            {
                InputBytes = inst.Memory.Input.Length,
                OutputBytes = inst.Memory.Output.Length,
            };
        }
    }

    public IoExchangeResult ExchangeIo(string id, byte[] input)
    {
        lock (_lock)
        {
            FakeInstance inst = RequireInstance(id);
            if (input.Length > inst.Memory.Input.Length)
            {
                throw new BridgeError("BRG-E001", "ảnh input " + input.Length + " byte vượt kích thước vùng I " + inst.Memory.Input.Length);
            }
            for (int i = 0; i < input.Length; i++)
            {
                inst.Memory.Input[i] = input[i];
            }
            byte[] inEcho = new byte[inst.Memory.Input.Length];
            Array.Copy(inst.Memory.Input, inEcho, inEcho.Length);
            byte[] outImage = new byte[inst.Memory.Output.Length];
            Array.Copy(inst.Memory.Output, outImage, outImage.Length);
            return new IoExchangeResult { InputBytes = inEcho, OutputBytes = outImage };
        }
    }

    public StepResult Step(string id, int cycles, IReadOnlyList<SymValue> writes)
    {
        lock (_lock)
        {
            FakeInstance inst = RequireInstance(id);
            if (!inst.Running)
            {
                throw new BridgeError("BRG-E011", "instance chưa chạy: " + id);
            }
            if (cycles < 1)
            {
                throw new BridgeError("BRG-E001", "step cycles phải ≥ 1");
            }
            foreach (SymValue w in writes)
            {
                WriteTag(inst, w);
            }
            for (int i = 0; i < cycles; i++)
            {
                try
                {
                    inst.RunScan();
                }
                catch (InvalidOperationException ex)
                {
                    throw new BridgeError("BRG-E001", "lỗi logic script ở instance " + id + ": " + ex.Message);
                }
            }
            List<SymValue> reads = new List<SymValue>();
            foreach (SymValue w in writes)
            {
                object? value = ReadTag(inst, w.Name);
                string type = ResolveSymType(inst, w.Name, value);
                reads.Add(new SymValue { Name = w.Name, Type = type, Value = value });
            }
            return new StepResult
            {
                VirtualTimeNs = inst.ToInstanceInfo().VirtualTimeNs,
                Reads = reads,
            };
        }
    }

    // -- Hook cho test / vận hành -------------------------------------------

    /// <summary>
    /// Đặt script cho các instance tạo SAU đó (mặc định: chương trình latch).
    /// Script lỗi → ArgumentException (fail-loud lúc cấu hình, không lúc chạy).
    /// </summary>
    public void SetScript(FakeScript script)
    {
        lock (_lock)
        {
            _script = script ?? throw new ArgumentNullException(nameof(script));
        }
    }

    /// <summary>
    /// Giả lập download đổi tag list: tag cũ bị xóa khỏi danh sách → đọc/ghi
    /// chúng trả BRG-E015 cho tới khi tags.update; phát event tagListUpdated.
    /// (Hook test — không phải lệnh VBP; download thật chỉ có ở backend PlcSim.)
    /// </summary>
    public void ReplaceTags(string id, List<FakeTagDef> newTags)
    {
        lock (_lock)
        {
            FakeInstance inst = RequireInstance(id);
            HashSet<string> newNames = new HashSet<string>();
            foreach (FakeTagDef t in newTags)
            {
                newNames.Add(t.Name);
            }
            foreach (FakeTagDef t in inst.Script.Tags)
            {
                if (!newNames.Contains(t.Name))
                {
                    inst.StaleTags.Add(t.Name);
                }
            }
            inst.Script.Tags.Clear();
            inst.Script.Tags.AddRange(newTags);
            RaiseEvent("tagListUpdated", id, newTags.Count);
        }
    }

    // -- Nội bộ ---------------------------------------------------------------

    private FakeInstance RequireInstance(string id)
    {
        FakeInstance inst;
        if (!_instances.TryGetValue(id, out inst!))
        {
            throw new BridgeError("BRG-E012", "instance không tồn tại: " + id);
        }
        return inst;
    }

    /// <summary>Đọc một tag: stale → E015; không tồn tại → E013.</summary>
    private object? ReadTag(FakeInstance inst, string r)
    {
        if (inst.StaleTags.Contains(r))
        {
            throw new BridgeError("BRG-E015", "tag list đã cũ (stale): " + r + " — gọi tags.update để tải lại trước khi đọc/ghi tag");
        }
        FakeTagDef? tag = inst.Script.FindTag(r);
        try
        {
            if (tag != null)
            {
                return inst.ReadTagValue(tag);
            }
            return inst.ReadRef(r);
        }
        catch (ArgumentException)
        {
            throw new BridgeError("BRG-E013", "tag không tồn tại: " + r);
        }
    }

    /// <summary>
    /// Ghi một tag: stale → E015; không tồn tại → E013; sai kiểu → E014.
    /// SymValue.Type rỗng (ghi JSON) → suy kiểu từ giá trị runtime; có Type
    /// (ghi nhị phân step) → kiểm tra khớp với kiểu tag đã khai.
    /// </summary>
    private void WriteTag(FakeInstance inst, SymValue w)
    {
        if (inst.StaleTags.Contains(w.Name))
        {
            throw new BridgeError("BRG-E015", "tag list đã cũ (stale): " + w.Name + " — gọi tags.update để tải lại trước khi đọc/ghi tag");
        }
        FakeTagDef? tag = inst.Script.FindTag(w.Name);
        if (tag == null)
        {
            FakeAddress? addr;
            if (!FakeAddress.TryParse(w.Name, out addr))
            {
                throw new BridgeError("BRG-E013", "tag không tồn tại: " + w.Name);
            }
        }
        else if (!string.IsNullOrEmpty(w.Type) && w.Type != tag.Type)
        {
            throw new BridgeError("BRG-E014", "kiểu tag không khớp: " + w.Name + " là " + tag.Type + ", ghi " + w.Type);
        }
        try
        {
            inst.WriteRef(w.Name, w.Value);
        }
        catch (InvalidOperationException ex)
        {
            if (ex.Message.Contains("TAG-E001"))
            {
                throw new BridgeError("BRG-E014", "kiểu tag không khớp: " + w.Name);
            }
            throw new BridgeError("BRG-E001", ex.Message);
        }
        catch (ArgumentException)
        {
            throw new BridgeError("BRG-E013", "tag không tồn tại: " + w.Name);
        }
    }

    /// <summary>Kiểu sym cho giá trị đọc lại sau step: kiểu tag đã khai, hoặc suy từ giá trị.</summary>
    private static string ResolveSymType(FakeInstance inst, string name, object? value)
    {
        FakeTagDef? tag = inst.Script.FindTag(name);
        if (tag != null)
        {
            return tag.Type;
        }
        if (value is bool)
        {
            return "Bool";
        }
        if (value is string)
        {
            return "String";
        }
        if (value is double || value is float)
        {
            return "Real";
        }
        return "Int";
    }

    private void RaiseEvent(string name, string instanceId, int tagCount)
    {
        string json = "{\"instance\": " + JsonSerializer.Serialize(instanceId)
            + ", \"tagCount\": " + tagCount + "}";
        JsonElement data;
        using (JsonDocument doc = JsonDocument.Parse(json))
        {
            data = doc.RootElement.Clone();
        }
        BackendEvent?.Invoke(this, new BackendEventArgs { Event = name, Data = data });
    }
}
