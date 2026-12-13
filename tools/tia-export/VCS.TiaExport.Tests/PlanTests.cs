using System.Collections.Generic;
using VCS.TiaExport.Core;

namespace VCS.TiaExport.Tests
{
    // Selection + naming contract (docs/plans/P5.6-plan.md/§4, §6/B7):
    // glob filter, OB1 -> Main (F-005), nested group paths, sanitised
    // names with warnings, loud collisions, deterministic order.
    public class PlanTests
    {
        private static ExportItem Block(string name, string type, int? number,
            params string[] groups)
        {
            return new ExportItem("block", name, groups)
            {
                BlockType = type,
                Number = number,
            };
        }

        private static List<ExportItem> SampleBlocks()
        {
            // The T-003 sample project shape (F-010): OB1 is named Main,
            // Number 1 is shared by FB/FC/DB.
            return new List<ExportItem>
            {
                Block("Main", "OB", 1),
                Block("FB_Motor", "FB", 1),
                Block("FB_Valve", "FB", 2),
                Block("FC_Calc", "FC", 1),
                Block("DB_Config", "GlobalDB", 1),
            };
        }

        [Theory]
        [InlineData("FB_*", "FB_Motor", true)]
        [InlineData("fb_*", "FB_Motor", true)]
        [InlineData("FB_?????", "FB_Motor", true)]
        [InlineData("FB_????", "FB_Motor", false)]
        [InlineData("*Motor", "FB_Motor", true)]
        [InlineData("*", "anything", true)]
        [InlineData("DB_*", "FB_Motor", false)]
        public void Glob_matching(string pattern, string value, bool expected)
        {
            Assert.Equal(expected, Glob.Matches(pattern, value));
        }

        [Fact]
        public void Ob1_pattern_selects_main_not_other_number_ones()
        {
            List<string> unmatched;
            List<ExportItem> sel = BlockSelection.Select(
                SampleBlocks(), new List<string> { "OB1" }, out unmatched);
            Assert.Empty(unmatched);
            Assert.Single(sel);
            Assert.Equal("Main", sel[0].Name);
        }

        [Fact]
        public void Filter_combines_globs_and_reports_unmatched()
        {
            List<string> unmatched;
            List<ExportItem> sel = BlockSelection.Select(
                SampleBlocks(), new List<string> { "FB_*", "ZZZ_*" }, out unmatched);
            Assert.Equal(2, sel.Count);
            Assert.Equal(new[] { "ZZZ_*" }, unmatched);
        }

        [Fact]
        public void No_patterns_selects_everything()
        {
            List<string> unmatched;
            List<ExportItem> sel = BlockSelection.Select(SampleBlocks(), null, out unmatched);
            Assert.Equal(5, sel.Count);
            Assert.Empty(unmatched);
        }

        [Fact]
        public void Rel_paths_by_kind_and_nested_groups()
        {
            var warnings = new List<string>();
            Assert.Equal("plc/PLC_1/blocks/Main.xml",
                FileNaming.RelPathFor("PLC_1", Block("Main", "OB", 1), warnings));
            Assert.Equal("plc/PLC_1/blocks/Line1/Cell2/FB_Motor.xml",
                FileNaming.RelPathFor("PLC_1",
                    Block("FB_Motor", "FB", 1, "Line1", "Cell2"), warnings));
            Assert.Equal("plc/PLC_1/types/UDT_Motor.xml",
                FileNaming.RelPathFor("PLC_1",
                    new ExportItem("type", "UDT_Motor", new string[0]), warnings));
            Assert.Equal("plc/PLC_1/tags/Tags_Default.xml",
                FileNaming.RelPathFor("PLC_1",
                    new ExportItem("tagTable", "Tags_Default", new string[0]), warnings));
            Assert.Empty(warnings);
        }

        [Fact]
        public void Unsafe_names_are_sanitised_with_warning()
        {
            var warnings = new List<string>();
            string rel = FileNaming.RelPathFor("PLC_1",
                Block("FB:Motor/1", "FB", 3), warnings);
            Assert.Equal("plc/PLC_1/blocks/FB_Motor_1.xml", rel);
            Assert.Single(warnings);
            Assert.Contains("FB:Motor/1", warnings[0]);
        }

        [Fact]
        public void Reserved_and_trailing_dot_names()
        {
            bool changed;
            Assert.Equal("CON_", FileNaming.SanitizeSegment("CON", out changed));
            Assert.True(changed);
            Assert.Equal("Block", FileNaming.SanitizeSegment("Block. ", out changed));
            Assert.True(changed);
            Assert.Equal("FB_Motor", FileNaming.SanitizeSegment("FB_Motor", out changed));
            Assert.False(changed);
        }

        [Fact]
        public void Collision_after_sanitising_is_loud()
        {
            var items = new List<ExportItem>
            {
                Block("FB:Motor", "FB", 3),
                Block("FB_Motor", "FB", 4),
            };
            PlanResult plan = FileNaming.Plan("PLC_1", items);
            Assert.NotNull(plan.CollisionError);
            Assert.Contains("FB:Motor", plan.CollisionError);
            Assert.Contains("FB_Motor", plan.CollisionError);
        }

        [Fact]
        public void Plan_order_is_deterministic_ordinal_by_path()
        {
            var items = new List<ExportItem>
            {
                new ExportItem("tagTable", "Tags_Default", new string[0]),
                Block("Main", "OB", 1),
                new ExportItem("type", "UDT_Motor", new string[0]),
                Block("FB_Motor", "FB", 1),
            };
            PlanResult plan = FileNaming.Plan("PLC_1", items);
            Assert.Null(plan.CollisionError);
            var paths = new List<string>();
            foreach (PlannedExport p in plan.Planned) paths.Add(p.RelPath);
            Assert.Equal(new[]
            {
                "plc/PLC_1/blocks/FB_Motor.xml",
                "plc/PLC_1/blocks/Main.xml",
                "plc/PLC_1/tags/Tags_Default.xml",
                "plc/PLC_1/types/UDT_Motor.xml",
            }, paths);
        }

        [Theory]
        // Exit-code table (B4): protected-only skips still exit 0.
        [InlineData(false, true, 0, 0, 0)]
        [InlineData(true, false, 0, 0, 2)]
        [InlineData(false, false, 0, 0, 1)]
        [InlineData(false, true, 1, 0, 1)]
        [InlineData(false, true, 0, 1, 1)]
        public void Exit_code_table(bool bootstrap, bool completed,
            int failures, int hardSkips, int expected)
        {
            var outcome = new RunOutcome
            {
                BootstrapFailed = bootstrap,
                Completed = completed,
                Failures = failures,
                HardSkips = hardSkips,
            };
            Assert.Equal(expected, ExitCodes.Determine(outcome));
        }
    }
}
