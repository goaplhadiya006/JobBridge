import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../config/env";
import { createResumeJobMatch, jobMatch, savedResumeJobMatch } from "../controllers/match.controller";
import * as c from "../controllers/job.controller";
import { authenticate, authorize, optionalAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { createJobSchema, jobStatusSchema, updateJobSchema } from "../validators/job.validators";
import { resumeJobMatchBodySchema } from "../validators/resumeJobMatch.validators";

// every call reaches the ML service, so it is limited per client (skipped in tests)
const matchLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 120,
  skip: () => env.NODE_ENV === "test",
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, message: "Too many match requests. Please try again in a few minutes." },
});

const resumeMatchLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  skip: () => env.NODE_ENV === "test",
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, message: "Too many resume matches. Please try again later." },
});

const router = Router();
const recruiterOrAdmin = [authenticate, authorize("recruiter", "admin")];

router.get("/", c.searchJobs());
router.get("/mine", authenticate, authorize("recruiter"), c.myJobs);
router.post("/", authenticate, authorize("recruiter"), validate(createJobSchema), c.createJob);
router.get("/:id/match", authenticate, authorize("job_seeker"), matchLimiter, jobMatch);
router.get("/:id/resume-match", authenticate, authorize("job_seeker"), (req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); }, savedResumeJobMatch);
router.post("/:id/resume-match", authenticate, authorize("job_seeker"), resumeMatchLimiter, validate(resumeJobMatchBodySchema), (req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); }, createResumeJobMatch);
router.get("/:id", optionalAuth, c.getJob);
router.put("/:id", ...recruiterOrAdmin, validate(updateJobSchema), c.updateJob);
router.patch("/:id/status", ...recruiterOrAdmin, validate(jobStatusSchema), c.setJobStatus);
router.delete("/:id", ...recruiterOrAdmin, c.deleteJob);

export default router;
