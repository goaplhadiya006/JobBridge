"""Skill gap analysis (Phase 10): which skills does a candidate lack for a set of target jobs, and what should they learn first?

It is rule based on purpose (no trained model, nothing is hardcoded per person or per job), so it works before `python train.py`.

  demand        For every skill, the share of the target jobs that want it. A skill the recruiter listed counts 1, a skill that is only
                mentioned in the job text counts `inferred_skill_weight` (same rule and same number as the Phase 8 match score, read from
                match_config.json). With ONE target job the demand of a listed skill is simply 1.
  have/missing  A demanded skill is "have" when the candidate lists it (profile or resume) and "missing" otherwise. Names are normalised
                through the skill database, so "nodejs" == "Node.js".
  coverage      Weighted share of the demand that the candidate already covers (0-100). For one job this equals the skills part of the match score.
  priority      One job: high = listed by the recruiter, medium = only mentioned in the text.
                Several jobs: high = listed in at least `high_min_required_share` of them, medium = demand >= `medium_min_demand`, else low.
  learning path The missing skills ordered by priority then demand, with the prerequisites from datasets/skill_paths.json placed BEFORE the
                skill that needs them (Docker needs Linux, Django needs Python, ...). A prerequisite nobody asked for is still listed,
                marked `is_prerequisite`, and takes the priority of the skills it unlocks.

What this is NOT: it does not discover skills outside the skill database (a skill a recruiter typed that the database does not know is
compared by exact name and has category "Other"), it does not know how hard a skill is, and the prerequisite list is a small hand-written
list, not learned from data. It says what the target jobs ask for, not what the labour market as a whole needs.
"""
from __future__ import annotations

import json
import logging
import re
from functools import lru_cache
from pathlib import Path
from typing import Iterable

import config

log = logging.getLogger("jobbridge.ml")

GAP_VERSION = "skill-gap-rules-1"
PRIORITIES = ("high", "medium", "low")
_RANK = {p: i for i, p in enumerate(PRIORITIES)}
DEFAULT_CONFIG = {
    "priority": {"high_min_required_share": 0.5, "medium_min_demand": 0.2},
    "max_recommendations": 8,
    "max_prerequisite_depth": 2,
    "max_builds_on": 3,
    "max_have": 40,
    "max_missing": 60,
    "per_job_limit": 20,
}


def load_gap_config(path: Path = config.SKILL_GAP_CONFIG_FILE) -> dict:
    """datasets/skill_gap_config.json merged over the built-in defaults, and validated. A broken file stops the service at start."""
    cfg = json.loads(json.dumps(DEFAULT_CONFIG))
    if path.exists():
        user = json.loads(path.read_text(encoding="utf-8"))
        for k, v in user.items():
            if not k.startswith("_"):
                cfg[k] = {**cfg[k], **v} if isinstance(cfg.get(k), dict) and isinstance(v, dict) else v
    p = cfg["priority"]
    if not 0 < float(p["high_min_required_share"]) <= 1 or not 0 <= float(p["medium_min_demand"]) <= 1:
        raise ValueError("skill_gap_config.json: priority.high_min_required_share must be in (0, 1] and priority.medium_min_demand in [0, 1].")
    for key, lo, hi in (("max_recommendations", 1, 30), ("max_prerequisite_depth", 0, 5), ("max_builds_on", 0, 10), ("max_have", 1, 200), ("max_missing", 1, 200), ("per_job_limit", 1, 100)):
        if not isinstance(cfg[key], int) or isinstance(cfg[key], bool) or not lo <= cfg[key] <= hi:
            raise ValueError(f"skill_gap_config.json: {key} must be an integer between {lo} and {hi}.")
    return cfg


def _inference_settings() -> tuple[float, int]:
    """How a job's text-only skills are weighted. Read from the match config so the gap and the match score agree."""
    weight, limit = 0.5, 12
    try:
        raw = json.loads(config.MATCH_CONFIG_FILE.read_text(encoding="utf-8"))
        weight = float(raw.get("inferred_skill_weight", weight))
        limit = int(raw.get("max_inferred_skills", limit))
    except (OSError, ValueError):
        pass
    return weight, limit


def load_prerequisites(path: Path = config.SKILL_PATHS_FILE) -> dict[str, list[str]]:
    """{skill: [prerequisite, ...]} from skill_paths.json. Raises ValueError for a malformed file or a cycle (A needs B needs A)."""
    if not path.exists():
        return {}
    raw = json.loads(path.read_text(encoding="utf-8")).get("prerequisites", {})
    if not isinstance(raw, dict):
        raise ValueError("skill_paths.json: `prerequisites` must be an object of skill -> list of skills.")
    out: dict[str, list[str]] = {}
    for skill, pres in raw.items():
        if not isinstance(pres, list) or not all(isinstance(p, str) and p.strip() for p in pres):
            raise ValueError(f"skill_paths.json: the prerequisites of {skill!r} must be a list of skill names.")
        if skill in pres:
            raise ValueError(f"skill_paths.json: {skill!r} lists itself as a prerequisite.")
        out[skill] = [p.strip() for p in pres]
    state: dict[str, int] = {}  # 1 = visiting, 2 = done

    def visit(node: str, trail: list[str]) -> None:
        if state.get(node) == 2:
            return
        if state.get(node) == 1:
            raise ValueError("skill_paths.json: prerequisite cycle " + " -> ".join([*trail[trail.index(node):], node]))
        state[node] = 1
        for nxt in out.get(node, []):
            visit(nxt, [*trail, node])
        state[node] = 2

    for s in out:
        visit(s, [])
    return out


class SkillGapAnalyzer:
    def __init__(self, extractor, gap_config: dict | None = None, prerequisites: dict[str, list[str]] | None = None):
        self.extractor = extractor
        self.cfg = gap_config or load_gap_config()
        self.inferred_weight, self.max_inferred = _inference_settings()
        self._category: dict[str, str] = {s.name: s.category for s in extractor.skills}
        self._canon: dict[str, str] = {}
        for s in extractor.skills:
            for term in [s.name, *s.aliases, *s.weak_aliases, *s.exact_aliases]:
                self._canon.setdefault(term.strip().lower(), s.name)
        raw = load_prerequisites() if prerequisites is None else prerequisites
        # keys are lower-case canonical names, values are canonical display names
        self.prereqs: dict[str, list[str]] = {self.canonical(k).lower(): [self.canonical(p) for p in v] for k, v in raw.items()}
        self._extract = lru_cache(maxsize=1024)(self._extract_uncached)

    # ----------------------------------------------------------------- helpers
    def _extract_uncached(self, text: str) -> tuple[tuple[str, int], ...]:
        return tuple((s["name"], s["mentions"]) for s in self.extractor.extract(text))

    def canonical(self, raw: str) -> str:
        cleaned = re.sub(r"\s+", " ", str(raw)).strip()
        return self._canon.get(cleaned.lower(), cleaned)

    def _canonical_list(self, items: Iterable[str]) -> dict[str, str]:
        out: dict[str, str] = {}
        for raw in items:
            name = self.canonical(raw)
            if name:
                out.setdefault(name.lower(), name)
        return out  # lower-case key -> display name, first occurrence wins, order kept

    def info(self) -> dict:
        return {"version": GAP_VERSION, "prerequisite_rules": len(self.prereqs), "config": self.cfg,
                "inferred_skill_weight": self.inferred_weight, "max_inferred_skills": self.max_inferred}

    def _priority(self, st: dict, n: int) -> str:
        if n == 1:
            return "high" if st["required"] else "medium"
        p = self.cfg["priority"]
        if st["required"] / n >= float(p["high_min_required_share"]):
            return "high"
        return "medium" if st["weight"] / n >= float(p["medium_min_demand"]) else "low"

    def _missing_prerequisites(self, key: str, user: dict[str, str], depth: int | None = None) -> list[tuple[str, str]]:
        """Prerequisites (and theirs, up to max_prerequisite_depth levels) the candidate lacks, deepest first, no repeats."""
        levels = self.cfg["max_prerequisite_depth"] if depth is None else depth
        out: list[tuple[str, str]] = []
        seen: set[str] = set()

        def walk(k: str, left: int) -> None:
            if left <= 0:
                return
            for pre in self.prereqs.get(k, []):
                pk = pre.lower()
                if pk in user or pk in seen:
                    continue
                walk(pk, left - 1)  # what the prerequisite itself needs comes first
                if pk not in seen:
                    seen.add(pk)
                    out.append((pk, pre))

        walk(key, levels)
        return out

    def _builds_on(self, key: str, category: str, user: dict[str, str]) -> list[str]:
        """Skills the candidate already has that this one builds on: its prerequisites first, then skills of the same category."""
        limit = self.cfg["max_builds_on"]
        have = [p for p in self.prereqs.get(key, []) if p.lower() in user]
        if category != "Other":
            have += [name for k, name in user.items() if self._category.get(name) == category and name not in have and k != key]
        return have[:limit]

    @staticmethod
    def _reason(st: dict, n: int) -> str:
        req, men = st["required"], st["mentioned"]
        if n == 1:
            return "Listed as required in this job." if req else "Mentioned in this job's description."
        if req and men:
            return f"Listed as required in {req} of {n} jobs and mentioned in {men} more."
        if req:
            return f"Listed as required in {req} of {n} jobs."
        return f"Mentioned in {men} of {n} jobs."

    # ---------------------------------------------------------------- analysis
    def analyze(self, *, jobs: list[dict], user_skills: Iterable[str] = (), resume_text: str = "", max_recommendations: int | None = None) -> dict:
        """`jobs` items: {id?, job_title, job_description, job_requirements, job_skills}. Returns coverage, have, missing, recommended_to_learn, ..."""
        if not jobs:
            raise ValueError("Send at least one target job.")
        n = len(jobs)
        cfg = self.cfg
        limit = max_recommendations or cfg["max_recommendations"]
        user = self._canonical_list([*user_skills, *(name for name, _ in self._extract(resume_text))]) if (user_skills or resume_text) else {}

        stats: dict[str, dict] = {}
        job_rows: list[dict] = []
        for order, j in enumerate(jobs):
            explicit = self._canonical_list(j.get("job_skills") or [])
            text = "\n".join(p for p in (j.get("job_title", ""), j.get("job_requirements", ""), j.get("job_description", "")) if p)
            inferred_all = [(name, c) for name, c in self._extract(text) if name.lower() not in explicit]
            inferred_all.sort(key=lambda t: (-t[1], t[0].lower()))
            inferred = {name.lower(): name for name, _ in inferred_all[: self.max_inferred]}
            weights = {**{k: 1.0 for k in explicit}, **{k: self.inferred_weight for k in inferred}}
            display = {**explicit, **inferred}
            for k, w in weights.items():
                st = stats.setdefault(k, {"name": display[k], "required": 0, "mentioned": 0, "weight": 0.0, "first": order})
                st["required" if k in explicit else "mentioned"] += 1
                st["weight"] += w
            total_w = sum(weights.values())
            got_w = sum(w for k, w in weights.items() if k in user)
            job_rows.append({
                "job_id": j.get("id"), "order": order, "coverage": round(100 * got_w / total_w, 1) if total_w else None,
                "total": len(weights), "matched": sum(1 for k in weights if k in user),
                "missing_required": [display[k] for k in explicit if k not in user][:5],
                "missing_other": sum(1 for k in weights if k not in user) - sum(1 for k in explicit if k not in user),
            })

        demand_total = sum(s["weight"] for s in stats.values())
        covered = sum(s["weight"] for k, s in stats.items() if k in user)
        coverage = round(100 * covered / demand_total, 1) if demand_total else None

        def entry(k: str, st: dict) -> dict:
            cat = self._category.get(st["name"], "Other")
            return {"name": st["name"], "category": cat, "demand": round(st["weight"] / n, 3), "jobs_requiring": st["required"], "jobs_mentioning": st["mentioned"]}

        have = sorted(((k, s) for k, s in stats.items() if k in user), key=lambda t: (-t[1]["weight"], t[1]["name"].lower()))
        missing_pairs = sorted(((k, s) for k, s in stats.items() if k not in user),
                               key=lambda t: (_RANK[self._priority(t[1], n)], -t[1]["weight"], -t[1]["required"], t[1]["name"].lower()))
        missing = []
        for k, st in missing_pairs:
            e = entry(k, st)
            e.update({"priority": self._priority(st, n), "required_share": round(st["required"] / n, 3), "reason": self._reason(st, n),
                      "missing_prerequisites": [name for _, name in self._missing_prerequisites(k, user)], "builds_on": self._builds_on(k, e["category"], user)})
            missing.append(e)

        path = self._learning_path(missing_pairs, stats, user, n, limit)

        cats: dict[str, dict] = {}
        for k, st in stats.items():
            c = cats.setdefault(self._category.get(st["name"], "Other"), {"category": self._category.get(st["name"], "Other"), "have": 0, "missing": 0, "w_have": 0.0, "w_all": 0.0})
            c["have" if k in user else "missing"] += 1
            c["w_all"] += st["weight"]
            c["w_have"] += st["weight"] if k in user else 0.0
        categories = sorted(({"category": c["category"], "have": c["have"], "missing": c["missing"], "coverage": round(100 * c["w_have"] / c["w_all"], 1)} for c in cats.values()),
                            key=lambda c: (-c["missing"], c["category"]))

        job_rows.sort(key=lambda r: (-(r["coverage"] if r["coverage"] is not None else -1), r["order"]))
        per_job = [{"job_id": r["job_id"], "coverage": r["coverage"], "skills_total": r["total"], "skills_matched": r["matched"],
                    "missing_required": r["missing_required"], "missing_other_count": r["missing_other"]} for r in job_rows[: cfg["per_job_limit"]]]

        return {
            "target_jobs": n, "user_skill_count": len(user), "coverage": coverage,
            "have_count": len(have), "missing_count": len(missing_pairs),
            "have": [entry(k, s) for k, s in have[: cfg["max_have"]]],
            "missing": missing[: cfg["max_missing"]],
            "recommended_to_learn": path, "categories": categories, "per_job": per_job,
            "summary": self._summary(coverage, len(have), len(missing_pairs), n, path),
            "model_version": GAP_VERSION,
        }

    def _learning_path(self, missing_pairs: list[tuple[str, dict]], stats: dict[str, dict], user: dict[str, str], n: int, limit: int) -> list[dict]:
        entries: dict[str, dict] = {}
        order: list[str] = []
        for key, st in missing_pairs:
            chain = self._missing_prerequisites(key, user)
            fresh = [ck for ck, _ in chain if ck not in entries] + ([key] if key not in entries else [])
            if order and len(order) + len(fresh) > limit:
                continue  # a skill goes in together with the prerequisites it needs, or not at all; a smaller one further down may still fit
            for ck, cname in chain:
                if ck not in entries:
                    entries[ck] = {"key": ck, "name": cname, "unlocks": []}
                    order.append(ck)
                if st["name"] not in entries[ck]["unlocks"]:
                    entries[ck]["unlocks"].append(st["name"])
            if key not in entries:
                entries[key] = {"key": key, "name": st["name"], "unlocks": []}
                order.append(key)
            if len(order) >= limit:
                break
        out: list[dict] = []
        for position, k in enumerate(order[:limit], start=1):
            e, st = entries[k], stats.get(k)
            names = list(e["unlocks"])
            own = self._priority(st, n) if st else None
            dep_priorities = [self._priority(stats[nk], n) for nk in (x.lower() for x in e["unlocks"]) if nk in stats]
            best = min([p for p in [own, *dep_priorities] if p], key=lambda p: _RANK[p], default="medium")
            category = self._category.get(e["name"], "Other")
            if st:
                reason = self._reason(st, n) + (f" Also a prerequisite for {', '.join(names)}." if names else "")
            else:
                reason = f"Prerequisite for {', '.join(names)}."
            out.append({"order": position, "name": e["name"], "category": category, "priority": best, "reason": reason,
                        "is_prerequisite": st is None, "unlocks": names})
        return out

    @staticmethod
    def _summary(coverage: float | None, have: int, missing: int, n: int, path: list[dict]) -> str:
        jobs, verb = ("this job", "asks") if n == 1 else (f"these {n} jobs", "ask")
        if coverage is None:
            return f"None of the skills in {jobs} are in the skill database, so there is nothing to compare."
        if missing == 0:
            return f"You already have all {have} skills {jobs} {verb} for."
        text = f"You have {have} of the {have + missing} skills {jobs} {verb} for or mention ({coverage:.0f}% weighted coverage)."
        if path:
            text += " Start with: " + ", ".join(p["name"] for p in path[:3]) + "."
        return text
