// Hello auth (M5 §6.2): HMAC-SHA256(secret, "vbp/1:hello:" + clientId), hex.
// Port của computeHelloAuth/verifyHelloAuth phía TS (vbp.ts).
// So sánh hằng thời gian viết tay (CryptographicOperations chỉ có từ
// .NET Standard 2.1, net48 không có).
using System.Security.Cryptography;
using System.Text;

namespace VCS.Bridge.Core;

public static class VbpAuth
{
    private const string HelloPrefix = "vbp/1:hello:";

    /// <summary>Tính auth cho lệnh hello. Secret rỗng → ArgumentException (fail-loud).</summary>
    public static string ComputeHelloAuth(string secret, string clientId)
    {
        if (string.IsNullOrEmpty(secret))
        {
            throw new ArgumentException("ComputeHelloAuth: secret không được rỗng");
        }
        byte[] key = Encoding.UTF8.GetBytes(secret);
        byte[] msg = Encoding.UTF8.GetBytes(HelloPrefix + clientId);
        using HMACSHA256 hmac = new HMACSHA256(key);
        byte[] hash = hmac.ComputeHash(msg);
        StringBuilder sb = new StringBuilder(hash.Length * 2);
        foreach (byte b in hash)
        {
            sb.Append(b.ToString("x2"));
        }
        return sb.ToString();
    }

    /// <summary>Kiểm tra auth hello (so sánh hằng thời gian; sai độ dài → false).</summary>
    public static bool VerifyHelloAuth(string secret, string clientId, string auth)
    {
        string expected;
        try
        {
            expected = ComputeHelloAuth(secret, clientId);
        }
        catch
        {
            return false;
        }
        byte[] a = Encoding.UTF8.GetBytes(auth);
        byte[] b = Encoding.UTF8.GetBytes(expected);
        if (a.Length != b.Length)
        {
            return false;
        }
        int diff = 0;
        for (int i = 0; i < a.Length; i++)
        {
            diff |= a[i] ^ b[i];
        }
        return diff == 0;
    }
}
