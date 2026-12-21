// Handle instance PLCSIM qua reflection (P5.4). Required member theo
// F-006/F-010/F-011; candidate typed R/W + Stop/PowerOff/ScaleFactor/
// min-cycle/SystemTime bind thử theo tên pattern của manual V6.0
// (docs/test/T-002/v5/README.md) — thiếu → BRG-E020, không đoán thêm.
using System.Linq;
using System.Reflection;
using VCS.Bridge.Core;

namespace VCS.Bridge.PlcSim;

internal class ReflectionInstance : IPlcSimInstance
{
    private readonly object _inst;
    private readonly Type _type;
    private readonly Dictionary<string, MethodInfo?> _methods = new Dictionary<string, MethodInfo?>();
    private readonly Dictionary<string, PropertyInfo?> _props = new Dictionary<string, PropertyInfo?>();

    public ReflectionInstance(Assembly asm, object instance, List<string> report)
    {
        _inst = instance;
        _type = instance.GetType();
        // Required (F-006): thiếu là BRG-E020 ngay khi attach.
        foreach (string name in new[]
        {
            "PowerOn", "Run", "UpdateTagList", "ReadInt16",
            "RunToNextSyncPoint", "RegisterOnSyncPointReachedEvent",
            "WaitForOnSyncPointReachedEvent",
        })
        {
            if (FindMethod(name) == null)
            {
                report.Add("[BIND] IInstance." + name + ": THIẾU (required)");
                throw PlcSimErrors.MissingMember("IInstance." + name,
                    "Member bắt buộc đã chứng minh API 8.0 (F-006/F-011); kiểm tra plcsimApiVersion, gửi log --probe.");
            }
            report.Add("[BIND] IInstance." + name + ": OK");
        }
        foreach (string name in new[] { "Name", "OperatingState", "OperatingMode", "InputArea", "OutputArea", "TagInfos" })
        {
            if (FindProperty(name) == null)
            {
                report.Add("[BIND] IInstance." + name + ": THIẾU (required)");
                throw PlcSimErrors.MissingMember("IInstance." + name,
                    "Property bắt buộc đã chứng minh API 8.0; kiểm tra plcsimApiVersion, gửi log --probe.");
            }
            report.Add("[BIND] IInstance." + name + ": OK");
        }
    }

    private MethodInfo? FindMethod(string name)
    {
        if (_methods.TryGetValue(name, out MethodInfo? cached))
        {
            return cached;
        }
        MethodInfo? found = null;
        foreach (MethodInfo m in _type.GetMethods(BindingFlags.Public | BindingFlags.Instance))
        {
            if (m.Name == name)
            {
                // Ưu tiên overload nhiều tham số nhất đã chứng minh (vd PowerOn(UInt32)).
                if (found == null || m.GetParameters().Length > found.GetParameters().Length)
                {
                    found = m;
                }
            }
        }
        _methods[name] = found;
        return found;
    }

    private PropertyInfo? FindProperty(string name)
    {
        if (_props.TryGetValue(name, out PropertyInfo? cached))
        {
            return cached;
        }
        PropertyInfo? p = _type.GetProperty(name, BindingFlags.Public | BindingFlags.Instance);
        _props[name] = p;
        return p;
    }

    private object? Call(string name, params object[] args)
    {
        MethodInfo? m = FindMethod(name);
        if (m == null)
        {
            throw PlcSimErrors.MissingMember("IInstance." + name,
                "Chưa chứng minh trên rig; gửi log --probe để chốt tên member thật.");
        }
        // Live 2026-12-15: UpdateTagList có 4 overload; bind overload
        // nhiều tham số nhất rồi truyền null khiến lệnh không làm gì,
        // tag list rỗng mãi. Ưu tiên overload khớp đúng số args; thiếu
        // args thì điền giá trị mặc định theo kiểu, không truyền null
        // cho value type/enum.
        MethodInfo chosen = m;
        foreach (MethodInfo cand in _type.GetMethods(BindingFlags.Public | BindingFlags.Instance))
        {
            if (cand.Name == name && cand.GetParameters().Length == args.Length)
            {
                chosen = cand;
                break;
            }
        }
        ParameterInfo[] pars = chosen.GetParameters();
        object[] callArgs = new object[pars.Length];
        for (int i = 0; i < pars.Length; i++)
        {
            callArgs[i] = i < args.Length
                ? args[i]
                : (pars[i].ParameterType.IsValueType
                    ? Activator.CreateInstance(pars[i].ParameterType)!
                    : null!);
        }
        m = chosen;
        try
        {
            return m.Invoke(_inst, callArgs);
        }
        catch (TargetInvocationException ex)
        {
            throw ReflectionPlcSimApi.MapInvocation(ex, name + "(" + Name + ")");
        }
    }

    private object? GetProp(string name)
    {
        PropertyInfo? p = FindProperty(name);
        if (p == null)
        {
            throw PlcSimErrors.MissingMember("IInstance." + name,
                "Chưa chứng minh trên rig; gửi log --probe để chốt tên member thật.");
        }
        try
        {
            return p.GetValue(_inst);
        }
        catch (TargetInvocationException ex)
        {
            throw ReflectionPlcSimApi.MapInvocation(ex, name + "(" + Name + ")");
        }
    }

    public string Name => Convert.ToString(GetProp("Name")) ?? "";
    public int OperatingState => Convert.ToInt32(GetProp("OperatingState"));
    public int OperatingMode
    {
        get => Convert.ToInt32(GetProp("OperatingMode"));
        set
        {
            PropertyInfo? p = FindProperty("OperatingMode");
            if (p == null || !p.CanWrite)
            {
                throw PlcSimErrors.MissingMember("IInstance.OperatingMode (set)",
                    "Không đặt được chế độ thời gian; gửi log --probe.");
            }
            Type enumType = p.PropertyType;
            object enumValue = enumType.IsEnum ? Enum.ToObject(enumType, value) : value;
            try
            {
                p.SetValue(_inst, enumValue);
            }
            catch (TargetInvocationException ex)
            {
                throw ReflectionPlcSimApi.MapInvocation(ex, "OperatingMode=" + value);
            }
        }
    }

    public int PowerOn(uint timeoutMs)
    {
        object? r = Call("PowerOn", timeoutMs);
        return r == null ? 0 : Convert.ToInt32(r);
    }

    public void Run(uint timeoutMs)
    {
        object? r = Call("Run", timeoutMs);
        if (r != null)
        {
            PlcSimErrors.CheckRuntimeError(Convert.ToInt32(r), "Run(" + Name + ")");
        }
    }

    // F-023: Stop(UInt32)/PowerOff(UInt32) có thật trên API 8.0.
    public void Stop() => Call("Stop", 60000u);
    public void PowerOff() => Call("PowerOff", 60000u);

    public void UpdateTagList() => Call("UpdateTagList");

    public IReadOnlyList<PlcSimTagInfo> TagInfos
    {
        get
        {
            object? raw = GetProp("TagInfos");
            List<PlcSimTagInfo> infos = new List<PlcSimTagInfo>();
            if (raw is System.Collections.IEnumerable items)
            {
                foreach (object item in items)
                {
                    Type t = item.GetType();
                    object? Field(string n) =>
                        t.GetProperty(n)?.GetValue(item) ?? t.GetField(n)?.GetValue(item);
                    object? n = Field("Name");
                    if (n != null)
                    {
                        string prim = Convert.ToString(Field("PrimitiveDataType")) ?? "";
                        infos.Add(new PlcSimTagInfo
                        {
                            Name = Convert.ToString(n) ?? "",
                            PrimitiveType = prim,
                            DataType = Convert.ToString(Field("DataType")) ?? "",
                            // T-OQ-022: PrimitiveDataType Unspecified (tag
                            // String rig 2026-12-18) → dump nguyên văn mọi
                            // member STagInfo để một lượt rig trả đủ bằng
                            // chứng mapping, không đoán tên trường.
                            Detail = prim.Length == 0 || prim == "Unspecified"
                                ? DumpMembers(t, item) : "",
                        });
                    }
                }
            }
            return infos;
        }
    }

    private static string DumpMembers(Type t, object item)
    {
        List<string> parts = new List<string>();
        foreach (PropertyInfo prop in t.GetProperties(BindingFlags.Public | BindingFlags.Instance))
        {
            if (prop.GetIndexParameters().Length > 0) continue;
            try { parts.Add(prop.Name + "=" + Convert.ToString(prop.GetValue(item))); }
            catch (Exception ex) { parts.Add(prop.Name + "=<" + ex.GetType().Name + ">"); }
        }
        foreach (FieldInfo f in t.GetFields(BindingFlags.Public | BindingFlags.Instance))
        {
            try { parts.Add(f.Name + "=" + Convert.ToString(f.GetValue(item))); }
            catch (Exception ex) { parts.Add(f.Name + "=<" + ex.GetType().Name + ">"); }
        }
        string dump = string.Join("; ", parts);
        return dump.Length > 500 ? dump.Substring(0, 500) : dump;
    }

    public IReadOnlyList<string> TagNames =>
        TagInfos.Select(t => t.Name).ToList();

    public short ReadInt16(string name) => Convert.ToInt16(Call("ReadInt16", name));
    // F-023: typed R/W có thật; Real là ReadFloat/WriteFloat.
    public bool ReadBool(string name) => Convert.ToBoolean(Call("ReadBool", name));
    public int ReadInt32(string name) => Convert.ToInt32(Call("ReadInt32", name));
    public float ReadReal(string name) => Convert.ToSingle(Call("ReadFloat", name)); // F-023: tên thật ReadFloat
    public string ReadString(string name) => Convert.ToString(Call("ReadString", name)) ?? "";
    public void WriteBool(string name, bool value) => Call("WriteBool", name, value);
    public void WriteInt16(string name, short value) => Call("WriteInt16", name, value);
    // Live 2026-12-16 E11: Word phai WriteUInt16, WriteInt16 -> TypeMismatch -29.
    public void WriteUInt16(string name, ushort value) => Call("WriteUInt16", name, value);
    public void WriteByte(string name, byte value) => Call("WriteByte", name, value);
    public ushort ReadUInt16(string name) => Convert.ToUInt16(Call("ReadUInt16", name));
    public byte ReadByte(string name) => Convert.ToByte(Call("ReadByte", name));
    public void WriteInt32(string name, int value) => Call("WriteInt32", name, value);
    public void WriteReal(string name, float value) => Call("WriteFloat", name, value); // F-023
    public void WriteString(string name, string value) => Call("WriteString", name, value);

    public IPlcSimIoArea InputArea => new ReflectionIoArea(GetProp("InputArea")!, "InputArea");
    public IPlcSimIoArea OutputArea => new ReflectionIoArea(GetProp("OutputArea")!, "OutputArea");

    public void RegisterSyncPointEvent() => Call("RegisterOnSyncPointReachedEvent");

    public bool WaitSyncPoint(uint timeoutMs)
    {
        object? r = Call("WaitForOnSyncPointReachedEvent", timeoutMs);
        if (r == null)
        {
            return true;
        }
        // Trả về SOnSyncPointReachedResult (struct, F-023): đọc field
        // kiểu ERuntimeErrorCode nếu có; không đọc được thì coi như đã
        // tới sync point (hàm chờ đã trả về). Cấu trúc struct chờ dump
        // --probe vòng sau xác nhận.
        foreach (FieldInfo f in r.GetType().GetFields())
        {
            if (f.FieldType.Name.Contains("RuntimeErrorCode"))
            {
                return Convert.ToInt32(f.GetValue(r)) == 0;
            }
        }
        return true;
    }

    public void RunToNextSyncPoint() => Call("RunToNextSyncPoint");

    // F-023: ScaleFactor Double, OverwrittenMinimalCycleTime_ns Int64.
    public void SetScaleFactor(double factor)
    {
        PropertyInfo? p = FindProperty("ScaleFactor");
        if (p == null || !p.CanWrite)
        {
            throw PlcSimErrors.MissingMember("IInstance.ScaleFactor",
                "Chế độ scaled chưa dùng được; gửi log --probe để chốt member thật.");
        }
        p.SetValue(_inst, Convert.ChangeType(factor, p.PropertyType));
    }

    public void SetMinCycleNs(long nanoseconds)
    {
        PropertyInfo? p = FindProperty("OverwrittenMinimalCycleTime_ns");
        if (p == null || !p.CanWrite)
        {
            throw PlcSimErrors.MissingMember("IInstance.OverwrittenMinimalCycleTime_ns",
                "Đặt chu kỳ tối thiểu chưa dùng được; gửi log --probe để chốt member thật.");
        }
        p.SetValue(_inst, Convert.ChangeType(nanoseconds, p.PropertyType));
    }

    public long GetSystemTimeNs()
    {
        PropertyInfo? p = FindProperty("SystemTime");
        if (p == null)
        {
            throw PlcSimErrors.MissingMember("IInstance.SystemTime",
                "Thời gian ảo hệ thống chưa đọc được; backend dùng tích lũy cycles×scanPeriod.");
        }
        object? v = p.GetValue(_inst);
        // F-023: SystemTime là DateTime, không phải số nguyên ns.
        if (v is DateTime dt)
        {
            return dt.Ticks * 100L;
        }
        return Convert.ToInt64(v);
    }

    /// <summary>Hủy đăng ký instance (F-023: IInstance.UnregisterInstance()).</summary>
    public void Unregister() => Call("UnregisterInstance");

    public void Dispose()
    {
        if (_inst is IDisposable d)
        {
            d.Dispose();
        }
    }
}

internal class ReflectionIoArea : IPlcSimIoArea
{
    private readonly object _area;
    private readonly string _label;
    private readonly MethodInfo? _readBytes;
    private readonly MethodInfo? _writeBytes;
    private readonly int _areaSize;

    public ReflectionIoArea(object area, string label)
    {
        _area = area;
        _label = label;
        Type t = area.GetType();
        foreach (MethodInfo m in t.GetMethods(BindingFlags.Public | BindingFlags.Instance))
        {
            if (m.Name == "ReadBytes" && m.GetParameters().Length == 2)
            {
                _readBytes = m;
            }
            if (m.Name == "WriteBytes" && m.GetParameters().Length == 2)
            {
                _writeBytes = m;
            }
        }
        if (_readBytes == null || _writeBytes == null)
        {
            throw PlcSimErrors.MissingMember("IIOArea.ReadBytes/WriteBytes (" + label + ")",
                "Bulk I/O đã chứng minh F-010; kiểm tra plcsimApiVersion, gửi log --probe.");
        }
        PropertyInfo? size = t.GetProperty("AreaSize");
        _areaSize = size != null ? Convert.ToInt32(size.GetValue(area)) : 32768;
    }

    public int AreaSize => _areaSize;

    public byte[] ReadBytes(int offset, int count)
    {
        try
        {
            object? r = _readBytes!.Invoke(_area, new object[] { (uint)offset, (uint)count });
            return r as byte[] ?? Array.Empty<byte>();
        }
        catch (TargetInvocationException ex)
        {
            throw ReflectionPlcSimApi.MapInvocation(ex, _label + ".ReadBytes");
        }
    }

    public void WriteBytes(int offset, byte[] data)
    {
        try
        {
            _writeBytes!.Invoke(_area, new object[] { (uint)offset, data });
        }
        catch (TargetInvocationException ex)
        {
            throw ReflectionPlcSimApi.MapInvocation(ex, _label + ".WriteBytes");
        }
    }
}
