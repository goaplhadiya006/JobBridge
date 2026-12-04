import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../config/env";
import * as c from "../controllers/application.controller";
import { authenticate, authorize } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { applicationStatusSchema, applySchema, candidateTrackerSchema } from "../validators/application.validators";
import { acceptInterviewSchema, cancelInterviewSchema, proposeInterviewSchema } from "../validators/interview.validators";
import * as interview from "../controllers/interview.controller";

const rescoreLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 60,
  skip: () => env.NODE_ENV === "test",
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, message: "Too many re-score requests. Please try again in a few minutes." },
});
const trackerWriteLimiter = rateLimit({
  windowMs: 60 * 1000, limit: 30, skip: () => env.NODE_ENV === "test", standardHeaders: "draft-7", legacyHeaders: false,
  message: { success: false, message: "Too many tracker updates. Please wait a minute and try again." },
});
const rankingLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, limit: 60, skip: () => env.NODE_ENV === "test", standardHeaders: "draft-7", legacyHeaders: false,
  message: { success: false, message: "Too many candidate ranking requests. Please wait a few minutes and try again." },
});
const interviewLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 30, skip: () => env.NODE_ENV === "test", standardHeaders: "draft-7", legacyHeaders: false, message: { success: false, message: "Too many interview scheduling requests. Please try again later." } });

const router = Router();
router.use(authenticate);

router.post("/", authorize("job_seeker"), validate(applySchema), c.apply);
router.get("/mine/summary", authorize("job_seeker"), c.myApplicationSummary);
router.get("/mine", authorize("job_seeker"), c.myApplications);
router.get("/mine/interviews", authorize("job_seeker"), interview.getMyInterviews);
router.get("/interviews", authorize("recruiter"), interview.getRecruiterInterviews);
router.get("/ranking", authorize("recruiter"), rankingLimiter, c.rankReceivedApplications);
router.get("/received", authorize("recruiter", "admin"), c.receivedApplications); // before "/:id"
router.delete("/received/:id", authorize("recruiter"), c.archiveReceivedApplication);
router.patch("/:id/tracker", authorize("job_seeker"), trackerWriteLimiter, validate(candidateTrackerSchema), c.updateCandidateTracker);
router.get("/:id/interview", interview.getInterview);
router.put("/:id/interview", authorize("recruiter", "admin"), interviewLimiter, validate(proposeInterviewSchema), interview.proposeInterview);
router.post("/:id/interview/accept", authorize("job_seeker"), interviewLimiter, validate(acceptInterviewSchema), interview.acceptInterview);
router.post("/:id/interview/cancel", interviewLimiter, validate(cancelInterviewSchema), interview.cancelInterview);
router.post("/:id/withdraw", authorize("job_seeker"), trackerWriteLimiter, c.withdrawApplication);
router.get("/:id", c.getApplication);
router.post("/:id/rescore", authorize("recruiter", "admin"), rescoreLimiter, c.rescoreApplication);
router.patch("/:id/status", authorize("recruiter", "admin"), validate(applicationStatusSchema), c.updateApplicationStatus);

export default router;
