
import { randomUUID } from "node:crypto";
import { Types } from "mongoose";
import { Application } from "../models/Application";
import { InterviewSchedule, InterviewSlotLock, IInterviewSchedule } from "../models/InterviewSchedule";
import { Job } from "../models/Job";
import { User } from "../models/User";
import { notify } from "../services/notifier";
import { sendInterviewEmail } from "../services/mailer";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";
import { acceptInterviewSchema, cancelInterviewSchema, proposeInterviewSchema } from "../validators/interview.validators";

const interval = 15 * 60_000;

function buckets(start: Date, duration: number) {
  const first = Math.floor(start.getTime() / interval) * interval;
  return Array.from({ length: duration / 15 }, (_, i) => new Date(first + i * interval));
}

async function applicationContext(id: string, actor: { _id: Types.ObjectId; role: string }) {
  if (!Types.ObjectId.isValid(id)) throw ApiError.notFound("Application not found.");

  const application = await Application.findById(id).select("user job");
  const job = application ? await Job.findById(application.job).select("title postedBy company") : null;

  if (!application || !job) throw ApiError.notFound("Application not found.");

  const isCandidate = application.user.equals(actor._id);
  const isRecruiter = job.postedBy.equals(actor._id);

  if (!isCandidate && !isRecruiter && actor.role !== "admin") {
    throw ApiError.notFound("Application not found.");
  }

  if (actor.role === "recruiter" && isRecruiter) {
    // Match the existing application access rule, and verify the owning company relationship too.
    const company = await import("../models/Company.js").then(({ Company }) =>
      Company.findOne({ _id: job.company, owner: actor._id }).select("_id")
    );

    if (!company) throw ApiError.notFound("Application not found.");
  }

  return { application, job, isCandidate, isRecruiter };
}

function serialize(schedule: IInterviewSchedule | null) {
  return schedule ? schedule : null;
}

async function sendUpdates(
  schedule: IInterviewSchedule,
  jobTitle: string,
  action: "proposed" | "confirmed" | "cancelled"
) {
  const [candidate, recruiter] = await Promise.all([
    User.findById(schedule.candidate).select("name email emailVerified notificationPreferences").lean(),
    User.findById(schedule.recruiter).select("name email emailVerified notificationPreferences").lean(),
  ]);

  const people = [candidate, recruiter].filter(Boolean) as NonNullable<typeof candidate>[];

  const title =
    action === "confirmed"
      ? "Interview confirmed"
      : action === "cancelled"
        ? "Interview cancelled"
        : "Interview time proposed";

  const message =
    action === "confirmed"
      ? `An interview for ${jobTitle} is scheduled.`
      : action === "cancelled"
        ? `The interview for ${jobTitle} was cancelled.`
        : `Interview time options are available for ${jobTitle}.`;

  await Promise.all(
    people.map(async (person) => {
      const route = person._id.equals(schedule.candidate)
        ? "/dashboard/applications"
        : "/recruiter/applications";

      await notify(person._id, "interview_update", title, message, route);

      if (
        action === "confirmed" &&
        person.emailVerified === true &&
        person.notificationPreferences?.applicationRemindersEmail === true
      ) {
        const start = schedule.selectedSlot ?? schedule.slots[0]?.startAt;

        if (start) {
          void sendInterviewEmail(
            person.email,
            person.name,
            jobTitle,
            start,
            schedule.timezone,
            schedule.meetingInstructions,
            false,
            route
          );
        }
      }
    })
  );
}

export const getMyInterviews = asyncHandler(async (req, res) => {
  const schedules = await InterviewSchedule.find({ candidate: req.user!._id })
    .sort({ updatedAt: -1 })
    .lean();

  res.json({ success: true, interviews: schedules });
});

export const getRecruiterInterviews = asyncHandler(async (req, res) => {
  const interviews = await InterviewSchedule.find({ recruiter: req.user!._id })
    .sort({ selectedSlot: 1, updatedAt: -1 })
    .limit(200)
    .populate({
      path: "application",
      select: "user job status",
      populate: [
        { path: "user", select: "name headline" },
        {
          path: "job",
          select: "title company",
          populate: { path: "company", select: "name" },
        },
      ],
    })
    .lean();

  res.json({ success: true, interviews });
});

export const getInterview = asyncHandler(async (req, res) => {
  await applicationContext(req.params.id, req.user!);

  const schedule = await InterviewSchedule.findOne({
    application: req.params.id,
  }).lean();

  res.json({ success: true, interview: serialize(schedule) });
});

export const proposeInterview = asyncHandler(async (req, res) => {
  const payload = proposeInterviewSchema.parse(req.body);
  const { application, job, isRecruiter } = await applicationContext(
    req.params.id,
    req.user!
  );

  if (!isRecruiter && req.user!.role !== "admin") {
    throw ApiError.notFound("Application not found.");
  }

  if (
    ["selected", "rejected", "withdrawn"].includes(
      (await Application.findById(application._id).select("status"))?.status ?? ""
    )
  ) {
    throw ApiError.conflict("Interviews cannot be scheduled for a closed application.");
  }

  const starts = payload.slots
    .map((startAt) => ({ startAt }))
    .sort((a, b) => a.startAt.getTime() - b.startAt.getTime());

  for (let i = 1; i < starts.length; i++) {
    if (
      starts[i].startAt.getTime() <
      starts[i - 1].startAt.getTime() + payload.durationMinutes * 60_000
    ) {
      throw ApiError.badRequest("Proposed slots for one interview cannot overlap.");
    }
  }

  let schedule = await InterviewSchedule.findOne({
    application: application._id,
  });

  const now = new Date();

  if (!schedule) {
    schedule = new InterviewSchedule({
      application: application._id,
      candidate: application.user,
      recruiter: job.postedBy,
      ...payload,
      slots: starts,
      status: "proposed",
      audit: [
        {
          actor: req.user!._id,
          action: "proposed",
          at: now,
          note: payload.note,
        },
      ],
    });
  } else {
    if (schedule.status === "cancelled" || schedule.status === "completed") {
      throw ApiError.conflict("This interview can no longer be changed.");
    }

    const previous = schedule.status;

    schedule.interviewType = payload.interviewType;
    schedule.durationMinutes = payload.durationMinutes;
    schedule.timezone = payload.timezone;
    schedule.meetingInstructions = payload.meetingInstructions;
    schedule.slots = starts as typeof schedule.slots;
    schedule.status = "proposed";
    schedule.reminderClaimedAt = undefined;
    schedule.reminderSentAt = undefined;

    schedule.audit.push({
      actor: req.user!._id,
      action: previous === "confirmed" ? "rescheduled" : "proposed",
      at: now,
      note: payload.note,
      previousSlot: schedule.selectedSlot,
    });
  }

  try {
    await schedule.save();
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) {
      throw ApiError.conflict("An interview schedule already exists. Refresh and try again.");
    }

    if (error instanceof Error && error.name === "VersionError") {
      throw ApiError.conflict("This interview was updated by another request. Refresh and try again.");
    }

    throw error;
  }

  await sendUpdates(schedule, job.title, "proposed");
  res.json({ success: true, interview: schedule });
});

export const acceptInterview = asyncHandler(async (req, res) => {
  const { slotId } = acceptInterviewSchema.parse(req.body);
  const { application, job, isCandidate } = await applicationContext(
    req.params.id,
    req.user!
  );

  if (!isCandidate) throw ApiError.notFound("Application not found.");

  const currentApplication = await Application.findById(application._id).select("status");

  if (
    !currentApplication ||
    ["selected", "rejected", "withdrawn"].includes(currentApplication.status)
  ) {
    throw ApiError.conflict("This application is no longer active for interview scheduling.");
  }

  const schedule = await InterviewSchedule.findOne({
    application: application._id,
  });

  if (!schedule || schedule.status !== "proposed") {
    throw ApiError.conflict("There are no interview times awaiting your response.");
  }

  const chosen = schedule.slots.find((slot) => slot._id.equals(slotId));

  if (!chosen || chosen.startAt <= new Date()) {
    throw ApiError.badRequest("Choose one of the available future interview times.");
  }

  const bookingId = randomUUID();
  const desired = buckets(chosen.startAt, schedule.durationMinutes);

  const current = await InterviewSlotLock.find({
    schedule: schedule._id,
    bucket: { $in: desired },
  })
    .select("bucket")
    .lean();

  const existing = new Set(current.map((row) => row.bucket.getTime()));
  const newBuckets = desired.filter((bucket) => !existing.has(bucket.getTime()));

  try {
    if (newBuckets.length) {
      await InterviewSlotLock.insertMany(
        newBuckets.map((bucket) => ({
          recruiter: schedule.recruiter,
          bucket,
          bookingId,
          schedule: schedule._id,
        })),
        { ordered: true }
      );
    }
  } catch (error) {
    await InterviewSlotLock.deleteMany({ bookingId });

    if ((error as { code?: number })?.code === 11000) {
      throw ApiError.conflict("That time is no longer available. Please choose another slot.");
    }

    throw error;
  }

  const previous = schedule.selectedSlot;
  const now = new Date();

  const updated = await InterviewSchedule.findOneAndUpdate(
    {
      _id: schedule._id,
      __v: schedule.__v,
      status: "proposed",
      "slots._id": chosen._id,
    },
    {
      $set: {
        selectedSlot: chosen.startAt,
        status: "confirmed",
        reminderClaimedAt: null,
        reminderSentAt: null,
      },
      $push: {
        audit: {
          actor: req.user!._id,
          action: "confirmed",
          at: now,
          previousSlot: previous,
          selectedSlot: chosen.startAt,
        },
      },
      $inc: { __v: 1 },
    },
    { new: true }
  );

  if (!updated) {
    await InterviewSlotLock.deleteMany({ bookingId });
    throw ApiError.conflict("This schedule changed while you were selecting a time. Refresh and try again.");
  }

  const keep = desired.map((bucket) => bucket.getTime());

  await InterviewSlotLock.deleteMany({
    schedule: schedule._id,
    bucket: { $nin: keep.map((time) => new Date(time)) },
  });

  await sendUpdates(updated, job.title, "confirmed");
  res.json({ success: true, interview: updated });
});

export const cancelInterview = asyncHandler(async (req, res) => {
  const { reason } = cancelInterviewSchema.parse(req.body);
  const { application, job } = await applicationContext(req.params.id, req.user!);

  const schedule = await InterviewSchedule.findOne({
    application: application._id,
  });

  if (
    !schedule ||
    schedule.status === "cancelled" ||
    schedule.status === "completed"
  ) {
    throw ApiError.notFound("Active interview not found.");
  }

  const now = new Date();

  const updated = await InterviewSchedule.findOneAndUpdate(
    {
      _id: schedule._id,
      __v: schedule.__v,
      status: { $ne: "cancelled" },
    },
    {
      $set: {
        status: "cancelled",
        cancelledAt: now,
        cancelledBy: req.user!._id,
      },
      $push: {
        audit: {
          actor: req.user!._id,
          action: "cancelled",
          at: now,
          note: reason,
          previousSlot: schedule.selectedSlot,
        },
      },
      $inc: { __v: 1 },
    },
    { new: true }
  );

  if (!updated) {
    throw ApiError.conflict("This interview changed while you were cancelling it. Refresh and try again.");
  }

  await InterviewSlotLock.deleteMany({ schedule: schedule._id });
  await sendUpdates(updated, job.title, "cancelled");

  res.json({ success: true, interview: updated });
});
