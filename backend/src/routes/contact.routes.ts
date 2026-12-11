import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../config/env";
import { sendMessage } from "../controllers/contact.controller";
import { optionalAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { contactSchema } from "../validators/admin.validators";

// Authenticated contact form: keep it from being used to flood the admin inbox (skipped in tests)
const contactLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  skip: () => env.NODE_ENV === "test",
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, message: "You've sent several messages already. Please try again in an hour." },
});

const router = Router();
router.post("/", optionalAuth, contactLimiter, validate(contactSchema), sendMessage);
export default router;
