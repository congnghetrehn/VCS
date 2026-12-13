// Manifest.cs -- manifest.json schema v2 (M5 §8.3 + tier C C2/OQ-450,
// decided A 2026-12-13). Fixes the four T-003 v5 deviations: files[].name
// is the real object name ("Main", not "OB1"), language is filled or
// null with a warning, options echoes the full CLI, and no absolute
// project path is written (project file name only; a rooted --out is
// echoed by folder name only). The importer reads only tiaVersion /
// exporterVersion / exportedAtUtc / files[].path+sha256, so schema v2
// stays readable by P5.7/P5.8. Deterministic: files sorted ordinal by
// path; the only time-varying field is exportedAtUtc, supplied by the
// caller so tests are byte-exact. C# 5 only.

using System;
using System.Collections.Generic;
using System.Text;

namespace VCS.TiaExport.Core
{
    public sealed class ManifestFileEntry
    {
        public string Path;
        public string Sha256;
        public string Kind;       // block | type | tagTable | source
        public string BlockType;  // .NET type simple name (blocks; else null)
        public string Language;   // programming language or null
        public string Name;       // real object name
        public int? Number;
    }

    public sealed class ManifestSkippedEntry
    {
        public string Name;
        public string Kind;
        public string Reason;     // carries TIA-W010 when Export failed

        public ManifestSkippedEntry(string name, string kind, string reason)
        {
            Name = name;
            Kind = kind;
            Reason = reason;
        }
    }

    public sealed class ManifestOptionsEcho
    {
        public int TiaVersion;
        public string Mode;             // auto | attach | project
        public int? Pid;
        public string ProjectFileName;  // file name only, never a full path
        public string Plc;
        public string Out;              // as given, or folder name when rooted
        public List<string> Include;
        public List<string> Blocks;     // null = all blocks
        public bool SkipProtected;
        public bool Json;
        public bool DryRun;

        public static ManifestOptionsEcho FromCli(CliOptions o)
        {
            var echo = new ManifestOptionsEcho();
            echo.TiaVersion = o.TiaVersion;
            echo.Mode = o.Mode == AttachMode.Attach ? "attach"
                : o.Mode == AttachMode.Project ? "project" : "auto";
            echo.Pid = o.Pid;
            echo.ProjectFileName = o.ProjectPath == null
                ? null : LastSegment(o.ProjectPath);
            echo.Plc = o.PlcName;
            echo.Out = o.OutDir == null ? null
                : IsRooted(o.OutDir) ? LastSegment(TrimTrailingSeparators(o.OutDir))
                : o.OutDir;
            echo.Include = o.Include == null ? new List<string>() : new List<string>(o.Include);
            echo.Blocks = o.BlockPatterns == null ? null : new List<string>(o.BlockPatterns);
            echo.SkipProtected = o.SkipProtected;
            echo.Json = o.Json;
            echo.DryRun = o.DryRun;
            return echo;
        }

        private static bool IsRooted(string path)
        {
            if (path.StartsWith("/") || path.StartsWith("\\")) return true;
            // Windows drive root, e.g. C:\ or C:/ -- checked by hand so
            // Core behaves the same on Linux test runners.
            return path.Length >= 3 && char.IsLetter(path[0]) && path[1] == ':'
                && (path[2] == '\\' || path[2] == '/');
        }

        private static string TrimTrailingSeparators(string path)
        {
            int end = path.Length;
            while (end > 1 && (path[end - 1] == '\\' || path[end - 1] == '/')) end--;
            return path.Substring(0, end);
        }

        private static string LastSegment(string path)
        {
            int cut = Math.Max(path.LastIndexOf('\\'), path.LastIndexOf('/'));
            return cut >= 0 ? path.Substring(cut + 1) : path;
        }
    }

    public sealed class ManifestData
    {
        public string TiaVersion;       // adapter label, e.g. from VersionInfo
        public string ExportedAtUtc;    // ISO UTC seconds + Z, from caller
        public string ProjectName;
        public string PlcName;
        public string PlcType;          // "unknown" until proven readable
        public string PlcOrderNumber;   // "unknown" until proven readable
        public string PlcFirmware;      // "unknown" until proven readable
        public string PlcIp;            // null = omitted (optional in §8.3)
        public ManifestOptionsEcho Options;
        public List<ManifestFileEntry> Files = new List<ManifestFileEntry>();
        public List<ManifestSkippedEntry> Skipped = new List<ManifestSkippedEntry>();
        public List<string> Warnings = new List<string>();
    }

    public static class ManifestWriter
    {
        public static string Write(ManifestData m)
        {
            var files = new List<ManifestFileEntry>(m.Files);
            files.Sort(delegate(ManifestFileEntry a, ManifestFileEntry b)
            {
                return string.CompareOrdinal(a.Path, b.Path);
            });
            var sb = new StringBuilder();
            sb.Append("{\n");
            sb.Append("  \"schemaVersion\": " + ExporterInfo.ManifestSchemaVersion + ",\n");
            sb.Append("  \"exporterVersion\": " + JsonText.Str(ExporterInfo.Version) + ",\n");
            sb.Append("  \"tiaVersion\": " + JsonText.Str(m.TiaVersion) + ",\n");
            sb.Append("  \"exportedAtUtc\": " + JsonText.Str(m.ExportedAtUtc) + ",\n");
            sb.Append("  \"project\": {\n");
            sb.Append("    \"name\": " + JsonText.Str(m.ProjectName) + "\n");
            sb.Append("  },\n");
            sb.Append("  \"plc\": {\n");
            sb.Append("    \"name\": " + JsonText.Str(m.PlcName) + ",\n");
            sb.Append("    \"type\": " + JsonText.Str(m.PlcType) + ",\n");
            sb.Append("    \"orderNumber\": " + JsonText.Str(m.PlcOrderNumber) + ",\n");
            sb.Append("    \"firmware\": " + JsonText.Str(m.PlcFirmware));
            if (!string.IsNullOrEmpty(m.PlcIp))
                sb.Append(",\n    \"ip\": " + JsonText.Str(m.PlcIp));
            sb.Append("\n  },\n");
            AppendOptions(sb, m.Options);
            sb.Append("  \"files\": [");
            for (int i = 0; i < files.Count; i++)
            {
                ManifestFileEntry f = files[i];
                if (i > 0) sb.Append(",");
                sb.Append("\n    {\n");
                sb.Append("      \"path\": " + JsonText.Str(f.Path) + ",\n");
                sb.Append("      \"sha256\": " + JsonText.Str(f.Sha256) + ",\n");
                sb.Append("      \"kind\": " + JsonText.Str(f.Kind) + ",\n");
                sb.Append("      \"blockType\": " + JsonText.Str(f.BlockType) + ",\n");
                sb.Append("      \"language\": " + JsonText.Str(f.Language) + ",\n");
                sb.Append("      \"name\": " + JsonText.Str(f.Name) + ",\n");
                sb.Append("      \"number\": " + JsonText.Int(f.Number) + "\n");
                sb.Append("    }");
            }
            if (files.Count > 0) sb.Append("\n  ");
            sb.Append("],\n");
            sb.Append("  \"skipped\": [");
            for (int i = 0; i < m.Skipped.Count; i++)
            {
                ManifestSkippedEntry s = m.Skipped[i];
                if (i > 0) sb.Append(",");
                sb.Append("\n    {\n");
                sb.Append("      \"name\": " + JsonText.Str(s.Name) + ",\n");
                sb.Append("      \"kind\": " + JsonText.Str(s.Kind) + ",\n");
                sb.Append("      \"reason\": " + JsonText.Str(s.Reason) + "\n");
                sb.Append("    }");
            }
            if (m.Skipped.Count > 0) sb.Append("\n  ");
            sb.Append("],\n");
            sb.Append("  \"warnings\": [");
            for (int i = 0; i < m.Warnings.Count; i++)
            {
                if (i > 0) sb.Append(",");
                sb.Append("\n    " + JsonText.Str(m.Warnings[i]));
            }
            if (m.Warnings.Count > 0) sb.Append("\n  ");
            sb.Append("]\n");
            sb.Append("}\n");
            return sb.ToString();
        }

        private static void AppendOptions(StringBuilder sb, ManifestOptionsEcho o)
        {
            sb.Append("  \"options\": {\n");
            if (o == null)
            {
                sb.Append("  },\n");
                return;
            }
            sb.Append("    \"tiaVersion\": " + o.TiaVersion + ",\n");
            sb.Append("    \"mode\": " + JsonText.Str(o.Mode) + ",\n");
            sb.Append("    \"pid\": " + JsonText.Int(o.Pid) + ",\n");
            sb.Append("    \"project\": " + JsonText.Str(o.ProjectFileName) + ",\n");
            sb.Append("    \"plc\": " + JsonText.Str(o.Plc) + ",\n");
            sb.Append("    \"out\": " + JsonText.Str(o.Out) + ",\n");
            sb.Append("    \"include\": " + StringArray(o.Include) + ",\n");
            sb.Append("    \"blocks\": "
                + (o.Blocks == null ? "null" : StringArray(o.Blocks)) + ",\n");
            sb.Append("    \"skipProtected\": " + JsonText.Bool(o.SkipProtected) + ",\n");
            sb.Append("    \"json\": " + JsonText.Bool(o.Json) + ",\n");
            sb.Append("    \"dryRun\": " + JsonText.Bool(o.DryRun) + "\n");
            sb.Append("  },\n");
        }

        private static string StringArray(List<string> values)
        {
            if (values == null) return "[]";
            var parts = new List<string>();
            foreach (string v in values) parts.Add(JsonText.Str(v));
            return "[" + string.Join(", ", parts.ToArray()) + "]";
        }
    }

    // Machine-readable run summary for --json (tier B B2 / OQ-452):
    // printed to stdout while the human log goes to stderr.
    public static class SummaryJson
    {
        public static string Build(int exported, int skipped, int warnings,
            string manifestPath, int exitCode)
        {
            return "{"
                + "\"exported\": " + exported
                + ", \"skipped\": " + skipped
                + ", \"warnings\": " + warnings
                + ", \"manifest\": " + JsonText.Str(manifestPath)
                + ", \"exitCode\": " + exitCode
                + "}";
        }
    }

    // Exit-code rule (docs/plans/P5.6-plan.md/§4, tier B B4 / OQ-452):
    // 2 = usage/bootstrap, 1 = incomplete/failed, 0 = everything
    // selected exported. Skips caused only by TIA-W010 (know-how
    // protected / Export threw) are reported but still exit 0 -- a
    // protected block is a legitimate outcome of a real project.
    // Hard skips (filter matched nothing, requested sources not
    // implemented) and failures exit 1.
    public sealed class RunOutcome
    {
        public bool BootstrapFailed;
        public bool Completed;
        public int Failures;
        public int HardSkips;
    }

    public static class ExitCodes
    {
        public static int Determine(RunOutcome o)
        {
            if (o.BootstrapFailed) return 2;
            if (!o.Completed) return 1;
            if (o.Failures > 0) return 1;
            if (o.HardSkips > 0) return 1;
            return 0;
        }
    }
}
