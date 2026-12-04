import { Types } from "mongoose";
import { InterviewSchedule, InterviewSlotLock } from "../models/InterviewSchedule";
import { notify } from "./notifier";

/** When an application closes, cancel any pending/confirmed interview and free its unique time locks. */
export async function cancelInterviewForClosedApplication(applicationId: Types.ObjectId, actorId: Types.ObjectId, jobTitle: string, reason: string) {
  const schedule = await InterviewSchedule.findOne({ application: applicationId, status: { $in: ["proposed", "confirmed"] } });
  if (!schedule) return false;
  const now = new Date();
  const changed = await InterviewSchedule.findOneAndUpdate({ _id: schedule._id, __v: schedule.__v, status: { $in: ["proposed", "confirmed"] } }, {
    $set: { status: "cancelled", cancelledAt: now, cancelledBy: actorId },
    $push: { audit: { actor: actorId, action: "cancelled", at: now, note: reason, previousSlot: schedule.selectedSlot } },
    $inc: { __v: 1 },
  }, { new: true });
  if (!changed) return false;
  await InterviewSlotLock.deleteMany({ schedule: schedule._id });
  const message = `The interview for ${jobTitle} was cancelled because the application is now ${reason}.`;
  await Promise.all([
    notify(schedule.candidate, "interview_update", "Interview cancelled", message, "/dashboard/applications"),
    notify(schedule.recruiter, "interview_update", "Interview cancelled", message, "/recruiter/interviews"),
  ]);
  return true;
}
