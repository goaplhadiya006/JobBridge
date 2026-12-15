import { Types } from "mongoose";
import { Application, ApplicationStatus } from "../models/Application";
import { Company } from "../models/Company";
import { Job } from "../models/Job";
import { Resume } from "../models/Resume";
import { User } from "../models/User";
import { logActivity } from "../services/activity";
import { applicationMatchFields, matchCandidateToJob } from "../services/matchService";
import { sendApplicationConfirmation, sendNewApplicationEmail, sendStatusEmail } from "../services/mailer";
import { notify } from "../services/notifier";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";
import { candidateTrackerSchema, pageQuerySchema, rankingQuerySchema, receivedQuerySchema } from "../validators/application.validators";
import { candidateRanking, compareCandidateRankings } from "../services/candidateRanking";
import { cancelInterviewForClosedApplication } from "../services/interviewLifecycle";

const jobPopulate = { path: "job", select: "title type location status company", populate: { path: "company", select: "name slug" } };
const resumeFields = "originalName pageCount wordCount hasText createdAt";
const candidateFields = "name email phone location headline bio skills education experience";

const STATUS_MESSAGES: Record<Exclude<ApplicationStatus, "applied" | "withdrawn">, { title: string; text: (job: string) => string }> = {
  reviewing: { title: "Application under review", text: (j) => `Your application for ${j} is being reviewed.` },
  shortlisted: { title: "You've been shortlisted", text: (j) => `Good news: you were shortlisted for ${j}.` },
  interview: { title: "Interview stage", text: (j) => `You've moved to the interview stage for ${j}.` },
  selected: { title: "You've been selected", text: (j) => `Congratulations! You were selected for ${j}.` },
  rejected: { title: "Application update", text: (j) => `Thank you for applying. Your application for ${j} was not taken forward.` },
};

export const apply = asyncHandler(async (req, res) => {
  const { jobId, resumeId, coverLetter } = req.body as { jobId: string; resumeId?: string; coverLetter?: string };
  const user = req.user!;

  const job = await Job.findById(jobId);
  const company = job ? await Company.findById(job.company) : null;
  if (!job || !company || job.status !== "published" || job.isBlocked || company.isBlocked) {
    throw ApiError.notFound("This job is no longer accepting applications.");
  }
  if (job.deadline && job.deadline < new Date()) throw ApiError.badRequest("The application deadline for this job has passed.");
  if (await Application.exists({ user: user._id, job: job._id })) throw ApiError.conflict("You have already applied to this job.");

  // Attach the chosen resume (must belong to the applicant) or fall back to their primary one. Applying without a resume is allowed.
  const resume = resumeId
    ? await Resume.findOne({ _id: resumeId, user: user._id }).select("_id originalName")
    : await Resume.findOne({ user: user._id, isPrimary: true }).select("_id originalName");
  if (resumeId && !resume) throw ApiError.notFound("The selected resume was not found.");

  // Ask the ML service how well this candidate fits. Applying must never fail because of it: if the service is down, slow or the
  // candidate has nothing to score yet, the application is saved without a score (the recruiter can re-score it later).
  let matchFields: ReturnType<typeof applicationMatchFields> | undefined;
  try {
    const { match, basis } = await matchCandidateToJob(user, job, resume?._id, resume);
    matchFields = applicationMatchFields(match, basis);
  } catch (err) {
    if (!(err instanceof ApiError)) console.error("Match scoring failed while applying:", err instanceof Error ? err.message : err);
  }
  let application;
  try {
    application = await Application.create({ user: user._id, job: job._id, resume: resume?._id, coverLetter: coverLetter || undefined, ...matchFields,
      statusHistory: [{ status: "applied", changedAt: new Date(), changedBy: user._id, actorType: "candidate" }],
    });
  } catch (error) {
    // The unique index is the concurrency-safe guard; translate its race loser into the same API response as the pre-check.
    if (error && typeof error === "object" && (error as { code?: number }).code === 11000) {
      throw ApiError.conflict("You have already applied to this job.");
    }
    throw error;
  }

  const score = matchFields ? ` (AI match ${matchFields.matchScore}%)` : "";
  await Promise.all([
    notify(user._id, "application_submitted", "Application submitted", `You applied for ${job.title} at ${company.name}.`, "/dashboard/applications"),
    notify(job.postedBy, "new_application", "New application", `${user.name} applied for ${job.title}${score}.`, `/recruiter/applications/${application.id}`),
  ]);
  await logActivity(user, "application_submitted", `${user.name} applied for "${job.title}"${score}`, { type: "application", id: application._id });
  void sendApplicationConfirmation(user.email, user.name, job.title, company.name);
  void User.findById(job.postedBy).select("name email").then((r) => r && sendNewApplicationEmail(r.email, r.name, user.name, job.title, application.id, matchFields?.matchScore));
  res.status(201).json({ success: true, application });
});

export const myApplications = asyncHandler(async (req, res) => {
  const { page, limit, status, q } = pageQuerySchema.parse(req.query);
  const filter: Record<string, unknown> = { user: req.user!._id };
  if (status) filter.status = status;
  if (q) {
    const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const companies = await Company.find({ name: { $regex: safe, $options: "i" } }).select("_id").lean();
    const jobs = await Job.find({ $or: [{ title: { $regex: safe, $options: "i" } }, { company: { $in: companies.map((c) => c._id) } }] }).select("_id").lean();
    filter.job = { $in: jobs.map((j) => j._id) };
  }
  const [applications, total] = await Promise.all([
    Application.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate(jobPopulate),
    Application.countDocuments(filter),
  ]);
  res.json({ success: true, applications, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

export const myApplicationSummary = asyncHandler(async (req, res) => {
  const userId = req.user!._id;
  const [counts, recentApplications] = await Promise.all([
    Application.aggregate([
      { $match: { user: userId } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Application.find({ user: userId }).sort({ createdAt: -1 }).limit(5).populate(jobPopulate),
  ]);
  const statuses: Record<ApplicationStatus, number> = {
    applied: 0, reviewing: 0, shortlisted: 0, interview: 0, selected: 0, rejected: 0, withdrawn: 0,
  };
  for (const item of counts) statuses[item._id as ApplicationStatus] = item.count;
  res.json({ success: true, statuses, total: Object.values(statuses).reduce((sum, count) => sum + count, 0), recentApplications });
});

export const receivedApplications = asyncHandler(async (req, res) => {
  const q = receivedQuerySchema.parse(req.query);
  const me = req.user!;
  const jobFilter = me.role === "admin" ? {} : { postedBy: me._id };
  const jobs = await Job.find(jobFilter).select("_id").lean();
  const jobIds = jobs.map((j) => j._id);

  const filter: Record<string, unknown> = { job: { $in: jobIds }, recruiterArchivedAt: { $exists: false } };
  if (q.jobId) filter.job = jobIds.some((id) => id.equals(q.jobId!)) ? new Types.ObjectId(q.jobId) : { $in: [] };
  if (q.status) filter.status = q.status;

  // sort=match: best AI match first (applications without a score come last), newest first among equals
  const order: Record<string, 1 | -1> = q.sort === "match" ? { matchScore: -1, createdAt: -1 } : { createdAt: -1 };
  const [applications, total] = await Promise.all([
    Application.find(filter).select("-candidateTracker").sort(order).skip((q.page - 1) * q.limit).limit(q.limit)
      .populate("user", "name email headline location skills").populate("resume", resumeFields).populate(jobPopulate),
    Application.countDocuments(filter),
  ]);
  res.json({ success: true, applications, pagination: { page: q.page, limit: q.limit, total, pages: Math.ceil(total / q.limit) } });
});

/** Hide an application from its job owner's inbox while preserving the candidate's record and audit history. */
export const archiveReceivedApplication = asyncHandler(async (req, res) => {
  if (!Types.ObjectId.isValid(req.params.id)) throw ApiError.notFound("Application not found.");
  const me = req.user!;
  const application = await Application.findById(req.params.id).select("_id job");
  const job = application ? await Job.findOne({ _id: application.job, postedBy: me._id }).select("_id title") : null;
  if (!application || !job) throw ApiError.notFound("Application not found.");
  const result = await Application.updateOne(
    { _id: application._id, recruiterArchivedAt: { $exists: false } },
    { $set: { recruiterArchivedAt: new Date(), recruiterArchivedBy: me._id } },
  );
  // A concurrent or repeated request is safe; only the first successful archive is audited.
  if (result.modifiedCount) await logActivity(me, "application_archived", `Application for "${job.title}" removed from the recruiter inbox`, { type: "application", id: application._id });
  res.json({ success: true, message: "Application removed from your inbox. The candidate's application history is preserved." });
});

/** Anonymized, criteria-only ranking for one recruiter's own company job. */
export const rankReceivedApplications = asyncHandler(async (req, res) => {
  const q = rankingQuerySchema.parse(req.query);
  const me = req.user!;
  const job = await Job.findOne({ _id: q.jobId, postedBy: me._id }).select("_id company title skills minExperienceYears experienceLevel educationLevel updatedAt");
  if (!job) throw ApiError.notFound("Job not found.");
  const company = await Company.findOne({ _id: job.company, owner: me._id }).select("_id");
  if (!company) throw ApiError.notFound("Job not found.");

  const filter: Record<string, unknown> = { job: job._id, recruiterArchivedAt: { $exists: false } };
  if (q.status) filter.status = q.status;
  else filter.status = { $ne: "withdrawn" };
  const applications = await Application.find(filter)
    .select("user status createdAt matchDetails")
    .sort({ createdAt: -1 }).lean();
  const candidateIds = [...new Set(applications.map((application) => String(application.user)))];
  const candidateSkills = await User.find({ _id: { $in: candidateIds } }).select("_id skills").lean();
  const skillsByCandidate = new Map(candidateSkills.map((candidate) => [String(candidate._id), candidate.skills]));
  const ranked = applications.map((application) => candidateRanking({
    ...application,
    profileSkills: skillsByCandidate.get(String(application.user)) ?? [],
    requiredSkills: job.skills,
    storedCriteriaCurrent: !application.matchDetails?.computedAt || application.matchDetails.computedAt >= job.updatedAt,
  }, 0));
  ranked.sort((left, right) => compareCandidateRankings(left, right, q.sort));
  const total = ranked.length;
  const start = (q.page - 1) * q.limit;
  const pageItems = ranked.slice(start, start + q.limit).map((item, index) => ({ ...item, rank: start + index + 1 }));
  res.json({
    success: true,
    jobCriteria: { title: job.title, skills: job.skills, minExperienceYears: job.minExperienceYears, experienceLevel: job.experienceLevel, educationLevel: job.educationLevel },
    candidates: pageItems,
    pagination: { page: q.page, limit: q.limit, total, pages: Math.ceil(total / q.limit) },
    explanation: "Ranking compares currently declared profile skills with listed job skills and uses saved structured AI experience and qualification comparisons when current. Text similarity, candidate preferences, names, and contact details are excluded. This is decision support, not a hiring probability or automatic decision.",
  });
});

/** Visible to the applicant, to the recruiter who owns the job, and to admins. */
export const getApplication = asyncHandler(async (req, res) => {
  if (!Types.ObjectId.isValid(req.params.id)) throw ApiError.notFound("Application not found.");
  const application = await Application.findById(req.params.id);
  if (!application) throw ApiError.notFound("Application not found.");
  const job = await Job.findById(application.job);
  const me = req.user!;
  const isApplicant = application.user.equals(me._id);
  const isOwner = Boolean(job && job.postedBy.equals(me._id));
  if (!isApplicant && !isOwner && me.role !== "admin") throw ApiError.notFound("Application not found."); // 404, not 403: don't reveal it exists
  await application.populate([{ path: "user", select: candidateFields }, { path: "resume", select: resumeFields }, jobPopulate]);
  if (!isApplicant) application.set("candidateTracker", undefined);
  res.json({ success: true, application });
});

export const updateApplicationStatus = asyncHandler(async (req, res) => {
  if (!Types.ObjectId.isValid(req.params.id)) throw ApiError.notFound("Application not found.");
  const application = await Application.findById(req.params.id);
  const job = application ? await Job.findById(application.job) : null;
  const me = req.user!;
  if (!application || !job || (me.role !== "admin" && !job.postedBy.equals(me._id))) throw ApiError.notFound("Application not found.");

  const { status } = req.body as { status: ApplicationStatus };
  if (application.status === status) return res.json({ success: true, application });
  const allowed: Record<string, ApplicationStatus[]> = {
    applied: ["reviewing", "shortlisted", "interview", "selected", "rejected"],
    reviewing: ["shortlisted", "interview", "selected", "rejected"],
    shortlisted: ["reviewing", "interview", "selected", "rejected"],
    interview: ["reviewing", "shortlisted", "selected", "rejected"],
  };
  if (!allowed[application.status]?.includes(status)) throw ApiError.conflict(`Cannot change an application from ${application.status} to ${status}.`);
  const previousStatus = application.status;
  const changedAt = new Date();
  const change = await Application.updateOne(
    { _id: application._id, status: previousStatus },
    { $set: { status }, $push: { statusHistory: { status, changedAt, changedBy: me._id, actorType: me.role === "admin" ? "admin" : "recruiter" } } },
  );
  if (!change.modifiedCount) throw ApiError.conflict("This application changed while you were reviewing it. Refresh and try again.");
  application.status = status;
  application.statusHistory.push({ status, changedAt, changedBy: me._id, actorType: me.role === "admin" ? "admin" : "recruiter" });
  await logActivity(me, "application_status_changed", `Application for "${job.title}" set to ${status}`, { type: "application", id: application._id });

  if (status === "selected" || status === "rejected") {
    await cancelInterviewForClosedApplication(application._id, me._id, job.title, status);
  }

  if (status !== "applied" && status !== "withdrawn") {
    const m = STATUS_MESSAGES[status];
    await notify(application.user, "application_status", m.title, m.text(job.title), "/dashboard/applications");
    void User.findById(application.user).select("name email").then((u) => u && sendStatusEmail(u.email, u.name, job.title, status));
  }
  application.set("candidateTracker", undefined);
  res.json({ success: true, application });
});

export const updateCandidateTracker = asyncHandler(async (req, res) => {
  if (!Types.ObjectId.isValid(req.params.id)) throw ApiError.notFound("Application not found.");
  const patch = candidateTrackerSchema.parse(req.body);
  const application = await Application.findOne({ _id: req.params.id, user: req.user!._id });
  if (!application) throw ApiError.notFound("Application not found.");
  if ((patch.reminderAt && patch.reminderAt.getTime() <= Date.now()) || (patch.followUpAt && patch.followUpAt.getTime() <= Date.now())) throw ApiError.badRequest("Follow-up and reminder dates must be in the future.");
  const tracker = application.candidateTracker;
  const reminderChanged = patch.reminderAt !== undefined || patch.reminderChannel !== undefined || patch.reminderEnabled !== undefined;
  if (patch.notes !== undefined) tracker.notes = patch.notes;
  if (patch.followUpAt !== undefined) tracker.followUpAt = patch.followUpAt ?? undefined;
  if (patch.reminderAt !== undefined) tracker.reminderAt = patch.reminderAt ?? undefined;
  if (patch.reminderChannel !== undefined) tracker.reminderChannel = patch.reminderChannel;
  if (patch.reminderEnabled !== undefined) tracker.reminderEnabled = patch.reminderEnabled;
  if (reminderChanged) { tracker.reminderClaimedAt = undefined; tracker.reminderSentAt = undefined; }
  await application.save();
  res.json({ success: true, application });
});

export const withdrawApplication = asyncHandler(async (req, res) => {
  if (!Types.ObjectId.isValid(req.params.id)) throw ApiError.notFound("Application not found.");
  const application = await Application.findOne({ _id: req.params.id, user: req.user!._id });
  if (!application) throw ApiError.notFound("Application not found.");
  if (application.status === "withdrawn") return res.json({ success: true, application });
  if (["selected", "rejected"].includes(application.status)) throw ApiError.conflict("This application can no longer be withdrawn.");
  const previousStatus = application.status;
  const changedAt = new Date();
  const changed = await Application.updateOne(
    { _id: application._id, status: previousStatus },
    { $set: { status: "withdrawn", "candidateTracker.reminderEnabled": false }, $push: { statusHistory: { status: "withdrawn", changedAt, changedBy: req.user!._id, actorType: "candidate" } } },
  );
  if (!changed.modifiedCount) throw ApiError.conflict("This application changed while you were updating it. Refresh and try again.");
  application.status = "withdrawn";
  application.candidateTracker.reminderEnabled = false;
  application.statusHistory.push({ status: "withdrawn", changedAt, changedBy: req.user!._id, actorType: "candidate" });
  const job = await Job.findById(application.job).select("title").lean();
  if (job) await cancelInterviewForClosedApplication(application._id, req.user!._id, job.title, "withdrawn");
  res.json({ success: true, application });
});

/**
 * Recalculates the AI match for an application using the candidate's CURRENT profile and the resume attached to the application.
 * Only the recruiter who owns the job (or an admin) can do this: the applicant's score is a snapshot from when they applied and
 * can't be improved by editing a profile afterwards. Used when the ML service was down at apply time.
 */
export const rescoreApplication = asyncHandler(async (req, res) => {
  if (!Types.ObjectId.isValid(req.params.id)) throw ApiError.notFound("Application not found.");
  const application = await Application.findById(req.params.id);
  const job = application ? await Job.findById(application.job) : null;
  const me = req.user!;
  if (!application || !job || (me.role !== "admin" && !job.postedBy.equals(me._id))) throw ApiError.notFound("Application not found.");
  const candidate = await User.findById(application.user);
  if (!candidate) throw ApiError.notFound("The candidate's account no longer exists.");

  const { match, basis } = await matchCandidateToJob(candidate, job, application.resume);
  application.set(applicationMatchFields(match, basis));
  await application.save();
  await application.populate([{ path: "user", select: candidateFields }, { path: "resume", select: resumeFields }, jobPopulate]);
  application.set("candidateTracker", undefined);
  res.json({ success: true, application });
});
