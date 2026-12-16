// Cấu hình Bridge Agent (M5 §5.7): file bridge-agent.json + CLI override.
// File thiếu → dùng mặc định; JSON hỏng → lỗi rõ ràng (không dùng mặc định im lặng).
using System.Text.Json;

namespace VCS.Bridge.Core;

/// <summary>Cấu hình agent đã resolve (mọi trường đều có giá trị sau Load).</summary>
public class AgentConfig
{
    public string ListenHost { get; set; } = "127.0.0.1";
    public int ListenPort { get; set; } = 4850;
    /// <summary>Tên biến môi trường chứa token HMAC (mặc định VCS_BRIDGE_TOKEN).</summary>
    public string TokenEnv { get; set; } = "VCS_BRIDGE_TOKEN";
    /// <summary>Backend: "fake" (P5.3) | "plcsim" (P5.4).</summary>
    public string Backend { get; set; } = "fake";
    /// <summary>Timeout một lệnh (ms); quá → BRG-E010.</summary>
    public int CommandTimeoutMs { get; set; } = 5000;
    public string ApiVersion { get; set; } = "vbp/1";
    /// <summary>Hủy instance đã tạo (không adopt) khi agent thoát.</summary>
    public bool DestroyOnExit { get; set; } = false;
    public string LogLevel { get; set; } = "info";
    /// <summary>Đường dẫn file log (rỗng = chỉ log ra console).</summary>
    public string LogFile { get; set; } = "";
    /// <summary>Backend plcsim: thư mục API\&lt;ver&gt; (mặc định "8.0", P5.4 tier C câu 1).</summary>
    public string PlcsimApiVersion { get; set; } = "8.0";
    /// <summary>Backend plcsim: đường dẫn DLL API ghi đè (rỗng = registry).</summary>
    public string PlcsimApiDllPath { get; set; } = "";
    /// <summary>Backend plcsim: kích thước ảnh I/O exchange (byte, mặc định 1024).</summary>
    public int PlcsimIoInputBytes { get; set; } = 1024;
    public int PlcsimIoOutputBytes { get; set; } = 1024;

    /// <summary>
    /// Đọc file config (JSON). File không tồn tại → mặc định.
    /// JSON hỏng / sai kiểu → InvalidOperationException với thông điệp rõ ràng.
    /// </summary>
    public static AgentConfig Load(string path)
    {
        AgentConfig cfg = new AgentConfig();
        if (!File.Exists(path))
        {
            return cfg;
        }
        JsonElement root;
        try
        {
            string text = File.ReadAllText(path);
            using JsonDocument doc = JsonDocument.Parse(text);
            root = doc.RootElement.Clone();
        }
        catch (Exception ex) when (ex is JsonException || ex is IOException)
        {
            throw new InvalidOperationException("Không đọc được file cấu hình " + path + ": " + ex.Message, ex);
        }
        if (root.ValueKind != JsonValueKind.Object)
        {
            throw new InvalidOperationException("File cấu hình " + path + " phải là một object JSON");
        }
        cfg.ListenHost = VbpJson.GetString(root, "listenHost", cfg.ListenHost);
        long? port = VbpJson.GetInt64(root, "listenPort");
        if (port.HasValue)
        {
            if (port.Value < 0 || port.Value > 65535)
            {
                throw new InvalidOperationException("listenPort phải trong 0..65535, nhận " + port.Value);
            }
            cfg.ListenPort = (int)port.Value;
        }
        cfg.TokenEnv = VbpJson.GetString(root, "tokenEnv", cfg.TokenEnv);
        cfg.Backend = VbpJson.GetString(root, "backend", cfg.Backend);
        long? timeout = VbpJson.GetInt64(root, "commandTimeoutMs");
        if (timeout.HasValue)
        {
            if (timeout.Value <= 0)
            {
                throw new InvalidOperationException("commandTimeoutMs phải > 0, nhận " + timeout.Value);
            }
            cfg.CommandTimeoutMs = (int)timeout.Value;
        }
        cfg.ApiVersion = VbpJson.GetString(root, "apiVersion", cfg.ApiVersion);
        bool? destroy = VbpJson.GetBool(root, "destroyOnExit");
        if (destroy.HasValue)
        {
            cfg.DestroyOnExit = destroy.Value;
        }
        cfg.LogLevel = VbpJson.GetString(root, "logLevel", cfg.LogLevel);
        cfg.LogFile = VbpJson.GetString(root, "logFile", cfg.LogFile);
        cfg.PlcsimApiVersion = VbpJson.GetString(root, "plcsimApiVersion", cfg.PlcsimApiVersion);
        cfg.PlcsimApiDllPath = VbpJson.GetString(root, "plcsimApiDllPath", cfg.PlcsimApiDllPath);
        cfg.PlcsimIoInputBytes = ReadPositiveInt(root, "plcsimIoInputBytes", cfg.PlcsimIoInputBytes);
        cfg.PlcsimIoOutputBytes = ReadPositiveInt(root, "plcsimIoOutputBytes", cfg.PlcsimIoOutputBytes);
        return cfg;
    }

    private static int ReadPositiveInt(JsonElement root, string name, int fallback)
    {
        long? v = VbpJson.GetInt64(root, name);
        if (!v.HasValue)
        {
            return fallback;
        }
        if (v.Value <= 0 || v.Value > 32768)
        {
            throw new InvalidOperationException(name + " phải trong 1..32768, nhận " + v.Value);
        }
        return (int)v.Value;
    }

    /// <summary>Token HMAC lấy từ biến môi trường (null = chưa cấu hình token).</summary>
    public string? ResolveToken()
    {
        string? token = Environment.GetEnvironmentVariable(TokenEnv);
        return string.IsNullOrEmpty(token) ? null : token;
    }
}
