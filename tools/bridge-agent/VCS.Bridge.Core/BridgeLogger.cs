// Logger đơn giản cho Bridge Agent: console (+ file nếu cấu hình) và vòng
// đệm 100 dòng gần nhất cho lệnh diag.log. KHÔNG log token/auth (chỉ log
// "hello auth sai", không log giá trị auth).
namespace VCS.Bridge.Core;

public enum BridgeLogLevel
{
    Debug = 0,
    Info = 1,
    Warn = 2,
    Error = 3,
}

public class BridgeLogger
{
    private readonly BridgeLogLevel _minLevel;
    private readonly string? _filePath;
    private readonly Queue<string> _recent = new Queue<string>();
    private readonly object _lock = new object();

    public BridgeLogger(string level, string? filePath)
    {
        _minLevel = ParseLevel(level);
        _filePath = string.IsNullOrEmpty(filePath) ? null : filePath;
    }

    public static BridgeLogLevel ParseLevel(string level)
    {
        switch ((level ?? "").Trim().ToLowerInvariant())
        {
            case "debug": return BridgeLogLevel.Debug;
            case "warn": return BridgeLogLevel.Warn;
            case "error": return BridgeLogLevel.Error;
            default: return BridgeLogLevel.Info;
        }
    }

    public void Debug(string message)
    {
        Write(BridgeLogLevel.Debug, message);
    }

    public void Info(string message)
    {
        Write(BridgeLogLevel.Info, message);
    }

    public void Warn(string message)
    {
        Write(BridgeLogLevel.Warn, message);
    }

    public void Error(string message)
    {
        Write(BridgeLogLevel.Error, message);
    }

    private void Write(BridgeLogLevel level, string message)
    {
        string line = "[" + DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ") + "] " + level.ToString().ToUpperInvariant() + " " + message;
        lock (_lock)
        {
            _recent.Enqueue(line);
            while (_recent.Count > 100)
            {
                _recent.Dequeue();
            }
        }
        if (level < _minLevel)
        {
            return;
        }
        Console.WriteLine(line);
        if (_filePath != null)
        {
            try
            {
                File.AppendAllText(_filePath, line + Environment.NewLine);
            }
            catch
            {
                // Ghi log file lỗi thì bỏ qua (không làm sập agent).
            }
        }
    }

    /// <summary>100 dòng log gần nhất (cho diag.log).</summary>
    public List<string> RecentEntries()
    {
        lock (_lock)
        {
            return new List<string>(_recent);
        }
    }
}
