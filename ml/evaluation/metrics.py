"""Classification metrics and plain-text formatting."""
from __future__ import annotations

import numpy as np
from sklearn.metrics import accuracy_score, confusion_matrix, precision_recall_fscore_support


def compute(y_true, y_pred, labels: list[str]) -> dict:
    p, r, f, s = precision_recall_fscore_support(y_true, y_pred, labels=labels, zero_division=0)
    mp, mr, mf, _ = precision_recall_fscore_support(y_true, y_pred, labels=labels, average="macro", zero_division=0)
    wp, wr, wf, _ = precision_recall_fscore_support(y_true, y_pred, labels=labels, average="weighted", zero_division=0)
    return {
        "n": int(len(y_true)),
        "accuracy": float(accuracy_score(y_true, y_pred)),
        "macro": {"precision": float(mp), "recall": float(mr), "f1": float(mf)},
        "weighted": {"precision": float(wp), "recall": float(wr), "f1": float(wf)},
        "per_class": {l: {"precision": float(p[i]), "recall": float(r[i]), "f1": float(f[i]), "support": int(s[i])} for i, l in enumerate(labels)},
        "confusion_matrix": confusion_matrix(y_true, y_pred, labels=labels).tolist(),
        "labels": labels,
    }


def top_confusions(m: dict, k: int = 5) -> list[tuple[str, str, int]]:
    cm, labels = np.array(m["confusion_matrix"]), m["labels"]
    pairs = [(labels[i], labels[j], int(cm[i, j])) for i in range(len(labels)) for j in range(len(labels)) if i != j and cm[i, j] > 0]
    return sorted(pairs, key=lambda x: -x[2])[:k]


def format_report(m: dict, title: str) -> str:
    out = [f"== {title} ==  ({m['n']} resumes)", f"Accuracy: {m['accuracy']:.3f}"]
    for kind in ("macro", "weighted"):
        v = m[kind]
        out.append(f"{kind.capitalize():9s} precision {v['precision']:.3f}  recall {v['recall']:.3f}  F1 {v['f1']:.3f}")
    out += ["", f"{'Category':20s} {'precision':>9s} {'recall':>7s} {'F1':>6s} {'n':>4s}"]
    for l, v in m["per_class"].items():
        out.append(f"{l:20s} {v['precision']:9.3f} {v['recall']:7.3f} {v['f1']:6.3f} {v['support']:4d}")
    out += ["", "Confusion matrix (rows = true, columns = predicted):", format_matrix(m)]
    conf = top_confusions(m)
    if conf:
        out += ["", "Most frequent mistakes: " + "; ".join(f"{a} -> {b} x{n}" for a, b, n in conf)]
    return "\n".join(out)


def format_matrix(m: dict) -> str:
    labels = m["labels"]
    short = [f"{i}" for i in range(len(labels))]
    lines = ["  " + " ".join(f"{s:>4s}" for s in short)]
    for i, row in enumerate(m["confusion_matrix"]):
        lines.append(f"{i:>1d} " + " ".join(f"{v:4d}" for v in row) + f"   {labels[i]}")
    return "\n".join(lines)


def matrix_csv(m: dict) -> str:
    rows = ["true\\predicted," + ",".join(m["labels"])]
    rows += [f"{l}," + ",".join(str(v) for v in r) for l, r in zip(m["labels"], m["confusion_matrix"])]
    return "\n".join(rows) + "\n"
