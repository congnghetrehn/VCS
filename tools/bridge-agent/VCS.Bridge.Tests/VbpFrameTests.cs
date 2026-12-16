// Test khung VBP/1 (M5 §6.2, ADR 0011). Golden byte tính tay từ spec
// (không sao chép từ implementation).
using VCS.Bridge.Core;

namespace VCS.Bridge.Tests;

public class VbpFrameTests
{
    [Fact]
    public void EncodeDecodeRoundtrip_AllTypes()
    {
        byte[] payload = { 0x01, 0x02, 0x03 };
        foreach (byte type in new byte[] { 0x01, 0x02, 0x03, 0x10, 0x11, 0x7f })
        {
            byte[] encoded = VbpFrameCodec.Encode(type, 7, 0, payload);
            VbpFrame decoded = VbpFrameCodec.Decode(encoded);
            Assert.Equal(type, decoded.Type);
            Assert.Equal(7u, decoded.RequestId);
            Assert.Equal(0, decoded.Flags);
            Assert.Equal(payload, decoded.Payload);
        }
    }

    [Fact]
    public void Encode_GoldenBytes()
    {
        // length = 6 + 2 = 8; type 0x01; requestId 7; flags 0; payload 01 02.
        byte[] encoded = VbpFrameCodec.Encode(0x01, 7, 0, new byte[] { 0x01, 0x02 });
        Assert.Equal(new byte[] { 0x00, 0x00, 0x00, 0x08, 0x01, 0x00, 0x00, 0x00, 0x07, 0x00, 0x01, 0x02 }, encoded);
    }

    [Fact]
    public void Encode_EmptyPayload()
    {
        byte[] encoded = VbpFrameCodec.Encode(VbpFrameType.Ping, 42, 0, Array.Empty<byte>());
        Assert.Equal(new byte[] { 0x00, 0x00, 0x00, 0x06, 0x7f, 0x00, 0x00, 0x00, 0x2a, 0x00 }, encoded);
        VbpFrame decoded = VbpFrameCodec.Decode(encoded);
        Assert.Equal(VbpFrameType.Ping, decoded.Type);
        Assert.Equal(42u, decoded.RequestId);
        Assert.Empty(decoded.Payload);
    }

    [Fact]
    public void Encode_RejectsUnknownType()
    {
        Assert.Throws<ArgumentException>(() => VbpFrameCodec.Encode(0x55, 1, 0, Array.Empty<byte>()));
    }

    [Fact]
    public void Encode_RejectsOversizePayload()
    {
        Assert.Throws<VbpProtocolException>(() =>
            VbpFrameCodec.Encode(0x01, 1, 0, new byte[VbpConstants.MaxPayloadBytes + 1]));
    }

    [Fact]
    public void Decode_RejectsShortFrame()
    {
        var ex = Assert.Throws<VbpProtocolException>(() => VbpFrameCodec.Decode(new byte[] { 0x00, 0x00, 0x00 }));
        Assert.Equal("BRG-E001", ex.Code);
    }

    [Fact]
    public void Decode_RejectsLengthMismatch()
    {
        // Khai length 9 (kỳ vọng 13 byte) nhưng buffer chỉ dài 12.
        byte[] buf = { 0x00, 0x00, 0x00, 0x09, 0x01, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x02 };
        var ex = Assert.Throws<VbpProtocolException>(() => VbpFrameCodec.Decode(buf));
        Assert.Equal("BRG-E001", ex.Code);
    }

    [Fact]
    public void Decode_RejectsLengthTooSmall()
    {
        byte[] buf = { 0x00, 0x00, 0x00, 0x05, 0x01, 0x00, 0x00, 0x00, 0x01, 0x00 };
        var ex = Assert.Throws<VbpProtocolException>(() => VbpFrameCodec.Decode(buf));
        Assert.Equal("BRG-E001", ex.Code);
    }

    [Fact]
    public void Decode_RejectsUnknownType()
    {
        byte[] buf = VbpFrameCodec.Encode(0x01, 1, 0, Array.Empty<byte>());
        buf[4] = 0x55;
        var ex = Assert.Throws<VbpProtocolException>(() => VbpFrameCodec.Decode(buf));
        Assert.Equal("BRG-E001", ex.Code);
    }

    [Fact]
    public void Parser_SplitFeed_ByteByByte()
    {
        byte[] encoded = VbpFrameCodec.Encode(0x01, 3, 0, new byte[] { 0xAA, 0xBB });
        VbpFrameParser parser = new VbpFrameParser();
        List<VbpFrame> got = new List<VbpFrame>();
        for (int i = 0; i < encoded.Length; i++)
        {
            got.AddRange(parser.Feed(encoded, i, 1));
        }
        Assert.Single(got);
        Assert.Equal(3u, got[0].RequestId);
        Assert.Equal(new byte[] { 0xAA, 0xBB }, got[0].Payload);
        Assert.Equal(0, parser.PendingBytes);
    }

    [Fact]
    public void Parser_Coalesced_TwoFramesOneFeed()
    {
        byte[] a = VbpFrameCodec.Encode(0x01, 1, 0, new byte[] { 0x01 });
        byte[] b = VbpFrameCodec.Encode(0x02, 2, VbpFlag.Error, new byte[] { 0x02, 0x03 });
        byte[] both = new byte[a.Length + b.Length];
        Array.Copy(a, both, a.Length);
        Array.Copy(b, 0, both, a.Length, b.Length);
        VbpFrameParser parser = new VbpFrameParser();
        List<VbpFrame> got = parser.Feed(both, 0, both.Length);
        Assert.Equal(2, got.Count);
        Assert.Equal(1u, got[0].RequestId);
        Assert.Equal(2u, got[1].RequestId);
        Assert.Equal(VbpFlag.Error, got[1].Flags);
    }

    [Fact]
    public void Parser_BadLength_ThrowsAndClears()
    {
        VbpFrameParser parser = new VbpFrameParser();
        byte[] bad = { 0x00, 0x00, 0x00, 0x05, 0x01, 0x00, 0x00, 0x00, 0x01, 0x00 };
        var ex = Assert.Throws<VbpProtocolException>(() => parser.Feed(bad, 0, bad.Length));
        Assert.Equal("BRG-E001", ex.Code);
        Assert.Equal(0, parser.PendingBytes);
        // Sau lỗi, khung hợp lệ vẫn parse được.
        byte[] good = VbpFrameCodec.Encode(0x01, 9, 0, new byte[] { 0x01 });
        List<VbpFrame> got = parser.Feed(good, 0, good.Length);
        Assert.Single(got);
        Assert.Equal(9u, got[0].RequestId);
    }

    [Fact]
    public void JsonFrame_Roundtrip()
    {
        var value = new Dictionary<string, object?> { { "cmd", "manager.info" }, { "ok", true } };
        byte[] frame = VbpJson.EncodeJsonFrame(VbpFrameType.RequestJson, 5, value, 0);
        VbpFrame decoded = VbpFrameCodec.Decode(frame);
        Assert.Equal(VbpFrameType.RequestJson, decoded.Type);
        System.Text.Json.JsonElement obj = VbpJson.DecodeJsonFrame(decoded);
        Assert.Equal("manager.info", obj.GetProperty("cmd").GetString());
        Assert.True(obj.GetProperty("ok").GetBoolean());
    }

    [Fact]
    public void JsonFrame_RejectsNonObject()
    {
        byte[] payload = System.Text.Encoding.UTF8.GetBytes("[1,2,3]");
        byte[] frame = VbpFrameCodec.Encode(VbpFrameType.RequestJson, 1, 0, payload);
        VbpFrame decoded = VbpFrameCodec.Decode(frame);
        var ex = Assert.Throws<VbpProtocolException>(() => VbpJson.DecodeJsonFrame(decoded));
        Assert.Equal("BRG-E001", ex.Code);
    }

    [Fact]
    public void JsonFrame_RejectsInvalidJson()
    {
        byte[] payload = System.Text.Encoding.UTF8.GetBytes("{khong phai json");
        byte[] frame = VbpFrameCodec.Encode(VbpFrameType.RequestJson, 1, 0, payload);
        VbpFrame decoded = VbpFrameCodec.Decode(frame);
        var ex = Assert.Throws<VbpProtocolException>(() => VbpJson.DecodeJsonFrame(decoded));
        Assert.Equal("BRG-E001", ex.Code);
    }

    [Fact]
    public void Ping_Encode()
    {
        byte[] ping = VbpJson.EncodePing(99);
        VbpFrame decoded = VbpFrameCodec.Decode(ping);
        Assert.Equal(VbpFrameType.Ping, decoded.Type);
        Assert.Equal(99u, decoded.RequestId);
        Assert.Empty(decoded.Payload);
    }
}
