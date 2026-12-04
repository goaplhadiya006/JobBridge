import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../config/env";
import { myRecommendations } from "../controllers/recommendation.controller";
import { authenticate, authorize } from "../middleware/auth";

// each call ranks up to 300 jobs in the ML service, so it is limited per client (skipped in tests)
const limiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 30,
  skip: () => env.NODE_ENV === "test",
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, message: "Too many recommendation requests. Please try again in a few minutes." },
});

const router = Router();
router.get("/", authenticate, authorize("job_seeker"), limiter, myRecommendations);
export default router;
