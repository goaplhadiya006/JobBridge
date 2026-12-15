"""Dictionary + pattern based skill extraction.

How it works
  * datasets/skills.json (plus the optional datasets/skills.custom.json, plus per-request `extra_skills`) lists skills with aliases.
  * Each skill becomes one compiled regex with token boundaries that understand "C++", "C#", ".NET" and "Node.js".
  * Ambiguous words ("react", "excel", "spring", "C") only count when a related context word appears elsewhere in the text.
This is deliberately transparent and expandable. It finds skills that are in the database; it does not discover new ones.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Iterable

from config import CUSTOM_SKILLS_FILE, SKILLS_FILE

_BEFORE_ALNUM = r"(?<![A-Za-z0-9_+#.])"  # also blocks "." so the "js" in "Node.js" is not read as JavaScript
_BEFORE_SYMBOL = r"(?<![A-Za-z0-9_+#])"
_AFTER = r"(?![A-Za-z0-9_+#])"


@dataclass
class SkillDef:
    name: str
    category: str
    aliases: list[str] = field(default_factory=list)  # case-insensitive, always match
    weak_aliases: list[str] = field(default_factory=list)  # case-insensitive, need a context word
    exact_aliases: list[str] = field(default_factory=list)  # case-sensitive, need a context word
    context: list[str] = field(default_factory=list)
    match_name: bool = True


@dataclass
class _Compiled:
    skill: SkillDef
    strong: re.Pattern[str] | None
    weak: re.Pattern[str] | None
    exact: re.Pattern[str] | None


def _alt(terms: Iterable[str], flags: int) -> re.Pattern[str] | None:
    terms = sorted({t for t in terms if t}, key=len, reverse=True)
    if not terms:
        return None
    parts = []
    for t in terms:
        before = _BEFORE_ALNUM if t[0].isalnum() else _BEFORE_SYMBOL
        escaped = re.escape(t).replace(r"\ ", r"\s+")
        parts.append(f"{before}{escaped}{_AFTER}")
    return re.compile("|".join(parts), flags)


def _compile(skill: SkillDef) -> _Compiled:
    strong_terms = list(skill.aliases) + ([skill.name] if skill.match_name else [])
    return _Compiled(
        skill,
        _alt(strong_terms, re.IGNORECASE),
        _alt(skill.weak_aliases, re.IGNORECASE),
        _alt(skill.exact_aliases, 0),
    )


def _skill_from_dict(d: dict) -> SkillDef:
    name = str(d["name"]).strip()
    if not name:
        raise ValueError("skill name is empty")
    return SkillDef(
        name=name,
        category=str(d.get("category") or "Other").strip() or "Other",
        aliases=[str(a).strip() for a in d.get("aliases", []) if str(a).strip()],
        weak_aliases=[str(a).strip() for a in d.get("weak_aliases", []) if str(a).strip()],
        exact_aliases=[str(a).strip() for a in d.get("exact_aliases", []) if str(a).strip()],
        context=[str(c).strip().lower() for c in d.get("context", []) if str(c).strip()],
        match_name=bool(d.get("match_name", True)),
    )


def _load_file(path: Path) -> list[SkillDef]:
    if not path.exists():
        return []
    with path.open(encoding="utf-8") as fh:
        data = json.load(fh)
    return [_skill_from_dict(s) for s in data.get("skills", [])]


@lru_cache(maxsize=512)
def _context_pattern(key: str) -> re.Pattern[str]:
    return _alt(key.split("\x00"), re.IGNORECASE) or re.compile("$^")


def _has_context(text: str, words: list[str]) -> bool:
    """True when any context word appears as a whole token (so "java" is not found inside "javascript")."""
    if not words:
        return False
    key = "\x00".join(words)
    return _context_pattern(key).search(text) is not None


class SkillExtractor:
    def __init__(self, skills: list[SkillDef]):
        merged: dict[str, SkillDef] = {}
        for s in skills:
            key = s.name.lower()
            if key in merged:  # a later definition (e.g. from skills.custom.json) adds aliases to an existing skill
                m = merged[key]
                m.aliases = sorted(set(m.aliases) | set(s.aliases))
                m.weak_aliases = sorted(set(m.weak_aliases) | set(s.weak_aliases))
                m.exact_aliases = sorted(set(m.exact_aliases) | set(s.exact_aliases))
                m.context = sorted(set(m.context) | set(s.context))
            else:
                merged[key] = s
        self._skills = list(merged.values())
        self._by_name = {skill.name.lower(): skill for skill in self._skills}
        self._compiled = [_compile(s) for s in self._skills]

    @classmethod
    def from_files(cls, base: Path = SKILLS_FILE, custom: Path = CUSTOM_SKILLS_FILE) -> "SkillExtractor":
        return cls(_load_file(base) + _load_file(custom))

    @property
    def skills(self) -> list[SkillDef]:
        return self._skills

    def categories(self) -> dict[str, str]:
        return {s.name: s.category for s in self._skills}

    def extract(self, text: str, extra_skills: list[dict] | None = None) -> list[dict]:
        """Returns [{name, category, mentions}] sorted by mentions (desc) then name."""
        if not text or not text.strip():
            return []
        compiled = self._compiled
        if extra_skills:
            known = {c.skill.name.lower() for c in compiled}
            extras = [_skill_from_dict(e) for e in extra_skills]
            # An extra skill with the same name as a built-in one adds aliases instead of duplicating it.
            fresh = [e for e in extras if e.name.lower() not in known]
            merged_extra = [e for e in extras if e.name.lower() in known]
            compiled = list(compiled) + [_compile(e) for e in fresh]
            for e in merged_extra:
                category = self._by_name[e.name.lower()].category
                compiled.append(_compile(SkillDef(e.name, category, e.aliases, e.weak_aliases, e.exact_aliases, e.context, match_name=False)))

        found: dict[str, dict] = {}
        for c in compiled:
            spans = [m.span() for m in c.strong.finditer(text)] if c.strong else []
            mentions = len(spans)
            if (c.weak or c.exact) and _has_context(text, c.skill.context):
                for pat in (c.weak, c.exact):
                    if pat is None:
                        continue
                    for m in pat.finditer(text):
                        # "Express.js" must not be counted again by the weaker "Express" alias
                        if not any(m.start() < e and m.end() > b for b, e in spans):
                            spans.append(m.span())
                            mentions += 1
            if mentions:
                entry = found.setdefault(c.skill.name, {"name": c.skill.name, "category": c.skill.category, "mentions": 0})
                entry["mentions"] += mentions
        return sorted(found.values(), key=lambda e: (-e["mentions"], e["name"].lower()))

    @staticmethod
    def group_by_category(skills: list[dict]) -> dict[str, list[str]]:
        out: dict[str, list[str]] = {}
        for s in skills:
            out.setdefault(s["category"], []).append(s["name"])
        return out
