import type { Request } from "express";
import { Types } from "mongoose";
import { Application } from "../models/Application";
import { Company } from "../models/Company";
import { Job } from "../models/Job";
import { SavedJob } from "../models/SavedJob";
import { ResumeJobMatch } from "../models/ResumeJobMatch";
import { InterviewSchedule, InterviewSlotLock } from "../models/InterviewSchedule";
import { logActivity } from "../services/activity";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";
import { escapeRegex } from "../utils/slug";
import type { JobInput } from "../validators/job.validators";
import { jobQuerySchema } from "../validators/job.validators";

const populateCompany = {
  path: "company",
  select: "name slug logoUrl location industry website isVerified",
};

const dedupe = (items: string[]) => {
  const seen = new Set<string>();

  return items.filter((s) => {
    const k = s.toLowerCase();

    if (seen.has(k)) return false;

    seen.add(k);
    return true;
  });
};

async function recruiterCompany(req: Request) {
  const company = await Company.findOne({
    owner: req.user!._id,
  });

  if (!company) {
    throw ApiError.badRequest(
      "Create your company profile before posting jobs."
    );
  }

  if (company.isBlocked) {
    throw ApiError.forbidden(
      "Your company has been blocked. Please contact support."
    );
  }

  return company;
}

/** Recruiters may only touch their own jobs; admins may touch any. */
async function ownedJob(req: Request) {
  if (!Types.ObjectId.isValid(req.params.id)) {
    throw ApiError.notFound("Job not found.");
  }

  const job = await Job.findById(req.params.id);

  if (!job) {
    throw ApiError.notFound("Job not found.");
  }

  const postedBy = job.postedBy;

  if (
    req.user!.role !== "admin" &&
    (!postedBy ||
      postedBy.toString() !== req.user!._id.toString())
  ) {
    throw ApiError.forbidden(
      "You can only manage your own jobs."
    );
  }

  return job;
}

/** Shared by /jobs and /internships. */
export const searchJobs = (forceType?: "internship") =>
  asyncHandler(async (req, res) => {
    const f = jobQuerySchema.parse(req.query);

    // Include older documents that do not have isBlocked.
    const filter: Record<string, unknown> = {
      status: "published",
      isBlocked: { $ne: true },
    };

    const and: Record<string, unknown>[] = [];

    const type = forceType ?? f.type;

    if (type) {
      filter.type = type;
    } else {
      filter.type = { $ne: "internship" };
    }

    if (f.category) {
      filter.category = f.category;
    }

    if (f.experienceLevel) {
      filter.experienceLevel = f.experienceLevel;
    }

    if (f.remote === "true") {
      filter.isRemote = true;
    }

    if (f.location) {
      and.push({
        $or: [
          {
            location: new RegExp(
              escapeRegex(f.location),
              "i"
            ),
          },
          { isRemote: true },
        ],
      });
    }

    if (f.q) {
      const rx = new RegExp(escapeRegex(f.q), "i");

      and.push({
        $or: [
          { title: rx },
          { skills: rx },
          { description: rx },
        ],
      });
    }

    if (f.skills) {
      const wanted = dedupe(
        f.skills
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      ).slice(0, 10);

      for (const s of wanted) {
        and.push({
          skills: new RegExp(
            `^${escapeRegex(s)}$`,
            "i"
          ),
        });
      }
    }

    if (f.company) {
      const company = await Company.findOne({
        slug: f.company.toLowerCase(),
        isBlocked: { $ne: true },
      }).select("_id");

      filter.company = company
        ? company._id
        : new Types.ObjectId();
    } else {
      // Exclude jobs belonging to blocked companies.
      const blockedCompanies = await Company.find({
        isBlocked: true,
      })
        .select("_id")
        .lean();

      if (blockedCompanies.length) {
        filter.company = {
          $nin: blockedCompanies.map((c) => c._id),
        };
      }
    }

    // Hide expired jobs.
    and.push({
      $or: [
        { deadline: { $exists: false } },
        { deadline: null },
        { deadline: { $gte: new Date() } },
      ],
    });

    filter.$and = and;

    const sort: Record<string, 1 | -1> =
      f.sort === "salary"
        ? { "salary.max": -1, publishedAt: -1 }
        : { publishedAt: -1, _id: -1 };

    const [jobs, total] = await Promise.all([
      Job.find(filter)
        .sort(sort)
        .skip((f.page - 1) * f.limit)
        .limit(f.limit)
        .populate(populateCompany),

      Job.countDocuments(filter),
    ]);

    res.json({
      success: true,
      jobs,
      pagination: {
        page: f.page,
        limit: f.limit,
        total,
        pages: Math.ceil(total / f.limit),
      },
    });
  });

export const getJob = asyncHandler(async (req, res) => {
  if (!Types.ObjectId.isValid(req.params.id)) {
    throw ApiError.notFound("Job not found.");
  }

  const job = await Job.findById(req.params.id)
    .populate(populateCompany);

  if (!job) {
    throw ApiError.notFound("Job not found.");
  }

  const user = req.user;

  // Safely check ownership, including older records with no postedBy.
  const postedBy = job.postedBy;

  const isOwner = Boolean(
    user &&
      postedBy &&
      postedBy.toString() === user._id.toString()
  );

  const canSeeAll = Boolean(
    user && (user.role === "admin" || isOwner)
  );

  if (
    !canSeeAll &&
    (job.status !== "published" || job.isBlocked === true)
  ) {
    throw ApiError.notFound("Job not found.");
  }

  let viewer:
    | { applied: boolean; saved: boolean }
    | undefined;

  if (user && user.role === "job_seeker") {
    const [applied, saved] = await Promise.all([
      Application.exists({
        user: user._id,
        job: job._id,
      }),
      SavedJob.exists({
        user: user._id,
        job: job._id,
      }),
    ]);

    viewer = {
      applied: Boolean(applied),
      saved: Boolean(saved),
    };
  }

  res.json({
    success: true,
    job,
    viewer,
  });
});

export const myJobs = asyncHandler(async (req, res) => {
  const jobs = await Job.find({
    postedBy: req.user!._id,
  })
    .sort({ createdAt: -1 })
    .populate(populateCompany);

  res.json({ success: true, jobs });
});

export const createJob = asyncHandler(async (req, res) => {
  const company = await recruiterCompany(req);
  const body = req.body as JobInput;

  const job = await Job.create({
    ...body,
    workplaceType: body.workplaceType ?? (body.isRemote ? "remote" : "onsite"),
    isRemote: (body.workplaceType ?? (body.isRemote ? "remote" : "onsite")) === "remote",
    skills: dedupe(body.skills),
    company: company._id,
    postedBy: req.user!._id,
    publishedAt:
      body.status === "published"
        ? new Date()
        : undefined,
  });

  await logActivity(
    req.user,
    "job_created",
    `Created ${
      job.type === "internship" ? "internship" : "job"
    } "${job.title}" (${job.status})`,
    { type: "job", id: job._id }
  );

  res.status(201).json({
    success: true,
    job: await job.populate(populateCompany),
  });
});

export const updateJob = asyncHandler(async (req, res) => {
  const job = await ownedJob(req);
  const body = req.body as Partial<JobInput>;

  if (body.skills) {
    body.skills = dedupe(body.skills);
  }
  if (body.workplaceType) body.isRemote = body.workplaceType === "remote";
  else if (body.isRemote !== undefined) body.workplaceType = body.isRemote ? "remote" : "onsite";

  if (
    body.status === "published" &&
    job.isBlocked === true
  ) {
    throw ApiError.forbidden(
      "This job was blocked by a moderator."
    );
  }

  const wasPublished = job.status === "published";
  job.set(body);

  if (job.status === "published" && (!job.publishedAt || !wasPublished)) {
    job.publishedAt = new Date();
  }

  await job.save();

  await logActivity(
    req.user,
    "job_updated",
    `Updated "${job.title}"`,
    { type: "job", id: job._id }
  );

  res.json({
    success: true,
    job: await job.populate(populateCompany),
  });
});

export const setJobStatus = asyncHandler(async (req, res) => {
  const job = await ownedJob(req);

  const { status } = req.body as {
    status: "draft" | "published" | "closed";
  };

  if (
    status === "published" &&
    job.isBlocked === true
  ) {
    throw ApiError.forbidden(
      "This job was blocked by a moderator."
    );
  }

  const wasPublished = job.status === "published";
  job.status = status;

  if (status === "published" && !wasPublished) {
    job.publishedAt = new Date();
  }

  await job.save();

  await logActivity(
    req.user,
    "job_status_changed",
    `"${job.title}" set to ${status}`,
    { type: "job", id: job._id }
  );

  res.json({
    success: true,
    job: await job.populate(populateCompany),
  });
});

export const deleteJob = asyncHandler(async (req, res) => {
  const job = await ownedJob(req);

  const applicationIds = await Application.find({ job: job._id }).distinct("_id");
  const interviewIds = await InterviewSchedule.find({ application: { $in: applicationIds } }).distinct("_id");
  await Promise.all([
    InterviewSlotLock.deleteMany({ schedule: { $in: interviewIds } }),
    InterviewSchedule.deleteMany({ _id: { $in: interviewIds } }),
    Application.deleteMany({ job: job._id }),
    SavedJob.deleteMany({ job: job._id }),
    ResumeJobMatch.deleteMany({ job: job._id }),
  ]);

  await job.deleteOne();

  await logActivity(
    req.user,
    "job_deleted",
    `Deleted "${job.title}"`,
    { type: "job", id: job._id }
  );

  res.json({
    success: true,
    message: "Job deleted.",
  });
});
