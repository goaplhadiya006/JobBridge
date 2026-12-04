import { Router } from "express";
import { deleteMyProfilePhoto, getMyProfilePhoto, getNotificationPreferences, updateMe, updateNotificationPreferences, uploadMyProfilePhoto } from "../controllers/user.controller";
import { authenticate, authorize } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { updateProfileSchema } from "../validators/auth.validators";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import { uploadProfilePhoto } from "../middleware/uploadProfilePhoto";
import { env } from "../config/env";

const router = Router();
router.put("/me", authenticate, validate(updateProfileSchema), updateMe);
const profilePhotoLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 12, skip: () => env.NODE_ENV === "test", standardHeaders: "draft-7", legacyHeaders: false });
router.get("/me/photo", authenticate, authorize("job_seeker"), getMyProfilePhoto);
router.put("/me/photo", authenticate, authorize("job_seeker"), profilePhotoLimiter, uploadProfilePhoto, uploadMyProfilePhoto);
router.delete("/me/photo", authenticate, authorize("job_seeker"), deleteMyProfilePhoto);
const notificationPreferencesSchema = z.object({
  applicationRemindersInApp: z.boolean().optional(), applicationRemindersEmail: z.boolean().optional(),
  jobAlertsInApp: z.boolean().optional(), jobAlertsEmail: z.boolean().optional(),
}).refine((value) => Object.keys(value).length > 0, "Choose at least one preference to update");
router.get("/me/notification-preferences", authenticate, getNotificationPreferences);
router.patch("/me/notification-preferences", authenticate, validate(notificationPreferencesSchema), updateNotificationPreferences);
export default router;
