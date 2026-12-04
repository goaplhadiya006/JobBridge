import { Router } from "express";
import rateLimit from "express-rate-limit";
import * as c from "../controllers/moderation.controller";
import { authenticate, authorize } from "../middleware/auth";

const router = Router();
const reportLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: "draft-7", legacyHeaders: false, message: { success: false, message: "Too many reports. Please try again later." } });
router.post("/", authenticate, authorize("job_seeker"), reportLimit, c.createReport);
export default router;
