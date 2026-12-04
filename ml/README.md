# JobBridge ML service

FastAPI service for resume parsing, skill extraction, resume analysis (Phase 6) and resume category classification (Phase 7). Matching, recommendations and skill gap follow in Phases 8-10.

```
ml/
├── main.py                  FastAPI app and endpoints
├── config.py                settings from environment variables
├── preprocessing/           text cleaning, PDF text extraction
├── services/                skill_extractor.py, resume_parser.py, resume_analyzer.py
├── train.py / evaluate.py   train and evaluate the classifier (Phase 7)
├── datasets/                skills.json, scoring_config.json, resumes*.csv (synthetic, see datasets/README.md), build_dataset.py
├── models/                  trained model files (created by train.py, git-ignored)
├── training/ evaluation/    pipeline code, metrics, and generated reports
├── notebooks/               empty for now
└── tests/
```

Setup and endpoints: see the root README, "Phase 6". Run: `uvicorn main:app --port 8000 --reload`.

Adding skills: copy the format of `datasets/skills.json` into `datasets/skills.custom.json` and restart. Fields: `name`, `category`, `aliases` (always match, case-insensitive), `weak_aliases` (match only if a `context` word is in the text), `exact_aliases` (case-sensitive, also need context), `match_name: false` when the name itself is an ordinary word.
