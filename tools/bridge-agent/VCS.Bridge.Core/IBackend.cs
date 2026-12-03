// Giao diện backend của Bridge Agent (M5 §5.2): Fake (P5.3) và PlcSim (P5.4)
// cùng implement — AgentServer chỉ nói chuyện qua interface này, không biết
// backend nào đang chạy. Các phương thức ném BridgeError với mã BRG-*
// (không ném exception hệ thống trần ra wire).
using System.Text.Json;

namespace VCS.Bridge.Core;

/// <summary>Trạng thái một instance (khớp InstanceState phía TS).</summary>
public class InstanceInfo
{
    public string Id { get; set; } = "";
    public bool Created { get; set; }
    public bool Powered { get; set; }
    public bool Running { get; set; }
    public bool Adopted { get; set; }
    public int ScanPeriodMs { get; set; }
    public long VirtualTimeNs { get; set; }
    /// <summary>Số scan đã chạy (cho infoJson.scanCount).</summary>
    public long ScanCount { get; set; }
}

/// <summary>Một tag trong tagMap của instance (khớp TagInfo phía TS).</summary>
public class TagInfo
{
    public string Name { get; set; } = "";
    public string Type { get; set; } = "Bool";
    public string Address { get; set; } = "";
}

/// <summary>Thông tin manager (khớp ManagerInfo phía TS).</summary>
public class ManagerInfo
{
    public string AgentVersion { get; set; } = "";
    public string Backend { get; set; } = "";
    public string ApiVersion { get; set; } = "vbp/1";
    public string? PlcsimRuntimeVersion { get; set; }
}

/// <summary>Kích thước ảnh I/O của instance (khớp IoLayout phía TS).</summary>
public class IoLayout
{
    public int InputBytes { get; set; }
    public int OutputBytes { get; set; }
}

/// <summary>Kết quả io.exchange: ảnh input (echo) + ảnh output.</summary>
public class IoExchangeResult
{
    public byte[] InputBytes { get; set; } = Array.Empty<byte>();
    public byte[] OutputBytes { get; set; } = Array.Empty<byte>();
}

/// <summary>Kết quả step: virtual time sau scan + giá trị các sym đã ghi (đọc lại sau scan).</summary>
public class StepResult
{
    public long VirtualTimeNs { get; set; }
    public List<SymValue> Reads { get; set; } = new List<SymValue>();
}

/// <summary>Sự kiện backend phát ra (server gửi dạng event JSON 0x03 cho client).</summary>
public class BackendEventArgs : EventArgs
{
    public string Event { get; set; } = "";
    public JsonElement Data { get; set; }
}

public interface IBackend
{
    /// <summary>Tên backend: "fake" | "plcsim".</summary>
    string BackendKind { get; }

    /// <summary>Phiên bản agent (vd "0.1.0").</summary>
    string AgentVersion { get; }

    /// <summary>Sự kiện phát sinh từ backend (vd tagListUpdated sau download).</summary>
    event EventHandler<BackendEventArgs>? BackendEvent;

    ManagerInfo GetInfo();
    IReadOnlyList<InstanceInfo> ListInstances();
    InstanceInfo CreateInstance(string id, int scanPeriodMs);
    InstanceInfo AdoptInstance(string id);
    void DestroyInstance(string id);
    InstanceInfo GetInstanceState(string id);
    InstanceInfo PowerOn(string id);
    InstanceInfo PowerOff(string id);
    InstanceInfo Run(string id);
    InstanceInfo Stop(string id);
    InstanceInfo Reset(string id);

    void SetTimeMode(string mode);
    void SetScale(double factor);
    void SetMinCycle(long nanoseconds);
    long GetSystemTimeNs();

    int UpdateTagList(string id);
    IReadOnlyList<TagInfo> ListTags(string id);
    Dictionary<string, object?> ReadTags(string id, IReadOnlyList<string> refs);
    void WriteTags(string id, IReadOnlyList<SymValue> writes);
    object? MemRead(string id, string reference);
    void MemWrite(string id, string reference, object? value);
    IoLayout GetIoLayout(string id);
    IoExchangeResult ExchangeIo(string id, byte[] input);
    StepResult Step(string id, int cycles, IReadOnlyList<SymValue> writes);
}
