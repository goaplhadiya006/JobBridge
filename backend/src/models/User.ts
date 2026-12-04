import { Schema, model } from "mongoose";

export const ROLES = ["job_seeker", "recruiter", "admin"] as const;
export type UserRole = (typeof ROLES)[number];
export const JOB_TYPES = ["full_time", "part_time", "contract", "internship"] as const;
export type JobType = (typeof JOB_TYPES)[number];

export interface IEducation { institution: string; degree?: string; fieldOfStudy?: string; startYear?: number; endYear?: number }
export interface IExperience { company: string; title: string; startDate: string; endDate?: string; description?: string }

export interface IUser {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  isBlocked: boolean;
  tokenVersion: number; // bumped on password change/reset to invalidate older JWTs
  phone?: string;
  companyName?: string;
  companyWebsite?: string;
  location?: string;
  headline?: string;
  bio?: string;
  profilePhotoKey?: string;
  profilePhotoMimeType?: string;
  hasProfilePhoto?: boolean;
  skills: string[];
  education: IEducation[];
  experience: IExperience[];
  preferences: { jobTypes: JobType[]; locations: string[] };
  notificationPreferences: { applicationRemindersInApp: boolean; applicationRemindersEmail: boolean; jobAlertsInApp?: boolean; jobAlertsEmail?: boolean };
  lastLoginAt?: Date;
  authProviders: { provider: "google" | "github"; providerId: string }[];
  emailVerified?: boolean;
  emailVerificationTokenHash?: string;
  emailVerificationExpiresAt?: Date;
  emailVerificationConsumedAt?: Date;
  verificationEmailSentAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const educationSchema = new Schema<IEducation>({
  institution: { type: String, required: true, trim: true, maxlength: 150 },
  degree: { type: String, trim: true, maxlength: 150 },
  fieldOfStudy: { type: String, trim: true, maxlength: 150 },
  startYear: Number,
  endYear: Number,
});

const experienceSchema = new Schema<IExperience>({
  company: { type: String, required: true, trim: true, maxlength: 150 },
  title: { type: String, required: true, trim: true, maxlength: 150 },
  startDate: { type: String, required: true }, // "YYYY-MM"
  endDate: String, // empty = current role
  description: { type: String, trim: true, maxlength: 1500 },
});

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // No default: pre-feature records remain distinguishable and are handled by the explicit admin migration.
    emailVerified: { type: Boolean, select: true },
    emailVerificationTokenHash: { type: String, select: false },
    emailVerificationExpiresAt: { type: Date, select: false },
    emailVerificationConsumedAt: { type: Date, select: false },
    verificationEmailSentAt: { type: Date, select: false },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, default: "job_seeker", index: true },
    isBlocked: { type: Boolean, default: false },
    tokenVersion: { type: Number, default: 0 },
    phone: { type: String, trim: true, maxlength: 20 },
    companyName: { type: String, trim: true, maxlength: 120 },
    companyWebsite: { type: String, trim: true, maxlength: 300 },
    location: { type: String, trim: true, maxlength: 100 },
    headline: { type: String, trim: true, maxlength: 120 },
    bio: { type: String, trim: true, maxlength: 1000 },
    profilePhotoKey: { type: String, select: false },
    profilePhotoMimeType: { type: String, enum: ["image/jpeg", "image/png", "image/webp"], select: false },
    hasProfilePhoto: { type: Boolean, default: false },
    skills: { type: [String], default: [] },
    education: { type: [educationSchema], default: [] },
    experience: { type: [experienceSchema], default: [] },
    preferences: {
      jobTypes: { type: [String], enum: JOB_TYPES, default: [] },
      locations: { type: [String], default: [] },
    },
    notificationPreferences: {
      applicationRemindersInApp: { type: Boolean, default: true },
      applicationRemindersEmail: { type: Boolean, default: false },
      jobAlertsInApp: { type: Boolean, default: true },
      jobAlertsEmail: { type: Boolean, default: true },
    },
    lastLoginAt: Date,
    authProviders: {
      type: [{ provider: { type: String, enum: ["google", "github"], required: true }, providerId: { type: String, required: true } }],
      default: [],
    },
  },
  { timestamps: true }
);

userSchema.index({ createdAt: -1 });
userSchema.index({ emailVerificationTokenHash: 1 }, { sparse: true });

userSchema.set("toJSON", {
  transform: (_doc, ret) => {
    const r = ret as unknown as Record<string, unknown>;
    delete r.passwordHash;
    delete r.tokenVersion;
    delete r.emailVerificationTokenHash;
    delete r.emailVerificationExpiresAt;
    delete r.emailVerificationConsumedAt;
    delete r.verificationEmailSentAt;
    delete r.__v;
    return r;
  },
});

export const User = model<IUser>("User", userSchema);
