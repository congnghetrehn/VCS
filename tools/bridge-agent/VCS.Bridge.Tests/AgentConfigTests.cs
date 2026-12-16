// Test đọc cấu hình agent (M5 §5.7).
using VCS.Bridge.Core;

namespace VCS.Bridge.Tests;

public class AgentConfigTests : IDisposable
{
    private readonly List<string> _tempFiles = new List<string>();

    public void Dispose()
    {
        foreach (string f in _tempFiles)
        {
            try
            {
                File.Delete(f);
            }
            catch
            {
                // Bỏ qua.
            }
        }
    }

    private string WriteTemp(string content)
    {
        string path = Path.Combine(Path.GetTempPath(), "bridge-agent-test-" + Guid.NewGuid().ToString("N") + ".json");
        File.WriteAllText(path, content);
        _tempFiles.Add(path);
        return path;
    }

    [Fact]
    public void Load_MissingFile_Defaults()
    {
        AgentConfig cfg = AgentConfig.Load(Path.Combine(Path.GetTempPath(), "khong-ton-tai-" + Guid.NewGuid() + ".json"));
        Assert.Equal("127.0.0.1", cfg.ListenHost);
        Assert.Equal(4850, cfg.ListenPort);
        Assert.Equal("fake", cfg.Backend);
        Assert.Equal(5000, cfg.CommandTimeoutMs);
        Assert.Equal("vbp/1", cfg.ApiVersion);
        Assert.False(cfg.DestroyOnExit);
        Assert.Equal("VCS_BRIDGE_TOKEN", cfg.TokenEnv);
    }

    [Fact]
    public void Load_FullConfig()
    {
        string path = WriteTemp(@"{""listenHost"": ""0.0.0.0"", ""listenPort"": 0, ""backend"": ""fake"", ""commandTimeoutMs"": 2000, ""destroyOnExit"": true, ""logLevel"": ""warn"", ""tokenEnv"": ""MY_TOKEN""}");
        AgentConfig cfg = AgentConfig.Load(path);
        Assert.Equal("0.0.0.0", cfg.ListenHost);
        Assert.Equal(0, cfg.ListenPort);
        Assert.Equal(2000, cfg.CommandTimeoutMs);
        Assert.True(cfg.DestroyOnExit);
        Assert.Equal("warn", cfg.LogLevel);
        Assert.Equal("MY_TOKEN", cfg.TokenEnv);
    }

    [Fact]
    public void Load_InvalidJson_Throws()
    {
        string path = WriteTemp("{khong phai json");
        Assert.Throws<InvalidOperationException>(() => AgentConfig.Load(path));
    }

    [Fact]
    public void Load_NotAnObject_Throws()
    {
        string path = WriteTemp("[1,2,3]");
        Assert.Throws<InvalidOperationException>(() => AgentConfig.Load(path));
    }

    [Fact]
    public void Load_BadPort_Throws()
    {
        string path = WriteTemp(@"{""listenPort"": 70000}");
        Assert.Throws<InvalidOperationException>(() => AgentConfig.Load(path));
    }

    [Fact]
    public void Load_BadTimeout_Throws()
    {
        string path = WriteTemp(@"{""commandTimeoutMs"": 0}");
        Assert.Throws<InvalidOperationException>(() => AgentConfig.Load(path));
    }

    [Fact]
    public void ResolveToken_FromEnv()
    {
        string path = WriteTemp(@"{""tokenEnv"": ""VCS_BRIDGE_TEST_TOKEN_XYZ""}");
        AgentConfig cfg = AgentConfig.Load(path);
        Assert.Null(cfg.ResolveToken());
        Environment.SetEnvironmentVariable("VCS_BRIDGE_TEST_TOKEN_XYZ", "tok-123");
        try
        {
            Assert.Equal("tok-123", cfg.ResolveToken());
        }
        finally
        {
            Environment.SetEnvironmentVariable("VCS_BRIDGE_TEST_TOKEN_XYZ", null);
        }
    }
}
