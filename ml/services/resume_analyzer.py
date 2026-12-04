"""Resume analysis: parsing + a transparent, rule-based score with feedback derived from what was actually found.

The score is NOT a trained model. It is a rubric (documented below) so that every number can be explained and reproduced.
Phase 7 adds a trained classifier for the resume *category*; the score stays rule-based on purpose.

Category scores (each 0-100):
  skills      70% breadth (distinct skills, 12+ = full) + 30% variety (distinct skill areas, 4+ = full)
  experience  70% years of dated experience (5+ years = full) + 20% number of dated roles (3+ = full) + 10% action verbs/results in the section
  education   base by highest level (diploma 50, bachelors 70, masters 80, PhD 85) + 10 graduation year + 10 institution + 5 if multiple entries
  projects    50% number of projects (3+ = full) + 50% quality of up to 3 projects (description length, technologies named, quantified result)
  keywords    50% distinct action verbs (10+ = full) + 50% quantified results (5+ = full)
  formatting  checklist: email 15, phone 15, name 10, section headings 20, sensible length 20, <=2 pages 10, bullet points 10
Overall = weighted sum using datasets/scoring_config.json.
"""
from __future__ import annotations

import json
import re
from datetime import date

from config import ANALYZER_VERSION, SCORING_FILE
from preprocessing.text_cleaning import clean_text, count_words, is_bullet
from services import resume_parser as rp
from services.skill_extractor import SkillExtractor

ACTION_VERBS = {
    "developed", "built", "designed", "implemented", "led", "optimized", "optimised", "deployed", "automated", "analyzed", "analysed",
    "created", "managed", "improved", "reduced", "increased", "integrated", "delivered", "collaborated", "architected", "tested",
    "maintained", "launched", "migrated", "engineered", "trained", "coordinated", "established", "streamlined", "resolved",
    "mentored", "presented", "researched", "configured", "debugged", "refactored", "scaled", "monitored", "processed", "conducted",
    "organized", "organised", "prepared", "reconciled", "recruited", "negotiated", "generated", "achieved", "supported", "wrote",
}
TECH_CATEGORIES = {"Programming", "Web", "Backend", "Database", "Data & AI", "Cloud & DevOps", "Mobile", "Tools"}
LEVEL_BASE = {"diploma": 50, "bachelors": 70, "masters": 80, "phd": 85}
LEVEL_LABEL = {"diploma": "a diploma", "bachelors": "a bachelor's degree", "masters": "a master's degree", "phd": "a PhD"}


def _load_weights() -> dict[str, float]:
    defaults = {"skills": 0.25, "experience": 0.20, "education": 0.15, "projects": 0.20, "keywords": 0.10, "formatting": 0.10}
    try:
        with SCORING_FILE.open(encoding="utf-8") as fh:
            raw = json.load(fh).get("weights", {})
        weights = {k: float(raw.get(k, v)) for k, v in defaults.items()}
    except (OSError, ValueError, TypeError):
        weights = defaults
    total = sum(w for w in weights.values() if w > 0)
    return {k: (max(w, 0) / total if total else defaults[k]) for k, w in weights.items()}


def _clamp(x: float) -> int:
    return int(round(max(0.0, min(100.0, x))))


class ResumeAnalyzer:
    def __init__(self, extractor: SkillExtractor):
        self.extractor = extractor
        self.weights = _load_weights()

    # ---------------------------------------------------------------- parsing
    def parse(self, raw_text: str, page_count: int = 1, today: date | None = None, extra_skills: list[dict] | None = None) -> dict:
        text = clean_text(raw_text)
        lines = text.split("\n")
        sections, order = rp.split_sections(lines)

        skills = self.extractor.extract(text, extra_skills)
        contact = rp.extract_contact(lines, text, sections)

        edu_lines = sections.get("education") or []
        education = rp.extract_education(edu_lines if edu_lines else lines, whole_text_fallback=not edu_lines)

        exp_lines = sections.get("experience") or []
        experience = rp.extract_experience(exp_lines, today)
        experience["has_section"] = "experience" in order

        projects = rp.extract_projects(sections.get("projects") or [], self.extractor)
        certifications = rp.extract_certifications(sections.get("certifications") or [])

        words = {w.strip(".,;:()").lower() for w in re.findall(r"[A-Za-z]+", text)}
        verbs = sorted(words & ACTION_VERBS)
        return {
            "contact": contact,
            "skills": skills,
            "skills_by_category": SkillExtractor.group_by_category(skills),
            "education": education,
            "experience": experience,
            "projects": projects,
            "certifications": certifications,
            "keywords": {"action_verbs": verbs, "metrics_count": rp.count_metrics(text)},
            "sections_found": [s for s in order if s != "other"],
            "stats": {
                "page_count": page_count,
                "word_count": count_words(text),
                "bullet_count": sum(1 for ln in lines if is_bullet(ln)),
            },
            "_has_summary": "summary" in order,
            "_experience_text": "\n".join(exp_lines),
        }

    # ---------------------------------------------------------------- scoring
    def score(self, p: dict) -> dict:
        sk = p["skills"]
        areas = {s["category"] for s in sk if s["category"] != "Soft Skills"}
        skills = 70 * min(len(sk), 12) / 12 + 30 * min(len(areas), 4) / 4

        exp = p["experience"]
        exp_text = p["_experience_text"]
        exp_words = {w.lower() for w in re.findall(r"[A-Za-z]+", exp_text)}
        detail = min(1.0, (len(exp_words & ACTION_VERBS) + rp.count_metrics(exp_text)) / 5)
        experience = 70 * min(exp["total_years"], 5) / 5 + 20 * min(len(exp["entries"]), 3) / 3 + 10 * detail

        edu = p["education"]
        if edu["highest_level"]:
            best = max(edu["entries"], key=lambda e: rp.LEVEL_RANK[e["level"]])
            education = LEVEL_BASE[edu["highest_level"]] + (10 if best["year"] else 0) + (10 if best["institution"] else 0) + (5 if len(edu["entries"]) > 1 else 0)
        else:
            education = 0.0

        pr = p["projects"]
        if pr:
            top = sorted(pr, key=lambda x: (x["words"], len(x["technologies"])), reverse=True)[:3]
            quality = sum(0.4 * min(x["words"], 40) / 40 + 0.3 * (1 if x["technologies"] else 0) + 0.3 * (1 if x["has_metric"] else 0) for x in top) / len(top)
        else:
            quality = 0.0
        projects = 50 * min(len(pr), 3) / 3 + 50 * quality

        kw = p["keywords"]
        keywords = 50 * min(len(kw["action_verbs"]), 10) / 10 + 50 * min(kw["metrics_count"], 5) / 5

        c, st = p["contact"], p["stats"]
        formatting = 0
        formatting += 15 if c["email"] else 0
        formatting += 15 if c["phone"] else 0
        formatting += 10 if c["name"] else 0
        n_sections = len(p["sections_found"])
        formatting += 20 if n_sections >= 4 else 12 if n_sections >= 3 else 5 if n_sections >= 2 else 0
        w = st["word_count"]
        formatting += 20 if 250 <= w <= 900 else 10 if 150 <= w < 250 or 900 < w <= 1200 else 0
        formatting += 10 if st["page_count"] <= 2 else 5 if st["page_count"] == 3 else 0
        formatting += 10 if st["bullet_count"] >= 5 else 5 if st["bullet_count"] >= 1 else 0

        breakdown = {
            "skills": _clamp(skills), "experience": _clamp(experience), "education": _clamp(education),
            "projects": _clamp(projects), "keywords": _clamp(keywords), "formatting": _clamp(formatting),
        }
        overall = _clamp(sum(breakdown[k] * self.weights[k] for k in breakdown))
        return {"overall": overall, "breakdown": breakdown, "weights": {k: round(v, 3) for k, v in self.weights.items()}}

    # --------------------------------------------------------------- feedback
    def feedback(self, p: dict, score: dict) -> tuple[list[str], list[str], list[str]]:
        strengths: list[str] = []
        weaknesses: list[str] = []
        suggestions: list[str] = []
        sk, exp, edu, pr = p["skills"], p["experience"], p["education"], p["projects"]
        names = {s["name"] for s in sk}
        tech = [s for s in sk if s["category"] in TECH_CATEGORIES]
        areas = {s["category"] for s in sk if s["category"] in TECH_CATEGORIES}
        is_tech = len(tech) >= 3
        c = p["contact"]

        # --- skills
        if len(sk) >= 8:
            strengths.append(f"Broad skill set: {len(sk)} skills detected across {len({s['category'] for s in sk})} areas.")
        top = [s for s in tech if s["mentions"] >= 3][:2]
        for s in top:
            strengths.append(f"{s['name']} comes through strongly ({s['mentions']} mentions across the resume).")
        if len(sk) < 5:
            weaknesses.append(f"Only {len(sk)} recognised skill{'s' if len(sk) != 1 else ''} found.")
            suggestions.append("Add a dedicated Skills section that lists your tools, languages and technologies by name.")
        if is_tech:
            if "Cloud & DevOps" not in areas:
                weaknesses.append("No cloud or DevOps skills detected (for example AWS, Azure, Docker).")
                suggestions.append("Learn and list a cloud/DevOps tool such as Docker or AWS, and mention where you used it.")
            if "Git" not in names and "GitHub" not in names and "GitLab" not in names:
                weaknesses.append("No version control (Git/GitHub) mentioned.")
                suggestions.append("Mention Git/GitHub and link your repositories.")
            if "Database" not in areas and "Programming" in areas:
                weaknesses.append("No database skills detected (for example SQL, MongoDB, PostgreSQL).")
                suggestions.append("Add the databases you have used and what you built with them.")

        # --- experience
        if exp["total_years"] >= 1:
            strengths.append(f"About {exp['total_years']:g} years of dated work experience.")
        elif exp["entries"]:
            strengths.append("Includes dated work or internship experience.")
        else:
            weaknesses.append("No dated work or internship experience found.")
            suggestions.append("Add internships, freelance work or volunteer roles with start and end dates (for example Jun 2024 - Aug 2024).")

        # --- education
        if edu["highest_level"]:
            strengths.append(f"Education section lists {LEVEL_LABEL[edu['highest_level']]}.")
            if not any(e["year"] for e in edu["entries"]):
                suggestions.append("Add graduation years to your education entries.")
        else:
            weaknesses.append("No recognised degree or diploma found in the education section.")
            suggestions.append("List your degree, institution and graduation year under an 'Education' heading.")

        # --- projects
        if len(pr) >= 2:
            strengths.append(f"{len(pr)} projects listed.")
        elif not pr:
            weaknesses.append("No projects section found.")
            suggestions.append(
                "Add 2-3 projects with what you built, the technologies used and the result." if is_tech
                else "Consider adding a Projects or Key Achievements section with specific results."
            )
        thin = [x for x in pr if x["words"] < 12]
        if pr and thin:
            weaknesses.append(f"{len(thin)} project description{'s are' if len(thin) != 1 else ' is'} very short.")
            suggestions.append("Describe each project in 2-3 bullet points: the problem, your contribution and the technologies used.")
        if pr and not any(x["technologies"] for x in pr):
            weaknesses.append("Projects don't name the technologies used.")
            suggestions.append("Name the technologies in each project, for example 'Built a REST API with Node.js and MongoDB'.")
        if pr and sum(1 for x in pr if x["has_metric"]) >= 1:
            strengths.append("At least one project includes a measurable result.")

        # --- keywords
        kw = p["keywords"]
        if kw["metrics_count"] >= 3:
            strengths.append(f"Uses {kw['metrics_count']} quantified results, which recruiters look for.")
        elif kw["metrics_count"] == 0:
            weaknesses.append("No measurable achievements (numbers, percentages) found.")
            suggestions.append("Add measurable achievements, for example 'reduced load time by 30%' or 'served 500+ users'.")
        if len(kw["action_verbs"]) < 4:
            weaknesses.append("Few action verbs (built, designed, implemented...) used to describe your work.")
            suggestions.append("Start bullet points with action verbs such as Built, Designed, Implemented or Optimized.")

        # --- formatting
        if not c["email"]:
            weaknesses.append("No email address found.")
            suggestions.append("Put your email address at the top of the resume as plain text.")
        if not c["phone"]:
            suggestions.append("Add a phone number in the header.")
        st = p["stats"]
        if st["word_count"] < 150:
            weaknesses.append(f"The resume is very short ({st['word_count']} words).")
            suggestions.append("Expand each section with specific details. Aim for roughly 300-700 words.")
        elif st["word_count"] > 1200:
            weaknesses.append(f"The resume is long ({st['word_count']} words).")
            suggestions.append("Trim to the most relevant experience. One to two pages is usual.")
        if st["page_count"] > 2:
            suggestions.append(f"Shorten the resume from {st['page_count']} pages to two or fewer.")
        if len(p["sections_found"]) < 3:
            weaknesses.append("Few standard section headings were detected, which can hurt automated parsing.")
            suggestions.append("Use clear headings such as Skills, Experience, Education and Projects.")
        if score["overall"] >= 75 and not weaknesses:
            strengths.append("No major gaps found by the checks in this analyser.")

        def uniq(items: list[str]) -> list[str]:
            seen: set[str] = set()
            return [i for i in items if not (i in seen or seen.add(i))]

        return uniq(strengths)[:8], uniq(weaknesses)[:8], uniq(suggestions)[:8]

    # -------------------------------------------------------------- one call
    def analyze(self, raw_text: str, page_count: int = 1, today: date | None = None, extra_skills: list[dict] | None = None) -> dict:
        parsed = self.parse(raw_text, page_count, today, extra_skills)
        score = self.score(parsed)
        strengths, weaknesses, suggestions = self.feedback(parsed, score)
        parsed.pop("_has_summary", None)
        parsed.pop("_experience_text", None)
        return {
            "analyzer_version": ANALYZER_VERSION,
            **parsed,
            "score": score,
            "strengths": strengths,
            "weaknesses": weaknesses,
            "suggestions": suggestions,
        }
