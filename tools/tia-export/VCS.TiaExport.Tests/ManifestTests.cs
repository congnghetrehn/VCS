using System.Collections.Generic;
using VCS.TiaExport.Core;

namespace VCS.TiaExport.Tests
{
    // Manifest schema v2 contract (M5 §8.3, OQ-450): golden bytes lock the
    // four v5 fixes -- real name "Main", language filled, full options
    // echo, no absolute project path.
    public class ManifestTests
    {
        private static ManifestData Sample()
        {
            var m = new ManifestData
            {
                TiaVersion = "V21",
                ExportedAtUtc = "2026-12-13T14:00:00Z",
                ProjectName = "VCS_S3_Openness_V21",
                PlcName = "PLC_1",
                PlcType = "unknown",
                PlcOrderNumber = "unknown",
                PlcFirmware = "unknown",
                Options = new ManifestOptionsEcho
                {
                    TiaVersion = 21,
                    Mode = "project",
                    Pid = null,
                    ProjectFileName = "VCS_S3_Openness_V21.ap21",
                    Plc = "PLC_1",
                    Out = "VCS_TiaExport_P56",
                    Include = new List<string> { "blocks", "types", "tags" },
                    Blocks = null,
                    SkipProtected = false,
                    Json = false,
                    DryRun = false,
                },
            };
            // Deliberately unsorted: the writer sorts ordinal by path.
            m.Files.Add(new ManifestFileEntry
            {
                Path = "plc/PLC_1/tags/Tags_Default.xml",
                Sha256 = "aaaa",
                Kind = "tagTable",
                BlockType = null,
                Language = null,
                Name = "Tags_Default",
                Number = null,
            });
            m.Files.Add(new ManifestFileEntry
            {
                Path = "plc/PLC_1/blocks/Main.xml",
                Sha256 = "bbbb",
                Kind = "block",
                BlockType = "OB",
                Language = "LAD",
                Name = "Main",
                Number = 1,
            });
            m.Skipped.Add(new ManifestSkippedEntry(
                "FB_Protected", "block", "TIA-W010: Export threw: protected"));
            m.Warnings.Add("ONLINE: online state could not be determined");
            return m;
        }

        [Fact]
        public void Golden_manifest_bytes()
        {
            string expected =
                "{\n" +
                "  \"schemaVersion\": 2,\n" +
                "  \"exporterVersion\": \"2.0.0\",\n" +
                "  \"tiaVersion\": \"V21\",\n" +
                "  \"exportedAtUtc\": \"2026-12-13T14:00:00Z\",\n" +
                "  \"project\": {\n" +
                "    \"name\": \"VCS_S3_Openness_V21\"\n" +
                "  },\n" +
                "  \"plc\": {\n" +
                "    \"name\": \"PLC_1\",\n" +
                "    \"type\": \"unknown\",\n" +
                "    \"orderNumber\": \"unknown\",\n" +
                "    \"firmware\": \"unknown\"\n" +
                "  },\n" +
                "  \"options\": {\n" +
                "    \"tiaVersion\": 21,\n" +
                "    \"mode\": \"project\",\n" +
                "    \"pid\": null,\n" +
                "    \"project\": \"VCS_S3_Openness_V21.ap21\",\n" +
                "    \"plc\": \"PLC_1\",\n" +
                "    \"out\": \"VCS_TiaExport_P56\",\n" +
                "    \"include\": [\"blocks\", \"types\", \"tags\"],\n" +
                "    \"blocks\": null,\n" +
                "    \"skipProtected\": false,\n" +
                "    \"json\": false,\n" +
                "    \"dryRun\": false\n" +
                "  },\n" +
                "  \"files\": [\n" +
                "    {\n" +
                "      \"path\": \"plc/PLC_1/blocks/Main.xml\",\n" +
                "      \"sha256\": \"bbbb\",\n" +
                "      \"kind\": \"block\",\n" +
                "      \"blockType\": \"OB\",\n" +
                "      \"language\": \"LAD\",\n" +
                "      \"name\": \"Main\",\n" +
                "      \"number\": 1\n" +
                "    },\n" +
                "    {\n" +
                "      \"path\": \"plc/PLC_1/tags/Tags_Default.xml\",\n" +
                "      \"sha256\": \"aaaa\",\n" +
                "      \"kind\": \"tagTable\",\n" +
                "      \"blockType\": null,\n" +
                "      \"language\": null,\n" +
                "      \"name\": \"Tags_Default\",\n" +
                "      \"number\": null\n" +
                "    }\n" +
                "  ],\n" +
                "  \"skipped\": [\n" +
                "    {\n" +
                "      \"name\": \"FB_Protected\",\n" +
                "      \"kind\": \"block\",\n" +
                "      \"reason\": \"TIA-W010: Export threw: protected\"\n" +
                "    }\n" +
                "  ],\n" +
                "  \"warnings\": [\n" +
                "    \"ONLINE: online state could not be determined\"\n" +
                "  ]\n" +
                "}\n";
            Assert.Equal(expected, ManifestWriter.Write(Sample()));
        }

        [Fact]
        public void Empty_files_skipped_warnings_render_as_empty_arrays()
        {
            var m = Sample();
            m.Files.Clear();
            m.Skipped.Clear();
            m.Warnings.Clear();
            string json = ManifestWriter.Write(m);
            Assert.Contains("\"files\": [],", json);
            Assert.Contains("\"skipped\": [],", json);
            Assert.Contains("\"warnings\": []", json);
        }

        [Fact]
        public void Plc_ip_omitted_when_null_present_when_set()
        {
            Assert.DoesNotContain("\"ip\"", ManifestWriter.Write(Sample()));
            var m = Sample();
            m.PlcIp = "192.168.0.1";
            Assert.Contains("\"ip\": \"192.168.0.1\"", ManifestWriter.Write(m));
        }

        [Fact]
        public void Json_escape_quotes_backslash_and_controls()
        {
            Assert.Equal("a\\\"b\\\\c\\nd\\u0001e", JsonText.Escape("a\"b\\c\nd\u0001e"));
            Assert.Equal("null", JsonText.Str(null));
            Assert.Equal("\"x\"", JsonText.Str("x"));
        }

        [Fact]
        public void Json_escape_keeps_vietnamese_text()
        {
            // Non-ASCII stays as-is (UTF-8 file), only controls are escaped.
            Assert.Equal("khối động cơ", JsonText.Escape("khối động cơ"));
        }

        [Fact]
        public void Options_echo_never_leaks_absolute_paths()
        {
            var cli = new CliOptions
            {
                TiaVersion = 21,
                Mode = AttachMode.Project,
                ProjectPath = @"Z:\PLC\VCS-projects\VCS_S3_Openness_V21\VCS_S3_Openness_V21.ap21",
                PlcName = "PLC_1",
                OutDir = @"Z:\PLC\VCS-tests\VCS_TiaExport_P56",
                Include = new List<string> { "blocks" },
            };
            ManifestOptionsEcho echo = ManifestOptionsEcho.FromCli(cli);
            Assert.Equal("VCS_S3_Openness_V21.ap21", echo.ProjectFileName);
            Assert.Equal("VCS_TiaExport_P56", echo.Out);
        }

        [Fact]
        public void Options_echo_keeps_relative_out_and_blocks_filter()
        {
            var cli = new CliOptions
            {
                TiaVersion = 21,
                Mode = AttachMode.Attach,
                Pid = 4242,
                ProjectPath = null,
                PlcName = "PLC_1",
                OutDir = "export/sub",
                Include = new List<string> { "blocks", "hw" },
                BlockPatterns = new List<string> { "FB_*", "OB1" },
                Json = true,
            };
            ManifestOptionsEcho echo = ManifestOptionsEcho.FromCli(cli);
            Assert.Equal("attach", echo.Mode);
            Assert.Equal(4242, echo.Pid);
            Assert.Null(echo.ProjectFileName);
            Assert.Equal("export/sub", echo.Out);
            Assert.Equal(new[] { "FB_*", "OB1" }, echo.Blocks);
        }

        [Fact]
        public void Summary_json_counts_and_exit_code()
        {
            Assert.Equal(
                "{\"exported\": 10, \"skipped\": 1, \"warnings\": 2, "
                + "\"manifest\": \"out/manifest.json\", \"exitCode\": 0}",
                SummaryJson.Build(10, 1, 2, "out/manifest.json", 0));
        }
    }
}
