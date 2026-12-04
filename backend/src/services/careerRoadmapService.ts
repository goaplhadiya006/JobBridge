import type { HydratedDocument } from "mongoose";
import type { IUser } from "../models/User";
import type { GapMissingSkill, SkillGap } from "./mlService";
import type { RoadmapMilestone, RoadmapStatus } from "../models/CareerRoadmap";
import { analyseSkillGap } from "./skillGapService";
import { loadCandidateResume } from "./matchService";
import { generateCareerGuidance, type CareerGuidance } from "./openai.service";
import { ApiError } from "../utils/ApiError";
import type { CreateCareerRoadmapInput } from "../validators/careerRoadmap.validators";

const norm = (value: string) => value.trim().toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
type NewRoadmapMilestone = Omit<RoadmapMilestone, "_id">;

function portfolioActions(targetTitle: string, skills: string[]) {
  const tools = skills.slice(0, 3);
  return [
    `Build a small ${targetTitle} project that uses ${tools.length ? tools.join(", ") : "the role's listed skills"}; choose a problem you can explain and verify.`,
    "Add a README describing the problem, your approach, the tools used, and results you can demonstrate. Use only data and claims you are allowed to share.",
    "Update your portfolio or resume with the project after you complete it; include measurable results only when you can verify them.",
  ];
}

function milestoneTasks(skill: GapMissingSkill, assistantSteps: string[]) {
  const prerequisites = skill.missingPrerequisites.slice(0, 4);
  const steps = assistantSteps.length ? assistantSteps.slice(0, 3) : [
    `Learn the core concepts and common workflows for ${skill.name}.`,
    `Practice ${skill.name} with a small exercise connected to the target role.`,
    `Review the result, note what you learned, and save evidence for your portfolio.`,
  ];
  return [
    ...(prerequisites.length ? [`Review the prerequisite skills first: ${prerequisites.join(", ")}.`] : []),
    ...steps,
    `Apply ${skill.name} in a target-role project and document what you personally completed.`,
  ];
}

async function skillGapForTarget(user: HydratedDocument<IUser>, target: CreateCareerRoadmapInput["target"]) {
  if (target.kind === "job") {
    const analysis = await analyseSkillGap(user, { jobId: target.jobId });
    const job = analysis.jobs[0];
    if (!job || !analysis.gap) throw ApiError.badRequest("This job has no skill requirements to build a roadmap from.");
    return { analysis, title: job.title, target: { kind: "job" as const, job: job.id, title: job.title } };
  }
  const analysis = await analyseSkillGap(user, { category: target.roleTitle });
  if (!analysis.gap || !analysis.jobs.length) throw ApiError.badRequest(`No open ${target.roleTitle} jobs are available to build a roadmap from.`);
  return { analysis, title: target.roleTitle, target: { kind: "role" as const, roleTitle: target.roleTitle, title: target.roleTitle } };
}

async function assistantRoadmap(user: HydratedDocument<IUser>, roleTitle: string, gap: SkillGap): Promise<CareerGuidance["roadmap"]> {
  if (!process.env.OPENAI_API_KEY?.trim()) return [];
  const targetSkills = gap.missing.slice(0, 30).map((skill) => skill.name);
  if (!targetSkills.length) return [];
  try {
    const { analysis } = await loadCandidateResume(user);
    const guidance = await generateCareerGuidance(user, {
      focus: "roadmap",
      goal: `Prepare for ${roleTitle} by learning only these identified missing skills: ${targetSkills.join(", ")}. Keep project and learning suggestions within this target.`,
      targetRole: roleTitle,
      skills: [...new Set([...user.skills, ...targetSkills])].slice(0, 40),
    }, analysis);
    const allowed = new Set(targetSkills.map(norm));
    return guidance.roadmap.filter((item) => allowed.has(norm(item.skill))).map((item) => ({
      ...item,
      steps: item.steps.filter((step) => !/https?:\/\/|www\.|\b(course|enroll|coursera|udemy|edx)\b/i.test(step)).slice(0, 3),
    })).filter((item) => item.steps.length > 0);
  } catch {
    // The shared Career Assistant is optional. Skill Gap remains the authoritative source and has a deterministic fallback.
    return [];
  }
}

export async function buildRoadmap(user: HydratedDocument<IUser>, input: CreateCareerRoadmapInput) {
  const targetResult = await skillGapForTarget(user, input.target);
  const gap = targetResult.analysis.gap!;
  const assistant = await assistantRoadmap(user, targetResult.title, gap);
  const bySkill = new Map(assistant.map((item) => [norm(item.skill), item.steps]));
  const missingNames = new Set(gap.missing.map((skill) => norm(skill.name)));
  const haveNames = new Set(gap.have.map((skill) => norm(skill.name)));
  const recommendationOrder = new Map(gap.recommendedToLearn.map((item, index) => [norm(item.name), index]));
  const relevant = [...gap.missing].sort((a, b) => {
    const aOrder = recommendationOrder.get(norm(a.name)); const bOrder = recommendationOrder.get(norm(b.name));
    if (aOrder !== undefined || bOrder !== undefined) return (aOrder ?? Number.MAX_SAFE_INTEGER) - (bOrder ?? Number.MAX_SAFE_INTEGER);
    return ({ high: 0, medium: 1, low: 2 }[a.priority] - { high: 0, medium: 1, low: 2 }[b.priority]) || b.demand - a.demand;
  });
  const selected = relevant.slice(0, 12);
  const learnedPrerequisiteNames = (skill: GapMissingSkill) => skill.missingPrerequisites
    .filter((name) => missingNames.has(norm(name)) && !haveNames.has(norm(name)))
    .slice(0, 4);
  const milestones: NewRoadmapMilestone[] = selected.map((skill, index) => ({
    week: index + 1,
    title: `Build ${skill.name} for ${targetResult.title}`,
    skill: skill.name,
    tasks: milestoneTasks(skill, bySkill.get(norm(skill.name)) ?? []),
    prerequisites: learnedPrerequisiteNames(skill),
    effortHours: input.hoursPerWeek,
    status: "pending" as const,
    notes: "",
  }));
  if (milestones.length === 0) {
    const anchor = gap.have[0]?.name;
    milestones.push({
      week: 1, title: `Build a ${targetResult.title} portfolio project`, skill: anchor ?? "Portfolio project",
      tasks: [
        ...portfolioActions(targetResult.title, gap.have.map((skill) => skill.name)).slice(0, 2),
        "Review the target jobs again later to see if their listed requirements have changed.",
      ],
      prerequisites: [], effortHours: input.hoursPerWeek, status: "pending", notes: "",
    });
  }
  return {
    user: user._id,
    target: targetResult.target,
    title: `${targetResult.title} career roadmap`,
    status: "active" as const,
    hoursPerWeek: input.hoursPerWeek,
    source: {
      summary: gap.summary,
      matchedSkills: gap.have.map((skill) => skill.name).slice(0, 60),
      missingSkills: selected.map((skill) => ({ name: skill.name, category: skill.category, priority: skill.priority, reason: skill.reason, prerequisites: learnedPrerequisiteNames(skill) })),
      modelVersion: gap.modelVersion,
      generatedAt: new Date(),
    },
    portfolioActions: portfolioActions(targetResult.title, selected.map((skill) => skill.name)),
    milestones,
  };
}

export function roadmapResponse(roadmap: any) {
  const item = typeof roadmap.toObject === "function" ? roadmap.toObject() : roadmap;
  delete item.user;
  delete item.__v;
  const completed = item.milestones.filter((milestone: { status: string }) => milestone.status === "completed").length;
  const total = item.milestones.length;
  return { ...item, progress: { completed, total, percent: total ? Math.round((completed / total) * 100) : 0 } };
}

export function syncRoadmapStatus(roadmap: { milestones: { status: string }[]; status: string }) {
  const allComplete = roadmap.milestones.length > 0 && roadmap.milestones.every((milestone) => milestone.status === "completed");
  const anyIncomplete = roadmap.milestones.some((milestone) => milestone.status !== "completed");
  if (allComplete) roadmap.status = "completed";
  else if (roadmap.status === "completed" || !anyIncomplete) roadmap.status = "active";
}

export async function recalculateRoadmap(user: HydratedDocument<IUser>, old: any) {
  const target = old.target.kind === "job"
    ? { kind: "job" as const, jobId: String(old.target.job) }
    : { kind: "role" as const, roleTitle: old.target.roleTitle as Extract<CreateCareerRoadmapInput["target"], { kind: "role" }>["roleTitle"] };
  const rebuilt = await buildRoadmap(user, { target, hoursPerWeek: old.hoursPerWeek });
  const oldCompleted = new Map<string, { completedAt?: Date; notes: string }>(old.milestones
    .filter((milestone: { status: string }) => milestone.status === "completed")
    .map((milestone: { skill: string; completedAt?: Date; notes: string }) => [norm(milestone.skill), { completedAt: milestone.completedAt, notes: milestone.notes }]));
  const milestones = rebuilt.milestones.map((milestone) => {
    const prior = oldCompleted.get(norm(milestone.skill));
    return prior ? { ...milestone, status: "completed" as const, completedAt: prior.completedAt ?? new Date(), notes: prior.notes } : milestone;
  });
  const status: RoadmapStatus = milestones.length > 0 && milestones.every((milestone) => milestone.status === "completed")
    ? "completed"
    : old.status === "paused" ? "paused" : "active";
  return { ...rebuilt, status, milestones };
}
