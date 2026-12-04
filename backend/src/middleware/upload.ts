import { RequestHandler } from "express";
import multer, { MulterError } from "multer";
import { env } from "../config/env";
import { ApiError } from "../utils/ApiError";

const maxBytes = Math.round(env.MAX_RESUME_MB * 1024 * 1024);

// Memory storage: the file is validated (signature, parse) before anything is written to disk. Capped by maxBytes.
const uploader = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxBytes, files: 1, fields: 5, parts: 7 },
  fileFilter: (_req, file, cb) => {
    const okType = file.mimetype === "application/pdf";
    const okExt = file.originalname.toLowerCase().endsWith(".pdf");
    if (!okType || !okExt) return cb(ApiError.badRequest("Only PDF files are accepted."));
    cb(null, true);
  },
}).single("resume");

/** Wraps multer so its errors become the API's normal JSON errors instead of generic 500s. */
export const uploadResumeFile: RequestHandler = (req, res, next) => {
  uploader(req, res, (err: unknown) => {
    if (!err) return next();
    if (err instanceof MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") return next(new ApiError(413, `The file is too large. The limit is ${env.MAX_RESUME_MB} MB.`));
      if (err.code === "LIMIT_UNEXPECTED_FILE") return next(ApiError.badRequest('Upload the PDF in a form field named "resume".'));
      return next(ApiError.badRequest("The upload was not valid."));
    }
    next(err);
  });
};
