// Test thuần P5.4: ánh xạ lỗi, chuẩn hóa tên, resolve DLL, config,
// đường lỗi bind (DLL thiếu / net8.0). Không cần Siemens.
using VCS.Bridge.Core;
using VCS.Bridge.PlcSim;

namespace VCS.Bridge.Tests;

public class PlcSimPureTests
{
    [Theory]
    [InlineData(0)]
    [InlineData(18)]
    [InlineData(44)]
    public void RuntimeError_OkAndWarnings_DoNotThrow(int code)
    {
        PlcSimErrors.CheckRuntimeError(code, "PowerOn");
    }

    [Theory]
    [InlineData(-4, "BRG-E012")]
    [InlineData(-33, "BRG-E021")]
    [InlineData(-999, "BRG-E001")]
    public void RuntimeError_MapsProvenCodes(int code, string expected)
    {
        BridgeError ex = Assert.Throws<BridgeError>(() => PlcSimErrors.CheckRuntimeError(code, "PowerOn"));
        Assert.Equal(expected, ex.Code);
        Assert.Contains(code.ToString(), ex.Message);
    }

    [Theory]
    [InlineData("\"DB_Motor\".\"M01\".\"Start\"", "DB_Motor.M01.Start")]
    [InlineData("DB_Count.Count", "DB_Count.Count")]
    [InlineData("\"DB_Count\".Count", "DB_Count.Count")]
    public void StripQuotes_RemovesSegmentQuotes(string input, string expected)
    {
        Assert.Equal(expected, PlcSimNames.StripQuotes(input));
    }

    [Fact]
    public void Resolve_ExactFirst_ThenStripped()
    {
        HashSet<string> tags = new HashSet<string> { "DB_Count.Count", "\"Quoted\"" };
        Assert.Equal("DB_Count.Count", PlcSimNames.Resolve("\"DB_Count\".\"Count\"", tags));
        Assert.Equal("\"Quoted\"", PlcSimNames.Resolve("\"Quoted\"", tags));
        Assert.Null(PlcSimNames.Resolve("KhongCo", tags));
    }

    [Fact]
    public void ResolveDll_OverrideWins()
    {
        PlcSimOptions o = new PlcSimOptions { ApiDllPath = @"D:\api\custom.dll" };
        string p = PlcSimConfig.ResolveDllPath(o, @"C:\Siemens", x => x == @"D:\api\custom.dll");
        Assert.Equal(@"D:\api\custom.dll", p);
    }

    [Fact]
    public void ResolveDll_OverrideMissing_ThrowsBrgE020NamingPath()
    {
        PlcSimOptions o = new PlcSimOptions { ApiDllPath = @"D:\api\custom.dll" };
        BridgeError ex = Assert.Throws<BridgeError>(() =>
            PlcSimConfig.ResolveDllPath(o, null, _ => false));
        Assert.Equal("BRG-E020", ex.Code);
        Assert.Contains(@"D:\api\custom.dll", ex.Message);
    }

    [Fact]
    public void ResolveDll_RegistryPlusApiVersion()
    {
        PlcSimOptions o = new PlcSimOptions { ApiVersion = "8.0" };
        string expected = @"C:\Program Files (x86)\Common Files\Siemens\PLCSIMADV\API\8.0\"
            + PlcSimConfig.DllFileName;
        string p = PlcSimConfig.ResolveDllPath(o,
            @"C:\Program Files (x86)\Common Files\Siemens\PLCSIMADV",
            x => x == expected);
        Assert.Equal(expected, p);
    }

    [Fact]
    public void ResolveDll_NothingFound_ThrowsBrgE020WithProbeHint()
    {
        BridgeError ex = Assert.Throws<BridgeError>(() =>
            PlcSimConfig.ResolveDllPath(new PlcSimOptions(), null, _ => false));
        Assert.Equal("BRG-E020", ex.Code);
        Assert.Contains("--probe", ex.Message);
    }

    [Fact]
    public void Config_PlcsimDefaults()
    {
        AgentConfig cfg = AgentConfig.Load(Path.Combine(Path.GetTempPath(), "khong-co-file-" + Guid.NewGuid() + ".json"));
        Assert.Equal("8.0", cfg.PlcsimApiVersion);
        Assert.Equal("", cfg.PlcsimApiDllPath);
        Assert.Equal(1024, cfg.PlcsimIoInputBytes);
        Assert.Equal(1024, cfg.PlcsimIoOutputBytes);
    }

    [Fact]
    public void Config_PlcsimIoBytesOutOfRange_Throws()
    {
        string path = Path.Combine(Path.GetTempPath(), "bridge-cfg-" + Guid.NewGuid() + ".json");
        File.WriteAllText(path, "{\"plcsimIoInputBytes\": 99999}");
        try
        {
            Assert.Throws<InvalidOperationException>(() => AgentConfig.Load(path));
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Fact]
    public void ReflectionApi_OnNet8_ThrowsBrgE020NeedingNet48()
    {
        if (System.Runtime.InteropServices.RuntimeInformation.FrameworkDescription
            .StartsWith(".NET Framework", StringComparison.Ordinal))
        {
            return; // net48: đường này hợp lệ, test ở rig/CI Windows có PLCSIM.
        }
        BridgeError ex = Assert.Throws<BridgeError>(() =>
            new ReflectionPlcSimApi(@"C:\khong-co.dll"));
        Assert.Equal("BRG-E020", ex.Code);
        Assert.Contains("net48", ex.Message);
    }
}
