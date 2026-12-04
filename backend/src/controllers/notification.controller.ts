import { Types } from "mongoose";
import { Notification } from "../models/Notification";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";
import { pageQuerySchema } from "../validators/application.validators";

export const listNotifications = asyncHandler(async (req, res) => {
  const { page, limit } = pageQuerySchema.parse(req.query);
  const filter = { user: req.user!._id };
  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Notification.countDocuments(filter),
    Notification.countDocuments({ ...filter, isRead: false }),
  ]);
  res.json({ success: true, notifications, unreadCount, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

export const unreadCount = asyncHandler(async (req, res) => {
  res.json({ success: true, unreadCount: await Notification.countDocuments({ user: req.user!._id, isRead: false }) });
});

export const markRead = asyncHandler(async (req, res) => {
  if (!Types.ObjectId.isValid(req.params.id)) throw ApiError.notFound("Notification not found.");
  const n = await Notification.findOneAndUpdate({ _id: req.params.id, user: req.user!._id }, { isRead: true }, { new: true });
  if (!n) throw ApiError.notFound("Notification not found."); // also covers other users' notifications
  res.json({ success: true, notification: n });
});

export const markAllRead = asyncHandler(async (req, res) => {
  const r = await Notification.updateMany({ user: req.user!._id, isRead: false }, { isRead: true });
  res.json({ success: true, updated: r.modifiedCount });
});
