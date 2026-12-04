import unittest
from datetime import date

from preprocessing.text_cleaning import clean_text
from services import resume_parser as rp
from services.resume_analyzer import ResumeAnalyzer
from services.skill_extractor import SkillExtractor
from tests.sample_resumes import FRESHER, NON_TECH, STRONG

TODAY = date(2026, 10, 5)


class ParserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.a = ResumeAnalyzer(SkillExtractor.from_files())

    def parse(self, text, pages=1):
        return self.a.parse(text, pages, today=TODAY)

    def test_contact(self):
        c = self.parse(STRONG)["contact"]
        self.assertEqual(c["name"], "Asha Patel")  # all-caps name is title-cased
        self.assertEqual(c["email"], "asha.patel@example.com")
        self.assertEqual(c["phone"], "+91 98765 43210")
        self.assertEqual(c["linkedin"], "linkedin.com/in/asha-patel")
        self.assertEqual(c["github"], "github.com/ashapatel")

    def test_years_are_not_mistaken_for_phone_numbers(self):
        p = self.parse("Jane Doe\njane@example.com\n\nEducation\nBCA 2018 2019 2020 2021")
        self.assertIsNone(p["contact"]["phone"])

    def test_sections_found(self):
        self.assertEqual(set(self.parse(STRONG)["sections_found"]), {"summary", "skills", "experience", "projects", "education", "certifications"})
        self.assertIn("skills", self.parse(FRESHER)["sections_found"])  # "Skills: Java, ..." inline heading

    def test_experience_merges_overlap_and_handles_present(self):
        lines = ["Dev, A", "Jan 2020 - Dec 2020", "Dev, B", "Jun 2020 - Present"]
        e = rp.extract_experience(lines, TODAY)
        self.assertEqual(len(e["entries"]), 2)
        self.assertEqual(e["total_months"], 82)  # Jan 2020 .. Oct 2026, the two roles overlap
        self.assertEqual(e["entries"][1]["end"], "present")

    def test_experience_ignores_reversed_and_future_ranges(self):
        e = rp.extract_experience(["Dev Dec 2022 - Jan 2021", "Dev Jan 2030 - Dec 2030"], TODAY)
        self.assertEqual(e["entries"], [])
        self.assertEqual(e["total_years"], 0)

    def test_numeric_date_ranges(self):
        e = rp.extract_experience(["Analyst 01/2022 - 12/2022"], TODAY)
        self.assertEqual(e["total_months"], 12)

    def test_education_levels_and_details(self):
        e = self.parse(FRESHER)["education"]
        self.assertEqual(e["highest_level"], "bachelors")
        self.assertEqual(e["entries"][0]["year"], 2024)
        self.assertEqual(e["entries"][0]["field"], "Information Technology")
        self.assertEqual(self.parse(NON_TECH)["education"]["highest_level"], "masters")
        self.assertEqual(rp.extract_education(["PhD in Physics, IIT Bombay, 2019"], False)["highest_level"], "phd")
        self.assertEqual(rp.extract_education(["Diploma in Computer Engineering 2016"], False)["highest_level"], "diploma")

    def test_ordinary_words_are_not_degrees_without_an_education_heading(self):
        self.assertIsNone(rp.extract_education(["I want to BE a leader", "MA is my initial"], True)["highest_level"])

    def test_projects_and_certifications(self):
        p = self.parse(STRONG)
        self.assertEqual([x["title"] for x in p["projects"]], ["JobBridge - AI Job Portal", "Sales Forecasting Model"])
        self.assertIn("MongoDB", p["projects"][0]["technologies"])
        self.assertTrue(p["projects"][1]["has_metric"])
        self.assertEqual(len(p["certifications"]), 2)

    def test_text_cleaning(self):
        self.assertEqual(clean_text("ﬁnal  report\r\n\r\n\r\nde-\nveloper"), "final report\n\ndeveloper")

    def test_no_raw_text_in_parse_result(self):
        r = self.a.analyze(STRONG, 1, today=TODAY)
        self.assertNotIn("_experience_text", r)
        self.assertNotIn("Developed REST APIs in Node.js and Express serving 50,000+ users", str(r))


class ScoreTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.a = ResumeAnalyzer(SkillExtractor.from_files())

    def run_(self, text, pages=1):
        return self.a.analyze(text, pages, today=TODAY)

    def test_scores_are_in_range_and_overall_is_the_weighted_sum(self):
        for text in (STRONG, FRESHER, NON_TECH, "x"):
            r = self.run_(text)
            s = r["score"]
            for v in list(s["breakdown"].values()) + [s["overall"]]:
                self.assertTrue(0 <= v <= 100)
            expected = sum(s["breakdown"][k] * s["weights"][k] for k in s["breakdown"])
            self.assertAlmostEqual(s["overall"], expected, delta=1.0)
            self.assertAlmostEqual(sum(s["weights"].values()), 1.0, delta=0.01)

    def test_ordering_matches_resume_quality(self):
        strong, fresher = self.run_(STRONG)["score"]["overall"], self.run_(FRESHER)["score"]["overall"]
        self.assertGreater(strong, fresher + 25)
        self.assertGreater(self.run_(STRONG)["score"]["breakdown"]["experience"], self.run_(FRESHER)["score"]["breakdown"]["experience"])

    def test_gibberish_scores_low(self):
        self.assertLess(self.run_("lorem ipsum dolor sit amet " * 30)["score"]["overall"], 25)

    def test_feedback_comes_from_the_resume_itself(self):
        weak = self.run_(FRESHER)
        self.assertTrue(any("cloud" in w.lower() for w in weak["weaknesses"]))
        self.assertTrue(any("Docker" in s or "AWS" in s for s in weak["suggestions"]))
        strong = self.run_(STRONG)
        self.assertFalse(any("cloud" in w.lower() for w in strong["weaknesses"]))  # it lists AWS and Docker
        self.assertTrue(any("years" in s for s in strong["strengths"]))

    def test_non_tech_resumes_do_not_get_cloud_or_git_advice(self):
        r = self.run_(NON_TECH)
        self.assertFalse(any("cloud" in w.lower() or "Git" in w for w in r["weaknesses"]))

    def test_same_input_same_output(self):
        self.assertEqual(self.run_(STRONG), self.run_(STRONG))


if __name__ == "__main__":
    unittest.main()
