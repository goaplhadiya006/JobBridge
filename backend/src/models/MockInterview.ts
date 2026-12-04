import { Schema, Types, model } from "mongoose";

export const MOCK_INTERVIEW_TYPES = ["hr", "technical", "behavioral"] as const;
export const MOCK_INTERVIEW_DIFFICULTIES = ["easy", "medium", "hard"] as const;
export const MOCK_INTERVIEW_EXPERIENCE = ["fresher", "junior", "mid", "senior"] as const;
export type MockInterviewType = (typeof MOCK_INTERVIEW_TYPES)[number];
export type MockInterviewDifficulty = (typeof MOCK_INTERVIEW_DIFFICULTIES)[number];
export type MockInterviewExperience = (typeof MOCK_INTERVIEW_EXPERIENCE)[number];
export type RubricKey = "relevance" | "completeness" | "clarity" | "structure";

export interface IRubricRating { score: number; rationale: string }
export interface IInterviewEvaluation {
  rubric: Record<RubricKey, IRubricRating>;
  strengths: string[];
  improvementPoints: string[];
  exampleAnswer: string;
  evaluatedAt: Date;
}
export interface IMockInterviewQuestion {
  _id: Types.ObjectId;
  prompt: string;
  focus: string;
  answer?: string;
  evaluation?: IInterviewEvaluation;
  answeredAt?: Date;
}
export interface IMockInterview {
  user: Types.ObjectId;
  roleTitle: string;
  experienceLevel: MockInterviewExperience;
  interviewType: MockInterviewType;
  difficulty: MockInterviewDifficulty;
  questions: IMockInterviewQuestion[];
  status: "in_progress" | "completed";
  startedAt: Date;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ratingSchema = new Schema<IRubricRating>({
  score: { type: Number, required: true, min: 1, max: 5 },
  rationale: { type: String, required: true, trim: true, maxlength: 500 },
}, { _id: false });
const evaluationSchema = new Schema<IInterviewEvaluation>({
  rubric: {
    relevance: { type: ratingSchema, required: true },
    completeness: { type: ratingSchema, required: true },
    clarity: { type: ratingSchema, required: true },
    structure: { type: ratingSchema, required: true },
  },
  strengths: { type: [{ type: String, trim: true, maxlength: 400 }], default: [] },
  improvementPoints: { type: [{ type: String, trim: true, maxlength: 400 }], default: [] },
  exampleAnswer: { type: String, required: true, trim: true, maxlength: 1800 },
  evaluatedAt: { type: Date, required: true },
}, { _id: false });
const questionSchema = new Schema<IMockInterviewQuestion>({
  prompt: { type: String, required: true, trim: true, maxlength: 700 },
  focus: { type: String, required: true, trim: true, maxlength: 100 },
  answer: { type: String, trim: true, maxlength: 4000 },
  evaluation: { type: evaluationSchema },
  answeredAt: Date,
});

const schema = new Schema<IMockInterview>({
  user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  roleTitle: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
  experienceLevel: { type: String, enum: MOCK_INTERVIEW_EXPERIENCE, required: true },
  interviewType: { type: String, enum: MOCK_INTERVIEW_TYPES, required: true },
  difficulty: { type: String, enum: MOCK_INTERVIEW_DIFFICULTIES, required: true },
  questions: { type: [questionSchema], required: true, validate: (items: unknown[]) => items.length >= 4 && items.length <= 6 },
  status: { type: String, enum: ["in_progress", "completed"], default: "in_progress", required: true },
  startedAt: { type: Date, required: true },
  completedAt: Date,
}, { timestamps: true });
schema.index({ user: 1, createdAt: -1 });
schema.set("toJSON", { transform: (_doc, ret) => { delete (ret as unknown as Record<string, unknown>).__v; return ret; } });

export const MockInterview = model<IMockInterview>("MockInterview", schema);
