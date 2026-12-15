import { Types } from "mongoose";
import { Company } from "../models/Company";
import { CompanyVerification } from "../models/CompanyVerification";
import { Job } from "../models/Job";
import { ModerationReport } from "../models/ModerationReport";
import { readFileBuffer } from "../services/fileStorage";
import { logActivity } from "../services/activity";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";
import { moderationReportSchema, moderationReportsQuery, moderationReportUpdateSchema, verificationDecisionSchema } from "../validators/admin.validators";
import { escapeRegex } from "../utils/slug";

const validId = (id: string, label: string) => { if (!Types.ObjectId.isValid(id)) throw ApiError.notFound(`${label} not found.`); return new Types.ObjectId(id); };

type CompanySignalTarget = { _id: Types.ObjectId; name: string; website?: string; owner: Types.ObjectId };
type JobSignalTarget = { _id: Types.ObjectId; title: string; location: string; company: Types.ObjectId | { _id: Types.ObjectId }; postedBy: Types.ObjectId };

async function companySignals(companyId: Types.ObjectId, knownCompany?: CompanySignalTarget | null) {
  const company = knownCompany === undefined ? await Company.findById(companyId).select("name website owner").lean() as CompanySignalTarget | null : knownCompany;
  if (!company) return [] as string[];
  const signals: string[] = [];
  let domain = "";
  try { if (company.website) domain = new URL(company.website).hostname.replace(/^www\./i, "").toLowerCase(); } catch { /* invalid legacy website is not a signal */ }
  const [nameMatches, sameDomain, recentJobs] = await Promise.all([
    Company.countDocuments({ _id: { $ne: companyId }, name: new RegExp(`^${escapeRegex(company.name)}$`, "i"), isBlocked: { $ne: true } }),
    domain ? Company.find({ _id: { $ne: companyId }, isBlocked: { $ne: true }, website: { $exists: true } }).select("website").lean() : Promise.resolve([]),
    Job.countDocuments({ postedBy: company.owner, createdAt: { $gte: new Date(Date.now() - 30 * 86400000) } }),
  ]);
  if (nameMatches) signals.push(`${nameMatches} other visible company profile(s) have the same name.`);
  if (domain) {
    const matches = sameDomain.filter((row) => { try { return new URL(row.website!).hostname.replace(/^www\./i, "").toLowerCase() === domain; } catch { return false; } }).length;
    if (matches) signals.push(`${matches} other visible company profile(s) list the same website domain.`);
  }
  if (recentJobs >= 10) signals.push(`${recentJobs} job postings were created by this recruiter in the last 30 days.`);
  return signals;
}

async function targetSignals(targetType: "job" | "company", targetId: Types.ObjectId, knownTarget?: JobSignalTarget | CompanySignalTarget | null) {
  if (targetType === "company") return companySignals(targetId, knownTarget as CompanySignalTarget | null | undefined);
  const job = knownTarget === undefined ? await Job.findById(targetId).select("title location company postedBy").lean() as JobSignalTarget | null : knownTarget as JobSignalTarget | null;
  if (!job) return [] as string[];
  const companyId = "_id" in job.company ? job.company._id : job.company;
  const since = new Date(Date.now() - 90 * 86400000);
  const [sameCompany, sameTitleLocation] = await Promise.all([
    Job.countDocuments({ _id: { $ne: job._id }, company: companyId, createdAt: { $gte: since }, title: new RegExp(`^${escapeRegex(job.title)}$`, "i") }),
    Job.countDocuments({ _id: { $ne: job._id }, createdAt: { $gte: since }, location: new RegExp(`^${escapeRegex(job.location)}$`, "i"), title: new RegExp(`^${escapeRegex(job.title)}$`, "i") }),
  ]);
  const signals: string[] = [];
  if (sameCompany) signals.push(`${sameCompany} recent posting(s) from this company use the same job title.`);
  if (sameTitleLocation > sameCompany) signals.push(`${sameTitleLocation} recent posting(s) across companies use the same title and location.`);
  return signals;
}

export const listVerifications = asyncHandler(async (req, res) => {
  const status = typeof req.query.status === "string" && ["pending", "approved", "rejected"].includes(req.query.status) ? req.query.status : undefined;
  if (req.query.status !== undefined && !status) throw ApiError.badRequest("Invalid verification status filter.");
  const page = Math.max(1, Math.min(100000, Number(req.query.page) || 1));
  const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 20));
  const filter = status ? { status } : {};
  const [items, total] = await Promise.all([
    CompanyVerification.find(filter).select("company submittedBy status documentName requestNote decisionNote decidedBy decidedAt history createdAt updatedAt")
      .sort({ createdAt: 1, _id: 1 }).skip((page - 1) * limit).limit(limit)
      .populate({ path: "company", select: "name slug website industry location isVerified" })
      .populate({ path: "submittedBy", select: "name email" }).populate({ path: "history.actor", select: "name role" }).lean(),
    CompanyVerification.countDocuments(filter),
  ]);
  const output = await Promise.all(items.map(async (item) => ({ ...item, reviewSignals: item.company?._id ? await companySignals(new Types.ObjectId(String(item.company._id))) : [] })));
  res.json({ success: true, requests: output, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

export const getVerificationDocument = asyncHandler(async (req, res) => {
  const id = validId(req.params.id, "Verification request");
  const request = await CompanyVerification.findById(id).select("+documentKey documentName");
  if (!request) throw ApiError.notFound("Verification document not found.");
  const file = await readFileBuffer(request.documentKey);
  if (!file) throw ApiError.notFound("Verification document is no longer available.");
  const filename = request.documentName.replace(/[\r\n"\\]/g, "_");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(file);
});

export const decideVerification = asyncHandler(async (req, res) => {
  const parsed = verificationDecisionSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest("Choose approved or rejected and provide a valid note.", parsed.error.flatten());
  const request = await CompanyVerification.findById(validId(req.params.id, "Verification request"));
  if (!request) throw ApiError.notFound("Verification request not found.");
  if (request.status !== "pending") throw ApiError.conflict("Only pending verification requests can be reviewed.");
  const company = await Company.findById(request.company);
  if (!company) throw ApiError.notFound("Company not found.");
  const status = parsed.data.status;
  const now = new Date();
  request.status = status; request.decisionNote = parsed.data.note; request.decidedBy = req.user!._id; request.decidedAt = now;
  request.history.push({ status, note: parsed.data.note, actor: req.user!._id, actorRole: "admin", changedAt: now });
  await request.save();
  await Company.updateOne({ _id: company._id }, { $set: { isVerified: status === "approved" } }, { runValidators: true });
  company.isVerified = status === "approved";
  await logActivity(req.user, "company_verification_decided", `${status === "approved" ? "Approved" : "Rejected"} verification for ${company.name}`, { type: "company_verification", id: request._id });
  res.json({ success: true, request: request.toJSON(), company: { _id: company._id, isVerified: company.isVerified } });
});

export const createReport = asyncHandler(async (req, res) => {
  const parsed = moderationReportSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest("The report is invalid.", parsed.error.flatten());
  const { targetType, targetId, reason, details } = parsed.data;
  const id = new Types.ObjectId(targetId);
  if (targetType === "job") {
    const job = await Job.findOne({ _id: id, status: "published", isBlocked: { $ne: true }, $or: [{ deadline: { $exists: false } }, { deadline: null }, { deadline: { $gte: new Date() } }] }).select("_id");
    if (!job) throw ApiError.notFound("Job not found.");
  } else if (!await Company.exists({ _id: id, isBlocked: { $ne: true } })) throw ApiError.notFound("Company not found.");
  const since = new Date(Date.now() - 7 * 86400000);
  if (await ModerationReport.exists({ reporter: req.user!._id, targetType, target: id, createdAt: { $gte: since } })) throw ApiError.conflict("You have already reported this listing recently.");
  const week = Math.floor(Date.now() / (7 * 86400000));
  const dedupeWindow = new Date(week * 7 * 86400000);
  let report;
  try { report = await ModerationReport.create({ reporter: req.user!._id, targetType, target: id, dedupeWindow, reason, details, status: "pending", history: [{ status: "pending", actor: req.user!._id }] }); }
  catch (error) { if ((error as { code?: number })?.code === 11000) throw ApiError.conflict("You have already reported this listing recently."); throw error; }
  await logActivity(req.user, "moderation_report_submitted", `Reported a ${targetType} for ${reason}`, { type: "moderation_report", id: report._id });
  res.status(201).json({ success: true, report: { _id: report._id, status: report.status, createdAt: report.createdAt } });
});

export const listReports = asyncHandler(async (req, res) => {
  const f = moderationReportsQuery.safeParse(req.query);
  if (!f.success) throw ApiError.badRequest("Invalid moderation queue filters.", f.error.flatten());
  const filter: Record<string, unknown> = {};
  if (f.data.status) filter.status = f.data.status;
  if (f.data.targetType) filter.targetType = f.data.targetType;
  const [items, total] = await Promise.all([
    ModerationReport.find(filter).sort({ createdAt: -1, _id: -1 }).skip((f.data.page - 1) * f.data.limit).limit(f.data.limit)
      .populate({ path: "reporter", select: "name email" }).populate({ path: "history.actor", select: "name role" }).lean(),
    ModerationReport.countDocuments(filter),
  ]);
  const jobIds = [...new Map(items.filter((item) => item.targetType === "job").map((item) => [String(item.target), item.target])).values()];
  const companyIds = [...new Map(items.filter((item) => item.targetType === "company").map((item) => [String(item.target), item.target])).values()];
  const [jobTargets, companyTargets] = await Promise.all([
    jobIds.length ? Job.find({ _id: { $in: jobIds } }).select("title location company status isBlocked postedBy").populate("company", "name slug").lean() : Promise.resolve([]),
    companyIds.length ? Company.find({ _id: { $in: companyIds } }).select("name slug website isVerified isBlocked owner").lean() : Promise.resolve([]),
  ]);
  const targets = new Map<string, JobSignalTarget | CompanySignalTarget>([
    ...jobTargets.map((target) => [String(target._id), target as unknown as JobSignalTarget] as const),
    ...companyTargets.map((target) => [String(target._id), target as unknown as CompanySignalTarget] as const),
  ]);
  const signalCache = new Map<string, Promise<string[]>>();
  const reports = await Promise.all(items.map(async (item) => {
    const target = targets.get(String(item.target)) ?? null;
    const key = `${item.targetType}:${String(item.target)}`;
    let pendingSignals = signalCache.get(key);
    if (!pendingSignals) {
      pendingSignals = target ? targetSignals(item.targetType, new Types.ObjectId(String(item.target)), target) : Promise.resolve(["Reported item has since been removed."]);
      signalCache.set(key, pendingSignals);
    }
    const signals = await pendingSignals;
    const publicTarget = target && item.targetType === "job"
      ? { _id: target._id, title: (target as JobSignalTarget).title, location: (target as JobSignalTarget).location, company: (target as JobSignalTarget & { status?: string; isBlocked?: boolean }).company, status: (target as JobSignalTarget & { status?: string }).status, isBlocked: (target as JobSignalTarget & { isBlocked?: boolean }).isBlocked }
      : target && item.targetType === "company"
        ? { _id: target._id, name: (target as CompanySignalTarget & { slug?: string; isVerified?: boolean; isBlocked?: boolean }).name, slug: (target as CompanySignalTarget & { slug?: string }).slug, website: (target as CompanySignalTarget).website, isVerified: (target as CompanySignalTarget & { isVerified?: boolean }).isVerified, isBlocked: (target as CompanySignalTarget & { isBlocked?: boolean }).isBlocked }
        : null;
    return { ...item, target: publicTarget, reviewSignals: signals };
  }));
  res.json({ success: true, reports, pagination: { page: f.data.page, limit: f.data.limit, total, pages: Math.ceil(total / f.data.limit) } });
});

export const reviewReport = asyncHandler(async (req, res) => {
  const parsed = moderationReportUpdateSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest("The moderation update is invalid.", parsed.error.flatten());
  const report = await ModerationReport.findById(validId(req.params.id, "Report"));
  if (!report) throw ApiError.notFound("Report not found.");
  if (report.status === "actioned" || report.status === "dismissed") throw ApiError.conflict("This report has already been closed.");
  let blockedTarget = false;
  if (parsed.data.status === "actioned") {
    const result = report.targetType === "job"
      ? await Job.updateOne({ _id: report.target, isBlocked: { $ne: true } }, { $set: { isBlocked: true } })
      : await Company.updateOne({ _id: report.target, isBlocked: { $ne: true } }, { $set: { isBlocked: true } });
    blockedTarget = result.modifiedCount > 0;
  }
  const now = new Date();
  report.status = parsed.data.status; report.moderationNote = parsed.data.note;
  report.history.push({ status: parsed.data.status, note: parsed.data.note, actor: req.user!._id, changedAt: now });
  await report.save();
  if (parsed.data.status === "actioned" && blockedTarget) {
    if (report.targetType === "job") {
      const job = await Job.findById(report.target);
      if (job) await logActivity(req.user, "job_moderated", `Blocked job after report review: ${job.title}`, { type: "job", id: job._id });
    } else {
      const company = await Company.findById(report.target);
      if (company) await logActivity(req.user, "company_moderated", `Blocked company after report review: ${company.name}`, { type: "company", id: company._id });
    }
  }
  await logActivity(req.user, "moderation_report_reviewed", `Marked ${report.targetType} report ${parsed.data.status}`, { type: "moderation_report", id: report._id });
  res.json({ success: true, report });
});


