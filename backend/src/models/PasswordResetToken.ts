import { Schema, Types, model } from "mongoose";

export interface IPasswordResetToken { user: Types.ObjectId; tokenHash: string; expiresAt: Date }

const schema = new Schema<IPasswordResetToken>({
  user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  tokenHash: { type: String, required: true, unique: true }, // only the hash is stored
  expiresAt: { type: Date, required: true },
});
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 }); // MongoDB removes expired tokens

export const PasswordResetToken = model<IPasswordResetToken>("PasswordResetToken", schema);
