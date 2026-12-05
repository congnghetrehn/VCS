// Chương trình mặc định của Fake instance — mirror chương trình latch của
// fake TS (packages/comms/test/fixtures/fake-bridge-agent.ts):
//   LATCH %M0.0 := (IN_START OR LATCH) AND NOT IN_STOP
//   RUN %Q0.0 := LATCH
//   CNT %MW2 += 1 / scan
// (M5 §5.5: fake giả lập một chương trình latch + counter đơn giản.)
namespace VCS.Bridge.Fake;

public static class FakeDefaultScript
{
    public const string Json = @"{
  ""tags"": [
    { ""name"": ""IN_START"", ""type"": ""Bool"", ""address"": ""%I0.0"" },
    { ""name"": ""IN_STOP"", ""type"": ""Bool"", ""address"": ""%I0.1"" },
    { ""name"": ""RUN"", ""type"": ""Bool"", ""address"": ""%Q0.0"" },
    { ""name"": ""CNT"", ""type"": ""Int"", ""address"": ""%MW2"" }
  ],
  ""rules"": [
    { ""assign"": { ""target"": ""%M0.0"", ""value"": { ""and"": [ { ""or"": [ { ""ref"": ""IN_START"" }, { ""ref"": ""%M0.0"" } ] }, { ""not"": { ""ref"": ""IN_STOP"" } } ] } } },
    { ""assign"": { ""target"": ""RUN"", ""value"": { ""ref"": ""%M0.0"" } } },
    { ""increment"": { ""target"": ""CNT"" } }
  ]
}";

    /// <summary>Script mặc định đã parse (parse mỗi lần gọi — rẻ, dùng lúc tạo instance).</summary>
    public static FakeScript Parse()
    {
        return FakeScript.Parse(Json);
    }
}
