// Client TCP thô cho test AgentServer: gửi khung VBP/1, đọc frame trả về
// (dùng parser của Core — parser đã có test riêng).
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using VCS.Bridge.Core;

namespace VCS.Bridge.Tests;

/// <summary>Client test thô: kết nối TCP, gửi/nhận khung VBP/1 đồng bộ.</summary>
public class VbpTestClient : IDisposable
{
    private readonly TcpClient _tcp;
    private readonly NetworkStream _stream;
    private readonly VbpFrameParser _parser = new VbpFrameParser();
    private uint _nextRequestId = 1;
    private bool _disposed;

    public VbpTestClient(string host, int port, int timeoutMs = 5000)
    {
        _tcp = new TcpClient();
        _tcp.ReceiveTimeout = timeoutMs;
        _tcp.SendTimeout = timeoutMs;
        _tcp.Connect(host, port);
        _stream = _tcp.GetStream();
    }

    public bool Connected
    {
        get { return _tcp.Connected; }
    }

    public uint TakeRequestId()
    {
        return _nextRequestId++;
    }

    public void SendFrame(byte[] frame)
    {
        _stream.Write(frame, 0, frame.Length);
    }

    /// <summary>Đọc một khung (chờ tối đa timeoutMs); hết hạn → TimeoutException.</summary>
    public VbpFrame ReadFrame(int timeoutMs = 5000)
    {
        _tcp.ReceiveTimeout = timeoutMs;
        byte[] buf = new byte[65536];
        for (;;)
        {
            List<VbpFrame> frames = null!;
            try
            {
                int read = _stream.Read(buf, 0, buf.Length);
                if (read == 0)
                {
                    throw new IOException("kết nối đã đóng bởi server");
                }
                frames = _parser.Feed(buf, 0, read);
            }
            catch (SocketException ex) when (ex.SocketErrorCode == SocketError.TimedOut)
            {
                throw new TimeoutException("hết hạn chờ khung từ server");
            }
            if (frames.Count > 0)
            {
                return frames[0];
            }
        }
    }

    /// <summary>Gửi hello, trả response JSON (ok:true). Lỗi → IOException/BridgeError.</summary>
    public JsonElement Hello(string clientId = "test-client", string? auth = null)
    {
        var cmd = new Dictionary<string, object?> { { "cmd", "hello" }, { "clientId", clientId } };
        if (auth != null)
        {
            cmd["auth"] = auth;
        }
        uint requestId = TakeRequestId();
        SendFrame(VbpJson.EncodeJsonFrame(VbpFrameType.RequestJson, requestId, cmd, 0));
        VbpFrame frame = ReadFrame();
        Assert.Equal(VbpFrameType.ResponseJson, frame.Type);
        JsonElement obj = VbpJson.DecodeJsonFrame(frame);
        Assert.True(obj.GetProperty("ok").GetBoolean());
        return obj;
    }

    /// <summary>Gửi lệnh JSON, trả response object (đã kiểm ok:true).</summary>
    public JsonElement RequestJson(string cmdName, Dictionary<string, object?>? args = null)
    {
        var cmd = new Dictionary<string, object?>(args ?? new Dictionary<string, object?>())
        {
            { "cmd", cmdName },
        };
        uint requestId = TakeRequestId();
        SendFrame(VbpJson.EncodeJsonFrame(VbpFrameType.RequestJson, requestId, cmd, 0));
        VbpFrame frame = ReadFrame();
        Assert.Equal(VbpFrameType.ResponseJson, frame.Type);
        JsonElement obj = VbpJson.DecodeJsonFrame(frame);
        if (!obj.GetProperty("ok").GetBoolean())
        {
            throw new BridgeError(obj.GetProperty("code").GetString() ?? "BRG-E001", obj.GetProperty("message").GetString() ?? "");
        }
        return obj;
    }

    /// <summary>Gửi lệnh JSON, kỳ vọng lỗi; trả (code, message).</summary>
    public (string Code, string Message) RequestJsonExpectError(string cmdName, Dictionary<string, object?>? args = null)
    {
        var cmd = new Dictionary<string, object?>(args ?? new Dictionary<string, object?>())
        {
            { "cmd", cmdName },
        };
        uint requestId = TakeRequestId();
        SendFrame(VbpJson.EncodeJsonFrame(VbpFrameType.RequestJson, requestId, cmd, 0));
        VbpFrame frame = ReadFrame();
        Assert.Equal(VbpFrameType.ResponseJson, frame.Type);
        Assert.Equal(VbpFlag.Error, frame.Flags);
        JsonElement obj = VbpJson.DecodeJsonFrame(frame);
        Assert.False(obj.GetProperty("ok").GetBoolean());
        return (obj.GetProperty("code").GetString() ?? "", obj.GetProperty("message").GetString() ?? "");
    }

    /// <summary>Gửi khung nhị phân, trả frame response (kiểm requestId khớp).</summary>
    public VbpFrame RequestBinary(byte type, byte[] payload)
    {
        uint requestId = TakeRequestId();
        SendFrame(VbpFrameCodec.Encode(type, requestId, 0, payload));
        VbpFrame frame = ReadFrame();
        Assert.Equal(requestId, frame.RequestId);
        return frame;
    }

    public void Dispose()
    {
        if (_disposed)
        {
            return;
        }
        _disposed = true;
        try
        {
            _stream.Close();
        }
        catch
        {
            // Bỏ qua.
        }
        try
        {
            _tcp.Close();
        }
        catch
        {
            // Bỏ qua.
        }
    }
}
