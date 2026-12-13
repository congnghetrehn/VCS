// VersionV19.cs -- Openness constants for TIA Portal V19 (VF-5.2).
// Compiled only with /define:TIA_V19 (build.bat v19, or
// dotnet build -p:TiaExportVersion=19).
//
// UNVERIFIED (tier C C1 / OQ-449, decided A 2026-12-13): ship the V21
// exe + live T3 first; this file exists so vcs-tia-export-v19.exe
// builds, but V19 support is NOT claimed until it is run on the old
// V19 rig. Constants below come only from
// docs/specs/version-framework-spec.md/§5.2 research (monolithic
// Siemens.Engineering.dll) plus the same folder/registry pattern as
// the measured V21 layout -- every one is a hypothesis the first V19
// run must prove or disprove via the [BIND] log. The exporter fails
// loudly (exit 2, naming the missing DLL/member) when a hypothesis is
// wrong; it never guesses a second name. TIA_PUBLICAPI_DIR overrides
// the folder at run time. C# 5 only.

#if TIA_V19
namespace VCS.TiaExport
{
    internal static class VersionInfo
    {
        public const int TiaVersionNumber = 19;
        public const string TiaVersionLabel = "V19";
        public const string ProjectExtension = ".ap19";
        public const bool Verified = false;
        // Unknown until measured on the V19 rig: empty = warn, do not
        // compare against an invented version.
        public const string ExpectedDllFileVersion = "";
        // UNVERIFIED pattern (V21 layout with V19 substituted).
        public const string DefaultPublicApiDir =
            @"C:\Program Files\Siemens\Automation\Portal V19\PublicAPI\V19\net48";
        // UNVERIFIED pattern (VF-5.6: registry key changes per version).
        public const string OpennessRegistryKeyPath =
            @"SOFTWARE\Siemens\Automation\Openness\19.0\PublicAPI\19.0.0.0\net48";
        public const string OpennessGroupName = "Siemens TIA Openness";

        // VF-5.1/5.4: V19 Openness is the monolithic DLL.
        public static readonly string[] DllFileNames = new string[]
        {
            "Siemens.Engineering.dll"
        };
    }
}
#endif
