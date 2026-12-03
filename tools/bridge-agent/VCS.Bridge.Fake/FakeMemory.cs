// Bộ nhớ I/Q/M của Fake PLC (M1 §3.4: big-endian; bit 0 = LSB).
// Vượt biên → ArgumentOutOfRangeException (backend ánh xạ thành BRG-E013).
using VCS.Bridge.Core;

namespace VCS.Bridge.Fake;

/// <summary>Bộ nhớ I/Q/M (byte array) + đọc/ghi theo địa chỉ tuyệt đối.</summary>
public class FakeMemory
{
    public byte[] Input { get; private set; }
    public byte[] Output { get; private set; }
    public byte[] Marker { get; private set; }

    public FakeMemory(int inputBytes, int outputBytes, int markerBytes)
    {
        Input = new byte[Math.Max(1, inputBytes)];
        Output = new byte[Math.Max(1, outputBytes)];
        Marker = new byte[Math.Max(1, markerBytes)];
    }

    private byte[] AreaBytes(FakeArea area)
    {
        switch (area)
        {
            case FakeArea.Input: return Input;
            case FakeArea.Output: return Output;
            default: return Marker;
        }
    }

    private void CheckRange(FakeArea area, int byteOffset, int count)
    {
        byte[] mem = AreaBytes(area);
        if (byteOffset < 0 || byteOffset + count > mem.Length)
        {
            string areaName = area == FakeArea.Input ? "I" : (area == FakeArea.Output ? "Q" : "M");
            throw new ArgumentOutOfRangeException("địa chỉ %" + areaName + byteOffset + " (+" + count + " byte) vượt vùng nhớ " + mem.Length + " byte");
        }
    }

    public bool ReadBit(FakeAddress addr)
    {
        if (addr.Size != FakeSize.Bit)
        {
            throw new ArgumentException("ReadBit cần địa chỉ bit: " + addr);
        }
        CheckRange(addr.Area, addr.ByteOffset, 1);
        return (AreaBytes(addr.Area)[addr.ByteOffset] & (1 << addr.Bit)) != 0;
    }

    public void WriteBit(FakeAddress addr, bool value)
    {
        if (addr.Size != FakeSize.Bit)
        {
            throw new ArgumentException("WriteBit cần địa chỉ bit: " + addr);
        }
        CheckRange(addr.Area, addr.ByteOffset, 1);
        byte[] mem = AreaBytes(addr.Area);
        if (value)
        {
            mem[addr.ByteOffset] |= (byte)(1 << addr.Bit);
        }
        else
        {
            mem[addr.ByteOffset] &= (byte)~(1 << addr.Bit);
        }
    }

    public byte ReadByte(FakeAddress addr)
    {
        CheckRange(addr.Area, addr.ByteOffset, 1);
        return AreaBytes(addr.Area)[addr.ByteOffset];
    }

    public void WriteByte(FakeAddress addr, byte value)
    {
        CheckRange(addr.Area, addr.ByteOffset, 1);
        AreaBytes(addr.Area)[addr.ByteOffset] = value;
    }

    public short ReadInt16(FakeAddress addr)
    {
        CheckRange(addr.Area, addr.ByteOffset, 2);
        byte[] mem = AreaBytes(addr.Area);
        return (short)((mem[addr.ByteOffset] << 8) | mem[addr.ByteOffset + 1]);
    }

    public void WriteInt16(FakeAddress addr, short value)
    {
        CheckRange(addr.Area, addr.ByteOffset, 2);
        byte[] mem = AreaBytes(addr.Area);
        mem[addr.ByteOffset] = (byte)(value >> 8);
        mem[addr.ByteOffset + 1] = (byte)value;
    }

    public int ReadInt32(FakeAddress addr)
    {
        CheckRange(addr.Area, addr.ByteOffset, 4);
        return BeIO.ReadInt32BE(AreaBytes(addr.Area), addr.ByteOffset);
    }

    public void WriteInt32(FakeAddress addr, int value)
    {
        CheckRange(addr.Area, addr.ByteOffset, 4);
        BeIO.WriteInt32BE(AreaBytes(addr.Area), addr.ByteOffset, value);
    }

    public float ReadFloat(FakeAddress addr)
    {
        CheckRange(addr.Area, addr.ByteOffset, 4);
        return BeIO.ReadFloatBE(AreaBytes(addr.Area), addr.ByteOffset);
    }

    public void WriteFloat(FakeAddress addr, float value)
    {
        CheckRange(addr.Area, addr.ByteOffset, 4);
        BeIO.WriteFloatBE(AreaBytes(addr.Area), addr.ByteOffset, value);
    }

    /// <summary>Xóa toàn bộ bộ nhớ (cold reset).</summary>
    public void Reset()
    {
        Array.Clear(Input, 0, Input.Length);
        Array.Clear(Output, 0, Output.Length);
        Array.Clear(Marker, 0, Marker.Length);
    }
}
