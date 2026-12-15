import { NextFunction, Request, RequestHandler, Response } from "express";
import { runWithRequestContext } from "../services/performanceDiagnostics";

export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => runWithRequestContext(req, () => { Promise.resolve(fn(req, res, next)).catch(next); });
