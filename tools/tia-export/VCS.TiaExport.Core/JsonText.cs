// JsonText.cs -- hand-rolled JSON string escaping, inherited verbatim
// from the T-003 v5 prototype (net48 has no System.Text.Json and the
// exporter adds no third-party dependency). C# 5 only.

using System.Text;

namespace VCS.TiaExport.Core
{
    public static class JsonText
    {
        public static string Escape(string s)
        {
            if (s == null) return "";
            var sb = new StringBuilder(s.Length + 2);
            foreach (char c in s)
            {
                switch (c)
                {
                    case '\\': sb.Append("\\\\"); break;
                    case '"': sb.Append("\\\""); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    case '\b': sb.Append("\\b"); break;
                    case '\f': sb.Append("\\f"); break;
                    default:
                        if (c < 0x20) sb.Append("\\u" + ((int)c).ToString("x4"));
                        else sb.Append(c);
                        break;
                }
            }
            return sb.ToString();
        }

        // JSON string literal, or the literal null for a null value.
        public static string Str(string s)
        {
            if (s == null) return "null";
            return "\"" + Escape(s) + "\"";
        }

        public static string Int(int? v)
        {
            if (v == null) return "null";
            return v.Value.ToString();
        }

        public static string Bool(bool v)
        {
            return v ? "true" : "false";
        }
    }
}
