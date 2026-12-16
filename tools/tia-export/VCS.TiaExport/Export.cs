// Export.cs -- PLC/software navigation, enumeration, export, manifest.
// Navigation paths are inherited from the T-003 v5 prototype (proven
// on the real V21 rig): station vs CPU DeviceItem (F-001/F-002),
// GetService<SoftwareContainer> -> PlcSoftware (F-003), BlockGroup /
// TypeGroup / TagTableGroup (F-004), Export(FileInfo, ExportOptions)
// (F-009). New in P5.6: enumerate EVERYTHING (tier C C3/OQ-451)
// instead of v5's fixed 10 objects, group paths in file layout,
// --blocks/--include filtering via Core, manifest schema v2.
// Enumeration of all UDTs/tag tables and nested groups has no real
// sample yet (docs/plans/P5.6-plan.md/§5): it follows the proven
// recursive composition pattern and fails loudly with [BIND] evidence
// when a composition name differs -- never a silent partial export.
// C# 5 only.

using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Text;
using VCS.TiaExport.Core;

namespace VCS.TiaExport
{
    internal static partial class Program
    {
        // ---- hardware tree -> CPU item -> PlcSoftware (v5) -------------
        private sealed class TreeNode
        {
            public object Obj;
            public string Name;
            public string TypeName;
            public int Depth;
            public string Path;

            public TreeNode(object obj, string name, string typeName, int depth,
                string path)
            {
                Obj = obj;
                Name = name;
                TypeName = typeName;
                Depth = depth;
                Path = path;
            }
        }

        private const int MaxTreeDepth = 10;

        private static void CollectTreeNodes(object obj, string name, int depth,
            string path, List<TreeNode> nodes, List<object> visited)
        {
            foreach (object seen in visited)
            {
                if (object.ReferenceEquals(seen, obj))
                {
                    Warn("PLC", "hardware tree: object already visited at \""
                        + path + "\" (" + obj.GetType().FullName
                        + ") -- skipping to avoid a cycle.");
                    return;
                }
            }
            visited.Add(obj);
            nodes.Add(new TreeNode(obj, name, obj.GetType().FullName, depth, path));
            if (depth >= MaxTreeDepth)
            {
                Warn("PLC", "hardware tree: depth limit " + MaxTreeDepth
                    + " reached at \"" + path + "\" -- not descending further.");
                return;
            }
            if (TryProperty(obj.GetType(), "Items") == null) return;
            object items = null;
            if (!TryGetPropertyValue(obj, "Items", out items) || items == null)
            {
                Warn("PLC", "hardware tree: \"" + path + "\" has an Items "
                    + "property that could not be read -- treated as a leaf.");
                return;
            }
            foreach (object child in EnumerateObjects(items))
            {
                string childName = TryGetStringProperty(child, "Name") ?? "<no Name>";
                CollectTreeNodes(child, childName, depth + 1,
                    path + "/" + childName, nodes, visited);
            }
        }

        private static void FindPlcAndSoftware()
        {
            object devices = NeedPropertyValue(_project, "Devices", "Project.Devices");
            List<object> deviceList = EnumerateObjects(devices);
            var matchStations = new List<object>();
            var matchItems = new List<object>();
            var matchPaths = new List<string>();
            var treeLines = new List<string>();
            bool anyItemsReadable = false;
            foreach (object d in deviceList)
            {
                string deviceLabel = TryGetStringProperty(d, "Name") ?? "<no Name>";
                var nodes = new List<TreeNode>();
                var visited = new List<object>();
                CollectTreeNodes(d, deviceLabel, 0, deviceLabel, nodes, visited);
                if (nodes.Count > 1) anyItemsReadable = true;
                foreach (TreeNode n in nodes)
                {
                    string indent = new string(' ', n.Depth * 2);
                    string kind = n.Depth == 0 ? "station" : "item";
                    Log("PLC", indent + kind + ": \"" + n.Name + "\" ("
                        + n.TypeName + ").");
                    treeLines.Add(indent + kind + " \"" + n.Name + "\" ("
                        + n.TypeName + ")");
                    if (n.Depth >= 1 && string.Equals(n.Name, _opt.PlcName,
                        StringComparison.OrdinalIgnoreCase))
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
                        + (TryGetStringProperty(matchStations[i], "Name")
                            ?? "<no Name>") + "\")");
                }
                Abort("PLC", "more than one hardware-tree node is named \""
                    + _opt.PlcName + "\": " + string.Join("; ", lines.ToArray())
                    + ". Rename the extra one(s) in TIA and re-run -- the "
                    + "exporter never guesses which PLC to export.");
                return;
            }
            if (matchItems.Count == 0)
            {
                string detail = "No station contains a CPU DeviceItem named \""
                    + _opt.PlcName + "\" at any depth.";
                if (!anyItemsReadable)
                    detail += " No Device.Items could be read at all.";
                detail += " Hardware tree:\n"
                    + string.Join("\n", treeLines.ToArray());
                Abort("PLC", detail);
                return;
            }
            _device = matchStations[0];
            _plcItem = matchItems[0];
            _plcItemPath = matchPaths[0];
            Info("PLC", "PLC item found: \"" + _opt.PlcName + "\" ("
                + _plcItem.GetType().FullName + ") at \"" + _plcItemPath
                + "\" in station \""
                + (TryGetStringProperty(_device, "Name") ?? "<no Name>") + "\".");
            _software = FindSoftwareObject(_plcItem);
            if (_software == null)
            {
                throw new BootstrapException("PLC software object not found "
                    + "under device \"" + _opt.PlcName + "\": neither "
                    + "GetService<SoftwareContainer>() -> .Software nor the "
                    + "fallback GetService<PlcSoftware>() returned a "
                    + "PlcSoftware for the CPU item \"" + _plcItemPath
                    + "\". See the [BIND] lines above; send the log back.");
            }
            Info("PLC", "software object: " + _software.GetType().FullName + ".");
        }

        private static object FindSoftwareObject(object plcItem)
        {
            string containerError = null;
            string directError = null;
            Type containerType = FindTypeByFullName(
                "Siemens.Engineering.HW.Features.SoftwareContainer");
            if (containerType == null)
            {
                Log("BIND", "service type Siemens.Engineering.HW.Features."
                    + "SoftwareContainer NOT found in the loaded assemblies "
                    + "-- listing every loaded type whose name contains "
                    + "'SoftwareContainer':");
                ListLoadedTypeNamesContaining("SoftwareContainer");
                containerError = "SoftwareContainer type not found in loaded assemblies";
            }
            else
            {
                Log("BIND", "service type resolved: " + containerType.FullName
                    + " (assembly " + containerType.Assembly.GetName().Name + ").");
                object container = null;
                containerError = TryInvokeGetService(plcItem, containerType,
                    out container);
                if (container == null)
                {
                    Log("BIND", "GetService<" + containerType.FullName
                        + "> returned null or threw: " + containerError);
                }
                else
                {
                    Log("BIND", "GetService<SoftwareContainer> -> "
                        + container.GetType().FullName + ".");
                    object sw = null;
                    if (!TryGetPropertyValue(container, "Software", out sw)
                        || sw == null)
                    {
                        Log("BIND", "SoftwareContainer.Software is missing or null.");
                        containerError = "SoftwareContainer.Software missing or null";
                    }
                    else
                    {
                        Log("BIND", "SoftwareContainer.Software -> "
                            + sw.GetType().FullName + ".");
                        if (sw.GetType().FullName.Contains("PlcSoftware"))
                            return sw;
                        containerError = "SoftwareContainer.Software is "
                            + sw.GetType().FullName + ", not a PlcSoftware";
                        Log("BIND", containerError + ".");
                    }
                }
            }
            Type plcSoftwareType = FindTypeByFullName(
                "Siemens.Engineering.SW.PlcSoftware");
            if (plcSoftwareType == null)
            {
                Log("BIND", "fallback service type Siemens.Engineering.SW."
                    + "PlcSoftware NOT found -- listing candidates:");
                ListLoadedTypeNamesContaining("PlcSoftware");
                directError = "PlcSoftware type not found in loaded assemblies";
            }
            else
            {
                Log("BIND", "fallback service type resolved: "
                    + plcSoftwareType.FullName + ".");
                object direct = null;
                directError = TryInvokeGetService(plcItem, plcSoftwareType,
                    out direct);
                if (direct != null)
                {
                    Log("BIND", "software object via fallback "
                        + "GetService<PlcSoftware> -> "
                        + direct.GetType().FullName + ".");
                    return direct;
                }
                Log("BIND", "fallback GetService<" + plcSoftwareType.FullName
                    + "> returned null or threw: " + directError);
            }
            Log("BIND", "software object NOT found: path A failed: "
                + (containerError ?? "?") + "; path B failed: "
                + (directError ?? "?") + ".");
            return null;
        }

        private static void CheckOnline()
        {
            // VERIFY (O-001): IsOnline was not readable in v5. Probe and
            // warn; never claim online is blocked. Docs require manual
            // Offline. If detected online: TIA-E010, stop at once.
            bool? online = TryReadBoolProperty(_software, "IsOnline");
            if (online == null) online = TryReadBoolProperty(_plcItem, "IsOnline");
            if (online == null) online = TryReadBoolProperty(_device, "IsOnline");
            if (online == true)
            {
                Abort("TIA-E010", "TIA is ONLINE (detected via the IsOnline "
                    + "probe). Switch TIA to Offline and re-run. The "
                    + "exporter never exports while online. If this "
                    + "detection is a false positive, send the log back.");
                return;
            }
            if (online == false)
                Info("ONLINE", "online probe: IsOnline=false -- proceeding.");
            else
                Warn("ONLINE", "online state could not be determined (no "
                    + "IsOnline property -- O-001). Proceeding; make sure "
                    + "TIA is Offline. If TIA is online, exports will fail "
                    + "and the log will show it.");
        }

        // ---- hardware metadata (unknown until proven, O-002) -----------
        private static string ReadHardwareString(object[] objects,
            string[] candidates, string fieldLabel)
        {
            foreach (object obj in objects)
            {
                if (obj == null) continue;
                foreach (string name in candidates)
                {
                    string s = TryGetStringOrEnumProperty(obj, name);
                    if (!string.IsNullOrEmpty(s)) return s;
                }
            }
            Warn("PLC", fieldLabel + " could not be read (O-002) -- recording "
                + "\"unknown\". Property names of the CPU item are dumped "
                + "in the [BIND] log for follow-up.");
            return "unknown";
        }

        private static string ReadOrderNumber()
        {
            foreach (object obj in new[] { _plcItem, _device })
            {
                if (obj == null) continue;
                string s = TryGetStringOrEnumProperty(obj, "TypeIdentifier");
                if (!string.IsNullOrEmpty(s)) return s;
                try
                {
                    MethodInfo getAttr = TryMethod(obj.GetType(), "GetAttribute",
                        new Type[] { typeof(string) });
                    if (getAttr != null)
                    {
                        object result = InvokeUnwrap(getAttr, obj, "TypeIdentifier");
                        if (result != null)
                        {
                            string conv = result as string
                                ?? Convert.ToString(result);
                            if (!string.IsNullOrEmpty(conv)
                                && conv != result.GetType().FullName)
                                return conv;
                        }
                    }
                }
                catch { /* fall through to unknown */ }
            }
            Warn("PLC", "orderNumber (TypeIdentifier/MLFB) could not be read "
                + "(O-002) -- recording \"unknown\".");
            return "unknown";
        }

        // Probe dump for the O-002 follow-up: property NAMES only (no
        // values), so the next fix is based on evidence from a real run.
        private static void DumpPropertyNames(string label, object obj)
        {
            if (obj == null) return;
            var names = new List<string>();
            try
            {
                foreach (PropertyInfo p in obj.GetType().GetProperties())
                    names.Add(p.Name);
            }
            catch { /* best effort probe */ }
            names.Sort(StringComparer.Ordinal);
            Log("BIND", label + " properties (" + obj.GetType().FullName + "): "
                + string.Join(", ", names.ToArray()));
        }

        // ---- enumeration ------------------------------------------------
        private static List<ExportItem> EnumerateBlocks()
        {
            object blockGroup = NeedPropertyValue(_software, "BlockGroup",
                "PlcSoftware.BlockGroup");
            var acc = new List<ExportItem>();
            var visited = new List<object>();
            CollectBlocksRecursive(blockGroup, new string[0], acc, visited, 0);
            return acc;
        }

        private static void CollectBlocksRecursive(object group, string[] groupPath,
            List<ExportItem> acc, List<object> visited, int depth)
        {
            if (group == null || depth > 32) return;
            foreach (object v in visited)
                if (object.ReferenceEquals(v, group)) return;
            visited.Add(group);
            object blocks;
            if (TryGetPropertyValue(group, "Blocks", out blocks))
            {
                foreach (object b in EnumerateObjects(blocks))
                {
                    string name = TryGetStringProperty(b, "Name");
                    if (name == null)
                    {
                        Warn("EXPORT", "block without readable Name in group \""
                            + string.Join("/", groupPath) + "\" ("
                            + b.GetType().FullName + ") -- skipped loudly, "
                            + "not exported.");
                        _skipped.Add(new ManifestSkippedEntry(
                            "<no Name>", "block",
                            "TIA-W010: block Name property unreadable ("
                            + b.GetType().FullName + ")"));
                        continue;
                    }
                    int? number = null;
                    object numObj;
                    if (TryGetPropertyValue(b, "Number", out numObj)
                        && numObj != null)
                    {
                        try { number = Convert.ToInt32(numObj); }
                        catch { number = null; }
                    }
                    acc.Add(new ExportItem("block", name, groupPath)
                    {
                        BlockType = b.GetType().Name,
                        Number = number,
                        Tag = b
                    });
                }
            }
            else
            {
                Warn("EXPORT", "BlockGroup object " + group.GetType().FullName
                    + " has no Blocks property -- only Groups will be scanned.");
            }
            object groups = NeedPropertyValue(group, "Groups",
                "BlockGroup.Groups (M5 §8.2)");
            foreach (object sub in EnumerateObjects(groups))
            {
                string subName = TryGetStringProperty(sub, "Name");
                if (subName == null)
                {
                    Warn("EXPORT", "block group without readable Name ("
                        + sub.GetType().FullName + ") -- using \"<group>\" "
                        + "as its folder name.");
                    subName = "<group>";
                }
                var childPath = new List<string>(groupPath);
                childPath.Add(subName);
                CollectBlocksRecursive(sub, childPath.ToArray(), acc, visited,
                    depth + 1);
            }
        }

        // Enumerate every item of a type/tag container. The container
        // shapes proven in v5: UDTs reachable via PlcTypes/PlcTypeGroup/
        // TypeGroup scan; tag tables via TagTableGroup.TagTables.
        // Enumerating ALL of them (and nested user groups) is new
        // (plan §5): walk compositions named itemProp ("Types" /
        // "TagTables") plus "Groups" recursively; an element with a
        // readable itemProp/Groups collection is a subgroup, otherwise
        // a leaf item. Zero items is a warning, not silence.
        private static List<ExportItem> EnumerateContainerItems(
            string kind, string[] containerCandidates, string itemProp,
            string what)
        {
            object container = null;
            string usedCandidate = null;
            foreach (string candidate in containerCandidates)
            {
                object c;
                if (TryGetPropertyValue(_software, candidate, out c) && c != null)
                {
                    container = c;
                    usedCandidate = candidate;
                    break;
                }
            }
            if (container == null)
            {
                if (kind == "tagTable")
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
                }
                throw new BootstrapException("no " + what + " container found on "
                    + _software.GetType().FullName + " (tried properties: "
                    + string.Join(", ", containerCandidates)
                    + "). Send the [BIND] log back so the navigation can be fixed.");
            }
            Log("BIND", what + " container via software property " + usedCandidate
                + " (" + container.GetType().FullName + ").");
            var acc = new List<ExportItem>();
            var visited = new List<object>();
            CollectContainerRecursive(container, kind, itemProp, new string[0],
                acc, visited, 0, true);
            if (acc.Count == 0)
                Warn("EXPORT", "no " + what + " enumerated from container "
                    + usedCandidate + " -- if the project has " + what
                    + "s, the composition name differs; send the log back.");
            return acc;
        }

        private static void CollectContainerRecursive(object node, string kind,
            string itemProp, string[] groupPath, List<ExportItem> acc,
            List<object> visited, int depth, bool isRoot)
        {
            if (node == null || depth > 32) return;
            foreach (object v in visited)
                if (object.ReferenceEquals(v, node)) return;
            visited.Add(node);

            object items;
            bool hasItems = TryGetPropertyValue(node, itemProp, out items)
                && items != null;
            object groups;
            bool hasGroups = TryGetPropertyValue(node, "Groups", out groups)
                && groups != null;
            if (hasItems || hasGroups)
            {
                if (hasItems)
                {
                    foreach (object item in EnumerateObjects(items))
                        AddContainerItem(item, kind, itemProp, groupPath, acc,
                            visited, depth);
                }
                if (hasGroups)
                {
                    foreach (object sub in EnumerateObjects(groups))
                    {
                        string subName = TryGetStringProperty(sub, "Name")
                            ?? "<group>";
                        var childPath = new List<string>(groupPath);
                        childPath.Add(subName);
                        CollectContainerRecursive(sub, kind, itemProp,
                            childPath.ToArray(), acc, visited, depth + 1, false);
                    }
                }
                return;
            }
            // No composition on the node itself: it may be a collection
            // of items/groups (the v5 UDT scan shape), or a leaf.
            List<object> elements = EnumerateObjects(node);
            if (elements.Count > 0)
            {
                foreach (object element in elements)
                    AddContainerItem(element, kind, itemProp, groupPath, acc,
                        visited, depth);
                return;
            }
            if (!isRoot)
                AddLeafItem(node, kind, groupPath, acc);
        }

        private static void AddContainerItem(object item, string kind,
            string itemProp, string[] groupPath, List<ExportItem> acc,
            List<object> visited, int depth)
        {
            object probe;
            bool isGroup = (TryGetPropertyValue(item, itemProp, out probe)
                    && probe != null)
                || (TryGetPropertyValue(item, "Groups", out probe)
                    && probe != null);
            if (isGroup)
            {
                string subName = TryGetStringProperty(item, "Name") ?? "<group>";
                var childPath = new List<string>(groupPath);
                childPath.Add(subName);
                CollectContainerRecursive(item, kind, itemProp,
                    childPath.ToArray(), acc, visited, depth + 1, false);
            }
            else
            {
                AddLeafItem(item, kind, groupPath, acc);
            }
        }

        private static void AddLeafItem(object item, string kind,
            string[] groupPath, List<ExportItem> acc)
        {
            string name = TryGetStringProperty(item, "Name");
            if (name == null)
            {
                Warn("EXPORT", kind + " without readable Name ("
                    + item.GetType().FullName + ") -- skipped loudly.");
                _skipped.Add(new ManifestSkippedEntry("<no Name>", kind,
                    "TIA-W010: Name property unreadable ("
                    + item.GetType().FullName + ")"));
                return;
            }
            acc.Add(new ExportItem(kind, name, groupPath)
            {
                BlockType = null,
                Number = null,
                Tag = item
            });
        }

        // ---- export ------------------------------------------------------
        private static void ExportAll()
        {
            _exportStarted = true;
            Directory.CreateDirectory(_outFullPath);
            Info("EXPORT", "output folder: " + _outFullPath);
            DumpPropertyNames("CPU item", _plcItem);
            DumpPropertyNames("station", _device);

            var selected = new List<ExportItem>();
            if (_opt.Includes("blocks") || _opt.Includes("sources"))
            {
                List<ExportItem> blocks = EnumerateBlocks();
                var names = new List<string>();
                foreach (ExportItem b in blocks) names.Add(b.Name);
                Info("EXPORT", "blocks enumerated (BlockGroup.Groups): "
                    + blocks.Count + " -- " + string.Join(", ", names.ToArray()));
                List<string> unmatched;
                List<ExportItem> chosen = BlockSelection.Select(
                    blocks, _opt.BlockPatterns, out unmatched);
                if (unmatched.Count > 0)
                {
                    _hardSkips += unmatched.Count;
                    Fail("EXPORT", "--blocks pattern(s) matched no block: "
                        + string.Join(", ", unmatched.ToArray())
                        + ". Blocks seen: " + string.Join(", ", names.ToArray())
                        + ".");
                }
                if (_opt.Includes("blocks")) selected.AddRange(chosen);
                if (_opt.Includes("sources"))
                {
                    // GenerateSource is not proven (plan §5, B6/OQ-453):
                    // report every block, write no fake .scl, exit 1.
                    foreach (ExportItem b in chosen)
                    {
                        _skipped.Add(new ManifestSkippedEntry(b.Name, "source",
                            "sources not exported: GenerateSource API is not "
                            + "verified in P5.6 (OQ-453); no .scl file written"));
                    }
                    if (chosen.Count > 0)
                    {
                        _hardSkips += chosen.Count;
                        Warn("EXPORT", "--include sources: " + chosen.Count
                            + " block(s) reported in skipped[]; .scl source "
                            + "export is not implemented until the "
                            + "GenerateSource API is proven (OQ-453).");
                    }
                }
            }
            if (_opt.Includes("types"))
            {
                List<ExportItem> types = EnumerateContainerItems("type",
                    new[] { "PlcTypes", "PlcTypeGroup", "TypeGroup" },
                    "Types", "UDT");
                Info("EXPORT", "UDTs enumerated: " + types.Count + " -- "
                    + JoinNames(types));
                selected.AddRange(types);
            }
            if (_opt.Includes("tags"))
            {
                List<ExportItem> tables = EnumerateContainerItems("tagTable",
                    new[] { "TagTableGroup" }, "TagTables", "tag table");
                Info("EXPORT", "tag tables enumerated: " + tables.Count
                    + " -- " + JoinNames(tables));
                selected.AddRange(tables);
            }
            if (_opt.Includes("hw"))
            {
                Info("EXPORT", "--include hw: CPU metadata goes to manifest "
                    + "plc{} only in P5.6 (no hardware file; OQ-453).");
            }
            if (selected.Count == 0)
            {
                Fail("EXPORT", "nothing selected to export (include="
                    + string.Join(",", _opt.Include.ToArray())
                    + "); refusing to write an empty export as success.");
                return;
            }

            PlanResult plan = FileNaming.Plan(_opt.PlcName, selected);
            foreach (string w in plan.Warnings) Warn("EXPORT", w);
            if (plan.CollisionError != null)
            {
                Fail("EXPORT", plan.CollisionError);
                return;
            }
            foreach (PlannedExport planned in plan.Planned)
                ExportOne(planned);
            Info("EXPORT", "exported " + _exported.Count + ", skipped "
                + _skipped.Count + ".");
        }

        private static string JoinNames(List<ExportItem> items)
        {
            var names = new List<string>();
            foreach (ExportItem i in items) names.Add(i.Name);
            return string.Join(", ", names.ToArray());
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
                if (!ps[0].ParameterType.IsAssignableFrom(typeof(FileInfo)))
                    continue;
                if (chosen == null) chosen = m;
                if (ps[1].ParameterType.Name == "ExportOptions")
                {
                    chosen = m;
                    break;
                }
            }
            if (chosen == null)
                throw new BootstrapException(
                    "Export(FileInfo, ExportOptions) not found on "
                    + type.FullName + ". If this object kind exports "
                    + "differently, send the [BIND] log back.");
            if (chosen.GetParameters()[1].ParameterType.Name != "ExportOptions")
            {
                Warn("EXPORT", "Export on " + type.FullName
                    + " takes options of type "
                    + chosen.GetParameters()[1].ParameterType.FullName
                    + ", not ExportOptions -- using it anyway.");
            }
            Log("BIND", DescribeMethod(chosen));
            _exportMethods[type] = chosen;
            return chosen;
        }

        private static void ExportOne(PlannedExport planned)
        {
            ExportItem item = planned.Item;
            object obj = item.Tag;
            MethodInfo export;
            Type optionsType;
            try
            {
                export = ResolveExportMethod(obj);
                optionsType = export.GetParameters()[1].ParameterType;
            }
            catch (BootstrapException ex)
            {
                _skipped.Add(new ManifestSkippedEntry(item.Name, item.Kind,
                    "BOOT: " + ex.Message));
                throw;
            }
            Info("EXPORT", "exporting " + item.Describe() + " ("
                + obj.GetType().FullName + ") -> " + planned.RelPath);
            object options;
            try { options = Activator.CreateInstance(optionsType); }
            catch (Exception ex)
            {
                _skipped.Add(new ManifestSkippedEntry(item.Name, item.Kind,
                    "BOOT: cannot construct " + optionsType.FullName
                    + " (ExportOptions) with a parameterless constructor: "
                    + DescribeException(ex)));
                throw new BootstrapException("cannot construct "
                    + optionsType.FullName + " (ExportOptions) with a "
                    + "parameterless constructor: " + DescribeException(ex));
            }
            string destPath = Path.Combine(_outFullPath,
                planned.RelPath.Replace('/', Path.DirectorySeparatorChar));
            Directory.CreateDirectory(Path.GetDirectoryName(destPath));
            var dest = new FileInfo(destPath);
            try
            {
                InvokeUnwrap(export, obj, dest, options);
            }
            catch (Exception ex)
            {
                // Know-how protected or otherwise unexportable: skip +
                // report (TIA-W010), never bypass, never abort the rest.
                _skipped.Add(new ManifestSkippedEntry(item.Name, item.Kind,
                    "TIA-W010: " + DescribeException(ex)));
                Warn("EXPORT", "SKIP " + item.Describe()
                    + " (TIA-W010): Export threw: " + DescribeException(ex)
                    + " -- if this is a know-how protected block, skipping "
                    + "is correct; otherwise send the log back.");
                return;
            }
            dest.Refresh();
            if (!dest.Exists || dest.Length == 0)
            {
                _skipped.Add(new ManifestSkippedEntry(item.Name, item.Kind,
                    "TIA-W010: Export returned without error but no file "
                    + "was written (missing/empty: " + planned.RelPath + ")"));
                Warn("EXPORT", "SKIP " + item.Describe()
                    + " (TIA-W010): no file was written.");
                return;
            }
            HashResult hash = NormalizedHash.Compute(File.ReadAllBytes(destPath));
            if (hash.RawFallback)
                Warn("HASH", planned.RelPath + " is not decodable text; "
                    + "manifest sha256 is over the raw bytes.");
            string language = null;
            if (item.Kind == "block")
            {
                language = TryGetStringOrEnumProperty(obj, "ProgrammingLanguage");
                if (language == null)
                    language = ReadLanguageFromExportedXml(destPath);
                if (language == null)
                    Warn("EXPORT", "language of block \"" + item.Name
                        + "\" could not be read (O-002) -- manifest "
                        + "language is null for this file.");
            }
            _exported.Add(new ManifestFileEntry
            {
                Path = planned.RelPath,
                Sha256 = hash.Sha256,
                Kind = item.Kind,
                BlockType = item.Kind == "block" ? obj.GetType().Name : null,
                Language = language,
                Name = item.Name,
                Number = item.Number
            });
            Pass("EXPORT", item.Name + " -> " + planned.RelPath + " ("
                + dest.Length + " bytes, sha256 "
                + hash.Sha256.Substring(0, 12) + "...).");
        }

        // B8/OQ-454: when the API does not yield ProgrammingLanguage,
        // read it from the exported XML on disk (evidence, not a guess).
        // Simple scan for the first <ProgrammingLanguage>...</...> text.
        private static string ReadLanguageFromExportedXml(string path)
        {
            try
            {
                string xml = File.ReadAllText(path);
                const string open = "<ProgrammingLanguage>";
                const string close = "</ProgrammingLanguage>";
                int start = xml.IndexOf(open, StringComparison.Ordinal);
                if (start < 0) return null;
                start += open.Length;
                int end = xml.IndexOf(close, start, StringComparison.Ordinal);
                if (end < 0) return null;
                string value = xml.Substring(start, end - start).Trim();
                if (value.Length == 0) return null;
                Log("BIND", "language from exported XML: " + value);
                return value;
            }
            catch { return null; }
        }

        private static string WriteManifest()
        {
            var objects = new[] { _plcItem, _device };
            string deviceType = ReadHardwareString(objects,
                new[] { "Type" }, "plc.type");
            string orderNumber = ReadOrderNumber();
            string firmware = ReadHardwareString(objects,
                new[] { "FirmwareVersion", "Firmware" }, "plc.firmware");
            Info("PLC", "manifest plc info: name=\"" + _opt.PlcName
                + "\", type=\"" + deviceType + "\", orderNumber=\""
                + orderNumber + "\", firmware=\"" + firmware
                + "\" (ip: not read -- optional in M5 §8.3).");
            var data = new ManifestData
            {
                TiaVersion = VersionInfo.TiaVersionLabel,
                ExportedAtUtc = DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss")
                    + "Z",
                ProjectName = _projectName ?? "unknown",
                PlcName = _opt.PlcName,
                PlcType = deviceType,
                PlcOrderNumber = orderNumber,
                PlcFirmware = firmware,
                PlcIp = null,
                Options = ManifestOptionsEcho.FromCli(_opt),
                Files = _exported,
                Skipped = _skipped,
                Warnings = _warnings
            };
            string manifestPath = Path.Combine(_outFullPath,
                ExporterInfo.ManifestFileName);
            File.WriteAllText(manifestPath, ManifestWriter.Write(data),
                new UTF8Encoding(false));
            Pass("MANIFEST", "manifest.json written: " + manifestPath + " ("
                + _exported.Count + " file(s), " + _skipped.Count + " skipped).");
            return manifestPath;
        }
    }
}
