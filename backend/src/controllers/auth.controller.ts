import crypto from "node:crypto";
import bcrypt from "bcrypt";
import { env } from "../config/env";
import { PasswordResetToken } from "../models/PasswordResetToken";
import { User } from "../models/User";
import { logActivity } from "../services/activity";
import { sendPasswordResetEmail, sendVerificationEmail } from "../services/mailer";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";
import { signToken } from "../utils/jwt";
import type { RegisterInput } from "../validators/auth.validators";

const ROUNDS = env.NODE_ENV === "test" ? 4 : 12;
const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const hash = (pw: string) => bcrypt.hash(pw, ROUNDS);
const verificationExpiry = () => new Date(Date.now() + 24 * 60 * 60 * 1000);
const createVerification = () => {
  const token = crypto.randomBytes(32).toString("base64url");
  return { token, tokenHash: sha256(token), expiresAt: verificationExpiry() };
};

export const register = asyncHandler(async (req, res) => {
  const { name, email, password, role, phone, companyName, companyWebsite, website } = req.body as RegisterInput;
  if (website) {
    return res.status(201).json({
      success: true,
      verificationRequired: true,
      emailSent: true,
      message: "Your account is ready. Check your email for a verification link that expires in 24 hours.",
    });
  }
  if (await User.exists({ email })) throw ApiError.conflict("An account with this email already exists.");
  const now = new Date();
  const verification = createVerification();
  let user;
  try {
    user = await User.create({
      name, email, role, phone, companyName, companyWebsite, passwordHash: await hash(password), emailVerified: false,
      emailVerificationTokenHash: verification.tokenHash,
      emailVerificationExpiresAt: verification.expiresAt,
      verificationEmailSentAt: now,
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw ApiError.conflict("An account with this email already exists.");
    throw err;
  }
  await logActivity(user, "user_registered", `${user.name} registered as ${role.replace("_", " ")}`, { type: "user", id: user._id });
  const emailSent = await sendVerificationEmail(user.email, user.name, verification.token);
  res.status(201).json({
    success: true,
    verificationRequired: true,
    emailSent,
    message: emailSent
      ? "Your account is ready. Check your email for a verification link that expires in 24 hours."
      : "Your account is ready, but the verification email could not be sent. Use the resend option after email delivery is available.",
  });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body as { email: string; password: string };
  const user = await User.findOne({ email }).select("+passwordHash");
  const ok = user ? await bcrypt.compare(password, user.passwordHash) : false;
  // Same message for unknown email and wrong password so accounts can't be enumerated.
  if (!user || !ok) throw ApiError.unauthorized("Incorrect email or password.");
  if (user.isBlocked) throw ApiError.forbidden("This account has been blocked. Please contact support.");
  if (user.role !== "admin" && user.emailVerified !== true) {
    throw new ApiError(403, "Verify your email address before signing in. You can request a new verification email.", { code: "EMAIL_NOT_VERIFIED" });
  }
  user.lastLoginAt = new Date();
  await user.save();
  await logActivity(user, "user_login", `${user.name} logged in`, { type: "user", id: user._id });
  res.json({ success: true, token: signToken(user), user });
});

export const verifyEmail = asyncHandler(async (req, res) => {
  const { token } = req.body as { token: string };
  const tokenHash = sha256(token);
  const now = new Date();
  const user = await User.findOneAndUpdate(
    {
      emailVerificationTokenHash: tokenHash,
      emailVerificationExpiresAt: { $gt: now },
      emailVerificationConsumedAt: { $exists: false },
      emailVerified: false,
    },
    {
      $set: { emailVerified: true, emailVerificationConsumedAt: now },
      $unset: { emailVerificationExpiresAt: "" },
    },
    { new: true }
  );
  if (user) return res.json({ success: true, status: "verified", message: "Your email is verified. You can now sign in." });

  const previous = await User.findOne({ emailVerificationTokenHash: tokenHash })
    .select("+emailVerificationConsumedAt +emailVerificationExpiresAt emailVerified")
    .lean();
  if (previous?.emailVerificationConsumedAt || previous?.emailVerified === true) {
    throw new ApiError(409, "This email address is already verified. You can sign in.", { code: "EMAIL_ALREADY_VERIFIED" });
  }
  if (previous?.emailVerificationExpiresAt && previous.emailVerificationExpiresAt <= now) {
    throw ApiError.badRequest("This verification link has expired. Request a new email to continue.", { code: "EMAIL_VERIFICATION_EXPIRED" });
  }
  throw ApiError.badRequest("This verification link is invalid. Check the link or request a new email.", { code: "EMAIL_VERIFICATION_INVALID" });
});

export const resendVerification = asyncHandler(async (req, res) => {
  const { email } = req.body as { email: string };
  const now = new Date();
  const verification = createVerification();
  // Atomic account-level cooldown: at most one verification email per address each minute.
  const user = await User.findOneAndUpdate(
    {
      email,
      emailVerified: { $ne: true },
      isBlocked: false,
      $or: [
        { verificationEmailSentAt: { $exists: false } },
        { verificationEmailSentAt: { $lte: new Date(now.getTime() - 60_000) } },
      ],
    },
    {
      $set: {
        emailVerificationTokenHash: verification.tokenHash,
        emailVerificationExpiresAt: verification.expiresAt,
        verificationEmailSentAt: now,
      },
      $unset: { emailVerificationConsumedAt: "" },
    },
    { new: true }
  ).select("email name");
  if (user) await sendVerificationEmail(user.email, user.name, verification.token);
  // Same response for unknown, verified, blocked, throttled, or mail-failed accounts.
  res.json({ success: true, message: "If this account needs verification, an email will be sent when delivery is available. Please wait a minute before trying again." });
});

export const me = asyncHandler(async (req, res) => {
  res.json({ success: true, user: req.user });
});

// JWTs are stateless: the client discards its token. The logout is recorded in the activity log.
export const logout = asyncHandler(async (req, res) => {
  await logActivity(req.user, "user_logout", `${req.user!.name} logged out`, { type: "user", id: req.user!._id });
  res.json({ success: true, message: "Logged out." });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body as { email: string };
  const user = await User.findOne({ email });
  if (user && !user.isBlocked) {
    await PasswordResetToken.deleteMany({ user: user._id });
    const token = crypto.randomBytes(32).toString("hex");
    await PasswordResetToken.create({ user: user._id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 60 * 60 * 1000) });
    const base = env.CLIENT_URL.split(",")[0].trim();
    await sendPasswordResetEmail(user.email, `${base}/reset-password/${token}`).catch((e) => console.error("Reset email failed:", e));
  }
  // Always the same response, whether or not the account exists.
  res.json({ success: true, message: "If an account exists for that email, a reset link has been sent." });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const { token, password } = req.body as { token: string; password: string };
  const record = await PasswordResetToken.findOne({ tokenHash: sha256(token), expiresAt: { $gt: new Date() } });
  if (!record) throw ApiError.badRequest("This reset link is invalid or has expired. Request a new one.");
  const user = await User.findById(record.user);
  if (!user) throw ApiError.badRequest("This reset link is invalid or has expired. Request a new one.");
  user.passwordHash = await hash(password);
  user.tokenVersion += 1; // signs out every existing session
  await user.save();
  await PasswordResetToken.deleteMany({ user: user._id });
  await logActivity(user, "password_reset", `${user.name} reset their password`, { type: "user", id: user._id });
  res.json({ success: true, message: "Password updated. You can now log in." });
});

export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body as { currentPassword: string; newPassword: string };
  const user = await User.findById(req.user!._id).select("+passwordHash");
  if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) throw ApiError.badRequest("Current password is incorrect.");
  if (currentPassword === newPassword) throw ApiError.badRequest("Choose a new password that differs from the current one.");
  user.passwordHash = await hash(newPassword);
  user.tokenVersion += 1;
  await user.save();
  await logActivity(user, "password_changed", `${user.name} changed their password`, { type: "user", id: user._id });
  res.json({ success: true, message: "Password changed.", token: signToken(user) }); // keeps this session alive
});
