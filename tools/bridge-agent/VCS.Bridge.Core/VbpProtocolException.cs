// Lỗi giao thức VBP/1 — phía nhận đóng kết nối + log diagnostic kèm theo
// (M5 §6.2). `Message` có tiền tố mã (vd `BRG-E001: ...`) để log/báo lỗi
// thấy mã ngay, như phía TypeScript (packages/comms/src/plcsim/vbp.ts).
namespace VCS.Bridge.Core;

/// <summary>Lỗi giao thức VBP/1 (chỉ BRG-E001 khung/lệnh hỏng, BRG-E002 lệch phiên bản).</summary>
public class VbpProtocolException : Exception
{
    public string Code { get; }

    /// <summary>Thông điệp gốc (không tiền tố mã) — dùng khi ánh xạ sang BridgeError.</summary>
    public string Detail { get; }

    public VbpProtocolException(string code, string message)
        : base(code + ": " + message)
    {
        Code = code;
        Detail = message;
    }
}
