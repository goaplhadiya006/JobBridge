import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../config/env";
import * as c from "../controllers/auth.controller";
import * as oauth from "../controllers/oauth.controller";
import { authenticate } from "../middleware/auth";
import { validate } from "../middleware/validate";
import * as v from "../validators/auth.validators";

const router = Router();
const base = { windowMs: 15 * 60 * 1000, skip: () => env.NODE_ENV === "test", standardHeaders: "draft-7" as const, legacyHeaders: false };
/** Login and password reset: only FAILED attempts count, so many students logging in from one shared IP are not blocked, but guessing is. */
const guessLimiter = rateLimit({ ...base, limit: 20, skipSuccessfulRequests: true, message: { success: false, message: "Too many failed attempts. Please wait 15 minutes and try again." } });
/** Register and forgot-password always "succeed" from the client's point of view, so every call counts (stops sign-up and email flooding). */
const authLimiter = rateLimit({ ...base, limit: 40, message: { success: false, message: "Too many attempts. Please wait 15 minutes and try again." } });
const verificationLimiter = rateLimit({ ...base, limit: 5, message: { success: false, message: "Too many verification requests. Please wait before trying again." } });

router.get("/oauth/:provider", oauth.start);
router.get("/oauth/:provider/callback", oauth.callback);

router.post("/register", authLimiter, validate(v.registerSchema), c.register);
router.post("/login", guessLimiter, validate(v.loginSchema), c.login);
router.post("/verify-email", guessLimiter, validate(v.verifyEmailSchema), c.verifyEmail);
router.post("/resend-verification", verificationLimiter, validate(v.resendVerificationSchema), c.resendVerification);
router.post("/forgot-password", authLimiter, validate(v.forgotPasswordSchema), c.forgotPassword);
router.post("/reset-password", guessLimiter, validate(v.resetPasswordSchema), c.resetPassword);
router.post("/logout", authenticate, c.logout);
router.get("/me", authenticate, c.me);
router.put("/change-password", authenticate, validate(v.changePasswordSchema), c.changePassword);

export default router;
