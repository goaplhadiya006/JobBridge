import { Schema, Types, model } from "mongoose";

export interface IResume {
  user: Types.ObjectId;
  originalName: string;
  storageKey: string; // path relative to UPLOAD_DIR; never exposed to clients
  mimeType: "application/pdf";
  sizeBytes: number;
  sha256: string; // detects re-uploads of the identical file
  pageCount: number;
  wordCount: number; // extracted text itself is NOT stored; Phase 6 re-reads the PDF when it needs the text
  hasText: boolean; // false for scanned/image-only PDFs, which the AI analyzer cannot read
  isPrimary: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const resumeSchema = new Schema<IResume>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    originalName: { type: String, required: true, trim: true, maxlength: 150 },
    storageKey: { type: String, required: true, select: false },
    mimeType: { type: String, enum: ["application/pdf"], default: "application/pdf" },
    sizeBytes: { type: Number, required: true, min: 1 },
    sha256: { type: String, required: true, select: false },
    pageCount: { type: Number, required: true, min: 1 },
    wordCount: { type: Number, required: true, min: 0 },
    hasText: { type: Boolean, required: true },
    isPrimary: { type: Boolean, default: false },
  },
  { timestamps: true }
);

resumeSchema.index({ user: 1, createdAt: -1 });
resumeSchema.index({ user: 1, sha256: 1 }, { unique: true });
// At most one primary resume per user, enforced by the database.
resumeSchema.index({ user: 1 }, { unique: true, partialFilterExpression: { isPrimary: true }, name: "one_primary_per_user" });

resumeSchema.set("toJSON", {
  transform: (_d, ret) => {
    const r = ret as unknown as Record<string, unknown>;
    delete r.storageKey; delete r.sha256; delete r.__v;
    return r;
  },
});

export const Resume = model<IResume>("Resume", resumeSchema);
