"""Sanity check for the job matcher (Phase 8). Read this before quoting any number.

There are NO labels saying "this candidate is a good match for this job" in this project, and the bundled resumes are synthetic.
So the matcher cannot be scored like a classifier. What can be measured is a weaker question:

    Given a resume whose category is known, and one job post per category, does the matcher rank the job of the SAME category first?

Jobs are generated from the same role definitions as the synthetic resumes (datasets/build_dataset.py), using only the sentences the
holdout resumes do NOT use, and the holdout resumes (never used to fit the term weights) are the candidates. Neighbouring roles
(Data Scientist vs ML Engineer, Web vs Python developer) genuinely overlap, so a perfect score is not expected, and a high score
here does NOT mean the matcher will agree with real recruiters. It does catch a broken matcher (wrong sign, scrambled skills,
a component that adds noise), and the ablation shows what each part contributes.
"""
from __future__ import annotations

import random
from collections import Counter

from datasets.build_dataset import HELD_OUT, ROLES

_OFF = {"experience": 0, "education": 0, "preferences": 0}  # these components carry no information here: the resumes list no years, education level or preferences
VARIANTS = {
    "text similarity only": {"text": 1, "skills": 0, **_OFF},
    "skill match only": {"text": 0, "skills": 1, **_OFF},
    "combined (text 50% + skills 50%)": {"text": 1, "skills": 1, **_OFF},
}


def build_jobs() -> list[dict]:
    """One deterministic job post per category, written from the role's own skill and task lists."""
    jobs = []
    for label, role in ROLES.items():
        rng = random.Random(label)
        core, sec = role["core"], role["secondary"]
        skills = core + sec[:3]
        tasks = [t.format(a=rng.choice(core), b=rng.choice(core), n=30) for t in role["tasks"][:-HELD_OUT]]  # never the sentences the holdout resumes use
        jobs.append({
            "category": label,
            "job_title": role["titles"][0],
            "job_category": label,
            "job_description": f"We are hiring a {role['titles'][0]}. Responsibilities:\n" + "\n".join(f"- {t}" for t in tasks),
            "job_requirements": "Experience with " + ", ".join(core[:4]) + ".",
            "job_skills": skills,
        })
    return jobs


def run(matcher, texts: list[str], labels: list[str], user_categories: list[list[dict]] | None = None) -> dict:
    """`user_categories` (optional): the resume classifier's top categories per resume, which enables the recommender variant."""
    jobs = build_jobs()
    cats = [j["category"] for j in jobs]
    out: dict = {"n_resumes": len(texts), "n_jobs": len(jobs), "variants": {}}
    variants = dict(VARIANTS)
    if user_categories is not None:
        variants["recommender weights (adds the classifier's category)"] = {**matcher.cfg["weights"], **matcher.cfg["recommend_weights"]}
    for name, w in variants.items():
        top1 = top3 = 0
        wrong_first: Counter = Counter()
        true_scores, other_scores = [], []
        for i, (text, label) in enumerate(zip(texts, labels)):
            scores = {}
            extra = {"user_categories": user_categories[i]} if user_categories is not None and name.startswith("recommender") else {}
            for j in jobs:
                kw = {k: v for k, v in j.items() if k != "category"}
                if "user_categories" not in extra:
                    kw.pop("job_category", None)  # only the recommender variant may use the category
                scores[j["category"]] = matcher.match(resume_text=text, weights=w, **extra, **kw)["match_score"]
            truth = scores[label]
            rank = 1 + sum(1 for c, s in scores.items() if c != label and s >= truth)  # ties count against the matcher
            top1 += rank == 1
            top3 += rank <= 3
            if rank != 1:
                wrong_first[max((c for c in cats if c != label), key=lambda c: scores[c])] += 1
            true_scores.append(truth)
            other_scores += [s for c, s in scores.items() if c != label]
        n = len(texts)
        out["variants"][name] = {
            "top1": top1 / n, "top3": top3 / n,
            "mean_score_same_category": sum(true_scores) / n, "mean_score_other_categories": sum(other_scores) / len(other_scores),
        }
    out["random_top1"], out["random_top3"] = 1 / len(jobs), 3 / len(jobs)
    return out


def format_report(r: dict) -> str:
    lines = [f"{r['n_resumes']} holdout resumes x {r['n_jobs']} generated jobs (one per category). Random guessing: top-1 {r['random_top1']:.0%}, top-3 {r['random_top3']:.0%}.", "",
             "| Scoring | Same-category job ranked 1st | In top 3 | Mean score, same category | Mean score, other categories |", "|---|---|---|---|---|"]
    for name, v in r["variants"].items():
        lines.append(f"| {name} | {v['top1']:.1%} | {v['top3']:.1%} | {v['mean_score_same_category']:.1f} | {v['mean_score_other_categories']:.1f} |")
    return "\n".join(lines)
