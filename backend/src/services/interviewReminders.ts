import { InterviewSchedule } from "../models/InterviewSchedule";
import { Application } from "../models/Application";
import { Job } from "../models/Job";
import { User } from "../models/User";
import { notify } from "./notifier";
import { sendInterviewEmail } from "./mailer";

/** One atomic claim per interview prevents duplicate reminders across API instances. Reminders are sent 24 hours before the meeting. */
export async function dispatchDueInterviewReminders(now = new Date()) {
  const due = await InterviewSchedule.find({ status: "confirmed", selectedSlot: { $gt: now, $lte: new Date(now.getTime() + 24 * 60 * 60_000) }, $or: [{ reminderSentAt: null }, { reminderSentAt: { $exists: false } }] }).select("_id").limit(100).lean();
  let claimed = 0;
  for (const row of due) {
    const claim = await InterviewSchedule.updateOne({ _id: row._id, status: "confirmed", selectedSlot: { $gt: now, $lte: new Date(now.getTime() + 24 * 60 * 60_000) }, $or: [{ reminderClaimedAt: null }, { reminderClaimedAt: { $exists: false } }], $and: [{ $or: [{ reminderSentAt: null }, { reminderSentAt: { $exists: false } }] }] }, { $set: { reminderClaimedAt: now } });
    if (!claim.modifiedCount) continue;
    claimed++;
    try {
      const interview = await InterviewSchedule.findById(row._id).lean();
      if (!interview?.selectedSlot) continue;
      const application = await Application.findById(interview.application).select("job").lean();
      const [candidate, recruiter, job] = await Promise.all([
        User.findById(interview.candidate).select("name email emailVerified notificationPreferences").lean(),
        User.findById(interview.recruiter).select("name email emailVerified notificationPreferences").lean(),
        Job.findById(application?.job).select("title").lean(),
      ]);
      if (!job) continue;
      for (const [user, route] of [[candidate, "/dashboard/applications"], [recruiter, "/recruiter/applications"]] as const) {
        if (!user) continue;
        await notify(user._id, "interview_reminder", "Interview reminder", `Your interview for ${job.title} is within 24 hours.`, route);
        if (user.emailVerified === true && user.notificationPreferences?.applicationRemindersEmail === true) await sendInterviewEmail(user.email, user.name, job.title, interview.selectedSlot, interview.timezone, interview.meetingInstructions, true, route);
      }
    } catch (error) { console.error("Interview reminder delivery failed:", error instanceof Error ? error.message : error); }
    finally { await InterviewSchedule.updateOne({ _id: row._id, reminderClaimedAt: now }, { $set: { reminderSentAt: now }, $unset: { reminderClaimedAt: 1 } }); }
  }
  return claimed;
}
