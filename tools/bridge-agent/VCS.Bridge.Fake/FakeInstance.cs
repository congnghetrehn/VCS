// Một Fake instance: bộ nhớ I/Q/M + tag + logic script + trạng thái lifecycle.
// Trạng thái: created (chưa power) / stopped (power, chưa run) / running —
// khớp FakeInstance.state phía TS (running → 'running'; powered → 'stopped';
// còn lại → 'created').
using VCS.Bridge.Core;

namespace VCS.Bridge.Fake;

public class FakeInstance
{
    public string Id { get; }
    public int ScanPeriodMs { get; }
    public FakeMemory Memory { get; }
    public FakeScript Script { get; }
    public bool Powered { get; set; }
    public bool Running { get; set; }
    public bool Adopted { get; set; }
    public long VirtualTimeNs { get; private set; }
    public long ScanCount { get; private set; }
    /// <summary>Tên tag đã bị xóa bởi lần download giả lập (đọc/ghi → BRG-E015).</summary>
    public HashSet<string> StaleTags { get; } = new HashSet<string>();
    /// <summary>Giá trị tag String (không nằm trong bộ nhớ I/Q/M).</summary>
    public Dictionary<string, string> StringValues { get; } = new Dictionary<string, string>();
    private readonly Dictionary<string, long> _timerElapsed = new Dictionary<string, long>();

    public FakeInstance(string id, int scanPeriodMs, FakeScript script)
    {
        Id = id;
        ScanPeriodMs = scanPeriodMs;
        Script = script;
        int inputBytes = 1;
        int outputBytes = 1;
        foreach (FakeTagDef tag in script.Tags)
        {
            if (tag.Address == null)
            {
                continue;
            }
            int end = tag.Address.ByteOffset + tag.Address.ByteSize;
            if (tag.Address.Area == FakeArea.Input && end > inputBytes)
            {
                inputBytes = end;
            }
            if (tag.Address.Area == FakeArea.Output && end > outputBytes)
            {
                outputBytes = end;
            }
        }
        Memory = new FakeMemory(inputBytes, outputBytes, 256);
    }

    /// <summary>Đọc giá trị một tag theo định nghĩa của nó (kiểu tag quyết định cách đọc).</summary>
    public object? ReadTagValue(FakeTagDef tag)
    {
        if (tag.Type == "String")
        {
            string s;
            if (StringValues.TryGetValue(tag.Name, out s!))
            {
                return s;
            }
            return "";
        }
        FakeAddress addr = tag.Address!;
        switch (tag.Type)
        {
            case "Bool": return Memory.ReadBit(addr);
            case "Int":
                if (addr.Size == FakeSize.Word)
                {
                    return (long)Memory.ReadInt16(addr);
                }
                return (long)Memory.ReadInt32(addr);
            case "Real": return (double)Memory.ReadFloat(addr);
            default: throw new InvalidOperationException("kiểu tag không hợp lệ: " + tag.Type);
        }
    }

    /// <summary>
    /// Ghi giá trị một tag (kiểm kiểu như SoftPlc.write: sai kiểu → InvalidOperationException
    /// với thông điệp chứa TAG-E001; backend ánh xạ thành BRG-E014).
    /// </summary>
    public void WriteTagValue(FakeTagDef tag, object? value)
    {
        if (tag.Type == "String")
        {
            if (!(value is string s))
            {
                throw new InvalidOperationException("TAG-E001: tag String " + tag.Name + " cần string");
            }
            StringValues[tag.Name] = s;
            return;
        }
        FakeAddress addr = tag.Address!;
        switch (tag.Type)
        {
            case "Bool":
                if (!(value is bool b))
                {
                    throw new InvalidOperationException("TAG-E001: tag Bool " + tag.Name + " cần bool");
                }
                Memory.WriteBit(addr, b);
                return;
            case "Int":
            {
                long v = RequireInteger(value, "tag Int " + tag.Name);
                if (addr.Size == FakeSize.Word)
                {
                    if (v < short.MinValue || v > short.MaxValue)
                    {
                        throw new InvalidOperationException("TAG-E001: tag Int " + tag.Name + " ngoài khoảng Int16: " + v);
                    }
                    Memory.WriteInt16(addr, (short)v);
                }
                else
                {
                    if (v < int.MinValue || v > int.MaxValue)
                    {
                        throw new InvalidOperationException("TAG-E001: tag Int " + tag.Name + " ngoài khoảng DInt: " + v);
                    }
                    Memory.WriteInt32(addr, (int)v);
                }
                return;
            }
            case "Real":
            {
                double d = RequireNumber(value, "tag Real " + tag.Name);
                Memory.WriteFloat(addr, (float)d);
                return;
            }
            default:
                throw new InvalidOperationException("kiểu tag không hợp lệ: " + tag.Type);
        }
    }

    /// <summary>Đọc theo ref: tên tag trước, rồi địa chỉ tuyệt đối.</summary>
    public object? ReadRef(string r)
    {
        FakeTagDef? tag = Script.FindTag(r);
        if (tag != null)
        {
            return ReadTagValue(tag);
        }
        FakeAddress addr = FakeAddress.Parse(r);
        switch (addr.Size)
        {
            case FakeSize.Bit: return Memory.ReadBit(addr);
            case FakeSize.Byte: return (long)Memory.ReadByte(addr);
            case FakeSize.Word: return (long)Memory.ReadInt16(addr);
            default: return (long)Memory.ReadInt32(addr);
        }
    }

    /// <summary>
    /// Ghi theo ref: tên tag trước, rồi địa chỉ tuyệt đối. Địa chỉ tuyệt đối
    /// suy kiểu từ dạng địa chỉ + kiểu runtime của giá trị: Bit → bool,
    /// Byte → số nguyên 0..255, Word → Int16, DWord → Int32 (số nguyên) hoặc
    /// Real (số thực không nguyên). Sai kiểu → InvalidOperationException TAG-E001.
    /// </summary>
    public void WriteRef(string r, object? value)
    {
        FakeTagDef? tag = Script.FindTag(r);
        if (tag != null)
        {
            WriteTagValue(tag, value);
            return;
        }
        FakeAddress addr = FakeAddress.Parse(r);
        switch (addr.Size)
        {
            case FakeSize.Bit:
                if (!(value is bool b))
                {
                    throw new InvalidOperationException("TAG-E001: địa chỉ bit " + r + " cần bool");
                }
                Memory.WriteBit(addr, b);
                return;
            case FakeSize.Byte:
            {
                long v = RequireInteger(value, "địa chỉ byte " + r);
                if (v < 0 || v > 255)
                {
                    throw new InvalidOperationException("TAG-E001: địa chỉ byte " + r + " ngoài khoảng 0..255: " + v);
                }
                Memory.WriteByte(addr, (byte)v);
                return;
            }
            case FakeSize.Word:
            {
                long v = RequireInteger(value, "địa chỉ word " + r);
                if (v < short.MinValue || v > short.MaxValue)
                {
                    throw new InvalidOperationException("TAG-E001: địa chỉ word " + r + " ngoài khoảng Int16: " + v);
                }
                Memory.WriteInt16(addr, (short)v);
                return;
            }
            default:
                if (value is double || value is float)
                {
                    double d = RequireNumber(value, "địa chỉ dword " + r);
                    Memory.WriteFloat(addr, (float)d);
                    return;
                }
                long iv = RequireInteger(value, "địa chỉ dword " + r);
                if (iv < int.MinValue || iv > int.MaxValue)
                {
                    throw new InvalidOperationException("TAG-E001: địa chỉ dword " + r + " ngoài khoảng DInt: " + iv);
                }
                Memory.WriteInt32(addr, (int)iv);
                return;
        }
    }

    public long GetTimerElapsed(string output)
    {
        long v;
        if (_timerElapsed.TryGetValue(output, out v))
        {
            return v;
        }
        return 0;
    }

    public void SetTimerElapsed(string output, long ms)
    {
        _timerElapsed[output] = ms;
    }

    /// <summary>Chạy một scan: các rule theo thứ tự; virtualTime += scanPeriodMs.</summary>
    public void RunScan()
    {
        foreach (FakeRule rule in Script.Rules)
        {
            rule.Execute(this, ScanPeriodMs);
        }
        VirtualTimeNs += (long)ScanPeriodMs * 1000000L;
        ScanCount++;
    }

    /// <summary>Cold reset: xóa bộ nhớ, virtualTime/scanCount/timer/String về 0/rỗng.</summary>
    public void Reset()
    {
        Memory.Reset();
        VirtualTimeNs = 0;
        ScanCount = 0;
        StringValues.Clear();
        _timerElapsed.Clear();
    }

    /// <summary>infoJson.state: running / stopped / created (khớp fake TS).</summary>
    public string State
    {
        get
        {
            if (Running)
            {
                return "running";
            }
            if (Powered)
            {
                return "stopped";
            }
            return "created";
        }
    }

    public InstanceInfo ToInstanceInfo()
    {
        return new InstanceInfo
        {
            Id = Id,
            Created = true,
            Powered = Powered,
            Running = Running,
            Adopted = Adopted,
            ScanPeriodMs = ScanPeriodMs,
            VirtualTimeNs = VirtualTimeNs,
            ScanCount = ScanCount,
        };
    }

    private static long RequireInteger(object? value, string what)
    {
        if (value is long l)
        {
            return l;
        }
        if (value is int i)
        {
            return i;
        }
        if (value is double d)
        {
            if (d % 1 == 0 && d >= int.MinValue && d <= int.MaxValue)
            {
                return (long)d;
            }
        }
        throw new InvalidOperationException("TAG-E001: " + what + " cần số nguyên");
    }

    private static double RequireNumber(object? value, string what)
    {
        if (value is double d)
        {
            return d;
        }
        if (value is float f)
        {
            return f;
        }
        if (value is long l)
        {
            return l;
        }
        if (value is int i)
        {
            return i;
        }
        throw new InvalidOperationException("TAG-E001: " + what + " cần số");
    }
}
