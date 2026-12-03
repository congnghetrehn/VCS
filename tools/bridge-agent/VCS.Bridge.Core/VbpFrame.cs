// Khung VBP/1: `u32 length BE (không tính 4 byte length) | u8 type |
// u32 requestId | u8 flags | payload` (M5 §6.2, ADR 0011).
// Port của packages/comms/src/plcsim/vbp.ts (encodeVbpFrame/decodeVbpFrame/
// VbpFrameParser) — hai phía phải khớp từng byte (kiểm bằng test chéo P5.3).
namespace VCS.Bridge.Core;

/// <summary>Một khung VBP/1 đã giải mã (payload là bản sao, không chia sẻ bộ đệm).</summary>
public class VbpFrame
{
    public byte Type { get; set; }
    public uint RequestId { get; set; }
    public byte Flags { get; set; }
    public byte[] Payload { get; set; } = Array.Empty<byte>();
}

public static class VbpFrameCodec
{
    private static readonly HashSet<byte> KnownTypes = new HashSet<byte>
    {
        VbpFrameType.RequestJson,
        VbpFrameType.ResponseJson,
        VbpFrameType.EventJson,
        VbpFrameType.IoExchange,
        VbpFrameType.Step,
        VbpFrameType.Ping,
    };

    private static VbpProtocolException BadFrame(string message)
    {
        return new VbpProtocolException("BRG-E001", message);
    }

    /// <summary>
    /// Mã hóa một khung hoàn chỉnh. Type lạ → ArgumentException (lỗi lập trình);
    /// payload vượt tối đa → VbpProtocolException BRG-E001.
    /// </summary>
    public static byte[] Encode(byte type, uint requestId, byte flags, byte[] payload)
    {
        if (!KnownTypes.Contains(type))
        {
            throw new ArgumentException("VBP type khung không hợp lệ: " + type);
        }
        if (flags > 0xff)
        {
            throw new ArgumentException("flags phải là số nguyên 0..255, nhận " + flags);
        }
        if (payload.Length > VbpConstants.MaxPayloadBytes)
        {
            throw BadFrame("payload VBP dài " + payload.Length + " vượt tối đa " + VbpConstants.MaxPayloadBytes);
        }
        byte[] outBuf = new byte[VbpConstants.HeaderBytes + payload.Length];
        BeIO.WriteUInt32BE(outBuf, 0, (uint)(6 + payload.Length));
        outBuf[4] = type;
        BeIO.WriteUInt32BE(outBuf, 5, requestId);
        outBuf[9] = flags;
        Array.Copy(payload, 0, outBuf, VbpConstants.HeaderBytes, payload.Length);
        return outBuf;
    }

    /// <summary>
    /// Giải mã một buffer chứa ĐÚNG một khung hoàn chỉnh (không thừa/thiếu).
    /// Sai → VbpProtocolException BRG-E001.
    /// </summary>
    public static VbpFrame Decode(byte[] buf)
    {
        if (buf.Length < VbpConstants.HeaderBytes)
        {
            throw BadFrame("khung VBP quá ngắn: " + buf.Length + " byte (tối thiểu " + VbpConstants.HeaderBytes + ")");
        }
        uint length = BeIO.ReadUInt32BE(buf, 0);
        if (length < 6)
        {
            throw BadFrame("length khung VBP không hợp lệ: " + length + " (< 6)");
        }
        if (length > VbpConstants.MaxFrameBytes - 4)
        {
            throw BadFrame("length khung VBP " + length + " vượt tối đa " + (VbpConstants.MaxFrameBytes - 4));
        }
        if (buf.Length != 4 + (int)length)
        {
            throw BadFrame("khung VBP dài " + buf.Length + " byte, length khai " + length + " (kỳ vọng " + (4 + length) + ")");
        }
        byte type = buf[4];
        if (!KnownTypes.Contains(type))
        {
            throw BadFrame("type khung VBP không hợp lệ: " + type);
        }
        byte[] payload = new byte[length - 6];
        Array.Copy(buf, VbpConstants.HeaderBytes, payload, 0, payload.Length);
        return new VbpFrame
        {
            Type = type,
            RequestId = BeIO.ReadUInt32BE(buf, 5),
            Flags = buf[9],
            Payload = payload,
        };
    }
}

/// <summary>
/// Tách stream TCP thành khung (như VbpFrameParser phía TS): `Feed()` nhận
/// chunk bất kỳ, trả các khung hoàn chỉnh theo thứ tự. Khung hỏng →
/// VbpProtocolException BRG-E001 (bộ đệm bị xóa — phía nhận đóng kết nối).
/// </summary>
public class VbpFrameParser
{
    private readonly List<byte> _buf = new List<byte>();

    public List<VbpFrame> Feed(byte[] chunk, int offset, int count)
    {
        for (int i = 0; i < count; i++)
        {
            _buf.Add(chunk[offset + i]);
        }
        List<VbpFrame> frames = new List<VbpFrame>();
        for (;;)
        {
            if (_buf.Count < 4)
            {
                return frames;
            }
            byte[] head = _buf.GetRange(0, 4).ToArray();
            uint length = BeIO.ReadUInt32BE(head, 0);
            if (length < 6 || length > VbpConstants.MaxFrameBytes - 4)
            {
                _buf.Clear();
                throw new VbpProtocolException("BRG-E001", "length khung VBP không hợp lệ: " + length);
            }
            if (_buf.Count < 4 + (int)length)
            {
                return frames;
            }
            byte[] raw = _buf.GetRange(0, 4 + (int)length).ToArray();
            _buf.RemoveRange(0, 4 + (int)length);
            frames.Add(VbpFrameCodec.Decode(raw));
        }
    }

    /// <summary>Số byte đang chờ đủ khung (cho test/diagnostic).</summary>
    public int PendingBytes
    {
        get { return _buf.Count; }
    }
}
