// Test HMAC hello auth (M5 §6.2) + ánh xạ lỗi (M5 §5.6).
using VCS.Bridge.Core;

namespace VCS.Bridge.Tests;

public class VbpAuthTests
{
    [Fact]
    public void ComputeHelloAuth_Deterministic_64Hex()
    {
        string a = VbpAuth.ComputeHelloAuth("secret", "client-1");
        string b = VbpAuth.ComputeHelloAuth("secret", "client-1");
        Assert.Equal(a, b);
        Assert.Equal(64, a.Length);
        Assert.Matches("^[0-9a-f]{64}$", a);
    }

    [Fact]
    public void ComputeHelloAuth_DiffersBySecretAndClient()
    {
        string baseAuth = VbpAuth.ComputeHelloAuth("secret", "client-1");
        Assert.NotEqual(baseAuth, VbpAuth.ComputeHelloAuth("other", "client-1"));
        Assert.NotEqual(baseAuth, VbpAuth.ComputeHelloAuth("secret", "client-2"));
    }

    [Fact]
    public void VerifyHelloAuth_AcceptsCorrect_RejectsWrong()
    {
        string auth = VbpAuth.ComputeHelloAuth("s3cret", "c1");
        Assert.True(VbpAuth.VerifyHelloAuth("s3cret", "c1", auth));
        Assert.False(VbpAuth.VerifyHelloAuth("wrong", "c1", auth));
        Assert.False(VbpAuth.VerifyHelloAuth("s3cret", "c2", auth));
        Assert.False(VbpAuth.VerifyHelloAuth("s3cret", "c1", "00" + auth.Substring(2)));
        Assert.False(VbpAuth.VerifyHelloAuth("s3cret", "c1", ""));
        Assert.False(VbpAuth.VerifyHelloAuth("s3cret", "c1", auth + "00"));
    }

    [Fact]
    public void ComputeHelloAuth_EmptySecret_Throws()
    {
        Assert.Throws<ArgumentException>(() => VbpAuth.ComputeHelloAuth("", "c1"));
    }
}

public class BridgeErrorMapperTests
{
    [Fact]
    public void Map_Passthrough_BridgeError()
    {
        var err = new BridgeError("BRG-E013", "tag không tồn tại: X");
        Assert.Same(err, BridgeErrorMapper.Map(err));
    }

    [Fact]
    public void Map_ProtocolError_KeepsCode()
    {
        var pe = new VbpProtocolException("BRG-E002", "protocol khác vbp/1");
        BridgeError mapped = BridgeErrorMapper.Map(pe);
        Assert.Equal("BRG-E002", mapped.Code);
        Assert.Contains("protocol khác vbp/1", mapped.Message);
    }

    [Fact]
    public void Map_Timeout_ToE010()
    {
        Assert.Equal("BRG-E010", BridgeErrorMapper.Map(new TimeoutException("slow")).Code);
        Assert.Equal("BRG-E010", BridgeErrorMapper.Map(new OperationCanceledException("cancelled")).Code);
    }

    [Fact]
    public void Map_Unknown_ToE001()
    {
        BridgeError mapped = BridgeErrorMapper.Map(new InvalidOperationException("boom"));
        Assert.Equal("BRG-E001", mapped.Code);
        Assert.Contains("InvalidOperationException", mapped.Message);
    }

    [Theory]
    [InlineData("SREC_TIMEOUT", "BRG-E010")]
    [InlineData("SREC_INSTANCE_NOT_RUNNING", "BRG-E011")]
    [InlineData("SREC_DOES_NOT_EXIST", "BRG-E012")]
    [InlineData("SREC_TYPE_MISMATCH", "BRG-E014")]
    [InlineData("SREC_NOT_UP_TO_DATE", "BRG-E015")]
    [InlineData("SREC_SOMETHING_ELSE", "BRG-E001")]
    [InlineData("", "BRG-E001")]
    public void MapPlcSimRuntimeError_Table(string srec, string expected)
    {
        Assert.Equal(expected, BridgeErrorMapper.MapPlcSimRuntimeError(srec));
    }
}
