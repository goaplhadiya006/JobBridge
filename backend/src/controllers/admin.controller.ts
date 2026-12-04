import { Types } from "mongoose";
import { dbState } from "../config/db";
import { ACTIVITY_ACTIONS, ActivityLog } from "../models/ActivityLog";
import { Application } from "../models/Application";
import { Company } from "../models/Company";
import { CompanyVerification } from "../models/CompanyVerification";
import { ContactMessage } from "../models/ContactMessage";
import { Job } from "../models/Job";
import { ModerationReport } from "../models/ModerationReport";
import { Skill, skillKey } from "../models/Skill";
import { User } from "../models/User";
import { logActivity } from "../services/activity";
import * as analytics from "../services/analytics";
import { checkHealth } from "../services/mlService";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";
import { escapeRegex } from "../utils/slug";
import * as v from "../validators/admin.validators";

const pageMeta = (page: number, limit: number, total: number) => ({ page, limit, total, pages: Math.ceil(total / limit) });
const rx = (s: string) => new RegExp(escapeRegex(s), "i");
function objectId(id: string, what: string) {
  if (!Types.ObjectId.isValid(id)) throw ApiError.notFound(`${what} not found.`);
  return new Types.ObjectId(id);
}
const dedupe = (items: string[]) => {
  const seen = new Set<string>();
  return items.filter((s) => { const k = s.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
};
/** Group-count helper: Map of id -> number of documents. */
async function countsBy(model: typeof Application | typeof Job, field: string, ids: Types.ObjectId[]) {
  if (!ids.length) return new Map<string, number>();
  const rows = await (model as typeof Job).aggregate<{ _id: Types.ObjectId; n: number }>([
    { $match: { [field]: { $in: ids } } }, { $group: { _id: `$${field}`, n: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.n]));
}

// ---------------------------------------------------------------- overview

export const getOverview = asyncHandler(async (_req, res) => {
  const [totals, ml, newMessages, recentActivity, pendingVerifications, unresolvedReports] = await Promise.all([
    analytics.overview(),
    checkHealth(),
    ContactMessage.countDocuments({ status: "new" }),
    ActivityLog.find({}).sort({ createdAt: -1 }).limit(8),
    CompanyVerification.countDocuments({ status: "pending" }),
    ModerationReport.countDocuments({ status: { $in: ["pending", "in_review"] } }),
  ]);
  res.json({
    success: true, totals, newMessages, recentActivity, attention: { pendingVerifications, unresolvedReports },
    system: { api: "up", database: dbState() === 1 ? "up" : "down", mlService: ml.status, ml },
  });
});

// ---------------------------------------------------------------- users

export const listUsers = asyncHandler(async (req, res) => {
  const f = v.adminUsersQuery.parse(req.query);
  const filter: Record<string, unknown> = {};
  if (f.role) filter.role = f.role;
  if (f.blocked) filter.isBlocked = f.blocked === "true";
  if (f.q) filter.$or = [{ name: rx(f.q) }, { email: rx(f.q) }];
  const sort: Record<string, 1 | -1> = f.sort === "name" ? { name: 1, _id: 1 } : { createdAt: f.sort === "oldest" ? 1 : -1, _id: f.sort === "oldest" ? 1 : -1 };
  const [users, total] = await Promise.all([
    User.find(filter).sort(sort).skip((f.page - 1) * f.limit).limit(f.limit).select("name email role isBlocked location lastLoginAt createdAt"),
    User.countDocuments(filter),
  ]);
  const ids = users.map((u) => u._id);
  const [apps, jobs] = await Promise.all([countsBy(Application, "user", ids), countsBy(Job, "postedBy", ids)]);
  res.json({
    success: true, pagination: pageMeta(f.page, f.limit, total),
    users: users.map((u) => ({ ...u.toJSON(), applicationCount: apps.get(String(u._id)) ?? 0, jobCount: jobs.get(String(u._id)) ?? 0 })),
  });
});

export const setUserBlocked = asyncHandler(async (req, res) => {
  const { blocked } = req.body as { blocked: boolean };
  const target = await User.findById(objectId(req.params.id, "User"));
  if (!target) throw ApiError.notFound("User not found.");
  if (target._id.equals(req.user!._id)) throw ApiError.badRequest("You can't block your own account.");
  if (target.role === "admin") throw ApiError.forbidden("Administrator accounts can't be blocked here.");
  if (target.isBlocked === blocked) return res.json({ success: true, user: target });

  target.isBlocked = blocked;
  await target.save();
  // A recruiter's company goes with them: blocking it hides their jobs from search and stops applications (existing company-block rules).
  if (target.role === "recruiter") await Company.updateOne({ owner: target._id }, { $set: { isBlocked: blocked } });
  await logActivity(req.user, blocked ? "user_blocked" : "user_unblocked", `${blocked ? "Blocked" : "Unblocked"} ${target.role.replace("_", " ")} ${target.email}`, { type: "user", id: target._id });
  res.json({ success: true, user: target });
});

// ---------------------------------------------------------------- companies

export const listCompanies = asyncHandler(async (req, res) => {
  const f = v.adminCompaniesQuery.parse(req.query);
  const filter: Record<string, unknown> = {};
  if (f.blocked) filter.isBlocked = f.blocked === "true";
  if (f.verified) filter.isVerified = f.verified === "true";
  if (f.q) filter.name = rx(f.q);
  const sort: Record<string, 1 | -1> = f.sort === "name" ? { name: 1, _id: 1 } : { createdAt: f.sort === "oldest" ? 1 : -1, _id: f.sort === "oldest" ? 1 : -1 };
  const [companies, total] = await Promise.all([
    Company.find(filter).sort(sort).skip((f.page - 1) * f.limit).limit(f.limit).populate("owner", "name email isBlocked"),
    Company.countDocuments(filter),
  ]);
  const jobCounts = await countsBy(Job, "company", companies.map((c) => c._id));
  res.json({ success: true, pagination: pageMeta(f.page, f.limit, total), companies: companies.map((c) => ({ ...c.toJSON(), jobCount: jobCounts.get(String(c._id)) ?? 0 })) });
});

export const moderateCompany = asyncHandler(async (req, res) => {
  const body = req.body as { isBlocked?: boolean; isVerified?: boolean };
  const id = objectId(req.params.id, "Company");
  const current = await Company.findById(id);
  if (!current) throw ApiError.notFound("Company not found.");
  const changes: string[] = [];
  const update: { isBlocked?: boolean; isVerified?: boolean } = {};
  if (body.isBlocked !== undefined && body.isBlocked !== current.isBlocked) { update.isBlocked = body.isBlocked; changes.push(body.isBlocked ? "blocked" : "unblocked"); }
  if (body.isVerified !== undefined && body.isVerified !== current.isVerified) { update.isVerified = body.isVerified; changes.push(body.isVerified ? "verified" : "unverified"); }
  // Only write the moderation fields that changed. Saving the entire document
  // can fail because of unrelated legacy fields on an existing company record.
  const company = changes.length
    ? await Company.findByIdAndUpdate(id, { $set: update }, { new: true, runValidators: true })
    : current;
  if (!company) throw ApiError.notFound("Company not found.");
  if (changes.length) {
    if (body.isVerified !== undefined && body.isVerified !== current.isVerified) {
      const request = await CompanyVerification.findOne({ company: company._id });
      if (request) {
        const status = body.isVerified ? "approved" : "rejected";
        const note = body.isVerified ? "Approved by an administrator from company moderation." : "Verification revoked by an administrator from company moderation.";
        request.status = status; request.decisionNote = note; request.decidedBy = req.user!._id; request.decidedAt = new Date();
        request.history.push({ status, note, actor: req.user!._id, actorRole: "admin", changedAt: new Date() });
        await request.save();
      }
    }
    await logActivity(req.user, "company_moderated", `Company ${company.name}: ${changes.join(", ")}`, { type: "company", id: company._id });
  }
  res.json({ success: true, company });
});

// ---------------------------------------------------------------- jobs and internships

/** `internships` pins type=internship; `jobs` excludes it, mirroring the public /jobs and /internships split. */
export const listJobs = (kind: "jobs" | "internships") =>
  asyncHandler(async (req, res) => {
    const f = v.adminJobsQuery.parse(req.query);
    const filter: Record<string, unknown> = kind === "internships" ? { type: "internship" } : { type: f.type ?? { $ne: "internship" } };
    if (f.status) filter.status = f.status;
    if (f.blocked) filter.isBlocked = f.blocked === "true";
    if (f.category) filter.category = f.category;
    if (f.q) filter.title = rx(f.q);
    const [jobs, total] = await Promise.all([
      Job.find(filter).sort({ createdAt: -1, _id: -1 }).skip((f.page - 1) * f.limit).limit(f.limit)
        .select("title type category location status isBlocked publishedAt createdAt company postedBy skills").populate("company", "name slug").populate("postedBy", "name email"),
      Job.countDocuments(filter),
    ]);
    const appCounts = await countsBy(Application, "job", jobs.map((j) => j._id));
    res.json({ success: true, pagination: pageMeta(f.page, f.limit, total), jobs: jobs.map((j) => ({ ...j.toJSON(), applicationCount: appCounts.get(String(j._id)) ?? 0 })) });
  });

export const moderateJob = asyncHandler(async (req, res) => {
  const { isBlocked } = req.body as { isBlocked: boolean };
  const job = await Job.findById(objectId(req.params.id, "Job"));
  if (!job) throw ApiError.notFound("Job not found.");
  if (job.isBlocked !== isBlocked) {
    job.isBlocked = isBlocked;
    await job.save();
    await logActivity(req.user, "job_moderated", `${isBlocked ? "Blocked" : "Unblocked"} ${job.type === "internship" ? "internship" : "job"} "${job.title}"`, { type: "job", id: job._id });
  }
  res.json({ success: true, job });
});

// ---------------------------------------------------------------- applications

export const listApplications = asyncHandler(async (req, res) => {
  const f = v.adminApplicationsQuery.parse(req.query);
  const filter: Record<string, unknown> = {};
  if (f.status) filter.status = f.status;
  if (f.jobId) filter.job = Types.ObjectId.isValid(f.jobId) ? new Types.ObjectId(f.jobId) : new Types.ObjectId(); // invalid id -> no results
  if (f.scored) filter.matchScore = f.scored === "true" ? { $gte: 0 } : { $exists: false };
  if (f.q) {
    // matches the applicant's name/email or the job title
    const [users, jobs] = await Promise.all([
      User.find({ $or: [{ name: rx(f.q) }, { email: rx(f.q) }] }).select("_id").limit(200).lean(),
      Job.find({ title: rx(f.q) }).select("_id").limit(200).lean(),
    ]);
    filter.$or = [{ user: { $in: users.map((u) => u._id) } }, { job: { $in: jobs.map((j) => j._id) } }];
  }
  const order: Record<string, 1 | -1> = f.sort === "match" ? { matchScore: -1, createdAt: -1 } : { createdAt: -1 };
  const [applications, total] = await Promise.all([
    Application.find(filter).sort(order).skip((f.page - 1) * f.limit).limit(f.limit)
      .select("user job status matchScore matchingSkills missingSkills createdAt")
      .populate("user", "name email").populate({ path: "job", select: "title type company", populate: { path: "company", select: "name slug" } }),
    Application.countDocuments(filter),
  ]);
  res.json({ success: true, pagination: pageMeta(f.page, f.limit, total), applications });
});

// ---------------------------------------------------------------- skills

export const listSkills = asyncHandler(async (req, res) => {
  const f = v.adminSkillsQuery.parse(req.query);
  const filter: Record<string, unknown> = {};
  if (f.category) filter.category = f.category;
  if (f.active) filter.isActive = f.active === "true";
  if (f.q) filter.$or = [{ name: rx(f.q) }, { aliases: rx(f.q) }];
  const [skills, total, categories] = await Promise.all([
    Skill.find(filter).sort({ category: 1, name: 1 }).skip((f.page - 1) * f.limit).limit(f.limit),
    Skill.countDocuments(filter),
    Skill.aggregate<{ _id: string; n: number }>([{ $group: { _id: "$category", n: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
  ]);
  res.json({ success: true, pagination: pageMeta(f.page, f.limit, total), skills, categories: categories.map((c) => ({ category: c._id, count: c.n })) });
});

export const createSkill = asyncHandler(async (req, res) => {
  const b = req.body as { name: string; category: string; aliases: string[]; isActive: boolean };
  const nameKey = skillKey(b.name);
  let skill = await Skill.findOne({ nameKey });
  if (skill) {
    // Analytics can surface inactive catalogue entries as "not in catalogue".
    // Treat adding one as a reactivation, and make repeated clicks safe.
    if (!skill.isActive) {
      skill.isActive = true;
      await skill.save();
      await logActivity(req.user, "skill_updated", `Reactivated skill "${skill.name}"`, { type: "skill", id: skill._id });
    }
    res.json({ success: true, skill });
    return;
  }
  try {
    skill = await Skill.create({ name: b.name, nameKey, category: b.category, aliases: dedupe(b.aliases), isActive: b.isActive, createdBy: req.user!._id });
  } catch (err) {
    // Another admin may have added this name after the lookup above.
    if (!(err && typeof err === "object" && (err as { code?: number }).code === 11000)) throw err;
    skill = await Skill.findOne({ nameKey });
    if (!skill) throw err;
    if (!skill.isActive) {
      skill.isActive = true;
      await skill.save();
      await logActivity(req.user, "skill_updated", `Reactivated skill "${skill.name}"`, { type: "skill", id: skill._id });
    }
    res.json({ success: true, skill });
    return;
  }
  await logActivity(req.user, "skill_created", `Added skill "${skill.name}" (${skill.category})`, { type: "skill", id: skill._id });
  res.status(201).json({ success: true, skill });
});

export const updateSkill = asyncHandler(async (req, res) => {
  const b = req.body as { name?: string; category?: string; aliases?: string[]; isActive?: boolean };
  const id = objectId(req.params.id, "Skill");
  const current = await Skill.findById(id);
  if (!current) throw ApiError.notFound("Skill not found.");
  const update: Record<string, unknown> = {};
  if (b.name !== undefined) {
    const nextKey = skillKey(b.name);
    if (nextKey !== current.nameKey && await Skill.exists({ nameKey: nextKey, _id: { $ne: current._id } })) {
      throw ApiError.conflict(`"${b.name}" is already in the catalogue.`);
    }
    update.name = b.name;
    if (nextKey !== current.nameKey) update.nameKey = nextKey;
  }
  if (b.category !== undefined) update.category = b.category;
  if (b.aliases !== undefined) update.aliases = dedupe(b.aliases);
  if (b.isActive !== undefined) update.isActive = b.isActive;
  const skill = Object.keys(update).length
    ? await Skill.findByIdAndUpdate(id, { $set: update }, { new: true, runValidators: true })
    : current;
  if (!skill) throw ApiError.notFound("Skill not found.");
  await logActivity(req.user, "skill_updated", `Updated skill "${skill.name}"`, { type: "skill", id: skill._id });
  res.json({ success: true, skill });
});

export const deleteSkill = asyncHandler(async (req, res) => {
  const skill = await Skill.findById(objectId(req.params.id, "Skill"));
  if (!skill) throw ApiError.notFound("Skill not found.");
  await skill.deleteOne();
  await logActivity(req.user, "skill_deleted", `Deleted skill "${skill.name}"`, { type: "skill", id: skill._id });
  res.json({ success: true, message: "Skill deleted." });
});

/** The active catalogue in the format of ml/datasets/skills.custom.json, so it can be dropped into the ML service (it merges by name). */
export const exportSkills = asyncHandler(async (_req, res) => {
  const skills = await Skill.find({ isActive: true }).sort({ category: 1, name: 1 }).lean();
  res.json({
    version: 1,
    _comment: "Exported from the JobBridge admin panel. Save as ml/datasets/skills.custom.json and restart the ML service.",
    skills: skills.map((s) => ({ name: s.name, category: s.category, ...(s.aliases?.length ? { aliases: s.aliases } : {}) })),
  });
});

// ---------------------------------------------------------------- contact messages

export const listMessages = asyncHandler(async (req, res) => {
  const f = v.adminMessagesQuery.parse(req.query);
  const filter: Record<string, unknown> = f.status ? { status: f.status } : {};
  const [messages, total, grouped] = await Promise.all([
    ContactMessage.find(filter).sort({ createdAt: -1, _id: -1 }).skip((f.page - 1) * f.limit).limit(f.limit),
    ContactMessage.countDocuments(filter),
    ContactMessage.aggregate<{ _id: string; n: number }>([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
  ]);
  const counts = { new: 0, read: 0, resolved: 0 } as Record<string, number>;
  for (const g of grouped) counts[g._id] = g.n;
  res.json({ success: true, pagination: pageMeta(f.page, f.limit, total), messages, counts });
});

export const updateMessage = asyncHandler(async (req, res) => {
  const { status } = req.body as { status: "new" | "read" | "resolved" };
  const msg = await ContactMessage.findById(objectId(req.params.id, "Message"));
  if (!msg) throw ApiError.notFound("Message not found.");
  if (msg.status !== status) {
    msg.status = status;
    msg.handledBy = status === "new" ? undefined : req.user!._id;
    msg.handledAt = status === "new" ? undefined : new Date();
    await msg.save();
    await logActivity(req.user, "message_updated", `Marked message "${msg.subject}" as ${status}`, { type: "message", id: msg._id });
  }
  res.json({ success: true, message: msg });
});

export const deleteMessage = asyncHandler(async (req, res) => {
  const msg = await ContactMessage.findById(objectId(req.params.id, "Message"));
  if (!msg) throw ApiError.notFound("Message not found.");
  await msg.deleteOne();
  await logActivity(req.user, "message_deleted", `Deleted message "${msg.subject}"`, { type: "message", id: msg._id });
  res.json({ success: true, message: "Message deleted." });
});

// ---------------------------------------------------------------- activity log

export const listActivity = asyncHandler(async (req, res) => {
  const f = v.adminActivityQuery.parse(req.query);
  const filter: Record<string, unknown> = {};
  if (f.action) filter.action = f.action;
  if (f.actor) filter.actor = Types.ObjectId.isValid(f.actor) ? new Types.ObjectId(f.actor) : new Types.ObjectId();
  if (f.q) filter.summary = rx(f.q);
  const [entries, total] = await Promise.all([
    ActivityLog.find(filter).sort({ createdAt: -1, _id: -1 }).skip((f.page - 1) * f.limit).limit(f.limit),
    ActivityLog.countDocuments(filter),
  ]);
  res.json({ success: true, pagination: pageMeta(f.page, f.limit, total), entries, actions: ACTIVITY_ACTIONS });
});

// ---------------------------------------------------------------- analytics

export const getAnalytics = asyncHandler(async (req, res) => {
  const { days } = v.analyticsQuery.parse(req.query);
  const [totals, trends, distributions, skills, ml, mlService] = await Promise.all([
    analytics.overview(), analytics.trends(days), analytics.distributions(), analytics.skillStats(), analytics.mlStats(), checkHealth(),
  ]);
  res.json({ success: true, generatedAt: new Date().toISOString(), totals, trends, distributions, skills, ml, mlService });
});
