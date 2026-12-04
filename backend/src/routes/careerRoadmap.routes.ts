import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../config/env";
import * as c from "../controllers/careerRoadmap.controller";
import { authenticate, authorize } from "../middleware/auth";

const generateLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, limit: 5, skip: () => env.NODE_ENV === "test", standardHeaders: "draft-7", legacyHeaders: false,
  message: { success: false, message: "Too many roadmap generation requests. Please wait a few minutes and try again." },
});

const router = Router();
router.use(authenticate, authorize("job_seeker"));
router.get("/", c.listCareerRoadmaps);
router.post("/", generateLimiter, c.createCareerRoadmap);
router.get("/:id", c.getCareerRoadmap);
router.patch("/:id", c.updateCareerRoadmap);
router.post("/:id/recalculate", generateLimiter, c.recalculateCareerRoadmap);
router.delete("/:id", c.deleteCareerRoadmap);
export default router;
