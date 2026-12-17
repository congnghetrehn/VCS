// CliOptions.cs -- command-line parsing for vcs-tia-export (M5 §8.2 +
// --dry-run §8.4; docs/plans/P5.6-plan.md/§4). Pure: the adapter passes
// the TIA version this binary was built for (VF-5.1 one binary, one
// version); Core itself holds no version constants (VF-5.2). A
// --tia-version that does not match the build is a usage error (exit 2)
// naming the exe to use instead -- never a silent fallback (VF-§4.2).
// --compile is refused loudly: the compile API is not proven and it
// would change project state (tier B B5 / OQ-453). C# 5 only.

using System;
using System.Collections.Generic;

namespace VCS.TiaExport.Core
{
    public enum AttachMode
    {
        // Neither --attach nor --project: v5 behaviour (attach when the
        // running TIA has our project open, else open headless; several
        // TIA processes -> fail clearly). Tier B B1 / OQ-452.
        Auto,
        // --attach: attach to a running TIA, never close it.
        Attach,
        // --project without --attach: open headless, close without saving.
        Project
    }

    public sealed class CliOptions
    {
        public int TiaVersion;              // version this binary serves
        public AttachMode Mode;
        public int? Pid;                    // --pid (only with --attach)
        public string ProjectPath;          // --project (null in pure attach)
        public string PlcName;              // --plc (default PLC_1)
        public string OutDir;               // --out (null only for --dry-run)
        public List<string> Include;        // canonical order, deduplicated
        public List<string> BlockPatterns;  // --blocks globs (null = all)
        public bool SkipProtected;          // accepted; behaviour is always skip+report (B3)
        public bool Json;                   // summary JSON to stdout, log to stderr (B2)
        public bool DryRun;

        public bool Includes(string kind)
        {
            return Include != null && Include.Contains(kind);
        }
    }

    public sealed class CliParseResult
    {
        public CliOptions Options;  // null when Error/ShowHelp
        public string Error;        // usage error text (exit 2)
        public bool ShowHelp;
    }

    public static class CliParser
    {
        // Canonical --include values, in manifest echo order (M5 §8.2).
        public static readonly string[] IncludeValues =
            new string[] { "blocks", "types", "tags", "sources", "hw" };

        public static CliParseResult Parse(string[] args, int buildTiaVersion)
        {
            var o = new CliOptions();
            o.TiaVersion = buildTiaVersion;
            o.Mode = AttachMode.Auto;
            o.PlcName = "PLC_1";
            o.Include = new List<string>(new string[] { "blocks", "types", "tags" });
            bool attach = false;
            bool includeSeen = false;
            if (args == null) args = new string[0];
            for (int i = 0; i < args.Length; i++)
            {
                string a = args[i];
                if (a == "--help" || a == "-h" || a == "/?")
                {
                    return new CliParseResult { ShowHelp = true };
                }
                else if (a == "--attach") attach = true;
                else if (a == "--dry-run") o.DryRun = true;
                else if (a == "--json") o.Json = true;
                else if (a == "--skip-protected") o.SkipProtected = true;
                else if (a == "--compile")
                {
                    return Error("--compile is not supported: the compile API is "
                        + "not proven on a real rig and compiling changes project state "
                        + "(OQ-453, decided A 2026-12-17). Compile in TIA Portal, then re-run the export.");
                }
                else if (a == "--tia-version" || a == "--pid" || a == "--project"
                    || a == "--plc" || a == "--out" || a == "--include" || a == "--blocks")
                {
                    if (i + 1 >= args.Length || string.IsNullOrEmpty(args[i + 1]))
                        return Error("option " + a + " needs a value.");
                    string v = args[++i];
                    if (a == "--tia-version")
                    {
                        int n;
                        if (!int.TryParse(v, out n))
                            return Error("--tia-version needs a number, got \"" + v + "\".");
                        if (n != buildTiaVersion)
                        {
                            return Error("this binary serves TIA version " + buildTiaVersion
                                + " only (one binary, one version); --tia-version " + n
                                + " needs vcs-tia-export-v" + n + ".exe instead. "
                                + "No other version's DLLs are loaded silently.");
                        }
                        o.TiaVersion = n;
                    }
                    else if (a == "--pid")
                    {
                        int n;
                        if (!int.TryParse(v, out n) || n <= 0)
                            return Error("--pid needs a positive process id, got \"" + v + "\".");
                        o.Pid = n;
                    }
                    else if (a == "--project") o.ProjectPath = v;
                    else if (a == "--plc") o.PlcName = v;
                    else if (a == "--out") o.OutDir = v;
                    else if (a == "--include")
                    {
                        List<string> parsed;
                        string err = ParseInclude(v, out parsed);
                        if (err != null) return Error(err);
                        o.Include = parsed;
                        includeSeen = true;
                    }
                    else if (a == "--blocks")
                    {
                        List<string> parsed;
                        string err = ParseBlocks(v, out parsed);
                        if (err != null) return Error(err);
                        o.BlockPatterns = parsed;
                    }
                }
                else
                {
                    return Error("unknown argument: " + a);
                }
            }
            if (o.Pid != null && !attach)
                return Error("--pid is only valid together with --attach.");
            if (attach) o.Mode = AttachMode.Attach;
            else if (o.ProjectPath != null) o.Mode = AttachMode.Project;
            else o.Mode = AttachMode.Auto;
            if (o.Mode == AttachMode.Auto && o.ProjectPath == null)
            {
                return Error("give --project <file> (open headless, or attach when that "
                    + "project is already open in TIA), or --attach to use the project "
                    + "open in a running TIA.");
            }
            if (string.IsNullOrEmpty(o.OutDir) && !o.DryRun)
                return Error("--out <dir> is required (except with --dry-run).");
            if (string.IsNullOrEmpty(o.PlcName))
                return Error("--plc must not be empty.");
            if (!includeSeen)
            {
                // Default already set above; keep it explicit for readers.
                o.Include = new List<string>(new string[] { "blocks", "types", "tags" });
            }
            return new CliParseResult { Options = o };
        }

        private static CliParseResult Error(string message)
        {
            return new CliParseResult { Error = message };
        }

        private static string ParseInclude(string value, out List<string> result)
        {
            result = new List<string>();
            var wanted = new List<string>();
            foreach (string part in value.Split(','))
            {
                string p = part.Trim().ToLowerInvariant();
                if (p.Length == 0)
                    return "--include has an empty value in \"" + value + "\".";
                bool known = false;
                foreach (string k in IncludeValues) if (k == p) known = true;
                if (!known)
                {
                    return "unknown --include value \"" + p + "\" (allowed: "
                        + string.Join(",", IncludeValues) + ").";
                }
                if (!wanted.Contains(p)) wanted.Add(p);
            }
            if (wanted.Count == 0) return "--include must name at least one kind.";
            // Canonical order regardless of the order typed.
            foreach (string k in IncludeValues) if (wanted.Contains(k)) result.Add(k);
            return null;
        }

        private static string ParseBlocks(string value, out List<string> result)
        {
            result = new List<string>();
            foreach (string part in value.Split(','))
            {
                string p = part.Trim();
                if (p.Length == 0)
                    return "--blocks has an empty pattern in \"" + value + "\".";
                result.Add(p);
            }
            if (result.Count == 0) return "--blocks must name at least one pattern.";
            return null;
        }

        public static string Usage(int buildTiaVersion)
        {
            string exe = "vcs-tia-export-v" + buildTiaVersion + ".exe";
            return
                "usage: " + exe + " --tia-version " + buildTiaVersion
                + " (--attach [--pid N] | --project <file>) --plc \"PLC_1\" --out <dir>\n"
                + "               [--include blocks,types,tags,sources,hw] [--blocks \"FB_*,OB1\"]\n"
                + "               [--skip-protected] [--json] [--dry-run]\n"
                + "  --tia-version  must match this binary (one binary, one version)\n"
                + "  --attach       attach to a running TIA (never closed afterwards);\n"
                + "                 with --project, that project must be the open one;\n"
                + "                 --pid picks one TIA process when several run\n"
                + "  --project      open the project headless, close WITHOUT saving;\n"
                + "                 neither flag: attach if that project is open in TIA,\n"
                + "                 else open headless (several TIA processes -> fail)\n"
                + "  --plc          PLC CPU DeviceItem name (default: PLC_1)\n"
                + "  --out          output folder (manifest.json + plc/<PLC>/...)\n"
                + "  --include      kinds to export (default: blocks,types,tags);\n"
                + "                 sources/hw are reported, not silently dropped (OQ-453)\n"
                + "  --blocks       comma-separated name globs for blocks (OB1 matches\n"
                + "                 the OB with Number 1, usually named Main)\n"
                + "  --skip-protected  know-how protected blocks are always skipped and\n"
                + "                 reported (TIA-W010); the flag changes nothing\n"
                + "  --json         summary JSON to stdout, human log to stderr\n"
                + "  --dry-run      environment checks only (group, DLLs, TIA processes)\n"
                + "  --help         print this usage\n"
                + "Read-only: no Save/Import/Download/Compile. TIA must be Offline.\n"
                + "Exit codes: 0 = everything selected exported (protected skips\n"
                + "  reported as TIA-W010 still exit 0), or --dry-run passed;\n"
                + "  1 = run incomplete/failed; 2 = usage/bootstrap error.";
        }
    }
}
