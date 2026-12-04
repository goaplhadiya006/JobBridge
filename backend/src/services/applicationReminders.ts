import { Application } from "../models/Application";
import { User } from "../models/User";
import { Job } from "../models/Job";
import { notify } from "./notifier";
import { sendApplicationReminderEmail } from "./mailer";

/** Claims due reminders atomically, giving at-most-once delivery across API instances. A claimed reminder is not retried: SMTP can't provide idempotent delivery. */
export async function dispatchDueApplicationReminders(now = new Date()) {
  const due = await Application.find({ "candidateTracker.reminderEnabled": true, "candidateTracker.reminderAt": { $lte: now }, $or: [{ "candidateTracker.reminderSentAt": { $exists: false } }, { "candidateTracker.reminderSentAt": null }] }).select("_id").limit(100).lean();
  let claimed = 0;
  for (const row of due) {
    const claim = await Application.updateOne({ _id: row._id, "candidateTracker.reminderEnabled": true, "candidateTracker.reminderAt": { $lte: now }, $or: [{ "candidateTracker.reminderSentAt": { $exists: false } }, { "candidateTracker.reminderSentAt": null }], $and: [{ $or: [{ "candidateTracker.reminderClaimedAt": { $exists: false } }, { "candidateTracker.reminderClaimedAt": null }] }] }, { $set: { "candidateTracker.reminderClaimedAt": now } });
    if (!claim.modifiedCount) continue;
    claimed++;
    try {
      const application = await Application.findById(row._id).select("user job candidateTracker").lean();
      if (!application) continue;
      const [user, job] = await Promise.all([User.findById(application.user).select("name email notificationPreferences").lean(), Job.findById(application.job).select("title").lean()]);
      const prefs = user?.notificationPreferences ?? { applicationRemindersInApp: true, applicationRemindersEmail: false };
      const channel = application.candidateTracker?.reminderChannel ?? "in_app";
      if (user && job && (channel === "in_app" || channel === "both") && prefs.applicationRemindersInApp !== false) {
        await notify(user._id, "application_reminder", "Application follow-up reminder", `Remember to follow up on your application for ${job.title}.`, "/dashboard/applications");
      }
      if (user && job && (channel === "email" || channel === "both") && prefs.applicationRemindersEmail === true) {
        await sendApplicationReminderEmail(user.email, user.name, job.title);
      }
    } catch (error) {
      console.error("Application reminder delivery failed:", error instanceof Error ? error.message : error);
    } finally {
      await Application.updateOne({ _id: row._id, "candidateTracker.reminderClaimedAt": now }, { $set: { "candidateTracker.reminderSentAt": now }, $unset: { "candidateTracker.reminderClaimedAt": 1 } });
    }
  }
  return claimed;
}
