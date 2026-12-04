import path from "node:path";
import { Company } from "../models/Company";
import { CompanyVerification } from "../models/CompanyVerification";
import { deleteFile, saveCompanyVerificationFile } from "../services/fileStorage";
import { logActivity } from "../services/activity";
import { asyncHandler } from "../utils/asyncHandler";
import { ApiError } from "../utils/ApiError";
import { verificationRequestSchema } from "../validators/admin.validators";

export const getMine = asyncHandler(async (req, res) => {
  const company = await Company.findOne({ owner: req.user!._id }).select("_id isVerified");
  if (!company) throw ApiError.notFound("Create a company profile before requesting verification.");
  const request = await CompanyVerification.findOne({ company: company._id }).select("-documentKey").populate({ path: "history.actor", select: "name role" }).lean();
  res.json({ success: true, request });
});

export const submit = asyncHandler(async (req, res) => {
  const parsed = verificationRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) throw ApiError.badRequest("The verification request is invalid.", parsed.error.flatten());
  if (!req.file) throw ApiError.badRequest("Attach a company registration or business document.");
  const company = await Company.findOne({ owner: req.user!._id });
  if (!company) throw ApiError.notFound("Create a company profile before requesting verification.");
  let current = await CompanyVerification.findOne({ company: company._id }).select("+documentKey");
  if (current?.status === "pending") throw ApiError.conflict("Your company verification request is already pending.");
  if (company.isVerified || current?.status === "approved") throw ApiError.conflict("This company is already verified. Contact support if its details changed.");

  const key = await saveCompanyVerificationFile(String(company._id), req.file.buffer);
  const name = path.basename(req.file.originalname).replace(/[\r\n"\\]/g, "_").slice(0, 180) || "company-document.pdf";
  const now = new Date();
  try {
    if (current) {
      const previousKey = current.documentKey;
      current.status = "pending"; current.documentKey = key; current.documentName = name;
      current.requestNote = parsed.data.note; current.decisionNote = undefined; current.decidedBy = undefined; current.decidedAt = undefined;
      current.history.push({ status: "pending", note: parsed.data.note, actor: req.user!._id, actorRole: "recruiter", changedAt: now });
      await current.save();
      if (previousKey) await deleteFile(previousKey);
    } else {
      current = await CompanyVerification.create({ company: company._id, submittedBy: req.user!._id, status: "pending", documentKey: key, documentName: name, requestNote: parsed.data.note, history: [{ status: "pending", note: parsed.data.note, actor: req.user!._id, actorRole: "recruiter", changedAt: now }] });
    }
  } catch (error) {
    await deleteFile(key);
    if ((error as { code?: number })?.code === 11000) throw ApiError.conflict("Your company verification request is already pending.");
    throw error;
  }
  await logActivity(req.user, "company_verification_submitted", `Submitted company verification for ${company.name}`, { type: "company_verification", id: current._id });
  res.status(201).json({ success: true, request: current.toJSON() });
});
