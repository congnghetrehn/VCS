// Địa chỉ tuyệt đối Siemens: %I0.0, %IB0, %IW0, %ID0, %Q..., %M...
// (M5 §6.2, M1 §3.4: bộ nhớ big-endian; bit 0 = LSB của byte).
// `%I0` (không chữ kích thước, không .bit) = byte 0.
namespace VCS.Bridge.Fake;

public enum FakeArea
{
    Input,
    Output,
    Memory,
}

public enum FakeSize
{
    Bit,
    Byte,
    Word,
    DWord,
}

public class FakeAddress
{
    public FakeArea Area { get; set; }
    public FakeSize Size { get; set; }
    public int ByteOffset { get; set; }
    /// <summary>Số bit (0..7) khi Size = Bit; -1 khi không phải bit.</summary>
    public int Bit { get; set; } = -1;

    /// <summary>Số byte vùng nhớ mà địa chỉ này chiếm (Bit/Byte = 1, Word = 2, DWord = 4).</summary>
    public int ByteSize
    {
        get
        {
            switch (Size)
            {
                case FakeSize.Word: return 2;
                case FakeSize.DWord: return 4;
                default: return 1;
            }
        }
    }

    public override string ToString()
    {
        string area = Area == FakeArea.Input ? "I" : (Area == FakeArea.Output ? "Q" : "M");
        if (Size == FakeSize.Bit)
        {
            return "%" + area + ByteOffset + "." + Bit;
        }
        string sizeLetter = Size == FakeSize.Byte ? "B" : (Size == FakeSize.Word ? "W" : "D");
        return "%" + area + sizeLetter + ByteOffset;
    }

    /// <summary>
    /// Parse địa chỉ tuyệt đối. Sai định dạng → ArgumentException (lỗi lập trình/
    /// script; backend ánh xạ thành BRG-E013 khi ref đến từ wire).
    /// </summary>
    public static FakeAddress Parse(string text)
    {
        if (string.IsNullOrEmpty(text) || text[0] != '%')
        {
            throw new ArgumentException("địa chỉ phải bắt đầu bằng %: " + text);
        }
        string body = text.Substring(1);
        if (body.Length < 2)
        {
            throw new ArgumentException("địa chỉ quá ngắn: " + text);
        }
        FakeArea area;
        switch (body[0])
        {
            case 'I': area = FakeArea.Input; break;
            case 'Q': area = FakeArea.Output; break;
            case 'M': area = FakeArea.Memory; break;
            default: throw new ArgumentException("vùng địa chỉ phải I/Q/M: " + text);
        }
        string rest = body.Substring(1);
        FakeSize size;
        int bit = -1;
        if (rest[0] == 'B')
        {
            size = FakeSize.Byte;
            rest = rest.Substring(1);
        }
        else if (rest[0] == 'W')
        {
            size = FakeSize.Word;
            rest = rest.Substring(1);
        }
        else if (rest[0] == 'D')
        {
            size = FakeSize.DWord;
            rest = rest.Substring(1);
        }
        else
        {
            size = FakeSize.Byte;
        }
        string[] parts = rest.Split('.');
        if (parts.Length > 2)
        {
            throw new ArgumentException("địa chỉ sai định dạng: " + text);
        }
        int byteOffset;
        if (!int.TryParse(parts[0], out byteOffset) || byteOffset < 0)
        {
            throw new ArgumentException("byte offset phải là số nguyên >= 0: " + text);
        }
        if (parts.Length == 2)
        {
            if (size != FakeSize.Byte)
            {
                throw new ArgumentException("địa chỉ bit không dùng chữ kích thước B/W/D: " + text);
            }
            if (!int.TryParse(parts[1], out bit) || bit < 0 || bit > 7)
            {
                throw new ArgumentException("số bit phải 0..7: " + text);
            }
            size = FakeSize.Bit;
        }
        return new FakeAddress { Area = area, Size = size, ByteOffset = byteOffset, Bit = bit };
    }

    /// <summary>Thử parse; sai → false (không ném).</summary>
    public static bool TryParse(string text, out FakeAddress? address)
    {
        try
        {
            address = Parse(text);
            return true;
        }
        catch (ArgumentException)
        {
            address = null;
            return false;
        }
    }
}
