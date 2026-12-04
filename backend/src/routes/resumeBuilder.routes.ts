import { Router } from "express";
import rateLimit from "express-rate-limit";
import { createResumeVersion, deleteResumeVersion, getResumeVersion, improveResumeText, listResumeVersions, printResumeVersion, updateResumeVersion } from "../controllers/resumeBuilder.controller";
import { authenticate, authorize } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { createResumeBuilderSchema, improveResumeTextSchema, updateResumeBuilderSchema } from "../validators/resumeBuilder.validators";
import { env } from "../config/env";

const aiLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 12, skip: () => env.NODE_ENV === "test", standardHeaders: "draft-7", legacyHeaders: false, message: { success: false, message: "Too many resume rewrite requests. Please wait a few minutes and try again." } });
const router = Router();
router.use(authenticate, authorize("job_seeker"));
router.get("/", listResumeVersions);
router.post("/", validate(createResumeBuilderSchema), createResumeVersion);
router.get("/:id", getResumeVersion);
router.get("/:id/print", printResumeVersion);
router.put("/:id", validate(updateResumeBuilderSchema), updateResumeVersion);
router.delete("/:id", deleteResumeVersion);
router.post("/:id/improve", aiLimiter, validate(improveResumeTextSchema), improveResumeText);
export default router;
