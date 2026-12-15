// Test encoding console (P5.4 mục 6): log tiếng Việt "lắng nghe" phải ra
// stdout dạng byte UTF-8, không phải "l?ng nghe" theo codepage console
// Windows (rig 2026-12-15). Spawn agent fake cổng 0, đọc byte thô.
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace VCS.Bridge.Tests;

public class AgentEncodingTests
{
    [Fact]
    public void FakeAgent_StdoutContainsUtf8VietnameseLog()
    {
        string dir = AppContext.BaseDirectory;
        string dll = Path.Combine(dir, "VCS.Bridge.Agent.dll");
        string exe = Path.Combine(dir, "VCS.Bridge.Agent.exe");
        ProcessStartInfo psi;
        if (RuntimeInformation.FrameworkDescription.StartsWith(".NET Framework", StringComparison.Ordinal))
        {
            Assert.True(File.Exists(exe), "Thiếu VCS.Bridge.Agent.exe cạnh test assembly: " + dir);
            psi = new ProcessStartInfo(exe, "--backend fake --listen 127.0.0.1:0");
        }
        else
        {
            Assert.True(File.Exists(dll), "Thiếu VCS.Bridge.Agent.dll cạnh test assembly: " + dir);
            psi = new ProcessStartInfo("dotnet", "\"" + dll + "\" --backend fake --listen 127.0.0.1:0");
        }
        psi.RedirectStandardOutput = true;
        psi.RedirectStandardError = true;
        psi.UseShellExecute = false;

        using Process process = Process.Start(psi) ?? throw new InvalidOperationException("Không spawn được agent");
        try
        {
            // Đọc byte thô tới khi thấy dòng listening (agent in log Info trước đó).
            MemoryStream buffer = new MemoryStream();
            byte[] chunk = new byte[4096];
            DateTime deadline = DateTime.UtcNow.AddSeconds(20);
            string text = "";
            while (DateTime.UtcNow < deadline && !text.Contains("listening on"))
            {
                Task<int> read = process.StandardOutput.BaseStream.ReadAsync(chunk, 0, chunk.Length);
                if (!read.Wait(TimeSpan.FromSeconds(5)))
                {
                    break;
                }
                int n = read.Result;
                if (n <= 0)
                {
                    break;
                }
                buffer.Write(chunk, 0, n);
                text = Encoding.UTF8.GetString(buffer.ToArray());
            }
            Assert.Contains("listening on", text);
            Assert.Contains("lắng nghe", text);
            Assert.DoesNotContain("l?ng nghe", text);
        }
        finally
        {
            try
            {
                if (!process.HasExited)
                {
                    process.Kill();
                }
            }
            catch
            {
                // Bỏ qua — chỉ dọn tiến trình.
            }
        }
    }
}
