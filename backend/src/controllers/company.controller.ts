
import { Company } from "../models/Company";
import { Job } from "../models/Job";
import { logActivity } from "../services/activity";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";
import { escapeRegex, slugify } from "../utils/slug";
import type { CompanyInput } from "../validators/job.validators";

/** Clears undefined optional fields. */
const clean = (d: Partial<CompanyInput>) =>
  Object.fromEntries(
    Object.entries(d).filter(([, v]) => v !== undefined)
  ) as Partial<CompanyInput>;

async function uniqueSlug(name: string) {
  const base = slugify(name);
  let slug = base;

  for (
    let i = 2;
    await Company.exists({ slug });
    i++
  ) {
    slug = `${base}-${i}`;
  }

  return slug;
}

export const createCompany = asyncHandler(async (req, res) => {
  if (await Company.exists({ owner: req.user!._id })) {
    throw ApiError.conflict(
      "You already have a company profile. Edit it instead."
    );
  }

  const body = req.body as CompanyInput;

  const company = await Company.create({
    ...clean(body),
    owner: req.user!._id,
    slug: await uniqueSlug(body.name),
  });

  await logActivity(
    req.user,
    "company_created",
    `Created company ${company.name}`,
    { type: "company", id: company._id }
  );

  res.status(201).json({
    success: true,
    company,
  });
});

export const getMyCompany = asyncHandler(async (req, res) => {
  const company = await Company.findOne({
    owner: req.user!._id,
  });

  res.json({
    success: true,
    company,
  });
});

export const updateMyCompany = asyncHandler(async (req, res) => {
  const company = await Company.findOne({
    owner: req.user!._id,
  });

  if (!company) {
    throw ApiError.notFound(
      "Create your company profile first."
    );
  }

  const body = clean(
    req.body as Partial<CompanyInput>
  );

  // Keep the slug stable when the company name changes.
  company.set(body);
  await company.save();

  await logActivity(
    req.user,
    "company_updated",
    `Updated company ${company.name}`,
    { type: "company", id: company._id }
  );

  res.json({
    success: true,
    company,
  });
});

export const listCompanies = asyncHandler(async (req, res) => {
  const page = Math.max(
    1,
    Number(req.query.page) || 1
  );

  const limit = Math.min(
    50,
    Math.max(1, Number(req.query.limit) || 12)
  );

  // Include companies whose isBlocked field is missing.
  const filter: Record<string, unknown> = {
    isBlocked: { $ne: true },
  };

  const q =
    typeof req.query.q === "string"
      ? req.query.q.trim().slice(0, 100)
      : "";

  if (q) {
    filter.name = new RegExp(escapeRegex(q), "i");
  }

  const [companies, total] = await Promise.all([
    Company.find(filter)
      .sort({ name: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),

    Company.countDocuments(filter),
  ]);

  const counts = await Job.aggregate<{
    _id: unknown;
    n: number;
  }>([
    {
      $match: {
        company: {
          $in: companies.map((c) => c._id),
        },
        status: "published",
        isBlocked: { $ne: true },
        $or: [
          { deadline: { $exists: false } },
          { deadline: null },
          { deadline: { $gte: new Date() } },
        ],
      },
    },
    {
      $group: {
        _id: "$company",
        n: { $sum: 1 },
      },
    },
  ]);

  const byCompany = new Map(
    counts.map((c) => [String(c._id), c.n])
  );

  res.json({
    success: true,
    companies: companies.map((c) => ({
      ...c,
      openJobs: byCompany.get(String(c._id)) ?? 0,
    })),
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    },
  });
});

export const getCompanyBySlug = asyncHandler(
  async (req, res) => {
    const company = await Company.findOne({
      slug: String(req.params.slug).toLowerCase(),
      isBlocked: { $ne: true },
    });

    if (!company) {
      throw ApiError.notFound("Company not found.");
    }

    const jobs = await Job.find({
      company: company._id,
      status: "published",
      isBlocked: { $ne: true },
      $or: [
        { deadline: { $exists: false } },
        { deadline: null },
        { deadline: { $gte: new Date() } },
      ],
    })
      .sort({ publishedAt: -1 })
      .limit(50);

    res.json({
      success: true,
      company,
      jobs,
    });
  }
);
