using System.Text;
using VCS.TiaExport.Core;

namespace VCS.TiaExport.Tests
{
    // Normalised SHA-256 (M5 §8.3): expected values computed by hand from
    // the algorithm (strip BOM, CRLF/CR -> LF, UTF-8 no BOM); "abc" and
    // "" use the standard SHA-256 test vectors.
    public class HashTests
    {
        private static byte[] Concat(byte[] a, byte[] b)
        {
            var r = new byte[a.Length + b.Length];
            a.CopyTo(r, 0);
            b.CopyTo(r, a.Length);
            return r;
        }

        private static byte[] Utf8(string s)
        {
            return new UTF8Encoding(false).GetBytes(s);
        }

        [Fact]
        public void Plain_lf_text_hashes_as_itself()
        {
            HashResult r = NormalizedHash.Compute(Utf8("abc"));
            Assert.False(r.RawFallback);
            // SHA-256("abc"), the standard test vector.
            Assert.Equal(
                "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
                r.Sha256);
        }

        [Fact]
        public void Crlf_and_cr_normalise_to_lf()
        {
            string lf = NormalizedHash.Compute(Utf8("a\nb\n")).Sha256;
            Assert.Equal(lf, NormalizedHash.Compute(Utf8("a\r\nb\r\n")).Sha256);
            Assert.Equal(lf, NormalizedHash.Compute(Utf8("a\rb\r")).Sha256);
        }

        [Fact]
        public void Utf8_bom_is_stripped()
        {
            byte[] body = Utf8("<Document/>\n");
            var withBom = new byte[body.Length + 3];
            withBom[0] = 0xEF; withBom[1] = 0xBB; withBom[2] = 0xBF;
            body.CopyTo(withBom, 3);
            Assert.Equal(
                NormalizedHash.Compute(body).Sha256,
                NormalizedHash.Compute(withBom).Sha256);
        }

        [Fact]
        public void Utf16le_and_be_decode_before_hashing()
        {
            string text = "<Document/>\r\n";
            // GetBytes never emits the BOM; a real UTF-16 file carries
            // the preamble, so prepend it explicitly.
            var leEnc = new UnicodeEncoding(false, true);
            var beEnc = new UnicodeEncoding(true, true);
            byte[] le = Concat(leEnc.GetPreamble(), leEnc.GetBytes(text));
            byte[] be = Concat(beEnc.GetPreamble(), beEnc.GetBytes(text));
            string expected = NormalizedHash.Compute(Utf8("<Document/>\n")).Sha256;
            Assert.Equal(expected, NormalizedHash.Compute(le).Sha256);
            Assert.Equal(expected, NormalizedHash.Compute(be).Sha256);
        }

        [Fact]
        public void Invalid_text_falls_back_to_raw_hash_and_reports_it()
        {
            // 0xFF 0xFE would be a UTF-16LE BOM; use bytes invalid in UTF-8
            // with no BOM: a lone continuation byte sequence.
            byte[] raw = new byte[] { 0x61, 0x80, 0x80, 0x62 };
            HashResult r = NormalizedHash.Compute(raw);
            Assert.True(r.RawFallback);
            Assert.Equal(NormalizedHash.HashBytes(raw), r.Sha256);
        }

        [Fact]
        public void Empty_input_hashes_as_empty()
        {
            HashResult r = NormalizedHash.Compute(new byte[0]);
            Assert.False(r.RawFallback);
            Assert.Equal(
                "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
                r.Sha256);
        }
    }
}
