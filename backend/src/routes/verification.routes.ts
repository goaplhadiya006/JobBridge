import { Router } from "express";
import rateLimit from "express-rate-limit";
import * as c from "../controllers/companyVerification.controller";
import { authenticate, authorize } from "../middleware/auth";
import { uploadVerificationDocument } from "../middleware/uploadVerification";

const router = Router();
const submissionLimit = rateLimit({ windowMs: 24 * 60 * 60 * 1000, limit: 5, standardHeaders: "draft-7", legacyHeaders: false, message: { success: false, message: "Too many verification submissions. Try again later." } });
router.use(authenticate, authorize("recruiter"));
router.get("/mine", c.getMine);
router.post("/mine", submissionLimit, uploadVerificationDocument, c.submit);
export default router;
