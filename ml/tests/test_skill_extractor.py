import unittest

from services.skill_extractor import SkillExtractor, _context_pattern


class SkillExtractorTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.x = SkillExtractor.from_files()

    def names(self, text, **kw):
        return {s["name"] for s in self.x.extract(text, **kw)}

    def test_database_is_loaded_and_has_categories(self):
        self.assertGreaterEqual(len(self.x.skills), 100)
        cats = {s.category for s in self.x.skills}
        for c in ("Programming", "Web", "Database", "Data & AI", "Cloud & DevOps"):
            self.assertIn(c, cats)

    def test_finds_skills_and_aliases_case_insensitively(self):
        got = self.names("python3, PANDAS, numpy, mongodb, Postgres, scikit learn, k8s, amazon web services")
        self.assertTrue({"Python", "Pandas", "NumPy", "MongoDB", "PostgreSQL", "Scikit-learn", "Kubernetes", "AWS"} <= got)

    def test_symbols_in_names(self):
        got = self.names("Proficient in C++, C#, .NET, Node.js and HTML5/CSS3.")
        self.assertTrue({"C++", "C#", ".NET", "Node.js", "HTML", "CSS"} <= got)
        self.assertNotIn("C", got)  # bare "C" needs context

    def test_javascript_is_not_java_and_nodejs_is_not_javascript(self):
        self.assertEqual(self.names("Worked with JavaScript daily."), {"JavaScript"})
        self.assertNotIn("JavaScript", self.names("Built APIs with Node.js and Express.js"))

    def test_ambiguous_words_need_context(self):
        self.assertEqual(self.names("We react quickly. Excel in your career. Spring 2023. Go home."), set())
        self.assertIn("React", self.names("Frontend with React and JavaScript"))
        self.assertIn("Excel", self.names("Used Excel for pivot tables and VLOOKUP"))
        self.assertIn("C", self.names("Languages: C, C++, Java"))
        self.assertNotIn("C", self.names("Vitamin C is good for you"))

    def test_mentions_are_counted_without_double_counting(self):
        by = {s["name"]: s["mentions"] for s in self.x.extract("Express.js APIs. Express.js again. Node.js, Node.js, Node.js")}
        self.assertEqual(by["Express"], 2)
        self.assertEqual(by["Node.js"], 3)

    def test_sorted_by_mentions(self):
        res = self.x.extract("Docker Docker Docker Python Python Git")
        self.assertEqual([s["name"] for s in res][:3], ["Docker", "Python", "Git"])

    def test_empty_and_whitespace(self):
        self.assertEqual(self.x.extract(""), [])
        self.assertEqual(self.x.extract("   \n "), [])

    def test_expandable_with_request_skills(self):
        self.assertNotIn("Acme-Lang", self.names("I write Acme-Lang"))
        got = self.names("I write Acme-Lang and acmelang", extra_skills=[{"name": "Acme-Lang", "category": "Programming", "aliases": ["acmelang"]}])
        self.assertIn("Acme-Lang", got)
        res = self.x.extract("Acme-Lang acmelang", extra_skills=[{"name": "Acme-Lang", "aliases": ["acmelang"]}])
        self.assertEqual(res[0]["mentions"], 2)

    def test_extra_alias_for_existing_skill(self):
        self.assertIn("Python", self.names("pythonic code", extra_skills=[{"name": "Python", "aliases": ["pythonic"]}]))

    def test_group_by_category(self):
        g = SkillExtractor.group_by_category(self.x.extract("Python, MongoDB, Docker, Node.js"))
        self.assertIn("Python", g["Programming"])
        self.assertIn("MongoDB", g["Database"])

    def test_context_pattern_cache_stays_bounded(self):
        for i in range(600):
            _context_pattern(f"context-{i}")
        self.assertEqual(_context_pattern.cache_info().maxsize, 512)
        self.assertLessEqual(_context_pattern.cache_info().currsize, 512)


if __name__ == "__main__":
    unittest.main()
