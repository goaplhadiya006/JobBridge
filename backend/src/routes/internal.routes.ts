import { Router } from "express";
import { timingSafeEqual } from "node:crypto";
import { env } from "../config/env";
import { dispatchJobAlerts } from "../services/jobAlerts";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";

const router = Router();

router.post("/job-alerts/dispatch", asyncHandler(async (req, res) => {
  const secret = env.JOB_ALERTS_CRON_SECRET;
  if (!secret) throw new ApiError(503, "Job alerts dispatcher is not configured.");
  const header = req.get("authorization") ?? "";
  const provided = header.startsWith("Bearer ") ? Buffer.from(header.slice(7)) : Buffer.alloc(0);
  const expected = Buffer.from(secret);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) throw ApiError.unauthorized("Invalid scheduler credentials.");
  res.json({ success: true, ...(await dispatchJobAlerts()) });
}));

export default router;
