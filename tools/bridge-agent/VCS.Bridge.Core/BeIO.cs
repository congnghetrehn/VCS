// Đọc/ghi số nguyên big-endian bằng tay (M5 §6.2: mọi số nguyên BE).
// Không dùng BinaryPrimitives (chỉ có từ .NET Standard 2.1, net48 không có)
// và không dùng Span (cần System.Memory trên net48) — byte[] + offset thuần.
namespace VCS.Bridge.Core;

public static class BeIO
{
    public static ushort ReadUInt16BE(byte[] buf, int offset)
    {
        return (ushort)((buf[offset] << 8) | buf[offset + 1]);
    }

    public static void WriteUInt16BE(byte[] buf, int offset, ushort value)
    {
        buf[offset] = (byte)(value >> 8);
        buf[offset + 1] = (byte)value;
    }

    public static uint ReadUInt32BE(byte[] buf, int offset)
    {
        return ((uint)buf[offset] << 24) | ((uint)buf[offset + 1] << 16)
            | ((uint)buf[offset + 2] << 8) | buf[offset + 3];
    }

    public static void WriteUInt32BE(byte[] buf, int offset, uint value)
    {
        buf[offset] = (byte)(value >> 24);
        buf[offset + 1] = (byte)(value >> 16);
        buf[offset + 2] = (byte)(value >> 8);
        buf[offset + 3] = (byte)value;
    }

    public static int ReadInt32BE(byte[] buf, int offset)
    {
        return (int)ReadUInt32BE(buf, offset);
    }

    public static void WriteInt32BE(byte[] buf, int offset, int value)
    {
        WriteUInt32BE(buf, offset, (uint)value);
    }

    public static long ReadInt64BE(byte[] buf, int offset)
    {
        long v = 0;
        for (int i = 0; i < 8; i++)
        {
            v = (v << 8) | buf[offset + i];
        }
        return v;
    }

    public static void WriteInt64BE(byte[] buf, int offset, long value)
    {
        for (int i = 7; i >= 0; i--)
        {
            buf[offset + i] = (byte)value;
            value >>= 8;
        }
    }

    public static float ReadFloatBE(byte[] buf, int offset)
    {
        byte[] b = new byte[4];
        b[0] = buf[offset + 3];
        b[1] = buf[offset + 2];
        b[2] = buf[offset + 1];
        b[3] = buf[offset];
        return BitConverter.ToSingle(b, 0);
    }

    public static void WriteFloatBE(byte[] buf, int offset, float value)
    {
        byte[] b = BitConverter.GetBytes(value);
        buf[offset] = b[3];
        buf[offset + 1] = b[2];
        buf[offset + 2] = b[1];
        buf[offset + 3] = b[0];
    }
}
