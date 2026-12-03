// Test script logic JSON (ADR 0012): parse + latch timeline tính tay + timer.
using VCS.Bridge.Core;
using VCS.Bridge.Fake;

namespace VCS.Bridge.Tests;

public class FakeLogicTests
{
    [Fact]
    public void Parse_DefaultScript()
    {
        FakeScript script = FakeDefaultScript.Parse();
        Assert.Equal(4, script.Tags.Count);
        Assert.Equal(3, script.Rules.Count);
        Assert.Equal("IN_START", script.Tags[0].Name);
        Assert.Equal("Bool", script.Tags[0].Type);
        Assert.Equal("%MW2", script.Tags[3].Address!.ToString());
    }

    [Theory]
    [InlineData(@"{""tags"": [{""name"": ""A"", ""type"": ""Bool"", ""address"": ""%I0.0""}, {""name"": ""A"", ""type"": ""Bool"", ""address"": ""%I0.1""}]}")]
    [InlineData(@"{""tags"": [{""name"": ""A"", ""type"": ""Word"", ""address"": ""%I0.0""}]}")]
    [InlineData(@"{""tags"": [{""name"": ""A"", ""type"": ""Bool"", ""address"": ""%MW0""}]}")]
    [InlineData(@"{""tags"": [{""name"": ""A"", ""type"": ""Int"", ""address"": ""%I0.0""}]}")]
    [InlineData(@"{""tags"": [{""name"": ""A"", ""type"": ""Real"", ""address"": ""%MW0""}]}")]
    [InlineData(@"{""tags"": [{""name"": ""A"", ""type"": ""String"", ""address"": ""%MB0""}]}")]
    [InlineData(@"{""rules"": [{""assign"": {""target"": ""NOPE"", ""value"": {""const"": true}}}]}")]
    [InlineData(@"{""rules"": [{""assign"": {""target"": ""%M0.0"", ""value"": {""xor"": []}}}]}")]
    [InlineData(@"{""rules"": [{""wait"": {}}]}")]
    [InlineData(@"{""tags"": ""khong phai mang""}")]
    public void Parse_Invalid_Throws(string json)
    {
        Assert.Throws<ArgumentException>(() => FakeScript.Parse(json));
    }

    [Fact]
    public void Parse_InvalidJson_Throws()
    {
        Assert.Throws<ArgumentException>(() => FakeScript.Parse("{khong phai json"));
        Assert.Throws<ArgumentException>(() => FakeScript.Parse("[1,2]"));
    }

    /// <summary>
    /// Timeline latch tính tay (scan 10 ms, chương trình mặc định):
    /// scan 1: IN_START=1 → LATCH=1, RUN=1, CNT=1.
    /// scan 2: IN_START=0 → LATCH giữ 1, RUN=1, CNT=2.
    /// scan 3: IN_STOP=1 → LATCH=0, RUN=0, CNT=3.
    /// scan 4: IN_STOP=0, IN_START=0 → LATCH giữ 0, RUN=0, CNT=4.
    /// </summary>
    [Fact]
    public void LatchProgram_Timeline()
    {
        FakeBackend backend = new FakeBackend();
        backend.CreateInstance("plc-1", 10);
        backend.PowerOn("plc-1");
        backend.Run("plc-1");

        backend.MemWrite("plc-1", "%I0.0", true);
        backend.Step("plc-1", 1, new List<SymValue>());
        Assert.Equal(true, backend.MemRead("plc-1", "RUN"));
        Assert.Equal(1L, backend.MemRead("plc-1", "CNT"));

        backend.MemWrite("plc-1", "%I0.0", false);
        backend.Step("plc-1", 1, new List<SymValue>());
        Assert.Equal(true, backend.MemRead("plc-1", "RUN"));
        Assert.Equal(2L, backend.MemRead("plc-1", "CNT"));

        backend.MemWrite("plc-1", "%I0.1", true);
        backend.Step("plc-1", 1, new List<SymValue>());
        Assert.Equal(false, backend.MemRead("plc-1", "RUN"));
        Assert.Equal(3L, backend.MemRead("plc-1", "CNT"));

        backend.MemWrite("plc-1", "%I0.1", false);
        backend.Step("plc-1", 1, new List<SymValue>());
        Assert.Equal(false, backend.MemRead("plc-1", "RUN"));
        Assert.Equal(4L, backend.MemRead("plc-1", "CNT"));
    }

    [Fact]
    public void TimerRule_PresetAndReset()
    {
        string json = @"{
          ""tags"": [
            { ""name"": ""IN"", ""type"": ""Bool"", ""address"": ""%I0.0"" },
            { ""name"": ""OUT"", ""type"": ""Bool"", ""address"": ""%Q0.0"" }
          ],
          ""rules"": [
            { ""timer"": { ""output"": ""OUT"", ""input"": { ""ref"": ""IN"" }, ""presetMs"": 30 } }
          ]
        }";
        FakeBackend backend = new FakeBackend();
        backend.SetScript(FakeScript.Parse(json));
        backend.CreateInstance("plc-t", 10);
        backend.PowerOn("plc-t");
        backend.Run("plc-t");

        backend.MemWrite("plc-t", "IN", true);
        backend.Step("plc-t", 2, new List<SymValue>());
        Assert.Equal(false, backend.MemRead("plc-t", "OUT")); // 20 ms < 30 ms
        backend.Step("plc-t", 1, new List<SymValue>());
        Assert.Equal(true, backend.MemRead("plc-t", "OUT")); // 30 ms >= 30 ms
        backend.MemWrite("plc-t", "IN", false);
        backend.Step("plc-t", 1, new List<SymValue>());
        Assert.Equal(false, backend.MemRead("plc-t", "OUT")); // input false → reset
        backend.MemWrite("plc-t", "IN", true);
        backend.Step("plc-t", 2, new List<SymValue>());
        Assert.Equal(false, backend.MemRead("plc-t", "OUT")); // đếm lại từ 0: 20 ms
    }

    [Fact]
    public void AssignConst_And_Or_Not()
    {
        string json = @"{
          ""tags"": [
            { ""name"": ""A"", ""type"": ""Bool"", ""address"": ""%I0.0"" },
            { ""name"": ""B"", ""type"": ""Bool"", ""address"": ""%I0.1"" },
            { ""name"": ""C"", ""type"": ""Bool"", ""address"": ""%Q0.0"" }
          ],
          ""rules"": [
            { ""assign"": { ""target"": ""C"", ""value"": { ""and"": [ { ""ref"": ""A"" }, { ""not"": { ""ref"": ""B"" } } ] } } }
          ]
        }";
        FakeBackend backend = new FakeBackend();
        backend.SetScript(FakeScript.Parse(json));
        backend.CreateInstance("plc-e", 10);
        backend.PowerOn("plc-e");
        backend.Run("plc-e");
        backend.MemWrite("plc-e", "A", true);
        backend.MemWrite("plc-e", "B", false);
        backend.Step("plc-e", 1, new List<SymValue>());
        Assert.Equal(true, backend.MemRead("plc-e", "C"));
        backend.MemWrite("plc-e", "B", true);
        backend.Step("plc-e", 1, new List<SymValue>());
        Assert.Equal(false, backend.MemRead("plc-e", "C"));
    }
}
