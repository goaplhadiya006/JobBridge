"""Rule-based entity extraction from resume text: contact details, sections, education, experience, projects, certifications.

These are heuristics over plain text pulled from a PDF. They work well on single-column, text-based resumes with normal headings
and degrade on multi-column or heavily designed layouts. Every field can come back empty; callers must handle that.
"""
from __future__ import annotations

import re
from datetime import date

from preprocessing.text_cleaning import is_bullet, strip_bullet

SECTION_ALIASES: dict[str, set[str]] = {
    "summary": {"summary", "profile", "objective", "about me", "career objective", "professional summary", "career summary", "profile summary"},
    "skills": {"skills", "technical skills", "key skills", "core competencies", "skills and tools", "tech stack", "technologies", "technical proficiency", "skills summary", "areas of expertise"},
    "experience": {"experience", "work experience", "professional experience", "employment history", "internships", "internship experience", "work history", "internship", "employment", "relevant experience"},
    "education": {"education", "academic background", "academics", "qualifications", "educational qualifications", "academic qualifications", "education and training"},
    "projects": {"projects", "academic projects", "personal projects", "key projects", "project work", "selected projects", "technical projects"},
    "certifications": {"certifications", "certificates", "courses", "licenses", "training", "certifications and courses", "licenses and certifications", "courses and certifications", "certification"},
    "achievements": {"achievements", "awards", "honors", "honours", "awards and achievements", "accomplishments"},
    "other": {"languages", "interests", "hobbies", "references", "declaration", "personal details", "personal information", "extracurricular activities", "activities"},
}
_ALIAS_TO_SECTION = {alias: sec for sec, aliases in SECTION_ALIASES.items() for alias in aliases}

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)*\.[A-Za-z]{2,}")
PHONE_RE = re.compile(r"(?<![\d\w])(?:\+\d{1,3}[\s\-.]?)?(?:\(?\d{2,5}\)?[\s\-.]?){1,4}\d{2,5}(?![\d\w])")
LINKEDIN_RE = re.compile(r"(?:https?://)?(?:[a-z]{2,3}\.)?linkedin\.com/(?:in|pub)/[A-Za-z0-9\-_%]+/?", re.I)
GITHUB_RE = re.compile(r"(?:https?://)?(?:www\.)?github\.com/[A-Za-z0-9\-_]+/?", re.I)

MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec"
_MONTH_NUM = {m: i for i, m in enumerate("jan feb mar apr may jun jul aug sep oct nov dec".split(), start=1)}
RANGE_RE = re.compile(
    r"(?:(?P<sm>(?:" + MONTHS + r")[a-z]*\.?)[\s,\-/]*)?(?P<sy>(?:19|20)\d{2})"
    r"\s*(?:-|–|—|to|until)\s*"
    r"(?:(?P<present>present|current|ongoing|now|till date|to date)|(?:(?P<em>(?:" + MONTHS + r")[a-z]*\.?)[\s,\-/]*)?(?P<ey>(?:19|20)\d{2}))",
    re.I,
)
NUMERIC_RANGE_RE = re.compile(
    r"(?P<sm>\d{1,2})[/\-.](?P<sy>(?:19|20)\d{2})\s*(?:-|–|—|to)\s*"
    r"(?:(?P<present>present|current|ongoing|now)|(?P<em>\d{1,2})[/\-.](?P<ey>(?:19|20)\d{2}))",
    re.I,
)
YEAR_RE = re.compile(r"(?<!\d)((?:19|20)\d{2})(?!\d)")

# (regex, level, label). Short abbreviations are case-sensitive on purpose ("BE", "MA" are ordinary words otherwise).
_DEGREES: list[tuple[re.Pattern[str], str, str, bool]] = [
    (re.compile(r"\b(?:Ph\.?\s?D\.?|Doctorate|Doctor of Philosophy)\b", re.I), "phd", "PhD", False),
    (re.compile(r"\b(?:M\.?\s?Tech|MTech|Master of Technology)\b", re.I), "masters", "M.Tech", False),
    (re.compile(r"\b(?:MCA|Master of Computer Applications?)\b"), "masters", "MCA", False),
    (re.compile(r"\b(?:MBA|Master of Business Administration)\b"), "masters", "MBA", False),
    (re.compile(r"\b(?:M\.?\s?Sc\.?|Master of Science)\b", re.I), "masters", "M.Sc", False),
    (re.compile(r"\b(?:M\.?\s?Com\.?|Master of Commerce)\b", re.I), "masters", "M.Com", False),
    (re.compile(r"\b(?:Masters?|Master's) (?:degree )?(?:of|in)\b", re.I), "masters", "Master's degree", False),
    (re.compile(r"\bM\.E\.?(?=\s|,|\(|$)"), "masters", "M.E.", False),
    (re.compile(r"\bM\.?A\.(?=\s|,|\(|$)|\bMA(?=\s+in\b)"), "masters", "M.A.", True),
    (re.compile(r"\b(?:B\.?\s?Tech|BTech|Bachelor of Technology)\b", re.I), "bachelors", "B.Tech", False),
    (re.compile(r"\b(?:BCA|Bachelor of Computer Applications?)\b"), "bachelors", "BCA", False),
    (re.compile(r"\b(?:BBA|Bachelor of Business Administration)\b"), "bachelors", "BBA", False),
    (re.compile(r"\b(?:B\.?\s?Sc\.?|Bachelor of Science)\b", re.I), "bachelors", "B.Sc", False),
    (re.compile(r"\b(?:B\.?\s?Com\.?|Bachelor of Commerce)\b", re.I), "bachelors", "B.Com", False),
    (re.compile(r"\b(?:Bachelors?|Bachelor's) (?:degree )?(?:of|in)\b", re.I), "bachelors", "Bachelor's degree", False),
    (re.compile(r"\bB\.E\.?(?=\s|,|\(|$)|\bBE(?=\s+in\b|\s*\()"), "bachelors", "B.E.", False),
    (re.compile(r"\bB\.?A\.(?=\s|,|\(|$)|\bBA(?=\s+in\b)"), "bachelors", "B.A.", True),
    (re.compile(r"\bDiploma\b", re.I), "diploma", "Diploma", False),
]
LEVEL_RANK = {"diploma": 1, "bachelors": 2, "masters": 3, "phd": 4}
_INSTITUTION_RE = re.compile(r"\b(?:University|College|Institute|School|Academy|Polytechnic|IIT|NIT|IIIT|IIM|Vidyalaya|Vidyapeeth)\b", re.I)
_FIELD_RE = re.compile(r"\b(?:in|of)\s+([A-Z][A-Za-z&/ ]{2,50}?)(?=\s*(?:[,(|\-–—]|\d{4}|$))")


def _norm_heading(line: str) -> str:
    return re.sub(r"[^a-z& ]", "", line.lower()).replace("&", "and").strip()


def split_sections(lines: list[str]) -> tuple[dict[str, list[str]], list[str]]:
    """Splits lines into {section: lines}. Everything before the first heading is "header". Returns (sections, headings_in_order)."""
    sections: dict[str, list[str]] = {"header": []}
    order: list[str] = []
    current = "header"
    for line in lines:
        stripped = line.strip()
        if not stripped:
            sections.setdefault(current, []).append("")
            continue
        head, rest = stripped, ""
        m = re.match(r"^([A-Za-z&/ ]{3,40}?)\s*[:\-–]\s*(.+)$", stripped)
        if m and _norm_heading(m.group(1)) in _ALIAS_TO_SECTION:
            head, rest = m.group(1), m.group(2)
        key = _ALIAS_TO_SECTION.get(_norm_heading(head)) if len(head.split()) <= 5 and len(head) <= 40 else None
        if key and not is_bullet(stripped):
            current = key
            if current not in order:
                order.append(current)
            sections.setdefault(current, [])
            if rest:
                sections[current].append(rest)
        else:
            sections.setdefault(current, []).append(stripped)
    return sections, order


def extract_contact(lines: list[str], text: str, sections: dict[str, list[str]]) -> dict:
    header_text = "\n".join(lines[:15])
    email = next(iter(EMAIL_RE.findall(header_text) or EMAIL_RE.findall(text)), None)

    phone = None
    for scope in (header_text, text):
        for m in PHONE_RE.finditer(scope):
            digits = re.sub(r"\D", "", m.group())
            groups = re.findall(r"\d+", m.group())
            if not 10 <= len(digits) <= 13:
                continue
            if all(len(g) == 4 and g[:2] in ("19", "20") for g in groups):  # "2019 2020 2021" is a list of years, not a number
                continue
            phone = re.sub(r"\s+", " ", m.group()).strip()
            break
        if phone:
            break

    linkedin = LINKEDIN_RE.search(text)
    github = GITHUB_RE.search(text)
    return {
        "name": _guess_name(lines),
        "email": email.lower() if email else None,
        "phone": phone,
        "linkedin": linkedin.group().rstrip("/") if linkedin else None,
        "github": github.group().rstrip("/") if github else None,
    }


_NAME_STOP = {"resume", "curriculum", "vitae", "cv", "profile", "summary", "objective", "contact", "email", "phone", "mobile", "address", "portfolio"}


def _guess_name(lines: list[str]) -> str | None:
    for line in lines[:8]:
        s = line.strip()
        if not s or "@" in s or re.search(r"\d|https?:|www\.|linkedin|github", s, re.I):
            continue
        if _norm_heading(s) in _ALIAS_TO_SECTION or set(s.lower().split()) & _NAME_STOP:
            continue
        words = s.replace(",", " ").split()
        if 2 <= len(words) <= 4 and all(re.fullmatch(r"[A-Za-z][A-Za-z.'\-]*", w) for w in words) and len(s) <= 40:
            return s.title() if s.isupper() else s
    return None


def _month_index(year: int, month: int) -> int:
    return year * 12 + (month - 1)


def _to_label(idx: int) -> str:
    return f"{idx // 12:04d}-{idx % 12 + 1:02d}"


def _parse_range(m: re.Match[str], numeric: bool, today: date) -> tuple[int, int] | None:
    try:
        if numeric:
            sm, sy = int(m.group("sm")), int(m.group("sy"))
            if not 1 <= sm <= 12:
                return None
            start = _month_index(sy, sm)
            if m.group("present"):
                end = _month_index(today.year, today.month)
            else:
                em, ey = int(m.group("em")), int(m.group("ey"))
                if not 1 <= em <= 12:
                    return None
                end = _month_index(ey, em)
        else:
            sm = _MONTH_NUM.get((m.group("sm") or "jan")[:3].lower(), 1)
            start = _month_index(int(m.group("sy")), sm)
            if m.group("present"):
                end = _month_index(today.year, today.month)
            else:
                em = _MONTH_NUM.get((m.group("em") or "dec")[:3].lower(), 12)
                end = _month_index(int(m.group("ey")), em)
    except (TypeError, ValueError):
        return None
    if end < start or start > _month_index(today.year, today.month) + 1:
        return None  # reversed or future-dated ranges are not counted as experience
    end = min(end, _month_index(today.year, today.month))
    return start, end


def extract_experience(lines: list[str], today: date | None = None) -> dict:
    today = today or date.today()
    entries: list[dict] = []
    intervals: list[tuple[int, int]] = []
    for i, line in enumerate(lines):
        found = None
        for pat, numeric in ((RANGE_RE, False), (NUMERIC_RANGE_RE, True)):
            m = pat.search(line)
            if m and (parsed := _parse_range(m, numeric, today)):
                found = (m, parsed)
                break
        if not found:
            continue
        m, (start, end) = found
        label = (line[: m.start()] + " " + line[m.end():]).strip(" |,-–—()")
        if not label and i > 0:  # title is often on the line above the dates
            label = next((ln for ln in reversed(lines[max(0, i - 2):i]) if ln.strip() and not is_bullet(ln)), "")
        entries.append({
            "text": re.sub(r"\s+", " ", strip_bullet(label))[:120],
            "start": _to_label(start),
            "end": "present" if m.groupdict().get("present") else _to_label(end),
            "months": end - start + 1,
        })
        intervals.append((start, end))
    # merge overlapping periods so two simultaneous roles are not double counted
    merged: list[list[int]] = []
    for s, e in sorted(intervals):
        if merged and s <= merged[-1][1] + 1:
            merged[-1][1] = max(merged[-1][1], e)
        else:
            merged.append([s, e])
    months = sum(e - s + 1 for s, e in merged)
    return {"total_years": round(months / 12, 1), "total_months": months, "entries": entries[:12]}


def _institution_name(line: str | None) -> str | None:
    if not line:
        return None
    parts = [p.strip() for p in line.split(",")]
    if len(parts) > 1:
        hits = [p for p in parts if _INSTITUTION_RE.search(p)]
        if hits:
            return re.sub(r"\s+", " ", hits[0])[:120]
    return re.sub(r"\s+", " ", line)[:120]


def extract_education(lines: list[str], whole_text_fallback: bool) -> dict:
    entries: list[dict] = []
    seen: set[tuple[str, str]] = set()
    for i, line in enumerate(lines):
        for pat, level, label, short in _DEGREES:
            if short and whole_text_fallback:
                continue  # without an Education heading, skip abbreviations that are also ordinary words
            m = pat.search(line)
            if not m:
                continue
            window = lines[max(0, i - 1): i + 3]
            years = [int(y) for ln in window for y in YEAR_RE.findall(ln)]
            institution = next((ln for ln in lines[max(0, i - 2): i + 3] if _INSTITUTION_RE.search(ln)), None)
            fm = _FIELD_RE.search(line[m.end() - 2:]) if m else None
            key = (label, line[:60])
            if key in seen:
                break
            seen.add(key)
            entries.append({
                "degree": label,
                "level": level,
                "field": fm.group(1).strip() if fm else None,
                "institution": _institution_name(institution),
                "year": max(years) if years else None,
            })
            break
    entries = entries[:6]
    best = max(entries, key=lambda e: LEVEL_RANK[e["level"]], default=None)
    return {"highest_level": best["level"] if best else None, "entries": entries}


_METRIC_RE = re.compile(
    r"\d[\d,.]*\s?(?:%|x\b|\+)|[$₹€£]\s?\d|\b(?:rs|inr|usd)\.?\s?\d|"
    r"\b\d[\d,.]*\s?(?:k|m|lakhs?|crores?|users|clients|customers|requests|records|students|projects|apis?|endpoints|ms|seconds|hours|days|members|transactions|rows|queries)\b",
    re.I,
)


def has_metric(text: str) -> bool:
    return _METRIC_RE.search(text) is not None


def count_metrics(text: str) -> int:
    return len(_METRIC_RE.findall(text))


def extract_projects(lines: list[str], extractor) -> list[dict]:
    """A project starts at a short non-bullet line; bullets and longer lines after it are its description."""
    projects: list[dict] = []
    current: dict | None = None

    def close():
        nonlocal current
        if current:
            desc = " ".join(current["desc"])
            techs = [s["name"] for s in extractor.extract(current["title"] + " " + desc)]
            projects.append({
                "title": current["title"][:120],
                "words": len(desc.split()),
                "technologies": techs[:12],
                "has_metric": has_metric(desc + " " + current["title"]),
            })
        current = None

    for line in lines:
        if not line.strip():
            continue
        is_title = not is_bullet(line) and len(line) <= 110 and len(line.split()) <= 14 and not line.rstrip().endswith((".", ";"))
        if is_title:
            close()
            current = {"title": strip_bullet(line), "desc": []}
        elif current is not None:
            current["desc"].append(strip_bullet(line))
        else:  # bullets before any title: treat the first bullet as an untitled project
            current = {"title": strip_bullet(line)[:80], "desc": [strip_bullet(line)]}
    close()
    return projects[:10]


def extract_certifications(lines: list[str]) -> list[str]:
    out: list[str] = []
    for line in lines:
        s = strip_bullet(line)
        if 4 <= len(s) <= 150 and s.lower() not in {x.lower() for x in out}:
            out.append(s)
    return out[:15]
