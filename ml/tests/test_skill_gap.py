"""Skill gap analysis (Phase 10). Needs no trained model."""
import json
import tempfile
import unittest
from pathlib import Path

import config
from services.skill_extractor import SkillExtractor
from services.skill_gap import SkillGapAnalyzer, load_gap_config, load_prerequisites

EXTRACTOR = SkillExtractor.from_files()
ML_JOB = {"id": "ml", "job_title": "Platform Engineer", "job_skills": ["Python", "Docker", "AWS", "Kubernetes"], "job_description": "Run and ship our services."}
API_JOB = {"id": "api", "job_title": "Backend Developer", "job_skills": ["Python", "Docker", "PostgreSQL"], "job_description": "Build services."}


def analyzer(prereqs=None, cfg=None) -> SkillGapAnalyzer:
    return SkillGapAnalyzer(EXTRACTOR, gap_config=cfg, prerequisites=prereqs)


def names(items) -> list[str]:
    return [i["name"] for i in items]


class SingleJobTests(unittest.TestCase):
    def test_have_missing_and_coverage_come_from_the_data(self):
        r = analyzer({}).analyze(jobs=[ML_JOB], user_skills=["Python", "Pandas", "NumPy", "MongoDB"])
        self.assertEqual(names(r["have"]), ["Python"])
        self.assertEqual(sorted(names(r["missing"])), ["AWS", "Docker", "Kubernetes"])
        self.assertEqual(r["coverage"], 25.0)  # 1 of 4 listed skills
        self.assertTrue(all(m["priority"] == "high" for m in r["missing"]))  # listed by the recruiter
        self.assertEqual(r["target_jobs"], 1)

    def test_changing_the_candidate_changes_the_result(self):
        a = analyzer({})
        low = a.analyze(jobs=[ML_JOB], user_skills=["Python"])
        high = a.analyze(jobs=[ML_JOB], user_skills=["Python", "Docker", "AWS"])
        self.assertGreater(high["coverage"], low["coverage"])
        self.assertEqual(names(high["missing"]), ["Kubernetes"])

    def test_text_only_skills_are_medium_and_count_half(self):
        job = {"job_title": "Developer", "job_skills": ["Python"], "job_description": "You will also use Docker every day."}
        r = analyzer({}).analyze(jobs=[job], user_skills=["Python"])
        docker = next(m for m in r["missing"] if m["name"] == "Docker")
        self.assertEqual(docker["priority"], "medium")
        self.assertEqual(docker["jobs_mentioning"], 1)
        self.assertAlmostEqual(r["coverage"], round(100 * 1 / 1.5, 1))

    def test_names_are_normalised_through_the_skill_database(self):
        r = analyzer({}).analyze(jobs=[{"job_title": "Dev", "job_skills": ["Node.js", "MongoDB"]}], user_skills=["nodejs", "mongodb"])
        self.assertEqual(r["missing"], [])
        self.assertEqual(r["coverage"], 100.0)
        self.assertIn("all 2 skills", r["summary"])

    def test_resume_text_counts_as_skills_the_candidate_has(self):
        r = analyzer({}).analyze(jobs=[ML_JOB], resume_text="Built APIs in Python and deployed them with Docker on AWS.")
        self.assertEqual(names(r["missing"]), ["Kubernetes"])

    def test_a_beginner_with_no_skills_gets_everything_as_missing(self):
        r = analyzer({}).analyze(jobs=[ML_JOB])
        self.assertEqual(r["coverage"], 0.0)
        self.assertEqual(r["have"], [])
        self.assertEqual(r["user_skill_count"], 0)
        self.assertEqual(len(r["missing"]), 4)

    def test_jobs_without_known_skills_give_no_coverage_instead_of_a_fake_number(self):
        r = analyzer({}).analyze(jobs=[{"job_title": "Receptionist", "job_description": "Welcome visitors and answer the phone politely."}], user_skills=["Python"])
        self.assertIsNone(r["coverage"])
        self.assertEqual((r["have"], r["missing"], r["recommended_to_learn"]), ([], [], []))
        self.assertIn("nothing to compare", r["summary"])

    def test_no_jobs_is_an_error(self):
        with self.assertRaises(ValueError):
            analyzer({}).analyze(jobs=[], user_skills=["Python"])

    def test_unknown_skills_are_compared_by_exact_name(self):
        job = [{"job_title": "Dev", "job_skills": ["Acme-Lang"]}]
        same = analyzer({}).analyze(jobs=job, user_skills=["acme-lang"])  # not in the skill database: matched by name, ignoring case
        self.assertEqual((same["missing_count"], same["have_count"]), (0, 1))
        other = analyzer({}).analyze(jobs=job, user_skills=["Other-Lang"])
        self.assertEqual(other["missing"][0]["category"], "Other")


class MultiJobTests(unittest.TestCase):
    def test_demand_counts_jobs_and_priority_follows_the_share(self):
        jobs = [ML_JOB, API_JOB, {"id": "x", "job_title": "Dev", "job_skills": ["Python", "Docker"]}, {"id": "y", "job_title": "Dev", "job_skills": ["Python", "Kubernetes"]}]
        r = analyzer({}).analyze(jobs=jobs, user_skills=["Python"])
        by = {m["name"]: m for m in r["missing"]}
        self.assertEqual(by["Docker"]["jobs_requiring"], 3)
        self.assertEqual(by["Docker"]["priority"], "high")  # 3 of 4 jobs
        self.assertEqual(by["Docker"]["demand"], 0.75)
        self.assertEqual(by["Kubernetes"]["priority"], "high")  # 2 of 4 jobs is exactly the 50% threshold
        self.assertEqual(by["PostgreSQL"]["priority"], "medium")  # 1 of 4 -> demand 0.25 >= 0.2
        self.assertEqual(names(r["missing"])[0], "Docker")  # the most wanted skill is first

    def test_rarely_wanted_skills_are_low_priority(self):
        jobs = [{"job_title": "Dev", "job_skills": ["Python"]}] * 1 + [{"job_title": f"Dev{i}", "job_skills": ["Python"]} for i in range(7)]
        jobs.append({"job_title": "Dev", "job_skills": ["Python", "Terraform"]})
        r = analyzer({}).analyze(jobs=jobs, user_skills=["Python"])
        self.assertEqual(r["missing"][0]["name"], "Terraform")
        self.assertEqual(r["missing"][0]["priority"], "low")  # 1 of 9 jobs

    def test_per_job_view_sorts_the_closest_job_first(self):
        r = analyzer({}).analyze(jobs=[ML_JOB, API_JOB], user_skills=["Python", "Docker", "PostgreSQL"])
        self.assertEqual([p["job_id"] for p in r["per_job"]], ["api", "ml"])
        self.assertEqual(r["per_job"][0]["coverage"], 100.0)
        self.assertEqual(r["per_job"][1]["missing_required"], ["AWS", "Kubernetes"])

    def test_categories_show_where_the_gap_is(self):
        r = analyzer({}).analyze(jobs=[ML_JOB], user_skills=["Python"])
        cats = {c["category"]: c for c in r["categories"]}
        self.assertEqual(cats["Programming"]["coverage"], 100.0)
        self.assertEqual(cats["Cloud & DevOps"]["missing"], 3)


class LearningPathTests(unittest.TestCase):
    PRE = {"Kubernetes": ["Docker"], "Docker": ["Linux"], "Django": ["Python"]}

    def test_prerequisites_come_before_the_skill_that_needs_them(self):
        r = analyzer(self.PRE).analyze(jobs=[{"job_title": "Dev", "job_skills": ["Kubernetes"]}], user_skills=[])
        path = names(r["recommended_to_learn"])
        self.assertEqual(path, ["Linux", "Docker", "Kubernetes"])
        linux = r["recommended_to_learn"][0]
        self.assertTrue(linux["is_prerequisite"])
        self.assertEqual(linux["unlocks"], ["Kubernetes"])
        self.assertEqual(linux["priority"], "high")  # inherits the priority of what it unlocks
        self.assertEqual([p["order"] for p in r["recommended_to_learn"]], [1, 2, 3])
        self.assertEqual(r["missing"][0]["missing_prerequisites"], ["Linux", "Docker"])

    def test_prerequisites_the_candidate_already_has_are_skipped(self):
        r = analyzer(self.PRE).analyze(jobs=[{"job_title": "Dev", "job_skills": ["Kubernetes"]}], user_skills=["Linux"])
        self.assertEqual(names(r["recommended_to_learn"]), ["Docker", "Kubernetes"])
        self.assertEqual(r["missing"][0]["builds_on"], ["Linux"])  # Kubernetes: not a direct prerequisite held, so the same-category skill the candidate has

    def test_the_path_is_cut_to_the_limit_without_splitting_a_skill_from_its_prerequisites(self):
        jobs = [{"job_title": "Dev", "job_skills": ["Kubernetes", "Django", "AWS", "Terraform"]}]
        r = analyzer(self.PRE).analyze(jobs=jobs, user_skills=[], max_recommendations=4)
        path = names(r["recommended_to_learn"])
        self.assertLessEqual(len(path), 4)
        for dependent, pres in (("Kubernetes", ["Linux", "Docker"]), ("Django", ["Python"])):
            if dependent in path:
                self.assertTrue(all(p in path[: path.index(dependent)] for p in pres), path)
        for p in ("Linux", "Docker"):  # no orphan prerequisite when its dependent was cut
            if p in path:
                self.assertIn("Kubernetes", path)

    def test_a_skill_that_is_both_wanted_and_a_prerequisite_is_not_marked_as_only_a_prerequisite(self):
        jobs = [{"job_title": "Dev", "job_skills": ["Kubernetes", "Docker"]}]
        r = analyzer(self.PRE).analyze(jobs=jobs, user_skills=[])
        docker = next(p for p in r["recommended_to_learn"] if p["name"] == "Docker")
        self.assertFalse(docker["is_prerequisite"])
        self.assertIn("prerequisite for Kubernetes", docker["reason"])

    def test_builds_on_lists_related_skills_the_candidate_has(self):
        r = analyzer({}).analyze(jobs=[{"job_title": "Dev", "job_skills": ["Docker"]}], user_skills=["AWS", "Python"])
        self.assertEqual(r["missing"][0]["builds_on"], ["AWS"])  # same category (Cloud & DevOps)


class ConfigTests(unittest.TestCase):
    def test_the_shipped_files_load(self):
        cfg = load_gap_config()
        self.assertEqual(cfg["max_recommendations"], 8)
        self.assertGreater(len(load_prerequisites()), 30)

    def test_every_skill_in_the_shipped_prerequisite_list_exists_in_the_skill_database(self):
        known = {s.name for s in EXTRACTOR.skills}
        bad = [n for k, v in load_prerequisites().items() for n in [k, *v] if n not in known]
        self.assertEqual(bad, [], f"unknown skill names in skill_paths.json: {bad}")

    def test_a_cycle_is_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "paths.json"
            p.write_text(json.dumps({"prerequisites": {"A": ["B"], "B": ["C"], "C": ["A"]}}))
            with self.assertRaisesRegex(ValueError, "cycle"):
                load_prerequisites(p)

    def test_self_reference_and_bad_shapes_are_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "paths.json"
            for bad in ({"prerequisites": {"A": ["A"]}}, {"prerequisites": {"A": "B"}}, {"prerequisites": []}):
                p.write_text(json.dumps(bad))
                with self.assertRaises(ValueError):
                    load_prerequisites(p)

    def test_a_broken_gap_config_is_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "gap.json"
            for bad in ({"priority": {"high_min_required_share": 0}}, {"max_recommendations": 0}, {"max_recommendations": "8"}, {"per_job_limit": 1000}):
                p.write_text(json.dumps(bad))
                with self.assertRaises(ValueError):
                    load_gap_config(p)

    def test_the_inference_settings_follow_the_match_config(self):
        a = analyzer({})
        raw = json.loads(config.MATCH_CONFIG_FILE.read_text(encoding="utf-8"))
        self.assertEqual(a.inferred_weight, raw["inferred_skill_weight"])

    def test_deterministic(self):
        a = analyzer()
        jobs = [ML_JOB, API_JOB]
        self.assertEqual(a.analyze(jobs=jobs, user_skills=["Python"]), a.analyze(jobs=jobs, user_skills=["Python"]))


if __name__ == "__main__":
    unittest.main()
