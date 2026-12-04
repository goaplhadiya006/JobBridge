"""Trains the resume-category classifier (TF-IDF + Logistic Regression) and saves it.

    python train.py                       # uses datasets/resumes.csv (+ datasets/resumes_holdout.csv when present)
    python train.py --data my_resumes.csv --holdout my_holdout.csv

Steps: load -> clean/prepare text -> stratified train/test split -> choose C by 5-fold CV on the training part only ->
fit on the training part -> evaluate on the untouched test split (and the separate holdout set) -> save vectorizer, classifier, metadata.
The saved model is exactly the one that was evaluated. Numbers are measured here and written to evaluation/, never typed in.
"""
from __future__ import annotations

import argparse
import json
import platform
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import sklearn
from sklearn.dummy import DummyClassifier
from sklearn.metrics import log_loss
from sklearn.model_selection import StratifiedKFold, cross_validate
from sklearn.pipeline import make_pipeline

import config
from evaluation import metrics as M
from services.skill_extractor import SkillExtractor
from training import pipeline as P
from training.match_model import train_match_model

C_GRID = [0.5, 2.0, 10.0, 50.0, 200.0]
MODEL_VERSION = "resume-clf-tfidf-lr-1"


def top_terms(vec, clf, k: int = 8) -> dict[str, list[str]]:
    names = vec.get_feature_names_out()
    out = {}
    for i, label in enumerate(clf.classes_):
        idx = np.argsort(clf.coef_[i])[::-1][:k]
        out[str(label)] = [names[j].replace(P_SKILL, "skill:") if names[j].startswith(P_SKILL) else names[j] for j in idx]
    return out


P_SKILL = "skill_"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", type=Path, default=config.TRAIN_DATASET)
    ap.add_argument("--holdout", type=Path, default=config.HOLDOUT_DATASET, help="separate, never-trained-on evaluation set (optional)")
    ap.add_argument("--out", type=Path, default=config.MODEL_PATH)
    ap.add_argument("--skip-matcher", action="store_true", help="only train the resume classifier (skip the Phase 8 job-match term weights)")
    args = ap.parse_args()

    print(f"1. Loading {args.data}")
    df = P.load_dataset(args.data)
    labels = sorted(df["label"].unique())
    print(f"   {len(df)} resumes, {len(labels)} categories: {df['label'].value_counts().to_dict()}")

    extractor = SkillExtractor.from_files()
    print("2. Cleaning and preparing text")
    df["prepared"] = P.prepare(df, extractor)

    print("3. Splitting (stratified 80/20, fixed seed)")
    train, test = P.split(df)
    print(f"   train {len(train)}, test {len(test)}")

    print(f"4. Choosing C by 5-fold cross validation on the training part: {C_GRID}")
    print("   (selected by log loss, not F1: on this data F1 is 1.0 for every C, and the confidence shown to users depends on probability quality)")
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=P.RANDOM_STATE)
    cv_scores = {}
    for C in C_GRID:
        pipe = make_pipeline(P.build_vectorizer(), P.build_classifier(C))  # vectorizer is re-fit inside each fold: no leakage
        r = cross_validate(pipe, train["prepared"], train["label"], cv=cv, scoring={"f1": "f1_macro", "ll": "neg_log_loss"})
        cv_scores[C] = {"macro_f1": float(r["test_f1"].mean()), "log_loss": float(-r["test_ll"].mean())}
        print(f"   C={C:<6} macro-F1 {cv_scores[C]['macro_f1']:.3f}   log loss {cv_scores[C]['log_loss']:.3f}")
    best_c = min(cv_scores, key=lambda c: cv_scores[c]["log_loss"])
    print(f"   -> using C={best_c}")
    if best_c in (C_GRID[0], C_GRID[-1]):
        print("   WARNING: the best C is at the edge of the grid. On easily separable data (such as the bundled synthetic set) cross validation cannot\n"
              "            tell the settings apart, so treat C as a default rather than a tuned value. Re-check it on real resumes.")

    print("5. Training the final model on the training part")
    vec = P.build_vectorizer()
    Xtr = vec.fit_transform(train["prepared"])
    clf = P.build_classifier(best_c).fit(Xtr, train["label"])
    print(f"   vocabulary: {len(vec.vocabulary_)} terms")

    print("6. Evaluating")
    results: dict[str, dict] = {}
    pred_test = clf.predict(vec.transform(test["prepared"]))
    results["test"] = M.compute(test["label"], pred_test, labels)
    base = DummyClassifier(strategy="most_frequent").fit(Xtr, train["label"])
    results["test"]["baseline_most_frequent_accuracy"] = float((base.predict(vec.transform(test["prepared"])) == test["label"]).mean())
    results["cv_on_training_part"] = {str(c): v for c, v in cv_scores.items()}
    results["test"]["log_loss"] = float(log_loss(test["label"], clf.predict_proba(vec.transform(test["prepared"])), labels=list(clf.classes_)))
    holdout_info = None
    if args.holdout and args.holdout.exists():
        hold = P.load_dataset(args.holdout)
        overlap = set(hold["text"].map(P.text_hash)) & set(df["text"].map(P.text_hash))
        hold = hold[~hold["text"].map(P.text_hash).isin(overlap)]
        hold["prepared"] = P.prepare(hold, extractor)
        unknown = set(hold["label"]) - set(labels)
        hold = hold[hold["label"].isin(labels)]
        Xh = vec.transform(hold["prepared"])
        results["holdout"] = M.compute(hold["label"], clf.predict(Xh), labels)
        results["holdout"]["log_loss"] = float(log_loss(hold["label"], clf.predict_proba(Xh), labels=list(clf.classes_)))
        results["holdout"]["mean_confidence_when_right"] = float(clf.predict_proba(Xh).max(axis=1)[clf.predict(Xh) == hold["label"].values].mean())
        results["holdout"]["mean_confidence_when_wrong"] = float(clf.predict_proba(Xh).max(axis=1)[clf.predict(Xh) != hold["label"].values].mean())
        holdout_info = {"name": args.holdout.name, "rows": int(len(hold)), "removed_overlap": len(overlap), "unknown_labels_skipped": sorted(unknown)}
    for name in ("test", "holdout"):
        if name in results:
            print()
            print(M.format_report(results[name], f"{name} set"))

    print("\n7. Saving")
    synthetic = args.data.resolve() == config.TRAIN_DATASET.resolve()  # the bundled file is generated; anything else is the user's own
    meta = {
        "model_version": MODEL_VERSION,
        "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "labels": labels,
        "hyperparameters": {"C": best_c, "ngram_range": [1, 2], "min_df": 2, "max_df": 0.9, "sublinear_tf": True, "class_weight": "balanced"},
        "dataset": {"name": args.data.name, "rows": int(len(df)), "train_rows": int(len(train)), "test_rows": int(len(test)), "sha256": P.file_sha256(args.data),
                    "kind": "synthetic (generated by datasets/build_dataset.py)" if synthetic else "custom", "holdout": holdout_info},
        "metrics": {k: ({kk: vv for kk, vv in v.items() if kk != "confusion_matrix"} if isinstance(v, dict) and "confusion_matrix" in v else v) for k, v in results.items()},
        "environment": {"python": platform.python_version(), "scikit_learn": sklearn.__version__, "numpy": np.__version__},
        "limitations": "Trained on generated data unless you replaced it. Scores on the test split are optimistic; see evaluation/report.md.",
    }
    P.write_model_files(args.out, vec, clf, meta, list(test["text"].map(P.text_hash)), args.data.name)
    for name in (config.CLASSIFIER_FILE, config.VECTORIZER_FILE, config.CLASSIFIER_META_FILE):
        print(f"   {args.out / name}")

    config.EVALUATION_DIR.mkdir(exist_ok=True)
    (config.EVALUATION_DIR / "metrics.json").write_text(json.dumps({"model_version": MODEL_VERSION, "results": results, "top_terms": top_terms(vec, clf)}, indent=2), encoding="utf-8")
    (config.EVALUATION_DIR / "confusion_matrix_test.csv").write_text(M.matrix_csv(results["test"]), encoding="utf-8")
    if "holdout" in results:
        (config.EVALUATION_DIR / "confusion_matrix_holdout.csv").write_text(M.matrix_csv(results["holdout"]), encoding="utf-8")
    print("   evaluation/metrics.json and confusion matrices written. Run `python evaluate.py --write` for evaluation/report.md")

    if not args.skip_matcher:
        print("\n8. Fitting the job-match TF-IDF term weights (Phase 8; unsupervised, so there is no accuracy to report)")
        mm = train_match_model(extractor, args.out)
        print(f"   {mm['corpus']['description']}; {mm['vocabulary_size']} terms")
        for name in (config.MATCH_MODEL_FILE, config.MATCH_META_FILE):
            print(f"   {args.out / name}")
        print("   Run `python evaluate.py --matching` for a sanity check of the matcher (synthetic data, see evaluation/match_report.md)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
