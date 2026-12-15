// Bind API PLCSIM Advanced bằng reflection lúc chạy (P5.4 mục 3):
// không reference DLL Siemens lúc build — CI build được như tia-export.
// Required = member đã chứng minh (docs/facts/plcsim-api-v8.md);
// optional/candidate = chưa chứng minh, bind thử theo danh sách cố định
// kèm VERIFY(P5.4-live); thiếu → lệnh tương ứng BRG-E020 nêu tên member.
// --probe in báo cáo bind + dump member để thu bằng chứng trên rig.
using System.Reflection;
using System.Runtime.InteropServices;
using VCS.Bridge.Core;

namespace VCS.Bridge.PlcSim;

public class ReflectionPlcSimApi : IPlcSimApi
{
    private const string Ns = "Siemens.Simatic.Simulation.Runtime";
    private readonly Assembly _asm;
    private readonly Type _mgrType;
    private readonly List<string> _report = new List<string>();
    private readonly MethodInfo _createInterface;
    private readonly PropertyInfo _registeredInfo;
    private readonly PropertyInfo? _versionProp;
    private readonly MethodInfo? _createCandidate;
    private readonly MethodInfo? _destroyCandidate;
    private bool _requiredOk = true;

    public string RuntimeVersion { get; private set; } = "unknown";
    public bool RequiredMembersOk => _requiredOk;

    /// <summary>
    /// Nạp DLL từ đường dẫn đã resolve. Chỉ hợp lệ trên .NET Framework
    /// (net48 x64) — DLL Siemens là assembly .NET Framework (F-003).
    /// </summary>
    public ReflectionPlcSimApi(string dllPath, BridgeLogger? log = null)
    {
        if (!RuntimeInformation.FrameworkDescription.StartsWith(".NET Framework", StringComparison.Ordinal))
        {
            throw new BridgeError("BRG-E020",
                "Backend plcsim cần bản net48 x64 (DLL API PLCSIM là assembly .NET Framework); "
                + "bản đang chạy: " + RuntimeInformation.FrameworkDescription
                + ". Chạy VCS.Bridge.Agent.exe trong thư mục net48.");
        }
        try
        {
            _asm = Assembly.LoadFile(dllPath);
        }
        catch (Exception ex)
        {
            throw new BridgeError("BRG-E020",
                "Không nạp được DLL API PLCSIM " + dllPath + ": " + ex.GetType().Name + ": " + ex.Message);
        }
        _report.Add("[BIND] assembly: " + _asm.FullName + " (" + dllPath + ")");
        log?.Info(_report[_report.Count - 1]);

        _mgrType = _asm.GetType(Ns + ".SimulationRuntimeManager")
            ?? throw Missing("SimulationRuntimeManager (type)");
        _createInterface = RequiredStatic("CreateInterface", typeof(string));
        _registeredInfo = RequiredStaticProperty("RegisteredInstanceInfo");
        _versionProp = OptionalStaticProperty("Version");
        if (_versionProp != null)
        {
            object? v = _versionProp.GetValue(null);
            RuntimeVersion = v is int iv ? FormatVersion(iv) : Convert.ToString(v) ?? "unknown";
            _report.Add("[BIND] SimulationRuntimeManager.Version = " + v + " (" + RuntimeVersion + ")");
        }
        // Candidate create/destroy — VERIFY(P5.4-live): tên chưa chứng minh,
        // --probe dump member manager để chốt; thiếu → BRG-E020 khi gọi.
        _createCandidate = OptionalStatic("CreateInstance", typeof(string))
            ?? OptionalStatic("RegisterInstance", typeof(string));
        _destroyCandidate = OptionalStatic("UnregisterInstance", typeof(string))
            ?? OptionalStatic("DestroyInstance", typeof(string));
        foreach (string line in _report)
        {
            log?.Info(line);
        }
    }

    private static string FormatVersion(int v)
    {
        // 524288 = 8.0.0.0 (F-004): mỗi byte một thành phần, cao → thấp.
        return ((v >> 24) & 0xFF) + "." + ((v >> 16) & 0xFF) + "." + ((v >> 8) & 0xFF) + "." + (v & 0xFF);
    }

    private BridgeError Missing(string member)
    {
        _requiredOk = false;
        return PlcSimErrors.MissingMember(member,
            "Member bắt buộc đã chứng minh ở API 8.0 (docs/facts/plcsim-api-v8.md) mà không bind được — "
            + "kiểm tra plcsimApiVersion/bản net48, chạy --probe gửi log.");
    }

    private MethodInfo RequiredStatic(string name, params Type[] args)
    {
        MethodInfo? m = _mgrType.GetMethod(name, BindingFlags.Public | BindingFlags.Static, null, args, null);
        _report.Add("[BIND] " + (_mgrType.Name + "." + name) + ": " + (m != null ? "OK" : "THIẾU (required)"));
        return m ?? throw Missing(_mgrType.Name + "." + name);
    }

    private PropertyInfo RequiredStaticProperty(string name)
    {
        PropertyInfo? p = _mgrType.GetProperty(name, BindingFlags.Public | BindingFlags.Static);
        _report.Add("[BIND] " + (_mgrType.Name + "." + name) + ": " + (p != null ? "OK" : "THIẾU (required)"));
        return p ?? throw Missing(_mgrType.Name + "." + name);
    }

    private MethodInfo? OptionalStatic(string name, params Type[] args)
    {
        MethodInfo? m = _mgrType.GetMethod(name, BindingFlags.Public | BindingFlags.Static, null, args, null);
        _report.Add("[BIND] " + (_mgrType.Name + "." + name) + ": " + (m != null ? "OK (candidate)" : "thiếu (candidate, VERIFY P5.4-live)"));
        return m;
    }

    private PropertyInfo? OptionalStaticProperty(string name)
    {
        PropertyInfo? p = _mgrType.GetProperty(name, BindingFlags.Public | BindingFlags.Static);
        _report.Add("[BIND] " + (_mgrType.Name + "." + name) + ": " + (p != null ? "OK" : "thiếu (optional)"));
        return p;
    }

    public IReadOnlyList<PlcSimRegisteredInstance> ListRegistered()
    {
        object? raw = _registeredInfo.GetValue(null);
        List<PlcSimRegisteredInstance> result = new List<PlcSimRegisteredInstance>();
        if (raw is System.Collections.IEnumerable items)
        {
            foreach (object item in items)
            {
                Type t = item.GetType();
                string name = Convert.ToString(GetMemberValue(t, item, "Name")) ?? "";
                int id = Convert.ToInt32(GetMemberValue(t, item, "ID") ?? 0);
                result.Add(new PlcSimRegisteredInstance { Name = name, Id = id });
            }
        }
        return result;
    }

    private static object? GetMemberValue(Type t, object obj, string name)
    {
        PropertyInfo? p = t.GetProperty(name);
        if (p != null)
        {
            return p.GetValue(obj);
        }
        FieldInfo? f = t.GetField(name);
        return f?.GetValue(obj);
    }

    public IPlcSimInstance Attach(string name)
    {
        object? inst;
        try
        {
            inst = _createInterface.Invoke(null, new object[] { name });
        }
        catch (TargetInvocationException ex)
        {
            throw MapInvocation(ex, "CreateInterface(" + name + ")");
        }
        if (inst == null)
        {
            throw new BridgeError("BRG-E012", "instance không tồn tại: " + name);
        }
        return new ReflectionInstance(_asm, inst, _report);
    }

    public IPlcSimInstance Create(string name)
    {
        if (_createCandidate == null)
        {
            throw PlcSimErrors.MissingMember("SimulationRuntimeManager.CreateInstance/RegisterInstance",
                "Tạo instance bằng PLCSIM Control Panel/TIA rồi instance.adopt; gửi log --probe để chốt tên member thật.");
        }
        object? inst;
        try
        {
            inst = _createCandidate.Invoke(null, new object[] { name });
        }
        catch (TargetInvocationException ex)
        {
            throw MapInvocation(ex, _createCandidate.Name + "(" + name + ")");
        }
        if (inst == null)
        {
            throw new BridgeError("BRG-E001", "tạo instance trả null: " + name);
        }
        // Candidate có thể trả mã lỗi thay vì instance — kiểm dạng trả về.
        if (inst is int code)
        {
            PlcSimErrors.CheckRuntimeError(code, _createCandidate.Name + "(" + name + ")");
            return Attach(name);
        }
        return new ReflectionInstance(_asm, inst, _report);
    }

    public void Destroy(IPlcSimInstance instance)
    {
        if (_destroyCandidate == null)
        {
            throw PlcSimErrors.MissingMember("SimulationRuntimeManager.UnregisterInstance/DestroyInstance",
                "Hủy instance bằng PLCSIM Control Panel; gửi log --probe để chốt tên member thật.");
        }
        try
        {
            object? r = _destroyCandidate.Invoke(null, new object[] { instance.Name });
            if (r is int code)
            {
                PlcSimErrors.CheckRuntimeError(code, _destroyCandidate.Name + "(" + instance.Name + ")");
            }
        }
        catch (TargetInvocationException ex)
        {
            throw MapInvocation(ex, _destroyCandidate.Name + "(" + instance.Name + ")");
        }
    }

    internal static BridgeError MapInvocation(TargetInvocationException ex, string operation)
    {
        Exception inner = ex.InnerException ?? ex;
        string msg = inner.Message;
        // Mã SREC trong message (spec §5.6) → map qua Core.
        foreach (string srec in new[]
        {
            "SREC_TIMEOUT", "SREC_INSTANCE_NOT_RUNNING", "SREC_DOES_NOT_EXIST",
            "SREC_TYPE_MISMATCH", "SREC_NOT_UP_TO_DATE",
        })
        {
            if (msg.Contains(srec))
            {
                return new BridgeError(BridgeErrorMapper.MapPlcSimRuntimeError(srec),
                    operation + ": " + msg);
            }
        }
        if (msg.Contains("LimitReached") || msg.Contains("license") || msg.Contains("License"))
        {
            return new BridgeError("BRG-E021", operation + ": " + msg);
        }
        if (inner is UnauthorizedAccessException || msg.Contains("PlcSimUsers"))
        {
            return new BridgeError("BRG-E022", operation + ": " + msg);
        }
        return new BridgeError("BRG-E001", operation + ": " + inner.GetType().Name + ": " + msg);
    }

    public IReadOnlyList<string> ProbeReport()
    {
        List<string> lines = new List<string>(_report);
        lines.Add("[PROBE] --- dump member public (bằng chứng chốt candidate) ---");
        foreach (string typeName in new[]
        {
            "SimulationRuntimeManager", "IInstance", "IIOArea", "STagInfo",
            "SInstanceInfo", "EOperatingMode", "EOperatingState", "ERuntimeErrorCode",
        })
        {
            Type? t = _asm.GetType(Ns + "." + typeName);
            if (t == null)
            {
                lines.Add("[PROBE] type " + typeName + ": KHÔNG CÓ");
                continue;
            }
            lines.Add("[PROBE] type " + t.FullName + (t.IsEnum ? " (enum)" : ""));
            if (t.IsEnum)
            {
                foreach (string n in Enum.GetNames(t))
                {
                    lines.Add("[PROBE]   " + n + " = " + Convert.ToInt32(Enum.Parse(t, n)));
                }
                continue;
            }
            foreach (MemberInfo m in t.GetMembers(BindingFlags.Public | BindingFlags.Instance | BindingFlags.Static | BindingFlags.DeclaredOnly))
            {
                lines.Add("[PROBE]   " + m.MemberType + " " + m);
            }
        }
        return lines;
    }
}
