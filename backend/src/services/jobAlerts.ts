import { createHmac, timingSafeEqual } from "node:crypto";
import { Types } from "mongoose";
import { env } from "../config/env";
import { Job } from "../models/Job";
import { Company } from "../models/Company";
import type { IJobAlert } from "../models/JobAlert";
import { JobAlert } from "../models/JobAlert";
import { JobAlertDelivery } from "../models/JobAlertDelivery";
import { Notification } from "../models/Notification";
import { User } from "../models/User";
import { ApiError } from "../utils/ApiError";
import { sendJobAlertDigestEmail } from "./mailer";

const MAX_JOBS_PER_SCAN = 100;
const MAX_ALERTS_PER_DISPATCH = 100;
const CLAIM_LEASE_MS = 10 * 60 * 1000;
const MAX_DELIVERY_ATTEMPTS = 5;
const RETRY_MINUTES = [1, 5, 15, 60, 240];
const LOW_OBJECT_ID = new Types.ObjectId("000000000000000000000000");

type MatchJob = {
  _id: Types.ObjectId; title: string; skills: string[]; location: string; workplaceType?: string; isRemote: boolean;
  experienceLevel: string; type: string; salary?: { min?: number; max?: number; currency?: string; period?: string };
};

export function matchesJobAlert(alert: Pick<IJobAlert, "title" | "skills" | "location" | "workplaceType" | "experienceLevel" | "employmentType" | "salary">, job: MatchJob): boolean {
  if (alert.title && !job.title.toLowerCase().includes(alert.title.toLowerCase())) return false;
  if (alert.skills.length && !alert.skills.some((skill) => job.skills.some((have) => have.toLowerCase() === skill.toLowerCase()))) return false;
  if (alert.location && !job.location.toLowerCase().includes(alert.location.toLowerCase())) return false;
  const workplace = job.workplaceType ?? (job.isRemote ? "remote" : "onsite");
  if (alert.workplaceType !== "any" && alert.workplaceType !== workplace) return false;
  if (alert.experienceLevel && alert.experienceLevel !== job.experienceLevel) return false;
  if (alert.employmentType && alert.employmentType !== job.type) return false;
  if (alert.salary?.currency) {
    const wanted = alert.salary;
    const offered = job.salary;
    if (!offered || offered.currency?.toUpperCase() !== wanted.currency.toUpperCase() || offered.period !== wanted.period) return false;
    if (wanted.min !== undefined && (offered.max === undefined || offered.max < wanted.min)) return false;
    if (wanted.max !== undefined && (offered.min === undefined || offered.min > wanted.max)) return false;
  }
  return true;
}

export function nextDigestDate(from: Date, frequency: "daily" | "weekly"): Date {
  return new Date(from.getTime() + (frequency === "daily" ? 24 : 7 * 24) * 60 * 60 * 1000);
}

function claimIsStale(now: Date) { return new Date(now.getTime() - CLAIM_LEASE_MS); }
function addMinutes(now: Date, minutes: number) { return new Date(now.getTime() + minutes * 60 * 1000); }
export function retryDelayMinutes(attempt: number) { return RETRY_MINUTES[Math.min(Math.max(0, attempt - 1), RETRY_MINUTES.length - 1)]; }

export function jobAlertUnsubscribeToken(alertId: string) {
  return createHmac("sha256", env.JWT_SECRET).update(`job-alert-unsubscribe:${alertId}`).digest("hex");
}

export function isValidJobAlertUnsubscribeToken(alertId: string, token: string) {
  if (!/^[a-f0-9]{64}$/i.test(token)) return false;
  const expected = Buffer.from(jobAlertUnsubscribeToken(alertId), "hex");
  const supplied = Buffer.from(token, "hex");
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

async function createDeliveries(alert: IJobAlert, jobs: MatchJob[], user: { notificationPreferences?: IJobAlertUserPrefs }) {
  const prefs = user.notificationPreferences ?? {};
  const channels: ("in_app" | "email")[] = [];
  if (alert.inAppEnabled && prefs.jobAlertsInApp !== false) channels.push("in_app");
  if (alert.emailEnabled && prefs.jobAlertsEmail !== false) channels.push("email");
  if (!channels.length || !jobs.length) return;
  const now = new Date();
  await JobAlertDelivery.bulkWrite(jobs.flatMap((job) => channels.map((channel) => ({
    updateOne: {
      filter: { alert: alert._id, job: job._id, channel },
      update: { $setOnInsert: { alert: alert._id, job: job._id, user: alert.user, channel, state: "pending", attempts: 0, nextAttemptAt: now } },
      upsert: true,
    },
  }))), { ordered: false });
}

interface IJobAlertUserPrefs { jobAlertsInApp?: boolean; jobAlertsEmail?: boolean }

async function sendInApp(alert: IJobAlert, now: Date) {
  const due = await JobAlertDelivery.find({ alert: alert._id, channel: "in_app", state: "pending", nextAttemptAt: { $lte: now } }).sort({ createdAt: 1 }).limit(100).select("_id").lean();
  for (const row of due) {
    const claim = await JobAlertDelivery.updateOne({ _id: row._id, state: "pending", $or: [{ claimedAt: { $exists: false } }, { claimedAt: null }, { claimedAt: { $lt: claimIsStale(now) } }] }, { $set: { claimedAt: now } });
    if (!claim.modifiedCount) continue;
    const delivery = await JobAlertDelivery.findById(row._id).lean();
    if (!delivery) continue;
    try {
      const [user, job] = await Promise.all([
        User.findById(delivery.user).select("notificationPreferences").lean(),
        Job.findOne({ _id: delivery.job, status: "published", isBlocked: { $ne: true } }).select("title").lean(),
      ]);
      if (!user || user.notificationPreferences?.jobAlertsInApp === false || !job) {
        await JobAlertDelivery.updateOne({ _id: row._id, claimedAt: now }, { $set: { state: "skipped" }, $unset: { claimedAt: 1 } });
        continue;
      }
      const dedupeKey = `job-alert:${String(alert._id)}:${String(delivery.job)}:in_app`;
      try {
        await Notification.updateOne({ dedupeKey }, { $setOnInsert: { user: delivery.user, type: "job_alert", title: "A job matches your alert", message: `${job.title} matches one of your saved job alerts.`, link: `/jobs/${String(delivery.job)}`, isRead: false, dedupeKey } }, { upsert: true });
      } catch (error) {
        if (!(error && typeof error === "object" && "code" in error && error.code === 11000)) throw error;
      }
      await JobAlertDelivery.updateOne({ _id: row._id, claimedAt: now }, { $set: { state: "sent", sentAt: now }, $unset: { claimedAt: 1 } });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 409) {
        await JobAlertDelivery.updateOne({ _id: row._id, claimedAt: now }, { $set: { state: "sent", sentAt: now }, $unset: { claimedAt: 1 } });
        continue;
      }
      const attempts = delivery.attempts + 1;
      await JobAlertDelivery.updateOne({ _id: row._id, claimedAt: now }, { $set: { attempts, state: attempts >= MAX_DELIVERY_ATTEMPTS ? "failed" : "pending", nextAttemptAt: addMinutes(now, retryDelayMinutes(attempts)) }, $unset: { claimedAt: 1 } });
      console.error("Job alert in-app delivery failed:", error instanceof Error ? error.message : error);
    }
  }
}

async function sendDigest(alert: IJobAlert, now: Date) {
  if (!alert.emailEnabled || alert.nextDigestAt > now) return;
  const claim = await JobAlert.findOneAndUpdate({ _id: alert._id, status: "active", emailEnabled: true, nextDigestAt: { $lte: now }, $or: [{ digestClaimedAt: { $exists: false } }, { digestClaimedAt: null }, { digestClaimedAt: { $lt: claimIsStale(now) } }] }, { $set: { digestClaimedAt: now } }, { new: true });
  if (!claim) return;
  const deliveries = await JobAlertDelivery.find({ alert: claim._id, channel: "email", state: "pending", nextAttemptAt: { $lte: now } }).sort({ createdAt: 1 }).limit(30).populate({ path: "job", match: { status: "published", isBlocked: { $ne: true } }, select: "title location company" }).lean();
  try {
    const user = await User.findOne({ _id: claim.user, role: "job_seeker", emailVerified: true }).select("name email notificationPreferences").lean();
    if (!user || user.notificationPreferences?.jobAlertsEmail === false) {
      await JobAlertDelivery.updateMany({ _id: { $in: deliveries.map((item) => item._id) }, state: "pending" }, { $set: { state: "skipped" } });
    } else if (deliveries.length) {
      const ready = deliveries.filter((item) => item.job).map((item) => {
        const job = item.job as unknown as { _id: Types.ObjectId; title: string; location: string; company?: { name?: string } };
        return { id: item._id, title: job.title, location: job.location, company: job.company?.name ?? "Company", url: `${env.CLIENT_URL.split(",")[0].replace(/\/$/, "")}/jobs/${String(job._id)}` };
      });
      if (ready.length) {
        const unsubscribeUrl = `${env.CLIENT_URL.split(",")[0].replace(/\/$/, "")}/unsubscribe-job-alert/${String(claim._id)}#token=${jobAlertUnsubscribeToken(String(claim._id))}`;
        const sent = await sendJobAlertDigestEmail(user.email, user.name, claim.frequency, ready, unsubscribeUrl);
        if (!sent) throw new Error("Digest email could not be sent.");
        await JobAlertDelivery.updateMany({ _id: { $in: ready.map((item) => item.id) }, state: "pending" }, { $set: { state: "sent", sentAt: now } });
      }
    }
    await JobAlert.updateOne({ _id: claim._id, digestClaimedAt: now }, { $set: { nextDigestAt: nextDigestDate(now, claim.frequency), digestAttempts: 0 }, $unset: { digestClaimedAt: 1 } });
  } catch (error) {
    const attempts = claim.digestAttempts + 1;
    const retryAt = attempts >= MAX_DELIVERY_ATTEMPTS ? nextDigestDate(now, claim.frequency) : addMinutes(now, retryDelayMinutes(attempts));
    if (attempts >= MAX_DELIVERY_ATTEMPTS) await JobAlertDelivery.updateMany({ alert: claim._id, channel: "email", state: "pending" }, { $set: { state: "failed" } });
    await JobAlert.updateOne({ _id: claim._id, digestClaimedAt: now }, { $set: { digestAttempts: attempts, nextDigestAt: retryAt }, $unset: { digestClaimedAt: 1 } });
    console.error("Job alert digest failed:", error instanceof Error ? error.message : error);
  }
}

async function dispatchAlert(alert: IJobAlert, now: Date) {
  const claimed = await JobAlert.findOneAndUpdate({ _id: alert._id, status: "active", $or: [{ dispatchClaimedAt: { $exists: false } }, { dispatchClaimedAt: null }, { dispatchClaimedAt: { $lt: claimIsStale(now) } }] }, { $set: { dispatchClaimedAt: now } }, { new: true });
  if (!claimed) return { scanned: 0, matched: 0 };
  let scanned = 0;
  let matched = 0;
  try {
    const user = await User.findById(claimed.user).select("notificationPreferences").lean();
    if (!user) return { scanned, matched };
    const cursorDate = claimed.lastScannedAt;
    const cursorId = claimed.lastScannedJobId ?? LOW_OBJECT_ID;
    const jobs = await Job.find({
      status: "published", isBlocked: { $ne: true },
      $and: [{ $or: [{ deadline: { $exists: false } }, { deadline: null }, { deadline: { $gte: now } }] }],
      $or: [{ publishedAt: { $gt: cursorDate } }, { publishedAt: cursorDate, _id: { $gt: cursorId } }],
    }).sort({ publishedAt: 1, _id: 1 }).limit(MAX_JOBS_PER_SCAN).populate({ path: "company", select: "name" }).lean();
    scanned = jobs.length;
    const companyIds = [...new Set(jobs.map((job) => String((job.company as unknown as { _id?: unknown })?._id ?? job.company)))];
    const blockedIds = (await Company.find({ _id: { $in: companyIds }, isBlocked: true }).distinct("_id")).map(String);
    const found = jobs.filter((job) => {
      const companyId = String((job.company as unknown as { _id?: unknown })?._id ?? job.company);
      return !blockedIds.includes(companyId) && matchesJobAlert(claimed, { ...job, company: undefined } as unknown as MatchJob);
    });
    matched = found.length;
    await createDeliveries(claimed, found as unknown as MatchJob[], user as { notificationPreferences?: IJobAlertUserPrefs });
    await sendInApp(claimed, now);
    await sendDigest(claimed, now);
    if (jobs.length) {
      const last = jobs[jobs.length - 1];
      await JobAlert.updateOne({ _id: claimed._id, dispatchClaimedAt: now }, { $set: { lastScannedAt: last.publishedAt ?? cursorDate, lastScannedJobId: last._id } });
    }
    await JobAlert.updateOne({ _id: claimed._id, dispatchClaimedAt: now }, { $set: { lastDispatchedAt: now } });
    return { scanned, matched, claimed: true };
  } finally {
    await JobAlert.updateOne({ _id: claimed._id, dispatchClaimedAt: now }, { $unset: { dispatchClaimedAt: 1 } });
  }
}

export async function dispatchJobAlerts(now = new Date()) {
  const due = await JobAlert.find({ status: "active", $or: [{ dispatchClaimedAt: { $exists: false } }, { dispatchClaimedAt: null }, { dispatchClaimedAt: { $lt: claimIsStale(now) } }] }).sort({ lastDispatchedAt: 1, createdAt: 1 }).limit(MAX_ALERTS_PER_DISPATCH).lean();
  let alertsClaimed = 0;
  let jobsScanned = 0;
  let matches = 0;
  for (const alert of due) {
    let result: { scanned: number; matched: number; claimed?: boolean } = { scanned: 0, matched: 0 };
    try { result = await dispatchAlert(alert, now); }
    catch (error) { console.error("Job alert dispatch failed:", error instanceof Error ? error.message : error); }
    if (result.claimed) alertsClaimed++;
    jobsScanned += result.scanned;
    matches += result.matched;
  }
  return { alertsConsidered: due.length, alertsClaimed, jobsScanned, matches };
}

export { LOW_OBJECT_ID };
