"""Turns resume text into the string the classifier is trained on (identical at training time and at prediction time)."""
from __future__ import annotations

import re

from preprocessing.text_cleaning import clean_text
from services.resume_parser import EMAIL_RE

_URL_RE = re.compile(r"https?://\S+|www\.\S+|\b[\w.-]+\.(?:com|in|org|io|net)/\S*", re.I)
_DIGITS_RE = re.compile(r"\d+")
SKILL_PREFIX = "skill_"


def skill_token(name: str) -> str:
    slug = name.lower().replace("++", "pp").replace("#", "sharp").replace(".", "dot")
    return SKILL_PREFIX + re.sub(r"[^a-z0-9]+", "_", slug).strip("_")


def prepare_text(raw: str, extractor=None) -> str:
    """Cleans text, strips contact details and numbers, and appends one `skill_<name>` token per skill found by the skill database.

    The appended tokens give the model clean features for skills written in many ways ("Node.js", "nodejs", "node js") and tie the
    classifier to the same skill database the rest of the service uses. Personal contact details are removed so they cannot act as features.
    """
    text = clean_text(raw)
    text = EMAIL_RE.sub(" ", text)
    text = _URL_RE.sub(" ", text)
    text = _DIGITS_RE.sub(" ", text).lower()
    if extractor is not None:
        tokens = " ".join(skill_token(s["name"]) for s in extractor.extract(raw))
        if tokens:
            text = f"{text}\n{tokens}"
    return text
