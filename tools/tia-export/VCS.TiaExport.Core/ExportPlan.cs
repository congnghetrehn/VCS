// ExportPlan.cs -- pure selection + file naming for the exporter
// (docs/plans/P5.6-plan.md/§4): --blocks glob filtering (OB1 matches the
// OB with Number 1, usually named Main -- F-005), deterministic relative
// paths under plc/<PLC>/, Windows-safe file names, and loud collision
// detection (tier B B7 / OQ-454: never overwrite silently). C# 5 only.

using System;
using System.Collections.Generic;

namespace VCS.TiaExport.Core
{
    // One enumerated object in the PLC, described without any Siemens
    // type so selection/naming is testable without TIA.
    public sealed class ExportItem
    {
        public string Kind;        // "block" | "type" | "tagTable" | "source"
        public string Name;        // real object name (e.g. "Main", not "OB1")
        public string[] GroupPath; // group names below the root group (may be empty)
        public string BlockType;   // .NET type simple name (blocks; else null)
        public int? Number;        // block number when readable
        public object Tag;         // adapter's opaque handle to the real object

        public ExportItem(string kind, string name, string[] groupPath)
        {
            Kind = kind;
            Name = name;
            GroupPath = groupPath ?? new string[0];
        }

        public string Describe()
        {
            string g = GroupPath.Length == 0 ? "" : string.Join("/", GroupPath) + "/";
            return Kind + " \"" + g + Name + "\"";
        }
    }

    public sealed class PlannedExport
    {
        public ExportItem Item;
        public string RelPath; // forward slashes, relative to --out
    }

    public sealed class PlanResult
    {
        public List<PlannedExport> Planned = new List<PlannedExport>();
        public List<string> Warnings = new List<string>();
        // Non-null when two items would write the same file: the caller
        // must fail (exit 1) naming both, never overwrite (B7).
        public string CollisionError;
    }

    public static class Glob
    {
        // Case-insensitive glob: '*' = any run, '?' = one character.
        // Iterative two-pointer match (no recursion, no regex).
        public static bool Matches(string pattern, string value)
        {
            if (pattern == null || value == null) return false;
            int p = 0, v = 0, starP = -1, starV = 0;
            while (v < value.Length)
            {
                if (p < pattern.Length
                    && (pattern[p] == '?'
                        || char.ToUpperInvariant(pattern[p]) == char.ToUpperInvariant(value[v])))
                {
                    p++; v++;
                }
                else if (p < pattern.Length && pattern[p] == '*')
                {
                    starP = p++; starV = v;
                }
                else if (starP >= 0)
                {
                    p = starP + 1; v = ++starV;
                }
                else return false;
            }
            while (p < pattern.Length && pattern[p] == '*') p++;
            return p == pattern.Length;
        }
    }

    public static class BlockSelection
    {
        // Select blocks matching any --blocks pattern. The exact pattern
        // "OB1" is special (F-005): it selects the single best OB1
        // candidate by the v5 priority -- named OB1; else OB type +
        // Number 1 (preferring "Main"); else Number 1 named Main; else
        // any Main -- because Number 1 alone is not unique. Returns the
        // selected items in enumeration order; unmatchedPatterns lists
        // patterns that matched nothing (caller fails loudly, exit 1).
        public static List<ExportItem> Select(
            List<ExportItem> blocks, List<string> patterns,
            out List<string> unmatchedPatterns)
        {
            unmatchedPatterns = new List<string>();
            var selected = new List<ExportItem>();
            if (patterns == null)
            {
                selected.AddRange(blocks);
                return selected;
            }
            var chosen = new List<ExportItem>();
            foreach (string pattern in patterns)
            {
                bool matched = false;
                if (string.Equals(pattern, "OB1", StringComparison.OrdinalIgnoreCase))
                {
                    ExportItem ob1 = FindOb1(blocks);
                    if (ob1 != null)
                    {
                        matched = true;
                        if (!chosen.Contains(ob1)) chosen.Add(ob1);
                    }
                }
                else
                {
                    foreach (ExportItem b in blocks)
                    {
                        if (Glob.Matches(pattern, b.Name))
                        {
                            matched = true;
                            if (!chosen.Contains(b)) chosen.Add(b);
                        }
                    }
                }
                if (!matched) unmatchedPatterns.Add(pattern);
            }
            foreach (ExportItem b in blocks)
                if (chosen.Contains(b)) selected.Add(b);
            return selected;
        }

        public static ExportItem FindOb1(List<ExportItem> blocks)
        {
            foreach (ExportItem b in blocks)
                if (string.Equals(b.Name, "OB1", StringComparison.OrdinalIgnoreCase))
                    return b;
            ExportItem obNumberOne = null, obNumberOneMain = null;
            ExportItem numberOneMain = null, anyMain = null;
            foreach (ExportItem b in blocks)
            {
                bool isMain = string.Equals(b.Name, "Main", StringComparison.OrdinalIgnoreCase);
                if (isMain && anyMain == null) anyMain = b;
                if (b.Number == null || b.Number.Value != 1) continue;
                if (isMain && numberOneMain == null) numberOneMain = b;
                if (b.BlockType == "OB")
                {
                    if (isMain && obNumberOneMain == null) obNumberOneMain = b;
                    if (obNumberOne == null) obNumberOne = b;
                }
            }
            if (obNumberOneMain != null) return obNumberOneMain;
            if (obNumberOne != null) return obNumberOne;
            if (numberOneMain != null) return numberOneMain;
            return anyMain;
        }
    }

    public static class FileNaming
    {
        private static readonly string[] ReservedNames = new string[]
        {
            "CON", "PRN", "AUX", "NUL",
            "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
            "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9"
        };

        // Make one path segment Windows-safe: \ / : * ? " < > | and
        // control characters become '_', trailing dots/spaces are
        // trimmed, reserved device names get a '_' suffix. changed tells
        // the caller to warn with the original name (B7).
        public static string SanitizeSegment(string name, out bool changed)
        {
            changed = false;
            if (string.IsNullOrEmpty(name)) { changed = true; return "_"; }
            char[] chars = name.ToCharArray();
            for (int i = 0; i < chars.Length; i++)
            {
                char c = chars[i];
                if (c < 0x20 || c == '\\' || c == '/' || c == ':' || c == '*'
                    || c == '?' || c == '"' || c == '<' || c == '>' || c == '|')
                {
                    chars[i] = '_';
                    changed = true;
                }
            }
            string s = new string(chars);
            string trimmed = s.TrimEnd('.', ' ');
            if (trimmed.Length != s.Length) { changed = true; s = trimmed; }
            if (s.Length == 0) { changed = true; return "_"; }
            foreach (string r in ReservedNames)
            {
                if (string.Equals(s, r, StringComparison.OrdinalIgnoreCase))
                {
                    changed = true;
                    return s + "_";
                }
            }
            return s;
        }

        // Relative path for one item: plc/<PLC>/blocks/<group...>/<Name>.xml,
        // types/, tags/, sources/<Name>.scl (M5 §8.3).
        public static string RelPathFor(string plcName, ExportItem item, List<string> warnings)
        {
            bool changed;
            string plc = SanitizeSegment(plcName, out changed);
            if (changed && warnings != null)
                warnings.Add("PLC name \"" + plcName + "\" is not a safe folder name; using \""
                    + plc + "\".");
            string folder;
            string ext;
            if (item.Kind == "block") { folder = "blocks"; ext = ".xml"; }
            else if (item.Kind == "type") { folder = "types"; ext = ".xml"; }
            else if (item.Kind == "tagTable") { folder = "tags"; ext = ".xml"; }
            else if (item.Kind == "source") { folder = "sources"; ext = ".scl"; }
            else throw new ArgumentException("unknown export kind: " + item.Kind);
            var parts = new List<string>();
            parts.Add("plc"); parts.Add(plc); parts.Add(folder);
            foreach (string g in item.GroupPath)
            {
                string seg = SanitizeSegment(g, out changed);
                if (changed && warnings != null)
                    warnings.Add("group name \"" + g + "\" (" + item.Describe()
                        + ") is not a safe folder name; using \"" + seg + "\".");
                parts.Add(seg);
            }
            string file = SanitizeSegment(item.Name, out changed);
            if (changed && warnings != null)
                warnings.Add("object name \"" + item.Name + "\" (" + item.Describe()
                    + ") is not a safe file name; using \"" + file + ext + "\".");
            parts.Add(file + ext);
            return string.Join("/", parts.ToArray());
        }

        // Plan all items: deterministic order (ordinal by relative path),
        // collision detection case-insensitive (Windows file system).
        public static PlanResult Plan(string plcName, List<ExportItem> items)
        {
            var result = new PlanResult();
            var byPath = new Dictionary<string, PlannedExport>(
                StringComparer.OrdinalIgnoreCase);
            foreach (ExportItem item in items)
            {
                string rel = RelPathFor(plcName, item, result.Warnings);
                PlannedExport existing;
                if (byPath.TryGetValue(rel, out existing))
                {
                    result.CollisionError = "two objects would write the same file \""
                        + rel + "\": " + existing.Item.Describe() + " and "
                        + item.Describe() + ". Rename one in TIA; the exporter "
                        + "never overwrites silently.";
                    return result;
                }
                var planned = new PlannedExport { Item = item, RelPath = rel };
                byPath[rel] = planned;
                result.Planned.Add(planned);
            }
            result.Planned.Sort(delegate(PlannedExport a, PlannedExport b)
            {
                return string.CompareOrdinal(a.RelPath, b.RelPath);
            });
            return result;
        }
    }
}
