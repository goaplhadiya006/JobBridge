import { ContactMessage } from "../models/ContactMessage";
import { logActivity } from "../services/activity";
import { asyncHandler } from "../utils/asyncHandler";
import type { ContactInput } from "../validators/admin.validators";

/** Accepts contact messages from authenticated users and links each message to its sender. */
export const sendMessage = asyncHandler(async (req, res) => {
  const b = req.body as ContactInput;
  const msg = await ContactMessage.create({ ...b, user: req.user?._id });
  await logActivity(req.user ?? null, "message_received", `New contact message: "${msg.subject}"`, { type: "message", id: msg._id });
  res.status(201).json({ success: true, message: "Thanks for getting in touch. We'll reply to the email address you gave." });
});
