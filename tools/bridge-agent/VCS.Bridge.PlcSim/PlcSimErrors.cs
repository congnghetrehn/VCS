// Ánh xạ lỗi API PLCSIM → BRG-* (P5.4 mục 5). Chỉ các giá trị
// ERuntimeErrorCode đã chứng minh (F-009: OK=0, WarningAlreadyExists=18,
// WarningTrialModeActive=44, DoesNotExist=-4; F-019: LimitReached=-33
// nhắc trong báo cáo E7) mới map theo số; số lạ → BRG-E001 kèm nguyên
// văn mã, không nuốt. Tên SREC dùng BridgeErrorMapper của Core.
using VCS.Bridge.Core;

namespace VCS.Bridge.PlcSim;

public static class PlcSimErrors
{
    /// <summary>
    /// Kiểm ERuntimeErrorCode dạng số: 0 = OK (không ném); warning đã
    /// chứng minh (18/44) cũng không ném — caller log. Còn lại ném
    /// BridgeError với mã BRG tương ứng, message giữ nguyên văn mã gốc.
    /// </summary>
    public static void CheckRuntimeError(int code, string operation)
    {
        if (code == 0 || code == 18 || code == 44)
        {
            return;
        }
        throw new BridgeError(MapRuntimeErrorCode(code),
            operation + " thất bại, ERuntimeErrorCode=" + code + Describe(code));
    }

    public static string MapRuntimeErrorCode(int code)
    {
        switch (code)
        {
            case -4: return "BRG-E012"; // DoesNotExist (F-009)
            case -33: return "BRG-E021"; // LimitReached (F-019)
            default: return "BRG-E001";
        }
    }

    private static string Describe(int code)
    {
        switch (code)
        {
            case -4: return " (DoesNotExist)";
            case -33: return " (LimitReached — giấy phép/hạn mức instance, BRG-E021)";
            default: return " (mã chưa có trong bảng đã chứng minh F-009 — giữ nguyên văn, không đoán)";
        }
    }

    /// <summary>Lỗi thiếu member candidate/chưa chứng minh.</summary>
    public static BridgeError MissingMember(string member, string hint)
    {
        return new BridgeError("BRG-E020",
            "API PLCSIM thiếu member '" + member + "' (chưa chứng minh trên rig — VERIFY(P5.4-live)). " + hint);
    }
}
