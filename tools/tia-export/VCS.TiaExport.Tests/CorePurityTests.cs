using System;
using System.IO;

namespace VCS.TiaExport.Tests
{
    // VF-5.2 static test: shared Core must not contain version-specific
    // constants (DLL paths, tokens, version labels). Version constants
    // live in the adapter's per-version file only.
    public class CorePurityTests
    {
        [Fact]
        public void Core_sources_have_no_version_constants()
        {
            string coreDir = FindCoreDir();
            Assert.True(coreDir != null,
                "could not locate tools/tia-export/VCS.TiaExport.Core from "
                + AppContext.BaseDirectory);
            string[] banned = { "V19", "V21", "Siemens.Engineering", "PublicAPI" };
            foreach (string file in Directory.GetFiles(coreDir, "*.cs"))
            {
                string text = File.ReadAllText(file);
                foreach (string b in banned)
                {
                    Assert.False(text.Contains(b),
                        Path.GetFileName(file) + " contains version constant \""
                        + b + "\" (VF-5.2: move it to the adapter version file)");
                }
            }
        }

        private static string FindCoreDir()
        {
            var dir = new DirectoryInfo(AppContext.BaseDirectory);
            while (dir != null)
            {
                string candidate = Path.Combine(dir.FullName,
                    "tools", "tia-export", "VCS.TiaExport.Core");
                if (Directory.Exists(candidate)) return candidate;
                // Running from inside tools/tia-export/.../bin: the Core
                // project is a sibling of the Tests project.
                candidate = Path.Combine(dir.FullName, "VCS.TiaExport.Core");
                if (Directory.Exists(candidate)
                    && File.Exists(Path.Combine(candidate, "ExporterInfo.cs")))
                    return candidate;
                dir = dir.Parent;
            }
            return null;
        }
    }
}
