import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../config/env";
import { createMockInterview, getMockInterview, listMockInterviews, submitMockInterviewAnswer } from "../controllers/mockInterview.controller";
import { authenticate, authorize } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { createMockInterviewSchema, submitMockInterviewAnswerSchema } from "../validators/mockInterview.validators";

const generationLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, limit: 5, skip: () => env.NODE_ENV === "test", standardHeaders: "draft-7", legacyHeaders: false,
  message: { success: false, message: "Too many interview sessions. Please wait a few minutes and try again." },
});
const evaluationLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, limit: 30, skip: () => env.NODE_ENV === "test", standardHeaders: "draft-7", legacyHeaders: false,
  message: { success: false, message: "Too many interview answers. Please wait a few minutes and try again." },
});
const router = Router();
router.use(authenticate, authorize("job_seeker"));
router.get("/", listMockInterviews);
router.post("/", generationLimiter, validate(createMockInterviewSchema), createMockInterview);
router.get("/:id", getMockInterview);
router.post("/:id/answer", evaluationLimiter, validate(submitMockInterviewAnswerSchema), submitMockInterviewAnswer);
export default router;
