// Test địa chỉ tuyệt đối + bộ nhớ I/Q/M (M1 §3.4: big-endian, bit 0 = LSB).
using VCS.Bridge.Fake;

namespace VCS.Bridge.Tests;

public class FakeAddressTests
{
    [Theory]
    [InlineData("%I0.0", FakeArea.Input, FakeSize.Bit, 0, 0)]
    [InlineData("%I0.1", FakeArea.Input, FakeSize.Bit, 0, 1)]
    [InlineData("%IB0", FakeArea.Input, FakeSize.Byte, 0, -1)]
    [InlineData("%IW0", FakeArea.Input, FakeSize.Word, 0, -1)]
    [InlineData("%ID0", FakeArea.Input, FakeSize.DWord, 0, -1)]
    [InlineData("%Q0.0", FakeArea.Output, FakeSize.Bit, 0, 0)]
    [InlineData("%MW2", FakeArea.Memory, FakeSize.Word, 2, -1)]
    [InlineData("%MD0", FakeArea.Memory, FakeSize.DWord, 0, -1)]
    [InlineData("%MB10", FakeArea.Memory, FakeSize.Byte, 10, -1)]
    [InlineData("%I0", FakeArea.Input, FakeSize.Byte, 0, -1)]
    public void Parse_Valid(string text, FakeArea area, FakeSize size, int byteOffset, int bit)
    {
        FakeAddress addr = FakeAddress.Parse(text);
        Assert.Equal(area, addr.Area);
        Assert.Equal(size, addr.Size);
        Assert.Equal(byteOffset, addr.ByteOffset);
        Assert.Equal(bit, addr.Bit);
    }

    [Theory]
    [InlineData("")]
    [InlineData("I0.0")]
    [InlineData("%X0.0")]
    [InlineData("%I0.8")]
    [InlineData("%I-1.0")]
    [InlineData("%I0.0.0")]
    [InlineData("%IW0.0")]
    [InlineData("%I")]
    public void Parse_Invalid_Throws(string text)
    {
        Assert.Throws<ArgumentException>(() => FakeAddress.Parse(text));
        Assert.False(FakeAddress.TryParse(text, out _));
    }

    [Theory]
    [InlineData("%I0.0")]
    [InlineData("%IB3")]
    [InlineData("%MW2")]
    [InlineData("%MD100")]
    public void ToString_Roundtrip(string text)
    {
        Assert.Equal(text, FakeAddress.Parse(text).ToString());
    }
}

public class FakeMemoryTests
{
    [Fact]
    public void Bit_ReadWrite_Lsb()
    {
        FakeMemory mem = new FakeMemory(1, 1, 4);
        FakeAddress bit0 = FakeAddress.Parse("%M0.0");
        FakeAddress bit7 = FakeAddress.Parse("%M0.7");
        Assert.False(mem.ReadBit(bit0));
        mem.WriteBit(bit0, true);
        Assert.True(mem.ReadBit(bit0));
        Assert.False(mem.ReadBit(bit7));
        mem.WriteBit(bit7, true);
        Assert.Equal(0x81, mem.ReadByte(FakeAddress.Parse("%MB0")));
        mem.WriteBit(bit0, false);
        Assert.Equal(0x80, mem.ReadByte(FakeAddress.Parse("%MB0")));
    }

    [Fact]
    public void Int16_BigEndian()
    {
        FakeMemory mem = new FakeMemory(1, 1, 4);
        FakeAddress w = FakeAddress.Parse("%MW0");
        mem.WriteInt16(w, 0x1234);
        Assert.Equal(0x12, mem.ReadByte(FakeAddress.Parse("%MB0")));
        Assert.Equal(0x34, mem.ReadByte(FakeAddress.Parse("%MB1")));
        Assert.Equal(0x1234, mem.ReadInt16(w));
        mem.WriteInt16(w, -1);
        Assert.Equal(-1, mem.ReadInt16(w));
    }

    [Fact]
    public void Int32_And_Float_BigEndian()
    {
        FakeMemory mem = new FakeMemory(1, 1, 8);
        FakeAddress d = FakeAddress.Parse("%MD0");
        mem.WriteInt32(d, 0x12345678);
        Assert.Equal(0x12, mem.ReadByte(FakeAddress.Parse("%MB0")));
        Assert.Equal(0x78, mem.ReadByte(FakeAddress.Parse("%MB3")));
        Assert.Equal(0x12345678, mem.ReadInt32(d));
        FakeAddress f = FakeAddress.Parse("%MD4");
        mem.WriteFloat(f, 1.5f);
        Assert.Equal(1.5f, mem.ReadFloat(f));
    }

    [Fact]
    public void OutOfRange_Throws()
    {
        FakeMemory mem = new FakeMemory(1, 1, 4);
        Assert.Throws<ArgumentOutOfRangeException>(() => mem.ReadByte(FakeAddress.Parse("%MB4")));
        Assert.Throws<ArgumentOutOfRangeException>(() => mem.WriteInt16(FakeAddress.Parse("%MW3"), 1));
    }

    [Fact]
    public void Reset_ClearsAll()
    {
        FakeMemory mem = new FakeMemory(1, 1, 4);
        mem.WriteByte(FakeAddress.Parse("%MB0"), 0xFF);
        mem.WriteBit(FakeAddress.Parse("%I0.0"), true);
        mem.Reset();
        Assert.Equal(0, mem.ReadByte(FakeAddress.Parse("%MB0")));
        Assert.False(mem.ReadBit(FakeAddress.Parse("%I0.0")));
    }
}
