// Mã hóa sym nhị phân + payload io.exchange / step (M5 §6.2, ADR 0011).
// Port của packages/comms/src/plcsim/vbp.ts — hai phía phải khớp từng byte.
// Layout: name `u16 len | name UTF-8 | u8 typeTag` + giá trị:
//   Bool 1 byte (0/1), Int 4 byte BE (DInt), Real 4 byte BE (f32),
//   String `u16 len | UTF-8`. Danh sách sym: `u16 count | sym...`.
// io.exchange: `u32 idLen | id | u32 n | bytes | u32 m | bytes`.
// step: `u32 idLen | id | u32 cycles | symList(writes)`,
// step response: `i64 virtualTimeNs BE | symList(reads)`.
using System.Text;

namespace VCS.Bridge.Core;

/// <summary>Một giá trị symbolic: tên + kiểu + giá trị (bool/long/float/string).</summary>
public class SymValue
{
    public string Name { get; set; } = "";
    public string Type { get; set; } = "Bool";
    public object? Value { get; set; }
}

public static class VbpSym
{
    private static VbpProtocolException BadSym(string message)
    {
        return new VbpProtocolException("BRG-E001", message);
    }

    private static string CheckName(string name)
    {
        if (string.IsNullOrEmpty(name))
        {
            throw BadSym("tên sym không được rỗng");
        }
        if (Encoding.UTF8.GetByteCount(name) > ushort.MaxValue)
        {
            throw BadSym("tên sym quá dài: " + name);
        }
        return name;
    }

    /// <summary>typeTag của một kiểu ("Bool"/"Int"/"Real"/"String"); kiểu lạ → ArgumentException.</summary>
    public static byte TypeTagForType(string type)
    {
        switch (type)
        {
            case "Bool": return VbpSymType.Bool;
            case "Int": return VbpSymType.Int;
            case "Real": return VbpSymType.Real;
            case "String": return VbpSymType.String;
            default: throw new ArgumentException("kiểu tag không hợp lệ: " + type);
        }
    }

    /// <summary>Kiểu của một typeTag; tag lạ → BRG-E001.</summary>
    public static string TypeForTypeTag(byte tag)
    {
        switch (tag)
        {
            case VbpSymType.Bool: return "Bool";
            case VbpSymType.Int: return "Int";
            case VbpSymType.Real: return "Real";
            case VbpSymType.String: return "String";
            default: throw BadSym("sym typeTag không hợp lệ: " + tag);
        }
    }

    /// <summary>
    /// Mã hóa một giá trị sym vào buffer tại offset; trả offset sau giá trị.
    /// Bool phải là bool, Int phải là số nguyên trong khoảng DInt, Real là số
    /// (fround — C# (float)), String là string. Sai → BRG-E001.
    /// </summary>
    public static int EncodeSymValue(byte[] buf, int offset, string type, object? value)
    {
        byte tag = TypeTagForType(type);
        if (type == "Bool")
        {
            if (!(value is bool b))
            {
                throw BadSym("giá trị sym Bool phải là bool");
            }
            buf[offset] = (byte)(b ? 1 : 0);
            return offset + 1;
        }
        if (type == "Int")
        {
            long v;
            if (value is long l)
            {
                v = l;
            }
            else if (value is int i)
            {
                v = i;
            }
            else if (value is double d)
            {
                if (d % 1 != 0 || d < int.MinValue || d > int.MaxValue)
                {
                    throw BadSym("giá trị sym Int phải là số nguyên trong khoảng DInt");
                }
                v = (long)d;
            }
            else
            {
                throw BadSym("giá trị sym Int phải là số nguyên");
            }
            if (v < int.MinValue || v > int.MaxValue)
            {
                throw BadSym("giá trị sym Int ngoài khoảng DInt: " + v);
            }
            BeIO.WriteInt32BE(buf, offset, (int)v);
            return offset + 4;
        }
        if (type == "Real")
        {
            double d;
            if (value is double dd)
            {
                d = dd;
            }
            else if (value is float ff)
            {
                d = ff;
            }
            else if (value is long ll)
            {
                d = ll;
            }
            else if (value is int ii)
            {
                d = ii;
            }
            else
            {
                throw BadSym("giá trị sym Real phải là số");
            }
            BeIO.WriteFloatBE(buf, offset, (float)d);
            return offset + 4;
        }
        if (type == "String")
        {
            if (!(value is string s))
            {
                throw BadSym("giá trị sym String phải là string");
            }
            byte[] sb = Encoding.UTF8.GetBytes(s);
            if (sb.Length > ushort.MaxValue)
            {
                throw BadSym("giá trị sym String dài quá 65535 byte");
            }
            BeIO.WriteUInt16BE(buf, offset, (ushort)sb.Length);
            Array.Copy(sb, 0, buf, offset + 2, sb.Length);
            return offset + 2 + sb.Length;
        }
        throw new ArgumentException("kiểu tag không hợp lệ: " + type);
    }

    /// <summary>Mã hóa một sym đầy đủ (tên + typeTag + giá trị) thành byte[].</summary>
    public static byte[] EncodeSym(SymValue sym)
    {
        CheckName(sym.Name);
        byte tag = TypeTagForType(sym.Type);
        byte[] nameBytes = Encoding.UTF8.GetBytes(sym.Name);
        // Kích thước tối đa: 2 (len) + name + 1 (tag) + 4 + string tối đa.
        int max = 2 + nameBytes.Length + 1 + 4;
        if (sym.Type == "String" && sym.Value is string s)
        {
            max += 2 + Encoding.UTF8.GetByteCount(s);
        }
        byte[] buf = new byte[max];
        BeIO.WriteUInt16BE(buf, 0, (ushort)nameBytes.Length);
        Array.Copy(nameBytes, 0, buf, 2, nameBytes.Length);
        int off = 2 + nameBytes.Length;
        buf[off] = tag;
        off++;
        off = EncodeSymValue(buf, off, sym.Type, sym.Value);
        byte[] result = new byte[off];
        Array.Copy(buf, result, off);
        return result;
    }

    /// <summary>Giải mã một sym đầy đủ từ buffer tại offset; trả sym + offset sau giá trị.</summary>
    public static SymValue DecodeSym(byte[] buf, int offset, out int nextOffset)
    {
        if (offset + 2 > buf.Length)
        {
            throw BadSym("sym thiếu u16 name length");
        }
        int nameLen = BeIO.ReadUInt16BE(buf, offset);
        int pos = offset + 2;
        if (nameLen == 0)
        {
            throw BadSym("tên sym không được rỗng");
        }
        if (pos + (int)nameLen + 1 > buf.Length)
        {
            throw BadSym("sym thiếu name/typeTag");
        }
        string name = Encoding.UTF8.GetString(buf, pos, (int)nameLen);
        pos += (int)nameLen;
        byte tag = buf[pos];
        pos++;
        string type = TypeForTypeTag(tag);
        object? value = DecodeSymValue(buf, pos, tag, out int after);
        nextOffset = after;
        return new SymValue { Name = name, Type = type, Value = value };
    }

    /// <summary>Giải mã một giá trị sym (không tên) theo typeTag; trả giá trị + offset sau.</summary>
    public static object? DecodeSymValue(byte[] buf, int offset, byte tag, out int nextOffset)
    {
        if (tag == VbpSymType.Bool)
        {
            if (offset + 1 > buf.Length)
            {
                throw BadSym("sym Bool thiếu 1 byte");
            }
            byte b = buf[offset];
            if (b > 1)
            {
                throw BadSym("sym Bool byte phải 0/1, nhận " + b);
            }
            nextOffset = offset + 1;
            return b == 1;
        }
        if (tag == VbpSymType.Int)
        {
            if (offset + 4 > buf.Length)
            {
                throw BadSym("sym Int thiếu 4 byte");
            }
            nextOffset = offset + 4;
            return (long)BeIO.ReadInt32BE(buf, offset);
        }
        if (tag == VbpSymType.Real)
        {
            if (offset + 4 > buf.Length)
            {
                throw BadSym("sym Real thiếu 4 byte");
            }
            nextOffset = offset + 4;
            return (double)BeIO.ReadFloatBE(buf, offset);
        }
        if (tag == VbpSymType.String)
        {
            if (offset + 2 > buf.Length)
            {
                throw BadSym("sym String thiếu u16 length");
            }
            int len = BeIO.ReadUInt16BE(buf, offset);
            if (offset + 2 + len > buf.Length)
            {
                throw BadSym("sym String thiếu dữ liệu");
            }
            nextOffset = offset + 2 + len;
            return Encoding.UTF8.GetString(buf, offset + 2, len);
        }
        throw BadSym("sym typeTag không hợp lệ: " + tag);
    }

    /// <summary>Mã hóa một danh sách sym (`u16 n` + từng sym).</summary>
    public static byte[] EncodeSymList(IReadOnlyList<SymValue> syms)
    {
        List<byte> outList = new List<byte>();
        byte[] countBuf = new byte[2];
        BeIO.WriteUInt16BE(countBuf, 0, (ushort)syms.Count);
        outList.AddRange(countBuf);
        foreach (SymValue s in syms)
        {
            outList.AddRange(EncodeSym(s));
        }
        return outList.ToArray();
    }

    /// <summary>Giải mã một danh sách sym; thừa/thiếu byte → BRG-E001.</summary>
    public static List<SymValue> DecodeSymList(byte[] buf, int offset)
    {
        if (offset + 2 > buf.Length)
        {
            throw BadSym("sym list thiếu u16 count");
        }
        int count = BeIO.ReadUInt16BE(buf, offset);
        int pos = offset + 2;
        List<SymValue> result = new List<SymValue>();
        for (int i = 0; i < count; i++)
        {
            SymValue s = DecodeSym(buf, pos, out int next);
            result.Add(s);
            pos = next;
        }
        if (pos != buf.Length)
        {
            throw BadSym("sym list thừa " + (buf.Length - pos) + " byte");
        }
        return result;
    }

    /// <summary>Mã hóa ảnh I/O (`u32 inLen | in | u32 outLen | out`) — dùng cho
    /// cả response io.exchange (inEcho, out) và phần trong của request
    /// io.exchange (input, rỗng).</summary>
    public static byte[] EncodeIoExchange(byte[] inputBytes, byte[] outputBytes)
    {
        byte[] buf = new byte[4 + inputBytes.Length + 4 + outputBytes.Length];
        BeIO.WriteUInt32BE(buf, 0, (uint)inputBytes.Length);
        Array.Copy(inputBytes, 0, buf, 4, inputBytes.Length);
        BeIO.WriteUInt32BE(buf, 4 + inputBytes.Length, (uint)outputBytes.Length);
        Array.Copy(outputBytes, 0, buf, 8 + inputBytes.Length, outputBytes.Length);
        return buf;
    }

    /// <summary>Giải mã ảnh I/O: trả (inputBytes, outputBytes). Thừa/thiếu → BRG-E001.</summary>
    public static void DecodeIoExchange(byte[] payload, out byte[] inputBytes, out byte[] outputBytes)
    {
        if (payload.Length < 8)
        {
            throw BadSym("payload io.exchange thiếu header");
        }
        uint inLen = BeIO.ReadUInt32BE(payload, 0);
        if (4 + (int)inLen + 4 > payload.Length)
        {
            throw BadSym("payload io.exchange thiếu in/out");
        }
        inputBytes = new byte[inLen];
        Array.Copy(payload, 4, inputBytes, 0, (int)inLen);
        int oOff = 4 + (int)inLen;
        uint outLen = BeIO.ReadUInt32BE(payload, oOff);
        if (oOff + 4 + (int)outLen != payload.Length)
        {
            throw BadSym("payload io.exchange thừa/thiếu dữ liệu ảnh");
        }
        outputBytes = new byte[outLen];
        Array.Copy(payload, oOff + 4, outputBytes, 0, (int)outLen);
    }

    /// <summary>
    /// Mã hóa payload request io.exchange (0x10):
    /// `u32 idLen | id | u32 inLen | in | u32 outLen(0)`.
    /// </summary>
    public static byte[] EncodeIoExchangeRequest(string instanceId, byte[] inputBytes)
    {
        byte[] idBytes = Encoding.UTF8.GetBytes(instanceId);
        byte[] inner = EncodeIoExchange(inputBytes, Array.Empty<byte>());
        byte[] buf = new byte[4 + idBytes.Length + inner.Length];
        BeIO.WriteUInt32BE(buf, 0, (uint)idBytes.Length);
        Array.Copy(idBytes, 0, buf, 4, idBytes.Length);
        Array.Copy(inner, 0, buf, 4 + idBytes.Length, inner.Length);
        return buf;
    }

    /// <summary>
    /// Giải mã payload request io.exchange: trả (instanceId, inputBytes).
    /// Phần output trong request bị bỏ qua (fake TS cũng bỏ qua). Thừa/thiếu → BRG-E001.
    /// </summary>
    public static void DecodeIoExchangeRequest(byte[] payload, out string instanceId, out byte[] inputBytes)
    {
        if (payload.Length < 8)
        {
            throw BadSym("payload io.exchange thiếu header");
        }
        uint idLen = BeIO.ReadUInt32BE(payload, 0);
        if (4 + (int)idLen + 4 > payload.Length)
        {
            throw BadSym("payload io.exchange thiếu instanceId/n");
        }
        instanceId = Encoding.UTF8.GetString(payload, 4, (int)idLen);
        byte[] rest = new byte[payload.Length - 4 - (int)idLen];
        Array.Copy(payload, 4 + (int)idLen, rest, 0, rest.Length);
        byte[] output;
        DecodeIoExchange(rest, out inputBytes, out output);
    }

    /// <summary>
    /// Mã hóa payload request step (0x11): `u32 idLen | id | u32 cycles | sym writes`.
    /// cycles phải 1..4294967295 (khớp encodeStepRequest phía TS).
    /// </summary>
    public static byte[] EncodeStepPayload(string instanceId, uint cycles, IReadOnlyList<SymValue> writes)
    {
        if (cycles < 1)
        {
            throw new ArgumentException("step cycles phải ≥ 1, nhận " + cycles);
        }
        byte[] idBytes = Encoding.UTF8.GetBytes(instanceId);
        byte[] symBytes = EncodeSymList(writes);
        byte[] buf = new byte[4 + idBytes.Length + 4 + symBytes.Length];
        BeIO.WriteUInt32BE(buf, 0, (uint)idBytes.Length);
        Array.Copy(idBytes, 0, buf, 4, idBytes.Length);
        BeIO.WriteUInt32BE(buf, 4 + idBytes.Length, cycles);
        Array.Copy(symBytes, 0, buf, 8 + idBytes.Length, symBytes.Length);
        return buf;
    }

    /// <summary>
    /// Giải mã payload request step: trả (instanceId, cycles, writes).
    /// cycles = 0 → BRG-E001 (bad frame, khớp decodeStepRequest phía TS).
    /// Thừa/thiếu → BRG-E001.
    /// </summary>
    public static void DecodeStepPayload(byte[] payload, out string instanceId, out uint cycles, out List<SymValue> writes)
    {
        if (payload.Length < 8)
        {
            throw BadSym("payload step thiếu header");
        }
        uint idLen = BeIO.ReadUInt32BE(payload, 0);
        if (4 + (int)idLen + 4 > payload.Length)
        {
            throw BadSym("payload step thiếu instanceId/cycles");
        }
        instanceId = Encoding.UTF8.GetString(payload, 4, (int)idLen);
        int cOff = 4 + (int)idLen;
        cycles = BeIO.ReadUInt32BE(payload, cOff);
        if (cycles < 1)
        {
            throw BadSym("step cycles phải ≥ 1");
        }
        writes = DecodeSymList(payload, cOff + 4);
    }

    /// <summary>
    /// Mã hóa response step (0x11): `i64 virtualTimeNs BE | symList(reads)`.
    /// virtualTimeNs âm → ArgumentException (khớp encodeStepResponse phía TS).
    /// </summary>
    public static byte[] EncodeStepResponse(long virtualTimeNs, IReadOnlyList<SymValue> reads)
    {
        if (virtualTimeNs < 0)
        {
            throw new ArgumentException("virtualTimeNs phải ≥ 0");
        }
        byte[] list = EncodeSymList(reads);
        byte[] buf = new byte[8 + list.Length];
        BeIO.WriteInt64BE(buf, 0, virtualTimeNs);
        Array.Copy(list, 0, buf, 8, list.Length);
        return buf;
    }

    /// <summary>
    /// Giải mã response step: trả (virtualTimeNs, reads). Thừa/thiếu → BRG-E001.
    /// </summary>
    public static void DecodeStepResponse(byte[] payload, out long virtualTimeNs, out List<SymValue> reads)
    {
        if (payload.Length < 8)
        {
            throw BadSym("payload step response thiếu virtualTimeNs");
        }
        virtualTimeNs = BeIO.ReadInt64BE(payload, 0);
        reads = DecodeSymList(payload, 8);
    }
}
