
import crypto from "node:crypto";
import path from "node:path";
import { Types } from "mongoose";
import { Application } from "../models/Application";
import { Job } from "../models/Job";
import { Resume } from "../models/Resume";
import { ResumeAnalysis } from "../models/ResumeAnalysis";
import { ResumeJobMatch } from "../models/ResumeJobMatch";
import { Skill } from "../models/Skill";
import { logActivity } from "../services/activity";
import { deleteFile, readFileBuffer, saveResumeFile } from "../services/fileStorage";
import { analyzeResumePdf, MlResumeAnalysis } from "../services/mlService";
import { hasPdfSignature, inspectPdf } from "../services/pdfInspector";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";

export const MAX_RESUMES_PER_USER = 5;

const isDuplicateKey = (e: unknown) =>
  Boolean(e && typeof e === "object" && (e as { code?: number }).code === 11000);

const cleanName = (name: string) =>
  path.basename(name).replace(/[\u0000-\u001f\u007f"\\/]/g, "").trim().slice(0, 150) || "resume.pdf";

async function ownedResume(id: string, userId: Types.ObjectId) {
  if (!Types.ObjectId.isValid(id)) throw ApiError.notFound("Resume not found.");
  const resume = await Resume.findOne({ _id: id, user: userId });
  if (!resume) throw ApiError.notFound("Resume not found.");
  return resume;
}

export const uploadResume = asyncHandler(async (req, res) => {
  const me = req.user!;
  const file = req.file;

  if (!file) throw ApiError.badRequest('Choose a PDF file to upload (form field "resume").');
  if (!hasPdfSignature(file.buffer)) throw ApiError.badRequest("That file isn't a valid PDF.");

  if ((await Resume.countDocuments({ user: me._id })) >= MAX_RESUMES_PER_USER) {
    throw ApiError.conflict(`You can keep up to ${MAX_RESUMES_PER_USER} resumes. Delete one before uploading another.`);
  }

  const sha256 = crypto.createHash("sha256").update(file.buffer).digest("hex");

  if (await Resume.exists({ user: me._id, sha256 })) {
    throw ApiError.conflict("You've already uploaded this exact file.");
  }

  const info = await inspectPdf(file.buffer);
  const storageKey = await saveResumeFile(me.id, file.buffer);

  const base = {
    user: me._id,
    originalName: cleanName(file.originalname),
    storageKey,
    sizeBytes: file.size,
    sha256,
    ...info,
  };

  try {
    const makePrimary = !(await Resume.exists({ user: me._id, isPrimary: true }));
    let resume;

    try {
      resume = await Resume.create({ ...base, isPrimary: makePrimary });
    } catch (e) {
      // Two simultaneous first uploads can both try to become primary.
      // The partial unique index lets only one win.
      if (!makePrimary || !isDuplicateKey(e) || !String((e as Error).message).includes("one_primary_per_user")) {
        throw e;
      }

      resume = await Resume.create({ ...base, isPrimary: false });
    }

    await logActivity(
      me,
      "resume_uploaded",
      `${me.name} uploaded a resume`,
      { type: "resume", id: resume._id }
    );

    res.status(201).json({ success: true, resume });
  } catch (e) {
    await deleteFile(storageKey);
    throw e;
  }
});

export const myResumes = asyncHandler(async (req, res) => {
  const resumes = await Resume.find({ user: req.user!._id }).sort({
    isPrimary: -1,
    createdAt: -1,
  });

  const analyses = await ResumeAnalysis.find({
    resume: { $in: resumes.map((r) => r._id) },
  })
    .select("resume overallScore analyzedAt")
    .lean();

  const analysisByResume = Object.fromEntries(
    analyses.map((a) => [
      String(a.resume),
      { overallScore: a.overallScore, analyzedAt: a.analyzedAt },
    ])
  );

  res.json({
    success: true,
    resumes,
    limit: MAX_RESUMES_PER_USER,
    analysisByResume,
  });
});

export const setPrimary = asyncHandler(async (req, res) => {
  const me = req.user!;
  const resume = await ownedResume(req.params.id, me._id);

  if (!resume.isPrimary) {
    await Resume.updateMany(
      { user: me._id, isPrimary: true },
      { $set: { isPrimary: false } }
    );

    resume.isPrimary = true;
    await resume.save();
  }

  res.json({ success: true, resume });
});

export const deleteResume = asyncHandler(async (req, res) => {
  const me = req.user!;

  const resume = await Resume.findOne({
    _id: Types.ObjectId.isValid(req.params.id) ? req.params.id : null,
    user: me._id,
  }).select("+storageKey");

  if (!resume) throw ApiError.notFound("Resume not found.");

  await Resume.deleteOne({ _id: resume._id });

  await Promise.all([
    ResumeAnalysis.deleteMany({ user: me._id, resume: resume._id }),
    ResumeJobMatch.deleteMany({ user: me._id, resume: resume._id }),
  ]);

  // Applications already submitted stay valid; they just no longer carry a resume the candidate chose to delete.
  await Application.updateMany(
    { resume: resume._id },
    { $unset: { resume: "" } }
  );

  await deleteFile(resume.storageKey);

  if (resume.isPrimary) {
    const next = await Resume.findOne({ user: me._id }).sort({ createdAt: -1 });

    if (next) {
      next.isPrimary = true;
      await next.save();
    }
  }

  res.json({ success: true, message: "Resume deleted." });
});

/** The owner, an admin, or a recruiter who received an application that carries this resume may open it. Everyone else gets 404. */
export const downloadResume = asyncHandler(async (req, res) => {
  const me = req.user!;

  if (!Types.ObjectId.isValid(req.params.id)) {
    throw ApiError.notFound("Resume not found.");
  }

  const resume = await Resume.findById(req.params.id).select("+storageKey");

  if (!resume) {
    throw ApiError.notFound("Resume not found.");
  }

  let allowed = me.role === "admin" || resume.user.equals(me._id);

  if (!allowed && me.role === "recruiter") {
    const jobIds = (await Job.find({ postedBy: me._id }).select("_id").lean())
      .map((j) => j._id);

    allowed = Boolean(
      await Application.exists({
        resume: resume._id,
        job: { $in: jobIds },
      })
    );
  }

  if (!allowed) {
    throw ApiError.notFound("Resume not found.");
  }

  const file = await readFileBuffer(resume.storageKey);

  if (!file) {
    throw ApiError.notFound("The resume file is no longer available.");
  }

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Length", String(file.length));
  res.setHeader(
    "Content-Disposition",
    `inline; filename*=UTF-8''${encodeURIComponent(resume.originalName)}`
  );
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  res.send(file);
});

/** Maps the ML service's snake_case result onto the stored (camelCase) document. Only structured results are kept, never raw text. */
function toAnalysisDoc(
  userId: Types.ObjectId,
  resumeId: Types.ObjectId,
  a: MlResumeAnalysis
) {
  return {
    user: userId,
    resume: resumeId,
    analyzerVersion: a.analyzer_version,
    overallScore: Math.round(a.score.overall),
    breakdown: Object.fromEntries(
      Object.entries(a.score.breakdown).map(([k, v]) => [k, Math.round(v)])
    ),
    strengths: a.strengths,
    weaknesses: a.weaknesses,
    suggestions: a.suggestions,
    skills: a.skills,
    contact: {
      name: a.contact.name ?? undefined,
      email: a.contact.email ?? undefined,
      phone: a.contact.phone ?? undefined,
      linkedin: a.contact.linkedin ?? undefined,
      github: a.contact.github ?? undefined,
    },
    education: {
      highestLevel: a.education.highest_level ?? undefined,
      entries: a.education.entries.map((e) => ({
        degree: e.degree,
        level: e.level,
        field: e.field ?? undefined,
        institution: e.institution ?? undefined,
        year: e.year ?? undefined,
      })),
    },
    experience: {
      totalYears: a.experience.total_years,
      hasSection: a.experience.has_section,
      entries: a.experience.entries,
    },
    projects: a.projects.map((p) => ({
      title: p.title,
      words: p.words,
      technologies: p.technologies,
      hasMetric: p.has_metric,
    })),
    certifications: a.certifications,
    category: a.category
      ? {
          predicted: a.category.predicted,
          confidence: a.category.confidence,
          lowConfidence: a.category.low_confidence,
          top: a.category.top,
          evidence: a.category.evidence,
          modelVersion: a.category.model_version ?? undefined,
        }
      : undefined,
    keywords: {
      actionVerbs: a.keywords.action_verbs,
      metricsCount: a.keywords.metrics_count,
    },
    sectionsFound: a.sections_found,
    stats: {
      pageCount: a.stats.page_count,
      wordCount: a.stats.word_count,
      bulletCount: a.stats.bullet_count,
    },
    analyzedAt: new Date(),
  };
}

/** Runs (or re-runs) the AI analysis for one of my resumes. If the ML service is down this returns 503 and nothing else is affected. */
export const analyzeResume = asyncHandler(async (req, res) => {
  const me = req.user!;

  if (!Types.ObjectId.isValid(req.params.id)) {
    throw ApiError.notFound("Resume not found.");
  }

  const resume = await Resume.findOne({
    _id: req.params.id,
    user: me._id,
  }).select("+storageKey");

  if (!resume) throw ApiError.notFound("Resume not found.");

  if (!resume.hasText) {
    throw ApiError.badRequest(
      "This resume has too little readable text to analyse. It looks like a scanned PDF. Export a text-based PDF and upload it again."
    );
  }

  const pdf = await readFileBuffer(resume.storageKey);

  if (!pdf) {
    throw ApiError.notFound("The resume file is no longer available. Please upload it again.");
  }

  // Keep the analyser in sync with the admin-managed catalogue without requiring
  // a file export or an ML service restart. Inactive skills are intentionally omitted.
  const activeSkills = await Skill.find({ isActive: true })
    .select("name category aliases -_id")
    .lean();

  const result = await analyzeResumePdf(
    pdf,
    activeSkills.map(({ name, category, aliases }) => ({
      name,
      category,
      aliases,
    }))
  );

  const analysis = await ResumeAnalysis.findOneAndUpdate(
    { resume: resume._id },
    {
      $set: toAnalysisDoc(me._id, resume._id, result),
      ...(result.category ? {} : { $unset: { category: 1 } }),
    },
    { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
  );

  await logActivity(
    me,
    "resume_analyzed",
    `${me.name} ran a resume analysis (score ${result.score.overall})`,
    { type: "resume", id: resume._id }
  );

  res.json({ success: true, analysis });
});

export const getAnalysis = asyncHandler(async (req, res) => {
  const resume = await ownedResume(req.params.id, req.user!._id);
  const analysis = await ResumeAnalysis.findOne({ resume: resume._id });

  res.json({ success: true, analysis });
});
