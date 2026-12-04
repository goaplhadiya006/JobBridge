import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../config/env";
import { careerAssistant, careerAssistantGuidance } from "../controllers/careerAssistant.controller";
import { authenticate, authorize } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { careerGuidanceSchema } from "../validators/careerAssistant.validators";

const limiter = rateLimit({
  windowMs: 10 * 60 * 1000, limit: 40, skip: () => env.NODE_ENV === "test", standardHeaders: "draft-7", legacyHeaders: false,
  message: { success: false, message: "Too many requests. Please try again in a few minutes." },
});

const router = Router();
router.get("/", authenticate, authorize("job_seeker"), limiter, careerAssistant);
const guidanceLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, limit: 12, skip: () => env.NODE_ENV === "test", standardHeaders: "draft-7", legacyHeaders: false,
  message: { success: false, message: "Too many career-guidance requests. Please try again in a few minutes." },
});
router.post("/guidance", authenticate, authorize("job_seeker"), guidanceLimiter, validate(careerGuidanceSchema), careerAssistantGuidance);
export default router;
