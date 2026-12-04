import { RequestHandler } from "express";
import { ZodTypeAny } from "zod";

/** Validates and replaces req.body with the parsed (stripped, coerced) result. ZodErrors reach errorHandler. */
export const validate =
  (schema: ZodTypeAny): RequestHandler =>
  (req, _res, next) => {
    try { req.body = schema.parse(req.body); next(); } catch (e) { next(e); }
  };
