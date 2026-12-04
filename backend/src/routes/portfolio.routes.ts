import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../config/env";
import * as c from "../controllers/portfolio.controller";
import { authenticate, authorize } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { savePortfolioSchema } from "../validators/portfolio.validators";

const saveLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, skip: () => env.NODE_ENV === "test", standardHeaders: "draft-7", legacyHeaders: false, message: { success: false, message: "Too many portfolio saves. Please try again later." } });
const router = Router();
router.get("/me", authenticate, authorize("job_seeker"), c.getMyPortfolio);
router.put("/me", authenticate, authorize("job_seeker"), saveLimiter, validate(savePortfolioSchema), c.saveMyPortfolio);
router.get("/:slug", c.getPublicPortfolio);
export default router;
