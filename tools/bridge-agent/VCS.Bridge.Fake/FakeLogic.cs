// Logic Fake PLC từ script JSON (ADR 0012): một scan = chạy các rule theo
// thứ tự (ngữ nghĩa tuần tự như OB1). Biểu thức: ref/const/and/or/not.
// Rule: assign / increment / timer. Timer dùng sim time (scanPeriodMs),
// không dùng đồng hồ thật (AGENTS.md §4).
using System.Text.Json;

namespace VCS.Bridge.Fake;

/// <summary>Định nghĩa một tag của Fake instance.</summary>
public class FakeTagDef
{
    public string Name { get; set; } = "";
    public string Type { get; set; } = "Bool";
    public FakeAddress? Address { get; set; }
}

/// <summary>Một biểu thức trong rule (ref/const/and/or/not).</summary>
public abstract class FakeExpr
{
    public abstract object? Eval(FakeInstance inst);
}

public class FakeRefExpr : FakeExpr
{
    public string Ref { get; set; } = "";
    public override object? Eval(FakeInstance inst)
    {
        return inst.ReadRef(Ref);
    }
}

public class FakeConstExpr : FakeExpr
{
    public object? Value { get; set; }
    public override object? Eval(FakeInstance inst)
    {
        return Value;
    }
}

public class FakeAndExpr : FakeExpr
{
    public List<FakeExpr> Operands { get; set; } = new List<FakeExpr>();
    public override object? Eval(FakeInstance inst)
    {
        foreach (FakeExpr e in Operands)
        {
            object? v = e.Eval(inst);
            if (!(v is bool b))
            {
                throw new InvalidOperationException("and cần toán hạng bool, nhận " + (v == null ? "null" : v.GetType().Name));
            }
            if (!b)
            {
                return false;
            }
        }
        return true;
    }
}

public class FakeOrExpr : FakeExpr
{
    public List<FakeExpr> Operands { get; set; } = new List<FakeExpr>();
    public override object? Eval(FakeInstance inst)
    {
        foreach (FakeExpr e in Operands)
        {
            object? v = e.Eval(inst);
            if (!(v is bool b))
            {
                throw new InvalidOperationException("or cần toán hạng bool, nhận " + (v == null ? "null" : v.GetType().Name));
            }
            if (b)
            {
                return true;
            }
        }
        return false;
    }
}

public class FakeNotExpr : FakeExpr
{
    public FakeExpr Operand { get; set; } = null!;
    public override object? Eval(FakeInstance inst)
    {
        object? v = Operand.Eval(inst);
        if (!(v is bool b))
        {
            throw new InvalidOperationException("not cần toán hạng bool, nhận " + (v == null ? "null" : v.GetType().Name));
        }
        return !b;
    }
}

/// <summary>Một rule trong script (assign / increment / timer).</summary>
public abstract class FakeRule
{
    public abstract void Execute(FakeInstance inst, int scanPeriodMs);
}

public class FakeAssignRule : FakeRule
{
    public string Target { get; set; } = "";
    public FakeExpr Value { get; set; } = null!;
    public override void Execute(FakeInstance inst, int scanPeriodMs)
    {
        object? v = Value.Eval(inst);
        inst.WriteRef(Target, v);
    }
}

public class FakeIncrementRule : FakeRule
{
    public string Target { get; set; } = "";
    public override void Execute(FakeInstance inst, int scanPeriodMs)
    {
        object? cur = inst.ReadRef(Target);
        if (!(cur is long l))
        {
            throw new InvalidOperationException("increment cần target Int, " + Target + " hiện là " + (cur == null ? "null" : cur.GetType().Name));
        }
        inst.WriteRef(Target, l + 1);
    }
}

public class FakeTimerRule : FakeRule
{
    public string Output { get; set; } = "";
    public FakeExpr Input { get; set; } = null!;
    public int PresetMs { get; set; }

    public override void Execute(FakeInstance inst, int scanPeriodMs)
    {
        object? v = Input.Eval(inst);
        if (!(v is bool b))
        {
            throw new InvalidOperationException("timer input cần bool, nhận " + (v == null ? "null" : v.GetType().Name));
        }
        long elapsed = inst.GetTimerElapsed(Output);
        if (b)
        {
            elapsed += scanPeriodMs;
            inst.SetTimerElapsed(Output, elapsed);
            inst.WriteRef(Output, elapsed >= PresetMs);
        }
        else
        {
            inst.SetTimerElapsed(Output, 0);
            inst.WriteRef(Output, false);
        }
    }
}

/// <summary>
/// Script logic Fake đã parse: danh sách tag + danh sách rule.
/// Parse kiểm tra cấu trúc + ref phải giải quyết được (tên tag hoặc địa
/// chỉ tuyệt đối); lỗi → ArgumentException với thông điệp rõ ràng.
/// </summary>
public class FakeScript
{
    public List<FakeTagDef> Tags { get; set; } = new List<FakeTagDef>();
    public List<FakeRule> Rules { get; set; } = new List<FakeRule>();

    /// <summary>
    /// Clone script cho một instance mới: danh sách tag là bản sao riêng
    /// (ReplaceTags chỉ đổi tag list của đúng instance đó); rules không có
    /// trạng thái nên dùng chung được.
    /// </summary>
    public FakeScript Clone()
    {
        FakeScript clone = new FakeScript();
        foreach (FakeTagDef t in Tags)
        {
            clone.Tags.Add(new FakeTagDef { Name = t.Name, Type = t.Type, Address = t.Address });
        }
        clone.Rules.AddRange(Rules);
        return clone;
    }

    public FakeTagDef? FindTag(string name)
    {
        foreach (FakeTagDef t in Tags)
        {
            if (t.Name == name)
            {
                return t;
            }
        }
        return null;
    }

    public static FakeScript Parse(string json)
    {
        JsonElement root;
        try
        {
            using JsonDocument doc = JsonDocument.Parse(json);
            root = doc.RootElement.Clone();
        }
        catch (JsonException ex)
        {
            throw new ArgumentException("script JSON không parse được: " + ex.Message, ex);
        }
        return Parse(root);
    }

    public static FakeScript Parse(JsonElement root)
    {
        if (root.ValueKind != JsonValueKind.Object)
        {
            throw new ArgumentException("script phải là một object JSON");
        }
        FakeScript script = new FakeScript();
        JsonElement tagsEl;
        if (root.TryGetProperty("tags", out tagsEl))
        {
            if (tagsEl.ValueKind != JsonValueKind.Array)
            {
                throw new ArgumentException("script.tags phải là mảng");
            }
            HashSet<string> names = new HashSet<string>();
            foreach (JsonElement t in tagsEl.EnumerateArray())
            {
                if (t.ValueKind != JsonValueKind.Object)
                {
                    throw new ArgumentException("mỗi tag phải là object");
                }
                string name = GetString(t, "name");
                string type = GetString(t, "type");
                if (string.IsNullOrEmpty(name))
                {
                    throw new ArgumentException("tag thiếu name");
                }
                if (!names.Add(name))
                {
                    throw new ArgumentException("tag trùng tên: " + name);
                }
                if (type != "Bool" && type != "Int" && type != "Real" && type != "String")
                {
                    throw new ArgumentException("tag " + name + ": type phải Bool/Int/Real/String, nhận " + type);
                }
                string address = GetString(t, "address");
                FakeAddress? addr = null;
                if (type == "String")
                {
                    if (!string.IsNullOrEmpty(address))
                    {
                        throw new ArgumentException("tag String không dùng địa chỉ bộ nhớ: " + name);
                    }
                }
                else
                {
                    if (string.IsNullOrEmpty(address))
                    {
                        throw new ArgumentException("tag " + name + " thiếu address");
                    }
                    try
                    {
                        addr = FakeAddress.Parse(address);
                    }
                    catch (ArgumentException ex)
                    {
                        throw new ArgumentException("tag " + name + ": " + ex.Message, ex);
                    }
                    if (type == "Bool" && addr.Size != FakeSize.Bit)
                    {
                        throw new ArgumentException("tag Bool " + name + " cần địa chỉ bit (vd %I0.0), nhận " + address);
                    }
                    if (type == "Int" && addr.Size != FakeSize.Word && addr.Size != FakeSize.DWord)
                    {
                        throw new ArgumentException("tag Int " + name + " cần địa chỉ Word/DWord (vd %MW2), nhận " + address);
                    }
                    if (type == "Real" && addr.Size != FakeSize.DWord)
                    {
                        throw new ArgumentException("tag Real " + name + " cần địa chỉ DWord (vd %MD0), nhận " + address);
                    }
                }
                script.Tags.Add(new FakeTagDef { Name = name, Type = type, Address = addr });
            }
        }
        JsonElement rulesEl;
        if (root.TryGetProperty("rules", out rulesEl))
        {
            if (rulesEl.ValueKind != JsonValueKind.Array)
            {
                throw new ArgumentException("script.rules phải là mảng");
            }
            foreach (JsonElement r in rulesEl.EnumerateArray())
            {
                script.Rules.Add(ParseRule(r, script));
            }
        }
        return script;
    }

    private static FakeRule ParseRule(JsonElement r, FakeScript script)
    {
        if (r.ValueKind != JsonValueKind.Object)
        {
            throw new ArgumentException("mỗi rule phải là object");
        }
        JsonElement assignEl;
        if (r.TryGetProperty("assign", out assignEl))
        {
            string target = GetString(assignEl, "target");
            JsonElement valueEl;
            if (string.IsNullOrEmpty(target) || !assignEl.TryGetProperty("value", out valueEl))
            {
                throw new ArgumentException("rule assign cần {target, value}");
            }
            CheckRef(target, script);
            return new FakeAssignRule { Target = target, Value = ParseExpr(valueEl, script) };
        }
        JsonElement incEl;
        if (r.TryGetProperty("increment", out incEl))
        {
            string target = GetString(incEl, "target");
            if (string.IsNullOrEmpty(target))
            {
                throw new ArgumentException("rule increment cần {target}");
            }
            CheckRef(target, script);
            return new FakeIncrementRule { Target = target };
        }
        JsonElement timerEl;
        if (r.TryGetProperty("timer", out timerEl))
        {
            string output = GetString(timerEl, "output");
            JsonElement inputEl;
            long preset;
            if (string.IsNullOrEmpty(output) || !timerEl.TryGetProperty("input", out inputEl)
                || !timerEl.TryGetProperty("presetMs", out JsonElement presetEl)
                || presetEl.ValueKind != JsonValueKind.Number || !presetEl.TryGetInt64(out preset) || preset < 0)
            {
                throw new ArgumentException("rule timer cần {output, input, presetMs >= 0}");
            }
            CheckRef(output, script);
            return new FakeTimerRule { Output = output, Input = ParseExpr(inputEl, script), PresetMs = (int)preset };
        }
        throw new ArgumentException("rule phải có đúng một trong assign/increment/timer");
    }

    private static FakeExpr ParseExpr(JsonElement e, FakeScript script)
    {
        if (e.ValueKind != JsonValueKind.Object)
        {
            throw new ArgumentException("biểu thức phải là object");
        }
        JsonElement refEl;
        if (e.TryGetProperty("ref", out refEl))
        {
            string r = refEl.ValueKind == JsonValueKind.String ? (refEl.GetString() ?? "") : "";
            if (string.IsNullOrEmpty(r))
            {
                throw new ArgumentException("expr ref cần string không rỗng");
            }
            CheckRef(r, script);
            return new FakeRefExpr { Ref = r };
        }
        JsonElement constEl;
        if (e.TryGetProperty("const", out constEl))
        {
            object? v = null;
            if (constEl.ValueKind == JsonValueKind.True)
            {
                v = true;
            }
            else if (constEl.ValueKind == JsonValueKind.False)
            {
                v = false;
            }
            else if (constEl.ValueKind == JsonValueKind.Number)
            {
                if (constEl.TryGetInt64(out long n))
                {
                    v = n;
                }
                else
                {
                    v = constEl.GetDouble();
                }
            }
            else if (constEl.ValueKind == JsonValueKind.String)
            {
                v = constEl.GetString();
            }
            else
            {
                throw new ArgumentException("expr const chỉ nhận bool/số/string");
            }
            return new FakeConstExpr { Value = v };
        }
        JsonElement andEl;
        if (e.TryGetProperty("and", out andEl))
        {
            return new FakeAndExpr { Operands = ParseExprList(andEl, script) };
        }
        JsonElement orEl;
        if (e.TryGetProperty("or", out orEl))
        {
            return new FakeOrExpr { Operands = ParseExprList(orEl, script) };
        }
        JsonElement notEl;
        if (e.TryGetProperty("not", out notEl))
        {
            return new FakeNotExpr { Operand = ParseExpr(notEl, script) };
        }
        throw new ArgumentException("biểu thức phải có đúng một trong ref/const/and/or/not");
    }

    private static List<FakeExpr> ParseExprList(JsonElement e, FakeScript script)
    {
        if (e.ValueKind != JsonValueKind.Array)
        {
            throw new ArgumentException("and/or cần mảng biểu thức");
        }
        List<FakeExpr> list = new List<FakeExpr>();
        foreach (JsonElement item in e.EnumerateArray())
        {
            list.Add(ParseExpr(item, script));
        }
        return list;
    }

    /// <summary>Ref phải là tên tag trong script hoặc địa chỉ tuyệt đối parse được.</summary>
    private static void CheckRef(string r, FakeScript script)
    {
        if (script.FindTag(r) != null)
        {
            return;
        }
        FakeAddress? addr;
        if (FakeAddress.TryParse(r, out addr))
        {
            return;
        }
        throw new ArgumentException("ref không giải quyết được (không phải tên tag, không phải địa chỉ): " + r);
    }

    private static string GetString(JsonElement obj, string name)
    {
        JsonElement v;
        if (!obj.TryGetProperty(name, out v))
        {
            return "";
        }
        return v.ValueKind == JsonValueKind.String ? (v.GetString() ?? "") : "";
    }
}
