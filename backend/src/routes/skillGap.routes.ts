import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../config/env";
import { mySkillGap } from "../controllers/skillGap.controller";
import { authenticate, authorize } from "../middleware/auth";

// each call may rank and analyse up to a few hundred jobs in the ML service, so it is limited per client (skipped in tests)
const limiter = rateLimit({
  windowMs: 10 * 60 * 1000, limit: 40, skip: () => env.NODE_ENV === "test", standardHeaders: "draft-7", legacyHeaders: false,
  message: { success: false, message: "Too many skill gap requests. Please try again in a few minutes." },
});

const router = Router();
router.get("/", authenticate, authorize("job_seeker"), limiter, mySkillGap);
export default router;
