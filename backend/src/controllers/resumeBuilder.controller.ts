import { Types } from "mongoose";
import { ResumeBuilderVersion } from "../models/ResumeBuilderVersion";
import { renderResumeDocument } from "../services/resumeBuilderDocument";
import { suggestResumeRewrite } from "../services/openai.service";
import { createResumeBuilderSchema, improveResumeTextSchema, updateResumeBuilderSchema } from "../validators/resumeBuilder.validators";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";

const idOr404 = (id: string) => { if (!Types.ObjectId.isValid(id)) throw ApiError.notFound("Resume version not found."); };
const payload = (doc: { toObject: () => Record<string, unknown> } | Record<string, unknown>) => {
  const value = "toObject" in doc && typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  delete value.user; delete value.__v;
  return value;
};

export const listResumeVersions = asyncHandler(async (req, res) => {
  const versions = await ResumeBuilderVersion.find({ user: req.user!._id }).sort({ updatedAt: -1 }).select("name template sectionOrder createdAt updatedAt").lean();
  res.json({ success: true, versions });
});

export const createResumeVersion = asyncHandler(async (req, res) => {
  const input = createResumeBuilderSchema.parse(req.body);
  const count = await ResumeBuilderVersion.countDocuments({ user: req.user!._id });
  if (count >= 20) throw ApiError.conflict("You can keep up to 20 resume versions. Delete one before creating another.");
  const version = await ResumeBuilderVersion.create({ ...input, originalContent: input.content, user: req.user!._id });
  res.status(201).json({ success: true, version: payload(version) });
});

export const getResumeVersion = asyncHandler(async (req, res) => {
  idOr404(req.params.id);
  const version = await ResumeBuilderVersion.findOne({ _id: req.params.id, user: req.user!._id }).lean();
  if (!version) throw ApiError.notFound("Resume version not found.");
  res.json({ success: true, version: payload(version) });
});

export const printResumeVersion = asyncHandler(async (req, res) => {
  idOr404(req.params.id);
  const version = await ResumeBuilderVersion.findOne({ _id: req.params.id, user: req.user!._id }).lean();
  if (!version) throw ApiError.notFound("Resume version not found.");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  res.type("html").send(renderResumeDocument(version));
});

export const updateResumeVersion = asyncHandler(async (req, res) => {
  idOr404(req.params.id);
  const input = updateResumeBuilderSchema.parse(req.body);
  const version = await ResumeBuilderVersion.findOneAndUpdate(
    { _id: req.params.id, user: req.user!._id },
    { $set: { name: input.name, content: input.content, template: input.template, sectionOrder: input.sectionOrder } },
    { new: true, runValidators: true },
  );
  if (!version) throw ApiError.notFound("Resume version not found.");
  res.json({ success: true, version: payload(version) });
});

export const deleteResumeVersion = asyncHandler(async (req, res) => {
  idOr404(req.params.id);
  const deleted = await ResumeBuilderVersion.findOneAndDelete({ _id: req.params.id, user: req.user!._id });
  if (!deleted) throw ApiError.notFound("Resume version not found.");
  res.json({ success: true });
});

export const improveResumeText = asyncHandler(async (req, res) => {
  idOr404(req.params.id);
  const version = await ResumeBuilderVersion.findOne({ _id: req.params.id, user: req.user!._id }).select("_id").lean();
  if (!version) throw ApiError.notFound("Resume version not found.");
  const input = improveResumeTextSchema.parse(req.body);
  const suggestion = await suggestResumeRewrite(input);
  res.json({ success: true, suggestion });
});
