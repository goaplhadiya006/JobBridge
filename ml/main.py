"""JobBridge ML service (FastAPI).

Run:  uvicorn main:app --port 8000 --reload
Docs: http://localhost:8000/docs

Stateless by design: uploaded PDFs and extracted text live only in memory for the duration of a request and are never logged or stored.
"""
import hmac
import json
import logging
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from functools import lru_cache
from typing import Annotated, Literal, Optional

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationError, model_validator

from config import ALLOWED_ORIGINS, ANALYZER_VERSION, MAX_JOB_TEXT_CHARS, MAX_PDF_MB, MAX_SKILL_LIST, MAX_TEXT_CHARS, MIN_CLASSIFY_WORDS, SERVICE_TOKEN, SERVICE_VERSION
from preprocessing.pdf_reader import PdfReadError, extract_pdf_text
from services.classifier_service import ResumeClassifier
from services.job_matcher import JobMatcher
from services.resume_analyzer import ResumeAnalyzer
from services.skill_extractor import SkillExtractor
from services.skill_gap import SkillGapAnalyzer

log = logging.getLogger("jobbridge.ml")
MAX_EXTRA_SKILLS = 500
# The Node backend flags a PDF as scanned below 50 words, but its PDF library and ours do not count words identically, so a short
# but genuine resume could land just under 50 here. 30 is the classifier's own minimum and leaves a safety margin below Node's rule.
MIN_WORDS_FOR_TEXT = 30


@lru_cache(maxsize=1)
def get_services() -> tuple[SkillExtractor, ResumeAnalyzer, ResumeClassifier]:
    extractor = SkillExtractor.from_files()
    # Trained models are loaded here, once. A missing or broken model only disables classification; everything else keeps working.
    return extractor, ResumeAnalyzer(extractor), ResumeClassifier(extractor)


@lru_cache(maxsize=1)
def get_matcher() -> JobMatcher:
    """The Phase 8 job matcher. Loads its saved TF-IDF term weights once; a missing or broken file only disables /ml/match-job."""
    return JobMatcher(get_services()[0])


@lru_cache(maxsize=1)
def get_skill_gap() -> SkillGapAnalyzer:
    """The Phase 10 skill gap engine. Rule based (no trained model), so it never depends on `python train.py`; a broken config file fails at start."""
    return SkillGapAnalyzer(get_services()[0])


@asynccontextmanager
async def lifespan(_app: FastAPI):
    startup_started = time.perf_counter()
    extractor, _, classifier = get_services()  # load once at startup so a broken skills file fails fast; never per request
    matcher = get_matcher()
    gap = get_skill_gap()  # validates skill_gap_config.json and skill_paths.json at start
    log.info("Skill gap engine ready: %d prerequisite rules", len(gap.prereqs))
    log.info("ML service ready: %d skills loaded, resume classifier %s, job matcher %s", len(extractor.skills),
             "loaded" if classifier.available else f"unavailable ({classifier.reason})", "loaded" if matcher.available else f"unavailable ({matcher.reason})")
    log.info("ML warm startup completed in %.1f ms", (time.perf_counter() - startup_started) * 1000)
    yield


app = FastAPI(title="JobBridge ML Service", version=SERVICE_VERSION, lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=ALLOWED_ORIGINS, allow_methods=["GET", "POST"], allow_headers=["*"])


@app.middleware("http")
async def log_slow_ml_requests(request: Request, call_next):
    """Record only slow/failing route metadata; never include request content or query values."""
    started = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        duration_ms = (time.perf_counter() - started) * 1000
        route = request.scope.get("route")
        route_template = getattr(route, "path", "<unmatched>")
        log.warning(json.dumps({"event": "performance.ml.request", "method": request.method, "route": route_template,
                                "status": 500, "duration_ms": round(duration_ms, 1), "failed": True}))
        raise

    duration_ms = (time.perf_counter() - started) * 1000
    if duration_ms >= 500 or response.status_code >= 500:
        route = request.scope.get("route")
        route_template = getattr(route, "path", "<unmatched>")
        log.warning(json.dumps({"event": "performance.ml.request", "method": request.method, "route": route_template,
                                "status": response.status_code, "duration_ms": round(duration_ms, 1),
                                "failed": response.status_code >= 500}))
    return response


@app.exception_handler(PdfReadError)
async def pdf_error_handler(_req: Request, exc: PdfReadError):
    status = 413 if exc.code == "too_large" else 422
    return JSONResponse(status_code=status, content={"detail": exc.message, "code": exc.code})


def require_token(x_service_token: Optional[str] = Header(default=None)) -> None:
    """When ML_SERVICE_TOKEN is set, callers (the Node API) must send the same value in X-Service-Token."""
    if SERVICE_TOKEN and not hmac.compare_digest((x_service_token or "").encode(), SERVICE_TOKEN.encode()):
        raise HTTPException(status_code=401, detail="Invalid or missing service token.")


class ExtraSkill(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    category: str = Field(default="Other", max_length=40)
    aliases: list[str] = Field(default_factory=list, max_length=20)


class ClassifyRequest(BaseModel):
    text: str = Field(min_length=1, max_length=MAX_TEXT_CHARS)


SkillName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
Place = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class MatchWeights(BaseModel):
    """Relative weights (they are re-normalised). Leave out a field to keep the configured default; send 0 to switch a component off."""
    model_config = ConfigDict(extra="forbid")
    text: Optional[float] = Field(default=None, ge=0, le=100)
    skills: Optional[float] = Field(default=None, ge=0, le=100)
    experience: Optional[float] = Field(default=None, ge=0, le=100)
    education: Optional[float] = Field(default=None, ge=0, le=100)
    preferences: Optional[float] = Field(default=None, ge=0, le=100)


class MatchJobRequest(BaseModel):
    """One candidate against one job. `resume_text` is the candidate's text (resume text, or a profile written from stored fields)."""
    resume_text: str = Field(default="", max_length=MAX_TEXT_CHARS)
    job_description: str = Field(min_length=1, max_length=MAX_JOB_TEXT_CHARS)
    job_title: str = Field(default="", max_length=200)
    job_requirements: str = Field(default="", max_length=MAX_JOB_TEXT_CHARS)
    user_skills: list[SkillName] = Field(default_factory=list, max_length=MAX_SKILL_LIST)
    job_skills: list[SkillName] = Field(default_factory=list, max_length=MAX_SKILL_LIST)
    user_experience_years: Optional[float] = Field(default=None, ge=0, le=60)
    job_min_years: float = Field(default=0, ge=0, le=60)
    job_experience_level: Optional[Literal["fresher", "junior", "mid", "senior"]] = None
    user_education_level: Optional[Literal["diploma", "bachelors", "masters", "phd"]] = None
    job_education_level: Optional[Literal["any", "diploma", "bachelors", "masters", "phd"]] = None
    user_location: Optional[Place] = None
    user_preferred_locations: list[Place] = Field(default_factory=list, max_length=20)
    user_preferred_job_types: list[Literal["full_time", "part_time", "contract", "internship"]] = Field(default_factory=list, max_length=4)
    job_location: Optional[Place] = None
    job_is_remote: bool = False
    job_type: Optional[Literal["full_time", "part_time", "contract", "internship"]] = None
    weights: Optional[MatchWeights] = None


MAX_RECOMMEND_JOBS = 300
JobType = Literal["full_time", "part_time", "contract", "internship"]


class CategoryProb(BaseModel):
    label: str = Field(min_length=1, max_length=60)
    probability: float = Field(ge=0, le=1)


class RecommendJob(BaseModel):
    """One job from the portal's database. `id` is echoed back so Node can map results to its records."""
    id: str = Field(min_length=1, max_length=64)
    job_title: str = Field(default="", max_length=200)
    job_description: str = Field(min_length=1, max_length=MAX_JOB_TEXT_CHARS)
    job_requirements: str = Field(default="", max_length=MAX_JOB_TEXT_CHARS)
    job_skills: list[SkillName] = Field(default_factory=list, max_length=MAX_SKILL_LIST)
    job_category: Optional[str] = Field(default=None, max_length=60)
    job_min_years: float = Field(default=0, ge=0, le=60)
    job_experience_level: Optional[Literal["fresher", "junior", "mid", "senior"]] = None
    job_education_level: Optional[Literal["any", "diploma", "bachelors", "masters", "phd"]] = None
    job_location: Optional[Place] = None
    job_is_remote: bool = False
    job_type: Optional[JobType] = None


class RecommendRequest(BaseModel):
    """A candidate plus the jobs to rank. Jobs come from the database, never from this service."""
    resume_text: str = Field(default="", max_length=MAX_TEXT_CHARS)
    user_skills: list[SkillName] = Field(default_factory=list, max_length=MAX_SKILL_LIST)
    user_experience_years: Optional[float] = Field(default=None, ge=0, le=60)
    user_education_level: Optional[Literal["diploma", "bachelors", "masters", "phd"]] = None
    user_location: Optional[Place] = None
    user_preferred_locations: list[Place] = Field(default_factory=list, max_length=20)
    user_preferred_job_types: list[JobType] = Field(default_factory=list, max_length=4)
    user_categories: list[CategoryProb] = Field(default_factory=list, max_length=10)
    jobs: list[RecommendJob] = Field(max_length=MAX_RECOMMEND_JOBS)
    top_k: int = Field(default=10, ge=1, le=50)
    min_score: float = Field(default=0, ge=0, le=100)


class GapJob(BaseModel):
    """One target job for the skill gap. `id` is echoed back so Node can map results to its records."""
    id: Optional[str] = Field(default=None, min_length=1, max_length=64)
    job_title: str = Field(default="", max_length=200)
    job_description: str = Field(default="", max_length=MAX_JOB_TEXT_CHARS)
    job_requirements: str = Field(default="", max_length=MAX_JOB_TEXT_CHARS)
    job_skills: list[SkillName] = Field(default_factory=list, max_length=MAX_SKILL_LIST)

    @model_validator(mode="after")
    def _has_content(self):
        if not (self.job_title.strip() or self.job_description.strip() or self.job_requirements.strip() or self.job_skills):
            raise ValueError("Each target job needs a title, a description, requirements or skills.")
        return self


class SkillGapRequest(BaseModel):
    """What the candidate has (skills and/or resume text; both may be empty for a beginner) against the target jobs."""
    user_skills: list[SkillName] = Field(default_factory=list, max_length=MAX_SKILL_LIST)
    resume_text: str = Field(default="", max_length=MAX_TEXT_CHARS)
    jobs: list[GapJob] = Field(min_length=1, max_length=MAX_RECOMMEND_JOBS)
    max_recommendations: int = Field(default=8, ge=1, le=30)


class ExtractSkillsRequest(BaseModel):
    text: str = Field(min_length=1, max_length=MAX_TEXT_CHARS)
    # Skills from the portal's own database (admin-managed) can be sent along; they are matched in addition to the built-in list.
    extra_skills: Optional[list[ExtraSkill]] = None  # at most MAX_EXTRA_SKILLS, checked in the endpoint


@app.get("/ml/health")
def health():
    extractor, _, classifier = get_services()
    matcher = get_matcher()
    return {
        "status": "ok",
        "service": "jobbridge-ml",
        "version": SERVICE_VERSION,
        "analyzer_version": ANALYZER_VERSION,
        "skills_loaded": len(extractor.skills),
        "models": {"resume_classifier": classifier.info(), "job_matcher": matcher.info()},  # more trained models are added here in later phases
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/ml/skills", dependencies=[Depends(require_token)])
def list_skills():
    extractor, _, _ = get_services()
    return {"count": len(extractor.skills), "skills": [{"name": s.name, "category": s.category} for s in extractor.skills]}


@app.post("/ml/extract-skills", dependencies=[Depends(require_token)])
def extract_skills(body: ExtractSkillsRequest):
    extractor, _, _ = get_services()
    if body.extra_skills and len(body.extra_skills) > MAX_EXTRA_SKILLS:
        raise HTTPException(status_code=413, detail=f"At most {MAX_EXTRA_SKILLS} extra skills per request.")
    extra = [e.model_dump() for e in body.extra_skills] if body.extra_skills else None
    skills = extractor.extract(body.text, extra)
    return {"skills": skills, "skills_by_category": extractor.group_by_category(skills), "count": len(skills)}


@app.post("/ml/analyze-resume", dependencies=[Depends(require_token)])
def analyze_resume(file: Optional[UploadFile] = File(default=None), text: Optional[str] = Form(default=None), extra_skills: Optional[str] = Form(default=None)):
    """Send either a PDF (multipart field `file`) or plain text (form field `text`)."""
    _, analyzer, classifier = get_services()
    if file is not None:
        data = file.file.read(int(MAX_PDF_MB * 1024 * 1024) + 1)
        pdf = extract_pdf_text(data)
        raw, pages = pdf.text, pdf.page_count
    elif text:
        if len(text) > MAX_TEXT_CHARS:
            raise HTTPException(status_code=413, detail="Text is too long.")
        raw, pages = text, 1
    else:
        raise HTTPException(status_code=400, detail="Send a PDF in `file` or plain text in `text`.")

    if len(raw.split()) < MIN_WORDS_FOR_TEXT:
        raise PdfReadError("Very little readable text was found. This looks like a scanned or image-only PDF, which can't be analysed.", "no_text")
    extra = None
    if extra_skills:
        try:
            payload = json.loads(extra_skills)
            if not isinstance(payload, list) or len(payload) > MAX_EXTRA_SKILLS:
                raise ValueError("extra_skills must be a list of at most 500 skills")
            extra = [ExtraSkill.model_validate(item).model_dump() for item in payload]
        except (json.JSONDecodeError, ValidationError, ValueError) as exc:
            raise HTTPException(status_code=422, detail=f"Invalid extra_skills: {exc}") from exc
    result = analyzer.analyze(raw, pages, extra_skills=extra)
    result["category"] = None  # filled when the classifier is available; analysis never fails because of it
    if classifier.available:
        try:
            result["category"] = classifier.predict(raw)
        except Exception:  # noqa: BLE001 - log without the resume text
            log.exception("Resume classification failed")
    return result


@app.post("/ml/classify-resume", dependencies=[Depends(require_token)])
def classify_resume(body: ClassifyRequest):
    """Predicts the resume category from plain text: {predicted, confidence, low_confidence, top[], evidence[]}."""
    _, _, classifier = get_services()
    if not classifier.available:
        raise HTTPException(status_code=503, detail="The resume classifier is not available. Train it with `python train.py`.")
    if len(body.text.split()) < MIN_CLASSIFY_WORDS:
        raise HTTPException(status_code=422, detail=f"Need at least {MIN_CLASSIFY_WORDS} words to classify a resume.")
    return classifier.predict(body.text)


@app.post("/ml/match-job", dependencies=[Depends(require_token)])
def match_job(body: MatchJobRequest):
    """Scores one candidate against one job (0-100) with matching/missing skills, per-component scores and short explanations."""
    matcher = get_matcher()
    if not matcher.available:
        raise HTTPException(status_code=503, detail="The job matcher is not available. Train it with `python train.py`.")
    if not body.resume_text.strip() and not body.user_skills:
        raise HTTPException(status_code=422, detail="Send the candidate's resume text or at least one skill.")
    weights = {k: v for k, v in (body.weights.model_dump() if body.weights else {}).items() if v is not None}
    try:
        return matcher.match(
            resume_text=body.resume_text, job_description=body.job_description, job_title=body.job_title, job_requirements=body.job_requirements,
            user_skills=body.user_skills, job_skills=body.job_skills, user_experience_years=body.user_experience_years,
            job_min_years=body.job_min_years, job_experience_level=body.job_experience_level,
            user_education_level=body.user_education_level, job_education_level=body.job_education_level,
            user_location=body.user_location, user_preferred_locations=body.user_preferred_locations, user_preferred_job_types=body.user_preferred_job_types,
            job_location=body.job_location, job_is_remote=body.job_is_remote, job_type=body.job_type, weights=weights or None,
        )
    except ValueError as exc:  # e.g. every usable component has weight 0
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/ml/recommend-jobs", dependencies=[Depends(require_token)])
def recommend_jobs(body: RecommendRequest):
    """Content-based recommendations: ranks the jobs sent in `jobs` for this candidate (TF-IDF text similarity, skills, experience,
    education, location/job type and resume category). Returns the best `top_k` with matching and missing skills. Stateless."""
    matcher = get_matcher()
    if not matcher.available:
        raise HTTPException(status_code=503, detail="The job matcher is not available. Train it with `python train.py`.")
    if not body.resume_text.strip() and not body.user_skills:
        raise HTTPException(status_code=422, detail="Send the candidate's resume text or at least one skill.")
    if len({j.id for j in body.jobs}) != len(body.jobs):
        raise HTTPException(status_code=422, detail="Job ids must be unique.")
    candidate = body.model_dump(exclude={"jobs", "top_k", "min_score"})
    jobs = [j.model_dump() | {"id": j.id} for j in body.jobs]
    return matcher.recommend(candidate, jobs, top_k=body.top_k, min_score=body.min_score)


@app.post("/ml/skill-gap", dependencies=[Depends(require_token)])
def skill_gap(body: SkillGapRequest):
    """Skills the candidate is missing for the target job(s): coverage, have, missing (with priority and demand), a learning path with
    prerequisites first, a per-category view and a per-job view. Rule based and stateless; works without trained models."""
    ids = [j.id for j in body.jobs if j.id]
    if len(set(ids)) != len(ids):
        raise HTTPException(status_code=422, detail="Job ids must be unique.")
    return get_skill_gap().analyze(
        jobs=[j.model_dump() for j in body.jobs], user_skills=body.user_skills, resume_text=body.resume_text, max_recommendations=body.max_recommendations,
    )
