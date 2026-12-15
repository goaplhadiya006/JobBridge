"""Runtime settings, read from environment variables (and ml/.env when present)."""
from __future__ import annotations

import os
from pathlib import Path

try:  # python-dotenv is optional at import time so unit tests run without it
    from dotenv import load_dotenv
 
    load_dotenv(Path(__file__).resolve().parent / ".env")
except ImportError:  # pragma: no cover
    pass

BASE_DIR = Path(__file__).resolve().parent
SERVICE_VERSION = "0.10.0"
ANALYZER_VERSION = "rules-1"  # bump when scoring rules change so stored analyses can be told apart


def _float(name: str, default: float) -> float:
    try:
        return float(os.environ.get(name, "") or default)
    except ValueError:
        return default


MODEL_PATH = Path(os.environ.get("MODEL_PATH") or BASE_DIR / "models")
if not MODEL_PATH.is_absolute():
    MODEL_PATH = BASE_DIR / MODEL_PATH

ALLOWED_ORIGINS = [o.strip() for o in (os.environ.get("ALLOWED_ORIGINS") or "http://localhost:5000").split(",") if o.strip()]
# Shared secret between the Node API and this service. When set, every /ml/* call except /ml/health must send it.
SERVICE_TOKEN = os.environ.get("ML_SERVICE_TOKEN") or ""


def validate_security_config(node_env: str | None, vercel_env: str | None, service_token: str | None) -> None:
    """Fail closed in production deployments while keeping local/test setups token-optional."""
    if (node_env == "production" or vercel_env == "production") and not (service_token or "").strip():
        raise RuntimeError("ML_SERVICE_TOKEN is required in production.")


validate_security_config(os.environ.get("NODE_ENV"), os.environ.get("VERCEL_ENV"), SERVICE_TOKEN)
MAX_PDF_MB = _float("MAX_PDF_MB", 10)
MAX_PDF_PAGES = 15
MAX_TEXT_CHARS = 100_000

SKILLS_FILE = BASE_DIR / "datasets" / "skills.json"
CUSTOM_SKILLS_FILE = BASE_DIR / "datasets" / "skills.custom.json"  # optional, merged on top of skills.json
SCORING_FILE = BASE_DIR / "datasets" / "scoring_config.json"

# ---- Phase 7: resume classifier artifacts (written by train.py, loaded once at service start)
CLASSIFIER_FILE = "resume_classifier.pkl"
VECTORIZER_FILE = "tfidf_vectorizer.pkl"
CLASSIFIER_META_FILE = "resume_classifier_meta.json"
TEST_SPLIT_FILE = "resume_classifier_test_split.json"
TRAIN_DATASET = BASE_DIR / "datasets" / "resumes.csv"
HOLDOUT_DATASET = BASE_DIR / "datasets" / "resumes_holdout.csv"
EVALUATION_DIR = BASE_DIR / "evaluation"
MIN_CLASSIFY_WORDS = 30
# A prediction is flagged "low confidence" when the top probability is below this, or the lead over the runner-up is under the margin.
LOW_CONFIDENCE_PROB = 0.45
LOW_CONFIDENCE_MARGIN = 0.15

# ---- Phase 8: job match engine (the TF-IDF term weights are learned by train.py; the scoring formula is in datasets/match_config.json)
MATCH_MODEL_FILE = "job_match_model.pkl"
MATCH_META_FILE = "job_match_meta.json"
MATCH_CONFIG_FILE = BASE_DIR / "datasets" / "match_config.json"
EXTRA_MATCH_CORPUS = BASE_DIR / "datasets" / "job_descriptions.csv"  # optional: real job posts (column `text`) improve the term weights
MAX_JOB_TEXT_CHARS = 50_000
MAX_SKILL_LIST = 200

# ---- Phase 10: skill gap analysis (rule based: no trained model, so it works even before `python train.py`)
SKILL_PATHS_FILE = BASE_DIR / "datasets" / "skill_paths.json"
SKILL_GAP_CONFIG_FILE = BASE_DIR / "datasets" / "skill_gap_config.json"
