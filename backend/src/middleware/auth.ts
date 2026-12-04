import { RequestHandler } from "express";
import { User, UserRole } from "../models/User";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";
import { verifyToken } from "../utils/jwt";

export const authenticate: RequestHandler = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) throw ApiError.unauthorized("Please log in to continue.");

  let payload;
  try { payload = verifyToken(header.slice(7)); }
  catch { throw ApiError.unauthorized("Your session has expired. Please log in again."); }

  const user = await User.findById(payload.sub);
  if (!user || user.tokenVersion !== payload.v) throw ApiError.unauthorized("Your session has expired. Please log in again.");
  if (user.isBlocked) throw ApiError.forbidden("This account has been blocked. Please contact support.");

  req.user = user;
  next();
});

export const authorize =
  (...roles: UserRole[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized("Please log in to continue."));
    if (!roles.includes(req.user.role)) return next(ApiError.forbidden("You don't have permission to do that."));
    next();
  };

/** Attaches req.user when a valid token is present, but never rejects. Used by public routes that show more to owners/admins. */
export const optionalAuth: RequestHandler = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return next();
  try {
    const payload = verifyToken(header.slice(7));
    const user = await User.findById(payload.sub);
    if (user && user.tokenVersion === payload.v && !user.isBlocked) req.user = user;
  } catch { /* treat as anonymous */ }
  next();
});
