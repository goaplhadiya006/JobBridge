"""HTTP-level tests. Skipped automatically when FastAPI/httpx are not installed (pip install -r requirements-dev.txt)."""
import importlib.util
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

HAVE_API = all(importlib.util.find_spec(m) for m in ("fastapi", "httpx", "multipart", "pydantic"))
try:
    from tests.pdf_helpers import make_pdf
except ImportError:
    make_pdf = None
from tests.sample_resumes import STRONG


@unittest.skipUnless(HAVE_API, "fastapi/httpx not installed")
class ApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from fastapi.testclient import TestClient
        import main

        cls.main = main
        cls.client = TestClient(main.app)

    def test_health(self):
        r = self.client.get("/ml/health")
        self.assertEqual(r.status_code, 200)
        body = r.json()
        self.assertEqual(body["status"], "ok")
        self.assertGreater(body["skills_loaded"], 100)

    def test_extract_skills(self):
        r = self.client.post("/ml/extract-skills", json={"text": "Python, MongoDB and Docker"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual({s["name"] for s in r.json()["skills"]}, {"Python", "MongoDB", "Docker"})

    def test_extract_skills_validation(self):
        self.assertEqual(self.client.post("/ml/extract-skills", json={"text": ""}).status_code, 422)
        self.assertEqual(self.client.post("/ml/extract-skills", json={}).status_code, 422)

    def test_extract_skills_with_extra_skills(self):
        r = self.client.post("/ml/extract-skills", json={"text": "I know Acme-Lang", "extra_skills": [{"name": "Acme-Lang", "category": "Programming"}]})
        self.assertEqual([s["name"] for s in r.json()["skills"]], ["Acme-Lang"])

    def test_analyze_resume_text(self):
        r = self.client.post("/ml/analyze-resume", data={"text": STRONG})
        self.assertEqual(r.status_code, 200)
        body = r.json()
        self.assertIn("overall", body["score"])
        self.assertEqual(body["contact"]["email"], "asha.patel@example.com")

    def test_analyze_resume_requires_input(self):
        self.assertEqual(self.client.post("/ml/analyze-resume").status_code, 400)

    def test_analyze_resume_rejects_too_little_text(self):
        r = self.client.post("/ml/analyze-resume", data={"text": "hi there"})
        self.assertEqual(r.status_code, 422)
        self.assertEqual(r.json()["code"], "no_text")

    @unittest.skipUnless(make_pdf, "reportlab not installed")
    def test_analyze_resume_pdf_and_bad_pdf(self):
        ok = self.client.post("/ml/analyze-resume", files={"file": ("cv.pdf", make_pdf(STRONG), "application/pdf")})
        self.assertEqual(ok.status_code, 200)
        self.assertIn("Python", {s["name"] for s in ok.json()["skills"]})
        bad = self.client.post("/ml/analyze-resume", files={"file": ("cv.pdf", b"not a pdf", "application/pdf")})
        self.assertEqual(bad.status_code, 422)

    def test_health_reports_classifier_state(self):
        models = self.client.get("/ml/health").json()["models"]
        self.assertIn("available", models["resume_classifier"])

    def test_classify_resume(self):
        _, _, clf = self.main.get_services()
        r = self.client.post("/ml/classify-resume", json={"text": STRONG})
        if not clf.available:  # model not trained on this machine: the endpoint must say so cleanly
            self.assertEqual(r.status_code, 503)
            return
        self.assertEqual(r.status_code, 200)
        body = r.json()
        self.assertIn(body["predicted"], clf.labels)
        self.assertEqual(len(body["top"]), 3)
        self.assertEqual(self.client.post("/ml/classify-resume", json={"text": "too short"}).status_code, 422)

    def test_analyze_resume_includes_category_when_model_is_available(self):
        _, _, clf = self.main.get_services()
        body = self.client.post("/ml/analyze-resume", data={"text": STRONG}).json()
        self.assertIn("category", body)
        self.assertEqual(body["category"] is not None, clf.available)

    # ---- Phase 8: POST /ml/match-job (a matcher is fitted into a temp folder, so these do not need `python train.py`)
    def _trained_matcher(self):
        from services.job_matcher import JobMatcher
        from training.match_model import train_match_model

        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        extractor = self.main.get_services()[0]
        train_match_model(extractor, Path(tmp.name))
        return JobMatcher(extractor, Path(tmp.name))

    def test_match_job(self):
        matcher = self._trained_matcher()
        body = {"resume_text": STRONG, "job_title": "Python Developer", "job_description": "Build REST APIs in Python with MongoDB and Docker.",
                "job_skills": ["Python", "MongoDB", "Docker", "Kubernetes"], "user_experience_years": 2, "job_min_years": 1, "user_education_level": "bachelors"}
        with mock.patch.object(self.main, "get_matcher", return_value=matcher):
            r = self.client.post("/ml/match-job", json=body)
            self.assertEqual(r.status_code, 200, r.text)
            out = r.json()
            self.assertTrue(0 <= out["match_score"] <= 100)
            # the three listed skills come first; "REST API" is also found (it is in the job text and in the resume), so it follows them
            self.assertEqual(out["matching_skills"][:3], ["Python", "MongoDB", "Docker"])
            self.assertEqual(out["missing_skills"], ["Kubernetes"])
            self.assertGreater(out["text_similarity"], 0)
            # weights can be sent per request; unknown fields and negative values are rejected
            self.assertEqual(self.client.post("/ml/match-job", json={**body, "weights": {"text": 1, "skills": 0, "experience": 0, "education": 0, "preferences": 0}}).status_code, 200)
            self.assertEqual(self.client.post("/ml/match-job", json={**body, "weights": {"colour": 1}}).status_code, 422)
            self.assertEqual(self.client.post("/ml/match-job", json={**body, "weights": {"text": -1}}).status_code, 422)
            self.assertEqual(self.client.post("/ml/match-job", json={**body, "weights": {k: 0 for k in ("text", "skills", "experience", "education", "preferences")}}).status_code, 422)

    def test_match_job_validation(self):
        matcher = self._trained_matcher()
        with mock.patch.object(self.main, "get_matcher", return_value=matcher):
            self.assertEqual(self.client.post("/ml/match-job", json={"job_description": "Python developer"}).status_code, 422)  # no resume text and no skills
            self.assertEqual(self.client.post("/ml/match-job", json={"resume_text": "x"}).status_code, 422)  # no job description
            self.assertEqual(self.client.post("/ml/match-job", json={"resume_text": "x", "job_description": "y", "job_education_level": "wizard"}).status_code, 422)

    def test_match_job_without_a_trained_matcher_is_503(self):
        from services.job_matcher import JobMatcher

        with tempfile.TemporaryDirectory() as d:
            empty = JobMatcher(self.main.get_services()[0], Path(d))
        with mock.patch.object(self.main, "get_matcher", return_value=empty):
            r = self.client.post("/ml/match-job", json={"resume_text": STRONG, "job_description": "Python developer"})
            self.assertEqual(r.status_code, 503)
            self.assertIn("python train.py", r.json()["detail"])

    def test_match_job_requires_the_service_token_when_configured(self):
        with mock.patch.object(self.main, "SERVICE_TOKEN", "topsecret"):
            self.assertEqual(self.client.post("/ml/match-job", json={"resume_text": STRONG, "job_description": "Python"}).status_code, 401)

    def test_recommend_jobs(self):
        matcher = self._trained_matcher()
        jobs = [
            {"id": "py", "job_title": "Python Developer", "job_description": "Build REST APIs in Python with MongoDB and Docker.", "job_skills": ["Python", "MongoDB", "Docker"], "job_category": "Python Developer"},
            {"id": "ui", "job_title": "UI Designer", "job_description": "Design wireframes and prototypes in Figma.", "job_skills": ["Figma", "Wireframing"], "job_category": "UI/UX Designer"},
        ]
        body = {"resume_text": STRONG, "user_categories": [{"label": "Python Developer", "probability": 0.8}], "jobs": jobs, "top_k": 5}
        with mock.patch.object(self.main, "get_matcher", return_value=matcher):
            r = self.client.post("/ml/recommend-jobs", json=body)
            self.assertEqual(r.status_code, 200, r.text)
            out = r.json()
            self.assertEqual([x["job_id"] for x in out["recommendations"]], ["py", "ui"])
            self.assertEqual(out["recommendations"][0]["rank"], 1)
            self.assertEqual(self.client.post("/ml/recommend-jobs", json={**body, "jobs": []}).json()["recommendations"], [])
            self.assertEqual(self.client.post("/ml/recommend-jobs", json={**body, "top_k": 1}).json()["recommendations"][0]["job_id"], "py")
            self.assertEqual(self.client.post("/ml/recommend-jobs", json={**body, "jobs": jobs + [jobs[0]]}).status_code, 422)  # duplicate ids
            self.assertEqual(self.client.post("/ml/recommend-jobs", json={**body, "top_k": 0}).status_code, 422)
            self.assertEqual(self.client.post("/ml/recommend-jobs", json={"jobs": jobs}).status_code, 422)  # nothing known about the candidate
            self.assertEqual(self.client.post("/ml/recommend-jobs", json={**body, "jobs": [{"id": "x"}]}).status_code, 422)  # job needs a description

    def test_recommend_jobs_without_matcher_or_token(self):
        from services.job_matcher import JobMatcher

        with tempfile.TemporaryDirectory() as d:
            empty = JobMatcher(self.main.get_services()[0], Path(d))
        job = {"id": "a", "job_description": "Python developer"}
        with mock.patch.object(self.main, "get_matcher", return_value=empty):
            self.assertEqual(self.client.post("/ml/recommend-jobs", json={"resume_text": STRONG, "jobs": [job]}).status_code, 503)
        with mock.patch.object(self.main, "SERVICE_TOKEN", "topsecret"):
            self.assertEqual(self.client.post("/ml/recommend-jobs", json={"resume_text": STRONG, "jobs": [job]}).status_code, 401)

    def test_health_reports_matcher_state(self):
        self.assertIn("available", self.client.get("/ml/health").json()["models"]["job_matcher"])

    # ---- Phase 10: POST /ml/skill-gap (rule based: needs no trained model)
    GAP_BODY = {"user_skills": ["Python", "MongoDB"], "jobs": [{"id": "a", "job_title": "Platform Engineer", "job_skills": ["Python", "Docker", "Kubernetes"]}]}

    def test_skill_gap(self):
        r = self.client.post("/ml/skill-gap", json=self.GAP_BODY)
        self.assertEqual(r.status_code, 200, r.text)
        out = r.json()
        self.assertEqual([m["name"] for m in out["missing"]], ["Docker", "Kubernetes"])
        self.assertEqual([h["name"] for h in out["have"]], ["Python"])
        self.assertEqual(out["coverage"], 33.3)
        self.assertEqual(out["per_job"][0]["job_id"], "a")
        self.assertEqual(out["recommended_to_learn"][0]["name"], "Linux")  # Docker needs Linux first (skill_paths.json)
        self.assertTrue(out["recommended_to_learn"][0]["is_prerequisite"])

    def test_skill_gap_for_a_candidate_with_no_skills(self):
        r = self.client.post("/ml/skill-gap", json={"jobs": self.GAP_BODY["jobs"]})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["coverage"], 0.0)

    def test_skill_gap_validation(self):
        post = lambda body: self.client.post("/ml/skill-gap", json=body).status_code  # noqa: E731
        self.assertEqual(post({"user_skills": ["Python"]}), 422)  # no jobs
        self.assertEqual(post({"user_skills": ["Python"], "jobs": []}), 422)
        self.assertEqual(post({"jobs": [{"id": "a"}]}), 422)  # a job with no title, text or skills
        self.assertEqual(post({**self.GAP_BODY, "jobs": self.GAP_BODY["jobs"] * 2}), 422)  # duplicate ids
        self.assertEqual(post({**self.GAP_BODY, "max_recommendations": 0}), 422)
        self.assertEqual(post({**self.GAP_BODY, "max_recommendations": 31}), 422)

    def test_skill_gap_requires_the_service_token_when_configured(self):
        with mock.patch.object(self.main, "SERVICE_TOKEN", "topsecret"):
            self.assertEqual(self.client.post("/ml/skill-gap", json=self.GAP_BODY).status_code, 401)
            self.assertEqual(self.client.post("/ml/skill-gap", json=self.GAP_BODY, headers={"X-Service-Token": "topsecret"}).status_code, 200)

    def test_service_token_is_enforced_when_configured(self):
        with mock.patch.object(self.main, "SERVICE_TOKEN", "topsecret"):
            self.assertEqual(self.client.post("/ml/extract-skills", json={"text": "Python"}).status_code, 401)
            wrong = self.client.post("/ml/extract-skills", json={"text": "Python"}, headers={"X-Service-Token": "wrong"})
            self.assertEqual(wrong.status_code, 401)
            self.assertNotIn("wrong", wrong.text)
            self.assertNotIn("topsecret", wrong.text)
            self.assertEqual(self.client.post("/ml/extract-skills", json={"text": "Python"}, headers={"X-Service-Token": "topsecret"}).status_code, 200)
            self.assertEqual(self.client.get("/ml/health").status_code, 200)  # health stays open for uptime checks


if __name__ == "__main__":
    unittest.main()
