import multer, { MulterError } from "multer";
import { env } from "../config/env";
import { ApiError } from "../utils/ApiError";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: Math.round(env.MAX_RESUME_MB * 1024 * 1024), files: 1, fields: 1, parts: 3 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype !== "application/pdf" || !file.originalname.toLowerCase().endsWith(".pdf")) return cb(ApiError.badRequest("Upload a PDF company document."));
    cb(null, true);
  },
}).single("document");

export function uploadVerificationDocument(req: Parameters<typeof upload>[0], res: Parameters<typeof upload>[1], next: Parameters<typeof upload>[2]) {
  upload(req, res, (error: unknown) => {
    if (!error) {
      if (!req.file) return next(ApiError.badRequest('Attach a PDF in the "document" field.'));
      if (req.file.buffer.subarray(0, 5).toString("ascii") !== "%PDF-") return next(ApiError.badRequest("The uploaded file is not a valid PDF."));
      return next();
    }
    if (error instanceof MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") return next(new ApiError(413, `The file is too large. The limit is ${env.MAX_RESUME_MB} MB.`));
      return next(ApiError.badRequest("The document upload was not valid."));
    }
    next(error);
  });
}
