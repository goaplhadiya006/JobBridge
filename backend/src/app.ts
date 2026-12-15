
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import rateLimit from "express-rate-limit";
import mongoSanitize from "express-mongo-sanitize";
import { env, isProd } from "./config/env";
import { connectDB } from "./config/db";
import routes from "./routes";
import { errorHandler, notFound } from "./middleware/errorHandler";
import { logSlowRequest } from "./services/performanceDiagnostics";
import { requestRoute, setRequestSample } from "./services/performanceDiagnostics";
import { performance } from "node:perf_hooks";

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  if (env.TRUST_PROXY > 0) app.set("trust proxy", env.TRUST_PROXY); // so rate limits use the real client IP behind a proxy
  app.use(helmet());

  const allowedOrigins = env.CLIENT_URL.split(",").map((s) => s.trim().replace(/\/$/, ""));

  // In development the app is reachable as localhost or 127.0.0.1 and Vite may move to another port, so any local origin is accepted.
  const isLocalOrigin = (o: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(o);

  app.use(cors({
    origin: (origin, cb) => cb(null, !origin || allowedOrigins.includes(origin) || (!isProd && isLocalOrigin(origin))),
    credentials: true,
  }));

  app.use("/api", (req, res, next) => {
    const started = performance.now();
    const sampled = Math.random() < env.PERF_SAMPLE_RATE;
    setRequestSample(req, sampled);
    res.once("finish", () => {
      const rawBytes = res.getHeader("content-length");
      const responseBytes = typeof rawBytes === "number" ? rawBytes : typeof rawBytes === "string" ? Number(rawBytes) : undefined;
      logSlowRequest({ method: req.method, route: requestRoute(req), status: res.statusCode, durationMs: Math.round(performance.now() - started), sampled, ...(Number.isFinite(responseBytes) ? { responseBytes } : {}) });
    });
    next();
  });

  // Connect to MongoDB after CORS so database errors remain readable by the frontend.
  app.use("/api", async (req, res, next) => {
    try {
      await connectDB();
      next();
    } catch (error) {
      console.error("Database connection failed:", error);

      if (req.path === "/health") {
        return next();
      }

      return res.status(503).json({
        success: false,
        message: "Database connection failed. Please try again.",
      });
    }
  });

  // Account, admin, resume and notification responses are personal: never let browsers or proxies cache them.
  app.use(["/api/auth", "/api/admin", "/api/resumes", "/api/resume-builder", "/api/notifications", "/api/job-alerts", "/api/internal", "/api/company-verification", "/api/reports", "/api/career-assistant", "/api/mock-interviews", "/api/career-roadmaps", "/api/recommendations", "/api/skill-gap", "/api/applications", "/api/users", "/api/portfolios/me"], (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));
  app.use(mongoSanitize()); // strips $ and . operators from user input (NoSQL injection)

  if (!isProd) app.use(morgan("dev"));

  app.use(
    "/api",
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: env.RATE_LIMIT_MAX,
      skip: () => !isProd, // the global limit only matters on a public server; local development and tests are never throttled
      standardHeaders: "draft-7",
      legacyHeaders: false,
      message: { success: false, message: "Too many requests. Please wait a few minutes and try again." },
    })
  );

  app.use("/api", routes);
  app.use(notFound);
  app.use(errorHandler);

  return app;
}

// Vercel Express entry point
const vercelApp = createApp();
export default vercelApp;
