import { User } from "../models/User";
import { asyncHandler } from "../utils/asyncHandler";
import type { ProfileInput } from "../validators/auth.validators";
import { deleteFile, readFileBuffer, saveProfilePhoto } from "../services/fileStorage";
import { ApiError } from "../utils/ApiError";

const dedupe = (items: string[]) => {
  const seen = new Set<string>();
  return items.filter((s) => { const k = s.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
};

export const updateMe = asyncHandler(async (req, res) => {
  // Only whitelisted fields survive validation, so role/email/isBlocked can never be set here.
  const { preferences, skills, ...rest } = req.body as ProfileInput;
  const update: Record<string, unknown> = { ...rest };
  if (skills) update.skills = dedupe(skills);
  if (preferences?.jobTypes) update["preferences.jobTypes"] = preferences.jobTypes;
  if (preferences?.locations) update["preferences.locations"] = dedupe(preferences.locations);
  // updateOne + findById instead of findByIdAndUpdate: same result, but it also runs on MongoDB-compatible emulators that lack findAndModify projections
  await User.updateOne({ _id: req.user!._id }, { $set: update }, { runValidators: true });
  const user = await User.findById(req.user!._id);
  res.json({ success: true, user });
});

function imageType(buffer: Buffer) {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", ext: "png" as const };
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" as const };
  if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return { mime: "image/webp", ext: "webp" as const };
  return null;
}

export const uploadMyProfilePhoto = asyncHandler(async (req, res) => {
  if (!req.file) throw ApiError.badRequest('Choose an image to upload (form field "photo").');
  const detected = imageType(req.file.buffer);
  if (!detected || detected.mime !== req.file.mimetype) throw ApiError.badRequest("That file is not a valid JPG, PNG, or WebP image.");
  const me = await User.findById(req.user!._id).select("+profilePhotoKey");
  if (!me) throw ApiError.notFound("User not found.");
  const key = await saveProfilePhoto(me.id, detected.ext, req.file.buffer);
  const previousKey = me.profilePhotoKey;
  me.profilePhotoKey = key;
  me.profilePhotoMimeType = detected.mime;
  me.hasProfilePhoto = true;
  try { await me.save(); }
  catch (error) { await deleteFile(key); throw error; }
  if (previousKey) await deleteFile(previousKey);
  const user = await User.findById(me._id);
  res.json({ success: true, user });
});

export const getMyProfilePhoto = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user!._id).select("+profilePhotoKey +profilePhotoMimeType");
  if (!user?.profilePhotoKey || !user.profilePhotoMimeType) throw ApiError.notFound("No profile photo has been uploaded.");
  const buffer = await readFileBuffer(user.profilePhotoKey);
  if (!buffer) throw ApiError.notFound("Profile photo not found.");
  res.setHeader("Content-Type", user.profilePhotoMimeType);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.send(buffer);
});

export const deleteMyProfilePhoto = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user!._id).select("+profilePhotoKey");
  if (!user) throw ApiError.notFound("User not found.");
  const key = user.profilePhotoKey;
  user.profilePhotoKey = undefined;
  user.profilePhotoMimeType = undefined;
  user.hasProfilePhoto = false;
  await user.save();
  if (key) await deleteFile(key);
  const updated = await User.findById(user._id);
  res.json({ success: true, user: updated });
});

export const getNotificationPreferences = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user!._id).select("notificationPreferences");
  const saved = user?.notificationPreferences;
  res.json({ success: true, preferences: {
    applicationRemindersInApp: saved?.applicationRemindersInApp ?? true,
    applicationRemindersEmail: saved?.applicationRemindersEmail ?? false,
    jobAlertsInApp: saved?.jobAlertsInApp ?? true,
    jobAlertsEmail: saved?.jobAlertsEmail ?? true,
  } });
});

export const updateNotificationPreferences = asyncHandler(async (req, res) => {
  const prefs = req.body as Partial<{ applicationRemindersInApp: boolean; applicationRemindersEmail: boolean; jobAlertsInApp: boolean; jobAlertsEmail: boolean }>;
  const update: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(prefs)) update[`notificationPreferences.${key}`] = value!;
  await User.updateOne({ _id: req.user!._id }, { $set: update }, { runValidators: true });
  const user = await User.findById(req.user!._id).select("notificationPreferences").lean();
  res.json({ success: true, preferences: user?.notificationPreferences });
});
