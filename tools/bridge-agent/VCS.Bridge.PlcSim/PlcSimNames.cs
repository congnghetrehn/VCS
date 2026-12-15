// Chuẩn hóa tên symbolic (P5.4 mục 4): tên thật trong TagInfos không có
// ngoặc kép (F-013: "DB_Count.Count"); adapter VCS có thể gửi dạng
// "\"DB_Motor\".\"M01\".\"Start\"". Thử tên gốc trước, không có thì bỏ
// ngoặc kép từng segment rồi thử lại. Không tự thêm ngoặc kép.
namespace VCS.Bridge.PlcSim;

public static class PlcSimNames
{
    /// <summary>Bỏ ngoặc kép quanh từng segment: "A"."B" → A.B; A.B giữ nguyên.</summary>
    public static string StripQuotes(string name)
    {
        string[] parts = name.Split('.');
        for (int i = 0; i < parts.Length; i++)
        {
            string p = parts[i].Trim();
            if (p.Length >= 2 && p[0] == '"' && p[p.Length - 1] == '"')
            {
                p = p.Substring(1, p.Length - 2);
            }
            parts[i] = p;
        }
        return string.Join(".", parts);
    }

    /// <summary>
    /// Tìm tên thật trong tag list: khớp nguyên văn trước, rồi dạng bỏ
    /// ngoặc kép. Không khớp → null (caller ném BRG-E013 kèm tên đã thử).
    /// </summary>
    public static string? Resolve(string requested, IReadOnlyCollection<string> tagNames)
    {
        foreach (string t in tagNames)
        {
            if (t == requested)
            {
                return t;
            }
        }
        string stripped = StripQuotes(requested);
        if (stripped != requested)
        {
            foreach (string t in tagNames)
            {
                if (t == stripped)
                {
                    return t;
                }
            }
        }
        return null;
    }
}
