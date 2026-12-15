// Entry point Bridge Agent (M5 §5.7): đọc cấu hình, chọn backend, chạy server.
// Backend "plcsim" chưa có ở P5.3 (D3 — P5.4, cần X-006 + T-002 V21 E8/E9):
// yêu cầu plcsim → lỗi rõ ràng + thoát mã 2 (không chạy lén bằng fake).
// Backend "fake" là backend duy nhất ở P5.3.
// Dùng: bridge-agent [--config <path>] [--listen <host:port>] [--backend fake]
// Token HMAC lấy từ biến môi trường chỉ bởi tokenEnv (mặc định VCS_BRIDGE_TOKEN).
using System.Net.Sockets;
using System.Text;
using VCS.Bridge.Core;
using VCS.Bridge.Fake;

namespace VCS.Bridge.Agent;

public static class Program
{
    public static int Main(string[] args)
    {
        // Console Windows mặc định không phải UTF-8 → log tiếng Việt hiện
        // "l?ng nghe" (rig 2026-12-15). Đặt UTF-8; redirect pipe/file có
        // thể ném IOException → bỏ qua, không crash agent.
        try
        {
            Console.OutputEncoding = Encoding.UTF8;
        }
        catch (IOException)
        {
            // Giữ encoding mặc định.
        }

        string? configPath = null;
        string? listenOverride = null;
        string? backendOverride = null;
        for (int i = 0; i < args.Length; i++)
        {
            if (args[i] == "--config" && i + 1 < args.Length)
            {
                configPath = args[++i];
            }
            else if (args[i] == "--listen" && i + 1 < args.Length)
            {
                listenOverride = args[++i];
            }
            else if (args[i] == "--backend" && i + 1 < args.Length)
            {
                backendOverride = args[++i];
            }
            else if (args[i] == "--help" || args[i] == "-h")
            {
                Console.WriteLine("VCS Bridge Agent (VBP/1)");
                Console.WriteLine("Dùng: bridge-agent [--config <path>] [--listen <host:port>] [--backend fake]");
                Console.WriteLine("  --config   đường dẫn bridge-agent.json (mặc định: cạnh exe, rồi thư mục hiện tại)");
                Console.WriteLine("  --listen   ghi đè listenHost:listenPort (vd 127.0.0.1:0 = OS cấp cổng)");
                Console.WriteLine("  --backend  fake (P5.3) | plcsim (P5.4, chưa có)");
                Console.WriteLine("Token HMAC: biến môi trường theo tokenEnv trong config (mặc định VCS_BRIDGE_TOKEN).");
                return 0;
            }
            else
            {
                Console.Error.WriteLine("Tham số không rõ: " + args[i] + " (xem --help)");
                return 2;
            }
        }

        if (configPath == null)
        {
            string exeDir = AppDomain.CurrentDomain.BaseDirectory;
            string nextToExe = Path.Combine(exeDir, "bridge-agent.json");
            configPath = File.Exists(nextToExe) ? nextToExe : Path.Combine(Directory.GetCurrentDirectory(), "bridge-agent.json");
        }

        AgentConfig config;
        try
        {
            config = AgentConfig.Load(configPath);
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine("Lỗi cấu hình: " + ex.Message);
            return 2;
        }
        if (listenOverride != null)
        {
            string[] parts = listenOverride.Split(':');
            if (parts.Length != 2 || !int.TryParse(parts[1], out int port) || port < 0 || port > 65535)
            {
                Console.Error.WriteLine("--listen phải có dạng host:port (vd 127.0.0.1:4850, cổng 0 = OS cấp)");
                return 2;
            }
            config.ListenHost = parts[0];
            config.ListenPort = port;
        }
        if (backendOverride != null)
        {
            config.Backend = backendOverride;
        }

        IBackend backend;
        if (config.Backend == "fake")
        {
            backend = new FakeBackend();
        }
        else if (config.Backend == "plcsim")
        {
            Console.Error.WriteLine("Backend \"plcsim\" chưa có ở P5.3 (D3 — thuộc P5.4, cần X-006 + T-002 V21 E8/E9). Chạy với --backend fake.");
            return 2;
        }
        else
        {
            Console.Error.WriteLine("Backend không rõ: \"" + config.Backend + "\" (chỉ có fake ở P5.3; plcsim thuộc P5.4).");
            return 2;
        }

        BridgeLogger log = new BridgeLogger(config.LogLevel, string.IsNullOrEmpty(config.LogFile) ? null : config.LogFile);
        AgentServer server = new AgentServer(backend, config, log);
        ManualResetEventSlim stopSignal = new ManualResetEventSlim(false);
        Console.CancelKeyPress += (sender, e) =>
        {
            e.Cancel = true;
            stopSignal.Set();
        };
        AppDomain.CurrentDomain.ProcessExit += (sender, e) => stopSignal.Set();

        try
        {
            server.StartAsync().GetAwaiter().GetResult();
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine("Không khởi động được server: " + ex.Message);
            return 1;
        }
        // Dòng này để client/test biết cổng thực tế khi listenPort = 0.
        Console.WriteLine("VCS-Bridge-Agent listening on " + config.ListenHost + ":" + server.BoundPort + " (backend " + backend.BackendKind + ")");
        Console.Out.Flush();

        stopSignal.Wait();

        if (config.DestroyOnExit)
        {
            foreach (InstanceInfo inst in backend.ListInstances())
            {
                if (!inst.Adopted)
                {
                    try
                    {
                        backend.DestroyInstance(inst.Id);
                    }
                    catch
                    {
                        // Bỏ qua lỗi hủy lúc thoát.
                    }
                }
            }
        }
        try
        {
            server.StopAsync().GetAwaiter().GetResult();
        }
        catch (SocketException)
        {
            // Bỏ qua lỗi dừng listener.
        }
        server.Dispose();
        log.Info("VCS Bridge Agent đã dừng");
        return 0;
    }
}
