# JobBridge

AI/ML-powered job and internship portal: React + Express + MongoDB, with a separate Python FastAPI ML service.

**Build status:** Phase 12 of 12 written: email, security hardening, demo seed data, extra tests, About page and production polish, on top of Phase 11 (admin and analytics) and Phases 1-10. Phases 1-10 were typechecked, built and tested earlier (ML 127 of 127, backend 106 of 107 on FerretDB). **Phases 11 and 12 now typecheck and build; backend tests pass 142 of 153 on FerretDB, the rest need real MongoDB** (see "Phase 12: Verification status").

## Architecture
React (frontend/) -> Node/Express API (backend/) -> FastAPI ML service (ml/, from Phase 6) -> models.
The portal keeps working when the ML service is down; AI features show "AI service temporarily unavailable."

## Prerequisites
Node 20.16+ (needed by the PDF library), Python 3.10+ (Phase 6 onward), MongoDB 6+ (local or Atlas) or Docker.

## Setup
```bash
# 1. MongoDB (pick one)
docker compose up -d                # local MongoDB on :27017
#    or set MONGODB_URI to an Atlas connection string

# 2. Backend
cd backend
cp .env.example .env                # then set JWT_SECRET (32+ random chars)
npm install
npm run dev                         # http://localhost:5000/api/health

# 3. Frontend (new terminal)
cd frontend
cp .env.example .env
npm install
npm run dev                         # http://localhost:5173
```
Generate a secret: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

## Verify Phase 1
- `GET http://localhost:5000/api/health` returns `api: up`, `database: up`, `mlService: down` (expected until Phase 6).
- The home page "Live system check" shows the same values from the running API.
- `npm run typecheck` passes in both `backend/` and `frontend/`.

## Phase 2: auth
Endpoints (all under `/api`):

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | /auth/register | public | role: `job_seeker` or `recruiter` only; creates an unverified account, emails a 24-hour link, and returns no JWT |
| POST | /auth/verify-email | public | `{token}`; atomically verifies once; link status is returned for invalid/expired/reused tokens |
| POST | /auth/resend-verification | public | `{email}`; generic response, one email per account per minute and 5 requests per IP per 15 minutes |
| POST | /auth/login | public | same error for bad email or password; verified email is required before a JWT is issued |
| POST | /auth/forgot-password | public | always 200; link is logged to the server console until Phase 12 adds email |
| POST | /auth/reset-password | public | one-time token, 1 hour expiry, signs out other sessions |
| GET | /auth/oauth/:provider | public | starts Google or GitHub sign-in |
| GET | /auth/oauth/:provider/callback | provider callback | validates the provider response and returns to the frontend |
| GET | /auth/me | user | |
| POST | /auth/logout | user | client discards the JWT |
| PUT | /auth/change-password | user | returns a fresh token |
| PUT | /users/me | user | whitelisted profile fields only |

**Google and GitHub sign-in:** Register OAuth apps with callback URLs `http://localhost:5000/api/auth/oauth/google/callback` and `http://localhost:5000/api/auth/oauth/github/callback`. Put their client IDs and secrets in `backend/.env` as `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_ID`, and `GITHUB_CLIENT_SECRET`. Keep both client secrets on the backend. Set `OAUTH_CALLBACK_BASE` to `https://<your-api-host>/api/auth/oauth` in production and register its `/google/callback` and `/github/callback` URLs with the providers. New OAuth accounts start as job seekers; matching verified email addresses connect to the existing account.

Create an admin (admins can't self-register):
```bash
cd backend && npm run create-admin -- "Admin" admin@example.com 'StrongPass1'
```
Run tests (needs MongoDB running; uses the separate `jobbridge_test` database):
```bash
cd backend && npm test
```

## Phase 3: companies, jobs, internships
| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | /companies | public | `?q=&page=`; includes live open-job counts |
| GET | /companies/:slug | public | company + its published jobs |
| GET / POST / PUT | /companies/mine | recruiter | one company per recruiter; slug stays stable on rename |
| GET | /jobs | public | `?q&location&type&category&experienceLevel&remote&skills&company&sort&page&limit`; published, unblocked, unexpired only; internships excluded |
| GET | /internships | public | same filters, internships only |
| GET | /jobs/:id | public | drafts/blocked jobs visible only to the owner or an admin |
| GET | /jobs/mine | recruiter | all statuses |
| POST | /jobs | recruiter | needs a company; `type: "internship"` creates an internship |
| PUT / PATCH / DELETE | /jobs/:id, /jobs/:id/status | owner or admin | publish, close, unpublish |

## Phase 4: applications, saved jobs, notifications
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | /applications | job seeker | `{jobId, coverLetter?}`; live jobs only; one per user per job (unique index, 409 on duplicate) |
| GET | /applications/mine | job seeker | paginated |
| GET | /applications/received | recruiter/admin | `?jobId&status&page`; only your own jobs (admin: all) |
| GET | /applications/:id | applicant, owning recruiter, admin | anyone else gets 404 |
| PATCH | /applications/:id/status | owning recruiter/admin | `applied, reviewing, shortlisted, interview, selected, rejected`; notifies the applicant |
| GET / POST / DELETE | /saved-jobs, /saved-jobs/:jobId | job seeker | saving twice never duplicates |
| GET | /notifications, /notifications/unread-count | any user | |
| PUT | /notifications/:id/read, /notifications/read-all | any user | only your own |

`GET /jobs/:id` now also returns `viewer: {applied, saved}` for logged-in job seekers. Deleting a job also deletes its applications and bookmarks. `matchScore`, `matchingSkills`, `missingSkills` are filled by the ML service from Phase 8 (see below). Email on application events arrives in Phase 12; in-app notifications work now.

Verify Phase 3 and 4 (needs `npm install` first):
```bash
cd backend && npm run typecheck && npm test      # auth + jobs + applications tests
cd frontend && npm run typecheck
```
Then register as a recruiter, create a company, post a job, and open it from /jobs as a logged-out visitor.

## Phase 5: resume upload
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | /resumes | job seeker | multipart, field `resume`; PDF only, max `MAX_RESUME_MB` (default 5), max 15 pages; 20 uploads/hour |
| GET | /resumes/mine | job seeker | primary first; also returns the per-user `limit` (5) |
| GET | /resumes/:id/file | owner, admin, or a recruiter who received an application carrying it | streams the PDF; everyone else gets 404 |
| PATCH | /resumes/:id/primary | owner | exactly one primary per user |
| DELETE | /resumes/:id | owner | deletes the file; applications already sent stay valid but lose the attachment |

`POST /applications` now accepts an optional `resumeId` (must be yours) and otherwise attaches your primary resume. Applying with no resume is still allowed. Recruiters see the attached resume on `/recruiter/applications/:id` and open it through the authenticated endpoint.

How uploads are handled:
- The file's real bytes are checked (`%PDF-` header), not just its name or MIME type, then the PDF is opened to count pages and words. Corrupt, password-protected, over-long and oversize files are rejected with a readable message.
- Files are saved under `UPLOAD_DIR` (default `backend/uploads/`, git-ignored) with a server-generated name, never the client's filename, and are never served as static files.
- Re-uploading the identical file is rejected, and each user can keep 5 resumes.
- **Raw resume text is not stored.** The database keeps only page count, word count and a `hasText` flag (false for scanned/image-only PDFs, which the UI warns about). In Phase 6 the Python service reads the stored PDF itself to extract skills and text.
- Cloudinary variables are reserved but unused: resumes contain personal data, so local storage behind authentication is the default. Uploads on local disk do not survive on ephemeral hosts (e.g. Render free tier); use a persistent disk or add an object-storage adapter in `services/fileStorage.ts` before deploying.

Verify Phase 5:
```bash
cd backend && npm install && npm run typecheck && npm test
cd frontend && npm install && npm run typecheck
```
Then log in as a job seeker, open `/dashboard/resume`, upload a text-based PDF, apply to a job, and open that application as the recruiter.

Testing note: `tests/resumes.test.ts` (14 tests) and the earlier suites need MongoDB. Two older tests (profile update, and job search by `skills`) fail on FerretDB only because it does not implement `findAndModify` projections or `$all` with regexes; real MongoDB supports both. The "one primary resume per user" partial unique index is likewise skipped by FerretDB, so only real MongoDB exercises that database-level guarantee.

## Phase 6: Python ML service (skills + resume analyzer)
The ML service lives in `ml/` (FastAPI). Node calls it over HTTP; React never talks to it.

**Run it**
```bash
cd ml
python -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                                   # optional: set ML_SERVICE_TOKEN (same value as in backend/.env)
uvicorn main:app --port 8000 --reload                  # docs at http://localhost:8000/docs
```
`GET http://localhost:5000/api/health` now shows `mlService: up`. Stop the ML service and the portal keeps working; AI buttons show "AI service temporarily unavailable."

**ML endpoints** (all JSON except the PDF upload; `X-Service-Token` required when `ML_SERVICE_TOKEN` is set, except `/ml/health`)

| Method | Path | Notes |
|---|---|---|
| GET | /ml/health | status, version, number of skills loaded, trained models (none until Phase 7) |
| GET | /ml/skills | the skill database (name + category) |
| POST | /ml/extract-skills | `{text, extra_skills?}` -> `{skills:[{name,category,mentions}], skills_by_category}`; `extra_skills` adds portal-managed skills per request |
| POST | /ml/analyze-resume | multipart `file` (PDF) or form `text` -> contact, skills, education, experience, projects, certifications, keywords, score (overall + 6 categories), strengths, weaknesses, suggestions |

No placeholder endpoints return made-up data. `/ml/classify-resume` arrived in Phase 7, `/ml/match-job` in Phase 8, `/ml/recommend-jobs` in Phase 9 and `/ml/skill-gap` in Phase 10.

**Node endpoints added** (job seeker only, owner only)

| Method | Path | Notes |
|---|---|---|
| POST | /resumes/:id/analyze | reads the stored PDF, sends it to the ML service, saves the structured result in `ResumeAnalysis` (one per resume; re-running replaces it). 503 "AI service temporarily unavailable." if the ML service is down; 400 for scanned/unreadable PDFs |
| GET | /resumes/:id/analysis | saved analysis, or `null` |

`GET /resumes/mine` also returns `analysisByResume` (score + date per resume). The frontend (`/dashboard/resume`) analyses automatically after an upload; if the ML service is down the upload still succeeds and the card shows an "Analyse with AI" retry button. "Add N new to my profile" copies detected skills into the profile.

**How the analysis works (and what it is not)**
- Skills come from `ml/datasets/skills.json` (162 skills, 13 categories, with aliases). Add your own in `ml/datasets/skills.custom.json` (same format, merged at startup) or send `extra_skills` per request. Ambiguous words such as "react", "excel", "spring" or the letter "C" only count when a related word is present in the text.
- Contact, sections, education, experience dates, projects and certifications are found with rules over the PDF text (pdfplumber). This works on single-column, text-based resumes; multi-column or heavily designed layouts will parse worse, and every field can come back empty.
- The score is a **transparent rubric, not a trained model** (formulas are documented at the top of `ml/services/resume_analyzer.py`; weights are in `ml/datasets/scoring_config.json`). It is a resume-quality checklist, not a prediction of hiring outcomes, and it favours technical resumes (projects and quantified results carry weight). The trained models start in Phase 7.
- NLTK/spaCy are not used in Phase 6: nothing here needed them. Phase 7 uses scikit-learn's tokenizer/stop-words for TF-IDF.
- Resume text is never stored or logged: the ML service is stateless, and Node saves only the structured result.

**Tests**
```bash
# ML service (unit tests need only the standard library + pdfplumber/reportlab; API tests need requirements-dev.txt)
cd ml && pip install -r requirements-dev.txt && python -m unittest discover -s tests -t . -v
# Node (needs MongoDB; the ML service is faked, so it does not need to run)
cd backend && npm test
```
Verify the real Node -> Python path by hand: start MongoDB, the ML service and the backend, log in as a job seeker, upload a text-based PDF at `/dashboard/resume`, and the score appears.

**Verification status for this phase (be aware before you rely on it)**
- ML core (skill extraction, parser, analyzer, PDF reading incl. encrypted/corrupt/too-long PDFs): 33 unit tests run and passed.
- The FastAPI layer (`ml/main.py`, `tests/test_api.py`) and the Node/React changes were written without FastAPI, httpx, or the npm packages installed, so they were only syntax-checked, not run. Run the commands above once; fix anything they report.

## Phase 7: Resume category classifier (TF-IDF + Logistic Regression)
Predicts one of 10 categories (Web Developer, Python Developer, Data Analyst, Data Scientist, ML Engineer, Software Developer, UI/UX Designer, Digital Marketing, Accountant, HR) from resume text. It runs as part of every resume analysis and is shown on `/dashboard/resume` with its confidence, the top 3 candidates and the terms that drove the prediction.

**Train, evaluate, run**
```bash
cd ml && source .venv/bin/activate
pip install -r requirements.txt             # now also installs scikit-learn, pandas, numpy, joblib
python train.py                             # ~20 seconds; writes ml/models/*.pkl and evaluation/metrics.json
python evaluate.py --write                  # accuracy, precision, recall, F1, confusion matrix -> evaluation/report.md
uvicorn main:app --port 8000 --reload       # the service loads the models once at startup
```
The trained models are not included in the download (they are pickles tied to your scikit-learn version): run `python train.py` once. Until then the ML service still runs and resume analysis works, just without a category.

**What `train.py` does:** load CSV -> clean text (strip emails, links, numbers) and append one `skill_<name>` token per skill found by the Phase 6 skill database -> stratified 80/20 split -> choose the regularisation strength C by 5-fold cross-validation on the training part only -> fit TF-IDF (1-2 grams) + Logistic Regression -> evaluate on the untouched test split and the separate holdout set -> save `resume_classifier.pkl`, `tfidf_vectorizer.pkl`, metadata with SHA-256 checksums. The saved model is exactly the evaluated one. The service refuses to load a model file whose checksum does not match.

**New endpoint:** `POST /ml/classify-resume` with `{"text": "..."}` returns `{predicted, confidence, low_confidence, top[], evidence[], model_version}` (503 if the model is not trained, 422 for fewer than 30 words). `/ml/analyze-resume` now also returns `category` (null when the model is unavailable). Node stores it on `ResumeAnalysis.category`; if a later re-analysis comes back without a category, the old one is removed.

**Measured results (this build's run; re-run `python evaluate.py` to reproduce):**

| Set | Resumes | Accuracy | Macro precision / recall / F1 |
|---|---|---|---|
| Test split of `resumes.csv` | 260 | 1.000 | 1.000 / 1.000 / 1.000 |
| `resumes_holdout.csv` (unseen sentences, more role mixing) | 400 | 0.905 | 0.907 / 0.905 / 0.904 |

Most frequent holdout mistakes: Data Scientist -> ML Engineer (4), Web Developer -> Python Developer (4), Data Analyst -> Accountant (3), Data Scientist -> Data Analyst (3). Weakest categories by F1: Python Developer (0.81), Web Developer and Data Scientist (0.86). Confidence is informative but not perfect: on the holdout, the average top probability was 0.73 when the prediction was right and 0.50 when it was wrong. Full per-category tables and confusion matrices: `ml/evaluation/report.md`.

**How much to trust this: not much yet.**
- **The data is synthetic** (`ml/datasets/build_dataset.py`), generated from hand-written skill lists and sentence templates. The 100% test score only shows the model learned the generator's patterns; the 90.5% holdout score is more informative but is also synthetic. Neither predicts accuracy on real resumes. See `ml/datasets/README.md` for how the data was built and how to train on real, labelled resumes.
- The design of the holdout was changed after a first run scored 100% on both sets (a sign the data was too easy). It was not used to choose model settings.
- The best C sits at the edge of the search grid because cross-validation cannot separate the settings on this easy data (train.py prints a warning). Treat C as a default and re-check on real data.
- Only a handful of resumes outside the generator were checked by hand: an HR resume (HR, 0.89), a Java fresher (Software Developer, 0.51), a mixed backend/data resume (Web Developer, 0.37, flagged "low confidence") and a mechanical engineer (not a known category; Software Developer, 0.34, flagged "low confidence"). That is anecdote, not evaluation.
- The model must always choose one of the 10 categories. It has no "Other" class, so unusual resumes get a forced guess; the low-confidence flag (top probability under 0.45, or under 0.15 ahead of the runner-up) is the only safeguard.
- A resume spanning several roles will get a spread-out probability list. That is expected behaviour.

**Tests added:** `ml/tests/test_classifier.py` (14 tests: metrics checked against a hand-computed example, deterministic dataset generation, train/holdout overlap check, loader validation, text preparation, model load/predict/tamper/missing-file behaviour) plus classifier cases in `test_api.py` (those need `requirements-dev.txt` and were not run here) and a category round-trip in `backend/tests/analysis.test.ts` (not run here).

## Phase 8: Job matching (TF-IDF + cosine similarity + skill matching)
For one candidate and one job the ML service returns a 0-100 match score, matching and missing skills, per-component scores and short explanations. Nothing is hardcoded: change the resume, profile or job and the score changes.

**How the score is built** (`ml/services/job_matcher.py`, settings in `ml/datasets/match_config.json`)

| Component | Default weight | What it measures |
|---|---|---|
| text | 0.35 | TF-IDF vectors of candidate text and job text, cosine similarity, rescaled (raw cosine of two real documents is small; 0.35 counts as a full score) |
| skills | 0.35 | share of the job's skills the candidate has. Skills the recruiter listed count fully; skills only mentioned in the description count half. Names are normalised through the skill database ("nodejs" = "Node.js") |
| experience | 0.10 | candidate years vs job minimum years or level, smoothed so 0 vs 1 year is not a cliff |
| education | 0.10 | highest level vs required level; being over-qualified is never penalised |
| preferences | 0.10 | the location and job types the candidate asked for vs the job; remote jobs match any location |

The brief's example split (40/40/10/10) is `text 0.4, skills 0.4, experience 0.1, education 0.1, preferences 0`: edit the JSON, or send `weights` with a request. A component the data cannot support (no education on file, no preferences set, a job listing no known skills) is **left out and the other weights are re-normalised**, never counted as a mismatch. Experience and education that a job does not require count as fully met, so even an unrelated job scores roughly 20 from those free components alone; the verdict labels (70 Strong candidate, 50 Good fit, 30 Partial fit) are set with that in mind.

**Train, run, evaluate** (the TF-IDF term weights are fitted by the same command as the classifier)
```bash
cd ml && python train.py                    # now also writes models/job_match_model.pkl + job_match_meta.json (checksum-verified at load)
python evaluate.py --matching --write       # ranking sanity check -> evaluation/match_report.md
python -m unittest discover -s tests -t .   # 127 tests in this build (Phase 10 added skill gap tests)
```
`python train.py --skip-matcher` trains only the classifier. If the matcher is not trained, `/ml/match-job` answers 503 and the rest of the service keeps working.

**ML endpoint:** `POST /ml/match-job` `{resume_text, job_description, job_title?, job_requirements?, user_skills[], job_skills[], user_experience_years?, job_min_years?, job_experience_level?, user_education_level?, job_education_level?, user_location?, user_preferred_locations[], user_preferred_job_types[], job_location?, job_is_remote?, job_type?, weights?}` returns `{match_score, verdict, text_similarity, matching_skills, missing_skills, missing_skill_details[{name,category,priority}], experience_match, education_match, components, explanations, model_version}`. Needs resume text or at least one skill (422 otherwise).

**Node endpoints**

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | /jobs/:id/match | job seeker | `?resumeId=` optional (must be yours; default primary). Live "Your match" for a published job. 503 "AI service temporarily unavailable." if the ML service is down; 400 `NO_CANDIDATE_DATA` if the candidate has no skills or text yet |
| POST | /applications | job seeker | now also scores the application. If the ML service is down, slow (`ML_MATCH_TIMEOUT_MS`, default 8 s) or there is nothing to score, the application is still saved, without a score |
| GET | /applications/received | recruiter/admin | new `?sort=match` (best match first, unscored last) |
| POST | /applications/:id/rescore | owning recruiter/admin | recalculates with the candidate's current profile. Applicants cannot re-score themselves, so editing a profile after applying cannot raise the score a recruiter sees |

**UI:** job page "Your match" card (score ring, verdict, matching and missing skills, experience/education labels, "How this was calculated"; follows the resume picked in the apply box), score badges on both application lists, "Best AI match first" sort, and an AI match section with re-score on `/recruiter/applications/:id`.

**What the match is based on, and its limits**
- **Raw resume text is not stored** (Phase 5), so the text similarity uses a profile text rebuilt from the profile (headline, bio, skills, education, experience) and the saved resume analysis (skills, projects, certifications, experience lines). It summarises the resume; it is not the resume. Skills and years use the same sources. Without an analysed resume only the profile counts, and the card says so.
- The TF-IDF term weights are the only learned part and are fitted on the bundled **synthetic** resumes (add real documents: put job posts in `ml/datasets/job_descriptions.csv`, column `text`, and re-run `python train.py`).
- **There are no "good match / bad match" labels, so match quality cannot be measured like the classifier's accuracy and no accuracy is claimed.** `evaluate.py --matching` only asks whether, for a synthetic resume of a known category, the generated job of the same category ranks first. Measured in this build (400 synthetic holdout resumes x 10 generated jobs; random guessing is 10%): text similarity only 83.2%, skill match only 73.8%, text 50% + skills 50% 81.0%. On this data text alone ranks slightly better than the combination; the combination is kept because its skill lists explain the score. Neighbouring roles overlap, the data is synthetic, and none of this says the scores agree with real recruiters.
- Skills are matched by name through the skill database. Related skills get no partial credit (Flask does not count towards Django) and a skill outside the database matches only by exact text.
- Degree text is mapped to a level by keyword (BCA, B.Tech, MBA, ...); school certificates and unknown names are ignored, which leaves education out of the score.

**Tests added:** `ml/tests/test_job_matcher.py` (25 tests: skills, weights, experience, education, preferences, tamper/missing-model handling, config validation), matcher cases in `ml/tests/test_api.py` (need `requirements-dev.txt`), and `backend/tests/matching.test.ts` (live match, payload sent to the ML service, apply with and without a score, ML down, bad ML answers, access rules, sorting, re-score).

**Verification status for this phase (be aware before you rely on it)**
- ML core: all 89 ML unit tests passed here (17 skipped because FastAPI/httpx were not installed). `python train.py` and `python evaluate.py --matching` were run and their numbers are the ones above.
- **Not run here:** the FastAPI layer (`main.py` match endpoint, `tests/test_api.py` cases), the Node backend (`npm run typecheck`, `npm test` including `matching.test.ts`) and the React changes, because FastAPI, MongoDB and the npm packages were not available. They were only syntax-checked. The pure Node helpers (`backend/src/utils/candidateProfile.ts`: degree to level, years from dated jobs, payload building) were run with tsx and passed my checks. Run the commands above plus `cd backend && npm install && npm run typecheck && npm test` and `cd frontend && npm run typecheck`, and fix anything they report.

## Phase 9: Job recommendations (content-based filtering)
Ranks the live jobs in the database for the logged-in job seeker. The ranking is computed on every request from the candidate's current profile and analysed resume, so it changes when they do. Nothing is hardcoded.

**How it works.** Node picks the pool (the newest 300 published, unblocked, unexpired jobs; jobs already applied to are left out) and sends it with the candidate to `POST /ml/recommend-jobs`. The ML service scores every job with the Phase 8 engine (TF-IDF cosine similarity, skills, experience, education, location/job type) plus a **category** feature: the resume classifier's top categories against the job's category (the top category scores 100, a runner-up scales by its probability, "Other" jobs are skipped). The weights are `recommend_weights` in `ml/datasets/match_config.json` (text 0.30, skills 0.30, experience 0.08, education 0.07, preferences 0.10, category 0.15). Plain matching (`/ml/match-job`) keeps category at weight 0, so Phase 8 scores are unchanged. Ties are broken by more matching skills, then by the newer job.

The ML service is stateless: it never reads the database, so it can only rank the jobs Node sends. `AIRecommendation` (one document per user) stores the latest unfiltered list, used as a fallback and later for admin analytics.

**Endpoints**

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | /ml/recommend-jobs | service token | `{resume_text, user_skills[], user_experience_years?, user_education_level?, user_location?, user_preferred_locations[], user_preferred_job_types[], user_categories[{label,probability}], jobs[{id, job_title, job_description, job_skills[], job_category, ...}], top_k (1-50), min_score}` returns `{recommendations[{job_id, rank, match_score, verdict, matching_skills, missing_skills, missing_skill_details, components, reasons}], jobs_considered, weights_used, model_version}`. At most 300 jobs, unique ids; 422 if nothing is known about the candidate; 503 if the matcher is not trained |
| GET | /api/recommendations | job seeker | `?limit=10&type=&minScore=0&resumeId=`. Returns jobs with `matchScore`, `verdict`, matching/missing skills, `reasons` and `saved`. 400 `NO_CANDIDATE_DATA` when there is nothing to go on. If the ML service is down it returns your last stored list with `stale: true` and the message "AI service temporarily unavailable. Showing your last recommendations."; with no stored list it answers 503 "AI service temporarily unavailable." |

A `recommended_job` notification is created when a refresh brings in a new job scoring 70 or more that was not in the previous stored list (at most one per refresh, never on the first list). The UI is `/dashboard/recommendations` (type filter, refresh, score, matching and missing skills, stale and unavailable states).

**Measured (see `ml/evaluation/match_report.md`, regenerate with `python evaluate.py --matching --write`):** same 400 synthetic holdout resumes x 10 generated jobs as Phase 8. Same-category job ranked first: 87.0% with the recommender weights, against 81.0% for text + skills alone. **This gain is partly circular**: the category feature uses the classifier's prediction of the resume's category and the check asks whether the job of that same category ranks first, so it mostly reflects the classifier's own holdout accuracy (about 90%, also synthetic). It does not show that the category feature helps on real jobs.

**Limits**
- Content-based only: it uses what the candidate and the jobs say. It does not learn from clicks, saves or applications. The structure (pool, candidate, ranker) is ready for collaborative filtering later, but nothing of that is implemented.
- Only the newest 300 open jobs are ranked per request (the response says when the pool was truncated); a very large board would need pre-filtering or a stored index.
- All Phase 8 limits apply (profile text instead of raw resume text, synthetic term weights, no partial credit for related skills, no real match labels).

**Tests added:** 9 matcher/recommender tests in `ml/tests/test_job_matcher.py` (category scoring, ranking changes with the candidate, top_k, min_score, determinism), 2 API tests in `ml/tests/test_api.py` (need `requirements-dev.txt`), and `backend/tests/recommendations.test.ts` (ranking, pool rules, filters, validation, stale fallback, ML down, garbled answer, notification).

**Verification status:** when Phase 9 was written, only the ML core (98 tests) could be run. The FastAPI layer, the Node backend and the React page were verified later, in Phase 10 (see "Phase 10: Verification status").

## Phase 10: Skill gap analysis and the AI Career Assistant
"Skills you are missing": the candidate's skills against what open jobs ask for, what to learn first, and a dashboard summary. Rule based (no trained model), computed on every request from the candidate and the live jobs, so it changes when either changes. Nothing is hardcoded.

**How the gap is computed** (`ml/services/skill_gap.py`)
- *Demand*: for each skill, the share of the compared jobs that want it. A skill the recruiter listed counts 1, a skill only mentioned in the job text counts `inferred_skill_weight` (0.5, read from `match_config.json`, so the gap and the Phase 8 match score agree). With one job, a listed skill has demand 1.
- *Have / missing*: a wanted skill is "have" when the candidate lists it in the profile or resume (names are normalised through the skill database, so `nodejs` equals `Node.js`), otherwise "missing". *Coverage* is the weighted share of the demand already covered; for one job it equals the skills part of the match score.
- *Priority*: one job: **high** = listed by the recruiter, **medium** = only mentioned in the text. Several jobs: **high** = listed in at least 50% of them, **medium** = demand of at least 0.2, otherwise **low** (`datasets/skill_gap_config.json`).
- *Learning path* (`recommended_to_learn`): missing skills by priority, then demand, with prerequisites from `datasets/skill_paths.json` placed **before** the skill that needs them (Docker needs Linux, Django needs Python). A prerequisite nobody asked for is still listed, marked `is_prerequisite`, and takes the priority of what it unlocks. A skill goes into the path together with its prerequisites or not at all, so a cut list never shows a prerequisite without its skill. The default length is 8.
- Also returned: per-category coverage, a per-job view (which job you are closest to and what it still lacks), and `builds_on` (skills you already have that a missing skill builds on).

**Endpoints**

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | /ml/skill-gap | service token | `{user_skills[], resume_text?, jobs[{id?, job_title, job_description, job_requirements, job_skills[]}] (1-300, unique ids, each with some content), max_recommendations (1-30)}` returns `{target_jobs, coverage (0-100 or null), have, missing, recommended_to_learn, categories, per_job, summary, model_version}`. A candidate with no skills is allowed (everything is missing). Needs no trained model |
| GET | /api/skill-gap | job seeker | `?jobId=` one job, `?category=` the newest 100 open jobs of a category, or neither: your top 5 recommended jobs (jobs you applied to are left out). `&resumeId=` picks a resume. 400 `NO_CANDIDATE_DATA` only for the default target; a beginner can still ask what a given job or category needs. 404 for drafts, blocked jobs and other people's resumes. 503 "AI service temporarily unavailable." / 502 for a garbled answer |
| GET | /api/career-assistant | job seeker | Resume score, strengths and weaknesses, predicted career, career paths (with the real number of open jobs per category), best job with its match, missing and recommended skills. The resume parts come from the saved analysis, so they still work when the ML service is down; the live parts fall back to your last stored recommendations (`ai.stale: true`) or are left out with `ai.message`. 400 `NO_CANDIDATE_DATA` when there is nothing to go on |

UI: `/dashboard/skill-gap` (target picker, coverage, learning order, missing skills with priority, skills you have, gap per category, closest jobs; a "See what to learn for this job" link on a job page) and an **AI Career Assistant** card on `/dashboard`.

**Limits**
- It reports what the compared jobs ask for, not what the labour market needs. With few open jobs, one unusual job shifts the demand.
- Only skills in the skill database are recognised from text; a skill a recruiter typed that the database does not know is compared by exact name (case-insensitive) and has category "Other".
- `skill_paths.json` is a small hand-written list (about 65 entries), not learned from data, and "prerequisite" means "usually learned first", not "required". Edit it freely (a test checks that every name exists in the skill database and that there are no cycles).
- It does not know how hard or long a skill is, and does not link to courses.
- No gap history is stored. Admin analytics for "most frequently missing skills" (Phase 11) can be built from the missing skills already stored on applications and in `AIRecommendation`.
- Career-path job counts include every open job of that category, even ones of companies blocked since.

**Tests added:** `ml/tests/test_skill_gap.py` (25: coverage, priority, prerequisites ordering and cutting, config validation, cycle rejection, determinism), 4 API tests in `ml/tests/test_api.py`, `backend/tests/skillgap.test.ts` (13) and `backend/tests/careerAssistant.test.ts` (7), with the ML service replaced by fakes that compute their answers from the request.

## AI Mock Interview
Candidates can start text-only practice sessions by selecting a job title, experience level, interview type (HR, technical, or behavioral), and difficulty. The existing OpenAI integration generates five questions and evaluates each submitted answer against four visible 1–5 rubrics: relevance, completeness, clarity, and structure. Sessions and answer feedback are stored privately and are only returned to their owner. The dashboard includes prior sessions and compares a completed session with the previous completed session using the same role, experience level, interview type, and difficulty; AI ratings can vary and are a practice guide, not a calibrated progress measure.

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | /api/mock-interviews | job seeker | `{roleTitle, experienceLevel, interviewType, difficulty}`; creates a session after AI question generation succeeds; 5 requests per IP per 10 minutes |
| GET | /api/mock-interviews?limit=20 | job seeker | Own session summaries only; limit 1–50; answer text is omitted |
| GET | /api/mock-interviews/:id | owner | Session questions, answers, rubric feedback and examples; foreign IDs return 404 |
| POST | /api/mock-interviews/:id/answer | owner | `{questionId, answer}`; evaluates one answer and saves feedback; 30 requests per IP per 10 minutes |

The feature uses the backend-only `OPENAI_API_KEY` and `OPENAI_MODEL` settings already documented in `backend/.env.example`. Without a key, session creation and answer evaluation return a readable unavailable response; no incomplete session is created and failed answer evaluations can be retried. Answers are evaluated as text only: the model must not assess personality, honesty, protected traits, or hiring probability. Example answers are explicitly illustrative and should use the candidate's own real experience. Voice input is not enabled.

**Phase 10: Verification status.** Run in one environment (Node, Python and FerretDB on SQLite, no real MongoDB):
- ML: `python -m unittest discover -s tests -t .` 127 tests, all passed, none skipped (the FastAPI layer ran for the first time here).
- Backend: `npm run typecheck` clean; `npm test` 106 of 107 passed. The failing test (`job search ... filters by keyword, location, skills`) is the FerretDB `$all`-with-regex gap already described under "Verify Phase 5"; it should pass on real MongoDB but that was **not** confirmed here.
- Frontend: `npm run typecheck` and `npm run build` clean. The pages were **not** opened in a browser; there are no frontend tests.
- End to end: the real ML service, the real backend and the database were run together and `/api/skill-gap` (job, category, default, beginner) and `/api/career-assistant` returned plausible, data-driven answers. The Career Assistant's resume part (score, predicted career) was covered by the backend test with a stored analysis, not by a real PDF upload in that run.

**Fixes to earlier phases found while running everything for the first time**
- `ml/tests/test_api.py`: a Phase 8 test expected only the 3 listed skills as matching; "REST APIs" in the job text also counts as inferred, which is the documented rule. The test was corrected, not the engine.
- `backend/src/models/Application.ts`: `_id: false` was inside the schema definition (a TypeScript error); it is now a schema option.
- `backend/src/controllers/user.controller.ts`: `updateMe` uses `updateOne` + `findById` instead of `findByIdAndUpdate`, same result, but it also works on emulators without `findAndModify` projections.
- The job pool and ranking code of Phase 9 moved from `recommendation.controller.ts` to `services/jobPool.ts` so the skill gap and the Career Assistant share it (the 10 recommendation tests still pass).

## Phase 11: Admin panel, analytics, AI/ML analytics
All admin endpoints live under `/api/admin` and require a valid token **and** the `admin` role (everyone else gets 401/403). Admins can't self-register; create one with `npm run create-admin`. Log in at `/login` (the same page as everyone else; admins land on the admin panel).

| Method | Path | Notes |
|---|---|---|
| GET | /admin/overview | totals, system status (API, MongoDB, ML service with version/models), unread messages, 8 latest activity entries |
| GET | /admin/analytics?days=7..180 | totals, daily trends, distributions, skill statistics, AI/ML statistics (see below) |
| GET / PATCH | /admin/users, /admin/users/:id/block | search, role/blocked filters; block/unblock. Blocking takes effect on the next request. You can't block yourself or another admin. Blocking a recruiter also blocks their company (their jobs disappear from search); unblocking restores it |
| GET / PATCH | /admin/companies, /admin/companies/:id | `{isBlocked?, isVerified?}` |
| GET | /admin/jobs, /admin/internships | filters: `q, status, blocked, category, type` |
| PATCH | /admin/jobs/:id/moderation | `{isBlocked}`; works for internships too. A blocked job is hidden and the recruiter can't republish it |
| GET | /admin/applications | `q` (applicant or job title), `status, jobId, scored, sort=match` |
| GET/POST/PUT/DELETE | /admin/skills, /admin/skills/:id | skill catalogue; names are unique ignoring capitalisation (409) |
| GET | /admin/skills/export | the active catalogue in `ml/datasets/skills.custom.json` format |
| GET / PATCH / DELETE | /admin/messages, /admin/messages/:id | status `new, read, resolved` |
| GET | /admin/activity | filters `action, actor, q` |
| POST | /contact | public form (5 per hour per client); a logged-in sender is linked to the message |

Existing endpoints reused by the admin UI: `DELETE /jobs/:id` (admins may delete any job and its applications) and `PATCH /applications/:id/status` (admins may change any status; the applicant is notified).

**Activity log** (`ActivityLog`, append-only): registration, login, logout, password change/reset, company, job, application, resume upload/analysis, moderation, skill and message actions. Each entry stores the actor's name and role, a short description and the target. It never stores IP addresses, passwords, tokens or resume text. A failed log write is logged to the console and never fails the request. There is no automatic expiry yet; add a retention job before running at scale.

**Analytics (all computed from the database per request, nothing cached or seeded)**
- Totals: users by role, companies, jobs, internships, live listings, applications, resumes. Averages are `null` (shown as "-") when nothing has been scored, never 0. The average match score uses only applications the ML service scored.
- Trends: users, jobs and applications per UTC day, zero-filled.
- Distributions: application statuses, live jobs by category and type, users by role.
- Skills: most demanded (live jobs), most common (analysed resumes), most frequently missing (stored application gaps; stored recommendation lists, counted once per user), and skills in use that are missing from the catalogue (one-click add). Reads at most 20,000 records per collection and says so when capped.
- AI/ML: resume score average/range/distribution, predicted resume categories (and how many were low confidence), application match average/range/distribution, top recommended jobs (from each user's latest stored list), ML service status. These describe what the models said, not what recruiters decided.

**Skill catalogue and ML skill database.** `npm run seed-skills` (in `backend/`) loads `ml/datasets/skills.json` into the admin catalogue (idempotent; keeps admin edits). Active catalogue skills are sent with each resume analysis and merged for that request, so admin changes take effect immediately without an ML service restart. "Export for ML" downloads the active catalogue as `skills.custom.json` for a separate or offline ML service; that file must be installed and the service restarted manually.

**UI** (`/admin/*`): dashboard, users, companies, jobs, internships, applications, skills, analytics, activity, messages, settings (password change and system status), plus the public `/contact` page. Charts are dependency-free SVG/HTML components in `frontend/src/components/charts.tsx`; filters are debounced, lists keep the previous page visible while loading, destructive actions use confirmation dialogs.

**Not included / limits**
- No user deletion (blocking is reversible and keeps audit history). Admin roles can't be changed in the UI.
- The brief's `JobCategory` model is not created: job categories are a fixed list shared with the resume classifier, so an editable collection would not change what the models predict.
- Admin search is by regex on name/email/title, fine for thousands of rows; add text indexes for much larger data.
- Skill statistics read documents into memory (capped, see above).
- Seed data for the whole portal (demo users, jobs, applications) is not part of this phase.

**Tests added:** `backend/tests/admin.test.ts` (authorization of every admin route, block/unblock and immediate lock-out, recruiter-block cascade, company and job moderation, application filters, skill CRUD and export, contact form validation and triage, activity log content and failure tolerance, and each analytics figure checked against hand-computed values, including the "no data" and "ML service down" cases).

**Phase 11: Verification status (read before relying on it).** Written with no network, MongoDB, npm packages or FastAPI available. What was checked: the backend and tests were compiled with TypeScript against stubbed library types (this catches wrong local imports, names and properties, not library misuse); the frontend likewise (no unused variables or bad local imports; React and Tailwind output not rendered). What was NOT run: `npm test`, `npm run typecheck`, `npm run build`, the pages in a browser. Please run:
```bash
cd backend && npm install && npm run typecheck && npm test   # expect admin.test.ts to pass; fix anything reported
cd frontend && npm install && npm run typecheck && npm run build
cd backend && npm run seed-skills && npm run create-admin -- "Admin" admin@example.com 'StrongPass1'
```
Aggregations use only `$match/$group/$sort/$limit/$unwind/$dateToString` and plain `countDocuments` (no `$bucket`), to also work on MongoDB-compatible emulators, but that was not exercised here.

## Phase 12: email, security, seed data, production polish

**Email (Nodemailer + Gmail SMTP).** Configure `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USER`, `SMTP_PASSWORD` (a Google App Password, never your Google account password), and `SMTP_FROM=JobBridge <your-gmail@gmail.com>` in `backend/.env`. Port 587 requires STARTTLS; port 465 uses implicit TLS. With SMTP disabled, registration still creates a pending account without a session and the UI shows the resend option; the server reports that delivery is unavailable. Verification tokens are cryptographically random, stored as SHA-256 hashes only, expire after 24 hours and are consumed atomically. The email link carries its token in the URL fragment; the frontend removes it from browser history and sends it in the API request body. Verification/resend pages do not load third-party resources and the app sets `Referrer-Policy: no-referrer`. Resend uses an account cooldown (one per minute) and an IP limiter (5 per 15 minutes). Resend replies do not disclose whether an account exists. Existing application/status/password-reset emails continue through the same escaped HTML + plain-text mailer.

**Email verification rollout.** New password registrations require verification. Google/GitHub sign-in remains available only after their verified-email claims have been checked. Admin accounts are exempt from email verification and do not need an `emailVerified` flag. Existing ordinary users can request a verification email from login. No migration runs automatically.

**Security checklist (what exists and where)**

| Area | Implementation |
|---|---|
| Passwords | bcrypt (12 rounds); reset tokens stored as SHA-256 hashes, one hour, single use; password change/reset signs out other sessions (`tokenVersion`) |
| Sessions | JWT HS256 only (algorithm pinned, `none` rejected), 7 days, checked against the database on every request so blocking is immediate |
| Authorization | `authenticate` + `authorize(role)`; owners-only access to resumes and applications (404, not 403, for other people's records); every `/api/admin` route is admin-only |
| Input | zod validation on bodies and queries; `express-mongo-sanitize` removes `$` operators; 1 MB JSON limit (413) and malformed JSON returns 400, not 500 |
| Files | PDF only: MIME, extension and `%PDF-` signature checked, size and page limits, server-generated names, never served statically |
| Headers / CORS | Helmet defaults, `x-powered-by` removed, CORS limited to `CLIENT_URL`, `Cache-Control: no-store` on auth, admin, resume, notification and AI routes |
| Abuse | global rate limit (`RATE_LIMIT_MAX`, default 600 per IP per 15 min), stricter limits on auth, match, upload and contact endpoints; `TRUST_PROXY` makes them use real client IPs behind a proxy |
| Errors | one central handler; stack details only outside production |
| Secrets | read from environment only; `.env` is git-ignored; in production the API refuses to start if `JWT_SECRET` still looks like the example; nothing secret reaches the frontend |

Not done (be aware): no CSRF protection is needed because the API uses bearer tokens, but the token lives in `localStorage` (readable by any XSS), so keep dependencies updated; no account lockout or CAPTCHA beyond rate limits; no 2FA; no automatic dependency or vulnerability scanning; no penetration test.

**Demo data**
```bash
cd backend
npm run seed              # refuses if users already exist; add -- --reset to wipe users, companies, jobs, applications, notifications first
```
Creates 1 admin, 5 recruiters (the data model allows one company per recruiter, so 5 companies need 5 recruiter accounts rather than the brief's 3), 10 job seekers, 5 companies, 20 jobs, 10 internships, the skill catalogue (162 skills from the ML database, not just 30), about 20 applications in assorted statuses, notifications, saved jobs and one contact message. **No AI scores, resumes or analyses are fabricated**: applications start unscored. To see real scores, run the ML service, log in as a job seeker, upload a text PDF resume, apply to a job, then as the recruiter press "Re-score". Refuses to run when `NODE_ENV=production`.

| Role | Email | Password |
|---|---|---|
| Admin (log in at `/login`) | admin@jobbridge.demo | Demo@123 |
| Recruiters | recruiter1@jobbridge.demo ... recruiter5@jobbridge.demo | Demo@123 |
| Job seekers | seeker1@jobbridge.demo ... seeker10@jobbridge.demo | Demo@123 |

These are demo credentials for local use only. Never seed them on a public server.

**Production polish:** the admin area is code-split (loaded only for admins), a React error boundary prevents blank screens, the About page replaces the last placeholder, tables scroll horizontally on phones, and forms, dialogs and lists use labels, `aria-live` status messages and focus-visible outlines.

## Running everything (local)
```bash
docker compose up -d                                   # MongoDB
cd ml && python -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt
python train.py && python evaluate.py --matching --write
uvicorn main:app --port 8000                           # terminal 1
cd backend && cp .env.example .env && npm install && npm run seed && npm run dev      # terminal 2 (set JWT_SECRET first)
cd frontend && cp .env.example .env && npm install && npm run dev                      # terminal 3 -> http://localhost:5173
```
Health: `GET /api/health` and `GET http://localhost:8000/ml/health`. Tests: `cd backend && npm test`, `cd ml && python -m unittest discover -s tests -t .`.

## Public HTTPS deployment (prepare, not deployed or externally tested)

A suitable split for this monorepo is a static frontend and Node web service on Render with MongoDB Atlas. The same setup works with other static and Node hosts if they provide HTTPS, build-time frontend variables, persistent storage for uploads, and a MongoDB-compatible network connection. Render supports `0.0.0.0` port binding and SPA rewrites for React Router; Atlas requires the backend's egress address or network to be allowed. See [Render web services](https://render.com/docs/web-services), [Render static sites](https://render.com/docs/static-sites), [Render rewrites](https://render.com/docs/redirects-rewrites), [Render environment variables](https://render.com/docs/configure-environment-variables), and [Atlas IP access lists](https://www.mongodb.com/docs/atlas/security/ip-access-list/).

1. **Database:** create a MongoDB Atlas cluster and a least-privilege database user. Add the backend host's outbound IP/range or private network to Atlas Network Access, then copy the `mongodb+srv://...` connection string into the backend service's `MONGODB_URI`. Avoid an unrestricted `0.0.0.0/0` access list. Do not use the local MongoDB address from `.env.example` in production.
2. **Backend service:** create a Render Web Service with root directory `backend`, build command `npm ci && npm run build`, start command `npm start`, and health check path `/api/health`. The server binds to the host-provided `PORT` on `0.0.0.0`. Set these in the service dashboard's Environment page; do not put real values in the repo:

   | Variable | Hosting dashboard value |
   |---|---|
   | `NODE_ENV` | `production` |
   | `MONGODB_URI` | Atlas connection string including the database name |
   | `JWT_SECRET` | Newly generated random secret with at least 48 bytes |
| `CLIENT_URL` | Exact public frontend origin, e.g. `https://jobs.example.com` (no path or trailing slash). This is used by email links and exact-origin CORS. |
| `OAUTH_CALLBACK_BASE` | Public API OAuth base, e.g. `https://api.example.com/api/auth/oauth`; register its provider callback URLs if Google/GitHub login is enabled. |
   | `TRUST_PROXY` | `1` when one trusted platform proxy sits before Express |
   | `SMTP_HOST` | `smtp.gmail.com` |
   | `SMTP_PORT` | `587` (STARTTLS) |
   | `SMTP_USER` | Gmail address used for SMTP |
   | `SMTP_PASSWORD` | Gmail App Password; never the normal account password |
   | `SMTP_FROM` | Verified sender, e.g. `JobBridge <your-address@gmail.com>` |
   | `ML_SERVICE_URL` | Deployed ML service URL, if enabling the existing AI features |
   | `ML_SERVICE_TOKEN` | Secret shared with the ML service, if enabled |
   | `UPLOAD_DIR` | Absolute path on the attached persistent disk for resume uploads |

   `CLIENT_URL` may contain comma-separated exact origins if needed; the first one is used to generate email links. In production each must be a public HTTPS origin. Create the admin with `npm run create-admin` after deployment (do not run the demo seed).
3. **Resume persistence:** resume files live on local disk, not MongoDB. Attach a persistent disk to the backend and set `UPLOAD_DIR` to its mount path (for example, if the chosen mount path is `/var/data`, use `UPLOAD_DIR=/var/data`). Without this, a redeploy or instance replacement can lose uploaded resumes.
4. **ML service (for existing AI features):** optionally deploy `ml/` as its own Python web service, with `pip install -r requirements.txt` and `uvicorn main:app --host 0.0.0.0 --port $PORT`. Set `ML_SERVICE_TOKEN` to the same private secret on both services and set the backend's `ML_SERVICE_URL` to the ML service's HTTPS URL or private service URL. Keep the checked-in model files available to the service. If not deploying ML, the portal's non-AI flows can still run, but AI routes will report the ML service unavailable.
5. **Frontend static site:** create a Render Static Site with root directory `frontend`, build command `npm ci && npm run build`, and publish directory `dist`. Set `VITE_API_URL` in the static site's environment to the backend's public HTTPS API base, e.g. `https://api.example.com/api`. Set `VITE_SITE_URL` to the frontend's public HTTPS origin, e.g. `https://jobs.example.com`; this generates canonical URLs and a sitemap for the static public routes. Dynamic job/company pages receive route metadata at runtime but are not in the static sitemap. Both values are embedded at build time, so save them and rebuild/redeploy after changing them. The production build rejects missing, HTTP, localhost, and private-network API URLs, and rejects an invalid `VITE_SITE_URL` when provided. Add a rewrite rule `/*` → `/index.html` (Rewrite) so `/verify-email` and other React Router URLs load directly.
6. **Connect the final domains:** once both service URLs/custom domains are known, set backend `CLIENT_URL` to the frontend origin and frontend `VITE_API_URL` to the backend origin plus `/api`, and `VITE_SITE_URL` to the frontend origin. Redeploy the backend after changing `CLIENT_URL` and rebuild/redeploy the frontend after changing its Vite variables. CORS only allows the exact configured frontend origin in production. New verification emails then link to `https://<frontend-domain>/verify-email#token=...`; the page posts the token to `https://<backend-domain>/api/auth/verify-email`.
7. **Verify deployment:** check `https://<backend-domain>/api/health`, load the frontend through HTTPS, register a test account, and open its email on Wi-Fi and mobile data. Only call it publicly working after both real-network checks succeed. The verification fragment is removed from browser history before the API request; tokens stay hashed at rest and are not logged.

`npm ci` is supported by the checked-in backend and frontend lockfiles. Hosting services terminate HTTPS for public traffic; local HTTP/LAN `.env` values are only for development and must not be copied to production dashboards.

## Troubleshooting
- **API exits at start with "Invalid environment configuration":** `JWT_SECRET` must be 32+ characters and `MONGODB_URI` set.
- **"AI service temporarily unavailable":** start the ML service and check `ML_SERVICE_URL`/`ML_SERVICE_TOKEN` match; run `python train.py` if the health check lists no models.
- **Emails don't arrive:** check `SMTP_*`, port 465 vs 587, and the server log for "Email failed"; many providers require `SMTP_FROM` to be a verified sender.
- **Resume upload says scanned/unreadable:** use a text-based PDF (not a photo or scan).
- **CORS errors in the browser:** `CLIENT_URL` must equal the exact frontend origin (comma-separate several).
- **Tests fail with connection errors:** start MongoDB (`docker compose up -d`) or set `MONGODB_URI_TEST`.
- **A user can't log in:** an admin may have blocked them (Admin > Users).

## Known limitations (summary)
Synthetic training data for the classifier and matcher (no accuracy claim on real resumes); rule-based resume score and skill gap; content-based recommendations only; raw resume text is not stored, so matching uses a rebuilt profile text; resumes on local disk; no 2FA or opt-out for emails; no user deletion; the skill catalogue is not pushed to the ML service automatically; admin search is regex-based and skill statistics read at most 20,000 documents per collection; the activity log never expires; no end-to-end browser tests.

**Phase 12: Verification status (after a real install, seeded run, browser, security and email tests).** In a sandbox: `npm install`, `typecheck` and `vite build` pass in `backend/` and `frontend/`, and the backend builds and starts from `dist/` in production mode (a weak `JWT_SECRET` is refused). **Backend tests 153 of 153 pass** (against FerretDB/SQLite; queries avoid operators that some MongoDB-compatible servers lack). **ML tests 127 of 127 pass.** `npm run seed` runs cleanly. Headless Chromium crawled **36 pages across the public, job seeker, recruiter and admin roles with no page errors**, none of them overflow on a 390px phone, and the browser scripts in `e2e/` pass: `flow.mjs` (register, resume upload, AI analysis, match, apply, shortlist, notification), `flow2.mjs` (recruiter job create/edit/close/delete, profile, saved jobs, change password, contact form, forgot password), `flow3.mjs` (a brand-new recruiter creates a company and posts an internship, a seeker gets recommendations and skill gap from a real resume, applies, the recruiter downloads the PDF and moves the application to interview and selected, notifications, resume make-primary/delete, logout and route guards, 404 pages, search) and `admin2.mjs` (block/unblock user and recruiter, moderate job, add/edit/delete skill, verify company, messages, activity log). Also checked: every protected API route returns 401 without a token and 403 for the wrong role (55 routes), a recruiter cannot open or change another recruiter's applications or download a resume of someone who did not apply to them, upload validation, NoSQL-injection and role-escalation attempts, CORS, and behaviour with the ML service stopped (apply, search and admin keep working; AI features show "AI service temporarily unavailable."). **Email** was tested against a local SMTP server: welcome, application received, new application (recruiter), shortlisted, interview, selected, rejected and password reset all arrived. **Dependencies:** `bcrypt` 6, `nodemailer` 10 and `react-router-dom` 7; `npm audit --omit=dev` reports 0 vulnerabilities in both apps. Login rate limiting counts only failed attempts (20 per 15 min per IP); the global limit is `RATE_LIMIT_MAX` (default 600 per IP per 15 minutes, raise it when many users share one network). A resume that Node accepts but has very little text (under 30 words) is rejected by the AI service as unreadable. **Not run:** real MongoDB itself (run `cd backend && npm test` with MongoDB 6+), a real email provider (Gmail/SendGrid etc.), and real phones or browsers other than Chromium. Expected, not bugs: a new user who opens the dashboard before adding skills or a resume sees a friendly prompt, and the browser network tab shows an HTTP 400 from `/api/career-assistant`, `/api/recommendations` and `/api/skill-gap` (the code `NO_CANDIDATE_DATA`); the location filter also shows jobs marked "Remote OK" for any location; uploading the same PDF twice is rejected. Run, in order: 
```bash
cd backend && npm install && npm run typecheck && npm test      # needs real MongoDB for admin analytics tests
cd frontend && npm install && npm run typecheck && npm run build
cd backend && npm run seed
```
Also still worth doing before showing this to anyone: a manual walkthrough of the three user flows in the brief, and a real resume through the whole AI path.


## Final fixes (v5)
- **One login page** (`/login`) for job seekers, recruiters and admins; each role lands in its own area. `/admin/login` redirects there.
- **Signed-in users never see login/register/forgot-password**: they are sent to their own home until they log out (`GuestRoute`). After logout every protected page goes back to `/login`, and a deep link (for example `/admin/users`) returns there after login when the role is allowed to open it.
- **CORS**: in development any `localhost` / `127.0.0.1` origin and port is accepted (opening the site as `127.0.0.1` used to leave every page empty). The frontend calls the API on the same host as the page.
- **Rate limit**: the global per-IP limit applies in production only, so local development is never throttled.
- **Admin** has its own layout (top bar, sticky sidebar, "View site", "Log out"), aligned tables and no horizontal overflow on phones; the home page lost the developer-only "Live system check" box and got a cleaner hero.
- Browser suites in `e2e/` still pass (`RESUME=$PWD/resume.pdf RESUME2=$PWD/resume2.pdf node flow3.mjs`).

## Email verification implementation (2026-10-19)

New password registrations must verify their email before receiving a login token. The API exposes `POST /api/auth/verify-email` and `POST /api/auth/resend-verification`; verification links expire after 24 hours, resend requests have per-account cooldown and IP limits, and responses do not expose account existence. Admin accounts are exempt from verification; their creation and login do not require a verification flag. OAuth accounts with verified provider email are marked verified. SMTP uses the existing Nodemailer configuration; set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, and `CLIENT_URL` as appropriate (Gmail requires an App Password). Existing ordinary user records without `emailVerified` remain unverified and can request a verification email from login.

Verification implementation checks on 2026-10-19: backend typecheck/build and frontend typecheck/build pass; all 169 backend tests pass against the configured local Mongo-compatible test server. Production frontend build reports Vite's bundle-size advisory for the main chunk (>500 kB). Real SMTP delivery and a real MongoDB instance were not exercised in this run. Admin accounts are exempt from email verification.

## AI Resume Builder

Candidate accounts can create up to 20 named, private resume versions at `/dashboard/resume-builder`. Builder records are stored in the separate `ResumeBuilderVersion` collection; uploaded files in `/api/resumes` and their analysis records are unchanged. Version reads, edits, deletion, and print-document generation require an authenticated `job_seeker` and are scoped to the owner. The original content captured when a version is created is retained as a read-only snapshot when the editable version is updated.

The three templates use a single-column document structure. “Download PDF” generates a selectable-text PDF locally in the browser and saves it to the device; “Print / Save PDF” also remains available. There is no public resume URL and no server-side PDF upload. AI wording suggestions use the existing server-side `OPENAI_API_KEY` and `OPENAI_MODEL` settings. Only the selected summary/bullet and the optional job description are sent to the AI provider. The result is a proposal; candidates must confirm before applying it, then save the version. AI wording is not guaranteed factual, so users should verify every claim before using it.

Builder endpoints: `GET/POST /api/resume-builder`, `GET/PUT/DELETE /api/resume-builder/:id`, `GET /api/resume-builder/:id/print`, and rate-limited `POST /api/resume-builder/:id/improve`. No new environment variables or dependencies are required. Run `cd backend && npm run typecheck && npm test -- resumeBuilder` and `cd frontend && npm run typecheck && npm run build`; the integration suite needs an isolated MongoDB test database.
