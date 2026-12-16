// JSON trên khung VBP/1 (M5 §6.2, ADR 0011): type 0x01/0x02/0x03,
// payload UTF-8, phải là object JSON — lệnh/phản hồi VBP luôn là object.
using System.Text;
using System.Text.Json;

namespace VCS.Bridge.Core;

public static class VbpJson
{
    /// <summary>Mã hóa payload JSON thành khung (type 0x01/0x02/0x03).</summary>
    public static byte[] EncodeJsonFrame(byte type, uint requestId, object? value, byte flags = 0)
    {
        if (type != VbpFrameType.RequestJson && type != VbpFrameType.ResponseJson && type != VbpFrameType.EventJson)
        {
            throw new ArgumentException("EncodeJsonFrame chỉ dùng cho type 0x01/0x02/0x03, nhận " + type);
        }
        byte[] payload = JsonSerializer.SerializeToUtf8Bytes(value);
        return VbpFrameCodec.Encode(type, requestId, flags, payload);
    }

    /// <summary>
    /// Giải mã payload JSON của một khung (phải là object JSON; JSON hỏng/
    /// không phải object → BRG-E001). Trả JsonElement đã Clone (sống độc lập).
    /// </summary>
    public static JsonElement DecodeJsonFrame(VbpFrame frame)
    {
        JsonElement parsed;
        try
        {
            using JsonDocument doc = JsonDocument.Parse(frame.Payload);
            parsed = doc.RootElement.Clone();
        }
        catch (JsonException ex)
        {
            throw new VbpProtocolException("BRG-E001", "payload JSON VBP không parse được: " + ex.Message);
        }
        if (parsed.ValueKind != JsonValueKind.Object)
        {
            throw new VbpProtocolException("BRG-E001", "payload JSON VBP phải là object");
        }
        return parsed;
    }

    /// <summary>Ping/pong (0x7F): payload rỗng, requestId để ghép cặp.</summary>
    public static byte[] EncodePing(uint requestId)
    {
        return VbpFrameCodec.Encode(VbpFrameType.Ping, requestId, 0, Array.Empty<byte>());
    }

    /// <summary>Đọc một trường string của object JSON; thiếu/sai kiểu → fallback.</summary>
    public static string GetString(JsonElement obj, string name, string fallback = "")
    {
        JsonElement v;
        if (!obj.TryGetProperty(name, out v))
        {
            return fallback;
        }
        if (v.ValueKind == JsonValueKind.String)
        {
            return v.GetString() ?? fallback;
        }
        if (v.ValueKind == JsonValueKind.Number)
        {
            return v.GetRawText();
        }
        return fallback;
    }

    /// <summary>Đọc một trường số nguyên (Int64) của object JSON; thiếu/sai kiểu → null.</summary>
    public static long? GetInt64(JsonElement obj, string name)
    {
        JsonElement v;
        if (!obj.TryGetProperty(name, out v))
        {
            return null;
        }
        if (v.ValueKind == JsonValueKind.Number && v.TryGetInt64(out long n))
        {
            return n;
        }
        return null;
    }

    /// <summary>Đọc một trường số thực (double) của object JSON; thiếu/sai kiểu → null.</summary>
    public static double? GetDouble(JsonElement obj, string name)
    {
        JsonElement v;
        if (!obj.TryGetProperty(name, out v))
        {
            return null;
        }
        if (v.ValueKind == JsonValueKind.Number && v.TryGetDouble(out double d))
        {
            return d;
        }
        return null;
    }

    /// <summary>Đọc một trường bool của object JSON; thiếu/sai kiểu → null.</summary>
    public static bool? GetBool(JsonElement obj, string name)
    {
        JsonElement v;
        if (!obj.TryGetProperty(name, out v))
        {
            return null;
        }
        if (v.ValueKind == JsonValueKind.True)
        {
            return true;
        }
        if (v.ValueKind == JsonValueKind.False)
        {
            return false;
        }
        return null;
    }

    /// <summary>Chuyển một JsonElement số/chuỗi/bool thành giá trị TagValue (object). Null → null.</summary>
    public static object? ToTagValue(JsonElement v)
    {
        switch (v.ValueKind)
        {
            case JsonValueKind.True: return true;
            case JsonValueKind.False: return false;
            case JsonValueKind.Number:
                if (v.TryGetInt64(out long n))
                {
                    return n;
                }
                return v.GetDouble();
            case JsonValueKind.String: return v.GetString();
            default: return null;
        }
    }

    /// <summary>Mã hóa một giá trị TagValue thành JsonElement (dùng khi dựng response).</summary>
    public static JsonElement FromTagValue(object? value)
    {
        if (value is bool b)
        {
            return JsonSerializer.SerializeToElement(b);
        }
        if (value is string s)
        {
            return JsonSerializer.SerializeToElement(s);
        }
        if (value is float f)
        {
            return JsonSerializer.SerializeToElement(f);
        }
        if (value is double d)
        {
            return JsonSerializer.SerializeToElement(d);
        }
        if (value is long l)
        {
            return JsonSerializer.SerializeToElement(l);
        }
        if (value is int i)
        {
            return JsonSerializer.SerializeToElement(i);
        }
        if (value == null)
        {
            return JsonSerializer.SerializeToElement<object?>(null);
        }
        return JsonSerializer.SerializeToElement(value.ToString());
    }
}
