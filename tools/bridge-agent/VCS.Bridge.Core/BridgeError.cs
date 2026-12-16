// Lỗi runtime phía Bridge Agent + ánh xạ lỗi (M5 §5.6).
// Mã BRG-* khớp DiagnosticCatalog (packages/schemas) — cùng mã, cùng ngữ nghĩa
// ở cả hai phía (client TS map qua; agent .NET phát ra).
namespace VCS.Bridge.Core;

/// <summary>Lỗi runtime có mã BRG-* (trả về client dạng JSON ok:false).</summary>
public class BridgeError : Exception
{
    public string Code { get; }

    public BridgeError(string code, string message)
        : base(code + ": " + message)
    {
        Code = code;
    }
}

/// <summary>
/// Ánh xạ lỗi theo M5 §5.6 (bảng Mapping). Backend (Fake/PlcSim) ném
/// BridgeError trực tiếp với mã chính xác; mapper này chỉ xử lý lỗi
/// "lạ" (timeout, lỗi hệ thống) và lỗi API PLCSIM (mã SREC) — các mã
/// SREC chỉ xuất hiện ở P5.4 (PlcSim backend), liệt kê ở đây để
/// bảng ánh xạ §5.6 được kiểm thử trọn vẹn từ P5.3.
/// </summary>
public static class BridgeErrorMapper
{
    /// <summary>
    /// Ánh xạ một exception bất kỳ thành BridgeError:
    /// BridgeError → giữ nguyên; VbpProtocolException → giữ mã giao thức;
    /// TimeoutException/OperationCanceledException → BRG-E010;
    /// còn lại → BRG-E001 (lỗi chung).
    /// </summary>
    public static BridgeError Map(Exception ex)
    {
        if (ex is BridgeError be)
        {
            return be;
        }
        if (ex is VbpProtocolException pe)
        {
            return new BridgeError(pe.Code, pe.Detail);
        }
        if (ex is TimeoutException)
        {
            return new BridgeError("BRG-E010", "lệnh VBP/1 quá thời gian chờ: " + ex.Message);
        }
        if (ex is OperationCanceledException)
        {
            return new BridgeError("BRG-E010", "lệnh VBP/1 bị hủy do quá thời gian chờ: " + ex.Message);
        }
        return new BridgeError("BRG-E001", ex.GetType().Name + ": " + ex.Message);
    }

    /// <summary>
    /// Ánh xạ mã lỗi API PLCSIM (SimulationRuntimeException, M5 §5.6) sang mã BRG-*.
    /// Mã SREC lạ → BRG-E001. Chỉ dùng ở backend PlcSim (P5.4); Fake không dùng.
    /// </summary>
    public static string MapPlcSimRuntimeError(string srecCode)
    {
        switch (srecCode)
        {
            case "SREC_TIMEOUT": return "BRG-E010";
            case "SREC_INSTANCE_NOT_RUNNING": return "BRG-E011";
            case "SREC_DOES_NOT_EXIST": return "BRG-E012";
            case "SREC_TYPE_MISMATCH": return "BRG-E014";
            case "SREC_NOT_UP_TO_DATE": return "BRG-E015";
            default: return "BRG-E001";
        }
    }
}
