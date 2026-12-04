import { Router } from "express";
import * as c from "../controllers/admin.controller";
import { authenticate, authorize } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { blockSchema, companyModerationSchema, createSkillSchema, jobModerationSchema, messageUpdateSchema, updateSkillSchema } from "../validators/admin.validators";
import * as moderation from "../controllers/moderation.controller";
import { moderationReportUpdateSchema, verificationDecisionSchema } from "../validators/admin.validators";

const router = Router();
// Every admin route needs a valid token AND the admin role; there is no public or recruiter access.
router.use(authenticate, authorize("admin"));

router.get("/overview", c.getOverview);
router.get("/analytics", c.getAnalytics);

router.get("/users", c.listUsers);
router.patch("/users/:id/block", validate(blockSchema), c.setUserBlocked);

router.get("/companies", c.listCompanies);
router.patch("/companies/:id", validate(companyModerationSchema), c.moderateCompany);
router.get("/moderation/verifications", moderation.listVerifications);
router.get("/moderation/verifications/:id/document", moderation.getVerificationDocument);
router.patch("/moderation/verifications/:id", validate(verificationDecisionSchema), moderation.decideVerification);
router.get("/moderation/reports", moderation.listReports);
router.patch("/moderation/reports/:id", validate(moderationReportUpdateSchema), moderation.reviewReport);

router.get("/jobs", c.listJobs("jobs"));
router.get("/internships", c.listJobs("internships"));
router.patch("/jobs/:id/moderation", validate(jobModerationSchema), c.moderateJob); // also used for internships

router.get("/applications", c.listApplications);

router.get("/skills", c.listSkills);
router.get("/skills/export", c.exportSkills); // before "/skills/:id"
router.post("/skills", validate(createSkillSchema), c.createSkill);
router.put("/skills/:id", validate(updateSkillSchema), c.updateSkill);
router.delete("/skills/:id", c.deleteSkill);

router.get("/messages", c.listMessages);
router.patch("/messages/:id", validate(messageUpdateSchema), c.updateMessage);
router.delete("/messages/:id", c.deleteMessage);

router.get("/activity", c.listActivity);

export default router;
