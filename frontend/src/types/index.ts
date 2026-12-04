export type UserRole = "job_seeker" | "recruiter" | "admin";
export type JobType = "full_time" | "part_time" | "contract" | "internship";

export interface Education { institution: string; degree?: string; fieldOfStudy?: string; startYear?: number; endYear?: number }
export interface Experience { company: string; title: string; startDate: string; endDate?: string; description?: string }

export interface User {
  _id: string;
  name: string;
  email: string;
  role: UserRole;
  phone?: string;
  companyName?: string;
  companyWebsite?: string;
  location?: string;
  headline?: string;
  bio?: string;
  hasProfilePhoto?: boolean;
  skills: string[];
  education: Education[];
  experience: Experience[];
  preferences: { jobTypes: JobType[]; locations: string[] };
}

export interface HealthStatus {
  success: boolean;
  api: "up" | "down";
  database: "up" | "down";
  mlService: "up" | "down";
  mlDetail?: string;
  uptimeSeconds: number;
  timestamp: string;
}

export interface Company {
  _id: string; name: string; slug: string; description?: string; website?: string; industry?: string;
  size?: string; location?: string; logoUrl?: string; isVerified: boolean; openJobs?: number;
}
export type JobStatus = "draft" | "published" | "closed";
export interface Job {
  _id: string;
  company: Pick<Company, "_id" | "name" | "slug" | "logoUrl" | "location" | "industry" | "website" | "isVerified">;
  title: string; description: string; requirements?: string; skills: string[]; category: string;
  type: JobType; location: string; isRemote: boolean; workplaceType?: "remote" | "hybrid" | "onsite"; experienceLevel: string; minExperienceYears: number;
  educationLevel: string; salary?: { min?: number; max?: number; currency: string; period: "month" | "year" };
  openings: number; deadline?: string; status: JobStatus; isBlocked: boolean; publishedAt?: string; createdAt: string;
}
export interface Pagination { page: number; limit: number; total: number; pages: number }

export interface Resume {
  _id: string; originalName: string; sizeBytes: number; pageCount: number; wordCount: number;
  hasText: boolean; isPrimary: boolean; createdAt: string;
}
export interface AnalysisSummary { overallScore: number; analyzedAt: string }
export interface AnalysisSkill { name: string; category: string; mentions: number }
export interface ResumeAnalysis {
  _id: string;
  resume: string;
  analyzerVersion: string;
  overallScore: number;
  breakdown: { skills: number; experience: number; education: number; projects: number; keywords: number; formatting: number };
  strengths: string[];
  weaknesses: string[];
  suggestions: string[];
  skills: AnalysisSkill[];
  contact: { name?: string; email?: string; phone?: string; linkedin?: string; github?: string };
  education: { highestLevel?: string; entries: { degree: string; level: string; field?: string; institution?: string; year?: number }[] };
  experience: { totalYears: number; hasSection: boolean; entries: { text: string; start: string; end: string; months: number }[] };
  projects: { title: string; words: number; technologies: string[]; hasMetric: boolean }[];
  certifications: string[];
  category?: { predicted: string; confidence: number; lowConfidence: boolean; top: { label: string; probability: number }[]; evidence: string[]; modelVersion?: string };
  keywords: { actionVerbs: string[]; metricsCount: number };
  sectionsFound: string[];
  stats: { pageCount: number; wordCount: number; bulletCount: number };
  analyzedAt: string;
}
export type ResumeSummary = Pick<Resume, "_id" | "originalName" | "pageCount" | "wordCount" | "hasText" | "createdAt">;

export type ApplicationStatus = "applied" | "reviewing" | "shortlisted" | "interview" | "selected" | "rejected" | "withdrawn";
export interface ApplicationStatusEvent { status: ApplicationStatus; changedAt: string; changedBy?: string; actorType: "candidate" | "recruiter" | "admin" | "system" }
export interface CandidateTracker { notes: string; followUpAt?: string; reminderAt?: string; reminderChannel: "in_app" | "email" | "both"; reminderEnabled: boolean; reminderSentAt?: string }
export interface Application {
  _id: string;
  user: string | (Pick<User, "_id" | "name" | "email" | "headline" | "location" | "skills"> & Partial<Pick<User, "phone" | "bio" | "education" | "experience">>);
  job: { _id: string; title: string; type: JobType; location: string; status: JobStatus; company: { name: string; slug: string } };
  resume?: string | ResumeSummary; // id right after applying; populated when a recruiter opens the application
  coverLetter?: string;
  status: ApplicationStatus;
  statusHistory?: ApplicationStatusEvent[];
  candidateTracker?: CandidateTracker;
  matchScore?: number;
  matchingSkills: string[];
  missingSkills: string[];
  matchDetails?: StoredMatchDetails;
  createdAt: string;
}
export interface CandidateRankingCriterion { score: number | null; weight: number; label?: string }
export interface RankedCandidate {
  applicationId: string; rank: number; status: ApplicationStatus; createdAt: string; score: number | null;
  criteria: { skills: CandidateRankingCriterion; experience: CandidateRankingCriterion; qualifications: CandidateRankingCriterion };
  matchedRequirements: string[]; missingRequirements: string[]; uncertainty: string[];
  matchingSkills: string[]; missingSkills: string[]; criteriaCoverage: string;
}
export interface CandidateRankingResult {
  candidates: RankedCandidate[]; pagination: Pagination; explanation: string;
  jobCriteria: { title: string; skills: string[]; minExperienceYears: number; experienceLevel: string; educationLevel: string };
}
export interface AppNotification { _id: string; type: string; title: string; message: string; link?: string; isRead: boolean; createdAt: string }
export interface JobViewer { applied: boolean; saved: boolean }

export type MatchComponentName = "text" | "skills" | "experience" | "education" | "preferences";
export interface MatchComponent { score: number | null; weight: number; effectiveWeight: number; label: string | null; detail?: Record<string, unknown> }
export interface MissingSkill { name: string; category: string; priority: "high" | "medium" }
/** Result of GET /jobs/:id/match (live). */
export interface JobMatch {
  matchScore: number; verdict: string; textSimilarity: number;
  matchingSkills: string[]; missingSkills: string[]; missingSkillDetails: MissingSkill[];
  experienceMatch: string | null; educationMatch: string | null;
  components: Record<MatchComponentName, MatchComponent>;
  explanations: string[]; modelVersion?: string;
}
export interface MatchBasis { resume: { id: string; name: string } | null; resumeAnalyzed: boolean; notes: string[] }
/** Stored on an application when it was scored (components have optional score instead of null). */
export interface StoredMatchDetails {
  verdict: string; textSimilarity: number; experienceMatch?: string; educationMatch?: string;
  components: Record<MatchComponentName, { score?: number; weight: number; effectiveWeight: number; label?: string }>;
  missingSkillDetails: MissingSkill[]; explanations: string[];
  basis: { resumeAnalyzed: boolean; notes: string[] }; modelVersion?: string; computedAt: string;
}

export interface Recommendation {
  rank: number; job: Job; matchScore: number; verdict: string;
  matchingSkills: string[]; missingSkills: string[]; missingSkillDetails: MissingSkill[]; reasons: string[]; saved: boolean;
}
export interface RecommendationList {
  recommendations: Recommendation[]; stale: boolean; message?: string; generatedAt?: string;
  poolSize: number; truncated: boolean; resume: { id: string; name: string } | null; resumeAnalyzed: boolean;
}

// ---- Phase 10: skill gap and AI Career Assistant
export type GapPriority = "high" | "medium" | "low";
export interface GapSkill { name: string; category: string; demand: number; jobsRequiring: number; jobsMentioning: number }
export interface GapMissingSkill extends GapSkill { priority: GapPriority; requiredShare: number; reason: string; missingPrerequisites: string[]; buildsOn: string[] }
export interface SkillGapData {
  targetJobs: number; userSkillCount: number; coverage: number | null; haveCount: number; missingCount: number;
  have: GapSkill[]; missing: GapMissingSkill[];
  recommendedToLearn: { order: number; name: string; category: string; priority: GapPriority; reason: string; isPrerequisite: boolean; unlocks: string[] }[];
  categories: { category: string; have: number; missing: number; coverage: number }[];
  perJob: { jobId: string | null; coverage: number | null; skillsTotal: number; skillsMatched: number; missingRequired: string[]; missingOtherCount: number }[];
  summary: string; modelVersion?: string;
}
export interface GapJobBrief {
  id: string; title: string; type: string; location: string; isRemote: boolean; category: string;
  company: { name: string; slug?: string; logoUrl?: string } | null; matchScore?: number;
}
export interface SkillGapResponse {
  target: { kind: "job" | "category" | "recommended"; category?: string; count: number; jobs: GapJobBrief[] };
  gap: SkillGapData | null; basis: MatchBasis; message?: string;
}
export interface CareerAssistantData {
  resume: { id: string; name: string; score: number; breakdown: Record<string, number>; strengths: string[]; weaknesses: string[]; suggestions: string[] } | null;
  topCareer: { label: string; confidence: number; lowConfidence: boolean } | null;
  careerPaths: { label: string; probability: number; openJobs: number }[];
  ai: { available: boolean; stale: boolean; message?: string };
  recommendedJob: { job: GapJobBrief; matchScore: number; verdict: string; matchingSkills: string[]; missingSkills: string[] } | null;
  skillGap: { coverage: number | null; summary: string; targetJobs: number } | null;
  missingSkills: string[]; recommendedSkills: string[]; notes: string[];
}

export type CareerRoadmapStatus = "active" | "paused" | "completed";
export interface CareerRoadmapMilestone {
  _id: string; week: number; title: string; skill: string; tasks: string[]; prerequisites: string[];
  effortHours: number; status: "pending" | "completed"; completedAt?: string; notes: string;
}
export interface CareerRoadmap {
  _id: string;
  target: { kind: "role" | "job"; roleTitle?: string; job?: string; title: string };
  title: string; status: CareerRoadmapStatus; hoursPerWeek: number;
  source: { summary: string; matchedSkills: string[]; missingSkills: { name: string; category: string; priority?: GapPriority; reason?: string; prerequisites: string[] }[]; modelVersion?: string; generatedAt: string };
  portfolioActions: string[]; milestones: CareerRoadmapMilestone[];
  progress: { completed: number; total: number; percent: number };
  createdAt: string; updatedAt: string;
}

// ---- Phase 11: admin panel and analytics
export interface CountItem { label: string; count: number }
export interface SkillCount extends CountItem { inCatalog: boolean }
export interface SeriesPoint { date: string; count: number }
export interface MlHealthInfo { status: "up" | "down"; detail?: string; version?: string; skillsLoaded?: number; models?: string[] }
export interface AdminTotals {
  users: number; recruiters: number; jobSeekers: number; admins: number; blockedUsers: number;
  companies: number; verifiedCompanies: number; jobs: number; internships: number; openListings: number;
  applications: number; resumes: number; resumeAnalyses: number;
  averageMatchScore: number | null; scoredApplications: number; averageResumeScore: number | null;
}
export interface ActivityEntry {
  _id: string; action: string; summary: string; actorName?: string; actorRole?: UserRole; targetType?: string; targetId?: string; createdAt: string;
}
export interface AdminOverview {
  totals: AdminTotals; newMessages: number; recentActivity: ActivityEntry[];
  attention: { pendingVerifications: number; unresolvedReports: number };
  system: { api: "up" | "down"; database: "up" | "down"; mlService: "up" | "down"; ml: MlHealthInfo };
}
export interface AdminAnalytics {
  generatedAt: string; totals: AdminTotals;
  trends: { days: number; users: SeriesPoint[]; jobs: SeriesPoint[]; applications: SeriesPoint[] };
  distributions: { jobCategories: CountItem[]; applicationStatuses: CountItem[]; userRoles: CountItem[]; jobTypes: CountItem[] };
  skills: {
    capped: boolean; resumesAnalysed: number; liveJobs: number; applicationsWithGaps: number; usersWithRecommendations: number;
    mostCommonOnResumes: SkillCount[]; mostDemandedInJobs: SkillCount[]; mostMissingInApplications: SkillCount[];
    mostMissingInRecommendations: SkillCount[]; notInCatalog: SkillCount[];
  };
  ml: {
    resumeScore: { average: number | null; min: number | null; max: number | null; analysed: number; distribution: CountItem[] };
    resumeCategories: { items: CountItem[]; lowConfidence: number; classified: number };
    matchScore: { average: number | null; min: number | null; max: number | null; scoredApplications: number; distribution: CountItem[] };
    topRecommendedJobs: { jobId: string; title: string; category: string; company: string; timesRecommended: number; averageMatch: number }[];
  };
  mlService: MlHealthInfo;
}
export interface AdminUserRow {
  _id: string; name: string; email: string; role: UserRole; isBlocked: boolean; location?: string; lastLoginAt?: string; createdAt: string;
  applicationCount: number; jobCount: number;
}
export interface AdminCompanyRow extends Company {
  isBlocked: boolean; createdAt: string; jobCount: number; owner: { _id: string; name: string; email: string; isBlocked: boolean } | null;
}
export interface AdminJobRow {
  _id: string; title: string; type: JobType; category: string; location: string; status: JobStatus; isBlocked: boolean; skills: string[];
  createdAt: string; publishedAt?: string; applicationCount: number;
  company: { _id: string; name: string; slug: string } | null; postedBy: { _id: string; name: string; email: string } | null;
}
export interface AdminApplicationRow {
  _id: string; status: ApplicationStatus; matchScore?: number; matchingSkills: string[]; missingSkills: string[]; createdAt: string;
  user: { _id: string; name: string; email: string } | null;
  job: { _id: string; title: string; type: JobType; company: { name: string; slug: string } | null } | null;
}
export interface AdminSkill { _id: string; name: string; category: string; aliases: string[]; isActive: boolean; createdAt: string }
export type MessageStatus = "new" | "read" | "resolved";
export interface ContactMessageRow { _id: string; name: string; email: string; subject: string; message: string; status: MessageStatus; user?: string; handledAt?: string; createdAt: string }
