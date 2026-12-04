"""Loads the trained resume-category model once and predicts with it. Never trains."""
from __future__ import annotations

import json
import logging
from pathlib import Path

import joblib
import numpy as np

import config
from preprocessing.classifier_text import SKILL_PREFIX, prepare_text
from training.pipeline import file_sha256

log = logging.getLogger("jobbridge.ml")


class ResumeClassifier:
    def __init__(self, extractor, model_dir: Path | None = None):
        self.extractor = extractor
        self.model_dir = Path(model_dir or config.MODEL_PATH)
        self.available = False
        self.reason = "not loaded"
        self.meta: dict = {}
        self._vec = None
        self._clf = None
        self._load()

    # ------------------------------------------------------------------ loading
    def _load(self) -> None:
        clf_p, vec_p, meta_p = (self.model_dir / n for n in (config.CLASSIFIER_FILE, config.VECTORIZER_FILE, config.CLASSIFIER_META_FILE))
        if not (clf_p.exists() and vec_p.exists() and meta_p.exists()):
            self.reason = "model files not found. Run `python train.py` in the ml folder"
            log.warning("Resume classifier unavailable: %s", self.reason)
            return
        try:
            meta = json.loads(meta_p.read_text(encoding="utf-8"))
            # The .pkl files are pickles: only load files this project trained. The checksum catches corruption or a swapped file.
            for p, key in ((clf_p, "classifier_sha256"), (vec_p, "vectorizer_sha256")):
                if meta.get("files", {}).get(key) != file_sha256(p):
                    raise ValueError(f"{p.name} does not match the checksum recorded at training time")
            self._vec, self._clf = joblib.load(vec_p), joblib.load(clf_p)
            self.meta = meta
            self.available, self.reason = True, "ok"
            log.info("Resume classifier loaded: %s (%d categories)", meta.get("model_version"), len(meta.get("labels", [])))
        except Exception as exc:  # a broken model must not stop the rest of the service from starting
            self.available, self.reason = False, f"could not load model: {exc}"
            log.error("Resume classifier unavailable: %s", self.reason)

    @property
    def labels(self) -> list[str]:
        return list(self._clf.classes_) if self.available else []

    # --------------------------------------------------------------- prediction
    def predict(self, raw_text: str, top_k: int = 3) -> dict:
        if not self.available:
            raise RuntimeError(self.reason)
        prepared = prepare_text(raw_text, self.extractor)
        x = self._vec.transform([prepared])
        proba = self._clf.predict_proba(x)[0]
        order = np.argsort(proba)[::-1]
        top = [{"label": str(self._clf.classes_[i]), "probability": round(float(proba[i]), 4)} for i in order[:top_k]]
        best = int(order[0])
        margin = float(proba[order[0]] - proba[order[1]]) if len(order) > 1 else 1.0
        low = bool(proba[best] < config.LOW_CONFIDENCE_PROB or margin < config.LOW_CONFIDENCE_MARGIN)
        return {
            "predicted": top[0]["label"],
            "confidence": top[0]["probability"],
            "low_confidence": low,
            "top": top,
            "evidence": self._evidence(x, best),
            "model_version": self.meta.get("model_version"),
        }

    def predict_labels(self, raw_texts: list[str]) -> list[str]:
        """Batch prediction for evaluation. Same preparation and model as predict()."""
        if not self.available:
            raise RuntimeError(self.reason)
        x = self._vec.transform([prepare_text(t, self.extractor) for t in raw_texts])
        return [str(l) for l in self._clf.predict(x)]

    def _evidence(self, x, class_idx: int, k: int = 6) -> list[str]:
        """Terms in THIS resume that pushed the prediction towards the chosen category (coefficient x tf-idf weight)."""
        row = x.tocoo()
        if row.nnz == 0:
            return []
        contrib = row.data * self._clf.coef_[class_idx][row.col]
        names = self._vec.get_feature_names_out()
        out: list[str] = []
        for i in np.argsort(contrib)[::-1]:
            if contrib[i] <= 0 or len(out) >= k:
                break
            term = names[row.col[i]]
            term = term[len(SKILL_PREFIX):].replace("_", " ") if term.startswith(SKILL_PREFIX) else term
            if term not in out:
                out.append(term)
        return out

    def info(self) -> dict:
        if not self.available:
            return {"available": False, "reason": self.reason}
        m = self.meta
        return {"available": True, "model_version": m.get("model_version"), "labels": m.get("labels"), "trained_at": m.get("trained_at"),
                "dataset": m.get("dataset", {}).get("name"), "dataset_kind": m.get("dataset", {}).get("kind"), "test_accuracy": m.get("metrics", {}).get("test", {}).get("accuracy")}
