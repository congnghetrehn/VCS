// ============================================================================
// VcsPlcsimHelloV5.cs -- T-002 Spike S2 "hello" console, VERSION 5
// (V21 branch, docs/test/T-002-test-guide.md section 11).
// Same base as v3 (VcsPlcsimHelloV3.cs): same S01-S12 flow, same 2-cycle
// E1, same WaitFrozen-before-write rule, same 10 ms poll, same exit codes
// 0/1/2, same MemoryReset safety behaviour. Only the API target and the
// instance-name handling changed. Target: PLCSIM Advanced API V8.0
// (TIA V21.0 base + PLCSIM Advanced V8.0 Update 1), .NET Framework 4.8,
// platform x64, fully late-bound via reflection, C# 5 only -- the
// csc.exe on the Windows machine is the old C# 5 compiler; NO C# 6/7
// syntax anywhere in this file.
//
// What v5 changes vs v3 (see README.md for the full list):
//   * ApiSubPath: API\6.0 -> API\8.0 (the V8.0 install has no API\6.0
//     folder; v3/v4 hardcode 6.0 and cannot run on the V8.0 rig).
//   * Instance name is overridable from the command line: default
//     "VCS_2" (confirmed at C1' on 2026-12-10; first reported as
//     "VCS_S2", corrected by the user to "VCS_2" the same day).
//     The override stays for flexibility in case the instance is
//     ever renamed.
//   * Log file is ket-qua-s2-v5.txt; exe is VcsPlcsimHelloV5.exe.
//   * The summary also records E8/E9 as NOT measured by this console.
//
// ASSUMPTION (unconfirmed until the first V8.0 run): API 8.0 keeps the
// same .NET surface as API 6.0 (SimulationRuntimeManager, IInstance,
// IIOArea, same method/property/enum names). This console is late-bound
// via reflection, so a renamed or removed member fails LOUDLY at
// BOOT/BIND with the missing member named in the log -- that is the
// signal the assumption is wrong. If that happens, send the log back
// plus the API 8.0 manual/header. The V6.0 manual cited below is the
// only ground truth available at write time; table numbers in the
// comments below refer to it.
//
// E8/E9 (guide section 11.5) are NOT covered by this console: E8
// (remote / encrypted Runtime Manager) -- this console runs local, so
// the result to record is "local - chua thu remote" unless the run was
// remote; E9 (V19 project on V8.0) is a TIA download test, not a
// console test.
//
// History (v3, kept): v2 RAN on 2026-12-01 15:46 (instance VCS_S2):
// S09 PASS 10/10 (every pulse raised Count by exactly 1, WaitFrozen
// timeouts = 0) -- the "v1 wrote before the CPU froze" hypothesis is
// PROVEN. S10: 99/100 mismatches, but perfectly regular -- the Q0.0
// read always equalled the value written in the PREVIOUS iteration.
// The model that fits all the data: at each sync point the CPU latches
// PII + writes PIQ and THEN freezes; a value written while frozen is
// only latched at the NEXT sync point and consumed by the cycle after
// that -- i.e. inputs lag exactly one cycle. So a one-cycle exchange
// reads the previous value; v3's two-cycle exchange is the true RTT.
// S11 E2 PASS (1194.7 cycles/s). v3 RAN 2026-12-01 16:01: S10 E1 PASS
// (0 mismatches, avg 15771.6 us/exchange), E2 1197.6 cycles/s, E4/E5/E6
// PASS. S12 MemoryReset -14 (InstanceNotRunning) in v2/v3 was SOLVED
// by v4 (2026-12-01 16:44): the discriminating factor is the trial
// license status -- MemoryReset succeeds only when LicenseStatus is OK
// (0); with the trial dialog unconfirmed (status 44) it throws -14.
// Operational rule: click OK on the trial dialog promptly at every
// instance start, especially around MemoryReset. T-002 V19 branch
// CLOSED 2026-12-01 (PR #67).
//
// What it does (T-002 test guide, Part D'/E'):
//   * loads the PLCSIM Advanced V8.0 API assembly at run time via
//     Assembly.LoadFile (NO compile-time reference to any Siemens assembly),
//   * attaches to the existing instance (default "VCS_2", overridable
//     by command-line argument; CPU 1511-1 PN, S7-1500),
//   * verifies bit/byte area I/O, symbolic tag access ("DB_Count".Count),
//   * verifies SingleStep lockstep via RunToNextSyncPoint(),
//   * measures RTT (E1), lockstep cycles/s (E2) and MemoryReset time (E3),
//   * prints one [PASS]/[FAIL] line per check and writes the same lines to
//     ket-qua-s2-v5.txt in the working directory; exit 0 only if all pass.
//
// Build (on the Windows machine, no .NET SDK needed):  build.bat
//   (uses csc.exe shipped with .NET Framework 4.8.1)
//
// Ground truth: Siemens "S7-PLCSIM Advanced API Programming Manual,
// V6.0 UPD1, 03/2024, A5E53246567-AB", public PDF:
//   https://cache.industry.siemens.com/dl/files/579/109955579/att_1267819/v1/
//   s7-plcsim_advanced_function_manual_API_en-US.pdf
// Table numbers cited in comments below refer to that manual. The
// API 8.0 manual was NOT available when v5 was written; v5 assumes
// the 8.0 .NET surface is unchanged from 6.0 (see ASSUMPTION above).
//
// STATUS: v5 -- NOT YET RUN. Run it on the Windows machine with the V21
// instance powered on (Parts C1'-C3' already done: instance created,
// sample program downloaded, CPU RUN, watch-table checks passed).
// NO re-download needed before this run. (If v5's S12 succeeds,
// MemoryReset WILL erase the program and the NEXT run needs a
// re-download.) Send back ket-qua-s2-v5.txt.
// ============================================================================

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.Win32;

namespace VcsPlcsimHelloV5
{
    internal static class Program
    {
        // ---- Fixed T-002 parameters ---------------------------------------
        private static string _instanceName = "VCS_2";
        private const string CountTag = "\"DB_Count\".Count";
        private const string ApiDllFileName = "Siemens.Simatic.Simulation.Runtime.Api.x64.dll";
        private const string ApiSubPath = @"API\8.0\" + ApiDllFileName;
        private const string RegistryKeyPath =
            @"SOFTWARE\Wow6432Node\Siemens\Shared Tools\PLCSIMADV_SimRT";
        private const string ApiNamespace = "Siemens.Simatic.Simulation.Runtime";
        private const string LogFileName = "ket-qua-s2-v5.txt";

        // ---- Run state -----------------------------------------------------
        private static StreamWriter _out;
        private static int _fails;
        private static int _warns;
        private static string _dllPath;

        // ---- Reflection-bound Siemens members ------------------------------
        private static Assembly _asm;
        private static Type _mgrType;          // SimulationRuntimeManager (static class)
        private static Type _instIface;        // IInstance
        private static Type _areaIface;        // IIOArea
        private static Type _ercType;          // ERuntimeErrorCode
        private static Type _eosType;          // EOperatingState
        private static Type _eomType;          // EOperatingMode
        private static Type _etldType;         // ETagListDetails (optional)

        private static MethodInfo _miCreateInterface;   // IInstance (string)
        private static PropertyInfo _piRegistered;      // SInstanceInfo[]
        private static MethodInfo _miShutdown;          // void () -- optional
        private static MethodInfo _miPowerOn;           // ERuntimeErrorCode (UInt32)
        private static MethodInfo _miRun;               // void (UInt32)
        private static MethodInfo _miMemoryReset;       // void (UInt32)
        private static MethodInfo _miUpdateTagList;     // void ()
        private static MethodInfo _miUpdateTagList2;    // void (ETagListDetails, bool)
        private static MethodInfo _miReadInt16;         // Int16 (string)
        private static MethodInfo _miRunToNextSync;     // void ()
        private static MethodInfo _miRegisterSync;      // void () -- defensive
        private static MethodInfo _miWaitForSyncEvent;  // SOnSyncPointReachedResult (UInt32) -- v2, optional
        private static MethodInfo _miDispose;           // void () -- defensive
        private static PropertyInfo _piName, _piId, _piOperatingState, _piOperatingMode;
        private static PropertyInfo _piInputArea, _piOutputArea, _piTagInfos, _piCpuType;

        private static object _instance;       // IInstance
        private static object _inputArea;      // IIOArea
        private static object _outputArea;     // IIOArea
        private static MethodInfo _miReadBit, _miWriteBit, _miReadByte, _miWriteByte,
            _miReadBytes, _miWriteBytes, _miWriteBytes3;
        private static PropertyInfo _piAreaSize;

        // ---- Summary values (E1..E7) ---------------------------------------
        private static double _e1RttUs = double.NaN;
        private static double _e2CyclesPerSec = double.NaN;
        private static long _e2TotalMs;
        private static long _e3ResetMs = -1;
        private static bool _e4InputLatchPass;
        private static bool _e5BytePass;
        private static bool _e6TagPass;
        private static int _e6FinalCount = -1;
        private static string _postResetOutcome = "not tested";
        // v2: SingleStep writes that proceeded without a confirmed freeze.
        private static int _waitFrozenTimeouts;

        // ==================================================================
        // Entry point
        // ==================================================================
        private static int Main(string[] args)
        {
            string logPath = Path.Combine(Environment.CurrentDirectory, LogFileName);
            try
            {
                _out = new StreamWriter(logPath, false, System.Text.Encoding.UTF8) { AutoFlush = true };
            }
            catch (Exception ex)
            {
                // The log file may be locked -- e.g. when the user runs
                // ".\VcsPlcsimHelloV5.exe > ket-qua-s2-v5.txt 2>&1" PowerShell
                // itself holds ket-qua-s2-v5.txt open for the redirection.
                // That must not crash the run: console output continues,
                // and with the redirection it still lands in ket-qua-s2-v5.txt.
                _out = null;
                Console.WriteLine("[WARN] BOOT cannot open log file " + logPath
                    + " (" + ex.Message + ") -- console output only.");
            }
            try
            {
                Log("INFO", "VcsPlcsimHelloV5 -- T-002 Spike S2 console, PLCSIM Advanced API V8.0 (v5, V21 branch, based on v3: 2-cycle E1, exit SingleStep before MemoryReset)");
                Log("INFO", "log file: " + logPath);
                Log("INFO", "started (local time): " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"));
                Log("INFO", "process: " + (Environment.Is64BitProcess ? "x64" : "x86")
                    + ", CLR: " + Environment.Version + ", OS: " + Environment.OSVersion);
                if (!Environment.Is64BitProcess)
                {
                    Fail("BOOT", "not a 64-bit process -- the API assembly is x64-only; "
                        + "rebuild with /platform:x64 and run the x64 exe.");
                    return 2;
                }

                ParseArgs(args);
                Log("INFO", "instance name: \"" + _instanceName + "\""
                    + " (default VCS_2; pass another name as an argument to override)");
                _dllPath = ResolveDllPath(args);
                Log("INFO", "API DLL path: " + _dllPath);
                if (!File.Exists(_dllPath))
                {
                    Fail("BOOT", "API DLL not found at: " + _dllPath);
                    Log("INFO", "expected: <install>\\API\\8.0\\"
                        + ApiDllFileName + " (registry Path + API\\8.0), "
                        + "or pass the full DLL path as the first argument.");
                    return 2;
                }

                try
                {
                    LoadApiAssembly();
                    BindAll();   // throws BootstrapException naming the missing member
                }
                catch (BootstrapException ex)
                {
                    Fail("BOOT", ex.Message);
                    Log("INFO", "overall: FAIL (bootstrap, exit code 2)");
                    return 2;
                }

                bool completed = false;
                try
                {
                    RunSteps();
                    completed = true;
                }
                catch (AbortRunException ex)
                {
                    Fail("ABORT", ex.Message);
                }
                catch (Exception ex)
                {
                    Fail("UNHANDLED", DescribeException(ex));
                }

                try { Cleanup(); } catch (Exception ex) { Warn("CLEANUP", DescribeException(ex)); }

                PrintSummary();
                Log("INFO", "overall: " + (_fails == 0 && completed ? "PASS" : "FAIL")
                    + " (" + _fails + " failure(s), " + _warns + " warning(s))");
                return (_fails == 0 && completed) ? 0 : 1;
            }
            finally
            {
                if (_out != null) { _out.Flush(); _out.Close(); _out = null; }
            }
        }

        // ==================================================================
        // Logging ([PASS]/[FAIL]/[WARN]/[INFO]/[BIND] lines, console + file)
        // ==================================================================
        private static void Log(string kind, string text)
        {
            string line = "[" + kind + "] " + text;
            Console.WriteLine(line);
            if (_out != null) _out.WriteLine(line);
        }

        private static void Pass(string id, string detail) { Log("PASS", id + " " + detail); }
        private static void Fail(string id, string detail) { _fails++; Log("FAIL", id + " " + detail); }
        private static void Warn(string id, string detail) { _warns++; Log("WARN", id + " " + detail); }
        private static void Info(string id, string detail) { Log("INFO", id + " " + detail); }

        private static string DescribeException(Exception ex)
        {
            Exception inner = ex;
            while (inner is TargetInvocationException && inner.InnerException != null)
                inner = inner.InnerException;
            string s = inner.GetType().FullName + ": " + inner.Message;
            // Best effort: the Siemens exception type is not documented to
            // expose its error code; try the plausible property names.
            foreach (string prop in new[] { "RuntimeErrorCode", "ErrorCode" })
            {
                try
                {
                    PropertyInfo p = inner.GetType().GetProperty(prop);
                    if (p != null) s += " [" + prop + "=" + p.GetValue(inner, null) + "]";
                }
                catch { /* ignore */ }
            }
            return s;
        }

        private sealed class AbortRunException : Exception
        {
            public AbortRunException(string message) : base(message) { }
        }

        private sealed class BootstrapException : Exception
        {
            public BootstrapException(string message) : base(message) { }
        }

        private static void Abort(string id, string detail)
        {
            throw new AbortRunException(id + " " + detail);
        }

        // ==================================================================
        // DLL resolution + loading
        // ==================================================================
        // v5: the V21 instance name is VCS_2 (confirmed at C1' on
        // 2026-12-10; first reported as VCS_S2, corrected by the user
        // to VCS_2 the same day). The override stays in
        // case the instance is ever renamed: any argument that is not
        // a DLL/EXE path and contains no directory separator is an
        // instance-name override (last one wins). DLL-path arguments
        // are left to ResolveDllPath, which keeps v3's behaviour
        // (args[0] if it is an existing file).
        private static void ParseArgs(string[] args)
        {
            if (args == null) return;
            foreach (string a in args)
            {
                if (string.IsNullOrEmpty(a)) continue;
                if (a.EndsWith(".dll", StringComparison.OrdinalIgnoreCase)
                    || a.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) continue;
                if (a.IndexOf('\\') >= 0 || a.IndexOf('/') >= 0) continue;
                if (File.Exists(a)) continue;
                _instanceName = a;
            }
        }

        private static string ResolveDllPath(string[] args)
        {
            if (args != null && args.Length > 0 && !string.IsNullOrEmpty(args[0])
                && File.Exists(args[0]))
            {
                Info("BOOT", "using DLL path from command line argument.");
                return Path.GetFullPath(args[0]);
            }
            try
            {
                using (RegistryKey key = Registry.LocalMachine.OpenSubKey(RegistryKeyPath))
                {
                    if (key != null)
                    {
                        object path = key.GetValue("Path");
                        string s = path as string;
                        if (s != null && s.Length > 0)
                        {
                            Info("BOOT", "registry install path: " + s);
                            return Path.Combine(s, ApiSubPath);
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Warn("BOOT", "registry read failed (" + ex.Message + "); using default path.");
            }
            return Path.Combine(
                @"C:\Program Files (x86)\Common Files\Siemens\PLCSIMADV", ApiSubPath);
        }

        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern bool SetDllDirectory(string lpPathName);

        private static void LoadApiAssembly()
        {
            string dir = Path.GetDirectoryName(_dllPath);
            try { SetDllDirectory(dir); Info("BOOT", "SetDllDirectory(" + dir + ") ok."); }
            catch (Exception ex) { Warn("BOOT", "SetDllDirectory failed (" + ex.Message + ")."); }

            Exception loadError = null;
            try
            {
                _asm = Assembly.LoadFile(_dllPath);
                Info("BOOT", "assembly loaded via Assembly.LoadFile.");
            }
            catch (Exception ex)
            {
                loadError = ex;
                Warn("BOOT", "Assembly.LoadFile failed (" + DescribeException(ex)
                    + "); trying Assembly.LoadFrom.");
                try
                {
                    _asm = Assembly.LoadFrom(_dllPath);
                    Info("BOOT", "assembly loaded via Assembly.LoadFrom.");
                }
                catch (Exception ex2)
                {
                    Fail("BOOT", "cannot load API assembly: " + DescribeException(loadError)
                        + " / LoadFrom: " + DescribeException(ex2));
                    throw new BootstrapException("API assembly could not be loaded.");
                }
            }
            AssemblyName name = _asm.GetName();
            Log("BIND", "assembly: " + name.FullName + " (file version location: "
                + _asm.Location + ")");
        }

        // ==================================================================
        // Reflection bootstrap: resolve every Siemens member used, print it,
        // abort naming the first REQUIRED member that is missing.
        // Manual refs: Table 1-12/1-13/1-15 (member lists), Table 2-3 (entry
        // point = static class SimulationRuntimeManager), section 2.3.1.
        // ==================================================================
        private static void BindAll()
        {
            Log("BIND", "--- reflection bootstrap ---");
            _mgrType = _asm.GetType(ApiNamespace + ".SimulationRuntimeManager");
            if (_mgrType == null)
                throw new BootstrapException("type not found: " + ApiNamespace
                    + ".SimulationRuntimeManager (assembly contains: "
                    + string.Join(", ", ListTypeNames(12)) + ")");
            Log("BIND", "type " + _mgrType.FullName);

            _ercType = NeedEnumType("ERuntimeErrorCode");
            _eosType = NeedEnumType("EOperatingState");
            _eomType = NeedEnumType("EOperatingMode");
            _etldType = _asm.GetType(ApiNamespace + ".ETagListDetails"); // optional
            if (_etldType != null) Log("BIND", "enum " + _etldType.FullName + " (optional, for tag-list fallback)");

            _instIface = _asm.GetType(ApiNamespace + ".IInstance");
            _areaIface = _asm.GetType(ApiNamespace + ".IIOArea");
            if (_instIface == null) throw new BootstrapException("type not found: " + ApiNamespace + ".IInstance");
            if (_areaIface == null) throw new BootstrapException("type not found: " + ApiNamespace + ".IIOArea");
            Log("BIND", "type " + _instIface.FullName);
            Log("BIND", "type " + _areaIface.FullName);

            // Manager statics (Table 1-12/1-13, Table 5-2/5-4, Table 6-38).
            _miCreateInterface = NeedStaticMethod("CreateInterface", typeof(string));
            _piRegistered = NeedStaticProperty("RegisteredInstanceInfo");
            _miShutdown = TryStaticMethod("Shutdown"); // optional, WARN at cleanup if absent
            if (_miShutdown == null) Warn("BIND", "optional member not found: Shutdown() -- cleanup will skip it.");
            TryStaticProperty("Version");
            TryStaticProperty("Port");
            TryStaticProperty("IsInitialized");
            TryStaticProperty("IsRuntimeManagerAvailable");

            // Enum values used (numeric fallbacks from manual Tables 9-78/9-82/9-84).
            EnumValue(_ercType, new[] { "OK" }, 0);
            EnumValue(_ercType, new[] { "WarningAlreadyExists" }, 18);
            EnumValue(_ercType, new[] { "WarningTrialModeActive" }, 44);
            EnumValue(_ercType, new[] { "DoesNotExist", "DoesNotExists" }, -4);
            EnumValue(_eomType, new[] { "Default" }, 0);
            EnumValue(_eomType, new[] { "SingleStep_C" }, 1);
            EnumValue(_eosType, new[] { "Off" }, 1);
            EnumValue(_eosType, new[] { "Stop" }, 3);
            EnumValue(_eosType, new[] { "Run" }, 5);
            EnumValue(_eosType, new[] { "Freeze" }, 6);
            Log("BIND", "--- bootstrap of manager members ok ---");
        }

        private static string[] ListTypeNames(int max)
        {
            var names = new List<string>();
            try
            {
                foreach (Type t in _asm.GetTypes())
                {
                    names.Add(t.FullName);
                    if (names.Count >= max) break;
                }
            }
            catch (Exception ex) { names.Add("<type list failed: " + ex.Message + ">"); }
            return names.ToArray();
        }

        private static Type NeedEnumType(string name)
        {
            Type t = _asm.GetType(ApiNamespace + "." + name);
            if (t == null || !t.IsEnum)
                throw new BootstrapException("enum type not found: " + ApiNamespace + "." + name);
            Log("BIND", "enum " + t.FullName);
            return t;
        }

        private static MethodInfo FindStaticMethodIn(Type t, string name, params Type[] args)
        {
            if (t == null) return null;
            try { return t.GetMethod(name, args); } catch { return null; }
        }

        private static MethodInfo NeedStaticMethod(string name, params Type[] args)
        {
            MethodInfo m = FindStaticMethodIn(_mgrType, name, args);
            if (m == null)
            {
                // Fallback: another public type in the assembly may expose it.
                Type[] allTypes = null;
                try { allTypes = _asm.GetTypes(); } catch { allTypes = null; }
                if (allTypes != null)
                {
                    foreach (Type t in allTypes)
                    {
                        m = FindStaticMethodIn(t, name, args);
                        if (m != null) { _mgrType = t; break; }
                    }
                }
            }
            if (m == null)
                throw new BootstrapException("static method not found: " + ApiNamespace
                    + ".SimulationRuntimeManager." + name + "(" + JoinTypeNames(args) + ")");
            Log("BIND", DescribeMethod(m));
            return m;
        }

        private static MethodInfo TryStaticMethod(string name, params Type[] args)
        {
            MethodInfo m = FindStaticMethodIn(_mgrType, name, args);
            if (m != null) Log("BIND", DescribeMethod(m) + " (optional)");
            return m;
        }

        private static PropertyInfo NeedStaticProperty(string name)
        {
            PropertyInfo p = _mgrType.GetProperty(name);
            if (p == null)
                throw new BootstrapException("static property not found: " + ApiNamespace
                    + ".SimulationRuntimeManager." + name);
            Log("BIND", DescribeProperty(p));
            return p;
        }

        private static void TryStaticProperty(string name)
        {
            PropertyInfo p = _mgrType.GetProperty(name);
            if (p == null) { Log("BIND", "optional static property not found: " + name + " (skipped)"); return; }
            Log("BIND", DescribeProperty(p) + " (optional)");
            try
            {
                object v = p.GetValue(null, null);
                Log("BIND", "  " + name + " = " + (v == null ? "<null>" : v.ToString()));
            }
            catch (Exception ex) { Log("BIND", "  " + name + " read failed: " + DescribeException(ex)); }
        }

        private static string JoinTypeNames(Type[] types)
        {
            var names = new List<string>();
            foreach (Type t in types) names.Add(t == null ? "?" : t.Name);
            return string.Join(", ", names.ToArray());
        }

        private static string DescribeMethod(MethodInfo m)
        {
            return "method " + m.DeclaringType.FullName + "." + m.Name + "("
                + JoinTypeNames(GetParameterTypes(m)) + ") -> " + m.ReturnType.Name;
        }

        private static string DescribeProperty(PropertyInfo p)
        {
            return "property " + p.DeclaringType.FullName + "." + p.Name
                + " -> " + p.PropertyType.Name
                + (p.CanRead ? " {get" : "") + (p.CanWrite ? ";set}" : "}");
        }

        private static Type[] GetParameterTypes(MethodInfo m)
        {
            ParameterInfo[] ps = m.GetParameters();
            var types = new Type[ps.Length];
            for (int i = 0; i < ps.Length; i++) types[i] = ps[i].ParameterType;
            return types;
        }

        // Resolve an enum value by name (first spelling that exists), else by
        // its documented numeric value (manual Table 9-78/9-82/9-84/9-103).
        private static object EnumValue(Type enumType, string[] names, int numeric)
        {
            foreach (string n in names)
            {
                if (Enum.IsDefined(enumType, n))
                {
                    object v = Enum.Parse(enumType, n);
                    Log("BIND", "enum " + enumType.Name + "." + n + " = " + Convert.ToInt32(v));
                    return v;
                }
            }
            object byNum = Enum.ToObject(enumType, numeric);
            Log("BIND", "enum " + enumType.Name + " (by value) = " + numeric
                + " (names tried: " + string.Join("/", names) + ")");
            return byNum;
        }

        // ==================================================================
        // Instance / area member binding (resolved once the IInstance exists)
        // ==================================================================
        private static void BindInstanceMembers()
        {
            Type runtime = _instance.GetType();
            _miPowerOn = NeedInstanceMethod("PowerOn", typeof(uint));       // Table 7-45
            _miRun = NeedInstanceMethod("Run", typeof(uint));               // Table 7-49
            _miMemoryReset = NeedInstanceMethod("MemoryReset", typeof(uint)); // Table 7-55
            _miUpdateTagList = NeedInstanceMethod("UpdateTagList");         // Table 7-57
            _miReadInt16 = NeedInstanceMethod("ReadInt16", typeof(string)); // Table 7-91
            _miRunToNextSync = NeedInstanceMethod("RunToNextSyncPoint");    // Table 7-168
            _miRegisterSync = TryInstanceMethod("RegisterOnSyncPointReachedEvent"); // Table 7-236
            if (_miRegisterSync == null)
                Warn("BIND", "optional member not found: RegisterOnSyncPointReachedEvent() "
                    + "-- SingleStep test will proceed without event registration.");
            // v2: blocking wait for the sync-point event. Signatures verified
            // against the Siemens API reference (developer.siemens.com,
            // IInstance): WaitForOnSyncPointReachedEvent() and
            // WaitForOnSyncPointReachedEvent(UInt32 in_Time_ms), both
            // returning SOnSyncPointReachedResult (OK = event received,
            // Timeout, DoesNotExist = no event registered). The manual's
            // table number for this method was not verified; the member is
            // bound defensively and its absence only disables the event
            // wait inside WaitFrozen (state polling remains).
            _miWaitForSyncEvent = TryInstanceMethod("WaitForOnSyncPointReachedEvent", typeof(uint));
            if (_miWaitForSyncEvent == null)
                Warn("BIND", "optional member not found: WaitForOnSyncPointReachedEvent(UInt32) "
                    + "-- WaitFrozen will poll OperatingState only.");
            _miDispose = TryInstanceMethod("Dispose");
            if (_miDispose == null) Warn("BIND", "optional member not found: Dispose().");

            _piName = NeedInstanceProperty("Name");
            _piId = NeedInstanceProperty("ID");
            _piOperatingState = NeedInstanceProperty("OperatingState");
            _piOperatingMode = NeedInstanceProperty("OperatingMode");       // Table 7-160
            _piInputArea = NeedInstanceProperty("InputArea");               // Table 7-65
            _piOutputArea = NeedInstanceProperty("OutputArea");
            _piTagInfos = NeedInstanceProperty("TagInfos");                 // Table 7-62
            _piCpuType = TryInstanceProperty("CPUType");
            if (_piCpuType == null) Warn("BIND", "optional property not found: CPUType.");

            if (_etldType != null)
            {
                _miUpdateTagList2 = TryInstanceMethod("UpdateTagList", _etldType, typeof(bool));
                if (_miUpdateTagList2 == null)
                    Warn("BIND", "optional member not found: UpdateTagList(ETagListDetails, bool).");
            }
            Log("BIND", "--- bootstrap of instance members ok (" + runtime.FullName + ") ---");
        }

        private static MethodInfo TryInstanceMethod(string name, params Type[] args)
        {
            MethodInfo m = null;
            try { m = _instIface.GetMethod(name, args); } catch { m = null; }
            if (m == null)
            {
                try { m = _instance.GetType().GetMethod(name, args); } catch { m = null; }
            }
            if (m != null) Log("BIND", DescribeMethod(m));
            return m;
        }

        private static MethodInfo NeedInstanceMethod(string name, params Type[] args)
        {
            MethodInfo m = TryInstanceMethod(name, args);
            if (m == null)
                throw new BootstrapException("IInstance method not found: " + name
                    + "(" + JoinTypeNames(args) + ")");
            return m;
        }

        private static PropertyInfo TryInstanceProperty(string name)
        {
            PropertyInfo p = _instIface.GetProperty(name);
            if (p == null) p = _instance.GetType().GetProperty(name);
            if (p != null) Log("BIND", DescribeProperty(p));
            return p;
        }

        private static PropertyInfo NeedInstanceProperty(string name)
        {
            PropertyInfo p = TryInstanceProperty(name);
            if (p == null)
                throw new BootstrapException("IInstance property not found: " + name);
            return p;
        }

        private static void BindAreaMembers(object area, string label)
        {
            Type runtime = area.GetType();
            _miReadBit = NeedAreaMethod(area, "ReadBit", typeof(uint), typeof(byte));     // Table 7-69
            _miWriteBit = NeedAreaMethod(area, "WriteBit", typeof(uint), typeof(byte), typeof(bool)); // Table 7-77
            _miReadByte = NeedAreaMethod(area, "ReadByte", typeof(uint));                 // Table 7-71
            _miWriteByte = NeedAreaMethod(area, "WriteByte", typeof(uint), typeof(byte)); // Table 7-79
            _miReadBytes = NeedAreaMethod(area, "ReadBytes", typeof(uint), typeof(uint)); // Table 7-73
            _miWriteBytes = NeedAreaMethod(area, "WriteBytes", typeof(uint), typeof(byte[])); // Table 7-81
            _miWriteBytes3 = TryAreaMethod(area, "WriteBytes", typeof(uint), typeof(uint), typeof(byte[]));
            _piAreaSize = TryAreaProperty(area, "AreaSize");                              // Table 7-67
            Log("BIND", "--- bootstrap of " + label + " area members ok (" + runtime.FullName + ") ---");
        }

        private static MethodInfo TryAreaMethod(object area, string name, params Type[] args)
        {
            MethodInfo m = null;
            try { m = _areaIface.GetMethod(name, args); } catch { m = null; }
            if (m == null)
            {
                try { m = area.GetType().GetMethod(name, args); } catch { m = null; }
            }
            if (m != null) Log("BIND", DescribeMethod(m));
            return m;
        }

        private static MethodInfo NeedAreaMethod(object area, string name, params Type[] args)
        {
            MethodInfo m = TryAreaMethod(area, name, args);
            if (m == null)
                throw new BootstrapException("IIOArea method not found: " + name
                    + "(" + JoinTypeNames(args) + ")");
            return m;
        }

        private static PropertyInfo TryAreaProperty(object area, string name)
        {
            PropertyInfo p = _areaIface.GetProperty(name);
            if (p == null) p = area.GetType().GetProperty(name);
            if (p != null) Log("BIND", DescribeProperty(p));
            return p;
        }

        // ==================================================================
        // Small accessors over the bound members
        // ==================================================================
        private static object Invoke(MethodInfo m, object target, params object[] args)
        {
            try { return m.Invoke(target, args); }
            catch (TargetInvocationException tie) { throw tie.InnerException ?? tie; }
        }

        private static int StateOfInstance()
        {
            object v = _piOperatingState.GetValue(_instance, null);
            return Convert.ToInt32(v);
        }

        private static string StateName(int v)
        {
            try { return Enum.GetName(_eosType, v) ?? ("(" + v + ")"); }
            catch { return "(" + v + ")"; }
        }

        private static int ModeOfInstance()
        {
            object v = _piOperatingMode.GetValue(_instance, null);
            return Convert.ToInt32(v);
        }

        private static void SetMode(int modeValue)
        {
            _piOperatingMode.SetValue(_instance, Enum.ToObject(_eomType, modeValue), null);
        }

        private static bool WaitForState(int[] acceptable, int timeoutMs, string what)
        {
            var sw = Stopwatch.StartNew();
            int last = -1;
            while (sw.ElapsedMilliseconds < timeoutMs)
            {
                try { last = StateOfInstance(); }
                catch (Exception ex) { Warn("POLL", what + " state read failed: " + DescribeException(ex)); return false; }
                foreach (int a in acceptable) if (last == a) return true;
                // v3: 10 ms poll (was 100 ms). WaitFrozen calls this on
                // every SingleStep write, and the 100 ms sleep inflated
                // v2's E1 average to ~109 ms/exchange; 10 ms keeps the
                // wait cheap while still not busy-spinning the API.
                Thread.Sleep(10);
            }
            Warn("POLL", what + " did not reach {" + string.Join(",", Array.ConvertAll(acceptable, x => StateName(x)))
                + "} within " + timeoutMs + " ms (last: " + StateName(last) + ").");
            return false;
        }

        private static void Cycle()
        {
            Invoke(_miRunToNextSync, _instance);
        }

        private static string StateNow()
        {
            try { return StateName(StateOfInstance()); }
            catch { return "?"; }
        }

        // v2: wait until the CPU is really frozen at the sync point before
        // writing inputs in SingleStep mode. v1 wrote immediately after
        // RunToNextSyncPoint() returned and lost about half its writes
        // (S09: 10 pulses -> Count=2; S10/E1: 46/100 mismatches); the
        // hypothesis is that the CPU had not really frozen yet when v1
        // wrote, so the write landed before any cycle latched it.
        // Fast path: state already Freeze -> return at once (no wait, no
        // log). Otherwise try the blocking API event wait (bounded to
        // 1 s), then poll OperatingState for the remaining budget.
        // Timeout: WARN and continue (never abort); the write proceeds
        // and the timeout is counted for the summary.
        private static void WaitFrozen(int timeoutMs, string what)
        {
            var sw = Stopwatch.StartNew();
            try { if (StateOfInstance() == 6) return; }
            catch (Exception ex)
            {
                Warn("WAIT", what + ": state read failed: " + DescribeException(ex) + " -- continuing without wait.");
                return;
            }
            int remaining = timeoutMs - (int)sw.ElapsedMilliseconds;
            if (remaining <= 0)
            {
                Warn("WAIT", what + ": not frozen after " + timeoutMs + " ms (state=" + StateNow() + "); continuing anyway.");
                _waitFrozenTimeouts++;
                return;
            }
            if (_miWaitForSyncEvent != null)
            {
                try
                {
                    Invoke(_miWaitForSyncEvent, _instance, (uint)Math.Min(remaining, 1000));
                    if (StateOfInstance() == 6) return;
                }
                catch (Exception ex)
                {
                    Warn("WAIT", what + ": WaitForOnSyncPointReachedEvent failed: " + DescribeException(ex) + " -- polling state instead.");
                }
            }
            remaining = timeoutMs - (int)sw.ElapsedMilliseconds;
            if (remaining > 0)
            {
                // WaitForState warns on timeout; never aborts here.
                if (!WaitForState(new[] { 6 }, remaining, what + " wait Freeze")) _waitFrozenTimeouts++;
            }
            else
            {
                Warn("WAIT", what + ": not frozen after " + timeoutMs + " ms (state=" + StateNow() + "); continuing anyway.");
                _waitFrozenTimeouts++;
            }
        }

        // ==================================================================
        // Test steps (numbered S01..S13; summary prints E1..E7)
        // ==================================================================
        private static void RunSteps()
        {
            // ---- (1) List instances; require the effective instance name ----
            Info("S01", "listing registered instances (RegisteredInstanceInfo, Table 5-4)...");
            object raw = _piRegistered.GetValue(null, null);
            var infos = raw as Array;
            if (infos == null) Abort("S01", "RegisteredInstanceInfo did not return an array.");
            bool found = false;
            int foundId = -1;
            foreach (object elem in infos)
            {
                Type t = elem.GetType();
                FieldInfo fId = t.GetField("ID");
                FieldInfo fName = t.GetField("Name");
                int id = fId == null ? -1 : Convert.ToInt32(fId.GetValue(elem));
                string name = fName == null ? "<no Name field>" : Convert.ToString(fName.GetValue(elem));
                Info("S01", "instance: ID=" + id + " Name=\"" + name + "\"");
                if (name == _instanceName) { found = true; foundId = id; }
            }
            if (!found)
                Abort("S01", "instance \"" + _instanceName + "\" not found among "
                    + infos.Length + " registered instance(s). Create it in the "
                    + "Runtime Manager first (T-002 guide, Part C1).");
            Pass("S01", "instance \"" + _instanceName + "\" present (ID=" + foundId + ").");

            // ---- (2) CreateInterface(<instance name>) ------------------------
            // Do NOT call RegisterInstance: that would create a second, empty
            // instance. CreateInterface attaches to the existing one (Table 5-2).
            Info("S02", "CreateInterface(\"" + _instanceName + "\")...");
            try
            {
                _instance = Invoke(_miCreateInterface, null, _instanceName);
            }
            catch (Exception ex)
            {
                Abort("S02", "CreateInterface failed: " + DescribeException(ex));
            }
            if (_instance == null) Abort("S02", "CreateInterface returned null.");
            BindInstanceMembers();
            string iname = Convert.ToString(_piName.GetValue(_instance, null));
            int iid = Convert.ToInt32(_piId.GetValue(_instance, null));
            int state = StateOfInstance();
            string cpu = "<unknown>";
            try
            {
                if (_piCpuType != null)
                {
                    object c = _piCpuType.GetValue(_instance, null);
                    cpu = c + " (" + Convert.ToInt32(c) + ")";
                }
            }
            catch (Exception ex) { Warn("S02", "CPUType read failed: " + DescribeException(ex)); }
            Pass("S02", "interface created: Name=\"" + iname + "\" ID=" + iid
                + " OperatingState=" + StateName(state) + " CPUType=" + cpu + ".");

            // ---- (3) PowerOn if Off ---------------------------------------
            // PowerOn returns ERuntimeErrorCode in .NET (Table 7-45); accept
            // OK (0), WarningAlreadyExists (18), WarningTrialModeActive (44).
            // Timeout >= 8500 ms recommended; we use 60000 ms.
            state = StateOfInstance();
            if (state == 1) // Off
            {
                Info("S03", "state is Off; PowerOn(60000)...");
                object rc;
                try { rc = Invoke(_miPowerOn, _instance, (uint)60000); }
                catch (Exception ex) { Abort("S03", "PowerOn threw: " + DescribeException(ex)); return; }
                int rci = Convert.ToInt32(rc);
                Info("S03", "PowerOn returned: " + rc + " (" + rci + ").");
                if (rci != 0 && rci != 18 && rci != 44)
                    Abort("S03", "PowerOn returned unexpected code " + rc + " (" + rci + ").");
                if (!WaitForState(new[] { 3, 5 }, 60000, "S03 PowerOn"))
                    Abort("S03", "instance did not reach Stop or Run after PowerOn.");
                Pass("S03", "powered on (state=" + StateName(StateOfInstance()) + ").");
            }
            else
            {
                Info("S03", "state is " + StateName(state) + "; PowerOn not needed.");
                if (state == 6 || state == 8) // Freeze / Hold: unfreeze via Default mode
                {
                    Info("S03", "leaving Freeze/Hold: setting OperatingMode=Default...");
                    try { SetMode(0); Thread.Sleep(500); } catch (Exception ex) { Warn("S03", "SetMode(Default) failed: " + DescribeException(ex)); }
                }
                Pass("S03", "already on (state=" + StateName(StateOfInstance()) + ").");
            }

            // ---- (4) UpdateTagList, require "DB_Count".Count --------------
            Info("S04", "UpdateTagList() (Table 7-57)...");
            try { Invoke(_miUpdateTagList, _instance); }
            catch (Exception ex) { Abort("S04", "UpdateTagList failed: " + DescribeException(ex)); return; }
            string tagName = FindCountTag();
            if (tagName == null && _miUpdateTagList2 != null && _etldType != null)
            {
                // Plain UpdateTagList() defaults to HMI-visible tags only; the
                // DB element may be hidden from it. Retry with all tags.
                Warn("S04", "\"" + CountTag + "\" not in tag list; retrying with "
                    + "UpdateTagList(IOMCTDB, IsHMIVisibleOnly=false)...");
                try
                {
                    object details = Enum.ToObject(_etldType, 15); // IOMCTDB, Table 9-103
                    Invoke(_miUpdateTagList2, _instance, details, false);
                    tagName = FindCountTag();
                }
                catch (Exception ex) { Warn("S04", "retry UpdateTagList failed: " + DescribeException(ex)); }
            }
            if (tagName == null)
                Abort("S04", "tag \"" + CountTag + "\" not found in tag list. "
                    + "Check that the T-002 sample program (DB_Count) is downloaded.");
            if (tagName != CountTag)
                Warn("S04", "count tag found under a different spelling: \"" + tagName
                    + "\" (using it for ReadInt16).");
            Pass("S04", "tag list ok; count tag: \"" + tagName + "\".");

            // ---- (5) Run + Default-mode bit test --------------------------
            // Ensure Default mode first (a leftover SingleStep/Freeze from an
            // earlier run would block the free-running poll below).
            try
            {
                int mode = ModeOfInstance();
                if (mode != 0)
                {
                    Info("S05", "OperatingMode is " + mode + "; setting Default before bit test...");
                    SetMode(0);
                    Thread.Sleep(500);
                    if (StateOfInstance() == 6) { try { Cycle(); } catch { /* ignore */ } Thread.Sleep(500); }
                }
            }
            catch (Exception ex) { Warn("S05", "mode normalisation failed: " + DescribeException(ex)); }
            state = StateOfInstance();
            if (state == 3) // Stop
            {
                Info("S05", "state is Stop; Run(60000) (Table 7-49)...");
                try { Invoke(_miRun, _instance, (uint)60000); }
                catch (Exception ex)
                {
                    Fail("S05", "Run() failed: " + DescribeException(ex)
                        + " -- hint: IsEmpty means no program is downloaded.");
                    throw new AbortRunException("S05 Run() failed.");
                }
                if (!WaitForState(new[] { 5 }, 60000, "S05 Run"))
                    Abort("S05", "instance did not reach Run after Run().");
            }
            else if (state != 5)
            {
                Abort("S05", "unexpected state before bit test: " + StateName(state) + ".");
            }
            _inputArea = _piInputArea.GetValue(_instance, null);
            _outputArea = _piOutputArea.GetValue(_instance, null);
            if (_inputArea == null || _outputArea == null)
                Abort("S05", "InputArea/OutputArea is null.");
            BindAreaMembers(_inputArea, "Input");
            BindAreaMembers(_outputArea, "Output");
            if (_piAreaSize != null)
            {
                try
                {
                    Info("S05", "InputArea.AreaSize=" + _piAreaSize.GetValue(_inputArea, null)
                        + " OutputArea.AreaSize=" + _piAreaSize.GetValue(_outputArea, null) + " bytes.");
                }
                catch (Exception ex) { Warn("S05", "AreaSize read failed: " + DescribeException(ex)); }
            }
            BitTestDefault();

            // ---- (6) Byte test --------------------------------------------
            ByteTest();

            // ---- (7) Enter SingleStep -------------------------------------
            // Register the sync-point event object first (Table 7-236); the
            // manual requires registration before SingleStep use (section 7.7).
            // Failure is NOT fatal here: whether RunToNextSyncPoint works
            // without it is itself a T-002 finding. v2 also needs the
            // registration for WaitForOnSyncPointReachedEvent (without it
            // the wait reports DoesNotExist and WaitFrozen polls instead).
            if (_miRegisterSync != null)
            {
                try { Invoke(_miRegisterSync, _instance); Info("S07", "RegisterOnSyncPointReachedEvent() ok."); }
                catch (Exception ex) { Warn("S07", "RegisterOnSyncPointReachedEvent() failed: " + DescribeException(ex) + " -- continuing; RunToNextSyncPoint behaviour is a finding."); }
            }
            Info("S07", "setting OperatingMode=SingleStep_C (Table 7-160)...");
            try { SetMode(1); }
            catch (Exception ex) { Abort("S07", "set OperatingMode failed: " + DescribeException(ex)); return; }
            bool froze = WaitForState(new[] { 6 }, 5000, "S07 enter SingleStep");
            if (froze) Pass("S07", "SingleStep_C active, state=Freeze.");
            else Warn("S07", "state did not become Freeze within 5 s (state="
                + StateName(StateOfInstance()) + "); continuing -- cycle calls may still work.");

            // ---- (8) Reset counter in SingleStep --------------------------
            // R input is %I0.2: one cycle with R=1 clears Count, one cycle
            // with R=0 settles it; then Count must read 0.
            // v2: WaitFrozen before each write (see S09 comment).
            try
            {
                WaitFrozen(5000, "S08 reset set");
                WriteInBit(0, 2, true); Cycle();
                WaitFrozen(5000, "S08 reset clear");
                WriteInBit(0, 2, false); Cycle();
                short c0 = ReadCount(tagName);
                if (c0 == 0) Pass("S08", "counter reset via R (%I0.2): Count=0.");
                else Fail("S08", "counter reset failed: Count=" + c0 + " (expected 0).");
            }
            catch (Exception ex) { Fail("S08", "reset sequence threw: " + DescribeException(ex)); throw new AbortRunException("S08 failed."); }

            // ---- (9) Pulse %I0.1 ten times, expect Count=10 ---------------
            // Sync point is BEFORE inputs are read: each write-while-frozen +
            // RunToNextSyncPoint pair is exactly one PLC cycle, so each
            // TRUE pulse is exactly one CTU rising edge.
            // v2: WaitFrozen before EVERY write. v1 wrote immediately after
            // RunToNextSyncPoint() returned and got Count=2 for 10 pulses;
            // the hypothesis under test is that the CPU had not really
            // frozen yet when v1 wrote. One [INFO] line per pulse: state
            // before/after the set-cycle + Count, so a lost pulse is
            // visible pulse by pulse.
            try
            {
                short c10 = -1;
                for (int i = 0; i < 10; i++)
                {
                    WaitFrozen(5000, "S09 pulse " + (i + 1) + " set");
                    string stBefore = StateNow();
                    WriteInBit(0, 1, true); Cycle();
                    string stAfter = StateNow();
                    WaitFrozen(5000, "S09 pulse " + (i + 1) + " clear");
                    WriteInBit(0, 1, false); Cycle();
                    c10 = ReadCount(tagName);
                    Info("S09", "pulse " + (i + 1) + "/10: state before set-cycle=" + stBefore
                        + ", after=" + stAfter + ", Count=" + c10 + ".");
                }
                _e6FinalCount = c10;
                if (c10 == 10)
                {
                    Pass("S09", "10 pulses -> Count=10 (input-latch behaviour confirmed).");
                    _e4InputLatchPass = true;
                }
                else
                {
                    Fail("S09", "10 pulses -> Count=" + c10 + " (expected 10).");
                    _e4InputLatchPass = false;
                }
                _e6TagPass = (c10 == 10);
            }
            catch (Exception ex) { Fail("S09", "pulse sequence threw: " + DescribeException(ex)); throw new AbortRunException("S09 failed."); }

            // ---- (10) E1: dedicated RTT loop (100x write+2 cycles+read) --
            // v3: two cycles per exchange (see E1RttLoop comment for why).
            E1RttLoop();

            // ---- (11) E2: 1000x RunToNextSyncPoint, no I/O ----------------
            var sw = Stopwatch.StartNew();
            try
            {
                for (int i = 0; i < 1000; i++) Cycle();
            }
            catch (Exception ex)
            {
                _e2TotalMs = sw.ElapsedMilliseconds;
                Fail("S11", "1000-cycle loop threw: " + DescribeException(ex)
                    + " (elapsed " + _e2TotalMs + " ms).");
                throw new AbortRunException("S11 failed.");
            }
            sw.Stop();
            _e2TotalMs = sw.ElapsedMilliseconds;
            double avgUs = _e2TotalMs * 1000.0 / 1000.0;
            _e2CyclesPerSec = _e2TotalMs > 0 ? 1000.0 * 1000.0 / _e2TotalMs : double.NaN;
            Pass("S11", "E2: 1000x RunToNextSyncPoint in " + _e2TotalMs + " ms"
                + " (avg " + avgUs.ToString("F1") + " us/cycle, "
                + _e2CyclesPerSec.ToString("F1") + " cycles/s).");

            // ---- (12) E3: MemoryReset timing ------------------------------
            // v3: ResetTiming() first leaves SingleStep (OperatingMode=
            // Default, wait for Run/Stop) because v2 called MemoryReset
            // while frozen and got Error Code -14 (InstanceNotRunning).
            // NO post-reset bit test: v1 (2026-12-01) already proved the
            // downloaded program does NOT survive MemoryReset, so
            // re-running the test would only repeat a known failure.
            // Record the fact and end the step; the sample program must
            // be re-downloaded before the next run.
            ResetTiming();
        }

        // ---- Step helpers --------------------------------------------------
        private static string FindCountTag()
        {
            object raw = _piTagInfos.GetValue(_instance, null);
            var tags = raw as Array;
            if (tags == null) { Warn("S04", "TagInfos did not return an array."); return null; }
            Info("S04", "TagInfos count: " + tags.Length + ".");
            string fallback = null;
            foreach (object elem in tags)
            {
                FieldInfo f = elem.GetType().GetField("Name");
                string name = f == null ? null : Convert.ToString(f.GetValue(elem));
                if (name == null) continue;
                Info("S04", "  tag: \"" + name + "\"");
                if (name == CountTag) return name;
                if (fallback == null && name.Replace(" ", "").EndsWith("DB_Count\".Count"))
                    fallback = name;
                if (fallback == null && name.Contains("DB_Count") && name.EndsWith(".Count"))
                    fallback = name;
            }
            return fallback;
        }

        private static bool ReadOutBit(uint offset, byte bit)
        {
            return (bool)Invoke(_miReadBit, _outputArea, offset, bit);
        }

        private static void WriteInBit(uint offset, byte bit, bool value)
        {
            Invoke(_miWriteBit, _inputArea, offset, bit, value);
        }

        private static short ReadCount(string tag)
        {
            return (short)Invoke(_miReadInt16, _instance, tag);
        }

        private static bool PollOutBit(uint offset, byte bit, bool expected, int timeoutMs)
        {
            var sw = Stopwatch.StartNew();
            while (sw.ElapsedMilliseconds < timeoutMs)
            {
                try { if (ReadOutBit(offset, bit) == expected) return true; }
                catch (Exception ex) { Warn("POLL", "ReadBit failed: " + DescribeException(ex)); return false; }
                Thread.Sleep(20);
            }
            return false;
        }

        private static void BitTestDefault()
        {
            // %I0.0 -> %Q0.0 (OB1). In Default mode the CPU free-runs, so poll.
            WriteInBit(0, 0, true);
            if (PollOutBit(0, 0, true, 2000)) Pass("S05", "bit test: I0.0=1 -> Q0.0=1 (Default mode).");
            else Fail("S05", "bit test: I0.0=1 but Q0.0 did not become 1 within 2 s.");
            WriteInBit(0, 0, false);
            if (PollOutBit(0, 0, false, 2000)) Pass("S05", "bit test: I0.0=0 -> Q0.0=0 (Default mode).");
            else Fail("S05", "bit test: I0.0=0 but Q0.0 did not become 0 within 2 s.");
        }

        private static void ByteTest()
        {
            // Only bit 0 of output byte 0 is driven by the sample program
            // (Q0.0 = I0.0; Q0.1 = CTU Q, 0 while Count < 100), so 0x01 is
            // the only input byte whose output image equals it exactly.
            bool ok = true;
            Invoke(_miWriteByte, _inputArea, (uint)0, (byte)0x01);
            byte inB = (byte)Invoke(_miReadByte, _inputArea, (uint)0);
            if (inB != 0x01) { Fail("S06", "InputArea.ReadByte(0)=" + inB + " (expected 0x01 after WriteByte 0x01)."); ok = false; }
            if (!PollOutBit(0, 0, true, 2000))
            {
                Fail("S06", "OutputArea byte 0 did not become 0x01 within 2 s (Q0.0 never followed I0.0).");
                ok = false;
            }
            else
            {
                byte outB = (byte)Invoke(_miReadByte, _outputArea, (uint)0);
                if (outB != 0x01) { Fail("S06", "OutputArea.ReadByte(0)=" + outB + " (expected 0x01)."); ok = false; }
            }
            uint written = Convert.ToUInt32(Invoke(_miWriteBytes, _inputArea, (uint)0, new byte[] { 0x01 }));
            if (written != 1) { Fail("S06", "WriteBytes(0, {0x01}) returned " + written + " (expected 1)."); ok = false; }
            if (_miWriteBytes3 != null)
            {
                uint written3 = Convert.ToUInt32(Invoke(_miWriteBytes3, _inputArea, (uint)0, (uint)1, new byte[] { 0x01 }));
                if (written3 != 1) { Fail("S06", "WriteBytes(0, 1, {0x01}) returned " + written3 + " (expected 1)."); ok = false; }
            }
            byte[] back = (byte[])Invoke(_miReadBytes, _inputArea, (uint)0, (uint)1);
            if (back == null || back.Length != 1 || back[0] != 0x01)
            {
                Fail("S06", "ReadBytes(0,1) returned "
                    + (back == null ? "<null>" : BitConverter.ToString(back)) + " (expected 01).");
                ok = false;
            }
            if (ok) { Pass("S06", "byte test: WriteByte/ReadByte/WriteBytes/ReadBytes 1-byte round trip ok (E5)."); _e5BytePass = true; }
            else _e5BytePass = false;
        }

        private static void E1RttLoop()
        {
            // One exchange = wait-for-freeze + write input bit + TWO
            // cycles + wait-for-freeze + read output bit. v3: two cycles,
            // not one -- because v2 PROVED (2026-12-01 15:46, 99/100
            // mismatches, perfectly regular) that an input written while
            // frozen is only latched at the NEXT sync point and consumed
            // by the cycle after that: at each sync point the CPU latches
            // PII + writes PIQ and THEN freezes, so a value written at
            // freeze F is latched at sync point F+1 and its effect is
            // visible in PIQ only after cycle F+1 runs, i.e. at sync
            // point F+2. A one-cycle exchange therefore always reads the
            // PREVIOUS iteration's value (v1/v2 E1 measured the latch
            // delay, not the RTT); the two-cycle exchange is the true
            // round trip. WaitFrozen before the write (as in v2) and
            // again before the read (fast path: already frozen after the
            // second Cycle()); on a mismatch log the states around the
            // cycles -- and ONLY on mismatches, to keep the 100-iteration
            // loop quiet.
            const int n = 100;
            int mismatches = 0;
            var sw = Stopwatch.StartNew();
            for (int i = 0; i < n; i++)
            {
                bool v = (i % 2 == 0);
                try
                {
                    WaitFrozen(5000, "S10 iter " + i);
                    string stBefore = StateNow();
                    WriteInBit(0, 0, v);
                    Cycle();
                    Cycle();
                    string stAfter = StateNow();
                    WaitFrozen(5000, "S10 iter " + i + " read");
                    bool q = ReadOutBit(0, 0);
                    if (q != v)
                    {
                        mismatches++;
                        Info("S10", "E1 mismatch at iteration " + i + ": wrote I0.0=" + (v ? 1 : 0)
                            + ", read Q0.0=" + (q ? 1 : 0)
                            + " (state before 1st cycle=" + stBefore + ", after 2nd cycle=" + stAfter + ").");
                    }
                }
                catch (Exception ex)
                {
                    sw.Stop();
                    Fail("S10", "E1 loop threw at iteration " + i + ": " + DescribeException(ex));
                    throw new AbortRunException("S10 failed.");
                }
            }
            sw.Stop();
            _e1RttUs = sw.Elapsed.TotalMilliseconds * 1000.0 / n;
            if (mismatches == 0)
                Pass("S10", "E1: 100x (write I0.0 + 2 cycles + read Q0.0) in "
                    + sw.Elapsed.TotalMilliseconds.ToString("F1") + " ms (avg "
                    + _e1RttUs.ToString("F1") + " us/exchange, 0 mismatches).");
            else
                Fail("S10", "E1: " + mismatches + " mismatches in 100 exchanges (avg "
                    + _e1RttUs.ToString("F1") + " us/exchange).");
        }

        // v3: exit SingleStep BEFORE calling MemoryReset. v2 called it
        // while the instance was still Frozen (SingleStep) and got
        // SimulationRuntimeException Error Code -14 (InstanceNotRunning);
        // v1's identical call worked (42893 ms), most likely because it
        // caught a short Run window after S11's last Cycle(). So: set
        // OperatingMode=Default, wait for Run/Stop (30 s); if the
        // instance does not settle, FAIL S12 with a clear message and do
        // NOT call MemoryReset blindly. The post-reset program-survival
        // bit test stays removed (v1 proved the program does NOT survive
        // MemoryReset); the outcome is recorded as "program lost".
        private static void ResetTiming()
        {
            // Leave SingleStep first: MemoryReset needs a running (or
            // stopped) instance, not a frozen one.
            Info("S12", "leaving SingleStep before MemoryReset: setting OperatingMode=Default...");
            try { SetMode(0); }
            catch (Exception ex)
            {
                Fail("S12", "set OperatingMode=Default before MemoryReset failed: " + DescribeException(ex)
                    + " -- MemoryReset not attempted (instance may be frozen).");
                throw new AbortRunException("S12 failed.");
            }
            if (!WaitForState(new[] { 3, 5 }, 30000, "S12 leave SingleStep"))
            {
                Fail("S12", "instance did not settle to Stop/Run within 30 s after leaving SingleStep "
                    + "(state=" + StateNow() + ") -- MemoryReset not attempted (it needs a non-frozen instance).");
                throw new AbortRunException("S12 failed.");
            }
            Info("S12", "settled to " + StateName(StateOfInstance()) + "; calling MemoryReset(60000)...");
            var sw = Stopwatch.StartNew();
            try { Invoke(_miMemoryReset, _instance, (uint)60000); }
            catch (Exception ex)
            {
                sw.Stop();
                Fail("S12", "MemoryReset(60000) threw: " + DescribeException(ex));
                throw new AbortRunException("S12 failed.");
            }
            bool settled = WaitForState(new[] { 3, 5 }, 90000, "S12 MemoryReset");
            sw.Stop();
            _e3ResetMs = sw.ElapsedMilliseconds;
            if (!settled)
            {
                Fail("S12", "E3: instance did not settle to Stop/Run within 90 s after MemoryReset.");
                throw new AbortRunException("S12 failed.");
            }
            Pass("S12", "E3: MemoryReset + settle to " + StateName(StateOfInstance())
                + " in " + _e3ResetMs + " ms.");
            Info("S12", "program lost after MemoryReset; re-download required before next run.");
            _postResetOutcome = "program lost (must re-download)";
        }

        // ==================================================================
        // Cleanup + summary
        // ==================================================================
        private static void Cleanup()
        {
            // Leave the CPU in a friendly state: back to Default mode so it
            // is not left frozen in SingleStep (best effort only).
            if (_instance != null)
            {
                try
                {
                    int mode = ModeOfInstance();
                    if (mode != 0)
                    {
                        SetMode(0);
                        if (StateOfInstance() == 6) { try { Cycle(); } catch { /* ignore */ } }
                        Thread.Sleep(300);
                        Info("CLEANUP", "OperatingMode restored to Default.");
                    }
                }
                catch (Exception ex) { Warn("CLEANUP", "mode restore failed: " + DescribeException(ex)); }
                if (_miDispose != null)
                {
                    try { Invoke(_miDispose, _instance); Info("CLEANUP", "IInstance.Dispose() ok."); }
                    catch (Exception ex) { Warn("CLEANUP", "Dispose failed: " + DescribeException(ex)); }
                }
                _instance = null;
            }
            if (_miShutdown != null)
            {
                try { Invoke(_miShutdown, null); Info("CLEANUP", "SimulationRuntimeManager.Shutdown() ok."); }
                catch (Exception ex) { Warn("CLEANUP", "Shutdown failed: " + DescribeException(ex)); }
            }
            else
            {
                Warn("CLEANUP", "Shutdown() not bound; skipped.");
            }
        }

        private static void PrintSummary()
        {
            Log("INFO", "===== T-002 SUMMARY (E1..E7) =====");
            Log("INFO", "E1 RTT one exchange (write+2 cycles+read, SingleStep, 100x): "
                + (double.IsNaN(_e1RttUs) ? "n/a" : _e1RttUs.ToString("F1") + " us avg"));
            Log("INFO", "E2 lockstep rate (1000x RunToNextSyncPoint): "
                + (_e2TotalMs == 0 ? "n/a" : _e2TotalMs + " ms total, "
                    + (double.IsNaN(_e2CyclesPerSec) ? "n/a" : _e2CyclesPerSec.ToString("F1") + " cycles/s")));
            Log("INFO", "E3 MemoryReset time: " + (_e3ResetMs < 0 ? "n/a" : _e3ResetMs + " ms")
                + " -- post-reset program: " + _postResetOutcome);
            Log("INFO", "WaitFrozen timeouts (SingleStep writes that proceeded without a confirmed freeze): "
                + _waitFrozenTimeouts);
            Log("INFO", "E4 input-latch behaviour (frozen write consumed by next cycle): "
                + (_e4InputLatchPass ? "PASS (10 pulses -> Count=10)" : "FAIL (see S09)"));
            Log("INFO", "E5 byte area I/O: " + (_e5BytePass ? "PASS" : "FAIL (see S06)"));
            Log("INFO", "E6 symbolic tag read (\"DB_Count\".Count): "
                + (_e6TagPass ? "PASS" : "FAIL (see S04/S09)") + ", final Count=" + _e6FinalCount);
            Log("INFO", "E7 instances per license: NOT measurable by this console -- "
                + "determining it needs creating a 2nd instance and watching for "
                + "ERuntimeErrorCode.LimitReached (-33); not attempted here.");
            Log("INFO", "E8 remote/encrypted Runtime Manager: NOT measured by this console -- "
                + "this run is local; record \"local - chua thu remote\" unless the "
                + "connection was remote (guide section 11.5).");
            Log("INFO", "E9 project V19 (FW V3.1) on V8.0: NOT measured by this console -- "
                + "this is a TIA download test, not a console test (guide section 11.5).");
            Log("INFO", "===== END SUMMARY =====");
        }
    }
}
