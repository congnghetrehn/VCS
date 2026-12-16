// Hằng VBP/1 (M5 §6.2 + Phụ lục A, ADR 0011).
namespace VCS.Bridge.Core;

public static class VbpConstants
{
    /// <summary>Khung tối đa 4 MB (kể cả 4 byte length, M5 §6.2).</summary>
    public const int MaxFrameBytes = 4 * 1024 * 1024;

    /// <summary>Header: 4 length + 1 type + 4 requestId + 1 flags.</summary>
    public const int HeaderBytes = 10;

    /// <summary>Payload tối đa = khung tối đa − header.</summary>
    public const int MaxPayloadBytes = MaxFrameBytes - HeaderBytes;

    /// <summary>Số client tối đa trên một agent (M5 §5.3).</summary>
    public const int MaxClients = 4;

    /// <summary>Chuỗi giao thức trả ở hello (client kiểm tra đúng 'vbp/1').</summary>
    public const string Protocol = "vbp/1";

    /// <summary>Phiên bản giao thức số (hello: client gửi protocol=1 nếu có).</summary>
    public const int ProtocolVersion = 1;
}

public static class VbpFrameType
{
    public const byte RequestJson = 0x01;
    public const byte ResponseJson = 0x02;
    public const byte EventJson = 0x03;
    public const byte IoExchange = 0x10;
    public const byte Step = 0x11;
    public const byte Ping = 0x7f;
}

/// <summary>flags bit0 = response error (chỉ response/event).</summary>
public static class VbpFlag
{
    public const byte Error = 0x01;
}

/// <summary>typeTag cho mã hóa sym nhị phân (ADR 0011).</summary>
public static class VbpSymType
{
    public const byte Bool = 0;
    public const byte Int = 1;
    public const byte Real = 2;
    public const byte String = 3;
}
