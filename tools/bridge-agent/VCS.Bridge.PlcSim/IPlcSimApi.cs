// Seam nội bộ tới API PLCSIM Advanced (P5.4): PlcSimBackend chứa logic
// trên seam này; ReflectionPlcSimApi là lớp mỏng duy nhất chạm Siemens.
// Member đã chứng minh: docs/facts/plcsim-api-v8.md F-001…F-016.
// Member candidate (chưa chứng minh) ném BridgeError BRG-E020 nêu tên
// member — không đoán API (plan P5.4 mục 3, tier C câu 2 = A).
using VCS.Bridge.Core;

namespace VCS.Bridge.PlcSim;

/// <summary>Một instance đã đăng ký trong Runtime Manager.</summary>
public class PlcSimRegisteredInstance
{
    public string Name { get; set; } = "";
    public int Id { get; set; }
}

/// <summary>Vùng I/O của instance (IIOArea, F-010).</summary>
public interface IPlcSimIoArea
{
    int AreaSize { get; }
    byte[] ReadBytes(int offset, int count);
    void WriteBytes(int offset, byte[] data);
}

/// <summary>Handle một instance PLCSIM (IInstance).</summary>
public interface IPlcSimInstance : IDisposable
{
    string Name { get; }
    /// <summary>EOperatingState dạng số: Off=1, Stop=3, Run=5, Freeze=6 (F-007).</summary>
    int OperatingState { get; }
    /// <summary>EOperatingMode dạng số: Default=0, SingleStep_C=1, SingleStep_CT=2 (probe rig 2026-12-18).</summary>
    int OperatingMode { get; set; }

    /// <summary>PowerOn(timeout) → ERuntimeErrorCode dạng số (F-006).</summary>
    int PowerOn(uint timeoutMs);
    void Run(uint timeoutMs);
    // Candidate chưa chứng minh — thiếu member → BRG-E020.
    void Stop();
    void PowerOff();

    void UpdateTagList();
    IReadOnlyList<string> TagNames { get; }
    /// <summary>Tag kèm tên kiểu nguyên thủy từ STagInfo (PrimitiveDataType/DataType dạng chuỗi).</summary>
    IReadOnlyList<PlcSimTagInfo> TagInfos { get; }
    short ReadInt16(string name);
    // Candidate typed tag R/W — chỉ ReadInt16 đã chứng minh (F-006).
    bool ReadBool(string name);
    int ReadInt32(string name);
    float ReadReal(string name);
    string ReadString(string name);
    void WriteBool(string name, bool value);
    void WriteInt16(string name, short value);
    void WriteUInt16(string name, ushort value);
    void WriteByte(string name, byte value);
    ushort ReadUInt16(string name);
    byte ReadByte(string name);
    void WriteInt32(string name, int value);
    void WriteReal(string name, float value);
    void WriteString(string name, string value);

    IPlcSimIoArea InputArea { get; }
    IPlcSimIoArea OutputArea { get; }

    void RegisterSyncPointEvent();
    /// <summary>Chờ sync point; true nếu nhận được, false nếu timeout.</summary>
    bool WaitSyncPoint(uint timeoutMs);
    void RunToNextSyncPoint();

    // Candidate chưa chứng minh.
    void SetScaleFactor(double factor);
    void SetMinCycleNs(long nanoseconds);
    long GetSystemTimeNs();
}

/// <summary>Manager API PLCSIM (SimulationRuntimeManager).</summary>
public interface IPlcSimApi
{
    /// <summary>Phiên bản runtime dạng chuỗi (vd "8.0.0.0").</summary>
    string RuntimeVersion { get; }
    IReadOnlyList<PlcSimRegisteredInstance> ListRegistered();
    /// <summary>Attach instance có sẵn qua CreateInterface(name) (F-006).</summary>
    IPlcSimInstance Attach(string name);
    /// <summary>Candidate: tạo instance mới. Thiếu member → BRG-E020.</summary>
    IPlcSimInstance Create(string name);
    /// <summary>Candidate: hủy instance do agent tạo. Thiếu member → BRG-E020.</summary>
    void Destroy(IPlcSimInstance instance);
    /// <summary>Báo cáo bind cho --probe: mỗi dòng một member required/optional.</summary>
    IReadOnlyList<string> ProbeReport();
    /// <summary>true nếu mọi member required bind được.</summary>
    bool RequiredMembersOk { get; }
}

/// <summary>Một tag từ STagInfo: tên + tên enum kiểu (chưa map số, chỉ chuỗi).</summary>
public class PlcSimTagInfo
{
    public string Name { get; set; } = "";
    public string PrimitiveType { get; set; } = "";
    public string DataType { get; set; } = "";
    /// <summary>Dump nguyên văn mọi member STagInfo khi PrimitiveDataType
    /// Unspecified/rỗng (T-OQ-022) — bằng chứng probe, không suy diễn.</summary>
    public string Detail { get; set; } = "";
}
