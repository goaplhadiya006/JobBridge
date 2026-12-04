# Datasets

| File | What it is |
|---|---|
| `skills.json` | Skill database used by skill extraction (Phase 6). Add your own in `skills.custom.json`. |
| `resumes.csv` | **Synthetic** labelled resumes used to train and test the category classifier (1300 rows, 130 per category). |
| `resumes_holdout.csv` | **Synthetic**, harder, separate set (400 rows). Never used for training or for choosing settings. |
| `build_dataset.py` | Generates both CSVs deterministically (`python datasets/build_dataset.py`). |

## What the synthetic data is, and is not
No real resume data was available, so `build_dataset.py` writes resumes from hand-written skill lists, job titles and sentence templates for 10 roles
(Web Developer, Python Developer, Data Analyst, Data Scientist, ML Engineer, Software Developer, UI/UX Designer, Digital Marketing, Accountant, HR).

- It teaches the model the vocabulary of each role, which is enough to show the full pipeline working end to end.
- It is **not** evidence of real-world accuracy. Real resumes are messier, use other words, and many belong to roles that are not in the 10 categories.
- Neighbouring roles overlap on purpose (about 15% of training resumes mix two roles), but the overlap is still simpler than real life.
- `resumes.csv` is so easy that the held-back test split scores 100%. That number only shows the model learned the generator's patterns. `resumes_holdout.csv` is built from sentences and projects that never appear in `resumes.csv`, with more role mixing, and gives a lower and more informative score.
- Design history, for transparency: the first version of the generator gave 100% on both sets. That was taken as a sign the data was too easy, so the holdout was redesigned (unseen templates, hybrid resumes) before any other change. The holdout was not used to pick model settings.

## Using real data
Replace `resumes.csv` with your own file. It needs two columns: `text` (the resume text) and `label` (the category), at least 10 resumes per category.

```bash
python train.py --data my_resumes.csv --holdout my_holdout.csv   # --holdout is optional
python evaluate.py --data my_holdout.csv                           # measure on resumes the model has never seen
```
Rules for honest numbers: keep the holdout resumes out of the training file, split by person (not by resume) if one person has several, and do not tune settings on the holdout.
Labels the model has not been trained on are skipped (and reported) during evaluation. Remove personal data you do not have permission to use.
