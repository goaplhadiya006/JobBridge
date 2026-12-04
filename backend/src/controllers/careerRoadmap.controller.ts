import { Types } from "mongoose";
import { CareerRoadmap } from "../models/CareerRoadmap";
import { buildRoadmap, roadmapResponse, recalculateRoadmap, syncRoadmapStatus } from "../services/careerRoadmapService";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";
import { createCareerRoadmapSchema, updateCareerRoadmapSchema } from "../validators/careerRoadmap.validators";

function idOr404(id: string) {
  if (!Types.ObjectId.isValid(id)) throw ApiError.notFound("Career roadmap not found.");
}

export const listCareerRoadmaps = asyncHandler(async (req, res) => {
  const roadmaps = await CareerRoadmap.find({ user: req.user!._id }).sort({ updatedAt: -1, _id: -1 }).limit(50).lean();
  res.json({ success: true, roadmaps: roadmaps.map(roadmapResponse) });
});

export const createCareerRoadmap = asyncHandler(async (req, res) => {
  const input = createCareerRoadmapSchema.parse(req.body);
  const roadmap = await CareerRoadmap.create(await buildRoadmap(req.user!, input));
  res.status(201).json({ success: true, roadmap: roadmapResponse(roadmap) });
});

export const getCareerRoadmap = asyncHandler(async (req, res) => {
  idOr404(req.params.id);
  const roadmap = await CareerRoadmap.findOne({ _id: req.params.id, user: req.user!._id }).lean();
  if (!roadmap) throw ApiError.notFound("Career roadmap not found.");
  res.json({ success: true, roadmap: roadmapResponse(roadmap) });
});

export const updateCareerRoadmap = asyncHandler(async (req, res) => {
  idOr404(req.params.id);
  const input = updateCareerRoadmapSchema.parse(req.body);
  const roadmap = await CareerRoadmap.findOne({ _id: req.params.id, user: req.user!._id });
  if (!roadmap) throw ApiError.notFound("Career roadmap not found.");
  if (input.title !== undefined) roadmap.title = input.title;
  if (input.hoursPerWeek !== undefined) {
    roadmap.hoursPerWeek = input.hoursPerWeek;
    roadmap.milestones.filter((milestone) => milestone.status === "pending").forEach((milestone) => { milestone.effortHours = input.hoursPerWeek!; });
  }
  if (input.status !== undefined && roadmap.status !== "completed") roadmap.status = input.status;
  if (input.milestoneId) {
    const milestone = roadmap.milestones.find((item) => String(item._id) === input.milestoneId);
    if (!milestone) throw ApiError.notFound("Roadmap milestone not found.");
    if (input.completed !== undefined) {
      if (roadmap.status === "paused") throw ApiError.conflict("Resume this roadmap before changing milestone progress.");
      milestone.status = input.completed ? "completed" : "pending";
      milestone.completedAt = input.completed ? new Date() : undefined;
    }
    if (input.notes !== undefined) milestone.notes = input.notes;
  }
  syncRoadmapStatus(roadmap);
  await roadmap.save();
  res.json({ success: true, roadmap: roadmapResponse(roadmap) });
});

export const recalculateCareerRoadmap = asyncHandler(async (req, res) => {
  idOr404(req.params.id);
  const roadmap = await CareerRoadmap.findOne({ _id: req.params.id, user: req.user!._id });
  if (!roadmap) throw ApiError.notFound("Career roadmap not found.");
  const rebuilt = await recalculateRoadmap(req.user!, roadmap);
  roadmap.set({
    target: rebuilt.target, title: rebuilt.title, status: rebuilt.status, hoursPerWeek: rebuilt.hoursPerWeek,
    source: rebuilt.source, portfolioActions: rebuilt.portfolioActions, milestones: rebuilt.milestones,
  });
  syncRoadmapStatus(roadmap);
  await roadmap.save();
  res.json({ success: true, roadmap: roadmapResponse(roadmap) });
});

export const deleteCareerRoadmap = asyncHandler(async (req, res) => {
  idOr404(req.params.id);
  const result = await CareerRoadmap.deleteOne({ _id: req.params.id, user: req.user!._id });
  if (!result.deletedCount) throw ApiError.notFound("Career roadmap not found.");
  res.json({ success: true, message: "Career roadmap deleted." });
});
