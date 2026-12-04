"""Data loading, splitting and model construction for the resume classifier. Used by train.py and evaluate.py."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

import joblib

import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split

from preprocessing.classifier_text import prepare_text

RANDOM_STATE = 42
TEST_SIZE = 0.2
MIN_PER_CLASS = 10


def text_hash(text: str) -> str:
    return hashlib.sha1(text.strip().encode("utf-8")).hexdigest()[:16]


def file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def load_dataset(path: Path) -> pd.DataFrame:
    """CSV with columns `text` and `label`. Cleans obvious problems and refuses data too small to train/evaluate on."""
    if not path.exists():
        raise FileNotFoundError(f"Dataset not found: {path}")
    df = pd.read_csv(path)
    if not {"text", "label"} <= set(df.columns):
        raise ValueError(f"{path.name} must have the columns 'text' and 'label' (found {list(df.columns)}).")
    before = len(df)
    df = df.dropna(subset=["text", "label"]).copy()
    df["text"] = df["text"].astype(str).str.strip()
    df["label"] = df["label"].astype(str).str.strip()
    df = df[df["text"].str.split().str.len() >= 10].drop_duplicates(subset="text").reset_index(drop=True)
    counts = df["label"].value_counts()
    small = counts[counts < MIN_PER_CLASS]
    if len(counts) < 2 or len(small):
        raise ValueError(f"Every category needs at least {MIN_PER_CLASS} resumes. Too few: {small.to_dict() or counts.to_dict()}")
    if len(df) < before:
        print(f"  note: dropped {before - len(df)} empty, very short or duplicate rows from {path.name}")
    return df


def prepare(df: pd.DataFrame, extractor) -> pd.Series:
    return df["text"].map(lambda t: prepare_text(t, extractor))


def split(df: pd.DataFrame):
    train_idx, test_idx = train_test_split(df.index, test_size=TEST_SIZE, stratify=df["label"], random_state=RANDOM_STATE)
    return df.loc[train_idx], df.loc[test_idx]


def build_vectorizer() -> TfidfVectorizer:
    return TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, min_df=2, max_df=0.9, stop_words="english", max_features=20000)


def build_classifier(C: float) -> LogisticRegression:
    return LogisticRegression(C=C, max_iter=2000, class_weight="balanced", random_state=RANDOM_STATE)


def write_model_files(out_dir: Path, vec, clf, meta: dict, test_hashes: list[str] | None = None, dataset_name: str = "") -> dict:
    """Saves vectorizer + classifier (joblib) and the metadata file with their checksums. Returns the metadata written."""
    import config

    out_dir.mkdir(parents=True, exist_ok=True)
    clf_p, vec_p = out_dir / config.CLASSIFIER_FILE, out_dir / config.VECTORIZER_FILE
    joblib.dump(clf, clf_p)
    joblib.dump(vec, vec_p)
    meta = {**meta, "files": {"classifier_sha256": file_sha256(clf_p), "vectorizer_sha256": file_sha256(vec_p)}}
    (out_dir / config.CLASSIFIER_META_FILE).write_text(json.dumps(meta, indent=2), encoding="utf-8")
    if test_hashes is not None:
        (out_dir / config.TEST_SPLIT_FILE).write_text(json.dumps({"dataset": dataset_name, "test_text_hashes": sorted(test_hashes)}), encoding="utf-8")
    return meta
