import type { Types } from "mongoose";
import { Notification, NotificationType } from "../models/Notification";

/** Creates an in-app notification. A failure here must never fail the request that triggered it. */
export async function notify(user: Types.ObjectId | string, type: NotificationType, title: string, message: string, link?: string) {
  try {
    await Notification.create({ user, type, title, message, link });
  } catch (err) {
    console.error("Failed to create notification:", err instanceof Error ? err.message : err);
  }
}
