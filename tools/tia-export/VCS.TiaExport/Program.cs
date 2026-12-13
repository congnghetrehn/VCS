// Program.cs -- vcs-tia-export entry point (P5.6 productisation of the
// T-003 v5 prototype, PASS 10/10 on the real V21 rig 2026-12-11).
// Read-only SimaticML export via TIA Openness, fully late-bound by
// reflection: no Siemens type is named at compile time, so the exe
// builds with csc.exe net48 C# 5 and NO Siemens DLL reference (see
// build.bat), and the same source builds in CI without TIA installed.
// One binary, one TIA version (VF-5.1): version constants live in
// VersionV21.cs / VersionV19.cs, selected by /define at build time.
// Behaviour inherited from v5 is marked as such; everything not yet
// proven on a real rig is VERIFY in docs/plans/P5.6-plan.md/§5 and
// fails loudly instead of guessing. Never Save/Import/Download/Compile.

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using Microsoft.Win32;
using VCS.TiaExport.Core;

namespace VCS.TiaExport
{
    internal static partial class Program
    {
        private static CliOptions _opt;
        private static string _projectFullPath; // null in pure --attach
        private static string _outFullPath;     // null in --dry-run w/o --out
        private static bool _jsonLogToStderr;

        private static int _fails;
        private static int _hardSkips;
        private static int _warns;
        private static bool _bootstrapFailed;
        private static bool _completed;
        private static bool _exportStarted;
        private static string _publicApiDir;
        private static readonly List<string> _dllPaths = new List<string>();
        private static readonly List<ManifestFileEntry> _exported =
            new List<ManifestFileEntry>();
        private static readonly List<ManifestSkippedEntry> _skipped =
            new List<ManifestSkippedEntry>();
        private static readonly List<string> _warnings = new List<string>();

        private static readonly List<Assembly> _assemblies = new List<Assembly>();
        private static Type _tiaPortalType;
        private static Type _tiaPortalModeType;
        private static object _withoutUiMode;
        private static MethodInfo _miGetProcesses;

        private static object _tiaPortal;
        private static bool _openedByUs;
        private static object _project;
        private static string _projectName;
        private static object _device;    // station containing the CPU item
        private static object _plcItem;   // CPU DeviceItem named --plc
        private static string _plcItemPath;
        private static object _software;  // PlcSoftware
        private static readonly Dictionary<Type, MethodInfo> _exportMethods =
            new Dictionary<Type, MethodInfo>();

        [STAThread] // Openness is COM-based; STA as in v5 (VERIFY-T3X-08).
        private static int Main(string[] args)
        {
            // --json moves the human log to stderr (B2); detect it before
            // parsing so even usage errors honour the split.
            foreach (string a in args) if (a == "--json") _jsonLogToStderr = true;
            Log("INFO", "vcs-tia-export-v" + VersionInfo.TiaVersionNumber
                + " -- TIA " + VersionInfo.TiaVersionLabel + " exporter (exporterVersion "
                + ExporterInfo.Version + ", manifest schema "
                + ExporterInfo.ManifestSchemaVersion
                + (VersionInfo.Verified ? "" : ", UNVERIFIED build -- OQ-449") + ")");
            Log("INFO", "started (local time): "
                + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"));
            Log("INFO", "process: " + (Environment.Is64BitProcess ? "x64" : "x86")
                + ", CLR: " + Environment.Version + ", OS: " + Environment.OSVersion);
            if (!Environment.Is64BitProcess)
            {
                Fail("BOOT", "not a 64-bit process -- rebuild with /platform:x64 "
                    + "and run the x64 exe.");
                _bootstrapFailed = true;
                return Finish(null);
            }
            CliParseResult parsed = CliParser.Parse(args, VersionInfo.TiaVersionNumber);
            if (parsed.ShowHelp)
            {
                Console.WriteLine(CliParser.Usage(VersionInfo.TiaVersionNumber));
                return 0;
            }
            if (parsed.Error != null)
            {
                Log("FAIL", "USAGE " + parsed.Error);
                Log("INFO", CliParser.Usage(VersionInfo.TiaVersionNumber));
                return 2;
            }
            _opt = parsed.Options;
            try
            {
                if (_opt.ProjectPath != null)
                    _projectFullPath = Path.GetFullPath(_opt.ProjectPath);
                if (_opt.OutDir != null)
                    _outFullPath = Path.GetFullPath(_opt.OutDir);
            }
            catch (Exception ex)
            {
                Log("FAIL", "USAGE bad path: " + ex.Message);
                return 2;
            }
            if (_projectFullPath != null
                && !_projectFullPath.EndsWith(VersionInfo.ProjectExtension,
                    StringComparison.OrdinalIgnoreCase))
            {
                Warn("USAGE", "project file does not end with "
                    + VersionInfo.ProjectExtension + " (" + _projectFullPath
                    + ") -- continuing; TIA will fail loudly if it is not a "
                    + VersionInfo.TiaVersionLabel + " project.");
            }
            Log("INFO", "mode: " + _opt.Mode
                + (_opt.DryRun ? " (dry-run: environment checks only)" : ""));
            Log("INFO", "project: " + (_projectFullPath ?? "(open project in TIA)"));
            Log("INFO", "plc: \"" + _opt.PlcName + "\"");
            Log("INFO", "out: " + (_outFullPath ?? "(none)"));
            Log("INFO", "include: " + string.Join(",", _opt.Include.ToArray())
                + (_opt.BlockPatterns == null
                    ? "; blocks: all"
                    : "; blocks: " + string.Join(",", _opt.BlockPatterns.ToArray())));

            string manifestPath = null;
            try
            {
                _publicApiDir = ResolvePublicApiDir();
                foreach (string dll in VersionInfo.DllFileNames)
                    _dllPaths.Add(Path.Combine(_publicApiDir, dll));
                CheckDlls();
                if (_opt.DryRun)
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

            // Manifest whenever the export phase started (even with skips
            // or a mid-way abort), so partial results are never silent.
            if (!_opt.DryRun && _outFullPath != null && (_completed || _exportStarted))
            {
                try { manifestPath = WriteManifest(); }
                catch (Exception ex)
                {
                    Fail("MANIFEST", "could not write manifest.json: "
                        + DescribeException(ex));
                }
            }
            return Finish(manifestPath);
        }

        private static int Finish(string manifestPath)
        {
            int exit = ExitCodes.Determine(new RunOutcome
            {
                BootstrapFailed = _bootstrapFailed,
                Completed = _completed,
                Failures = _fails,
                HardSkips = _hardSkips
            });
            PrintSummary(exit);
            if (_jsonLogToStderr)
            {
                Console.WriteLine(SummaryJson.Build(_exported.Count, _skipped.Count,
                    _warns, manifestPath, exit));
            }
            return exit;
        }

        private static void PrintSummary(int exit)
        {
            Log("INFO", "--- summary ---");
            Log("INFO", "exported: " + _exported.Count + " file(s)");
            Log("INFO", "skipped: " + _skipped.Count + " object(s)");
            foreach (ManifestSkippedEntry s in _skipped)
                Log("INFO", "  skipped: " + s.Kind + " \"" + s.Name + "\" -- " + s.Reason);
            Log("INFO", "warnings: " + _warns + ", failures: " + _fails
                + ", hard skips: " + _hardSkips);
            Log("INFO", "overall: " + (exit == 0 ? "PASS" : "FAIL")
                + (_opt != null && _opt.DryRun ? " (dry-run)" : "")
                + " (" + _exported.Count + " exported, " + _skipped.Count
                + " skipped, " + _fails + " failure(s), " + _warns
                + " warning(s), exit " + exit + ")");
        }

        // ---- logging ---------------------------------------------------
        private static void Log(string kind, string text)
        {
            string line = "[" + kind + "] " + text;
            if (_jsonLogToStderr) Console.Error.WriteLine(line);
            else Console.WriteLine(line);
        }

        private static void Pass(string id, string detail)
        {
            Log("PASS", id + " " + detail);
        }

        private static void Fail(string id, string detail)
        {
            _fails++;
            Log("FAIL", id + " " + detail);
        }

        private static void Warn(string id, string detail)
        {
            _warns++;
            _warnings.Add(id + ": " + detail);
            Log("WARN", id + " " + detail);
        }

        private static void Info(string id, string detail)
        {
            Log("INFO", id + " " + detail);
        }

        // ---- DLL resolution + loading + core binding (v5) --------------
        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern bool SetDllDirectory(string lpPathName);

        private static string ResolvePublicApiDir()
        {
            string env = Environment.GetEnvironmentVariable("TIA_PUBLICAPI_DIR");
            if (!string.IsNullOrEmpty(env)
                && File.Exists(Path.Combine(env, VersionInfo.DllFileNames[0])))
            {
                Info("BOOT", "PublicAPI dir from TIA_PUBLICAPI_DIR: " + env);
                return env;
            }
            if (File.Exists(Path.Combine(VersionInfo.DefaultPublicApiDir,
                VersionInfo.DllFileNames[0])))
            {
                Info("BOOT", "PublicAPI dir (install folder): "
                    + VersionInfo.DefaultPublicApiDir);
                return VersionInfo.DefaultPublicApiDir;
            }
            try
            {
                using (RegistryKey key = Registry.LocalMachine.OpenSubKey(
                    VersionInfo.OpennessRegistryKeyPath))
                {
                    if (key != null)
                    {
                        object v = key.GetValue("Path");
                        string s = v as string;
                        if (!string.IsNullOrEmpty(s)
                            && File.Exists(Path.Combine(s, VersionInfo.DllFileNames[0])))
                        {
                            Info("BOOT", "PublicAPI dir from registry: " + s
                                + " (VERIFY: registry value name 'Path')");
                            return s;
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Warn("BOOT", "registry read failed (" + ex.Message
                    + "); using default path.");
            }
            return VersionInfo.DefaultPublicApiDir;
        }

        private static void CheckDlls()
        {
            for (int i = 0; i < _dllPaths.Count; i++)
            {
                string name = VersionInfo.DllFileNames[i];
                if (!File.Exists(_dllPaths[i]))
                {
                    Fail("BOOT", "Openness DLL not found: " + _dllPaths[i]);
                    throw new BootstrapException("missing " + name + " at "
                        + _publicApiDir + " -- is TIA Portal "
                        + VersionInfo.TiaVersionLabel + " installed? "
                        + "Set TIA_PUBLICAPI_DIR to the PublicAPI net48 folder "
                        + "if TIA is installed somewhere else.");
                }
                CheckOneDllVersion(_dllPaths[i], name);
            }
        }

        private static void CheckOneDllVersion(string path, string fileName)
        {
            try
            {
                FileVersionInfo info = FileVersionInfo.GetVersionInfo(path);
                string v = info.FileVersion;
                Log("INFO", fileName + " FileVersion: " + v
                    + (VersionInfo.ExpectedDllFileVersion.Length == 0
                        ? " (expected version UNVERIFIED for this build)"
                        : " (expected " + VersionInfo.ExpectedDllFileVersion + ")"));
                if (VersionInfo.ExpectedDllFileVersion.Length > 0
                    && v != VersionInfo.ExpectedDllFileVersion)
                {
                    Warn("BOOT", fileName + " FileVersion is " + v + ", expected "
                        + VersionInfo.ExpectedDllFileVersion + " -- continuing; "
                        + "record the version from this log.");
                }
            }
            catch (Exception ex)
            {
                Warn("BOOT", "cannot read FileVersion of " + fileName + ": " + ex.Message);
            }
        }

        private static void LoadAssemblies()
        {
            try
            {
                SetDllDirectory(_publicApiDir);
                Info("BOOT", "SetDllDirectory(" + _publicApiDir + ") ok.");
            }
            catch (Exception ex)
            {
                Warn("BOOT", "SetDllDirectory failed (" + ex.Message + ").");
            }
            for (int i = 0; i < _dllPaths.Count; i++)
            {
                string name = VersionInfo.DllFileNames[i];
                try
                {
                    Assembly asm = Assembly.LoadFile(_dllPaths[i]);
                    _assemblies.Add(asm);
                    Log("BIND", "assembly: " + asm.GetName().FullName);
                }
                catch (Exception ex)
                {
                    if (i == 0)
                    {
                        throw new BootstrapException("cannot load " + name + ": "
                            + DescribeException(ex));
                    }
                    Warn("BIND", "Assembly.LoadFile failed for " + name + " ("
                        + DescribeException(ex) + "); continuing -- the first DLL "
                        + "may resolve it via SetDllDirectory. If binding fails "
                        + "below, this is the first suspect.");
                }
            }
        }

        private static void BindCore()
        {
            Log("BIND", "--- core binding ---");
            _tiaPortalType = FindTypeAcrossAssemblies("TiaPortal");
            if (_tiaPortalType == null)
                throw new BootstrapException("type not found: TiaPortal "
                    + "(searched " + string.Join(", ", VersionInfo.DllFileNames)
                    + " by simple name)");
            Log("BIND", "type " + _tiaPortalType.FullName);
            _tiaPortalModeType = FindTypeAcrossAssemblies("TiaPortalMode");
            if (_tiaPortalModeType == null || !_tiaPortalModeType.IsEnum)
                throw new BootstrapException("enum type not found: TiaPortalMode "
                    + "(needed to open a project headless)");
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
            _miGetProcesses = NeedStaticMethod(_tiaPortalType, "GetProcesses",
                Type.EmptyTypes);
            Log("BIND", "--- core binding ok ---");
        }

        // ---- dry-run environment checks (v5, extended) -----------------
        private static bool? CheckOpennessGroup(out string userName)
        {
            userName = "?";
            try
            {
                WindowsIdentity ident = WindowsIdentity.GetCurrent();
                if (ident != null) userName = ident.Name;
                WindowsPrincipal principal = new WindowsPrincipal(ident);
                return principal.IsInRole(VersionInfo.OpennessGroupName);
            }
            catch (Exception ex)
            {
                Warn("DRY", "group check threw (" + ex.Message
                    + "); treating as inconclusive.");
                return null;
            }
        }

        private static void DryRunChecks()
        {
            Log("DRY", "--- dry-run environment checks ---");
            if (!VersionInfo.Verified)
                Warn("DRY", "this is the UNVERIFIED " + VersionInfo.TiaVersionLabel
                    + " build (OQ-449): constants are hypotheses until this log "
                    + "proves them on a real rig.");
            string userName;
            bool? inGroup = CheckOpennessGroup(out userName);
            Log("DRY", "current user: " + userName);
            if (inGroup == true)
            {
                Log("DRY", "PASS group: user is in \""
                    + VersionInfo.OpennessGroupName + "\".");
            }
            else if (inGroup == false)
            {
                Fail("DRY", "user is NOT in group \"" + VersionInfo.OpennessGroupName
                    + "\" (or the token does not carry it). Add the account to "
                    + "the group in lusrmgr.msc and LOG OFF / LOG ON Windows, "
                    + "then re-run. Openness calls will fail with access "
                    + "denied until then.");
                return;
            }
            else
            {
                Warn("DRY", "group membership could not be determined; "
                    + "continuing -- the Openness call itself is the real test.");
            }
            Log("DRY", "PASS dll: " + string.Join(", ", VersionInfo.DllFileNames)
                + " present in " + _publicApiDir + ".");
            LoadAssemblies();
            BindCore();
            List<object> processes = ListTiaProcesses();
            Log("DRY", "TIA processes running: " + processes.Count);
            if (_opt.Pid != null)
            {
                object picked = PickProcessByPid(processes, false);
                if (picked == null)
                    Fail("DRY", "--pid " + _opt.Pid.Value
                        + " did not match a running TIA process (see [BIND] "
                        + "lines above for the ids that could be read).");
                else
                    Log("DRY", "PASS pid: --pid " + _opt.Pid.Value
                        + " matches a running TIA process.");
            }
            else if (processes.Count > 1 && _opt.Mode != AttachMode.Project)
            {
                Warn("DRY", "more than one TIA process is running; the real "
                    + "run will FAIL rather than attach to the wrong one. "
                    + "Leave only one TIA running, or use --attach --pid N.");
            }
            if (_projectFullPath != null)
            {
                if (!File.Exists(_projectFullPath))
                {
                    Fail("DRY", "project file not found: " + _projectFullPath);
                    return;
                }
                Log("DRY", "PASS project: file exists: " + _projectFullPath + ".");
            }
            Log("DRY", "--- dry-run done ---");
        }

        private static List<object> ListTiaProcesses()
        {
            object raw = InvokeUnwrap(_miGetProcesses, null);
            List<object> processes = EnumerateObjects(raw);
            foreach (object p in processes)
            {
                int? pid = ReadProcessId(p);
                Info("DRY", "TIA process object: " + p.GetType().FullName
                    + (pid == null ? " (pid unreadable)" : " (pid " + pid.Value + ")"));
            }
            return processes;
        }

        // VERIFY: which property carries the OS pid is not proven; try
        // the two obvious names and log what was found. Never invent a
        // third name -- unreadable pid + --pid is a loud failure.
        private static int? ReadProcessId(object process)
        {
            foreach (string name in new[] { "Id", "ProcessId" })
            {
                object value;
                if (TryGetPropertyValue(process, name, out value) && value != null)
                {
                    try
                    {
                        int pid = Convert.ToInt32(value);
                        Log("BIND", "TIA process pid via property " + name + " = " + pid);
                        return pid;
                    }
                    catch { /* not numeric; keep looking */ }
                }
            }
            return null;
        }

        private static object PickProcessByPid(List<object> processes, bool abort)
        {
            foreach (object p in processes)
            {
                int? pid = ReadProcessId(p);
                if (pid != null && pid.Value == _opt.Pid.Value) return p;
            }
            if (abort)
            {
                Abort("ATTACH", "--pid " + _opt.Pid.Value + " did not match any "
                    + "running TIA process, or the pid is not readable from "
                    + "GetProcesses() objects (VERIFY). See the [BIND]/[DRY] "
                    + "lines above; leave only one TIA running and use plain "
                    + "--attach, or send this log back.");
            }
            return null;
        }

        // ---- attach / open (v5 + explicit modes) -----------------------
        private static void AttachOrOpen()
        {
            if (_opt.Mode == AttachMode.Project)
            {
                List<object> running = ListTiaProcesses();
                if (running.Count > 0)
                    Warn("OPEN", running.Count + " TIA process(es) running; "
                        + "--project opens headless anyway -- if the project "
                        + "is locked by the running TIA, Open will fail loudly.");
                OpenHeadless();
                return;
            }
            List<object> processes = ListTiaProcesses();
            Info("ATTACH", "TIA processes running: " + processes.Count + ".");
            if (processes.Count == 0)
            {
                if (_opt.Mode == AttachMode.Attach)
                {
                    Abort("ATTACH", "--attach given but no TIA process is "
                        + "running. Start TIA Portal and open the project, "
                        + "or use --project to open it headless.");
                    return;
                }
                OpenHeadless();
                return;
            }
            object process;
            if (_opt.Pid != null)
            {
                process = PickProcessByPid(processes, true);
            }
            else if (processes.Count > 1)
            {
                Abort("ATTACH", processes.Count + " TIA processes are running; "
                    + "the exporter cannot choose which one to attach to. "
                    + "Leave only one TIA running, or pick one with "
                    + "--attach --pid N (pids in the log above).");
                return;
            }
            else process = processes[0];
            Info("ATTACH", "attaching to the running TIA ("
                + process.GetType().FullName + ")...");
            MethodInfo attach = TryMethod(process.GetType(), "Attach", Type.EmptyTypes);
            if (attach == null)
                throw new BootstrapException("method not found: Attach() on "
                    + process.GetType().FullName);
            Log("BIND", DescribeMethod(attach));
            try { _tiaPortal = InvokeUnwrap(attach, process); }
            catch (Exception ex)
            {
                Abort("ATTACH", "Attach() failed: " + DescribeException(ex));
                return;
            }
            if (_tiaPortal == null) Abort("ATTACH", "Attach() returned null.");
            _openedByUs = false;
            Info("ATTACH", "attached; not closing TIA afterwards.");
            FindProjectInAttachedPortal();
        }

        private static void OpenHeadless()
        {
            ConstructorInfo ctor = _tiaPortalType.GetConstructor(
                new Type[] { _tiaPortalModeType });
            if (ctor == null)
                throw new BootstrapException(
                    "constructor not found: TiaPortal(TiaPortalMode)");
            Log("BIND", "constructor TiaPortal(TiaPortalMode)");
            Info("OPEN", "opening project headless (WithoutUserInterface): "
                + _projectFullPath);
            try { _tiaPortal = ctor.Invoke(new object[] { _withoutUiMode }); }
            catch (Exception ex)
            {
                Abort("OPEN", "new TiaPortal(WithoutUserInterface) failed: "
                    + DescribeException(ex));
                return;
            }
            if (_tiaPortal == null)
                Abort("OPEN", "new TiaPortal(WithoutUserInterface) returned null.");
            _openedByUs = true;
            object projects = NeedPropertyValue(_tiaPortal, "Projects", "TiaPortal.Projects");
            MethodInfo open = TryMethod(projects.GetType(), "Open",
                new Type[] { typeof(FileInfo) });
            if (open == null)
                throw new BootstrapException("method not found: Projects.Open(FileInfo) on "
                    + projects.GetType().FullName);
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
            _projectName = Path.GetFileNameWithoutExtension(_projectFullPath);
            Info("OPEN", "project opened headless; it will be closed WITHOUT "
                + "saving when done.");
        }

        private static void FindProjectInAttachedPortal()
        {
            object projects = NeedPropertyValue(_tiaPortal, "Projects", "TiaPortal.Projects");
            List<object> openProjects = EnumerateObjects(projects);
            Info("ATTACH", "open projects in the running TIA: " + openProjects.Count + ".");
            if (_projectFullPath == null)
            {
                // Pure --attach: exactly one open project, never guess.
                if (openProjects.Count == 0)
                {
                    Abort("ATTACH", "the running TIA has no project open. Open "
                        + "the project in TIA, or use --project <file>.");
                    return;
                }
                if (openProjects.Count > 1)
                {
                    var names = new List<string>();
                    foreach (object p in openProjects)
                        names.Add(TryGetStringProperty(p, "Path")
                            ?? TryGetStringProperty(p, "Name") ?? "<unreadable>");
                    Abort("ATTACH", "the running TIA has " + openProjects.Count
                        + " projects open (" + string.Join("; ", names.ToArray())
                        + "); name the one to export with --project <file> "
                        + "together with --attach.");
                    return;
                }
                _project = openProjects[0];
                string path = TryGetStringProperty(_project, "Path");
                _projectName = TryGetStringProperty(_project, "Name")
                    ?? (path == null ? "unknown"
                        : Path.GetFileNameWithoutExtension(path));
                Info("ATTACH", "using the open project: " + (path ?? _projectName));
                return;
            }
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
                            _projectName = Path.GetFileNameWithoutExtension(
                                _projectFullPath);
                            Info("ATTACH", "found our project in the running TIA.");
                            return;
                        }
                    }
                    catch { /* path compare failed; keep looking */ }
                }
            }
            if (!pathReadable)
                throw new BootstrapException("cannot read the Path of the open "
                    + "projects -- cannot verify the running TIA has our "
                    + "project open. Close TIA and re-run so the exporter "
                    + "opens the project headless.");
            Abort("ATTACH", "the running TIA does not have our project open ("
                + _projectFullPath + "). Open the project in TIA and re-run, "
                + "or close TIA so the exporter opens it headless.");
        }

        private static void CleanupPortal()
        {
            if (_tiaPortal == null) return;
            if (!_openedByUs)
            {
                Info("CLEANUP", "attached to a running TIA -- leaving it open.");
                _tiaPortal = null;
                return;
            }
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
                    Warn("CLEANUP", "Dispose of the headless TiaPortal failed: "
                        + DescribeException(ex));
                }
            }
            else
            {
                Warn("CLEANUP", "headless TiaPortal object is not IDisposable; "
                    + "cannot close it explicitly. Check Task Manager for a "
                    + "leftover TIA process if the project stays locked.");
            }
            _tiaPortal = null;
        }
    }
}
