import { Router } from "express";
import * as c from "../controllers/notification.controller";
import { authenticate } from "../middleware/auth";

const router = Router();
router.use(authenticate);
router.get("/", c.listNotifications);
router.get("/unread-count", c.unreadCount);
router.put("/read-all", c.markAllRead); // before "/:id/read"
router.put("/:id/read", c.markRead);

export default router;
