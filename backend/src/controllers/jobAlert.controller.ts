import { Types } from "mongoose";
import { JobAlert } from "../models/JobAlert";
import { JobAlertDelivery } from "../models/JobAlertDelivery";
import { User } from "../models/User";
import { isValidJobAlertUnsubscribeToken } from "../services/jobAlerts";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";
import { createJobAlertSchema, unsubscribeSchema, updateJobAlertSchema } from "../validators/jobAlert.validators";

const asPublic = (alert: any) => ({
  _id: String(alert._id), title: alert.title, skills: alert.skills, location: alert.location ?? "",
  workplaceType: alert.workplaceType, experienceLevel: alert.experienceLevel ?? "", employmentType: alert.employmentType ?? "",
  salary: alert.salary?.currency ? alert.salary : null, frequency: alert.frequency,
  inAppEnabled: alert.inAppEnabled, emailEnabled: alert.emailEnabled,
  emailUnsubscribed: Boolean(alert.emailUnsubscribedAt), status: alert.status,
  createdAt: alert.createdAt, updatedAt: alert.updatedAt,
});

async function requireVerifiedForEmail(userId: string, emailEnabled: boolean) {
  if (!emailEnabled) return;
  const user = await User.findById(userId).select("emailVerified").lean();
  if (user?.emailVerified !== true) throw ApiError.badRequest("Verify your email before enabling job alert emails.");
}

export const listJobAlerts = asyncHandler(async (req, res) => {
  const alerts = await JobAlert.find({ user: req.user!._id }).sort({ createdAt: -1 }).limit(10).lean();
  res.json({ success: true, alerts: alerts.map(asPublic) });
});

export const createJobAlert = asyncHandler(async (req, res) => {
  const input = createJobAlertSchema.parse(req.body);
  const userId = String(req.user!._id);
  await requireVerifiedForEmail(userId, input.emailEnabled);
  if (await JobAlert.countDocuments({ user: req.user!._id }) >= 10) throw ApiError.conflict("You can save up to 10 job alerts.");
  const now = new Date();
  const alert = await JobAlert.create({
    ...input, user: req.user!._id, location: input.location || undefined, salary: input.salary ?? undefined,
    lastScannedAt: now, lastScannedJobId: new Types.ObjectId("000000000000000000000000"),
    nextDigestAt: new Date(now.getTime() + (input.frequency === "daily" ? 86400000 : 604800000)),
  });
  res.status(201).json({ success: true, alert: asPublic(alert) });
});

export const updateJobAlert = asyncHandler(async (req, res) => {
  if (!Types.ObjectId.isValid(req.params.id)) throw ApiError.notFound("Job alert not found.");
  const input = updateJobAlertSchema.parse(req.body);
  const alert = await JobAlert.findOne({ _id: req.params.id, user: req.user!._id });
  if (!alert) throw ApiError.notFound("Job alert not found.");
  const nextEmailEnabled = input.emailEnabled ?? alert.emailEnabled;
  await requireVerifiedForEmail(String(req.user!._id), nextEmailEnabled);
  if (input.emailEnabled === true) alert.emailUnsubscribedAt = undefined;
  if (input.salary !== undefined) alert.salary = input.salary ?? undefined;
  if (input.location !== undefined) alert.location = input.location || undefined;
  if (input.title !== undefined) alert.title = input.title;
  if (input.skills !== undefined) alert.skills = input.skills;
  if (input.workplaceType !== undefined) alert.workplaceType = input.workplaceType;
  if (input.experienceLevel !== undefined) alert.experienceLevel = input.experienceLevel ?? undefined;
  if (input.employmentType !== undefined) alert.employmentType = input.employmentType ?? undefined;
  if (input.frequency !== undefined && input.frequency !== alert.frequency) {
    alert.frequency = input.frequency;
    alert.nextDigestAt = new Date(Date.now() + (input.frequency === "daily" ? 86400000 : 604800000));
    alert.digestAttempts = 0;
  }
  if (input.inAppEnabled !== undefined) alert.inAppEnabled = input.inAppEnabled;
  if (input.emailEnabled !== undefined) alert.emailEnabled = input.emailEnabled;
  if (input.status !== undefined) alert.status = input.status;
  if (!alert.title && !alert.skills.length && !alert.location && alert.workplaceType === "any" && !alert.experienceLevel && !alert.employmentType && !alert.salary) {
    throw ApiError.badRequest("An alert must keep at least one matching filter.");
  }
  await alert.save();
  res.json({ success: true, alert: asPublic(alert) });
});

export const deleteJobAlert = asyncHandler(async (req, res) => {
  if (!Types.ObjectId.isValid(req.params.id)) throw ApiError.notFound("Job alert not found.");
  const alert = await JobAlert.findOneAndDelete({ _id: req.params.id, user: req.user!._id });
  if (!alert) throw ApiError.notFound("Job alert not found.");
  // Keep already delivered in-app notifications, but remove pending and historical deduplication records.
  await JobAlertDelivery.deleteMany({ alert: alert._id });
  res.json({ success: true, deleted: true });
});

export const unsubscribeJobAlert = asyncHandler(async (req, res) => {
  if (!Types.ObjectId.isValid(req.params.id)) throw ApiError.notFound("Job alert not found.");
  const { token } = unsubscribeSchema.parse(req.body);
  if (!isValidJobAlertUnsubscribeToken(req.params.id, token)) throw ApiError.forbidden("This unsubscribe link is invalid.");
  const alert = await JobAlert.findById(req.params.id);
  if (!alert) throw ApiError.notFound("Job alert not found.");
  alert.emailEnabled = false;
  alert.emailUnsubscribedAt = new Date();
  await alert.save();
  res.json({ success: true, unsubscribed: true });
});
