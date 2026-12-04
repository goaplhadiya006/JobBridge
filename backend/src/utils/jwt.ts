import jwt, { JwtPayload } from "jsonwebtoken";
import { env } from "../config/env";
import type { HydratedDocument } from "mongoose";
import type { IUser, UserRole } from "../models/User";

export interface TokenPayload extends JwtPayload { role: UserRole; v: number }

export function signToken(user: HydratedDocument<IUser>): string {
  return jwt.sign({ role: user.role, v: user.tokenVersion }, env.JWT_SECRET, {
    subject: user.id,
    expiresIn: "7d",
    algorithm: "HS256",
  });
}

export const verifyToken = (token: string) =>
  jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] }) as TokenPayload;
