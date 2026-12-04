import { Types } from "mongoose";
import { IJob, Job } from "../models/Job";
import { SavedJob } from "../models/SavedJob";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";

export const listSaved = asyncHandler(async (req, res) => {
  const saved = await SavedJob.find({ user: req.user!._id }).sort({ createdAt: -1 })
    .populate({ path: "job", populate: { path: "company", select: "name slug logoUrl location industry website isVerified" } });
  // Hide bookmarks whose job was deleted, closed, unpublished or blocked.
  const jobs = saved
    .map((s) => s.job as unknown as (IJob & { _id: unknown }) | null)
    .filter((j) => j && j.status === "published" && !j.isBlocked);
  res.json({ success: true, jobs });
});

export const saveJob = asyncHandler(async (req, res) => {
  if (!Types.ObjectId.isValid(req.params.jobId)) throw ApiError.notFound("Job not found.");
  // Older published jobs may not have isBlocked yet; match public job listings, which treat a missing flag as unblocked.
  const job = await Job.findOne({ _id: req.params.jobId, status: "published", isBlocked: { $ne: true } });
  if (!job) throw ApiError.notFound("Job not found.");
  // Upsert keeps this idempotent and race-safe: saving twice never creates a duplicate.
  await SavedJob.updateOne({ user: req.user!._id, job: job._id }, { $setOnInsert: { user: req.user!._id, job: job._id } }, { upsert: true });
  res.status(201).json({ success: true, saved: true });
});

export const unsaveJob = asyncHandler(async (req, res) => {
  if (!Types.ObjectId.isValid(req.params.jobId)) throw ApiError.notFound("Job not found.");
  await SavedJob.deleteOne({ user: req.user!._id, job: req.params.jobId });
  res.json({ success: true, saved: false });
});
