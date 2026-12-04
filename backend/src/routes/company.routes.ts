import { Router } from "express";
import * as c from "../controllers/company.controller";
import { authenticate, authorize } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { companySchema } from "../validators/job.validators";

const router = Router();
const recruiter = [authenticate, authorize("recruiter")];

router.get("/", c.listCompanies);
// "mine" routes must be declared before "/:slug"
router.get("/mine", ...recruiter, c.getMyCompany);
router.post("/", ...recruiter, validate(companySchema), c.createCompany);
router.put("/mine", ...recruiter, validate(companySchema.partial()), c.updateMyCompany);
router.get("/:slug", c.getCompanyBySlug);

export default router;
