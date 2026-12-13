// ExporterInfo.cs -- identity constants of the product exporter (P5.6).
// One source of truth for the version written into manifest.json.
// C# 5 only: this file is compiled by csc.exe net48 on a machine without
// a .NET SDK (docs/plans/P5.6-plan.md/§4). No version-specific TIA
// constants live in Core (VF-5.2) -- those are in the adapter's
// per-version file.

namespace VCS.TiaExport.Core
{
    public static class ExporterInfo
    {
        // Product version. The T-003 prototype (v5) wrote "1.4.0"; the
        // productized exporter starts at 2.0.0 together with manifest
        // schema v2 (tier C C2 / OQ-450, decided A 2026-12-13).
        public const string Version = "2.0.0";

        // Manifest schema version (docs/plans/P5.6-plan.md/§5): schema v2
        // fixes the four v5 deviations (real object name, language, full
        // options echo, no absolute project path).
        public const int ManifestSchemaVersion = 2;

        public const string ManifestFileName = "manifest.json";
    }
}
