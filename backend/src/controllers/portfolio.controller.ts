import { Portfolio } from "../models/Portfolio";
import { User } from "../models/User";
import { asyncHandler } from "../utils/asyncHandler";
import { ApiError } from "../utils/ApiError";
import { savePortfolioSchema } from "../validators/portfolio.validators";

const publicCandidateFields = "name headline skills";
const isDuplicateKey = (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && (error as { code?: number }).code === 11000);
const safePortfolio = (value: unknown) => {
  if (!value || typeof value !== "object") return null;
  const { user: _owner, __v: _version, ...portfolio } = value as Record<string, unknown>;
  return portfolio;
};

export const getMyPortfolio = asyncHandler(async (req, res) => {
  const [portfolio, candidate] = await Promise.all([
    Portfolio.findOne({ user: req.user!._id }).lean(),
    User.findById(req.user!._id).select(publicCandidateFields).lean(),
  ]);
  res.setHeader("Cache-Control", "no-store");
  res.json({ success: true, portfolio: safePortfolio(portfolio), candidate });
});

export const saveMyPortfolio = asyncHandler(async (req, res) => {
  const input = savePortfolioSchema.parse(req.body);
  try {
    const portfolio = await Portfolio.findOneAndUpdate(
      { user: req.user!._id },
      { $set: input, $setOnInsert: { user: req.user!._id } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    );
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, portfolio: safePortfolio(portfolio?.toObject()) });
  } catch (error) {
    if (isDuplicateKey(error)) throw ApiError.conflict("That portfolio URL is already taken. Choose another one.");
    throw error;
  }
});

export const getPublicPortfolio = asyncHandler(async (req, res) => {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(req.params.slug)) throw ApiError.notFound("Portfolio not found.");
  const portfolio = await Portfolio.findOne({ slug: req.params.slug.toLowerCase(), isPublic: true }).lean();
  if (!portfolio) throw ApiError.notFound("Portfolio not found.");
  const candidate = await User.findById(portfolio.user).select(publicCandidateFields).lean();
  if (!candidate) throw ApiError.notFound("Portfolio not found.");
  res.setHeader("X-Robots-Tag", "index, follow");
  res.json({ success: true, portfolio: safePortfolio(portfolio), candidate });
});
