// ============================================================================
// VcsPlcsimHelloV4.cs -- T-002 Spike S2 console, VERSION 4 (DIAGNOSTIC).
// Same API V6.0 target as v1-v3 (.NET Framework 4.8, platform x64, fully
// late-bound via reflection, C# 5 only -- the csc.exe on the Windows
// machine is the old C# 5 compiler; NO C# 6/7 syntax anywhere in this
// file).
//
// *** SAFETY WARNING -- READ FIRST ***
// Any MemoryReset() that SUCCEEDS in this run ERASES the sample program
// from instance VCS_S2 (proven by v1 on 2026-12-01: the post-reset bit
// test failed; MRES clears work memory and the PLCSIM instance loses
// the program). So: NO re-download is needed BEFORE running v4, but if
// any step below reports MemoryReset PASS, you MUST re-download the
// sample program (TIA Portal, same as Part C2) before the NEXT run.
// If every MemoryReset attempt FAILS, the program is still intact and
// no re-download is needed. The summary says which case applies.
//
// What v4 is for: v1/v2/v3 RAN on 2026-12-01 (instance VCS_S2).
// The ONLY remaining problem is MemoryReset(60000): it threw
// SimulationRuntimeException Error Code -14 InstanceNotRunning in v2
// AND in v3, while the IDENTICAL call in v1 worked (42893 ms). v3
// REFUTED the "because it was Frozen" hypothesis: v3 left SingleStep,
// settled to Run, and STILL got -14. v4 is a MINIMAL diagnostic
// console: it does NOT enter SingleStep, does NOT cycle, does NOT
// touch I/O or tags. It only asks, in order:
//   D1: list instances, attach, read state/mode/CPUType + LicenseStatus
//       (direct evidence about the license at run time).
//   D2 (baseline, H6 race): ensure state Run, wait 5 s, re-confirm Run,
//       then MemoryReset(60000). If PASS, STOP HERE (program erased).
//   D3 (only if D2 FAILs; H2 "needs Stop"): Stop() the CPU, then
//       MemoryReset(60000). If PASS, STOP HERE (program erased).
//   D4 (only if D3 FAILs; H5 "process channel broken"): PowerOff(),
//       PowerOn(60000), then MemoryReset(60000). PowerOff/PowerOn are
//       process-management calls like MemoryReset -- if PowerOff ALSO
//       throws -14 (or a similar process error), that is strong evidence
//       the process-management channel is broken while the CPU channel
//       (S01-S11 in v1-v3) still works fine.
// Hypotheses (see summary for the verdict after the run):
//   H2: MemoryReset needs state Stop, not Run.
//   H5: the process-management channel broke after the user restarted
//       the runtime (before the v2 run); the CPU channel still works.
//   H6: the call was made too soon after a mode change (race).
//
// Ground truth: Siemens "S7-PLCSIM Advanced API Programming Manual,
// V6.0 UPD1, 03/2024, A5E53246567-AB", and the Siemens API reference
// at developer.siemens.com (IInstance). Per the reference:
//   MemoryReset() -- "Shuts down the virtual controller, closes its
//   process and restarts it." Expected states for success: {STOP, RUN}.
//   -14 InstanceNotRunning -- "The process of the virtual controller
//   is not running."
//   LicenseStatus (property, IInstance) -- returns ERuntimeErrorCode,
//   "information about whether a Trial License is currently in use".
// A Siemens KB article about -14 (SIMIT start failure) blames a broken
// Npcap / virtual-Ethernet-adapter install and prescribes repair /
// reinstall of PLCSIM Advanced -- but the TIA download still works on
// this machine, so that hypothesis is WEAK here; v4 tests H2/H5/H6
// first because they are cheap to discriminate.
//
// Build (on the Windows machine, no .NET SDK needed):  build.bat
//   (uses csc.exe shipped with .NET Framework 4.8.1)
//
// STATUS: v4 -- NOT YET RUN. Run it on the Windows machine with instance
// VCS_S2 existing (powered on or off -- D2 powers it on if needed).
// NO re-download needed BEFORE this run (v3's S12 failed before
// MemoryReset ran, so the sample program is still in the PLC).
// Send back ket-qua-s2-v4.txt.
// ============================================================================

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.Win32;

namespace VcsPlcsimHelloV4
{
    internal static class Program
    {
        // ---- Fixed T-002 parameters ---------------------------------------
        private const string InstanceName = "VCS_S2";
        private const string ApiDllFileName = "Siemens.Simatic.Simulation.Runtime.Api.x64.dll";
        private const string ApiSubPath = @"API\6.0\" + ApiDllFileName;
        private const string RegistryKeyPath =
            @"SOFTWARE\Wow6432Node\Siemens\Shared Tools\PLCSIMADV_SimRT";
        private const string ApiNamespace = "Siemens.Simatic.Simulation.Runtime";
        private const string LogFileName = "ket-qua-s2-v4.txt";

        // ---- Run state -----------------------------------------------------
        private static StreamWriter _out;
        private static int _fails;
        private static int _warns;
        private static string _dllPath;

        // ---- Reflection-bound Siemens members ------------------------------
        private static Assembly _asm;
        private static Type _mgrType;          // SimulationRuntimeManager (static class)
        private static Type _instIface;        // IInstance
        private static Type _ercType;          // ERuntimeErrorCode
        private static Type _eosType;          // EOperatingState
        private static Type _eomType;          // EOperatingMode

        private static MethodInfo _miCreateInterface;   // IInstance (string)
        private static PropertyInfo _piRegistered;      // SInstanceInfo[]
        private static MethodInfo _miShutdown;          // void () -- optional
        private static MethodInfo _miPowerOn;           // ERuntimeErrorCode (UInt32)
        private static MethodInfo _miRun;               // void (UInt32)
        private static MethodInfo _miStop;              // void (UInt32) or void () -- defensive
        private static MethodInfo _miPowerOff;          // void () or void (UInt32) -- defensive
        private static MethodInfo _miMemoryReset;       // void (UInt32)
        private static MethodInfo _miDispose;           // void () -- defensive
        private static PropertyInfo _piName, _piId, _piOperatingState, _piOperatingMode;
        private static PropertyInfo _piCpuType;         // optional
        private static PropertyInfo _piLicenseStatus;   // ERuntimeErrorCode -- defensive

        private static object _instance;       // IInstance

        // ---- Diagnostic outcomes (D1..D4) ----------------------------------
        private static string _d1Result = "NOT RUN";
        private static string _d2Result = "NOT RUN";
        private static string _d3Result = "NOT RUN";
        private static string _d4Result = "NOT RUN";
        private static string _resetStep = "none";      // D2 / D3 / D4 if a reset passed
        private static long _resetMs = -1;
        private static bool _programLost;
        private static string _powerOffError;           // non-null if PowerOff threw
        private static string _licenseStatus = "not read";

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
                // ".\VcsPlcsimHelloV4.exe > ket-qua-s2-v4.txt 2>&1" PowerShell
                // itself holds ket-qua-s2-v4.txt open for the redirection.
                // That must not crash the run: console output continues,
                // and with the redirection it still lands in ket-qua-s2-v4.txt.
                _out = null;
                Console.WriteLine("[WARN] BOOT cannot open log file " + logPath
                    + " (" + ex.Message + ") -- console output only.");
            }
            try
            {
                Log("INFO", "VcsPlcsimHelloV4 -- T-002 Spike S2 DIAGNOSTIC console, PLCSIM Advanced API V6.0 (v4: MemoryReset -14 diagnosis, D1-D4)");
                Log("INFO", "log file: " + logPath);
                Log("INFO", "started (local time): " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"));
                Log("INFO", "process: " + (Environment.Is64BitProcess ? "x64" : "x86")
                    + ", CLR: " + Environment.Version + ", OS: " + Environment.OSVersion);
                Log("WARN", "SAFETY: any MemoryReset() that SUCCEEDS in this run ERASES the sample program "
                    + "from VCS_S2 (proven by v1). If the summary says a reset passed, re-download the "
                    + "program before the next run. If all resets failed, the program is intact.");
                if (!Environment.Is64BitProcess)
                {
                    Fail("BOOT", "not a 64-bit process -- the API assembly is x64-only; "
                        + "rebuild with /platform:x64 and run the x64 exe.");
                    return 2;
                }

                _dllPath = ResolveDllPath(args);
                Log("INFO", "API DLL path: " + _dllPath);
                if (!File.Exists(_dllPath))
                {
                    Fail("BOOT", "API DLL not found at: " + _dllPath);
                    Log("INFO", "expected: <install>\\API\\6.0\\"
                        + ApiDllFileName + " (registry Path + API\\6.0), "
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
                    RunDiagnostics();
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

        // Error code of a Siemens exception, if it exposes one (else null).
        private static int? ErrorCodeOf(Exception ex)
        {
            Exception inner = ex;
            while (inner is TargetInvocationException && inner.InnerException != null)
                inner = inner.InnerException;
            foreach (string prop in new[] { "RuntimeErrorCode", "ErrorCode" })
            {
                try
                {
                    PropertyInfo p = inner.GetType().GetProperty(prop);
                    if (p != null) return Convert.ToInt32(p.GetValue(inner, null));
                }
                catch { /* ignore */ }
            }
            return null;
        }

        // True if the exception says the interface is gone (stale handle).
        private static bool IsInterfaceError(Exception ex)
        {
            string s = DescribeException(ex);
            return s.IndexOf("InterfaceRemoved") >= 0 || s.IndexOf("DoesNotExist") >= 0;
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
        // DLL resolution + loading (same as v1-v3)
        // ==================================================================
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

            _instIface = _asm.GetType(ApiNamespace + ".IInstance");
            if (_instIface == null) throw new BootstrapException("type not found: " + ApiNamespace + ".IInstance");
            Log("BIND", "type " + _instIface.FullName);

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
        // Instance member binding (only what the D1-D4 diagnosis needs)
        // ==================================================================
        private static void BindInstanceMembers()
        {
            Type runtime = _instance.GetType();
            _miPowerOn = NeedInstanceMethod("PowerOn", typeof(uint));       // Table 7-45
            _miRun = NeedInstanceMethod("Run", typeof(uint));               // Table 7-49
            _miMemoryReset = NeedInstanceMethod("MemoryReset", typeof(uint)); // Table 7-55
            // Stop(): defensive -- try the (UInt32) overload first, then
            // the parameterless one. Either shape is usable by D3.
            _miStop = TryInstanceMethod("Stop", typeof(uint));
            if (_miStop == null) _miStop = TryInstanceMethod("Stop");
            if (_miStop == null)
                Warn("BIND", "optional member not found: Stop(UInt32) / Stop() "
                    + "-- D3 (H2: needs Stop) cannot be tested.");
            // PowerOff(): defensive -- try parameterless first, then (UInt32).
            _miPowerOff = TryInstanceMethod("PowerOff");
            if (_miPowerOff == null) _miPowerOff = TryInstanceMethod("PowerOff", typeof(uint));
            if (_miPowerOff == null)
                Warn("BIND", "optional member not found: PowerOff() / PowerOff(UInt32) "
                    + "-- D4 (H5: process channel) cannot be tested.");
            _miDispose = TryInstanceMethod("Dispose");
            if (_miDispose == null) Warn("BIND", "optional member not found: Dispose().");

            _piName = NeedInstanceProperty("Name");
            _piId = NeedInstanceProperty("ID");
            _piOperatingState = NeedInstanceProperty("OperatingState");
            _piOperatingMode = NeedInstanceProperty("OperatingMode");       // Table 7-160
            _piCpuType = TryInstanceProperty("CPUType");
            if (_piCpuType == null) Warn("BIND", "optional property not found: CPUType.");
            // LicenseStatus: ERuntimeErrorCode, "information about whether
            // a Trial License is currently in use" (developer.siemens.com,
            // IInstance). Defensive: absence only skips the D1 license line.
            _piLicenseStatus = TryInstanceProperty("LicenseStatus");
            if (_piLicenseStatus == null)
                Warn("BIND", "optional property not found: LicenseStatus -- D1 license line skipped.");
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
                Thread.Sleep(10);
            }
            Warn("POLL", what + " did not reach {" + string.Join(",", Array.ConvertAll(acceptable, x => StateName(x)))
                + "} within " + timeoutMs + " ms (last: " + StateName(last) + ").");
            return false;
        }

        private static string StateNow()
        {
            try { return StateName(StateOfInstance()); }
            catch { return "?"; }
        }

        private static string ReadLicenseStatus()
        {
            if (_piLicenseStatus == null) return null;
            object v = _piLicenseStatus.GetValue(_instance, null);
            int n = Convert.ToInt32(v);
            string name = null;
            try { name = Enum.GetName(_ercType, n); } catch { name = null; }
            return (name == null ? "(" + n + ")" : name + " (" + n + ")");
        }

        // ==================================================================
        // Diagnosis steps D1..D4 (see the header comment for the hypotheses)
        // ==================================================================
        private static void RunDiagnostics()
        {
            DiagD1();
            if (!DiagD2()) Info("DIAG", "D2 failed; continuing with D3 (H2: needs Stop).");
            else return; // MemoryReset passed at D2; program erased; stop here.
            if (!DiagD3()) Info("DIAG", "D3 failed; continuing with D4 (H5: process channel).");
            else return; // MemoryReset passed at D3; program erased; stop here.
            DiagD4();    // Last step; whatever it finds goes to the summary.
        }

        // ---- D1: attach + read state/mode/CPUType + LicenseStatus --------
        private static void DiagD1()
        {
            Info("D1", "listing registered instances (RegisteredInstanceInfo, Table 5-4)...");
            object raw = _piRegistered.GetValue(null, null);
            var infos = raw as Array;
            if (infos == null) Abort("D1", "RegisteredInstanceInfo did not return an array.");
            bool found = false;
            int foundId = -1;
            foreach (object elem in infos)
            {
                Type t = elem.GetType();
                FieldInfo fId = t.GetField("ID");
                FieldInfo fName = t.GetField("Name");
                int id = fId == null ? -1 : Convert.ToInt32(fId.GetValue(elem));
                string name = fName == null ? "<no Name field>" : Convert.ToString(fName.GetValue(elem));
                Info("D1", "instance: ID=" + id + " Name=\"" + name + "\"");
                if (name == InstanceName) { found = true; foundId = id; }
            }
            if (!found)
                Abort("D1", "instance \"" + InstanceName + "\" not found among "
                    + infos.Length + " registered instance(s). Create it in the "
                    + "Runtime Manager first (T-002 guide, Part C1).");
            Pass("D1", "instance \"" + InstanceName + "\" present (ID=" + foundId + ").");

            Info("D1", "CreateInterface(\"" + InstanceName + "\")...");
            try
            {
                _instance = Invoke(_miCreateInterface, null, InstanceName);
            }
            catch (Exception ex)
            {
                Abort("D1", "CreateInterface failed: " + DescribeException(ex));
            }
            if (_instance == null) Abort("D1", "CreateInterface returned null.");
            BindInstanceMembers();

            string iname = Convert.ToString(_piName.GetValue(_instance, null));
            int iid = Convert.ToInt32(_piId.GetValue(_instance, null));
            string cpu = "<unknown>";
            try
            {
                if (_piCpuType != null)
                {
                    object c = _piCpuType.GetValue(_instance, null);
                    cpu = c + " (" + Convert.ToInt32(c) + ")";
                }
            }
            catch (Exception ex) { Warn("D1", "CPUType read failed: " + DescribeException(ex)); }
            Info("D1", "interface created: Name=\"" + iname + "\" ID=" + iid
                + " OperatingState=" + StateNow() + " OperatingMode=" + ModeOfInstance()
                + " CPUType=" + cpu + ".");
            try
            {
                string lic = ReadLicenseStatus();
                if (lic == null)
                {
                    Warn("D1", "LicenseStatus not available in this API build -- license line skipped.");
                }
                else
                {
                    _licenseStatus = lic;
                    Info("D1", "LicenseStatus = " + lic + ".");
                }
            }
            catch (Exception ex) { Warn("D1", "LicenseStatus read failed: " + DescribeException(ex)); }
            _d1Result = "PASS";
            Pass("D1", "attached to \"" + InstanceName + "\" (state=" + StateNow() + ", LicenseStatus=" + _licenseStatus + ").");
        }

        // Bring the instance to state Run (power on / start as needed).
        // Returns true iff the state is Run at the end.
        private static bool EnsureRun(string step)
        {
            int state;
            try { state = StateOfInstance(); }
            catch (Exception ex) { Fail(step, "state read failed: " + DescribeException(ex)); return false; }
            if (state == 6 || state == 8) // Freeze / Hold: unfreeze via Default mode
            {
                Info(step, "leaving Freeze/Hold: setting OperatingMode=Default...");
                try { SetMode(0); Thread.Sleep(500); }
                catch (Exception ex) { Warn(step, "SetMode(Default) failed: " + DescribeException(ex)); }
                if (!WaitForState(new[] { 3, 5 }, 30000, step + " leave Freeze/Hold"))
                {
                    Fail(step, "did not leave Freeze/Hold within 30 s (state=" + StateNow() + ").");
                    return false;
                }
                state = StateOfInstance();
            }
            if (state == 1) // Off
            {
                Info(step, "state is Off; PowerOn(60000)...");
                object rc;
                try { rc = Invoke(_miPowerOn, _instance, (uint)60000); }
                catch (Exception ex) { Fail(step, "PowerOn threw: " + DescribeException(ex)); return false; }
                int rci = Convert.ToInt32(rc);
                Info(step, "PowerOn returned: " + rc + " (" + rci + ").");
                if (rci != 0 && rci != 18 && rci != 44)
                {
                    Fail(step, "PowerOn returned unexpected code " + rc + " (" + rci + ").");
                    return false;
                }
                if (!WaitForState(new[] { 3, 5 }, 60000, step + " PowerOn"))
                {
                    Fail(step, "did not reach Stop/Run within 60 s after PowerOn (state=" + StateNow() + ").");
                    return false;
                }
                state = StateOfInstance();
            }
            if (state == 3) // Stop
            {
                Info(step, "state is Stop; Run(60000) (Table 7-49)...");
                try { Invoke(_miRun, _instance, (uint)60000); }
                catch (Exception ex)
                {
                    Fail(step, "Run() failed: " + DescribeException(ex)
                        + " -- hint: IsEmpty means no program is downloaded.");
                    return false;
                }
                if (!WaitForState(new[] { 5 }, 60000, step + " Run"))
                {
                    Fail(step, "did not reach Run within 60 s after Run() (state=" + StateNow() + ").");
                    return false;
                }
            }
            else if (state != 5)
            {
                Fail(step, "unexpected state before test: " + StateName(state) + ".");
                return false;
            }
            try
            {
                if (StateOfInstance() == 5) return true;
                Fail(step, "state is not Run at the end (state=" + StateNow() + ").");
                return false;
            }
            catch (Exception ex) { Fail(step, "final state read failed: " + DescribeException(ex)); return false; }
        }

        // One MemoryReset attempt with timing + settle wait. On success
        // records _resetStep/_resetMs/_programLost and returns true.
        private static bool TryMemoryReset(string step)
        {
            string before = StateNow();
            Info(step, "calling MemoryReset(60000) (state before=" + before + ")...");
            var sw = Stopwatch.StartNew();
            try { Invoke(_miMemoryReset, _instance, (uint)60000); }
            catch (Exception ex)
            {
                sw.Stop();
                int? code = ErrorCodeOf(ex);
                Fail(step, "MemoryReset(60000) threw after " + sw.ElapsedMilliseconds + " ms: "
                    + DescribeException(ex) + " (state before=" + before
                    + ", after=" + StateNow()
                    + (code == null ? "" : ", error code=" + code.Value) + ").");
                return false;
            }
            bool settled = WaitForState(new[] { 3, 5 }, 90000, step + " MemoryReset");
            sw.Stop();
            if (!settled)
            {
                Fail(step, "MemoryReset returned but instance did not settle to Stop/Run within 90 s "
                    + "(state=" + StateNow() + ").");
                return false;
            }
            _resetMs = sw.ElapsedMilliseconds;
            _resetStep = step;
            _programLost = true;
            Pass(step, "MemoryReset + settle to " + StateName(StateOfInstance())
                + " in " + _resetMs + " ms. PROGRAM LOST: re-download required before the next run.");
            return true;
        }

        // ---- D2 (baseline, H6 race): Run + 5 s settle + MemoryReset ------
        // Returns true iff MemoryReset passed.
        private static bool DiagD2()
        {
            Info("D2", "baseline: ensure Run, wait 5 s (kill race H6), then MemoryReset(60000).");
            if (!EnsureRun("D2"))
            {
                _d2Result = "FAIL";
                Info("D2", "could not reach state Run (see the failure line above); MemoryReset not attempted from Run.");
                return false;
            }
            Info("D2", "state is Run; waiting 5 s to kill any mode-change race (H6)...");
            Thread.Sleep(5000);
            string afterWait = StateNow();
            Info("D2", "state after 5 s settle wait: " + afterWait + ".");
            if (afterWait != "Run")
            {
                _d2Result = "FAIL";
                Fail("D2", "state drifted away from Run during the 5 s settle wait (now " + afterWait
                    + "); MemoryReset not attempted from Run.");
                return false;
            }
            bool ok = TryMemoryReset("D2");
            _d2Result = ok ? "PASS" : "FAIL";
            return ok;
        }

        // ---- D3 (H2: needs Stop): Stop() the CPU, then MemoryReset -------
        // Returns true iff MemoryReset passed.
        private static bool DiagD3()
        {
            Info("D3", "H2 test: Stop() the CPU, then MemoryReset(60000).");
            if (_miStop == null)
            {
                _d3Result = "FAIL";
                Fail("D3", "Stop() not available in this API build -- H2 (needs Stop) cannot be tested this way.");
                return false;
            }
            try { CallStop(); }
            catch (Exception ex)
            {
                _d3Result = "FAIL";
                Fail("D3", "Stop() threw: " + DescribeException(ex) + " (state=" + StateNow() + ").");
                return false;
            }
            if (!WaitForState(new[] { 3 }, 60000, "D3 Stop"))
            {
                _d3Result = "FAIL";
                Fail("D3", "instance did not reach Stop within 60 s (state=" + StateNow()
                    + "); MemoryReset not attempted from Stop.");
                return false;
            }
            Info("D3", "state is Stop; calling MemoryReset(60000) from Stop...");
            bool ok = TryMemoryReset("D3");
            _d3Result = ok ? "PASS" : "FAIL";
            return ok;
        }

        // Call Stop() with the bound overload's shape.
        private static object CallStop()
        {
            if (_miStop.GetParameters().Length == 0) return Invoke(_miStop, _instance);
            return Invoke(_miStop, _instance, (uint)60000);
        }

        // Call PowerOff() with the bound overload's shape.
        private static object CallPowerOff()
        {
            if (_miPowerOff.GetParameters().Length == 0) return Invoke(_miPowerOff, _instance);
            return Invoke(_miPowerOff, _instance, (uint)60000);
        }

        // Re-attach to the instance (used once after an interface error).
        private static void RecreateInterface()
        {
            _instance = Invoke(_miCreateInterface, null, InstanceName);
            if (_instance == null) throw new AbortRunException("re-CreateInterface returned null.");
            BindInstanceMembers();
            Info("DIAG", "interface re-created (state=" + StateNow() + ").");
        }

        // Invoke a process-management call; on an interface error
        // (InterfaceRemoved / DoesNotExist) re-create the interface once
        // and retry once. Other errors propagate to the caller.
        private static object InvokeWithReconnect(Func<object> call, string what)
        {
            try { return call(); }
            catch (Exception ex)
            {
                if (!IsInterfaceError(ex)) throw;
                Warn(what, "interface error (" + DescribeException(ex)
                    + "); re-creating interface once and retrying...");
                RecreateInterface();
                return call();
            }
        }

        // ---- D4 (H5: process channel): PowerOff, PowerOn, MemoryReset ----
        // Returns true iff MemoryReset passed.
        private static bool DiagD4()
        {
            Info("D4", "H5 test: PowerOff() (process-management call like MemoryReset), "
                + "then PowerOn(60000), then MemoryReset(60000).");
            bool powerOffWorked = false;
            if (_miPowerOff == null)
            {
                _d4Result = "FAIL";
                Fail("D4", "PowerOff() not available in this API build -- H5 (process channel) cannot be tested this way.");
                return false;
            }
            try
            {
                InvokeWithReconnect(delegate() { return CallPowerOff(); }, "D4 PowerOff");
                powerOffWorked = true;
                Info("D4", "PowerOff() returned ok.");
            }
            catch (Exception ex)
            {
                _powerOffError = DescribeException(ex);
                Fail("D4", "PowerOff() threw: " + _powerOffError + " (state=" + StateNow() + "). "
                    + "NOTE: PowerOff is a process-management call like MemoryReset -- "
                    + "if this is the same -14 InstanceNotRunning, H5 is strongly supported.");
            }
            if (powerOffWorked)
            {
                if (!WaitForState(new[] { 1 }, 60000, "D4 PowerOff"))
                {
                    Warn("D4", "instance did not reach Off within 60 s after PowerOff (state=" + StateNow() + ").");
                }
                else Info("D4", "state is Off after PowerOff.");
            }
            // PowerOn again (also via the reconnect wrapper).
            try
            {
                object rc = InvokeWithReconnect(delegate() { return Invoke(_miPowerOn, _instance, (uint)60000); }, "D4 PowerOn");
                int rci = Convert.ToInt32(rc);
                Info("D4", "PowerOn returned: " + rc + " (" + rci + ").");
                if (rci != 0 && rci != 18 && rci != 44)
                {
                    _d4Result = "FAIL";
                    Fail("D4", "PowerOn returned unexpected code " + rc + " (" + rci + ").");
                    return false;
                }
            }
            catch (Exception ex)
            {
                _d4Result = "FAIL";
                Fail("D4", "PowerOn threw: " + DescribeException(ex) + " (state=" + StateNow() + ").");
                return false;
            }
            if (!WaitForState(new[] { 3, 5 }, 60000, "D4 PowerOn"))
            {
                _d4Result = "FAIL";
                Fail("D4", "instance did not reach Stop/Run within 60 s after PowerOn (state=" + StateNow() + ").");
                return false;
            }
            if (StateOfInstance() == 3) // Stop -> start again
            {
                Info("D4", "state is Stop after PowerOn; Run(60000)...");
                try { Invoke(_miRun, _instance, (uint)60000); }
                catch (Exception ex)
                {
                    _d4Result = "FAIL";
                    Fail("D4", "Run() after PowerOn failed: " + DescribeException(ex) + ".");
                    return false;
                }
                if (!WaitForState(new[] { 5 }, 60000, "D4 Run"))
                {
                    _d4Result = "FAIL";
                    Fail("D4", "instance did not reach Run within 60 s (state=" + StateNow() + ").");
                    return false;
                }
            }
            Info("D4", "state is Run after power-cycle; calling MemoryReset(60000)...");
            bool ok = TryMemoryReset("D4");
            _d4Result = ok ? "PASS" : "FAIL";
            return ok;
        }

        // ==================================================================
        // Cleanup + summary
        // ==================================================================
        private static void Cleanup()
        {
            // Leave the CPU in a friendly state: back to Default mode so it
            // is not left frozen in SingleStep (best effort only). Do NOT
            // call Run() here: if a MemoryReset succeeded, the instance is
            // in Stop with NO program, and starting it would be pointless;
            // if no reset succeeded, the instance is already where it was.
            if (_instance != null)
            {
                try
                {
                    int mode = ModeOfInstance();
                    if (mode != 0)
                    {
                        SetMode(0);
                        Thread.Sleep(300);
                        Info("CLEANUP", "OperatingMode restored to Default (state=" + StateNow() + ").");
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
            if (_programLost)
                Log("WARN", "PROGRAM LOST: a MemoryReset succeeded at step " + _resetStep
                    + " -- re-download the sample program before the next run.");
            else
                Log("INFO", "Program intact: no MemoryReset succeeded -- no re-download needed before the next run.");
        }

        private static void PrintSummary()
        {
            Log("INFO", "===== T-002 v4 DIAGNOSIS SUMMARY (MemoryReset -14) =====");
            Log("INFO", "D1 attach + state + LicenseStatus: " + _d1Result + " (LicenseStatus=" + _licenseStatus + ")");
            Log("INFO", "D2 MemoryReset from Run (+5 s settle, H6): " + _d2Result);
            Log("INFO", "D3 MemoryReset from Stop (H2): " + _d3Result);
            Log("INFO", "D4 MemoryReset after PowerOff/PowerOn (H5): " + _d4Result
                + (string.IsNullOrEmpty(_powerOffError) ? "" : " -- PowerOff error: " + _powerOffError));
            Log("INFO", "MemoryReset time (E3): " + (_resetMs < 0 ? "n/a" : _resetMs + " ms, at step " + _resetStep)
                + " -- program: " + (_programLost ? "LOST (re-download required)" : "intact"));
            // Hypothesis verdicts.
            string h2;
            if (_d3Result == "PASS") h2 = "SUPPORTED (D2/Run failed, D3/Stop passed -- reset needs Stop)";
            else if (_d2Result == "PASS") h2 = "REFUTED (D2/Run passed -- Stop not needed)";
            else if (_d2Result == "FAIL" && _d3Result == "FAIL") h2 = "REFUTED (fails from both Run and Stop)";
            else h2 = "INCONCLUSIVE (D2/D3 not both attempted)";
            string h5;
            if (!string.IsNullOrEmpty(_powerOffError)) h5 = "SUPPORTED (PowerOff failed too: " + _powerOffError + ")";
            else if (_d4Result == "PASS" || _d4Result == "FAIL") h5 = "REFUTED (PowerOff/PowerOn worked -- only MemoryReset fails)";
            else h5 = "INCONCLUSIVE (D4 not run)";
            string h6;
            if (_d2Result == "PASS") h6 = "SUPPORTED (5 s settle fixed it)";
            else if (_d2Result == "FAIL") h6 = "REFUTED (failed despite 5 s settle)";
            else h6 = "INCONCLUSIVE (D2 not run)";
            Log("INFO", "H2 (MemoryReset needs Stop, not Run): " + h2);
            Log("INFO", "H5 (process-management channel broken): " + h5);
            Log("INFO", "H6 (race: called too soon after a mode change): " + h6);
            string diagnosis;
            if (_resetStep != "none")
                diagnosis = "MemoryReset works from " + _resetStep + " (E3 = " + _resetMs
                    + " ms). Use that state before resetting; re-download the program now.";
            else if (_d2Result == "FAIL" && _d3Result == "FAIL" && _d4Result == "FAIL")
                diagnosis = "MemoryReset fails from Run, from Stop, and after a power-cycle. "
                    + (!string.IsNullOrEmpty(_powerOffError)
                        ? "PowerOff fails the same way, so the process-management channel looks broken; "
                            + "Siemens KB points at a broken Npcap / virtual-adapter install (repair/reinstall PLCSIM Advanced)."
                        : "PowerOff/PowerOn work, so only MemoryReset itself fails; next step is a minimal "
                            + "repro (fresh instance + MemoryReset) or a Siemens support case with this log.");
            else
                diagnosis = "Diagnosis incomplete -- see the D1-D4 lines above for which steps ran.";
            Log("INFO", "DIAGNOSIS: " + diagnosis);
            Log("INFO", "===== END SUMMARY =====");
        }
    }
}
