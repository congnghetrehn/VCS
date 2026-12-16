// Test mã hóa sym nhị phân (M5 §6.2, ADR 0011). Golden byte tính tay.
using VCS.Bridge.Core;

namespace VCS.Bridge.Tests;

public class VbpSymTests
{
    [Fact]
    public void EncodeSym_GoldenBytes_Bool()
    {
        // u16 nameLen=3 | "RUN" | tag 0x00 | value 0x01 (khớp encodeSymWrite phía TS).
        byte[] encoded = VbpSym.EncodeSym(new SymValue { Name = "RUN", Type = "Bool", Value = true });
        Assert.Equal(new byte[] { 0x00, 0x03, 0x52, 0x55, 0x4e, 0x00, 0x01 }, encoded);
    }

    [Fact]
    public void StepPayload_DecodesTsClientBytes_EmptyWrites()
    {
        // Byte y hệt BridgeClient TS gửi cho step('plc-p', 1, []):
        // u32 idLen=5 | "plc-p" | u32 cycles=1 | u16 count=0.
        // (Hồi quy: bản đầu đọc count u32 nên lỗi BRG-E001 ở frame này.)
        byte[] tsBytes =
        {
            0x00, 0x00, 0x00, 0x05, 0x70, 0x6c, 0x63, 0x2d, 0x70,
            0x00, 0x00, 0x00, 0x01,
            0x00, 0x00,
        };
        VbpSym.DecodeStepPayload(tsBytes, out string id, out uint cycles, out List<SymValue> writes);
        Assert.Equal("plc-p", id);
        Assert.Equal(1u, cycles);
        Assert.Empty(writes);
    }

    [Fact]
    public void StepPayload_DecodesTsClientBytes_WithWrites()
    {
        // Byte y hệt BridgeClient TS gửi cho step('plc-p', 2, [IN_START=true]):
        // u32 idLen=5 | "plc-p" | u32 cycles=2 | u16 count=1
        //   | u16 nameLen=8 | "IN_START" | tag 0x00 | value 0x01.
        byte[] tsBytes =
        {
            0x00, 0x00, 0x00, 0x05, 0x70, 0x6c, 0x63, 0x2d, 0x70,
            0x00, 0x00, 0x00, 0x02,
            0x00, 0x01,
            0x00, 0x08, 0x49, 0x4e, 0x5f, 0x53, 0x54, 0x41, 0x52, 0x54, 0x00, 0x01,
        };
        VbpSym.DecodeStepPayload(tsBytes, out string id, out uint cycles, out List<SymValue> writes);
        Assert.Equal("plc-p", id);
        Assert.Equal(2u, cycles);
        Assert.Single(writes);
        Assert.Equal("IN_START", writes[0].Name);
        Assert.Equal(true, writes[0].Value);
    }

    [Fact]
    public void EncodeStepResponse_TsBytes()
    {
        // Response server gửi phải giải mã được bằng decodeStepResponse phía TS:
        // i64 virtualTimeNs=10_000_000 | u16 count=1 | sym RUN (u16 len 3 | tag 0 | 1).
        byte[] encoded = VbpSym.EncodeStepResponse(10_000_000L, new List<SymValue>
        {
            new SymValue { Name = "RUN", Type = "Bool", Value = true },
        });
        Assert.Equal(new byte[]
        {
            0x00, 0x00, 0x00, 0x00, 0x00, 0x98, 0x96, 0x80,
            0x00, 0x01,
            0x00, 0x03, 0x52, 0x55, 0x4e, 0x00, 0x01,
        }, encoded);
    }

    [Fact]
    public void EncodeDecodeSym_Roundtrip_AllTypes()
    {
        var cases = new SymValue[]
        {
            new SymValue { Name = "B", Type = "Bool", Value = true },
            new SymValue { Name = "B2", Type = "Bool", Value = false },
            new SymValue { Name = "I", Type = "Int", Value = 0L },
            new SymValue { Name = "I2", Type = "Int", Value = -2147483648L },
            new SymValue { Name = "I3", Type = "Int", Value = 2147483647L },
            new SymValue { Name = "R", Type = "Real", Value = 1.5 },
            new SymValue { Name = "R2", Type = "Real", Value = -0.25 },
            new SymValue { Name = "S", Type = "String", Value = "hello" },
            new SymValue { Name = "S2", Type = "String", Value = "" },
            new SymValue { Name = "S3", Type = "String", Value = "tiếng Việt ✓" },
        };
        foreach (SymValue s in cases)
        {
            byte[] encoded = VbpSym.EncodeSym(s);
            SymValue decoded = VbpSym.DecodeSym(encoded, 0, out int next);
            Assert.Equal(encoded.Length, next);
            Assert.Equal(s.Name, decoded.Name);
            Assert.Equal(s.Type, decoded.Type);
            if (s.Type == "Real")
            {
                Assert.Equal((float)(double)s.Value!, (float)(double)decoded.Value!);
            }
            else
            {
                Assert.Equal(s.Value, decoded.Value);
            }
        }
    }

    [Fact]
    public void EncodeSym_RejectsWrongValueType()
    {
        Assert.Throws<VbpProtocolException>(() =>
            VbpSym.EncodeSym(new SymValue { Name = "B", Type = "Bool", Value = 1L }));
        Assert.Throws<VbpProtocolException>(() =>
            VbpSym.EncodeSym(new SymValue { Name = "I", Type = "Int", Value = 1.5 }));
        Assert.Throws<VbpProtocolException>(() =>
            VbpSym.EncodeSym(new SymValue { Name = "I", Type = "Int", Value = 2147483648L }));
        Assert.Throws<VbpProtocolException>(() =>
            VbpSym.EncodeSym(new SymValue { Name = "S", Type = "String", Value = 3L }));
        Assert.Throws<ArgumentException>(() =>
            VbpSym.EncodeSym(new SymValue { Name = "X", Type = "DWord", Value = 1L }));
    }

    [Fact]
    public void DecodeSym_RejectsBadTag()
    {
        byte[] encoded = VbpSym.EncodeSym(new SymValue { Name = "B", Type = "Bool", Value = true });
        encoded[encoded.Length - 2] = 0x09; // typeTag lạ
        var ex = Assert.Throws<VbpProtocolException>(() => VbpSym.DecodeSym(encoded, 0, out _));
        Assert.Equal("BRG-E001", ex.Code);
    }

    [Fact]
    public void DecodeSym_RejectsBadBoolByte()
    {
        byte[] encoded = VbpSym.EncodeSym(new SymValue { Name = "B", Type = "Bool", Value = true });
        encoded[encoded.Length - 1] = 0x02;
        var ex = Assert.Throws<VbpProtocolException>(() => VbpSym.DecodeSym(encoded, 0, out _));
        Assert.Equal("BRG-E001", ex.Code);
    }

    [Fact]
    public void SymList_Roundtrip_AndRejectsTrailingBytes()
    {
        var list = new List<SymValue>
        {
            new SymValue { Name = "A", Type = "Bool", Value = true },
            new SymValue { Name = "B", Type = "Int", Value = 42L },
            new SymValue { Name = "C", Type = "String", Value = "x" },
        };
        byte[] encoded = VbpSym.EncodeSymList(list);
        List<SymValue> decoded = VbpSym.DecodeSymList(encoded, 0);
        Assert.Equal(3, decoded.Count);
        Assert.Equal("A", decoded[0].Name);
        Assert.Equal(42L, decoded[1].Value);
        Assert.Equal("x", decoded[2].Value);

        byte[] trailing = new byte[encoded.Length + 1];
        Array.Copy(encoded, trailing, encoded.Length);
        var ex = Assert.Throws<VbpProtocolException>(() => VbpSym.DecodeSymList(trailing, 0));
        Assert.Equal("BRG-E001", ex.Code);
    }

    [Fact]
    public void IoExchange_Roundtrip()
    {
        byte[] input = { 0x01, 0x80 };
        byte[] output = { 0x03 };
        byte[] encoded = VbpSym.EncodeIoExchange(input, output);
        VbpSym.DecodeIoExchange(encoded, out byte[] in2, out byte[] out2);
        Assert.Equal(input, in2);
        Assert.Equal(output, out2);
    }

    [Fact]
    public void IoExchangeRequest_Roundtrip()
    {
        byte[] input = { 0xFF };
        byte[] encoded = VbpSym.EncodeIoExchangeRequest("plc-1", input);
        VbpSym.DecodeIoExchangeRequest(encoded, out string id, out byte[] in2);
        Assert.Equal("plc-1", id);
        Assert.Equal(input, in2);
    }

    [Fact]
    public void StepPayload_Roundtrip()
    {
        var writes = new List<SymValue>
        {
            new SymValue { Name = "IN_START", Type = "Bool", Value = true },
            new SymValue { Name = "CNT", Type = "Int", Value = 5L },
        };
        byte[] encoded = VbpSym.EncodeStepPayload("plc-1", 3, writes);
        VbpSym.DecodeStepPayload(encoded, out string id, out uint cycles, out List<SymValue> w2);
        Assert.Equal("plc-1", id);
        Assert.Equal(3u, cycles);
        Assert.Equal(2, w2.Count);
        Assert.Equal(true, w2[0].Value);
        Assert.Equal(5L, w2[1].Value);
    }

    [Fact]
    public void StepPayload_RejectsCyclesZero()
    {
        byte[] encoded = VbpSym.EncodeStepPayload("plc-1", 1, new List<SymValue>());
        // Sửa cycles thành 0 trong payload.
        encoded[4 + "plc-1".Length + 3] = 0;
        var ex = Assert.Throws<VbpProtocolException>(() =>
            VbpSym.DecodeStepPayload(encoded, out _, out _, out _));
        Assert.Equal("BRG-E001", ex.Code);
        Assert.Throws<ArgumentException>(() =>
            VbpSym.EncodeStepPayload("plc-1", 0, new List<SymValue>()));
    }

    [Fact]
    public void StepResponse_Roundtrip()
    {
        var reads = new List<SymValue>
        {
            new SymValue { Name = "RUN", Type = "Bool", Value = true },
            new SymValue { Name = "CNT", Type = "Int", Value = 7L },
        };
        byte[] encoded = VbpSym.EncodeStepResponse(10_000_000L, reads);
        VbpSym.DecodeStepResponse(encoded, out long vt, out List<SymValue> r2);
        Assert.Equal(10_000_000L, vt);
        Assert.Equal(2, r2.Count);
        Assert.Equal(true, r2[0].Value);
        Assert.Equal(7L, r2[1].Value);
    }

    [Fact]
    public void StepResponse_RejectsNegativeVirtualTime()
    {
        Assert.Throws<ArgumentException>(() =>
            VbpSym.EncodeStepResponse(-1, new List<SymValue>()));
    }
}
