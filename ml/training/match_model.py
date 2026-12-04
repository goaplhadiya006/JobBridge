"""Fits and saves the TF-IDF term weights used by the job match engine (Phase 8).

This is NOT a supervised model: there are no "good match / bad match" labels in this project, so nothing can be trained to predict one.
What is learned from data is the IDF of every term (how rare, and so how informative, a word is). Common filler gets a low weight and
role-specific terms such as "pandas" or "react" get a high one. The match score itself is computed by the formula in services/job_matcher.py.

The corpus is the bundled resume dataset (plus datasets/job_descriptions.csv when you provide real job posts). The bundled data is
synthetic, so the weights are only as good as that vocabulary; add real job posts or resumes and re-run `python train.py`.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import joblib
import pandas as pd
import sklearn
from sklearn.feature_extraction.text import TfidfVectorizer

import config
from preprocessing.classifier_text import prepare_text
from training.pipeline import file_sha256

MATCH_MODEL_VERSION = "job-match-tfidf-cosine-1"


def build_match_vectorizer() -> TfidfVectorizer:
    # unit-length rows (norm="l2") so the dot product of two rows is their cosine similarity
    return TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, min_df=2, max_df=0.8, stop_words="english", max_features=30000)


def _read_texts(path: Path) -> list[str]:
    df = pd.read_csv(path)
    if "text" not in df.columns:
        raise ValueError(f"{path.name} needs a `text` column (found {list(df.columns)}).")
    return [t.strip() for t in df["text"].dropna().astype(str) if len(t.split()) >= 10]


def train_match_model(extractor, out_dir: Path, corpora: list[Path] | None = None) -> dict:
    """Fits the vectorizer on the corpus and writes job_match_model.pkl + job_match_meta.json (with a checksum). Returns the metadata."""
    paths = corpora if corpora is not None else [config.TRAIN_DATASET, *([config.EXTRA_MATCH_CORPUS] if config.EXTRA_MATCH_CORPUS.exists() else [])]
    texts: list[str] = []
    used: dict[str, int] = {}
    for p in paths:
        t = _read_texts(p)
        used[p.name] = len(t)
        texts += t
    if len(texts) < 20:
        raise ValueError(f"Need at least 20 documents to estimate term weights, found {len(texts)}.")
    texts = list(dict.fromkeys(texts))  # exact duplicates would distort IDF

    vec = build_match_vectorizer()
    vec.fit([prepare_text(t, extractor) for t in texts])

    out_dir.mkdir(parents=True, exist_ok=True)
    model_p, meta_p = out_dir / config.MATCH_MODEL_FILE, out_dir / config.MATCH_META_FILE
    joblib.dump(vec, model_p)
    meta = {
        "model_version": MATCH_MODEL_VERSION,
        "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "kind": "TF-IDF term weights (unsupervised). The match score is a formula over these weights plus skill, experience, education and preference rules.",
        "vocabulary_size": len(vec.vocabulary_),
        "corpus": {"documents": len(texts), "files": used,
                   "description": f"{len(texts)} documents from {', '.join(used)}" + (" (synthetic)" if list(used) == [config.TRAIN_DATASET.name] else "")},
        "hyperparameters": {"ngram_range": [1, 2], "min_df": 2, "max_df": 0.8, "sublinear_tf": True, "max_features": 30000},
        "environment": {"scikit_learn": sklearn.__version__},
        "files": {"vectorizer_sha256": file_sha256(model_p)},
        "limitations": "Term weights come from the bundled synthetic resumes unless you add real documents. There are no match labels, so the score is not validated against hiring outcomes.",
    }
    meta_p.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    return meta
