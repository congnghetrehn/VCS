// VersionV21.cs -- Openness constants for TIA Portal V21 (VF-5.2: every
// version-specific constant lives in this file, never in Core).
// Compiled only with /define:TIA_V21 (build.bat default, dotnet default).
// Evidence: T-003 measured on the real rig 2026-12-10/11 -- Base+Step7
// DLLs, FileVersion 2100.0.121.1, PublicAPI\V21\net48, exporter v5
// PASS 10/10 (docs/facts/simaticml-v21.md F-004/F-008). Pin: TIA V21.0
// base (21.0.0.0) + PLCSIM Advanced V8.0 Update 1. C# 5 only.

#if TIA_V21
namespace VCS.TiaExport
{
    internal static class VersionInfo
    {
        public const int TiaVersionNumber = 21;
        public const string TiaVersionLabel = "V21";
        public const string ProjectExtension = ".ap21";
        public const bool Verified = true;
        public const string ExpectedDllFileVersion = "2100.0.121.1";
        public const string DefaultPublicApiDir =
            @"C:\Program Files\Siemens\Automation\Portal V21\PublicAPI\V21\net48";
        // Registry key named in the T-003 guide; the VALUE name "Path"
        // is VERIFY (not in the guide) -- registry is fallback only.
        public const string OpennessRegistryKeyPath =
            @"SOFTWARE\Siemens\Automation\Openness\21.0\PublicAPI\21.0.0.0\net48";
        public const string OpennessGroupName = "Siemens TIA Openness";

        // VF-5.4: V21 split the monolithic DLL into Base + Step7.
        public static readonly string[] DllFileNames = new string[]
        {
            "Siemens.Engineering.Base.dll",
            "Siemens.Engineering.Step7.dll"
        };
    }
}
#endif
