import { Router } from "express";
import { searchJobs } from "../controllers/job.controller";

// Internships are jobs with type "internship"; creating/editing goes through /api/jobs.
const router = Router();
router.get("/", searchJobs("internship"));
export default router;
