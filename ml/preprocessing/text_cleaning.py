"""Text normalisation shared by every ML feature."""
from __future__ import annotations

import re
import unicodedata

_BULLETS = "•●▪■◦○‣∙·➢➤►▶✓✔❖"
_BULLET_RE = re.compile(f"^[\\s{re.escape(_BULLETS)}\\-–—*]+")
_CTRL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_SPACES_RE = re.compile(r"[ \t\u00a0]+")


def clean_text(raw: str) -> str:
    """Normalise PDF-extracted text without destroying line structure (sections are found by line)."""
    text = unicodedata.normalize("NFKC", raw or "")  # folds ligatures such as "ﬁ" and full-width characters
    text = _CTRL_RE.sub(" ", text).replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"(\w)-\n(\w)", r"\1\2", text)  # re-join words hyphenated across a line break
    lines = [_SPACES_RE.sub(" ", ln).strip() for ln in text.split("\n")]
    out: list[str] = []
    blank = 0
    for ln in lines:
        if ln:
            blank = 0
            out.append(ln)
        else:
            blank += 1
            if blank == 1 and out:
                out.append("")  # keep a single blank line as a paragraph break
    return "\n".join(out).strip()


def is_bullet(line: str) -> bool:
    s = line.lstrip()
    return bool(s) and (s[0] in _BULLETS or (s[0] in "-–—*" and len(s) > 1 and s[1] == " "))


def strip_bullet(line: str) -> str:
    return _BULLET_RE.sub("", line).strip()


def count_words(text: str) -> int:
    return len(re.findall(r"\S+", text))
