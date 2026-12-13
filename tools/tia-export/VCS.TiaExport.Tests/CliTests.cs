using VCS.TiaExport.Core;

namespace VCS.TiaExport.Tests
{
    // CLI contract (M5 §8.2, docs/plans/P5.6-plan.md/§4 + §6 tier B).
    // Build version 21 is passed in by the adapter; Core holds no
    // version constants (VF-5.2).
    public class CliTests
    {
        private static CliParseResult Parse(params string[] args)
        {
            return CliParser.Parse(args, 21);
        }

        [Fact]
        public void Project_mode_full_flags()
        {
            CliParseResult r = Parse("--tia-version", "21",
                "--project", @"Z:\PLC\VCS-projects\Demo\Demo.ap21",
                "--plc", "PLC_1", "--out", @"Z:\PLC\VCS-tests\out",
                "--include", "blocks,types,tags", "--blocks", "FB_*,OB1",
                "--skip-protected", "--json");
            Assert.Null(r.Error);
            Assert.Equal(AttachMode.Project, r.Options.Mode);
            Assert.Equal(new[] { "blocks", "types", "tags" }, r.Options.Include);
            Assert.Equal(new[] { "FB_*", "OB1" }, r.Options.BlockPatterns);
            Assert.True(r.Options.SkipProtected);
            Assert.True(r.Options.Json);
        }

        [Fact]
        public void Defaults_plc_and_include()
        {
            CliParseResult r = Parse("--project", "Demo.ap21", "--out", "out");
            Assert.Null(r.Error);
            Assert.Equal("PLC_1", r.Options.PlcName);
            Assert.Equal(new[] { "blocks", "types", "tags" }, r.Options.Include);
            Assert.Null(r.Options.BlockPatterns);
        }

        [Fact]
        public void Attach_without_project_is_allowed()
        {
            CliParseResult r = Parse("--attach", "--pid", "1234", "--out", "out");
            Assert.Null(r.Error);
            Assert.Equal(AttachMode.Attach, r.Options.Mode);
            Assert.Equal(1234, r.Options.Pid);
            Assert.Null(r.Options.ProjectPath);
        }

        [Fact]
        public void Neither_attach_nor_project_is_usage_error()
        {
            CliParseResult r = Parse("--out", "out");
            Assert.NotNull(r.Error);
            Assert.Contains("--project", r.Error);
        }

        [Fact]
        public void Tia_version_mismatch_names_the_other_exe()
        {
            CliParseResult r = Parse("--tia-version", "19",
                "--project", "Demo.ap19", "--out", "out");
            Assert.NotNull(r.Error);
            Assert.Contains("vcs-tia-export-v19.exe", r.Error);
        }

        [Fact]
        public void Compile_is_refused_loudly()
        {
            CliParseResult r = Parse("--project", "Demo.ap21", "--out", "out", "--compile");
            Assert.NotNull(r.Error);
            Assert.Contains("--compile is not supported", r.Error);
        }

        [Fact]
        public void Unknown_flag_and_missing_value_are_usage_errors()
        {
            Assert.NotNull(Parse("--project", "Demo.ap21", "--out", "out", "--bogus").Error);
            Assert.NotNull(Parse("--project").Error);
            Assert.NotNull(Parse("--project", "Demo.ap21").Error); // no --out
        }

        [Fact]
        public void Include_unknown_value_and_canonical_order()
        {
            Assert.NotNull(Parse("--project", "Demo.ap21", "--out", "out",
                "--include", "blocks,widgets").Error);
            CliParseResult r = Parse("--project", "Demo.ap21", "--out", "out",
                "--include", "hw,tags,blocks,tags");
            Assert.Null(r.Error);
            Assert.Equal(new[] { "blocks", "tags", "hw" }, r.Options.Include);
        }

        [Fact]
        public void Pid_requires_attach_and_positive_number()
        {
            Assert.NotNull(Parse("--project", "Demo.ap21", "--out", "out",
                "--pid", "12").Error);
            Assert.NotNull(Parse("--attach", "--pid", "0", "--out", "out").Error);
            Assert.NotNull(Parse("--attach", "--pid", "x", "--out", "out").Error);
        }

        [Fact]
        public void Dry_run_needs_no_out()
        {
            CliParseResult r = Parse("--project", "Demo.ap21", "--dry-run");
            Assert.Null(r.Error);
            Assert.True(r.Options.DryRun);
        }

        [Fact]
        public void Help_flag()
        {
            Assert.True(Parse("--help").ShowHelp);
        }
    }
}
