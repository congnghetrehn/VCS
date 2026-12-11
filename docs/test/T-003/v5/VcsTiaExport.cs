// ============================================================================
// VcsTiaExport.cs -- T-003 Spike S3 "TIA Openness export" console, VERSION 4
// (V21 branch, docs/test/T-003-test-guide.md section 11.4).
//
// Exports the 10 sample objects of project VCS_S3_Openness_V21 (.ap21)
// Example run (paths on anh Tien's machine, updated 2026-12-11):
//   copy docs/test/T-003/v4/ to Z:\PLC\VCS-tests\VCS_S3_Export_Console\
//   .\VcsTiaExport.exe --project Z:\PLC\VCS-projects\VCS_S3_Openness_V21\VCS_S3_Openness_V21.ap21 --plc PLC_1 --out Z:\PLC\VCS-tests\VCS_S3_Export_V21
// The program itself takes --project / --out arguments; no path
// is hard-coded in the logic below.
// to SimaticML XML + manifest.json, read-only, via TIA Openness V21.
// Target: TIA Portal V21.0 base (21.0.0.0) + Openness assemblies
//   Siemens.Engineering.Base.dll + Siemens.Engineering.Step7.dll
//   File version 2100.0.121.1, in
//   C:\Program Files\Siemens\Automation\Portal V21\PublicAPI\V21\net48\
// .NET Framework 4.8, platform x64, C# 5 only -- the csc.exe on the
// Windows machine is the old C# 5 compiler; NO C# 6/7 syntax anywhere
// in this file (no ?. , no $"", no nameof, no pattern matching, no
// expression-bodied members, no out var, no exception filters).
//
// DESIGN (same approach as the T-002 v5 console): the program is FULLY
// LATE-BOUND via reflection. It never names a Siemens type directly in
// source (grep for "Siemens." finds only comments and string literals),
// so it compiles with only /reference: flags and loads the assemblies
// at run time with Assembly.LoadFile. Every Siemens member used is
// resolved by name at run time and logged with [BIND]; a missing
// REQUIRED member aborts with exit code 2 naming the exact member --
// that log line is the signal the binding assumption is wrong. Send
// the whole console output back plus the TIA Openness Function Manual
// and the binding will be fixed. Do NOT guess member names.
//
// API names used, and where they come from:
//   FROM THE SPEC / GUIDE (docs/specs/M5-plcsim-s7-simaticml-spec.md
//   section 8, docs/test/T-003-test-guide.md section 5/D2):
//     * TiaPortal (type), TiaPortal.GetProcesses(), Attach,
//       WithoutUserInterface (mode value), PlcBlock.Export(FileInfo,
//       ExportOptions), BlockGroup.Groups, PlcType, PlcTagTable,
//       ExportOptions, TypeIdentifier (MLFB concept).
//   VERIFY (needed to navigate the object model, NOT named in the spec
//   or guide -- each is marked VERIFY-T3X-nn below and in README.md;
//   the first run's [BIND] log will prove or disprove each one):
//     * VERIFY-T3X-01: TiaPortalMode enum type + constructor
//       TiaPortal(TiaPortalMode) + Projects.Open(FileInfo).
//       CONFIRMED by run 2026-12-11 11:20 (dry-run PASS, headless open OK).
//     * VERIFY-T3X-02 (CORRECTED 2026-12-11): TiaPortal.Projects,
//       Project.Devices, Device.Items, and the Name property.
//       Project.Devices are STATIONS: Device.Name is the STATION name
//       (run 2026-12-11 11:20 found "S7-1500/ET200MP station_1"),
//       NOT the PLC name. The PLC name ("PLC_1") is the Name of the
//       CPU DeviceItem inside the station (Device.Items). TIA names
//       the PLC software after the CPU's device item, not the station
//       (Openness CreateWithItem(typeId, cpuItemName, stationName)).
//       v2 finds the PLC by scanning Device.Items for Name == --plc.
//       v3 (2026-12-11): v2 scanned only ONE level of Device.Items --
//       the v2 run 2026-12-11 11:35 found only the rack ("Rail_0") at
//       that level. The CPU PLC_1 is a module plugged into the rack,
//       deeper in the tree via DeviceItem.Items. v3 walks the whole
//       hardware tree recursively (depth-first, max 10 levels,
//       cycle-guarded) and matches --plc at ANY depth. v5 takes the
//       software from the matched CPU item via GetService
//       (see VERIFY-T3X-03), not by searching the tree.
//     * VERIFY-T3X-03 (CORRECTED 2026-12-11): the PLC software object
//       is NOT found by hunting for a BlockGroup property on DeviceItems
//       -- the v3 run 2026-12-11 11:46 proved none exposes one (CPU
//       found at station/Rail_0/PLC_1, 9 tree nodes scanned, then FAIL).
//       The correct way (Siemens TIA Portal Openness API docs,
//       "Access software target", docs.tia.siemens.cloud):
//         SoftwareContainer sc = ((IEngineeringServiceProvider)deviceItem)
//           .GetService<SoftwareContainer>();
//         PlcSoftware software = sc.Software as PlcSoftware;
//       v5 resolves SoftwareContainer + PlcSoftware by full name from
//       the loaded assemblies and invokes GetService late-bound, with
//       a direct GetService<PlcSoftware> fallback. If BlockGroup on
//       the returned software does not bind, that is a NEW item
//       (T3X-03b) -- the export step fails loudly naming it.
//     * VERIFY-T3X-04: BlockGroup.Blocks (Groups is spec-named).
//       OB1 note (v5, run v4 11:55): TIA names the OB1 "Main"
//       (Number=1, .NET type OB). v5 matches OB1 by OB type + Number==1
//       (preferring a block named "Main" among OB candidates), fallback
//       Name=="Main". NOTE: Number==1 alone is NOT unique -- the v4
//       manifest shows FB_Motor (FB), FC_Calc (FC) and DB_Config
//       (GlobalDB) all have Number 1 -- so the OB type check is required.
//     * VERIFY-T3X-05: UDT container properties PlcTypes / PlcTypeGroup /
//       TypeGroup on the software object (tried in that order).
//       Tag-table container (CORRECTED 2026-12-11): property
//       "TagTableGroup" (PlcTagTableSystemGroup) on PlcSoftware; the
//       tables live in its "TagTables" composition. v4 tried
//       TagTables / PlcTagTables directly on the software object and
//       the v4 run 2026-12-11 11:55 proved both wrong (BOOT "no tag
//       table container found"). If TagTableGroup is missing, v5 logs
//       every PlcSoftware property name containing "Tag" then FAILS
//       with [BIND] instead of guessing another name.
//     * VERIFY-T3X-06: the Export(FileInfo, ExportOptions) method on
//       PlcType / PlcTagTable objects (spec section 8.2 names Export
//       for blocks; v5 assumes the same method exports UDTs and tag
//       tables and fails loudly if it does not exist on those types).
//     * VERIFY-T3X-07: online detection via a boolean IsOnline property
//       on the software object, then on the device. If no such property
//       exists, v5 WARNS and proceeds; an online TIA will then fail the
//       exports and the log will show it.
//     * VERIFY-T3X-08: block metadata properties Name / Number /
//       ProgrammingLanguage (names taken from the XML attributes in
//       guide section 6/E2, not confirmed as .NET API members);
//       hardware properties Type / TypeIdentifier / FirmwareVersion;
//       [STAThread] on Main (Openness is COM-based; STA is the
//       conservative apartment choice -- confirm against the manual).
//     * VERIFY-T3X-09: registry value name "Path" under the Openness
//       key named in guide section 11.1. The registry is only a
//       fallback; the primary path is the confirmed install folder.
//     * VERIFY-T3X-10: ExportOptions is constructed with a parameterless
//       constructor (v5 resolves the options type from the Export
//       method signature itself; if it needs arguments, v5 fails loudly).
//
// What it does (guide section 5/D2, spec section 8.2):
//   * --dry-run first: Windows group "Siemens TIA Openness", DLLs exist
//     + FileVersion, assembly loads, TiaPortal binds, TIA processes,
//     project file exists. No project is opened.
//   * Attach to the running TIA if exactly one TIA process runs AND it
//     has our project open; otherwise open the project headless
//     (WithoutUserInterface), never Save, close when done. If TIA runs
//     with a different project (or several TIA processes run), v5 FAILS
//     with a clear message instead of guessing.
//   * Read-only, absolutely: no Save / Import / Download / Compile.
//     TIA online (if detectable, VERIFY-T3X-07) -> stop at once with
//     TIA-E010. A know-how protected or otherwise unexportable object
//     -> skip + manifest skipped[] (TIA-W010), never bypass protection.
//     v5 does NOT pre-detect protection (no verified member name for
//     it); it relies on Export throwing, which is exactly what the
//     optional E9 test (FB_Protected) exercises.
//   * Export the 10 objects, write manifest.json (spec section 8.3),
//     print one [PASS]/[FAIL] line per object and a summary; exit 0
//     only if all 10 files were exported.
//
// Build (on the Windows machine, no .NET SDK needed):  build.bat
//   (csc.exe shipped with .NET Framework 4.8.1; /reference: to the two
//   Siemens DLLs -- csc never copies referenced assemblies, so this is
//   Copy Local: False by construction; no Siemens DLL is ever copied
//   into the repo or next to the exe by this build.)
//
// Ground truth: D1 answers measured on the user's machine 2026-12-10
// (guide section 11.6): TIA V21.0 base, Base.dll 1,469 KB +
// Step7.dll 495 KB, File version 2100.0.121.1 both, no SimaticML .xsd
// found, account in group "Siemens TIA Openness", dotnet --list-sdks
// empty (no .NET SDK -- build with csc.exe).
//
// STATUS: v5 -- fixes the two gaps of the v4 run 2026-12-11 11:55
// (8/10 files, T3X-03 CONFIRMED: GetService<SoftwareContainer> in the
// Base assembly -> .Software = PlcSoftware; 8 SimaticML V21 files,
// sha256 matches manifest 8/8): (1) OB1 -- TIA names it "Main"
// (Number=1, type OB); v5 matches OB1 by OB type + Number==1,
// fallback Name=="Main" (see VERIFY-T3X-04 note; Number==1 alone is
// ambiguous -- FB_Motor, FC_Calc and DB_Config are all Number 1).
// (2) Tags_Default -- v4 tried the wrong property names; v5 uses
// TagTableGroup on PlcSoftware (see VERIFY-T3X-05).
// v1 runs 2026-12-11 on the Windows machine: run 1 FAIL (group token),
// run 2 FAIL (Attach OK, T3X-02 Path unreadable), run 3 FAIL 0/10
// (dry-run PASS, headless open OK, T3X-01 CONFIRMED) -- v1 looked for
// a Device named PLC_1, but Devices[].Name is the STATION name
// ("S7-1500/ET200MP station_1"); PLC_1 is the CPU DeviceItem inside
// it. v2 run 11:35 FAIL 0/10 (only the rack Rail_0 at one level of
// Device.Items); v3 run 11:46 FAIL 0/10 (CPU found at depth 2, then
// the BlockGroup scan found nothing). v4 run 11:55: 8/10 (see above).
// v5 is NOT COMPILED / NOT RUN anywhere yet (no csc.exe on the Linux
// VM). Send back the whole console output (ket-qua-s3-v21.txt) +
// manifest.json + the 10 .xml.
// ============================================================================

using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using Microsoft.Win32;

namespace VcsTiaExport
{
    internal static class Program
    {
        // ---- Fixed T-003 parameters ---------------------------------------
        private const string ExporterVersion = "1.4.0";
        private const string TiaVersion = "V21";
        private const string ExpectedDllFileVersion = "2100.0.121.1";
        private const string BaseDllFileName = "Siemens.Engineering.Base.dll";
        private const string Step7DllFileName = "Siemens.Engineering.Step7.dll";
        private const string DefaultPublicApiDir =
            @"C:\Program Files\Siemens\Automation\Portal V21\PublicAPI\V21\net48";
        // Registry key named in guide section 11.1 (the VALUE name "Path"
        // is VERIFY-T3X-09 -- the guide names the key only).
        private const string OpennessRegistryKeyPath =
            @"SOFTWARE\Siemens\Automation\Openness\21.0\PublicAPI\21.0.0.0\net48";
        private const string OpennessGroupName = "Siemens TIA Openness";

        // ---- CLI state ------------------------------------------------------
        private static string _projectPath;
        private static string _projectFullPath;
        private static string _plcName = "PLC_1";
        private static string _outDir;
        private static bool _dryRun;

        // ---- Run state ------------------------------------------------------
        private static int _fails;
        private static int _warns;
        private static bool _bootstrapFailed;
        private static bool _completed;
        private static bool _exportStarted;
        private static string _publicApiDir;
        private static string _baseDllPath;
        private static string _step7DllPath;
        private static readonly List<ManifestFile> _exported = new List<ManifestFile>();
        private static readonly List<ManifestSkipped> _skipped = new List<ManifestSkipped>();
        private static readonly List<string> _warnings = new List<string>();

        // ---- Reflection-bound Siemens members ------------------------------
        private static Assembly _asmBase;
        private static Assembly _asmStep7;
        private static Type _tiaPortalType;       // TiaPortal (spec 8.2)
        private static Type _tiaPortalModeType;   // TiaPortalMode (VERIFY-T3X-01)
        private static object _withoutUiMode;     // TiaPortalMode.WithoutUserInterface (spec 8.2)
        private static MethodInfo _miGetProcesses; // TiaPortal.GetProcesses() (spec 8.2)

        private static object _tiaPortal;         // attached or opened TiaPortal
        private static bool _openedByUs;          // true: we opened headless, we close it
        private static object _project;           // Project object
        private static object _device;            // Station Device object containing the PLC CPU item (v2, v3)
        private static object _plcItem;           // CPU DeviceItem named --plc (v2 fix, VERIFY-T3X-02)
        private static string _plcItemPath;       // full tree path of _plcItem (v3, VERIFY-T3X-02)
        private static object _software;          // PLC software object (VERIFY-T3X-03)
        private static List<object> _allBlocks;   // blocks found by recursive traversal
        private static string _notFoundDetail;  // set by FindBlock/FindTagTable when
        // the wanted object is absent, so ExportOne can record WHY in the
        // manifest skipped[] reason (v5; cleared at the start of ExportOne)
        private static readonly Dictionary<Type, MethodInfo> _exportMethods =
            new Dictionary<Type, MethodInfo>();

        // ==================================================================
        // Entry point
        // ==================================================================
        [STAThread] // VERIFY-T3X-08: Openness is COM-based; STA is the
        // conservative apartment choice. Confirm against the Function Manual.
        private static int Main(string[] args)
        {
            Log("INFO", "VcsTiaExport v5 -- T-003 Spike S3 exporter, TIA V21 "
                + "(exporterVersion " + ExporterVersion + ", tiaVersion " + TiaVersion + ")");
            Log("INFO", "started (local time): " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"));
            Log("INFO", "process: " + (Environment.Is64BitProcess ? "x64" : "x86")
                + ", CLR: " + Environment.Version + ", OS: " + Environment.OSVersion);
            if (!Environment.Is64BitProcess)
            {
                Fail("BOOT", "not a 64-bit process -- rebuild with /platform:x64 "
                    + "and run the x64 exe.");
                _bootstrapFailed = true;
                PrintSummary();
                return 2;
            }

            if (!ParseArgs(args))
            {
                PrintUsage();
                return 2;
            }
            if (_dryRun)
            {
                Log("INFO", "mode: --dry-run (environment checks only; no project is opened).");
            }
            Log("INFO", "project: " + _projectFullPath);
            Log("INFO", "plc: \"" + _plcName + "\"");
            Log("INFO", "out: " + _outDir);

            try
            {
                _publicApiDir = ResolvePublicApiDir();
                _baseDllPath = Path.Combine(_publicApiDir, BaseDllFileName);
                _step7DllPath = Path.Combine(_publicApiDir, Step7DllFileName);
                CheckDlls();
                if (_dryRun)
                {
                    DryRunChecks();
                    _completed = true;
                }
                else
                {
                    LoadAssemblies();
                    BindCore();
                    AttachOrOpen();
                    FindPlcAndSoftware();
                    CheckOnline();
                    ExportAll();
                    _completed = true;
                }
            }
            catch (BootstrapException ex)
            {
                Fail("BOOT", ex.Message);
                _bootstrapFailed = true;
            }
            catch (AbortRunException ex)
            {
                Fail("ABORT", ex.Message);
            }
            catch (Exception ex)
            {
                Fail("UNHANDLED", DescribeException(ex));
            }
            finally
            {
                CleanupPortal();
            }

            // The manifest is written whenever the export phase started
            // (even with skips, even if a binding failure aborted it
            // mid-way), so the user can always send it back with the log.
            if (!_dryRun && (_completed || _exportStarted))
            {
                try { WriteManifest(); }
                catch (Exception ex)
                {
                    Fail("MANIFEST", "could not write manifest.json: " + DescribeException(ex));
                }
            }

            PrintSummary();
            if (_bootstrapFailed) return 2;
            if (_dryRun) return (_fails == 0 && _completed) ? 0 : 1;
            return (_fails == 0 && _completed && _exported.Count == 10) ? 0 : 1;
        }

        private static void PrintUsage()
        {
            Console.WriteLine("usage: VcsTiaExport.exe --project <file.ap21> --plc <name> --out <dir> [--dry-run]");
            Console.WriteLine("  --project  full path to the TIA V21 project (.ap21)");
            Console.WriteLine("  --plc      PLC CPU DeviceItem name in the project (default: PLC_1)");
            Console.WriteLine("  --out      output folder for the 10 SimaticML .xml files + manifest.json");
            Console.WriteLine("  --dry-run  check the environment only (group, DLLs, TIA processes,");
            Console.WriteLine("             project file); do not open or attach to TIA");
            Console.WriteLine("  --help     print this usage");
            Console.WriteLine("Exit codes: 0 = all 10 files exported (or dry-run checks passed),");
            Console.WriteLine("  1 = run failed or incomplete (< 10 files), 2 = usage/bootstrap error.");
        }

        private static bool ParseArgs(string[] args)
        {
            if (args == null) return false;
            for (int i = 0; i < args.Length; i++)
            {
                string a = args[i];
                if (a == "--help" || a == "-h" || a == "/?")
                {
                    PrintUsage();
                    Environment.Exit(0);
                    return false; // unreachable, keeps the compiler quiet
                }
                else if (a == "--dry-run")
                {
                    _dryRun = true;
                }
                else if (a == "--project" || a == "--plc" || a == "--out")
                {
                    if (i + 1 >= args.Length || string.IsNullOrEmpty(args[i + 1]))
                    {
                        Console.WriteLine("[FAIL] USAGE option " + a + " needs a value.");
                        return false;
                    }
                    i++;
                    if (a == "--project") _projectPath = args[i];
                    else if (a == "--plc") _plcName = args[i];
                    else _outDir = args[i];
                }
                else
                {
                    Console.WriteLine("[FAIL] USAGE unknown argument: " + a);
                    return false;
                }
            }
            if (string.IsNullOrEmpty(_projectPath) || string.IsNullOrEmpty(_outDir))
            {
                Console.WriteLine("[FAIL] USAGE --project and --out are required.");
                return false;
            }
            if (string.IsNullOrEmpty(_plcName))
            {
                Console.WriteLine("[FAIL] USAGE --plc must not be empty.");
                return false;
            }
            try { _projectFullPath = Path.GetFullPath(_projectPath); }
            catch (Exception ex)
            {
                Console.WriteLine("[FAIL] USAGE bad --project path: " + ex.Message);
                return false;
            }
            if (!_projectFullPath.EndsWith(".ap21", StringComparison.OrdinalIgnoreCase))
            {
                Warn("USAGE", "project file does not end with .ap21 (" + _projectFullPath
                    + ") -- continuing; TIA will fail loudly if the file is not a V21 project.");
            }
            try { _outDir = Path.GetFullPath(_outDir); }
            catch (Exception ex)
            {
                Console.WriteLine("[FAIL] USAGE bad --out path: " + ex.Message);
                return false;
            }
            return true;
        }

        // ==================================================================
        // Logging ([PASS]/[FAIL]/[WARN]/[INFO]/[BIND]/[DRY] lines, console only)
        // ==================================================================
        private static void Log(string kind, string text)
        {
            Console.WriteLine("[" + kind + "] " + text);
        }

        private static void Pass(string id, string detail) { Log("PASS", id + " " + detail); }
        private static void Fail(string id, string detail) { _fails++; Log("FAIL", id + " " + detail); }

        private static void Warn(string id, string detail)
        {
            _warns++;
            _warnings.Add(id + ": " + detail);
            Log("WARN", id + " " + detail);
        }

        private static void Info(string id, string detail) { Log("INFO", id + " " + detail); }

        private static string DescribeException(Exception ex)
        {
            Exception inner = ex;
            while (inner is TargetInvocationException && inner.InnerException != null)
                inner = inner.InnerException;
            string s = inner.GetType().FullName + ": " + inner.Message;
            foreach (string prop in new[] { "RuntimeErrorCode", "ErrorCode" })
            {
                try
                {
                    PropertyInfo p = inner.GetType().GetProperty(prop);
                    if (p != null) s += " [" + prop + "=" + p.GetValue(inner, null) + "]";
                }
                catch { /* ignore: best effort only */ }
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

        private static void PrintSummary()
        {
            Log("INFO", "--- summary ---");
            Log("INFO", "exported: " + _exported.Count + " / 10 file(s)");
            Log("INFO", "skipped: " + _skipped.Count + " object(s)");
            foreach (ManifestSkipped s in _skipped)
                Log("INFO", "  skipped: " + s.Name + " -- " + s.Reason);
            Log("INFO", "warnings: " + _warns + ", failures: " + _fails);
            if (_dryRun)
            {
                Log("INFO", "overall: " + ((_fails == 0 && _completed) ? "PASS" : "FAIL")
                    + " (dry-run)");
            }
            else
            {
                Log("INFO", "overall: " + ((_fails == 0 && _completed && _exported.Count == 10) ? "PASS" : "FAIL")
                    + " (" + _exported.Count + "/10 files, " + _fails + " failure(s), "
                    + _warns + " warning(s))");
            }
        }

        // ==================================================================
        // Reflection helpers (all Siemens access goes through these)
        // ==================================================================
        private static Type FindTypeBySimpleName(Assembly asm, string simpleName)
        {
            Type found = null;
            int matches = 0;
            Type[] types = null;
            try { types = asm.GetTypes(); }
            catch (ReflectionTypeLoadException ex) { types = ex.Types; }
            if (types == null) return null;
            foreach (Type t in types)
            {
                if (t == null) continue;
                if (t.Name == simpleName)
                {
                    matches++;
                    if (found == null) found = t;
                }
            }
            if (matches > 1)
                Warn("BIND", "type name '" + simpleName + "' is ambiguous in "
                    + asm.GetName().Name + " (" + matches + " matches); using "
                    + found.FullName + ".");
            return found;
        }

        private static Type FindTypeAcrossAssemblies(string simpleName)
        {
            Type t = null;
            if (_asmBase != null) t = FindTypeBySimpleName(_asmBase, simpleName);
            if (t != null) return t;
            if (_asmStep7 != null) t = FindTypeBySimpleName(_asmStep7, simpleName);
            return t;
        }

        private static MethodInfo TryStaticMethod(Type type, string name, params Type[] args)
        {
            if (type == null) return null;
            try { return type.GetMethod(name, args); } catch { return null; }
        }

        private static MethodInfo NeedStaticMethod(Type type, string name, params Type[] args)
        {
            MethodInfo m = TryStaticMethod(type, name, args);
            if (m == null)
                throw new BootstrapException("static method not found: "
                    + (type == null ? "?" : type.FullName) + "." + name
                    + "(" + JoinTypeNames(args) + ")");
            Log("BIND", DescribeMethod(m));
            return m;
        }

        private static MethodInfo TryMethod(Type type, string name, params Type[] args)
        {
            if (type == null) return null;
            try { return type.GetMethod(name, args); } catch { return null; }
        }

        private static PropertyInfo TryProperty(Type type, string name)
        {
            if (type == null) return null;
            try { return type.GetProperty(name); } catch { return null; }
        }

        private static bool TryGetPropertyValue(object obj, string name, out object value)
        {
            value = null;
            if (obj == null) return false;
            try
            {
                PropertyInfo p = obj.GetType().GetProperty(name);
                if (p == null) return false;
                value = p.GetValue(obj, null);
                return true;
            }
            catch { return false; }
        }

        private static object NeedPropertyValue(object obj, string name, string what)
        {
            object value;
            if (!TryGetPropertyValue(obj, name, out value))
                throw new BootstrapException("property not found or unreadable: "
                    + obj.GetType().FullName + "." + name + " (" + what + ")");
            return value;
        }

        private static string TryGetStringProperty(object obj, string name)
        {
            object value;
            if (!TryGetPropertyValue(obj, name, out value)) return null;
            return value as string;
        }

        private static bool? TryReadBoolProperty(object obj, string name)
        {
            object value;
            if (!TryGetPropertyValue(obj, name, out value)) return null;
            if (value is bool) return (bool)value;
            return null;
        }

        private static object InvokeUnwrap(MethodInfo m, object target, params object[] args)
        {
            try { return m.Invoke(target, args); }
            catch (TargetInvocationException tie) { throw tie.InnerException ?? tie; }
        }

        private static string JoinTypeNames(Type[] types)
        {
            var names = new List<string>();
            foreach (Type t in types) names.Add(t == null ? "?" : t.Name);
            return string.Join(", ", names.ToArray());
        }

        private static string DescribeMethod(MethodInfo m)
        {
            ParameterInfo[] ps = m.GetParameters();
            var types = new Type[ps.Length];
            for (int i = 0; i < ps.Length; i++) types[i] = ps[i].ParameterType;
            return "method " + m.DeclaringType.FullName + "." + m.Name + "("
                + JoinTypeNames(types) + ") -> " + m.ReturnType.Name;
        }

        private static List<object> EnumerateObjects(object collection)
        {
            var list = new List<object>();
            if (collection == null) return list;
            if (collection is string) return list;
            IEnumerable enumerable = collection as IEnumerable;
            if (enumerable == null) return list;
            foreach (object element in enumerable)
            {
                if (element != null) list.Add(element);
            }
            return list;
        }

        // ==================================================================
        // DLL resolution + loading + core binding
        // ==================================================================
        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern bool SetDllDirectory(string lpPathName);

        private static string ResolvePublicApiDir()
        {
            string env = Environment.GetEnvironmentVariable("TIA_PUBLICAPI_DIR");
            if (!string.IsNullOrEmpty(env) && File.Exists(Path.Combine(env, BaseDllFileName)))
            {
                Info("BOOT", "PublicAPI dir from TIA_PUBLICAPI_DIR: " + env);
                return env;
            }
            if (File.Exists(Path.Combine(DefaultPublicApiDir, BaseDllFileName)))
            {
                Info("BOOT", "PublicAPI dir (confirmed install folder): " + DefaultPublicApiDir);
                return DefaultPublicApiDir;
            }
            // Fallback only: registry key named in guide section 11.1.
            // VERIFY-T3X-09: the value name "Path" is NOT in the guide.
            try
            {
                using (RegistryKey key = Registry.LocalMachine.OpenSubKey(OpennessRegistryKeyPath))
                {
                    if (key != null)
                    {
                        object v = key.GetValue("Path");
                        string s = v as string;
                        if (!string.IsNullOrEmpty(s) && File.Exists(Path.Combine(s, BaseDllFileName)))
                        {
                            Info("BOOT", "PublicAPI dir from registry: " + s
                                + " (VERIFY-T3X-09: value name 'Path' is not in the guide)");
                            return s;
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Warn("BOOT", "registry read failed (" + ex.Message + "); using default path.");
            }
            return DefaultPublicApiDir;
        }

        private static void CheckDlls()
        {
            if (!File.Exists(_baseDllPath))
            {
                Fail("BOOT", "Openness DLL not found: " + _baseDllPath);
                throw new BootstrapException("missing " + BaseDllFileName
                    + " at " + _publicApiDir + " -- is TIA Portal V21 installed?");
            }
            if (!File.Exists(_step7DllPath))
            {
                Fail("BOOT", "Openness DLL not found: " + _step7DllPath);
                throw new BootstrapException("missing " + Step7DllFileName
                    + " at " + _publicApiDir + " -- is TIA Portal V21 installed?");
            }
            CheckOneDllVersion(_baseDllPath, BaseDllFileName);
            CheckOneDllVersion(_step7DllPath, Step7DllFileName);
        }

        private static void CheckOneDllVersion(string path, string fileName)
        {
            try
            {
                FileVersionInfo info = FileVersionInfo.GetVersionInfo(path);
                string v = info.FileVersion;
                Log("INFO", fileName + " FileVersion: " + v + " (expected " + ExpectedDllFileVersion + ")");
                if (v != ExpectedDllFileVersion)
                {
                    Warn("BOOT", fileName + " FileVersion is " + v + ", expected "
                        + ExpectedDllFileVersion + " (TIA V21.0 base) -- continuing; "
                        + "the DLL is still V21 Openness, but record the version in the log.");
                }
            }
            catch (Exception ex)
            {
                Warn("BOOT", "cannot read FileVersion of " + fileName + ": " + ex.Message);
            }
        }

        private static void LoadAssemblies()
        {
            string dir = Path.GetDirectoryName(_baseDllPath);
            try { SetDllDirectory(dir); Info("BOOT", "SetDllDirectory(" + dir + ") ok."); }
            catch (Exception ex) { Warn("BOOT", "SetDllDirectory failed (" + ex.Message + ")."); }
            try
            {
                _asmBase = Assembly.LoadFile(_baseDllPath);
                Log("BIND", "assembly: " + _asmBase.GetName().FullName);
            }
            catch (Exception ex)
            {
                throw new BootstrapException("cannot load " + BaseDllFileName + ": " + DescribeException(ex));
            }
            try
            {
                _asmStep7 = Assembly.LoadFile(_step7DllPath);
                Log("BIND", "assembly: " + _asmStep7.GetName().FullName);
            }
            catch (Exception ex)
            {
                Warn("BIND", "Assembly.LoadFile failed for " + Step7DllFileName + " ("
                    + DescribeException(ex) + "); continuing -- Base.dll may resolve it "
                    + "via SetDllDirectory. If binding fails below, this is the first suspect.");
                _asmStep7 = null;
            }
        }

        private static void BindCore()
        {
            Log("BIND", "--- core binding ---");
            _tiaPortalType = FindTypeAcrossAssemblies("TiaPortal");
            if (_tiaPortalType == null)
                throw new BootstrapException("type not found: TiaPortal "
                    + "(spec section 8.2; searched " + BaseDllFileName + " and "
                    + Step7DllFileName + " by simple name)");
            Log("BIND", "type " + _tiaPortalType.FullName);

            // VERIFY-T3X-01: the enum type + constructor are not named in
            // the spec; only the mode VALUE WithoutUserInterface is.
            _tiaPortalModeType = FindTypeAcrossAssemblies("TiaPortalMode");
            if (_tiaPortalModeType == null || !_tiaPortalModeType.IsEnum)
                throw new BootstrapException("enum type not found: TiaPortalMode "
                    + "(VERIFY-T3X-01; needed to open a project headless)");
            Log("BIND", "enum " + _tiaPortalModeType.FullName);
            try
            {
                _withoutUiMode = Enum.Parse(_tiaPortalModeType, "WithoutUserInterface");
                Log("BIND", "enum TiaPortalMode.WithoutUserInterface = "
                    + Convert.ToInt32(_withoutUiMode));
            }
            catch (Exception ex)
            {
                throw new BootstrapException("enum value not found: "
                    + "TiaPortalMode.WithoutUserInterface (" + ex.Message + ")");
            }

            _miGetProcesses = NeedStaticMethod(_tiaPortalType, "GetProcesses", Type.EmptyTypes);
            Log("BIND", "--- core binding ok ---");
        }

        // ==================================================================
        // Environment checks (--dry-run)
        // ==================================================================
        private static bool? CheckOpennessGroup(out string userName)
        {
            userName = "?";
            try
            {
                WindowsIdentity ident = WindowsIdentity.GetCurrent();
                if (ident != null) userName = ident.Name;
                WindowsPrincipal principal = new WindowsPrincipal(ident);
                return principal.IsInRole(OpennessGroupName);
            }
            catch (Exception ex)
            {
                Warn("DRY", "group check threw (" + ex.Message + "); treating as inconclusive.");
                return null;
            }
        }

        private static void DryRunChecks()
        {
            Log("DRY", "--- dry-run environment checks ---");
            string userName;
            bool? inGroup = CheckOpennessGroup(out userName);
            Log("DRY", "current user: " + userName);
            if (inGroup == true)
            {
                Log("DRY", "PASS group: user is in \"" + OpennessGroupName + "\".");
            }
            else if (inGroup == false)
            {
                Fail("DRY", "user is NOT in group \"" + OpennessGroupName + "\" "
                    + "(or the token does not carry it). Add the account to the group "
                    + "in lusrmgr.msc and LOG OFF / LOG ON Windows, then re-run. "
                    + "Openness calls will fail with access denied until then.");
                return;
            }
            else
            {
                Warn("DRY", "group membership could not be determined; continuing -- "
                    + "the Openness call itself is the real test.");
            }

            Log("DRY", "PASS dll: " + BaseDllFileName + " + " + Step7DllFileName
                + " present in " + _publicApiDir + ".");

            LoadAssemblies();
            BindCore();

            List<object> processes = ListTiaProcesses();
            Log("DRY", "TIA processes running: " + processes.Count
                + (processes.Count == 0 ? " (exporter will open the project headless)"
                    : processes.Count == 1 ? " (exporter will try to attach)"
                    : " (v5 cannot choose between several TIA processes -- see README)"));
            if (processes.Count > 1)
                Warn("DRY", "more than one TIA process is running; the real run will "
                    + "FAIL rather than attach to the wrong one. Leave only one TIA running.");

            if (!File.Exists(_projectFullPath))
            {
                Fail("DRY", "project file not found: " + _projectFullPath);
                return;
            }
            Log("DRY", "PASS project: file exists: " + _projectFullPath + ".");
            Log("DRY", "--- dry-run done ---");
        }

        private static List<object> ListTiaProcesses()
        {
            object raw = InvokeUnwrap(_miGetProcesses, null);
            List<object> processes = EnumerateObjects(raw);
            foreach (object p in processes)
            {
                Info("DRY", "TIA process object: " + p.GetType().FullName);
            }
            return processes;
        }

        // ==================================================================
        // Attach to a running TIA, or open the project headless
        // ==================================================================
        private static void AttachOrOpen()
        {
            List<object> processes = ListTiaProcesses();
            Info("ATTACH", "TIA processes running: " + processes.Count + ".");
            if (processes.Count == 0)
            {
                OpenHeadless();
                return;
            }
            if (processes.Count > 1)
            {
                Abort("ATTACH", processes.Count + " TIA processes are running; v5 cannot "
                    + "choose which one to attach to. Leave only one TIA running "
                    + "(or close TIA so the exporter opens the project headless), "
                    + "then re-run.");
                return;
            }
            object process = processes[0];
            Info("ATTACH", "attaching to the running TIA (" + process.GetType().FullName + ")...");
            MethodInfo attach = TryMethod(process.GetType(), "Attach", Type.EmptyTypes);
            if (attach == null)
                throw new BootstrapException("method not found: Attach() on "
                    + process.GetType().FullName + " (spec section 8.2)");
            Log("BIND", DescribeMethod(attach));
            try
            {
                _tiaPortal = InvokeUnwrap(attach, process);
            }
            catch (Exception ex)
            {
                Abort("ATTACH", "Attach() failed: " + DescribeException(ex));
                return;
            }
            if (_tiaPortal == null) Abort("ATTACH", "Attach() returned null.");
            _openedByUs = false;
            Info("ATTACH", "attached; not closing TIA afterwards (spec section 8.2).");
            FindProjectInAttachedPortal();
        }

        private static void OpenHeadless()
        {
            // VERIFY-T3X-01: constructor shape + Projects.Open are not in
            // the spec; only the WithoutUserInterface value is.
            ConstructorInfo ctor = _tiaPortalType.GetConstructor(new Type[] { _tiaPortalModeType });
            if (ctor == null)
                throw new BootstrapException("constructor not found: TiaPortal(TiaPortalMode) "
                    + "(VERIFY-T3X-01)");
            Log("BIND", "constructor TiaPortal(TiaPortalMode)");
            Info("OPEN", "opening project headless (WithoutUserInterface): " + _projectFullPath);
            try
            {
                _tiaPortal = ctor.Invoke(new object[] { _withoutUiMode });
            }
            catch (Exception ex)
            {
                Abort("OPEN", "new TiaPortal(WithoutUserInterface) failed: " + DescribeException(ex));
                return;
            }
            if (_tiaPortal == null) Abort("OPEN", "new TiaPortal(WithoutUserInterface) returned null.");
            _openedByUs = true;

            object projects = NeedPropertyValue(_tiaPortal, "Projects", "VERIFY-T3X-01/02");
            MethodInfo open = TryMethod(projects.GetType(), "Open", new Type[] { typeof(FileInfo) });
            if (open == null)
                throw new BootstrapException("method not found: Projects.Open(FileInfo) on "
                    + projects.GetType().FullName + " (VERIFY-T3X-01)");
            Log("BIND", DescribeMethod(open));
            try
            {
                _project = InvokeUnwrap(open, projects, new FileInfo(_projectFullPath));
            }
            catch (Exception ex)
            {
                Abort("OPEN", "Projects.Open failed: " + DescribeException(ex)
                    + " -- hint: is the project already open in another TIA, or locked?");
                return;
            }
            if (_project == null) Abort("OPEN", "Projects.Open returned null.");
            Info("OPEN", "project opened headless; it will be closed WITHOUT saving when done.");
        }

        private static void FindProjectInAttachedPortal()
        {
            object projects = NeedPropertyValue(_tiaPortal, "Projects", "VERIFY-T3X-01/02");
            List<object> openProjects = EnumerateObjects(projects);
            Info("ATTACH", "open projects in the running TIA: " + openProjects.Count + ".");
            bool pathReadable = false;
            foreach (object p in openProjects)
            {
                string path = TryGetStringProperty(p, "Path");
                if (path != null)
                {
                    pathReadable = true;
                    Info("ATTACH", "open project: " + path);
                    try
                    {
                        if (string.Equals(Path.GetFullPath(path), _projectFullPath,
                            StringComparison.OrdinalIgnoreCase))
                        {
                            _project = p;
                            Info("ATTACH", "found our project in the running TIA.");
                            return;
                        }
                    }
                    catch { /* path compare failed; keep looking */ }
                }
            }
            if (!pathReadable)
                throw new BootstrapException("cannot read the Path of the open projects "
                    + "(VERIFY-T3X-02) -- cannot verify the running TIA has our project "
                    + "open. Close TIA and re-run so the exporter opens the project headless.");
            Abort("ATTACH", "the running TIA does not have our project open ("
                + _projectFullPath + "). Open the project in TIA and re-run, or close "
                + "TIA so the exporter opens it headless.");
        }

        private static void CleanupPortal()
        {
            if (_tiaPortal == null) return;
            if (!_openedByUs)
            {
                Info("CLEANUP", "attached to a running TIA -- leaving it open (spec section 8.2).");
                _tiaPortal = null;
                return;
            }
            // We opened it headless: close it WITHOUT saving. Never call
            // Save -- there is no Save call anywhere in this program.
            IDisposable disposable = _tiaPortal as IDisposable;
            if (disposable != null)
            {
                try
                {
                    disposable.Dispose();
                    Info("CLEANUP", "headless TiaPortal closed (no save).");
                }
                catch (Exception ex)
                {
                    Warn("CLEANUP", "Dispose of the headless TiaPortal failed: " + DescribeException(ex));
                }
            }
            else
            {
                Warn("CLEANUP", "headless TiaPortal object is not IDisposable; "
                    + "cannot close it explicitly -- the process should exit with the console. "
                    + "Check Task Manager for a leftover TIA process if the project stays locked.");
            }
            _tiaPortal = null;
        }

        // ==================================================================
        // Find the PLC device + software object + online check
        // ==================================================================
        // One node of the hardware tree: a station Device or a DeviceItem
        // at any depth. Path is the '/'-joined names from the station
        // down, e.g. S7-1500/ET200MP station_1/Rail_0/PLC_1 -- used only
        // for logging and for the duplicate-name error, never for
        // matching (matching is always by Name == --plc).
        private sealed class TreeNode
        {
            public object Obj;
            public string Name;
            public string TypeName;
            public int Depth;
            public string Path;

            public TreeNode(object obj, string name, string typeName, int depth, string path)
            {
                Obj = obj;
                Name = name;
                TypeName = typeName;
                Depth = depth;
                Path = path;
            }
        }

        private const int MaxTreeDepth = 10;

        // Depth-first walk of a hardware tree: the root object, then its
        // Items, then each child's Items, recursively. A node with no
        // Items property is a leaf (silent); a node whose Items property
        // exists but cannot be read is logged and treated as a leaf.
        // visited is compared by reference identity (COM objects may
        // override Equals) -- an object seen twice is logged once and
        // not descended into again, so a cycle cannot loop forever.
        private static void CollectTreeNodes(object obj, string name, int depth, string path,
            List<TreeNode> nodes, List<object> visited)
        {
            foreach (object seen in visited)
            {
                if (object.ReferenceEquals(seen, obj))
                {
                    Warn("PLC", "hardware tree: object already visited at \"" + path
                        + "\" (" + obj.GetType().FullName + ") -- skipping to avoid a cycle.");
                    return;
                }
            }
            visited.Add(obj);
            nodes.Add(new TreeNode(obj, name, obj.GetType().FullName, depth, path));
            if (depth >= MaxTreeDepth)
            {
                Warn("PLC", "hardware tree: depth limit " + MaxTreeDepth + " reached at \""
                    + path + "\" -- not descending further (VERIFY-T3X-02).");
                return;
            }
            if (TryProperty(obj.GetType(), "Items") == null) return;
            object items = null;
            if (!TryGetPropertyValue(obj, "Items", out items) || items == null)
            {
                Warn("PLC", "hardware tree: \"" + path + "\" has an Items property that "
                    + "could not be read (VERIFY-T3X-02) -- treated as a leaf.");
                return;
            }
            List<object> children = EnumerateObjects(items);
            foreach (object child in children)
            {
                string childName = TryGetStringProperty(child, "Name") ?? "<no Name>";
                CollectTreeNodes(child, childName, depth + 1, path + "/" + childName, nodes, visited);
            }
        }

        private static void FindPlcAndSoftware()
        {
            // v3 fix (VERIFY-T3X-02, refined 2026-12-11): v2 scanned only
            // ONE level of Device.Items. The v2 run 2026-12-11 11:35 proved
            // that level holds only the rack:
            //   [PLC] station: "S7-1500/ET200MP station_1" (...DeviceImpl).
            //   [PLC]   item: "Rail_0" (...DeviceItemImpl).
            //   [FAIL] ABORT PLC No station contains a CPU DeviceItem named "PLC_1".
            // The CPU PLC_1 is a module PLUGGED INTO the rack, i.e. deeper
            // in the tree via DeviceItem.Items (rack -> slot/module -> CPU
            // -> interface...). The Openness docs confirm the rack is the
            // container modules plug into (CanPlugNew/PlugNew on a
            // DeviceItem rack). So v3 walks the whole hardware tree
            // recursively (depth-first, max 10 levels, cycle-guarded) and
            // matches --plc at ANY depth. Never guess: several matches ->
            // FAIL naming each station + full path; no match -> FAIL with
            // the whole tree.
            object devices = NeedPropertyValue(_project, "Devices", "VERIFY-T3X-02");
            List<object> deviceList = EnumerateObjects(devices);
            var matchStations = new List<object>();
            var matchItems = new List<object>();
            var matchPaths = new List<string>();
            var treeLines = new List<string>();
            bool anyItemsReadable = false;
            foreach (object d in deviceList)
            {
                string deviceName = TryGetStringProperty(d, "Name");
                string deviceLabel = deviceName ?? "<no Name>";
                var nodes = new List<TreeNode>();
                var visited = new List<object>();
                CollectTreeNodes(d, deviceLabel, 0, deviceLabel, nodes, visited);
                if (nodes.Count > 1) anyItemsReadable = true;
                foreach (TreeNode n in nodes)
                {
                    string indent = new string(' ', n.Depth * 2);
                    string kind = n.Depth == 0 ? "station" : "item";
                    Log("PLC", indent + kind + ": \"" + n.Name + "\" (" + n.TypeName + ").");
                    treeLines.Add(indent + kind + " \"" + n.Name + "\" (" + n.TypeName + ")");
                    if (n.Depth >= 1 && string.Equals(n.Name, _plcName, StringComparison.OrdinalIgnoreCase))
                    {
                        matchStations.Add(d);
                        matchItems.Add(n.Obj);
                        matchPaths.Add(n.Path);
                    }
                }
            }
            if (matchItems.Count > 1)
            {
                var lines = new List<string>();
                for (int i = 0; i < matchItems.Count; i++)
                {
                    lines.Add("\"" + matchPaths[i] + "\" (station \""
                        + (TryGetStringProperty(matchStations[i], "Name") ?? "<no Name>") + "\")");
                }
                Abort("PLC", "more than one hardware-tree node is named \"" + _plcName + "\": "
                    + string.Join("; ", lines.ToArray())
                    + ". Rename the extra one(s) in TIA (guide section 3/B2) and re-run -- "
                    + "the exporter never guesses which PLC to export.");
                return;
            }
            if (matchItems.Count == 0)
            {
                string detail = "No station contains a CPU DeviceItem named \"" + _plcName
                    + "\" at any depth.";
                if (!anyItemsReadable)
                {
                    detail += " No Device.Items could be read at all (VERIFY-T3X-02) -- "
                        + "the Items property may be named differently; send the log back.";
                }
                detail += " Hardware tree:\n" + string.Join("\n", treeLines.ToArray())
                    + "\nThe CPU DeviceItem must be named " + _plcName
                    + " (guide section 3/B2).";
                Abort("PLC", detail);
                return;
            }
            _device = matchStations[0];
            _plcItem = matchItems[0];
            _plcItemPath = matchPaths[0];
            Info("PLC", "PLC item found: \"" + _plcName + "\" ("
                + _plcItem.GetType().FullName + ") at \"" + _plcItemPath + "\" in station \""
                + (TryGetStringProperty(_device, "Name") ?? "<no Name>") + "\" ("
                + _device.GetType().FullName + ").");
            _software = FindSoftwareObject(_plcItem, _plcItemPath, _device);
            if (_software == null)
            {
                throw new BootstrapException("PLC software object not found under device \""
                    + _plcName + "\" (VERIFY-T3X-03): neither "
                    + "GetService<SoftwareContainer>() -> .Software nor the fallback "
                    + "GetService<PlcSoftware>() returned a PlcSoftware for the CPU "
                    + "item \"" + _plcItemPath + "\". See the [BIND] lines above for "
                    + "the service types and GetService methods found. Send the log "
                    + "back so the navigation can be fixed against the Function Manual.");
            }
            Info("PLC", "software object: " + _software.GetType().FullName + ".");
        }

        // v4 (VERIFY-T3X-03, CORRECTED 2026-12-11): the v1-v3 assumption
        // was WRONG -- the v3 run 2026-12-11 11:46 proved no DeviceItem
        // (nor any of its properties) exposes a BlockGroup property: the
        // recursive scan found the CPU ("PLC_1" at station/Rail_0/PLC_1,
        // 9 tree nodes) and then failed with exactly that message. The
        // correct way, from the official Siemens TIA Portal Openness API
        // docs ("Access software target", docs.tia.siemens.cloud):
        //   SoftwareContainer sc = ((IEngineeringServiceProvider)deviceItem)
        //       .GetService<SoftwareContainer>();
        //   PlcSoftware software = sc.Software as PlcSoftware;
        // i.e. ask the CPU DeviceItem for its SoftwareContainer SERVICE,
        // then read the container's Software property -- that IS the
        // PlcSoftware (which has BlockGroup / TypeGroup / TagTableGroup).
        // Do NOT hunt for BlockGroup on the item. Late-bound below:
        // resolve the service type by full name from the loaded
        // assemblies, find the generic GetService method on the item's
        // IEngineeringServiceProvider interface (or on the item type
        // itself), MakeGenericMethod, invoke. Fallback ONLY if that path
        // yields null or throws: GetService<PlcSoftware> directly on the
        // item. Both paths fail -> return null after logging the full
        // [BIND] evidence; the caller aborts loudly. Never Compile,
        // never guess another member. The device parameter is kept only
        // so the call signature stays the same as v3 -- v5 does not
        // search the station tree (the service comes from the CPU item).
        private static object FindSoftwareObject(object plcItem, string plcItemPath, object device)
        {
            string containerError = null;
            string directError = null;

            // ---- Path A: GetService<SoftwareContainer>() -> .Software ----
            Type containerType = FindTypeByFullName(
                "Siemens.Engineering.HW.Features.SoftwareContainer");
            if (containerType == null)
            {
                Log("BIND", "service type Siemens.Engineering.HW.Features."
                    + "SoftwareContainer NOT found in the loaded assemblies "
                    + "(VERIFY-T3X-03) -- listing every loaded type whose name "
                    + "contains 'SoftwareContainer':");
                ListLoadedTypeNamesContaining("SoftwareContainer");
                containerError = "SoftwareContainer type not found in loaded assemblies";
            }
            else
            {
                Log("BIND", "service type resolved: " + containerType.FullName
                    + " (assembly " + containerType.Assembly.GetName().Name + ").");
                object container = null;
                containerError = TryInvokeGetService(plcItem, containerType, out container);
                if (container == null)
                {
                    Log("BIND", "GetService<" + containerType.FullName + "> returned null "
                        + "or threw (VERIFY-T3X-03): " + containerError);
                }
                else
                {
                    Log("BIND", "GetService<SoftwareContainer> -> "
                        + container.GetType().FullName + ".");
                    object sw = null;
                    if (!TryGetPropertyValue(container, "Software", out sw) || sw == null)
                    {
                        Log("BIND", "SoftwareContainer.Software is missing or null "
                            + "(VERIFY-T3X-03).");
                        containerError = "SoftwareContainer.Software missing or null";
                    }
                    else
                    {
                        Log("BIND", "SoftwareContainer.Software -> "
                            + sw.GetType().FullName + ".");
                        if (sw.GetType().FullName.Contains("PlcSoftware"))
                        {
                            Log("BIND", "software object is the PlcSoftware from "
                                + "SoftwareContainer.Software (VERIFY-T3X-03).");
                            return sw;
                        }
                        containerError = "SoftwareContainer.Software is "
                            + sw.GetType().FullName + ", not a PlcSoftware";
                        Log("BIND", containerError + " (VERIFY-T3X-03).");
                    }
                }
            }

            // ---- Path B (fallback): GetService<PlcSoftware>() directly ---
            Type plcSoftwareType = FindTypeByFullName(
                "Siemens.Engineering.SW.PlcSoftware");
            if (plcSoftwareType == null)
            {
                Log("BIND", "fallback service type Siemens.Engineering.SW."
                    + "PlcSoftware NOT found in the loaded assemblies "
                    + "(VERIFY-T3X-03) -- listing every loaded type whose name "
                    + "contains 'PlcSoftware':");
                ListLoadedTypeNamesContaining("PlcSoftware");
                directError = "PlcSoftware type not found in loaded assemblies";
            }
            else
            {
                Log("BIND", "fallback service type resolved: "
                    + plcSoftwareType.FullName + ".");
                object direct = null;
                directError = TryInvokeGetService(plcItem, plcSoftwareType, out direct);
                if (direct != null)
                {
                    Log("BIND", "software object via fallback GetService<PlcSoftware> "
                        + "-> " + direct.GetType().FullName + " (VERIFY-T3X-03).");
                    return direct;
                }
                Log("BIND", "fallback GetService<" + plcSoftwareType.FullName
                    + "> returned null or threw (VERIFY-T3X-03): " + directError);
            }

            Log("BIND", "software object NOT found: path A (SoftwareContainer) "
                + "failed: " + (containerError ?? "?") + "; path B (PlcSoftware "
                + "direct) failed: " + (directError ?? "?") + " (VERIFY-T3X-03).");
            return null;
        }

        // Resolve a type by its FULL name from the loaded Siemens
        // assemblies (Base first, then Step7). Returns null when neither
        // assembly has it. (VERIFY-T3X-03: the SoftwareContainer /
        // PlcSoftware service types are looked up this way -- no guess
        // about which DLL holds them.)
        private static Type FindTypeByFullName(string fullName)
        {
            Type t = null;
            if (_asmBase != null)
            {
                try { t = _asmBase.GetType(fullName); } catch { t = null; }
            }
            if (t != null) return t;
            if (_asmStep7 != null)
            {
                try { t = _asmStep7.GetType(fullName); } catch { t = null; }
            }
            return t;
        }

        // Log every type in the loaded assemblies whose simple name
        // contains the given substring -- the evidence used when a
        // service type cannot be resolved by full name (VERIFY-T3X-03).
        private static void ListLoadedTypeNamesContaining(string substring)
        {
            var names = new List<string>();
            foreach (Assembly asm in new[] { _asmBase, _asmStep7 })
            {
                if (asm == null) continue;
                Type[] types = null;
                try { types = asm.GetTypes(); }
                catch (ReflectionTypeLoadException ex) { types = ex.Types; }
                if (types == null) continue;
                foreach (Type t in types)
                {
                    if (t == null) continue;
                    if (t.Name.Contains(substring)) names.Add(t.FullName);
                }
            }
            if (names.Count == 0)
            {
                Log("BIND", "  (no loaded type name contains '" + substring + "')");
            }
            else
            {
                foreach (string n in names) Log("BIND", "  candidate: " + n);
            }
        }

        // Invoke the generic GetService<T> on an engineering object,
        // late-bound: first look for the method on the object's
        // IEngineeringServiceProvider interface (the Siemens docs cast
        // the DeviceItem to it), then on the object's own type.
        // serviceType is the T. On success the service is returned via
        // the out parameter and this method returns null; otherwise it
        // returns a one-line error describing what was found, for the
        // [BIND] log. Every step is logged: which GetService methods
        // exist, which one was chosen, and the exact exception when the
        // invoke throws.
        private static string TryInvokeGetService(object item, Type serviceType, out object service)
        {
            service = null;
            Type itemType = item.GetType();
            MethodInfo genericDef = null;
            string foundMethods = "";
            // Candidate 1: the IEngineeringServiceProvider interface the
            // item implements (the Siemens docs cast the DeviceItem to it).
            Type providerIface = null;
            foreach (Type iface in itemType.GetInterfaces())
            {
                if (iface.Name == "IEngineeringServiceProvider") providerIface = iface;
            }
            if (providerIface != null)
            {
                Log("BIND", "IEngineeringServiceProvider interface: "
                    + providerIface.FullName + ".");
                genericDef = FindGenericGetService(providerIface, ref foundMethods);
            }
            else
            {
                Log("BIND", "item type " + itemType.FullName + " does not implement "
                    + "an interface named IEngineeringServiceProvider "
                    + "(VERIFY-T3X-03).");
            }
            // Candidate 2: a GetService method on the item type itself.
            if (genericDef == null)
            {
                genericDef = FindGenericGetService(itemType, ref foundMethods);
            }
            if (genericDef == null)
            {
                return "no generic GetService<T> method found on "
                    + itemType.FullName + " or its interfaces; methods named "
                    + "GetService found: " + (foundMethods.Length == 0 ? "(none)" : foundMethods);
            }
            Log("BIND", "GetService generic method: " + DescribeMethod(genericDef) + ".");
            MethodInfo closed = null;
            try { closed = genericDef.MakeGenericMethod(serviceType); }
            catch (Exception ex)
            {
                return "MakeGenericMethod(" + serviceType.FullName + ") failed: "
                    + DescribeException(ex);
            }
            try
            {
                service = InvokeUnwrap(closed, item, new object[0]);
            }
            catch (Exception ex)
            {
                return "GetService<" + serviceType.FullName + "> threw: "
                    + DescribeException(ex);
            }
            if (service == null) return "GetService<" + serviceType.FullName + "> returned null";
            return null;
        }

        // Find a generic method definition named GetService with exactly
        // one type parameter on the given type. For an interface type
        // its base interfaces are searched too. Every GetService method
        // found is appended to foundMethods (for the failure detail).
        // Returns null when none is a generic definition with one type
        // parameter.
        private static MethodInfo FindGenericGetService(Type type, ref string foundMethods)
        {
            MethodInfo genericDef = FindGenericGetServiceOnType(type, ref foundMethods);
            if (genericDef != null) return genericDef;
            if (type.IsInterface)
            {
                foreach (Type baseIface in type.GetInterfaces())
                {
                    genericDef = FindGenericGetServiceOnType(baseIface, ref foundMethods);
                    if (genericDef != null) return genericDef;
                }
            }
            return null;
        }

        private static MethodInfo FindGenericGetServiceOnType(Type type, ref string foundMethods)
        {
            MethodInfo[] methods = null;
            try { methods = type.GetMethods(); } catch { methods = null; }
            if (methods == null) return null;
            MethodInfo genericDef = null;
            foreach (MethodInfo m in methods)
            {
                if (m.Name != "GetService") continue;
                if (foundMethods.Length > 0) foundMethods += "; ";
                foundMethods += DescribeMethod(m);
                if (genericDef == null && m.IsGenericMethodDefinition
                    && m.GetGenericArguments().Length == 1)
                {
                    genericDef = m;
                }
            }
            return genericDef;
        }

        private static void CheckOnline()
        {
            // VERIFY-T3X-07: a single guessed property name; if it does
            // not exist, v5 WARNS and proceeds -- an online TIA will fail
            // the exports below and the log will show it.
            bool? online = TryReadBoolProperty(_software, "IsOnline");
            if (online == null) online = TryReadBoolProperty(_device, "IsOnline");
            if (online == true)
            {
                Abort("TIA-E010", "TIA is ONLINE (detected via the VERIFY-T3X-07 "
                    + "IsOnline probe). Switch TIA to Offline and re-run. "
                    + "The exporter never exports while online (spec section 8.2). "
                    + "If this detection is a false positive, send the log back.");
                return;
            }
            if (online == false)
            {
                Info("ONLINE", "online probe: IsOnline=false -- proceeding.");
            }
            else
            {
                Warn("ONLINE", "online state could not be determined (no IsOnline "
                    + "property on the software object or the device -- VERIFY-T3X-07). "
                    + "Proceeding; make sure TIA is Offline. If TIA is online, the "
                    + "exports below will fail and the log will show it.");
            }
        }

        private static string ReadHardwareString(object device, string[] candidates, string fieldLabel)
        {
            foreach (string name in candidates)
            {
                object value;
                if (TryGetPropertyValue(device, name, out value) && value != null)
                {
                    string s = value as string;
                    if (s != null && s.Length > 0) return s;
                    string conv = null;
                    try { conv = Convert.ToString(value); } catch { conv = null; }
                    if (!string.IsNullOrEmpty(conv) && conv != value.GetType().FullName) return conv;
                }
            }
            Warn("PLC", fieldLabel + " could not be read from the device object "
                + "(VERIFY-T3X-08) -- recording \"unknown\".");
            return "unknown";
        }

        private static string ReadOrderNumber(object device)
        {
            // TypeIdentifier / MLFB (spec section 8.2).
            object value;
            if (TryGetPropertyValue(device, "TypeIdentifier", out value) && value != null)
            {
                string s = value as string;
                if (!string.IsNullOrEmpty(s)) return s;
                try
                {
                    string conv = Convert.ToString(value);
                    if (!string.IsNullOrEmpty(conv)) return conv;
                }
                catch { /* fall through to GetAttribute */ }
            }
            // Fallback: IEngineeringObject.GetAttribute("TypeIdentifier")
            // (VERIFY-T3X-08 -- the member name is not in the spec).
            try
            {
                MethodInfo getAttr = TryMethod(device.GetType(), "GetAttribute",
                    new Type[] { typeof(string) });
                if (getAttr != null)
                {
                    object result = InvokeUnwrap(getAttr, device, "TypeIdentifier");
                    string s = result as string;
                    if (!string.IsNullOrEmpty(s)) return s;
                    if (result != null)
                    {
                        string conv = Convert.ToString(result);
                        if (!string.IsNullOrEmpty(conv)) return conv;
                    }
                }
            }
            catch { /* fall through to unknown */ }
            Warn("PLC", "orderNumber (TypeIdentifier/MLFB) could not be read "
                + "(VERIFY-T3X-08) -- recording \"unknown\".");
            return "unknown";
        }

        // ==================================================================
        // Export the 10 objects
        // ==================================================================
        private sealed class ExportTarget
        {
            public string Kind;
            public string Name;
            public string RelPath;
            public ExportTarget(string kind, string name, string relPath)
            {
                Kind = kind;
                Name = name;
                RelPath = relPath;
            }
        }

        private sealed class ManifestFile
        {
            public string Path;
            public string Sha256;
            public string Kind;
            public string BlockType;
            public string Language;
            public int? Number;
            public string Name;
        }

        private sealed class ManifestSkipped
        {
            public string Name;
            public string Reason;
            public ManifestSkipped(string name, string reason)
            {
                Name = name;
                Reason = reason;
            }
        }

        private static List<ExportTarget> BuildTargetList()
        {
            string plc = _plcName;
            var list = new List<ExportTarget>();
            string[] blocks = new string[]
            {
                "OB1", "FB_Motor", "FB_Valve", "FC_Calc",
                "DB_Config", "DB_Alarm", "DB_Motor_Inst", "DB_Valve_Inst"
            };
            foreach (string b in blocks)
                list.Add(new ExportTarget("block", b, "plc/" + plc + "/blocks/" + b + ".xml"));
            list.Add(new ExportTarget("type", "UDT_Motor", "plc/" + plc + "/types/UDT_Motor.xml"));
            list.Add(new ExportTarget("tagTable", "Tags_Default", "plc/" + plc + "/tags/Tags_Default.xml"));
            return list;
        }

        private static void ExportAll()
        {
            _exportStarted = true;
            Directory.CreateDirectory(_outDir);
            Info("EXPORT", "output folder: " + _outDir);
            object blockGroup = NeedPropertyValue(_software, "BlockGroup", "VERIFY-T3X-03");
            _allBlocks = CollectBlocks(blockGroup);
            var blockNames = new List<string>();
            foreach (object b in _allBlocks)
            {
                string n = TryGetStringProperty(b, "Name");
                if (n != null) blockNames.Add(n);
            }
            Info("EXPORT", "blocks found by recursive traversal (BlockGroup.Groups): "
                + _allBlocks.Count + " -- " + string.Join(", ", blockNames.ToArray()));

            foreach (ExportTarget target in BuildTargetList())
            {
                ExportOne(target);
            }
            Info("EXPORT", "exported " + _exported.Count + " / 10, skipped " + _skipped.Count + ".");
        }

        private static List<object> CollectBlocks(object group)
        {
            var acc = new List<object>();
            var visited = new List<object>();
            CollectBlocksRecursive(group, acc, visited, 0);
            return acc;
        }

        private static void CollectBlocksRecursive(object group, List<object> acc,
            List<object> visited, int depth)
        {
            if (group == null || depth > 32) return;
            foreach (object v in visited)
            {
                if (object.ReferenceEquals(v, group)) return;
            }
            visited.Add(group);
            // Blocks in this group (VERIFY-T3X-04; Groups is spec-named).
            object blocks;
            if (TryGetPropertyValue(group, "Blocks", out blocks))
            {
                foreach (object b in EnumerateObjects(blocks)) acc.Add(b);
            }
            else
            {
                Warn("EXPORT", "BlockGroup object " + group.GetType().FullName
                    + " has no Blocks property (VERIFY-T3X-04) -- only Groups will be scanned.");
            }
            object groups = NeedPropertyValue(group, "Groups", "spec section 8.2");
            foreach (object sub in EnumerateObjects(groups))
            {
                CollectBlocksRecursive(sub, acc, visited, depth + 1);
            }
        }

        private static bool TryReadBlockNumber(object block, out int number)
        {
            number = 0;
            object numObj;
            if (!TryGetPropertyValue(block, "Number", out numObj) || numObj == null) return false;
            try { number = Convert.ToInt32(numObj); return true; }
            catch { return false; }
        }

        private static string DescribeBlock(object block)
        {
            string n = TryGetStringProperty(block, "Name");
            int number;
            string num = TryReadBlockNumber(block, out number)
                ? number.ToString() : "?";
            return "\"" + (n ?? "<no Name>") + "\" (Number=" + num + ", "
                + block.GetType().FullName + ")";
        }

        private static object FindBlock(string name)
        {
            if (string.Equals(name, "OB1", StringComparison.OrdinalIgnoreCase))
                return FindOb1();
            foreach (object b in _allBlocks)
            {
                string n = TryGetStringProperty(b, "Name");
                if (n != null && string.Equals(n, name, StringComparison.OrdinalIgnoreCase)) return b;
            }
            return null;
        }

        // OB1 (v5, run v4 11:55): TIA names the OB1 "Main" (Number=1,
        // .NET type OB), so a plain Name=="OB1" search never matches.
        // Match order: (1) a block literally named OB1; (2) an OB-typed
        // block with Number==1 (preferring one named "Main"); (3) a
        // block with Number==1 named "Main"; (4) any block named "Main".
        // Number==1 alone is NOT sufficient: the v4 manifest shows
        // FB_Motor (FB), FC_Calc (FC) and DB_Config (GlobalDB) all have
        // Number 1, so step (2) requires the OB type check.
        private static object FindOb1()
        {
            foreach (object b in _allBlocks)
            {
                string n = TryGetStringProperty(b, "Name");
                if (n != null && string.Equals(n, "OB1", StringComparison.OrdinalIgnoreCase))
                {
                    Log("BIND", "OB1 matched by name: " + DescribeBlock(b) + ".");
                    return b;
                }
            }
            object obNumberOne = null;
            object obNumberOneMain = null;
            object numberOneMain = null;
            object anyMain = null;
            foreach (object b in _allBlocks)
            {
                string n = TryGetStringProperty(b, "Name");
                bool isMain = n != null
                    && string.Equals(n, "Main", StringComparison.OrdinalIgnoreCase);
                if (isMain && anyMain == null) anyMain = b;
                int number;
                if (!TryReadBlockNumber(b, out number) || number != 1) continue;
                if (isMain && numberOneMain == null) numberOneMain = b;
                if (b.GetType().Name == "OB")
                {
                    if (isMain && obNumberOneMain == null) obNumberOneMain = b;
                    if (obNumberOne == null) obNumberOne = b;
                }
            }
            object picked = obNumberOneMain ?? obNumberOne ?? numberOneMain ?? anyMain;
            if (picked != null)
            {
                string how;
                if (picked == obNumberOneMain || picked == obNumberOne) how = "OB type + Number==1";
                else if (picked == numberOneMain) how = "Number==1 + name Main";
                else how = "name Main";
                Log("BIND", "OB1 matched by " + how + ": " + DescribeBlock(picked) + ".");
                return picked;
            }
            var seen = new List<string>();
            foreach (object b in _allBlocks) seen.Add(DescribeBlock(b));
            _notFoundDetail = "tried Name==\"OB1\", OB type + Number==1, "
                + "Number==1 + Name==\"Main\", Name==\"Main\"; blocks seen: "
                + (seen.Count == 0 ? "<none>" : string.Join(", ", seen.ToArray()));
            Warn("EXPORT", "OB1 not found -- " + _notFoundDetail + ".");
            return null;
        }

        private static object ScanNamedContainer(object container, string wantedName,
            List<string> seenNames, int depth)
        {
            if (container == null || depth < 0) return null;
            if (container is string) return null;
            string name = TryGetStringProperty(container, "Name");
            if (name != null)
            {
                if (seenNames != null && seenNames.Count < 200) seenNames.Add(name);
                if (name == wantedName) return container;
            }
            IEnumerable enumerable = container as IEnumerable;
            if (enumerable != null)
            {
                foreach (object element in enumerable)
                {
                    object found = ScanNamedContainer(element, wantedName, seenNames, depth - 1);
                    if (found != null) return found;
                }
                return null;
            }
            // Not a collection: descend into child-collection properties
            // (VERIFY names -- the container may be a group object).
            foreach (string prop in new[] { "Types", "TagTables", "Groups", "Blocks" })
            {
                object child;
                if (TryGetPropertyValue(container, prop, out child) && child != null)
                {
                    object found = ScanNamedContainer(child, wantedName, seenNames, depth - 1);
                    if (found != null) return found;
                }
            }
            return null;
        }

        private static object FindInSoftwareContainers(string wantedName, string[] candidates,
            string what)
        {
            var seenNames = new List<string>();
            bool anyCandidate = false;
            foreach (string candidate in candidates)
            {
                object container;
                if (!TryGetPropertyValue(_software, candidate, out container) || container == null)
                    continue;
                anyCandidate = true;
                Log("BIND", what + " container found via software property " + candidate
                    + " (" + container.GetType().FullName + ").");
                object found = ScanNamedContainer(container, wantedName, seenNames, 3);
                if (found != null) return found;
            }
            if (!anyCandidate)
            {
                throw new BootstrapException("no " + what + " container found on "
                    + _software.GetType().FullName + " (tried properties: "
                    + string.Join(", ", candidates) + "; VERIFY-T3X-05). Send the "
                    + "[BIND] log back so the navigation can be fixed.");
            }
            Info("EXPORT", what + " names seen while looking for \"" + wantedName + "\": "
                + (seenNames.Count == 0 ? "<none readable>" : string.Join(", ", seenNames.ToArray())));
            return null;
        }

        // Tag table (v5, run v4 11:55): the container on PlcSoftware is
        // the property "TagTableGroup" (PlcTagTableSystemGroup); its
        // "TagTables" composition holds the tables. v4 tried TagTables /
        // PlcTagTables directly on the software object and the v4 run
        // proved both wrong (BOOT "no tag table container found").
        // If TagTableGroup is missing, log every PlcSoftware property
        // name containing "Tag" then FAIL with [BIND] -- never guess
        // another property name. If the group exists but holds no table
        // named wantedName, return null (skip) with _notFoundDetail
        // listing the tables actually found, so the log/manifest show
        // whether Part B' created Tags_Default at all.
        private static object FindTagTable(string wantedName)
        {
            object group;
            if (!TryGetPropertyValue(_software, "TagTableGroup", out group) || group == null)
            {
                var tagProps = new List<string>();
                foreach (PropertyInfo p in _software.GetType().GetProperties())
                {
                    if (p.Name.IndexOf("Tag", StringComparison.OrdinalIgnoreCase) >= 0)
                        tagProps.Add(p.Name);
                }
                Log("BIND", "PlcSoftware properties containing \"Tag\": "
                    + (tagProps.Count == 0 ? "<none>"
                        : string.Join(", ", tagProps.ToArray())));
                throw new BootstrapException("no tag table container found on "
                    + _software.GetType().FullName + " (tried property: "
                    + "TagTableGroup; VERIFY-T3X-05). Send the [BIND] log "
                    + "back so the navigation can be fixed.");
            }
            Log("BIND", "tag table container found via software property TagTableGroup ("
                + group.GetType().FullName + ").");
            var tables = new List<object>();
            var tableNames = new List<string>();
            object tagTables;
            if (TryGetPropertyValue(group, "TagTables", out tagTables) && tagTables != null)
            {
                foreach (object t in EnumerateObjects(tagTables))
                {
                    tables.Add(t);
                    string n = TryGetStringProperty(t, "Name");
                    tableNames.Add(n ?? "<no Name>");
                }
            }
            if (tables.Count > 0)
            {
                Info("EXPORT", "tag tables in TagTableGroup (" + tables.Count + "): "
                    + string.Join(", ", tableNames.ToArray()));
                foreach (object t in tables)
                {
                    string n = TryGetStringProperty(t, "Name");
                    if (n != null && string.Equals(n, wantedName, StringComparison.OrdinalIgnoreCase))
                    {
                        Log("BIND", "tag table found: \"" + n + "\" ("
                            + t.GetType().FullName + ").");
                        return t;
                    }
                }
                _notFoundDetail = "tag tables found in TagTableGroup: "
                    + string.Join(", ", tableNames.ToArray())
                    + " (no table named \"" + wantedName + "\")";
                Warn("EXPORT", "SKIP " + wantedName + ": " + _notFoundDetail + ".");
                return null;
            }
            // No readable TagTables composition: fall back to the generic
            // recursive scan (same descent as the UDT containers).
            var seen = new List<string>();
            object found = ScanNamedContainer(group, wantedName, seen, 3);
            if (found != null) return found;
            _notFoundDetail = "TagTableGroup present but no tag tables enumerated "
                + "(TagTables property unreadable/empty; recursive scan saw: "
                + (seen.Count == 0 ? "<none>" : string.Join(", ", seen.ToArray())) + ")";
            Warn("EXPORT", "SKIP " + wantedName + ": " + _notFoundDetail + ".");
            return null;
        }

        private static object FindTargetObject(ExportTarget target)
        {
            if (target.Kind == "block") return FindBlock(target.Name);
            if (target.Kind == "type")
                return FindInSoftwareContainers(target.Name,
                    new[] { "PlcTypes", "PlcTypeGroup", "TypeGroup" }, "UDT");
            return FindTagTable(target.Name);
        }

        private static MethodInfo ResolveExportMethod(object target)
        {
            Type type = target.GetType();
            MethodInfo cached;
            if (_exportMethods.TryGetValue(type, out cached)) return cached;
            MethodInfo chosen = null;
            foreach (MethodInfo m in type.GetMethods())
            {
                if (m.Name != "Export") continue;
                ParameterInfo[] ps = m.GetParameters();
                if (ps.Length != 2) continue;
                if (!ps[0].ParameterType.IsAssignableFrom(typeof(FileInfo))) continue;
                if (chosen == null) chosen = m;
                // Prefer the signature whose options type is named
                // ExportOptions (spec section 8.2).
                if (ps[1].ParameterType.Name == "ExportOptions") { chosen = m; break; }
            }
            if (chosen == null)
                throw new BootstrapException("Export(FileInfo, ExportOptions) not found on "
                    + type.FullName + " (VERIFY-T3X-06; spec section 8.2 names Export "
                    + "for blocks). If UDTs/tag tables export differently, send the "
                    + "[BIND] log back with the methods this type does expose.");
            ParameterInfo[] chosenPs = chosen.GetParameters();
            if (chosenPs[1].ParameterType.Name != "ExportOptions")
            {
                Warn("EXPORT", "Export on " + type.FullName + " takes options of type "
                    + chosenPs[1].ParameterType.FullName + ", not ExportOptions "
                    + "(spec section 8.2) -- using it anyway; VERIFY-T3X-06.");
            }
            Log("BIND", DescribeMethod(chosen));
            _exportMethods[type] = chosen;
            return chosen;
        }

        private static void ExportOne(ExportTarget target)
        {
            object obj = null;
            MethodInfo export = null;
            Type optionsType = null;
            try
            {
                _notFoundDetail = null;
                obj = FindTargetObject(target);
                if (obj != null)
                {
                    export = ResolveExportMethod(obj);
                    optionsType = export.GetParameters()[1].ParameterType;
                }
            }
            catch (BootstrapException ex)
            {
                // Binding failure for this object: record it in skipped[],
                // then abort the run (exit 2) -- the tool is wrong, not the
                // project. The manifest is still written (see Main), so the
                // partial result + this reason reach the user.
                _skipped.Add(new ManifestSkipped(target.Name, "BOOT: " + ex.Message));
                throw;
            }
            if (obj == null)
            {
                string reason = "not found in project (expected " + target.Kind + " \"" + target.Name
                    + "\" under PLC \"" + _plcName + "\")";
                if (_notFoundDetail != null) reason += " -- " + _notFoundDetail;
                _skipped.Add(new ManifestSkipped(target.Name, reason));
                Warn("EXPORT", "SKIP " + target.Name + ": not found in the project -- "
                    + "check guide section 3/Part B (was the sample project built as specified?)."
                    + (_notFoundDetail != null ? " " + _notFoundDetail + "." : ""));
                return;
            }
            Info("EXPORT", "exporting " + target.Kind + " \"" + target.Name + "\" ("
                + obj.GetType().FullName + ") -> " + target.RelPath);
            object options = null;
            try
            {
                // VERIFY-T3X-10: parameterless construction.
                options = Activator.CreateInstance(optionsType);
            }
            catch (Exception ex)
            {
                _skipped.Add(new ManifestSkipped(target.Name, "BOOT: cannot construct "
                    + optionsType.FullName + " (ExportOptions) with a parameterless "
                    + "constructor (VERIFY-T3X-10): " + DescribeException(ex)));
                throw new BootstrapException("cannot construct " + optionsType.FullName
                    + " (ExportOptions) with a parameterless constructor (VERIFY-T3X-10): "
                    + DescribeException(ex));
            }
            string destPath = Path.Combine(_outDir,
                target.RelPath.Replace('/', Path.DirectorySeparatorChar));
            Directory.CreateDirectory(Path.GetDirectoryName(destPath));
            var dest = new FileInfo(destPath);
            try
            {
                InvokeUnwrap(export, obj, dest, options);
            }
            catch (Exception ex)
            {
                // Per-object failure -> skip + manifest (TIA-W010), never
                // bypass protection, never abort the other objects.
                _skipped.Add(new ManifestSkipped(target.Name, "TIA-W010: " + DescribeException(ex)));
                Warn("EXPORT", "SKIP " + target.Name + " (TIA-W010): Export threw: "
                    + DescribeException(ex) + " -- if this is a know-how protected block, "
                    + "skipping is the correct behaviour; otherwise send the log back.");
                return;
            }
            dest.Refresh();
            if (!dest.Exists || dest.Length == 0)
            {
                _skipped.Add(new ManifestSkipped(target.Name,
                    "TIA-W010: Export returned without error but no file was written "
                    + "(missing/empty: " + destPath + ")"));
                Warn("EXPORT", "SKIP " + target.Name + " (TIA-W010): no file was written.");
                return;
            }
            string sha = ComputeNormalizedSha256(destPath);
            string language = TryGetStringProperty(obj, "ProgrammingLanguage");
            int? number = null;
            object numObj;
            if (TryGetPropertyValue(obj, "Number", out numObj) && numObj != null)
            {
                try { number = Convert.ToInt32(numObj); } catch { number = null; }
            }
            _exported.Add(new ManifestFile
            {
                Path = target.RelPath,
                Sha256 = sha,
                Kind = target.Kind,
                BlockType = obj.GetType().Name,
                Language = language,
                Number = number,
                Name = target.Name
            });
            Pass("EXPORT", target.Name + " -> " + target.RelPath
                + " (" + dest.Length + " bytes, sha256 " + sha.Substring(0, 12) + "...).");
        }

        // ==================================================================
        // Normalised SHA-256 (spec section 8.3: strip BOM, LF)
        // ==================================================================
        private static string ComputeNormalizedSha256(string filePath)
        {
            byte[] raw = File.ReadAllBytes(filePath);
            string text;
            int offset = 0;
            Encoding encoding = new UTF8Encoding(false);
            if (raw.Length >= 3 && raw[0] == 0xEF && raw[1] == 0xBB && raw[2] == 0xBF)
            {
                offset = 3;
                encoding = new UTF8Encoding(false);
            }
            else if (raw.Length >= 2 && raw[0] == 0xFF && raw[1] == 0xFE)
            {
                offset = 2;
                encoding = Encoding.Unicode; // UTF-16LE
            }
            else if (raw.Length >= 2 && raw[0] == 0xFE && raw[1] == 0xFF)
            {
                offset = 2;
                encoding = Encoding.BigEndianUnicode; // UTF-16BE
            }
            try
            {
                text = encoding.GetString(raw, offset, raw.Length - offset);
            }
            catch (Exception ex)
            {
                Warn("HASH", "cannot decode " + filePath + " as text (" + ex.Message
                    + "); hashing the raw bytes instead.");
                return HashBytes(raw);
            }
            if (text.Length > 0 && text[0] == '\uFEFF') text = text.Substring(1);
            text = text.Replace("\r\n", "\n").Replace("\r", "\n");
            return HashBytes(new UTF8Encoding(false).GetBytes(text));
        }

        private static string HashBytes(byte[] bytes)
        {
            using (SHA256 sha = SHA256.Create())
            {
                byte[] hash = sha.ComputeHash(bytes);
                var sb = new StringBuilder(hash.Length * 2);
                foreach (byte b in hash) sb.Append(b.ToString("x2"));
                return sb.ToString();
            }
        }

        // ==================================================================
        // manifest.json (spec section 8.3) -- hand-rolled JSON, net48 has
        // no System.Text.Json; no third-party dependency is added.
        // ==================================================================
        private static string JsonEscape(string s)
        {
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

        private static string JsonStr(string s)
        {
            if (s == null) return "null";
            return "\"" + JsonEscape(s) + "\"";
        }

        private static string JsonInt(int? v)
        {
            if (v == null) return "null";
            return v.Value.ToString();
        }

        private static void WriteManifest()
        {
            string deviceType = ReadHardwareString(_device, new[] { "Type" }, "plc.type");
            string orderNumber = ReadOrderNumber(_device);
            string firmware = ReadHardwareString(_device,
                new[] { "FirmwareVersion", "Firmware" }, "plc.firmware");
            Info("PLC", "manifest plc info: name=\"" + _plcName + "\", type=\"" + deviceType
                + "\", orderNumber=\"" + orderNumber + "\", firmware=\"" + firmware + "\""
                + " (ip: not read in v5 -- spec section 8.3 marks it optional).");

            var sb = new StringBuilder();
            sb.Append("{\n");
            sb.Append("  \"exporterVersion\": " + JsonStr(ExporterVersion) + ",\n");
            sb.Append("  \"tiaVersion\": " + JsonStr(TiaVersion) + ",\n");
            sb.Append("  \"exportedAtUtc\": "
                + JsonStr(DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss") + "Z") + ",\n");
            sb.Append("  \"project\": {\n");
            sb.Append("    \"name\": " + JsonStr(Path.GetFileNameWithoutExtension(_projectFullPath)) + ",\n");
            sb.Append("    \"path\": " + JsonStr(_projectFullPath) + "\n");
            sb.Append("  },\n");
            sb.Append("  \"plc\": {\n");
            sb.Append("    \"name\": " + JsonStr(_plcName) + ",\n");
            sb.Append("    \"type\": " + JsonStr(deviceType) + ",\n");
            sb.Append("    \"orderNumber\": " + JsonStr(orderNumber) + ",\n");
            sb.Append("    \"firmware\": " + JsonStr(firmware) + "\n");
            sb.Append("  },\n");
            sb.Append("  \"options\": {\n");
            sb.Append("    \"plc\": " + JsonStr(_plcName) + ",\n");
            sb.Append("    \"project\": " + JsonStr(_projectFullPath) + ",\n");
            sb.Append("    \"dryRun\": false\n");
            sb.Append("  },\n");
            sb.Append("  \"files\": [");
            for (int i = 0; i < _exported.Count; i++)
            {
                ManifestFile f = _exported[i];
                if (i > 0) sb.Append(",");
                sb.Append("\n    {\n");
                sb.Append("      \"path\": " + JsonStr(f.Path) + ",\n");
                sb.Append("      \"sha256\": " + JsonStr(f.Sha256) + ",\n");
                sb.Append("      \"kind\": " + JsonStr(f.Kind) + ",\n");
                sb.Append("      \"blockType\": " + JsonStr(f.BlockType) + ",\n");
                sb.Append("      \"language\": " + JsonStr(f.Language) + ",\n");
                sb.Append("      \"name\": " + JsonStr(f.Name) + ",\n");
                sb.Append("      \"number\": " + JsonInt(f.Number) + "\n");
                sb.Append("    }");
            }
            if (_exported.Count > 0) sb.Append("\n  ");
            sb.Append("],\n");
            sb.Append("  \"skipped\": [");
            for (int i = 0; i < _skipped.Count; i++)
            {
                ManifestSkipped s = _skipped[i];
                if (i > 0) sb.Append(",");
                sb.Append("\n    {\n");
                sb.Append("      \"name\": " + JsonStr(s.Name) + ",\n");
                sb.Append("      \"reason\": " + JsonStr(s.Reason) + "\n");
                sb.Append("    }");
            }
            if (_skipped.Count > 0) sb.Append("\n  ");
            sb.Append("],\n");
            sb.Append("  \"warnings\": [");
            for (int i = 0; i < _warnings.Count; i++)
            {
                if (i > 0) sb.Append(",");
                sb.Append("\n    " + JsonStr(_warnings[i]));
            }
            if (_warnings.Count > 0) sb.Append("\n  ");
            sb.Append("]\n");
            sb.Append("}\n");

            string manifestPath = Path.Combine(_outDir, "manifest.json");
            File.WriteAllText(manifestPath, sb.ToString(), new UTF8Encoding(false));
            Pass("MANIFEST", "manifest.json written: " + manifestPath
                + " (" + _exported.Count + " file(s), " + _skipped.Count + " skipped).");
        }
    }
}
