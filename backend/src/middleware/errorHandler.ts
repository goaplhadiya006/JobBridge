import { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { ApiError } from "../utils/ApiError";
import { isProd } from "../config/env";

export function notFound(req: Request, _res: Response, next: NextFunction) {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: err.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
    });
  }
  if (err instanceof ApiError) {
    return res.status(err.statusCode).json({ success: false, message: err.message, details: err.details });
  }
  // Errors raised by the body parser: oversized or malformed JSON is the client's fault, not a server error.
  const parserType = err && typeof err === "object" ? (err as { type?: string }).type : undefined;
  if (parserType === "entity.too.large") return res.status(413).json({ success: false, message: "The request is too large." });
  if (parserType === "entity.parse.failed" || parserType === "encoding.unsupported") return res.status(400).json({ success: false, message: "The request body could not be read. Check that it is valid JSON." });
  if (err && typeof err === "object" && (err as { code?: number }).code === 11000) {
    return res.status(409).json({ success: false, message: "Duplicate value for a unique field" });
  }
  console.error(err);
  res.status(500).json({
    success: false,
    message: "Something went wrong on our side. Please try again.",
    ...(isProd ? {} : { debug: err instanceof Error ? err.message : String(err) }),
  });
}
