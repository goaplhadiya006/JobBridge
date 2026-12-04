import unittest
from unittest import mock

from preprocessing import pdf_reader
from preprocessing.pdf_reader import PdfReadError, extract_pdf_text
from services.resume_analyzer import ResumeAnalyzer
from services.skill_extractor import SkillExtractor
from tests.sample_resumes import STRONG

try:
    from tests.pdf_helpers import make_pdf
    HAVE_REPORTLAB = True
except ImportError:  # reportlab is a dev dependency
    HAVE_REPORTLAB = False


@unittest.skipUnless(HAVE_REPORTLAB, "reportlab not installed")
class PdfReaderTests(unittest.TestCase):
    def test_extracts_text_and_pages(self):
        out = extract_pdf_text(make_pdf("Python developer\nMongoDB and Docker", pages=2))
        self.assertEqual(out.page_count, 2)
        self.assertIn("Python developer", out.text)

    def test_rejects_bad_input_with_user_safe_messages(self):
        for data, code in ((b"", "invalid_pdf"), (b"hello, not a pdf", "invalid_pdf"), (b"%PDF-1.4\nthis is not really a pdf body", "invalid_pdf")):
            with self.assertRaises(PdfReadError) as cm:
                extract_pdf_text(data)
            self.assertEqual(cm.exception.code, code)

    def test_rejects_encrypted_pdf(self):
        with self.assertRaises(PdfReadError) as cm:
            extract_pdf_text(make_pdf("secret resume text " * 20, password="s3cret"))
        self.assertEqual(cm.exception.code, "encrypted")

    def test_rejects_too_many_pages_and_too_large(self):
        pdf = make_pdf("hello world", pages=4)
        with mock.patch.object(pdf_reader, "MAX_PDF_PAGES", 3):
            with self.assertRaises(PdfReadError) as cm:
                extract_pdf_text(pdf)
        self.assertEqual(cm.exception.code, "too_long")
        with mock.patch.object(pdf_reader, "MAX_PDF_MB", 0.0001):
            with self.assertRaises(PdfReadError) as cm:
                extract_pdf_text(pdf)
        self.assertEqual(cm.exception.code, "too_large")

    def test_end_to_end_pdf_to_analysis(self):
        out = extract_pdf_text(make_pdf(STRONG))
        r = ResumeAnalyzer(SkillExtractor.from_files()).analyze(out.text, out.page_count)
        names = {s["name"] for s in r["skills"]}
        self.assertTrue({"Python", "MongoDB", "Docker", "AWS"} <= names)
        self.assertEqual(r["contact"]["email"], "asha.patel@example.com")
        self.assertGreater(r["score"]["overall"], 60)


if __name__ == "__main__":
    unittest.main()
