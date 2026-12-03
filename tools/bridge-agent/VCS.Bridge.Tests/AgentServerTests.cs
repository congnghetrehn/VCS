// Test AgentServer qua TCP loopback thật (M5 §5.2–§5.3): hello/auth,
// dispatch JSON + nhị phân, lỗi giao thức đóng kết nối, tối đa 4 client, event.
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using VCS.Bridge.Core;
using VCS.Bridge.Fake;

namespace VCS.Bridge.Tests;

public class AgentServerTests : IDisposable
{
    private readonly List<AgentServer> _servers = new List<AgentServer>();
    private readonly List<string> _envVars = new List<string>();

    public void Dispose()
    {
        foreach (AgentServer s in _servers)
        {
            try
            {
                s.Dispose();
            }
            catch
            {
                // Bỏ qua.
            }
        }
        foreach (string v in _envVars)
        {
            Environment.SetEnvironmentVariable(v, null);
        }
    }

    private (AgentServer Server, FakeBackend Backend, int Port) StartServer(string? token = null)
    {
        FakeBackend backend = new FakeBackend();
        AgentConfig config = new AgentConfig
        {
            ListenHost = "127.0.0.1",
            ListenPort = 0,
            CommandTimeoutMs = 5000,
        };
        if (token != null)
        {
            string envName = "VCS_BRIDGE_TEST_" + Guid.NewGuid().ToString("N");
            config.TokenEnv = envName;
            Environment.SetEnvironmentVariable(envName, token);
            _envVars.Add(envName);
        }
        BridgeLogger log = new BridgeLogger("error", null);
        AgentServer server = new AgentServer(backend, config, log);
        server.StartAsync().GetAwaiter().GetResult();
        _servers.Add(server);
        return (server, backend, server.BoundPort);
    }

    private static void ExpectClosed(VbpTestClient client)
    {
        try
        {
            client.ReadFrame(3000);
            Assert.Fail("kỳ vọng kết nối đã đóng, nhưng server vẫn trả khung");
        }
        catch (IOException)
        {
            // Kỳ vọng: server đóng kết nối.
        }
    }

    [Fact]
    public void Hello_NoToken_Loopback_Ok()
    {
        var (server, backend, port) = StartServer();
        using VbpTestClient client = new VbpTestClient("127.0.0.1", port);
        JsonElement hello = client.Hello("c1");
        Assert.Equal("vbp/1", hello.GetProperty("protocol").GetString());
    }

    [Fact]
    public void Hello_WithToken_CorrectAuth_Ok()
    {
        var (server, backend, port) = StartServer("s3cret");
        using VbpTestClient client = new VbpTestClient("127.0.0.1", port);
        string auth = VbpAuth.ComputeHelloAuth("s3cret", "c1");
        JsonElement hello = client.Hello("c1", auth);
        Assert.Equal("vbp/1", hello.GetProperty("protocol").GetString());
    }

    [Fact]
    public void Hello_WithToken_WrongAuth_Closes()
    {
        var (server, backend, port) = StartServer("s3cret");
        using VbpTestClient client = new VbpTestClient("127.0.0.1", port);
        client.SendFrame(VbpJson.EncodeJsonFrame(VbpFrameType.RequestJson, 1,
            new Dictionary<string, object?> { { "cmd", "hello" }, { "clientId", "c1" }, { "auth", "sai" } }, 0));
        ExpectClosed(client);
    }

    [Fact]
    public void Hello_WithToken_NoAuth_Closes()
    {
        var (server, backend, port) = StartServer("s3cret");
        using VbpTestClient client = new VbpTestClient("127.0.0.1", port);
        client.SendFrame(VbpJson.EncodeJsonFrame(VbpFrameType.RequestJson, 1,
            new Dictionary<string, object?> { { "cmd", "hello" }, { "clientId", "c1" } }, 0));
        ExpectClosed(client);
    }

    [Fact]
    public void Hello_WrongProtocol_Closes()
    {
        var (server, backend, port) = StartServer();
        using VbpTestClient client = new VbpTestClient("127.0.0.1", port);
        client.SendFrame(VbpJson.EncodeJsonFrame(VbpFrameType.RequestJson, 1,
            new Dictionary<string, object?> { { "cmd", "hello" }, { "clientId", "c1" }, { "protocol", 2 } }, 0));
        ExpectClosed(client);
    }

    [Fact]
    public void Hello_MissingClientId_Closes()
    {
        var (server, backend, port) = StartServer();
        using VbpTestClient client = new VbpTestClient("127.0.0.1", port);
        client.SendFrame(VbpJson.EncodeJsonFrame(VbpFrameType.RequestJson, 1,
            new Dictionary<string, object?> { { "cmd", "hello" } }, 0));
        ExpectClosed(client);
    }

    [Fact]
    public void CommandBeforeHello_Closes()
    {
        var (server, backend, port) = StartServer();
        using VbpTestClient client = new VbpTestClient("127.0.0.1", port);
        client.SendFrame(VbpJson.EncodeJsonFrame(VbpFrameType.RequestJson, 1,
            new Dictionary<string, object?> { { "cmd", "manager.info" } }, 0));
        ExpectClosed(client);
    }

    [Fact]
    public void UnknownCommand_JsonError_StaysOpen()
    {
        var (server, backend, port) = StartServer();
        using VbpTestClient client = new VbpTestClient("127.0.0.1", port);
        client.Hello("c1");
        (string code, string message) = client.RequestJsonExpectError("lenh.la", null);
        Assert.Equal("BRG-E001", code);
        Assert.Contains("lenh.la", message);
        // Kết nối còn mở: manager.info vẫn trả lời.
        JsonElement info = client.RequestJson("manager.info");
        Assert.Equal("fake", info.GetProperty("backend").GetString());
    }

    [Fact]
    public void ManagerInfo_Shape()
    {
        var (server, backend, port) = StartServer();
        using VbpTestClient client = new VbpTestClient("127.0.0.1", port);
        client.Hello("c1");
        JsonElement info = client.RequestJson("manager.info");
        Assert.Equal("fake", info.GetProperty("backend").GetString());
        Assert.Equal("vbp/1", info.GetProperty("apiVersion").GetString());
        Assert.False(string.IsNullOrEmpty(info.GetProperty("agentVersion").GetString()));
    }

    [Fact]
    public void InstanceLifecycle_OverWire()
    {
        var (server, backend, port) = StartServer();
        using VbpTestClient client = new VbpTestClient("127.0.0.1", port);
        client.Hello("c1");

        JsonElement created = client.RequestJson("instance.create",
            new Dictionary<string, object?> { { "id", "plc-1" }, { "scanPeriodMs", 10L } });
        Assert.Equal("plc-1", created.GetProperty("id").GetString());

        JsonElement state = client.RequestJson("instance.state",
            new Dictionary<string, object?> { { "id", "plc-1" } });
        Assert.Equal("created", state.GetProperty("state").GetString());
        Assert.Equal("0", state.GetProperty("virtualTimeNs").GetString());
        Assert.Equal(0, state.GetProperty("scanCount").GetInt32());
        Assert.False(state.GetProperty("adopted").GetBoolean());

        JsonElement powered = client.RequestJson("instance.power-on",
            new Dictionary<string, object?> { { "id", "plc-1" } });
        Assert.Equal("stopped", powered.GetProperty("state").GetString());

        JsonElement running = client.RequestJson("instance.run",
            new Dictionary<string, object?> { { "id", "plc-1" } });
        Assert.Equal("running", running.GetProperty("state").GetString());

        JsonElement list = client.RequestJson("instance.list");
        Assert.Equal(1, list.GetProperty("instances").GetArrayLength());

        JsonElement destroyed = client.RequestJson("instance.destroy",
            new Dictionary<string, object?> { { "id", "plc-1" } });
        Assert.Equal("plc-1", destroyed.GetProperty("id").GetString());

        (string code, _) = client.RequestJsonExpectError("instance.state",
            new Dictionary<string, object?> { { "id", "plc-1" } });
        Assert.Equal("BRG-E012", code);
    }

    [Fact]
    public void TagsAndMem_OverWire()
    {
        var (server, backend, port) = StartServer();
        using VbpTestClient client = new VbpTestClient("127.0.0.1", port);
        client.Hello("c1");
        client.RequestJson("instance.create", new Dictionary<string, object?> { { "id", "plc-1" } });
        client.RequestJson("instance.power-on", new Dictionary<string, object?> { { "id", "plc-1" } });
        client.RequestJson("instance.run", new Dictionary<string, object?> { { "id", "plc-1" } });

        JsonElement tags = client.RequestJson("tags.list",
            new Dictionary<string, object?> { { "id", "plc-1" } });
        Assert.Equal(4, tags.GetProperty("tags").GetArrayLength());
        Assert.Equal("IN_START", tags.GetProperty("tags")[0].GetProperty("name").GetString());

        client.RequestJson("tags.write", new Dictionary<string, object?>
        {
            { "id", "plc-1" },
            { "writes", new List<Dictionary<string, object?>> { new Dictionary<string, object?> { { "ref", "IN_START" }, { "value", true } } } },
        });
        JsonElement read = client.RequestJson("tags.read", new Dictionary<string, object?>
        {
            { "id", "plc-1" },
            { "refs", new List<string> { "IN_START", "RUN" } },
        });
        Assert.True(read.GetProperty("values")[0].GetProperty("value").GetBoolean());
        Assert.False(read.GetProperty("values")[1].GetProperty("value").GetBoolean());

        (string code, _) = client.RequestJsonExpectError("tags.read", new Dictionary<string, object?>
        {
            { "id", "plc-1" },
            { "refs", new List<string> { "KHONG_CO" } },
        });
        Assert.Equal("BRG-E013", code);

        JsonElement mem = client.RequestJson("mem.read", new Dictionary<string, object?>
        {
            { "id", "plc-1" },
            { "ref", "CNT" },
        });
        Assert.Equal(0L, mem.GetProperty("value").GetInt64());
        client.RequestJson("mem.write", new Dictionary<string, object?>
        {
            { "id", "plc-1" },
            { "ref", "CNT" },
            { "value", 9L },
        });
        JsonElement mem2 = client.RequestJson("mem.read", new Dictionary<string, object?>
        {
            { "id", "plc-1" },
            { "ref", "CNT" },
        });
        Assert.Equal(9L, mem2.GetProperty("value").GetInt64());

        JsonElement layout = client.RequestJson("io.layout",
            new Dictionary<string, object?> { { "id", "plc-1" } });
        Assert.Equal(1, layout.GetProperty("inputBytes").GetInt32());
        Assert.Equal(1, layout.GetProperty("outputBytes").GetInt32());
    }

    [Fact]
    public void IoExchange_And_Step_OverWire()
    {
        var (server, backend, port) = StartServer();
        using VbpTestClient client = new VbpTestClient("127.0.0.1", port);
        client.Hello("c1");
        client.RequestJson("instance.create", new Dictionary<string, object?> { { "id", "plc-1" }, { "scanPeriodMs", 10L } });
        client.RequestJson("instance.power-on", new Dictionary<string, object?> { { "id", "plc-1" } });
        client.RequestJson("instance.run", new Dictionary<string, object?> { { "id", "plc-1" } });

        byte[] ioPayload = VbpSym.EncodeIoExchangeRequest("plc-1", new byte[] { 0x01 });
        VbpFrame ioFrame = client.RequestBinary(VbpFrameType.IoExchange, ioPayload);
        Assert.Equal(VbpFrameType.IoExchange, ioFrame.Type);
        VbpSym.DecodeIoExchange(ioFrame.Payload, out byte[] inEcho, out byte[] outImage);
        Assert.Equal(new byte[] { 0x01 }, inEcho);
        Assert.Equal(new byte[] { 0x00 }, outImage);

        // Step 1 chu kỳ, ghi IN_START=true (đã bật qua ảnh) → RUN=true, CNT=1.
        var writes = new List<SymValue>();
        byte[] stepPayload = VbpSym.EncodeStepPayload("plc-1", 1, writes);
        VbpFrame stepFrame = client.RequestBinary(VbpFrameType.Step, stepPayload);
        Assert.Equal(VbpFrameType.Step, stepFrame.Type);
        VbpSym.DecodeStepResponse(stepFrame.Payload, out long vt, out List<SymValue> reads);
        Assert.Equal(10_000_000L, vt);
        Assert.Empty(reads);

        JsonElement run = client.RequestJson("tags.read", new Dictionary<string, object?>
        {
            { "id", "plc-1" },
            { "refs", new List<string> { "RUN", "CNT" } },
        });
        Assert.True(run.GetProperty("values")[0].GetProperty("value").GetBoolean());
        Assert.Equal(1L, run.GetProperty("values")[1].GetProperty("value").GetInt64());
    }

    [Fact]
    public void Step_WithWrites_OverWire()
    {
        var (server, backend, port) = StartServer();
        using VbpTestClient client = new VbpTestClient("127.0.0.1", port);
        client.Hello("c1");
        client.RequestJson("instance.create", new Dictionary<string, object?> { { "id", "plc-1" }, { "scanPeriodMs", 10L } });
        client.RequestJson("instance.power-on", new Dictionary<string, object?> { { "id", "plc-1" } });
        client.RequestJson("instance.run", new Dictionary<string, object?> { { "id", "plc-1" } });

        var writes = new List<SymValue> { new SymValue { Name = "IN_START", Type = "Bool", Value = true } };
        byte[] stepPayload = VbpSym.EncodeStepPayload("plc-1", 2, writes);
        VbpFrame stepFrame = client.RequestBinary(VbpFrameType.Step, stepPayload);
        VbpSym.DecodeStepResponse(stepFrame.Payload, out long vt, out List<SymValue> reads);
        Assert.Equal(20_000_000L, vt);
        Assert.Single(reads);
        Assert.Equal("IN_START", reads[0].Name);
        Assert.Equal(true, reads[0].Value);
    }

    [Fact]
    public void Binary_UnknownInstance_JsonError_StaysOpen()
    {
        var (server, backend, port) = StartServer();
        using VbpTestClient client = new VbpTestClient("127.0.0.1", port);
        client.Hello("c1");
        byte[] stepPayload = VbpSym.EncodeStepPayload("khong-co", 1, new List<SymValue>());
        VbpFrame frame = client.RequestBinary(VbpFrameType.Step, stepPayload);
        Assert.Equal(VbpFrameType.ResponseJson, frame.Type);
        Assert.Equal(VbpFlag.Error, frame.Flags);
        JsonElement obj = VbpJson.DecodeJsonFrame(frame);
        Assert.False(obj.GetProperty("ok").GetBoolean());
        Assert.Equal("BRG-E012", obj.GetProperty("code").GetString());
        // Kết nối còn mở.
        JsonElement info = client.RequestJson("manager.info");
        Assert.Equal("fake", info.GetProperty("backend").GetString());
    }

    [Fact]
    public void Step_CyclesZero_ClosesConnection()
    {
        var (server, backend, port) = StartServer();
        using VbpTestClient client = new VbpTestClient("127.0.0.1", port);
        client.Hello("c1");
        client.RequestJson("instance.create", new Dictionary<string, object?> { { "id", "plc-1" } });
        // Dựng payload step với cycles = 0 bằng tay (EncodeStepPayload từ chối 0).
        byte[] idBytes = Encoding.UTF8.GetBytes("plc-1");
        byte[] payload = new byte[4 + idBytes.Length + 4 + 4];
        BeIO.WriteUInt32BE(payload, 0, (uint)idBytes.Length);
        Array.Copy(idBytes, 0, payload, 4, idBytes.Length);
        BeIO.WriteUInt32BE(payload, 4 + idBytes.Length, 0); // cycles = 0
        BeIO.WriteUInt32BE(payload, 8 + idBytes.Length, 0); // sym list rỗng
        uint requestId = client.TakeRequestId();
        client.SendFrame(VbpFrameCodec.Encode(VbpFrameType.Step, requestId, 0, payload));
        ExpectClosed(client);
    }

    [Fact]
    public void BadFrame_UnknownType_ClosesConnection()
    {
        var (server, backend, port) = StartServer();
        using VbpTestClient client = new VbpTestClient("127.0.0.1", port);
        client.Hello("c1");
        // Khung type 0x55 (dựng tay — codec từ chối encode type lạ).
        byte[] raw = { 0x00, 0x00, 0x00, 0x06, 0x55, 0x00, 0x00, 0x00, 0x01, 0x00 };
        client.SendFrame(raw);
        ExpectClosed(client);
    }

    [Fact]
    public void BadJson_NotObject_ClosesConnection()
    {
        var (server, backend, port) = StartServer();
        using VbpTestClient client = new VbpTestClient("127.0.0.1", port);
        client.Hello("c1");
        byte[] payload = Encoding.UTF8.GetBytes("[1,2,3]");
        client.SendFrame(VbpFrameCodec.Encode(VbpFrameType.RequestJson, 2, 0, payload));
        ExpectClosed(client);
    }

    [Fact]
    public void BinaryBeforeHello_ClosesConnection()
    {
        var (server, backend, port) = StartServer();
        using VbpTestClient client = new VbpTestClient("127.0.0.1", port);
        byte[] payload = VbpSym.EncodeIoExchangeRequest("plc-1", new byte[] { 0x01 });
        client.SendFrame(VbpFrameCodec.Encode(VbpFrameType.IoExchange, 1, 0, payload));
        ExpectClosed(client);
    }

    [Fact]
    public void Ping_Pong()
    {
        var (server, backend, port) = StartServer();
        using VbpTestClient client = new VbpTestClient("127.0.0.1", port);
        client.Hello("c1");
        uint requestId = client.TakeRequestId();
        client.SendFrame(VbpJson.EncodePing(requestId));
        VbpFrame pong = client.ReadFrame();
        Assert.Equal(VbpFrameType.Ping, pong.Type);
        Assert.Equal(requestId, pong.RequestId);
    }

    [Fact]
    public void MaxClients_FifthRejected()
    {
        var (server, backend, port) = StartServer();
        List<VbpTestClient> clients = new List<VbpTestClient>();
        try
        {
            for (int i = 0; i < VbpConstants.MaxClients; i++)
            {
                VbpTestClient c = new VbpTestClient("127.0.0.1", port);
                c.Hello("c" + i);
                clients.Add(c);
            }
            Assert.Equal(4, server.ConnectedClients);
            using VbpTestClient fifth = new VbpTestClient("127.0.0.1", port);
            Thread.Sleep(300);
            ExpectClosed(fifth);
        }
        finally
        {
            foreach (VbpTestClient c in clients)
            {
                c.Dispose();
            }
        }
    }

    [Fact]
    public void Event_TagListUpdated_Broadcast()
    {
        var (server, backend, port) = StartServer();
        using VbpTestClient client = new VbpTestClient("127.0.0.1", port);
        client.Hello("c1");
        client.RequestJson("instance.create", new Dictionary<string, object?> { { "id", "plc-1" } });
        backend.ReplaceTags("plc-1", new List<FakeTagDef>
        {
            new FakeTagDef { Name = "IN_START", Type = "Bool", Address = FakeAddress.Parse("%I0.0") },
        });
        VbpFrame frame = client.ReadFrame();
        Assert.Equal(VbpFrameType.EventJson, frame.Type);
        JsonElement ev = VbpJson.DecodeJsonFrame(frame);
        Assert.Equal("tagListUpdated", ev.GetProperty("event").GetString());
        Assert.Equal("plc-1", ev.GetProperty("instance").GetString());
    }

    [Fact]
    public void DiagLog_And_Stats()
    {
        var (server, backend, port) = StartServer();
        using VbpTestClient client = new VbpTestClient("127.0.0.1", port);
        client.Hello("c1");
        client.RequestJson("manager.info");
        JsonElement stats = client.RequestJson("diag.stats");
        Assert.Equal(1, stats.GetProperty("connections").GetInt32());
        Assert.True(stats.GetProperty("commandsHandled").GetInt64() >= 2);
        Assert.True(stats.GetProperty("bytesReceived").GetInt64() > 0);
        Assert.True(stats.GetProperty("bytesSent").GetInt64() > 0);
        Assert.True(stats.GetProperty("uptimeMs").GetInt64() >= 0);
        JsonElement log = client.RequestJson("diag.log");
        Assert.True(log.GetProperty("entries").GetArrayLength() > 0);
    }

    [Fact]
    public void TimeCommands_OverWire()
    {
        var (server, backend, port) = StartServer();
        using VbpTestClient client = new VbpTestClient("127.0.0.1", port);
        client.Hello("c1");
        client.RequestJson("instance.create", new Dictionary<string, object?> { { "id", "plc-1" }, { "scanPeriodMs", 10L } });
        client.RequestJson("instance.power-on", new Dictionary<string, object?> { { "id", "plc-1" } });
        client.RequestJson("instance.run", new Dictionary<string, object?> { { "id", "plc-1" } });
        client.RequestJson("time.setMode", new Dictionary<string, object?> { { "mode", "realtime" } });
        client.RequestJson("time.setScale", new Dictionary<string, object?> { { "factor", 2.0 } });
        client.RequestJson("time.setMinCycle", new Dictionary<string, object?> { { "ns", "1000000" } });
        (string code, _) = client.RequestJsonExpectError("time.setScale",
            new Dictionary<string, object?> { { "factor", 0.0 } });
        Assert.Equal("BRG-E001", code);
        JsonElement t = client.RequestJson("time.getSystemTime");
        Assert.Equal("0", t.GetProperty("virtualTimeNs").GetString());
        client.RequestJson("instance.state", new Dictionary<string, object?> { { "id", "plc-1" } });
    }
}
