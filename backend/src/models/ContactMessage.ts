import { Schema, Types, model } from "mongoose";

export const MESSAGE_STATUSES = ["new", "read", "resolved"] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

/** A message sent through the public /contact form. */
export interface IContactMessage {
  name: string;
  email: string;
  subject: string;
  message: string;
  user?: Types.ObjectId; // set when the sender was logged in
  status: MessageStatus;
  handledBy?: Types.ObjectId;
  handledAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<IContactMessage>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 200 },
    subject: { type: String, required: true, trim: true, maxlength: 150 },
    message: { type: String, required: true, trim: true, maxlength: 4000 },
    user: { type: Schema.Types.ObjectId, ref: "User" },
    status: { type: String, enum: MESSAGE_STATUSES, default: "new" },
    handledBy: { type: Schema.Types.ObjectId, ref: "User" },
    handledAt: Date,
  },
  { timestamps: true }
);
schema.index({ status: 1, createdAt: -1 });
schema.set("toJSON", { transform: (_d, ret) => { delete (ret as unknown as Record<string, unknown>).__v; return ret; } });

export const ContactMessage = model<IContactMessage>("ContactMessage", schema);
