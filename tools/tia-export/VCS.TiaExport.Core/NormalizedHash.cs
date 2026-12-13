// NormalizedHash.cs -- normalised SHA-256 for manifest.json (M5 §8.3:
// strip BOM, LF). Algorithm inherited from the T-003 v5 prototype, which
// matched the manifest 10/10 on the real rig: detect UTF-8/UTF-16LE/
// UTF-16BE BOM, decode, drop a leading U+FEFF, CRLF/CR -> LF, hash the
// UTF-8 (no BOM) bytes. One deliberate tightening vs v5: decoding is
// strict, so bytes that are not valid text fall back to hashing the raw
// bytes and report RawFallback -- v5 intended that fallback (it warned
// "hashing the raw bytes instead") but its non-strict decoder could
// never throw, so the fallback was unreachable. Valid SimaticML XML
// hashes identically either way. C# 5 only.

using System;
using System.Security.Cryptography;
using System.Text;

namespace VCS.TiaExport.Core
{
    public sealed class HashResult
    {
        public string Sha256;
        // True when the bytes could not be decoded as text and the raw
        // bytes were hashed instead; the caller must warn (never silent).
        public bool RawFallback;
    }

    public static class NormalizedHash
    {
        public static HashResult Compute(byte[] raw)
        {
            if (raw == null) throw new ArgumentNullException("raw");
            string text;
            int offset = 0;
            Encoding encoding = new UTF8Encoding(false, true);
            if (raw.Length >= 3 && raw[0] == 0xEF && raw[1] == 0xBB && raw[2] == 0xBF)
            {
                offset = 3;
                encoding = new UTF8Encoding(false, true);
            }
            else if (raw.Length >= 2 && raw[0] == 0xFF && raw[1] == 0xFE)
            {
                offset = 2;
                encoding = new UnicodeEncoding(false, false, true); // UTF-16LE
            }
            else if (raw.Length >= 2 && raw[0] == 0xFE && raw[1] == 0xFF)
            {
                offset = 2;
                encoding = new UnicodeEncoding(true, false, true); // UTF-16BE
            }
            try
            {
                text = encoding.GetString(raw, offset, raw.Length - offset);
            }
            catch (Exception)
            {
                return new HashResult { Sha256 = HashBytes(raw), RawFallback = true };
            }
            if (text.Length > 0 && text[0] == '\uFEFF') text = text.Substring(1);
            text = text.Replace("\r\n", "\n").Replace("\r", "\n");
            return new HashResult
            {
                Sha256 = HashBytes(new UTF8Encoding(false).GetBytes(text)),
                RawFallback = false
            };
        }

        public static string HashBytes(byte[] bytes)
        {
            using (SHA256 sha = SHA256.Create())
            {
                byte[] hash = sha.ComputeHash(bytes);
                var sb = new StringBuilder(hash.Length * 2);
                foreach (byte b in hash) sb.Append(b.ToString("x2"));
                return sb.ToString();
            }
        }
    }
}
