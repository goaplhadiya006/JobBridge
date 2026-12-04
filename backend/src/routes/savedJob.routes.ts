import { Router } from "express";
import * as c from "../controllers/savedJob.controller";
import { authenticate, authorize } from "../middleware/auth";

const router = Router();
router.use(authenticate, authorize("job_seeker"));
router.get("/", c.listSaved);
router.post("/:jobId", c.saveJob);
router.delete("/:jobId", c.unsaveJob);

export default router;
