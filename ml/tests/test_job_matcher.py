"""Tests for the Phase 8 job matcher. The TF-IDF term weights are fitted into a temporary folder, so no pre-trained model is needed."""
import json
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import config
from services.job_matcher import DEFAULT_CONFIG, JobMatcher, load_match_config
from services.skill_extractor import SkillExtractor
from tests.sample_resumes import FRESHER, NON_TECH, STRONG
from training.match_model import train_match_model

EXTRACTOR = SkillExtractor.from_files()
PYTHON_JOB = dict(
    job_title="Python Backend Developer",
    job_description="Build REST APIs and background services in Python with MongoDB. Write tests, deploy with Docker on AWS and work with the product team.",
    job_requirements="Experience with Python, REST APIs and Docker.",
    job_skills=["Python", "MongoDB", "Docker", "AWS", "REST API"],
)
DESIGN_JOB = dict(
    job_title="UI/UX Designer",
    job_description="Design wireframes and prototypes in Figma, maintain the design system and run usability tests with users.",
    job_skills=["Figma", "Wireframing", "Prototyping"],
)


class MatcherTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.meta = train_match_model(EXTRACTOR, Path(cls.tmp.name))
        cls.m = JobMatcher(EXTRACTOR, Path(cls.tmp.name))

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    # ---------------------------------------------------------------- loading
    def test_training_writes_files_and_matcher_loads(self):
        self.assertTrue(self.m.available, self.m.reason)
        self.assertTrue((Path(self.tmp.name) / config.MATCH_MODEL_FILE).exists())
        self.assertGreater(self.meta["vocabulary_size"], 1000)
        self.assertEqual(self.m.info()["model_version"], self.meta["model_version"])

    def test_missing_model_is_reported_not_raised_at_load(self):
        with tempfile.TemporaryDirectory() as d:
            m = JobMatcher(EXTRACTOR, Path(d))
        self.assertFalse(m.available)
        self.assertIn("python train.py", m.reason)
        with self.assertRaises(RuntimeError):
            m.match(resume_text="python", job_description="python developer")

    def test_tampered_model_file_is_refused(self):
        with tempfile.TemporaryDirectory() as d:
            train_match_model(EXTRACTOR, Path(d))
            p = Path(d, config.MATCH_MODEL_FILE)
            p.write_bytes(p.read_bytes() + b"x")
            m = JobMatcher(EXTRACTOR, Path(d))
        self.assertFalse(m.available)
        self.assertIn("checksum", m.reason)

    # ---------------------------------------------------------------- scoring
    def test_relevant_job_scores_far_above_irrelevant_job(self):
        good = self.m.match(resume_text=STRONG, **PYTHON_JOB)
        bad = self.m.match(resume_text=STRONG, **DESIGN_JOB)
        self.assertGreaterEqual(good["match_score"], 70)
        self.assertLess(bad["match_score"], 35)
        self.assertGreater(good["text_similarity"], bad["text_similarity"])
        self.assertEqual(good["matching_skills"], ["Python", "MongoDB", "Docker", "AWS", "REST API"])
        self.assertEqual(bad["matching_skills"], [])

    def test_brief_example_python_pandas_numpy_flask_mongodb_vs_django_job(self):
        r = self.m.match(
            resume_text="Python developer. Skills: Python, Pandas, NumPy, Flask, MongoDB.",
            job_title="Python Developer", job_description="Python developer for data services using Pandas, NumPy, Django and MongoDB.",
            user_skills=["Python", "Pandas", "NumPy", "Flask", "MongoDB"], job_skills=["Python", "Pandas", "NumPy", "Django", "MongoDB"],
        )
        self.assertEqual(r["matching_skills"], ["Python", "Pandas", "NumPy", "MongoDB"])
        self.assertEqual(r["missing_skills"], ["Django"])
        self.assertEqual(r["missing_skill_details"][0]["priority"], "high")
        self.assertEqual(r["components"]["skills"]["score"], 80.0)  # 4 of 5 required skills
        self.assertGreater(r["match_score"], 70)

    def test_no_hardcoded_scores_the_result_follows_the_input(self):
        def score(skills):
            return self.m.match(resume_text="", user_skills=skills, user_experience_years=1, **PYTHON_JOB)["match_score"]
        scores = [score(["Excel"]), score(["Python"]), score(["Python", "Docker"]), score(["Python", "Docker", "AWS", "MongoDB", "REST API"])]
        self.assertEqual(scores, sorted(scores))  # each extra required skill raises the score
        self.assertEqual(len(set(scores)), 4)
        for s in scores:
            self.assertTrue(0 <= s <= 100)

    def test_same_input_gives_same_output(self):
        a = self.m.match(resume_text=STRONG, **PYTHON_JOB)
        b = self.m.match(resume_text=STRONG, **PYTHON_JOB)
        self.assertEqual(a, b)

    def test_skill_names_are_normalised_through_the_skill_database(self):
        r = self.m.match(resume_text="", user_skills=["nodejs", "node js", "reactjs"], job_description="web app", job_skills=["Node.js", "React"])
        self.assertEqual(r["matching_skills"], ["Node.js", "React"])
        self.assertEqual(r["missing_skills"], [])

    def test_skills_only_in_the_job_text_count_half(self):
        r = self.m.match(resume_text="Skills: Python", user_skills=["Python"], job_title="Developer",
                         job_description="We use Python and Docker every day.", job_skills=["Python"])
        self.assertEqual(r["matching_skills"], ["Python"])
        self.assertEqual(r["missing_skills"], ["Docker"])
        self.assertEqual(r["missing_skill_details"][0]["priority"], "medium")
        self.assertAlmostEqual(r["components"]["skills"]["score"], 100 * 1.0 / 1.5, places=1)

    def test_a_job_with_no_known_skills_leaves_the_skill_component_out(self):
        r = self.m.match(resume_text=STRONG, job_title="Associate", job_description="Support the team with day to day tasks and learn on the job.")
        self.assertIsNone(r["components"]["skills"]["score"])
        self.assertEqual(r["components"]["skills"]["effective_weight"], 0)
        self.assertAlmostEqual(sum(c["effective_weight"] for c in r["components"].values()), 1.0, places=3)

    # ------------------------------------------------------------- weights
    def test_weights_can_be_overridden_per_request(self):
        off = {"experience": 0, "education": 0, "preferences": 0}  # weights sent per request are merged over the configured ones, so switch the rest off explicitly
        skills_only = self.m.match(resume_text=STRONG, weights={"text": 0, "skills": 1, **off}, **PYTHON_JOB)
        text_only = self.m.match(resume_text=STRONG, weights={"text": 1, "skills": 0, **off}, **PYTHON_JOB)
        self.assertEqual(skills_only["match_score"], round(skills_only["components"]["skills"]["score"]))
        self.assertEqual(text_only["match_score"], round(text_only["components"]["text"]["score"]))
        self.assertNotEqual(skills_only["match_score"], text_only["match_score"])

    def test_brief_40_40_10_10_split(self):
        r = self.m.match(resume_text=STRONG, user_experience_years=3, user_education_level="bachelors", job_min_years=2, job_education_level="bachelors",
                         weights={"text": 0.4, "skills": 0.4, "experience": 0.1, "education": 0.1, "preferences": 0}, **PYTHON_JOB)
        c = r["components"]
        expected = 0.4 * c["text"]["score"] + 0.4 * c["skills"]["score"] + 0.1 * c["experience"]["score"] + 0.1 * c["education"]["score"]
        self.assertEqual(r["match_score"], round(expected))

    def test_bad_weights_are_rejected(self):
        with self.assertRaises(ValueError):
            self.m.match(resume_text=STRONG, weights={"colour": 1}, **PYTHON_JOB)
        with self.assertRaises(ValueError):
            self.m.match(resume_text=STRONG, weights={"text": -1}, **PYTHON_JOB)
        with self.assertRaises(ValueError):  # every component that could be scored has weight 0
            self.m.match(resume_text=STRONG, weights={"text": 0, "skills": 0, "experience": 0, "education": 0, "preferences": 0}, **PYTHON_JOB)

    # ---------------------------------------------------- experience / education
    def test_experience_meeting_or_beating_the_requirement_scores_full(self):
        for years in (2, 6):
            r = self.m.match(resume_text=STRONG, user_experience_years=years, job_min_years=2, **PYTHON_JOB)
            self.assertEqual(r["components"]["experience"]["score"], 100.0)
            self.assertEqual(r["experience_match"], "Excellent")

    def test_experience_shortfall_lowers_the_score_without_a_cliff(self):
        near = self.m.match(resume_text=STRONG, user_experience_years=2.5, job_min_years=3, **PYTHON_JOB)["components"]["experience"]["score"]
        far = self.m.match(resume_text=STRONG, user_experience_years=0, job_min_years=5, **PYTHON_JOB)["components"]["experience"]["score"]
        self.assertGreater(near, 80)
        self.assertLess(far, 15)
        self.assertGreater(self.m.match(resume_text=STRONG, user_experience_years=0, job_min_years=1, **PYTHON_JOB)["components"]["experience"]["score"], 0)

    def test_experience_level_sets_a_floor_when_no_years_are_given(self):
        r = self.m.match(resume_text=STRONG, user_experience_years=0, job_experience_level="senior", **PYTHON_JOB)
        self.assertEqual(r["components"]["experience"]["detail"]["required_years"], 5)
        self.assertLess(r["components"]["experience"]["score"], 15)

    def test_unknown_candidate_experience_is_left_out_not_counted_as_zero(self):
        r = self.m.match(resume_text=STRONG, user_experience_years=None, job_min_years=3, **PYTHON_JOB)
        self.assertIsNone(r["components"]["experience"]["score"])
        self.assertIsNone(r["experience_match"])

    def test_education(self):
        def edu(user, job):
            return self.m.match(resume_text=STRONG, user_education_level=user, job_education_level=job, **PYTHON_JOB)["components"]["education"]["score"]
        self.assertEqual(edu("masters", "bachelors"), 100.0)  # over-qualified is fine
        self.assertEqual(edu("bachelors", "bachelors"), 100.0)
        self.assertEqual(edu("bachelors", "masters"), 50.0)
        self.assertEqual(edu("diploma", "masters"), 0.0)
        self.assertEqual(edu(None, "any"), 100.0)  # nothing required
        self.assertIsNone(edu(None, "masters"))  # required but unknown: left out, not a mismatch

    # --------------------------------------------------------- preferences
    def test_preferences_are_left_out_when_the_candidate_has_none(self):
        r = self.m.match(resume_text=STRONG, job_location="Ahmedabad", job_type="full_time", **PYTHON_JOB)
        self.assertIsNone(r["components"]["preferences"]["score"])

    def test_location_and_job_type_preferences(self):
        base = dict(resume_text=STRONG, job_location="Ahmedabad, Gujarat", **PYTHON_JOB)
        pref = lambda **kw: self.m.match(**base, **kw)["components"]["preferences"]["score"]  # noqa: E731
        self.assertEqual(pref(user_preferred_locations=["ahmedabad"]), 100.0)
        self.assertEqual(pref(user_preferred_locations=["Pune"]), 0.0)
        self.assertEqual(pref(user_preferred_locations=["Pune"], job_is_remote=True), 100.0)
        self.assertEqual(pref(user_preferred_job_types=["full_time"], job_type="full_time"), 100.0)
        self.assertEqual(pref(user_preferred_job_types=["internship"], job_type="full_time"), 0.0)
        self.assertEqual(pref(user_preferred_locations=["Ahmedabad"], user_preferred_job_types=["internship"], job_type="full_time"), 50.0)
        self.assertEqual(pref(user_location="Ahmedabad"), 100.0)
        self.assertEqual(pref(user_location="Pune"), 30.0)

    # ----------------------------------------------------------- degenerate
    def test_skills_only_candidate_without_resume_text(self):
        r = self.m.match(resume_text="", user_skills=["Python", "Docker"], **PYTHON_JOB)
        self.assertEqual(r["text_similarity"], 0.0)
        self.assertEqual(r["matching_skills"], ["Python", "Docker"])
        self.assertGreater(r["match_score"], 0)

    def test_result_shape(self):
        r = self.m.match(resume_text=STRONG, **PYTHON_JOB)
        for key in ("match_score", "verdict", "text_similarity", "matching_skills", "missing_skills", "components", "explanations", "model_version"):
            self.assertIn(key, r)
        self.assertEqual(set(r["components"]), {"text", "skills", "experience", "education", "preferences", "category"})
        json.dumps(r)  # must be JSON-serialisable as is

    def test_verdict_follows_the_score(self):
        self.assertEqual(self.m.match(resume_text=STRONG, **PYTHON_JOB)["verdict"], "Strong candidate")
        self.assertEqual(self.m.match(resume_text=NON_TECH, **PYTHON_JOB)["verdict"], "Weak fit")


WEB_JOB = dict(
    job_title="Full Stack Web Developer", job_description="Build responsive web apps with React, Node.js, Express and MongoDB.",
    job_skills=["React", "Node.js", "Express", "MongoDB"], job_category="Web Developer",
)
PY_JOB_CAT = {**PYTHON_JOB, "job_category": "Python Developer"}
DESIGN_JOB_CAT = {**DESIGN_JOB, "job_category": "UI/UX Designer"}


class RecommendTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        train_match_model(EXTRACTOR, Path(cls.tmp.name))
        cls.m = JobMatcher(EXTRACTOR, Path(cls.tmp.name))
        cls.jobs = [{"id": "design", **DESIGN_JOB_CAT}, {"id": "web", **WEB_JOB}, {"id": "python", **PY_JOB_CAT}]

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_category_component_scores_the_top_category_full_and_scales_the_rest(self):
        cats = [{"label": "Python Developer", "probability": 0.6}, {"label": "Web Developer", "probability": 0.3}]
        score = lambda job_cat: self.m.match(resume_text=STRONG, user_categories=cats, job_category=job_cat, **PYTHON_JOB)["components"]["category"]["score"]  # noqa: E731
        self.assertEqual(score("Python Developer"), 100.0)
        self.assertEqual(score("Web Developer"), 50.0)
        self.assertEqual(score("Accountant"), 0.0)
        self.assertIsNone(score("Other"))
        self.assertIsNone(score(None))

    def test_category_does_not_change_plain_match_scores(self):
        a = self.m.match(resume_text=STRONG, **PYTHON_JOB)["match_score"]
        b = self.m.match(resume_text=STRONG, job_category="Python Developer", user_categories=[{"label": "Python Developer", "probability": 0.9}], **PYTHON_JOB)["match_score"]
        self.assertEqual(a, b)  # weight 0 outside recommendations

    def test_best_job_comes_first_and_results_are_ranked_dynamically(self):
        python_dev = "Backend developer. Skills: Python, MongoDB, Docker, AWS, REST API. Built REST APIs and background jobs in Python and deployed them with Docker on AWS."
        out = self.m.recommend(dict(resume_text=python_dev, user_experience_years=3), self.jobs, top_k=3)
        ids = [r["job_id"] for r in out["recommendations"]]
        self.assertEqual(ids[0], "python")
        self.assertEqual(ids[-1], "design")
        self.assertEqual([r["rank"] for r in out["recommendations"]], [1, 2, 3])
        scores = [r["match_score"] for r in out["recommendations"]]
        self.assertEqual(scores, sorted(scores, reverse=True))
        # a different candidate gets a different order: nothing is hardcoded
        designer = self.m.recommend(dict(resume_text="UI designer. Skills: Figma, Wireframing, Prototyping. Designed prototypes and ran usability tests.", user_skills=["Figma"]), self.jobs, top_k=3)
        self.assertEqual(designer["recommendations"][0]["job_id"], "design")
        web_dev = "Web developer. Skills: React, Node.js, Express, MongoDB. Built responsive web apps with React and Node.js."
        self.assertEqual(self.m.recommend(dict(resume_text=web_dev), self.jobs)["recommendations"][0]["job_id"], "web")

    def test_top_k_min_score_and_empty_input(self):
        cand = dict(resume_text=STRONG)
        self.assertEqual(len(self.m.recommend(cand, self.jobs, top_k=1)["recommendations"]), 1)
        out = self.m.recommend(cand, self.jobs, top_k=10, min_score=60)
        self.assertTrue(all(r["match_score"] >= 60 for r in out["recommendations"]))
        self.assertLess(len(out["recommendations"]), 3)
        self.assertEqual(self.m.recommend(cand, [], top_k=5)["recommendations"], [])

    def test_category_feature_lifts_the_job_in_the_candidates_category(self):
        cand = dict(resume_text="Developer with some JavaScript.", user_skills=["JavaScript"])
        plain = {r["job_id"]: r["match_score"] for r in self.m.recommend(cand, self.jobs)["recommendations"]}
        with_cat = {r["job_id"]: r["match_score"] for r in self.m.recommend({**cand, "user_categories": [{"label": "Web Developer", "probability": 0.8}]}, self.jobs)["recommendations"]}
        self.assertGreater(with_cat["web"] - plain["web"], with_cat["python"] - plain["python"])

    def test_item_shape_and_determinism(self):
        a = self.m.recommend(dict(resume_text=STRONG), self.jobs)
        self.assertEqual(a, self.m.recommend(dict(resume_text=STRONG), self.jobs))
        item = a["recommendations"][0]
        for key in ("job_id", "rank", "match_score", "verdict", "matching_skills", "missing_skills", "missing_skill_details", "components", "reasons"):
            self.assertIn(key, item)
        json.dumps(a)

    def test_batched_similarity_matches_individual_match_outputs(self):
        candidate = {"resume_text": STRONG, "user_skills": ["Python", "MongoDB"], "user_categories": [{"label": "Python Developer", "probability": 0.8}]}
        weights = {**self.m.cfg["weights"], **self.m.cfg["recommend_weights"]}
        expected = {
            job["id"]: self.m.match(**candidate, **{k: v for k, v in job.items() if k != "id"}, weights=weights)
            for job in self.jobs
        }
        actual = {item["job_id"]: item for item in self.m.recommend(candidate, self.jobs, top_k=len(self.jobs))["recommendations"]}
        for job_id, result in expected.items():
            self.assertEqual(actual[job_id]["text_similarity"], result["text_similarity"])
            self.assertEqual(actual[job_id]["match_score"], result["match_score"])
            self.assertEqual(actual[job_id]["matching_skills"], result["matching_skills"])

    def test_concurrent_recommendations_do_not_share_or_mutate_results(self):
        candidate = {"resume_text": STRONG, "user_skills": ["Python", "MongoDB"]}
        with ThreadPoolExecutor(max_workers=4) as pool:
            outputs = list(pool.map(lambda _: self.m.recommend(candidate, self.jobs, top_k=3), range(4)))
        self.assertTrue(all(output == outputs[0] for output in outputs[1:]))

    def test_unavailable_matcher_raises(self):
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(RuntimeError):
                JobMatcher(EXTRACTOR, Path(d)).recommend(dict(resume_text="x"), self.jobs)


class ConfigTests(unittest.TestCase):
    def test_bundled_config_is_valid_and_overrides_defaults(self):
        cfg = load_match_config()
        self.assertAlmostEqual(sum(cfg["weights"].values()), 1.0, places=6)
        self.assertEqual(set(cfg["weights"]), set(DEFAULT_CONFIG["weights"]))

    def test_invalid_config_is_refused(self):
        with tempfile.TemporaryDirectory() as d:
            all_zero = {k: 0 for k in DEFAULT_CONFIG["weights"]}
            for bad in ({"weights": all_zero}, {"recommend_weights": all_zero}, {"weights": {"text": -1}}, {"weights": {"nonsense": 1}}, {"text_similarity_full_score": 0}):
                p = Path(d, "c.json")
                p.write_text(json.dumps(bad))
                with self.assertRaises(ValueError, msg=str(bad)):
                    load_match_config(p)


if __name__ == "__main__":
    unittest.main()
