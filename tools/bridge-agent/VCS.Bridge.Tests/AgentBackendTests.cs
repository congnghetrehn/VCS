// Test backend plcsim khi không nạp được API (P5.4): spawn agent thật
// --backend plcsim → exit 2 + stderr chứa BRG-E020 (net8.0: cần net48;
// net48 không có PLCSIM: không tìm thấy DLL). Không chạy lén bằng fake.
// Test chạy cả net48 (Windows, exe) lẫn
// net8.0 (dotnet CLI + dll); cả hai đều nằm cạnh test assembly vì Tests
// đã ProjectReference Agent.
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace VCS.Bridge.Tests;

public class AgentBackendTests
{
    [Fact]
    public void BackendPlcsim_Exits2_WithBrgE020()
    {
        string dir = AppContext.BaseDirectory;
        string dll = Path.Combine(dir, "VCS.Bridge.Agent.dll");
        string exe = Path.Combine(dir, "VCS.Bridge.Agent.exe");
        ProcessStartInfo psi;
        if (RuntimeInformation.FrameworkDescription.StartsWith(".NET Framework", StringComparison.Ordinal))
        {
            // Test chạy net48 (Windows): chạy exe trực tiếp (.NET Framework).
            Assert.True(File.Exists(exe), "Thiếu VCS.Bridge.Agent.exe cạnh test assembly: " + dir);
            psi = new ProcessStartInfo(exe, "--backend plcsim");
        }
        else
        {
            // Test chạy net8.0: chạy dll qua dotnet CLI.
            Assert.True(File.Exists(dll), "Thiếu VCS.Bridge.Agent.dll cạnh test assembly: " + dir);
            psi = new ProcessStartInfo("dotnet", "\"" + dll + "\" --backend plcsim");
        }
        psi.RedirectStandardOutput = true;
        psi.RedirectStandardError = true;
        psi.UseShellExecute = false;

        using Process process = Process.Start(psi) ?? throw new InvalidOperationException("Không spawn được agent");
        bool exited = process.WaitForExit(15000);
        if (!exited)
        {
            try
            {
                process.Kill();
            }
            catch
            {
                // Bỏ qua — chỉ dọn tiến trình treo.
            }
        }
        string stderr = process.StandardError.ReadToEnd();
        string stdout = process.StandardOutput.ReadToEnd();
        Assert.True(exited, "Agent --backend plcsim không thoát trong 15 s (stdout: " + stdout + ")");
        Assert.Equal(2, process.ExitCode);
        Assert.Contains("BRG-E020", stderr);
    }
}
