// Entry point Bridge Agent (M5 §5.7): đọc cấu hình, chọn backend, chạy server.
// Backend "plcsim" (P5.4): bind API PLCSIM Advanced bằng reflection, chỉ
// bản net48 x64; --probe in báo cáo bind + dump member rồi thoát.
// Dùng: bridge-agent [--config <path>] [--listen <host:port>] [--backend fake|plcsim] [--probe]
// Token HMAC lấy từ biến môi trường chỉ bởi tokenEnv (mặc định VCS_BRIDGE_TOKEN).
using System.Net.Sockets;
using System.Text;
using VCS.Bridge.Core;
using VCS.Bridge.Fake;
using VCS.Bridge.PlcSim;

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
        bool probe = false;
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
            else if (args[i] == "--probe")
            {
                probe = true;
            }
            else if (args[i] == "--help" || args[i] == "-h")
            {
                Console.WriteLine("VCS Bridge Agent (VBP/1)");
                Console.WriteLine("Dùng: bridge-agent [--config <path>] [--listen <host:port>] [--backend fake|plcsim] [--probe]");
                Console.WriteLine("  --config   đường dẫn bridge-agent.json (mặc định: cạnh exe, rồi thư mục hiện tại)");
                Console.WriteLine("  --listen   ghi đè listenHost:listenPort (vd 127.0.0.1:0 = OS cấp cổng)");
                Console.WriteLine("  --backend  fake | plcsim (PLCSIM Advanced thật, bản net48 x64)");
                Console.WriteLine("  --probe    với --backend plcsim: in báo cáo bind + dump member API rồi thoát");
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

        BridgeLogger log = new BridgeLogger(config.LogLevel, string.IsNullOrEmpty(config.LogFile) ? null : config.LogFile);

        IBackend backend;
        if (config.Backend == "fake")
        {
            if (probe)
            {
                Console.Error.WriteLine("--probe chỉ dùng với --backend plcsim.");
                return 2;
            }
            backend = new FakeBackend();
        }
        else if (config.Backend == "plcsim")
        {
            PlcSimOptions options = new PlcSimOptions
            {
                ApiVersion = config.PlcsimApiVersion,
                ApiDllPath = config.PlcsimApiDllPath,
                IoInputBytes = config.PlcsimIoInputBytes,
                IoOutputBytes = config.PlcsimIoOutputBytes,
            };
            ReflectionPlcSimApi api;
            try
            {
                string dllPath = PlcSimConfig.ResolveDllPath(options, ReadRegistryPath(), File.Exists);
                api = new ReflectionPlcSimApi(dllPath, log);
            }
            catch (BridgeError ex)
            {
                Console.Error.WriteLine(ex.Message);
                return 2;
            }
            if (probe)
            {
                foreach (string line in api.ProbeReport())
                {
                    Console.WriteLine(line);
                }
                Console.WriteLine(api.RequiredMembersOk
                    ? "[PROBE] overall: PASS (required đủ)"
                    : "[PROBE] overall: FAIL (thiếu member required)");
                return api.RequiredMembersOk ? 0 : 2;
            }
            backend = new PlcSimBackend(api, options, log);
        }
        else
        {
            Console.Error.WriteLine("Backend không rõ: \"" + config.Backend + "\" (chỉ có fake | plcsim).");
            return 2;
        }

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

    /// <summary>Đọc Path từ registry PLCSIMADV_SimRT (F-002); null nếu không có.</summary>
    private static string? ReadRegistryPath()
    {
        if (!System.Runtime.InteropServices.RuntimeInformation.IsOSPlatform(
                System.Runtime.InteropServices.OSPlatform.Windows))
        {
            return null;
        }
        try
        {
            using Microsoft.Win32.RegistryKey? key =
                Microsoft.Win32.Registry.LocalMachine.OpenSubKey(PlcSimConfig.RegistryKey);
            return key?.GetValue("Path") as string;
        }
        catch
        {
            return null;
        }
    }
}
