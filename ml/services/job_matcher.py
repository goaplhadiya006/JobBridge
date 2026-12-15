"""Job match engine (Phase 8): how well does ONE candidate fit ONE job?

The final score (0-100) is a weighted mix of five components. Nothing is hardcoded per job or per person.

  text         TF-IDF vectors of the candidate text and the job text, compared with cosine similarity.
               The TF-IDF term weights (IDF) are learned once by `python train.py` (services/../training/match_model.py)
               and loaded at service start. Raw cosine values of two real documents are small (0.1-0.4 is a good match),
               so the raw value is rescaled with `text_similarity_full_score` from datasets/match_config.json.
  skills       Share of the job's skills the candidate has. Skills listed by the recruiter count fully; skills only
               mentioned in the job text count `inferred_skill_weight` (default half). Names are normalised with the
               skill database, so "nodejs" == "Node.js".
  experience   Candidate years vs the job's minimum years / level, with smoothing so 0 vs 1 year is not a cliff.
  education    Candidate's highest level vs the job's required level. Being over-qualified is never penalised.
  preferences  Location and job type the candidate asked for vs the job. Left out when the candidate has no preferences.
  category     (Phase 9, recommendations; weight 0 for plain matching) The candidate's predicted resume category vs the job's category.

A component the data cannot support (education when the candidate has none on file, preferences when none are set, skills when
the job lists none) is left out and the remaining weights are re-normalised, so missing data never counts as a mismatch.
Weights, the rescaling constant and the verdict thresholds live in datasets/match_config.json and can be overridden per request.

What this is NOT: a model trained on hiring outcomes. No such labels exist in this project. The only learned part is the TF-IDF
term weighting; the rest is a transparent formula. See ml/evaluation/match_report.md for what was and was not measured.
"""
from __future__ import annotations

import json
import logging
import re
from functools import lru_cache
from pathlib import Path
from typing import Iterable

import joblib
from sklearn.metrics.pairwise import cosine_similarity

import config
from preprocessing.classifier_text import prepare_text, skill_token
from training.pipeline import file_sha256

log = logging.getLogger("jobbridge.ml")

COMPONENTS = ("text", "skills", "experience", "education", "preferences", "category")
EDU_LEVELS = {"any": 0, "diploma": 1, "bachelors": 2, "masters": 3, "phd": 4}
DEFAULT_CONFIG = {
    "weights": {"text": 0.35, "skills": 0.35, "experience": 0.10, "education": 0.10, "preferences": 0.10, "category": 0.0},
    "recommend_weights": {"text": 0.30, "skills": 0.30, "experience": 0.08, "education": 0.07, "preferences": 0.10, "category": 0.15},
    "text_similarity_full_score": 0.35,
    "inferred_skill_weight": 0.5,
    "max_inferred_skills": 12,
    "experience_smoothing_years": 0.5,
    "level_min_years": {"fresher": 0, "junior": 1, "mid": 3, "senior": 5},
    "education_points_lost_per_level": 50,
    "location_mismatch_score_when_only_home_city_known": 30,
    "verdicts": [{"min": 70, "label": "Strong candidate"}, {"min": 50, "label": "Good fit"}, {"min": 30, "label": "Partial fit"}, {"min": 0, "label": "Weak fit"}],
    "component_labels": [{"min": 95, "label": "Excellent"}, {"min": 75, "label": "Good"}, {"min": 45, "label": "Fair"}, {"min": 0, "label": "Low"}],
}
_PLACE_SPLIT = re.compile(r"[,/|;()]+")


def load_match_config(path: Path = config.MATCH_CONFIG_FILE) -> dict:
    """datasets/match_config.json merged over the built-in defaults, and validated. A broken file stops the service at start."""
    cfg = json.loads(json.dumps(DEFAULT_CONFIG))
    if path.exists():
        user = json.loads(path.read_text(encoding="utf-8"))
        for k, v in user.items():
            if not k.startswith("_"):
                cfg[k] = {**cfg[k], **v} if isinstance(cfg.get(k), dict) and isinstance(v, dict) else v
    w = cfg["weights"]
    if set(w) - set(COMPONENTS) or any((not isinstance(x, (int, float))) or x < 0 for x in w.values()) or not sum(w.values()) > 0:
        raise ValueError(f"match_config.json: `weights` must use only {COMPONENTS}, be non-negative, and not all be zero.")
    rw = cfg["recommend_weights"]
    if set(rw) - set(COMPONENTS) or any((not isinstance(x, (int, float))) or x < 0 for x in rw.values()) or not sum(rw.values()) > 0:
        raise ValueError(f"match_config.json: `recommend_weights` must use only {COMPONENTS}, be non-negative, and not all be zero.")
    if not 0 < float(cfg["text_similarity_full_score"]) <= 1:
        raise ValueError("match_config.json: text_similarity_full_score must be in (0, 1].")
    return cfg


def _tier(value: float, tiers: list[dict]) -> str:
    for t in sorted(tiers, key=lambda t: -t["min"]):
        if value >= t["min"]:
            return t["label"]
    return tiers[-1]["label"]


def _norm_place(s: str) -> set[str]:
    return {p.strip().lower() for p in _PLACE_SPLIT.split(s or "") if p.strip()}


class JobMatcher:
    def __init__(self, extractor, model_dir: Path | None = None, match_config: dict | None = None):
        self.extractor = extractor
        self.model_dir = Path(model_dir or config.MODEL_PATH)
        self.cfg = match_config or load_match_config()
        self.available = False
        self.reason = "not loaded"
        self.meta: dict = {}
        self._vec = None
        # name/alias (lower case) -> canonical skill name, built from the skill database so "nodejs" and "Node.js" compare equal
        self._canon: dict[str, str] = {}
        self._category: dict[str, str] = {s.name: s.category for s in extractor.skills}
        for s in extractor.skills:
            for term in [s.name, *s.aliases, *s.weak_aliases, *s.exact_aliases]:
                self._canon.setdefault(term.strip().lower(), s.name)
        self._extract = lru_cache(maxsize=1024)(self._extract_uncached)  # same text -> same skills; makes batch use (Phase 9) fast
        self._load()

    # ------------------------------------------------------------------ loading
    def _load(self) -> None:
        model_p, meta_p = self.model_dir / config.MATCH_MODEL_FILE, self.model_dir / config.MATCH_META_FILE
        if not (model_p.exists() and meta_p.exists()):
            self.reason = "model files not found. Run `python train.py` in the ml folder"
            log.warning("Job matcher unavailable: %s", self.reason)
            return
        try:
            meta = json.loads(meta_p.read_text(encoding="utf-8"))
            if meta.get("files", {}).get("vectorizer_sha256") != file_sha256(model_p):  # the .pkl is a pickle: only load files this project wrote
                raise ValueError(f"{model_p.name} does not match the checksum recorded at training time")
            self._vec = joblib.load(model_p)
            self.meta = meta
            self.available, self.reason = True, "ok"
            log.info("Job matcher loaded: %s (%d terms)", meta.get("model_version"), len(self._vec.vocabulary_))
        except Exception as exc:  # a broken model must not stop the rest of the service from starting
            self.available, self.reason = False, f"could not load model: {exc}"
            log.error("Job matcher unavailable: %s", self.reason)

    def info(self) -> dict:
        if not self.available:
            return {"available": False, "reason": self.reason}
        m = self.meta
        return {"available": True, "model_version": m.get("model_version"), "trained_at": m.get("trained_at"), "vocabulary_size": m.get("vocabulary_size"),
                "corpus": m.get("corpus", {}).get("description"), "weights": self.cfg["weights"]}

    # ------------------------------------------------------------------- skills
    def _extract_uncached(self, text: str) -> tuple[tuple[str, int], ...]:
        return tuple((s["name"], s["mentions"]) for s in self.extractor.extract(text))

    def canonical(self, raw: str) -> str:
        """Display name for a skill string: the skill database's name when known ("nodejs" -> "Node.js"), else the cleaned input."""
        cleaned = re.sub(r"\s+", " ", str(raw)).strip()
        return self._canon.get(cleaned.lower(), cleaned)

    def _canonical_list(self, items: Iterable[str]) -> dict[str, str]:
        out: dict[str, str] = {}
        for raw in items:
            name = self.canonical(raw)
            if name:
                out.setdefault(name.lower(), name)
        return out  # lower-case key -> display name, first occurrence wins, order kept

    # --------------------------------------------------------------------- text
    def _doc(self, text: str, skill_names: Iterable[str]) -> str:
        """Cleaned text + one `skill_<name>` token per skill (found in the text and given explicitly), the same representation the classifier uses."""
        prepared = prepare_text(text, None)
        names = {n for n, _ in self._extract(text)} | {n for n in skill_names if n in self._category}
        tokens = sorted({skill_token(n) for n in names} - set(prepared.split()))
        return f"{prepared}\n{' '.join(tokens)}" if tokens else prepared

    def _cosine(self, a: str, b: str) -> float:
        x = self._vec.transform([a, b])
        if x[0].nnz == 0 or x[1].nnz == 0:
            return 0.0
        # The shipped TfidfVectorizer uses norm="l2", so transformed rows
        # are already unit length and their sparse dot product is cosine.
        if getattr(self._vec, "norm", None) == "l2":
            return float(max(0.0, min(1.0, x[0].multiply(x[1]).sum())))
        return float(max(0.0, min(1.0, cosine_similarity(x[0], x[1])[0, 0])))

    def _cosine_many(self, candidate_doc: str, job_docs: list[str]) -> list[float]:
        """Transform a recommendation batch once and compare each job to one candidate."""
        if not job_docs:
            return []
        rows = self._vec.transform([candidate_doc, *job_docs])
        candidate = rows[0]
        if candidate.nnz == 0:
            return [0.0] * len(job_docs)
        jobs = rows[1:]
        if getattr(self._vec, "norm", None) == "l2":
            scores = jobs @ candidate.T
            values = scores.toarray().ravel()
        else:
            values = cosine_similarity(candidate, jobs).ravel()
        return [float(max(0.0, min(1.0, value))) for value in values]

    # ----------------------------------------------------------------- the match
    def match(
        self,
        *,
        resume_text: str = "",
        job_description: str,
        job_title: str = "",
        job_requirements: str = "",
        user_skills: Iterable[str] = (),
        job_skills: Iterable[str] = (),
        user_experience_years: float | None = None,
        job_min_years: float = 0,
        job_experience_level: str | None = None,
        user_education_level: str | None = None,
        job_education_level: str | None = None,
        user_location: str | None = None,
        user_preferred_locations: Iterable[str] = (),
        user_preferred_job_types: Iterable[str] = (),
        job_location: str | None = None,
        job_is_remote: bool = False,
        job_type: str | None = None,
        job_category: str | None = None,
        user_categories: Iterable[dict] = (),
        weights: dict[str, float] | None = None,
        _text_similarity: float | None = None,
    ) -> dict:
        if not self.available:
            raise RuntimeError(self.reason)
        cfg = self.cfg
        job_text = "\n".join(p for p in (job_title, job_title, job_description, job_requirements) if p)  # the title is repeated: it is the strongest signal in a job post

        # ---- skills
        user = self._canonical_list([*user_skills, *(n for n, _ in self._extract(resume_text))]) if resume_text or user_skills else {}
        explicit = self._canonical_list(job_skills)
        inferred_all = [(n, c) for n, c in self._extract("\n".join(p for p in (job_title, job_requirements, job_description) if p)) if n.lower() not in explicit]
        inferred_all.sort(key=lambda t: (-t[1], t[0].lower()))
        inferred = {n.lower(): n for n, _ in inferred_all[: int(cfg["max_inferred_skills"])]}
        job_skill_weight = {**{k: 1.0 for k in explicit}, **{k: float(cfg["inferred_skill_weight"]) for k in inferred}}
        display = {**explicit, **inferred}
        matched = [display[k] for k in job_skill_weight if k in user]
        missing = [display[k] for k in job_skill_weight if k not in user]
        total_w = sum(job_skill_weight.values())
        skill_score = 100.0 * sum(w for k, w in job_skill_weight.items() if k in user) / total_w if total_w else None

        # ---- text
        if resume_text.strip():
            raw_sim = float(_text_similarity) if _text_similarity is not None else self._cosine(self._doc(resume_text, user.values()), self._doc(job_text, display.values()))
        else:
            raw_sim = 0.0
        text_score = 100.0 * min(1.0, raw_sim / float(cfg["text_similarity_full_score"]))

        # ---- experience
        level_years = float(cfg["level_min_years"].get((job_experience_level or "").lower(), 0))
        required_years = max(float(job_min_years or 0), level_years)
        exp_score = None
        if user_experience_years is not None:
            s = float(cfg["experience_smoothing_years"])
            exp_score = 100.0 * min(1.0, (max(0.0, user_experience_years) + s) / (required_years + s))

        # ---- education
        req_level = EDU_LEVELS.get((job_education_level or "any").lower(), 0)
        have_level = EDU_LEVELS.get((user_education_level or "").lower()) if user_education_level else None
        edu_score = None
        if req_level == 0:
            edu_score = 100.0
        elif have_level is not None:
            edu_score = max(0.0, 100.0 - float(cfg["education_points_lost_per_level"]) * max(0, req_level - have_level))

        # ---- preferences (location and job type the candidate asked for)
        parts: list[float] = []
        prefs_locs = [p for p in user_preferred_locations if str(p).strip()]
        job_places = _norm_place(job_location or "")
        if job_is_remote and (prefs_locs or user_location):
            parts.append(100.0)
        elif prefs_locs and job_places:
            parts.append(100.0 if any(_norm_place(p) & job_places for p in prefs_locs) else 0.0)
        elif user_location and job_places:
            parts.append(100.0 if _norm_place(user_location) & job_places else float(cfg["location_mismatch_score_when_only_home_city_known"]))
        types = [t for t in user_preferred_job_types if str(t).strip()]
        if types and job_type:
            parts.append(100.0 if job_type in types else 0.0)
        pref_score = sum(parts) / len(parts) if parts else None

        # ---- category: the classifier's top categories for the candidate, [{label, probability}], vs the job's category
        cat_score = None
        probs = {str(c.get("label")): float(c.get("probability", 0)) for c in user_categories if c.get("label")}
        if probs and job_category and job_category != "Other":
            top = max(probs.values())
            cat_score = 100.0 * probs.get(job_category, 0.0) / top if top > 0 else None  # the top category scores 100, a runner-up scales by its probability, an unlisted one 0

        scores = {"text": text_score, "skills": skill_score, "experience": exp_score, "education": edu_score, "preferences": pref_score, "category": cat_score}
        w_in = {**cfg["weights"], **(weights or {})}
        if any(k not in COMPONENTS or v < 0 for k, v in w_in.items()):
            raise ValueError(f"weights must use only {COMPONENTS} and be non-negative")
        used = {k: float(w_in.get(k, 0)) for k in COMPONENTS if scores[k] is not None and float(w_in.get(k, 0)) > 0}
        if not used:
            raise ValueError("No component with a positive weight could be scored. Send a resume text or skills, or change the weights.")
        wsum = sum(used.values())
        final = sum(scores[k] * w / wsum for k, w in used.items())

        tiers = cfg["component_labels"]
        comp = {k: {"score": None if scores[k] is None else round(scores[k], 1),
                    "weight": float(w_in.get(k, 0)), "effective_weight": round(used.get(k, 0) / wsum, 4),
                    "label": None if scores[k] is None else _tier(scores[k], tiers)} for k in COMPONENTS}
        have_years = None if user_experience_years is None else round(float(user_experience_years), 1)
        comp["experience"]["detail"] = {"candidate_years": have_years, "required_years": required_years}
        comp["education"]["detail"] = {"candidate_level": user_education_level if have_level is not None else None, "required_level": (job_education_level or "any")}
        comp["text"]["detail"] = {"cosine_similarity": round(raw_sim, 4), "full_score_at": float(cfg["text_similarity_full_score"])}
        comp["skills"]["detail"] = {"required_listed": len(explicit), "inferred_from_text": len(inferred), "matched": len(matched)}

        return {
            "match_score": int(round(final)),
            "verdict": _tier(final, cfg["verdicts"]),
            "text_similarity": round(raw_sim, 4),
            "matching_skills": matched,
            "missing_skills": missing,
            "missing_skill_details": [{"name": display[k], "category": self._category.get(display[k], "Other"), "priority": "high" if k in explicit else "medium"}
                                      for k in job_skill_weight if k not in user],
            "experience_match": comp["experience"]["label"],
            "education_match": comp["education"]["label"],
            "components": comp,
            "explanations": self._explain(comp, matched, missing, explicit, have_years, required_years, user_education_level, job_education_level),
            "model_version": self.meta.get("model_version"),
        }

    def recommend(self, candidate: dict, jobs: list[dict], top_k: int = 10, min_score: float = 0.0) -> dict:
        """Content-based recommendation: scores every job against the candidate (same engine as match(), with `recommend_weights`
        that add the category feature) and returns the best `top_k`. `jobs` items carry an `id` plus the job fields; nothing is stored."""
        if not self.available:
            raise RuntimeError(self.reason)
        weights = {**self.cfg["weights"], **self.cfg["recommend_weights"]}
        resume_text = str(candidate.get("resume_text") or "")
        has_resume_text = bool(resume_text.strip())
        candidate_doc = self._doc(resume_text, candidate.get("user_skills", ())) if has_resume_text else ""
        prepared_jobs: list[tuple[dict, float | None]] = []
        job_docs: list[str] = []
        for job in jobs:
            if not has_resume_text:
                prepared_jobs.append((job, None))
                continue
            title = str(job.get("job_title") or "")
            description = str(job.get("job_description") or "")
            requirements = str(job.get("job_requirements") or "")
            job_text = "\n".join(part for part in (title, title, description, requirements) if part)
            skill_text = "\n".join(part for part in (title, requirements, description) if part)
            explicit = self._canonical_list(job.get("job_skills") or ())
            inferred_all = [(name, mentions) for name, mentions in self._extract(skill_text) if name.lower() not in explicit]
            inferred_all.sort(key=lambda item: (-item[1], item[0].lower()))
            inferred = {name.lower(): name for name, _ in inferred_all[: int(self.cfg["max_inferred_skills"])]}
            display = {**explicit, **inferred}
            job_doc = self._doc(job_text, display.values())
            job_docs.append(job_doc)
            prepared_jobs.append((job, None))

        if has_resume_text:
            similarities = iter(self._cosine_many(candidate_doc, job_docs))
            prepared_jobs = [(job, next(similarities)) for job, _ in prepared_jobs]
        scored = []
        for order, (j, text_similarity) in enumerate(prepared_jobs):
            r = self.match(**candidate, **{k: v for k, v in j.items() if k != "id"}, weights=weights, _text_similarity=text_similarity)
            scored.append((r["match_score"], len(r["matching_skills"]), -order, j["id"], r))
        scored.sort(key=lambda t: (t[0], t[1], t[2]), reverse=True)  # best score, then more matching skills, then the earlier job in the input
        items = []
        for score, _, _, job_id, r in scored:
            if score < min_score or len(items) >= top_k:
                continue
            items.append({
                "job_id": job_id, "rank": len(items) + 1, "match_score": score, "verdict": r["verdict"], "text_similarity": r["text_similarity"],
                "matching_skills": r["matching_skills"], "missing_skills": r["missing_skills"], "missing_skill_details": r["missing_skill_details"],
                "components": {k: {"score": c["score"], "effective_weight": c["effective_weight"], "label": c["label"]} for k, c in r["components"].items()},
                "reasons": r["explanations"][:3],
            })
        return {"recommendations": items, "jobs_considered": len(jobs), "jobs_above_min_score": sum(1 for t in scored if t[0] >= min_score),
                "weights_used": weights, "model_version": self.meta.get("model_version")}

    @staticmethod
    def _explain(comp, matched, missing, explicit, have_years, required_years, user_edu, job_edu) -> list[str]:
        out: list[str] = []
        total = len(matched) + len(missing)
        if total:
            out.append(f"Has {len(matched)} of the {total} skills this job asks for or mentions.")
        if missing and explicit:
            top = [m for m in missing if m.lower() in explicit][:3]
            if top:
                out.append("Missing required: " + ", ".join(top) + ".")
        sim = comp["text"]["detail"]["cosine_similarity"]
        out.append(f"Resume-to-job text similarity is {sim:.2f} (TF-IDF cosine).")
        if comp["experience"]["score"] is not None and required_years > 0:
            out.append(f"Experience: {have_years} years on file against about {required_years:g} wanted.")
        if comp["education"]["score"] is not None and (job_edu or "any") != "any":
            out.append(f"Education: {user_edu or 'unknown'} against {job_edu} required.")
        return out
