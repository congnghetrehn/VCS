// TCP server VBP/1 (M5 §5.2–§5.3, ADR 0011): nhận kết nối, bắt tay hello
// (HMAC, §5.3), điều phối lệnh qua CommandDispatcher (luồng lệnh chuyên
// dụng), trả JSON (ok:true/false) hoặc nhị phân. Lỗi lệnh (BridgeError) →
// JSON lỗi, kết nối còn mở; lỗi giao thức (VbpProtocolException) → đóng
// kết nối. Tối đa 4 client đồng thời (§5.3).
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;

namespace VCS.Bridge.Core;

public class AgentServer : IDisposable
{
    private class ClientConnection
    {
        public TcpClient Client = null!;
        public NetworkStream Stream = null!;
        public VbpFrameParser Parser = new VbpFrameParser();
        public bool HelloDone;
        public string ClientId = "";
        public bool IsLoopback;
        public string Remote = "";
        public SemaphoreSlim SendLock = new SemaphoreSlim(1, 1);
        public bool Closed;
    }

    private readonly IBackend _backend;
    private readonly AgentConfig _config;
    private readonly BridgeLogger _log;
    private readonly CommandDispatcher _dispatcher;
    private readonly string? _token;
    private TcpListener? _listener;
    private readonly List<ClientConnection> _clients = new List<ClientConnection>();
    private readonly object _clientsLock = new object();
    private readonly DateTime _startedAt = DateTime.UtcNow;
    private long _commandsHandled;
    private long _bytesReceived;
    private long _bytesSent;
    private bool _stopped;
    private bool _disposed;

    public AgentServer(IBackend backend, AgentConfig config, BridgeLogger log)
    {
        _backend = backend;
        _config = config;
        _log = log;
        _dispatcher = new CommandDispatcher();
        _token = config.ResolveToken();
    }

    /// <summary>Cổng thực tế đã bind (khi listenPort = 0 thì OS cấp).</summary>
    public int BoundPort { get; private set; }

    public int ConnectedClients
    {
        get
        {
            lock (_clientsLock)
            {
                return _clients.Count;
            }
        }
    }

    public long CommandsHandled
    {
        get { return Interlocked.Read(ref _commandsHandled); }
    }

    public async Task StartAsync()
    {
        if (_listener != null)
        {
            throw new InvalidOperationException("AgentServer đã start");
        }
        IPAddress address;
        if (!IPAddress.TryParse(_config.ListenHost, out address!))
        {
            throw new InvalidOperationException("listenHost không phải địa chỉ IP: " + _config.ListenHost);
        }
        _listener = new TcpListener(address, _config.ListenPort);
        _listener.Start();
        BoundPort = ((IPEndPoint)_listener.LocalEndpoint).Port;
        _backend.BackendEvent += OnBackendEvent;
        _log.Info("VCS Bridge Agent lắng nghe " + _config.ListenHost + ":" + BoundPort + " (backend " + _backend.BackendKind + ")");
        _ = AcceptLoopAsync();
        await Task.CompletedTask.ConfigureAwait(false);
    }

    public async Task StopAsync()
    {
        if (_stopped)
        {
            return;
        }
        _stopped = true;
        _backend.BackendEvent -= OnBackendEvent;
        try
        {
            _listener?.Stop();
        }
        catch
        {
            // Bỏ qua lỗi dừng listener.
        }
        List<ClientConnection> snapshot;
        lock (_clientsLock)
        {
            snapshot = new List<ClientConnection>(_clients);
        }
        foreach (ClientConnection c in snapshot)
        {
            CloseClient(c);
        }
        _dispatcher.Dispose();
        await Task.CompletedTask.ConfigureAwait(false);
    }

    public void Dispose()
    {
        if (_disposed)
        {
            return;
        }
        _disposed = true;
        StopAsync().GetAwaiter().GetResult();
    }

    private async Task AcceptLoopAsync()
    {
        while (!_stopped && _listener != null)
        {
            TcpClient tcp;
            try
            {
                tcp = await _listener.AcceptTcpClientAsync().ConfigureAwait(false);
            }
            catch (ObjectDisposedException)
            {
                return;
            }
            catch (SocketException)
            {
                if (_stopped)
                {
                    return;
                }
                continue;
            }
            IPEndPoint? remote = tcp.Client.RemoteEndPoint as IPEndPoint;
            string remoteStr = remote != null ? remote.ToString() : "?";
            bool isLoopback = remote != null && IPAddress.IsLoopback(remote.Address);
            ClientConnection conn = new ClientConnection
            {
                Client = tcp,
                Stream = tcp.GetStream(),
                IsLoopback = isLoopback,
                Remote = remoteStr,
            };
            lock (_clientsLock)
            {
                if (_clients.Count >= VbpConstants.MaxClients)
                {
                    _log.Warn("Từ chối kết nối " + remoteStr + ": đã đủ " + VbpConstants.MaxClients + " client");
                    try
                    {
                        tcp.Close();
                    }
                    catch
                    {
                        // Bỏ qua.
                    }
                    continue;
                }
                _clients.Add(conn);
            }
            _log.Info("Client kết nối: " + remoteStr + " (" + ConnectedClients + "/" + VbpConstants.MaxClients + ")");
            _ = HandleClientAsync(conn);
        }
    }

    private void CloseClient(ClientConnection conn)
    {
        if (conn.Closed)
        {
            return;
        }
        conn.Closed = true;
        lock (_clientsLock)
        {
            _clients.Remove(conn);
        }
        try
        {
            conn.Stream.Close();
        }
        catch
        {
            // Bỏ qua.
        }
        try
        {
            conn.Client.Close();
        }
        catch
        {
            // Bỏ qua.
        }
    }

    private async Task HandleClientAsync(ClientConnection conn)
    {
        byte[] buf = new byte[65536];
        bool closeConnection = false;
        try
        {
            for (;;)
            {
                int read = await conn.Stream.ReadAsync(buf, 0, buf.Length).ConfigureAwait(false);
                if (read == 0)
                {
                    break;
                }
                Interlocked.Add(ref _bytesReceived, read);
                List<VbpFrame> frames;
                try
                {
                    frames = conn.Parser.Feed(buf, 0, read);
                }
                catch (VbpProtocolException ex)
                {
                    _log.Warn("Đóng kết nối " + conn.Remote + ": " + ex.Message);
                    break;
                }
                foreach (VbpFrame frame in frames)
                {
                    bool keepOpen = await HandleFrameAsync(conn, frame).ConfigureAwait(false);
                    if (!keepOpen)
                    {
                        closeConnection = true;
                        break;
                    }
                }
                if (closeConnection)
                {
                    break;
                }
            }
        }
        catch (IOException)
        {
            // Client ngắt kết nối.
        }
        catch (ObjectDisposedException)
        {
            // Server đang dừng.
        }
        finally
        {
            _log.Info("Client ngắt kết nối: " + conn.Remote);
            CloseClient(conn);
        }
    }

    /// <summary>Xử lý một khung; trả false = đóng kết nối.</summary>
    private async Task<bool> HandleFrameAsync(ClientConnection conn, VbpFrame frame)
    {
        if (frame.Type == VbpFrameType.Ping)
        {
            await SendFrameAsync(conn, VbpFrameCodec.Encode(VbpFrameType.Ping, frame.RequestId, 0, Array.Empty<byte>())).ConfigureAwait(false);
            return true;
        }
        if (frame.Type == VbpFrameType.RequestJson)
        {
            return await HandleJsonFrameAsync(conn, frame).ConfigureAwait(false);
        }
        if (frame.Type == VbpFrameType.IoExchange || frame.Type == VbpFrameType.Step)
        {
            return await HandleBinaryFrameAsync(conn, frame).ConfigureAwait(false);
        }
        // Client không được gửi Response/Event (0x02/0x03) — lỗi giao thức, đóng.
        _log.Warn("Đóng kết nối " + conn.Remote + ": client gửi khung type 0x" + frame.Type.ToString("X2") + " không hợp lệ");
        return false;
    }

    private async Task<bool> HandleJsonFrameAsync(ClientConnection conn, VbpFrame frame)
    {
        JsonElement cmd;
        try
        {
            cmd = VbpJson.DecodeJsonFrame(frame);
        }
        catch (VbpProtocolException ex)
        {
            _log.Warn("Đóng kết nối " + conn.Remote + ": " + ex.Message);
            return false;
        }
        string name = VbpJson.GetString(cmd, "cmd");
        if (string.IsNullOrEmpty(name))
        {
            _log.Warn("Đóng kết nối " + conn.Remote + ": BRG-E001: lệnh JSON thiếu cmd (string)");
            return false;
        }
        if (name == "hello")
        {
            return await HandleHelloAsync(conn, frame.RequestId, cmd).ConfigureAwait(false);
        }
        if (!conn.HelloDone)
        {
            _log.Warn("Đóng kết nối " + conn.Remote + ": BRG-E001: lệnh trước hello: " + name);
            return false;
        }
        Interlocked.Increment(ref _commandsHandled);
        try
        {
            object? result = await _dispatcher.EnqueueAsync(
                () => DispatchJson(cmd), _config.CommandTimeoutMs).ConfigureAwait(false);
            await SendJsonOkAsync(conn, frame.RequestId, result).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            BridgeError be = BridgeErrorMapper.Map(ex);
            await SendJsonErrorAsync(conn, frame.RequestId, be.Code, be.Message).ConfigureAwait(false);
        }
        return true;
    }

    /// <summary>
    /// Bắt tay hello (§5.3). Token đã cấu hình → bắt buộc auth HMAC đúng;
    /// chưa cấu hình token → chỉ cho loopback không auth (remote → từ chối).
    /// protocol (nếu client gửi) phải là 1 hoặc "vbp/1", khác → BRG-E002.
    /// </summary>
    private async Task<bool> HandleHelloAsync(ClientConnection conn, uint requestId, JsonElement cmd)
    {
        string clientId = VbpJson.GetString(cmd, "clientId");
        if (string.IsNullOrEmpty(clientId))
        {
            _log.Warn("Đóng kết nối " + conn.Remote + ": BRG-E001: hello thiếu clientId");
            return false;
        }
        JsonElement proto;
        if (cmd.TryGetProperty("protocol", out proto))
        {
            bool okProto = (proto.ValueKind == JsonValueKind.Number && proto.TryGetInt64(out long pv) && pv == VbpConstants.ProtocolVersion)
                || (proto.ValueKind == JsonValueKind.String && proto.GetString() == VbpConstants.Protocol);
            if (!okProto)
            {
                _log.Warn("Đóng kết nối " + conn.Remote + ": BRG-E002: protocol không phải vbp/1");
                return false;
            }
        }
        if (_token != null)
        {
            string auth = VbpJson.GetString(cmd, "auth");
            if (string.IsNullOrEmpty(auth) || !VbpAuth.VerifyHelloAuth(_token, clientId, auth))
            {
                _log.Warn("Đóng kết nối " + conn.Remote + ": BRG-E001: hello auth sai");
                return false;
            }
        }
        else if (!conn.IsLoopback)
        {
            _log.Warn("Đóng kết nối " + conn.Remote + ": BRG-E001: chưa cấu hình token, chỉ cho loopback không auth");
            return false;
        }
        conn.HelloDone = true;
        conn.ClientId = clientId;
        Dictionary<string, object?> result = new Dictionary<string, object?>
        {
            { "protocol", VbpConstants.Protocol },
        };
        await SendJsonOkAsync(conn, requestId, result).ConfigureAwait(false);
        _log.Info("Client hello: " + clientId + " (" + conn.Remote + ")");
        return true;
    }

    private async Task<bool> HandleBinaryFrameAsync(ClientConnection conn, VbpFrame frame)
    {
        if (!conn.HelloDone)
        {
            _log.Warn("Đóng kết nối " + conn.Remote + ": BRG-E001: khung nhị phân trước hello");
            return false;
        }
        Interlocked.Increment(ref _commandsHandled);
        try
        {
            byte[] response = await _dispatcher.EnqueueAsync(
                () => DispatchBinary(frame), _config.CommandTimeoutMs).ConfigureAwait(false) as byte[]
                ?? throw new BridgeError("BRG-E001", "lệnh nhị phân không trả khung");
            await SendFrameAsync(conn, response).ConfigureAwait(false);
        }
        catch (VbpProtocolException ex)
        {
            _log.Warn("Đóng kết nối " + conn.Remote + ": " + ex.Message);
            return false;
        }
        catch (Exception ex)
        {
            BridgeError be = BridgeErrorMapper.Map(ex);
            await SendJsonErrorAsync(conn, frame.RequestId, be.Code, be.Message).ConfigureAwait(false);
        }
        return true;
    }

    /// <summary>
    /// Điều phối lệnh JSON (chạy trên luồng lệnh). Trả object kết quả (không
    /// gồm ok) — server bọc thành {ok:true, ...}. Lỗi → BridgeError (server
    /// trả JSON lỗi, kết nối còn mở).
    /// </summary>
    internal object? DispatchJson(JsonElement cmd)
    {
        string name = VbpJson.GetString(cmd, "cmd");
        switch (name)
        {
            case "manager.info":
            {
                ManagerInfo info = _backend.GetInfo();
                Dictionary<string, object?> r = new Dictionary<string, object?>
                {
                    { "agentVersion", info.AgentVersion },
                    { "backend", info.Backend },
                    { "apiVersion", info.ApiVersion },
                };
                if (info.PlcsimRuntimeVersion != null)
                {
                    r["plcsimRuntimeVersion"] = info.PlcsimRuntimeVersion;
                }
                return r;
            }
            case "instance.create":
            {
                string id = RequireId(cmd, name);
                long? scanMs = VbpJson.GetInt64(cmd, "scanPeriodMs");
                InstanceInfo inst = _backend.CreateInstance(id, scanMs.HasValue ? (int)scanMs.Value : 10);
                return new Dictionary<string, object?> { { "id", inst.Id } };
            }
            case "instance.adopt":
            {
                _backend.AdoptInstance(RequireId(cmd, name));
                return new Dictionary<string, object?>();
            }
            case "instance.list":
            {
                List<object?> list = new List<object?>();
                foreach (InstanceInfo i in _backend.ListInstances())
                {
                    list.Add(InfoJson(i));
                }
                return new Dictionary<string, object?> { { "instances", list } };
            }
            case "instance.state":
            {
                return InfoJson(_backend.GetInstanceState(RequireId(cmd, name)));
            }
            case "instance.power-on":
            {
                return InfoJson(_backend.PowerOn(RequireId(cmd, name)));
            }
            case "instance.power-off":
            {
                return InfoJson(_backend.PowerOff(RequireId(cmd, name)));
            }
            case "instance.run":
            {
                return InfoJson(_backend.Run(RequireId(cmd, name)));
            }
            case "instance.stop":
            {
                return InfoJson(_backend.Stop(RequireId(cmd, name)));
            }
            case "instance.reset":
            {
                return InfoJson(_backend.Reset(RequireId(cmd, name)));
            }
            case "instance.destroy":
            {
                string id = RequireId(cmd, name);
                _backend.DestroyInstance(id);
                return new Dictionary<string, object?> { { "id", id } };
            }
            case "tags.list":
            {
                List<object?> list = new List<object?>();
                foreach (TagInfo t in _backend.ListTags(RequireId(cmd, name)))
                {
                    list.Add(new Dictionary<string, object?>
                    {
                        { "name", t.Name },
                        { "type", t.Type },
                        { "address", t.Address },
                    });
                }
                return new Dictionary<string, object?> { { "tags", list } };
            }
            case "tags.update":
            {
                int count = _backend.UpdateTagList(RequireId(cmd, name));
                return new Dictionary<string, object?> { { "count", count } };
            }
            case "tags.read":
            {
                string id = RequireId(cmd, name);
                JsonElement refsEl;
                if (!cmd.TryGetProperty("refs", out refsEl) || refsEl.ValueKind != JsonValueKind.Array)
                {
                    throw new BridgeError("BRG-E001", "tags.read cần refs: string[]");
                }
                List<string> refs = new List<string>();
                foreach (JsonElement r in refsEl.EnumerateArray())
                {
                    if (r.ValueKind != JsonValueKind.String)
                    {
                        throw new BridgeError("BRG-E001", "tags.read cần refs: string[]");
                    }
                    refs.Add(r.GetString() ?? "");
                }
                Dictionary<string, object?> values = _backend.ReadTags(id, refs);
                List<object?> list = new List<object?>();
                foreach (string r in refs)
                {
                    list.Add(new Dictionary<string, object?>
                    {
                        { "ref", r },
                        { "value", values.ContainsKey(r) ? VbpJson.FromTagValue(values[r]) : null },
                    });
                }
                return new Dictionary<string, object?> { { "values", list } };
            }
            case "tags.write":
            {
                string id = RequireId(cmd, name);
                JsonElement writesEl;
                if (!cmd.TryGetProperty("writes", out writesEl) || writesEl.ValueKind != JsonValueKind.Array)
                {
                    throw new BridgeError("BRG-E001", "tags.write cần writes: [{ref, value}]");
                }
                List<SymValue> writes = new List<SymValue>();
                foreach (JsonElement w in writesEl.EnumerateArray())
                {
                    string r = VbpJson.GetString(w, "ref");
                    JsonElement v;
                    if (string.IsNullOrEmpty(r) || !w.TryGetProperty("value", out v))
                    {
                        throw new BridgeError("BRG-E001", "tags.write: mỗi mục cần {ref, value}");
                    }
                    writes.Add(new SymValue { Name = r, Type = "", Value = VbpJson.ToTagValue(v) });
                }
                _backend.WriteTags(id, writes);
                return new Dictionary<string, object?>();
            }
            case "mem.read":
            {
                string id = RequireId(cmd, name);
                string r = VbpJson.GetString(cmd, "ref");
                if (string.IsNullOrEmpty(r))
                {
                    throw new BridgeError("BRG-E001", "mem.read cần ref (string)");
                }
                object? value = _backend.MemRead(id, r);
                return new Dictionary<string, object?>
                {
                    { "ref", r },
                    { "value", VbpJson.FromTagValue(value) },
                };
            }
            case "mem.write":
            {
                string id = RequireId(cmd, name);
                string r = VbpJson.GetString(cmd, "ref");
                JsonElement v;
                if (string.IsNullOrEmpty(r) || !cmd.TryGetProperty("value", out v))
                {
                    throw new BridgeError("BRG-E001", "mem.write cần {ref, value}");
                }
                _backend.MemWrite(id, r, VbpJson.ToTagValue(v));
                return new Dictionary<string, object?>();
            }
            case "io.layout":
            {
                IoLayout layout = _backend.GetIoLayout(RequireId(cmd, name));
                return new Dictionary<string, object?>
                {
                    { "inputBytes", layout.InputBytes },
                    { "outputBytes", layout.OutputBytes },
                };
            }
            case "time.setMode":
            {
                string mode = VbpJson.GetString(cmd, "mode");
                if (string.IsNullOrEmpty(mode))
                {
                    throw new BridgeError("BRG-E001", "time.setMode cần mode (string)");
                }
                _backend.SetTimeMode(mode);
                return new Dictionary<string, object?>();
            }
            case "time.setScale":
            {
                double? factor = VbpJson.GetDouble(cmd, "factor");
                if (!factor.HasValue || !(factor.Value > 0))
                {
                    throw new BridgeError("BRG-E001", "time.setScale cần factor là số > 0");
                }
                _backend.SetScale(factor.Value);
                return new Dictionary<string, object?>();
            }
            case "time.setMinCycle":
            {
                JsonElement nsEl;
                if (!cmd.TryGetProperty("ns", out nsEl))
                {
                    throw new BridgeError("BRG-E001", "time.setMinCycle cần ns (string | number)");
                }
                long ns;
                if (nsEl.ValueKind == JsonValueKind.String)
                {
                    if (!long.TryParse(nsEl.GetString(), out ns))
                    {
                        throw new BridgeError("BRG-E001", "time.setMinCycle: ns phải là số nguyên >= 0");
                    }
                }
                else if (nsEl.ValueKind == JsonValueKind.Number && nsEl.TryGetInt64(out ns))
                {
                    // Đã parse.
                }
                else
                {
                    throw new BridgeError("BRG-E001", "time.setMinCycle cần ns (string | number)");
                }
                if (ns < 0)
                {
                    throw new BridgeError("BRG-E001", "time.setMinCycle: ns phải >= 0");
                }
                _backend.SetMinCycle(ns);
                return new Dictionary<string, object?>();
            }
            case "time.getSystemTime":
            {
                return new Dictionary<string, object?>
                {
                    { "virtualTimeNs", _backend.GetSystemTimeNs().ToString() },
                };
            }
            case "diag.log":
            {
                return new Dictionary<string, object?> { { "entries", _log.RecentEntries() } };
            }
            case "diag.stats":
            {
                return new Dictionary<string, object?>
                {
                    { "connections", ConnectedClients },
                    { "commandsHandled", CommandsHandled },
                    { "bytesReceived", Interlocked.Read(ref _bytesReceived) },
                    { "bytesSent", Interlocked.Read(ref _bytesSent) },
                    { "uptimeMs", (long)(DateTime.UtcNow - _startedAt).TotalMilliseconds },
                };
            }
            default:
                throw new BridgeError("BRG-E001", "lệnh không hợp lệ: " + name);
        }
    }

    /// <summary>
    /// Điều phối khung nhị phân (chạy trên luồng lệnh). Trả khung response
    /// hoàn chỉnh. Lỗi giao thức (VbpProtocolException) → server đóng kết nối;
    /// lỗi lệnh (BridgeError) → server trả JSON lỗi, kết nối còn mở.
    /// </summary>
    internal byte[] DispatchBinary(VbpFrame frame)
    {
        if (frame.Payload.Length < 4)
        {
            throw new VbpProtocolException("BRG-E001", "payload nhị phân thiếu instanceId");
        }
        uint idLen = BeIO.ReadUInt32BE(frame.Payload, 0);
        if (frame.Payload.Length < 4 + (int)idLen)
        {
            throw new VbpProtocolException("BRG-E001", "payload nhị phân thiếu instanceId");
        }
        string id = Encoding.UTF8.GetString(frame.Payload, 4, (int)idLen);
        // Kiểm tra instance tồn tại TRƯỚC khi giải mã phần còn lại
        // (khớp fake TS: #requireInstance trước decodeStepRequest/decodeIoExchange).
        _backend.GetInstanceState(id);
        if (frame.Type == VbpFrameType.IoExchange)
        {
            byte[] input;
            VbpSym.DecodeIoExchangeRequest(frame.Payload, out _, out input);
            IoExchangeResult res = _backend.ExchangeIo(id, input);
            byte[] payload = VbpSym.EncodeIoExchange(res.InputBytes, res.OutputBytes);
            return VbpFrameCodec.Encode(VbpFrameType.IoExchange, frame.RequestId, 0, payload);
        }
        // Step (0x11): DecodeStepPayload nhận TOÀN BỘ payload (gồm prefix id).
        uint cycles;
        List<SymValue> writes;
        VbpSym.DecodeStepPayload(frame.Payload, out _, out cycles, out writes);
        StepResult res2 = _backend.Step(id, (int)cycles, writes);
        byte[] payload2 = VbpSym.EncodeStepResponse(res2.VirtualTimeNs, res2.Reads);
        return VbpFrameCodec.Encode(VbpFrameType.Step, frame.RequestId, 0, payload2);
    }

    /// <summary>infoJson: {id, state, adopted, scanCount, virtualTimeNs (string)} — khớp fake TS.</summary>
    private static Dictionary<string, object?> InfoJson(InstanceInfo info)
    {
        string state = info.Running ? "running" : (info.Powered ? "stopped" : "created");
        return new Dictionary<string, object?>
        {
            { "id", info.Id },
            { "state", state },
            { "adopted", info.Adopted },
            { "scanCount", info.ScanCount },
            { "virtualTimeNs", info.VirtualTimeNs.ToString() },
        };
    }

    private static string RequireId(JsonElement cmd, string cmdName)
    {
        string id = VbpJson.GetString(cmd, "id");
        if (string.IsNullOrEmpty(id))
        {
            throw new BridgeError("BRG-E001", cmdName + " thiếu id (string)");
        }
        return id;
    }

    private async Task SendJsonOkAsync(ClientConnection conn, uint requestId, object? result)
    {
        Dictionary<string, object?> envelope = new Dictionary<string, object?> { { "ok", true } };
        if (result is Dictionary<string, object?> dict)
        {
            foreach (KeyValuePair<string, object?> kv in dict)
            {
                envelope[kv.Key] = kv.Value;
            }
        }
        else if (result != null)
        {
            envelope["result"] = result;
        }
        byte[] frame = VbpJson.EncodeJsonFrame(VbpFrameType.ResponseJson, requestId, envelope, 0);
        await SendFrameAsync(conn, frame).ConfigureAwait(false);
    }

    private async Task SendJsonErrorAsync(ClientConnection conn, uint requestId, string code, string message)
    {
        Dictionary<string, object?> envelope = new Dictionary<string, object?>
        {
            { "ok", false },
            { "code", code },
            { "message", message },
        };
        byte[] frame = VbpJson.EncodeJsonFrame(VbpFrameType.ResponseJson, requestId, envelope, VbpFlag.Error);
        await SendFrameAsync(conn, frame).ConfigureAwait(false);
    }

    private void OnBackendEvent(object? sender, BackendEventArgs ev)
    {
        Dictionary<string, object?> payload = new Dictionary<string, object?>
        {
            { "event", ev.Event },
        };
        JsonElement data = ev.Data;
        JsonElement instEl;
        if (data.ValueKind == JsonValueKind.Object && data.TryGetProperty("instance", out instEl)
            && instEl.ValueKind == JsonValueKind.String)
        {
            payload["instance"] = instEl.GetString();
        }
        if (data.ValueKind != JsonValueKind.Undefined)
        {
            payload["data"] = data;
        }
        byte[] frame;
        try
        {
            frame = VbpJson.EncodeJsonFrame(VbpFrameType.EventJson, 0, payload, 0);
        }
        catch
        {
            return;
        }
        List<ClientConnection> snapshot;
        lock (_clientsLock)
        {
            snapshot = new List<ClientConnection>(_clients);
        }
        foreach (ClientConnection conn in snapshot)
        {
            if (!conn.HelloDone || conn.Closed)
            {
                continue;
            }
            _ = SendFrameAsync(conn, frame);
        }
    }

    private async Task SendFrameAsync(ClientConnection conn, byte[] frame)
    {
        if (conn.Closed)
        {
            return;
        }
        await conn.SendLock.WaitAsync().ConfigureAwait(false);
        try
        {
            await conn.Stream.WriteAsync(frame, 0, frame.Length).ConfigureAwait(false);
            Interlocked.Add(ref _bytesSent, frame.Length);
        }
        catch (IOException)
        {
            // Client đã ngắt — vòng đọc sẽ dọn.
        }
        catch (ObjectDisposedException)
        {
            // Server đang dừng.
        }
        finally
        {
            conn.SendLock.Release();
        }
    }
}
