import { RequestHandler } from "express";
import multer, { MulterError } from "multer";
import { ApiError } from "../utils/ApiError";

const uploader = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024, files: 1, fields: 0, parts: 1 },
  fileFilter: (_req, file, cb) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      return cb(ApiError.badRequest("Choose a JPG, PNG, or WebP image."));
    }
    cb(null, true);
  },
}).single("photo");

export const uploadProfilePhoto: RequestHandler = (req, res, next) => {
  uploader(req, res, (err: unknown) => {
    if (!err) return next();
    if (err instanceof MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") return next(new ApiError(413, "Profile photos must be 3 MB or smaller."));
      if (err.code === "LIMIT_UNEXPECTED_FILE") return next(ApiError.badRequest('Upload one image in a form field named "photo".'));
      return next(ApiError.badRequest("The image upload was not valid."));
    }
    next(err);
  });
};
