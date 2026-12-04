import { Router } from "express";
import { dbState } from "../config/db";
import { checkHealth } from "../services/mlService";

const router = Router();

/** The ML check has a short timeout and never throws: the portal must work without it. */
router.get("/", async (_req, res) => {
  const ml = await checkHealth();
  const database = dbState() === 1 ? "up" : "down";
  res.status(database === "up" ? 200 : 503).json({
    success: database === "up",
    api: "up",
    database,
    mlService: ml.status,
    mlDetail: ml.detail,
    ml: ml.status === "up" ? { version: ml.version, skillsLoaded: ml.skillsLoaded, models: ml.models } : undefined,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

export default router;
