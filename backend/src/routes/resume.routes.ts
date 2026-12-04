import { Router } from "express";
import rateLimit from "express-rate-limit";
import * as c from "../controllers/resume.controller";
import { authenticate, authorize } from "../middleware/auth";
import { uploadResumeFile } from "../middleware/upload";
import { env } from "../config/env";

const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  skip: () => env.NODE_ENV === "test",
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, message: "Too many uploads. Please try again later." },
});

const analyzeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  skip: () => env.NODE_ENV === "test",
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, message: "Too many analysis requests. Please try again later." },
});

const router = Router();
router.use(authenticate);

router.post("/", authorize("job_seeker"), uploadLimiter, uploadResumeFile, c.uploadResume);
router.get("/mine", authorize("job_seeker"), c.myResumes);
router.get("/:id/file", c.downloadResume); // access rules live in the controller
router.post("/:id/analyze", authorize("job_seeker"), analyzeLimiter, c.analyzeResume);
router.get("/:id/analysis", authorize("job_seeker"), c.getAnalysis);
router.patch("/:id/primary", authorize("job_seeker"), c.setPrimary);
router.delete("/:id", authorize("job_seeker"), c.deleteResume);

export default router;
