// Resolve đường dẫn DLL API PLCSIM (P5.4 mục 3/4, F-002): ghi đè config
// thắng; không thì registry HKLM\SOFTWARE\Wow6432Node\Siemens\Shared
// Tools\PLCSIMADV_SimRT giá trị Path + API\<ver>\<dll>. Thuần + inject
// registry/fs để test trên Linux.
using VCS.Bridge.Core;

namespace VCS.Bridge.PlcSim;

public class PlcSimOptions
{
    public string ApiVersion { get; set; } = "8.0";
    /// <summary>Đường dẫn DLL ghi đè (rỗng = registry).</summary>
    public string ApiDllPath { get; set; } = "";
    public int IoInputBytes { get; set; } = 1024;
    public int IoOutputBytes { get; set; } = 1024;
    /// <summary>Chờ tag list đầy sau UpdateTagList bất đồng bộ (ms).</summary>
    public int TagListTimeoutMs { get; set; } = 15000;
}

public static class PlcSimConfig
{
    public const string DllFileName = "Siemens.Simatic.Simulation.Runtime.Api.x64.dll";
    public const string RegistryKey = @"SOFTWARE\Wow6432Node\Siemens\Shared Tools\PLCSIMADV_SimRT";

    /// <summary>
    /// Trả đường dẫn DLL sẽ nạp. registryPath = giá trị Path đọc từ
    /// registry (null nếu không đọc được); fileExists kiểm tồn tại.
    /// Không tìm thấy → BRG-E020 nêu mọi đường dẫn đã thử.
    /// </summary>
    public static string ResolveDllPath(PlcSimOptions options, string? registryPath, Func<string, bool> fileExists)
    {
        List<string> tried = new List<string>();
        if (!string.IsNullOrEmpty(options.ApiDllPath))
        {
            tried.Add(options.ApiDllPath);
            if (fileExists(options.ApiDllPath))
            {
                return options.ApiDllPath;
            }
            throw new BridgeError("BRG-E020",
                "plcsimApiDllPath không tồn tại: " + options.ApiDllPath
                + " — kiểm tra cấu hình bridge-agent.json hoặc bỏ ghi đè để dùng registry.");
        }
        if (!string.IsNullOrEmpty(registryPath))
        {
            string candidate = Combine(registryPath!, "API", options.ApiVersion, DllFileName);
            tried.Add(candidate);
            if (fileExists(candidate))
            {
                return candidate;
            }
        }
        throw new BridgeError("BRG-E020",
            "Không tìm thấy DLL API PLCSIM " + DllFileName + " cho plcsimApiVersion=\""
            + options.ApiVersion + "\". Đã thử: "
            + (tried.Count > 0 ? string.Join("; ", tried) : "(registry không có giá trị Path)")
            + ". Kiểm tra PLCSIM Advanced đã cài, plcsimApiVersion đúng thư mục API\\<ver>, "
            + "hoặc đặt plcsimApiDllPath trong bridge-agent.json. Chạy --probe để xem báo cáo bind.");
    }

    private static string Combine(params string[] parts)
    {
        // Dùng dấu \ của Windows bất kể OS đang chạy test (đường dẫn đích là Windows).
        string result = parts[0].TrimEnd('\\', '/');
        for (int i = 1; i < parts.Length; i++)
        {
            result += "\\" + parts[i].Trim('\\', '/');
        }
        return result;
    }
}
