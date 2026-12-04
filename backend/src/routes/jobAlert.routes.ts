import { Router } from "express";
import * as c from "../controllers/jobAlert.controller";
import { authenticate, authorize } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { createJobAlertSchema, updateJobAlertSchema } from "../validators/jobAlert.validators";

const router = Router();
router.post("/:id/unsubscribe", c.unsubscribeJobAlert);
router.use(authenticate, authorize("job_seeker"));
router.get("/", c.listJobAlerts);
router.post("/", validate(createJobAlertSchema), c.createJobAlert);
router.patch("/:id", validate(updateJobAlertSchema), c.updateJobAlert);
router.delete("/:id", c.deleteJobAlert);
export default router;
