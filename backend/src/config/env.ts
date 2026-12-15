
import dotenv from "dotenv";
import { resolve } from "node:path";
import { z } from "zod";

// Resolve the backend .env from this source file's location, not process.cwd().
// This works both from src/config (tsx) and dist/config (compiled server).
const backendEnvPath = resolve(__dirname, "../../.env");
// The test runner injects an isolated environment; never load a developer's
// local SMTP credentials into automated tests.
if (process.env.NODE_ENV !== "test") dotenv.config({ path: backendEnvPath });

const emptyToUndefined = (v: unknown) => (v === "" ? undefined : v);

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  CLIENT_URL: z.string().min(1).default("http://localhost:5173"),
  OAUTH_CALLBACK_BASE: z.string().url().default("http://localhost:5000/api/auth/oauth"),
  GOOGLE_CLIENT_ID: z.preprocess(emptyToUndefined, z.string().optional()),
  GOOGLE_CLIENT_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
  GITHUB_CLIENT_ID: z.preprocess(emptyToUndefined, z.string().optional()),
  GITHUB_CLIENT_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
  ML_SERVICE_URL: z.string().url().default("http://127.0.0.1:8000"),
  ML_SERVICE_TOKEN: z.preprocess(emptyToUndefined, z.string().optional()),
  ML_TIMEOUT_MS: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1000).max(120000).default(30000)),
  ML_MATCH_TIMEOUT_MS: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1000).max(60000).default(8000)),
  OPENAI_MODEL: z.preprocess(emptyToUndefined, z.string().min(1).default("gpt-6-luna")),

  // File storage
  UPLOAD_DIR: z.preprocess(emptyToUndefined, z.string().default("uploads")),
  MAX_RESUME_MB: z.preprocess(emptyToUndefined, z.coerce.number().min(0.1).max(20).default(3)),
    // Cloudflare R2 (optional; local development continues using disk storage)
  R2_ACCOUNT_ID: z.preprocess(emptyToUndefined, z.string().optional()),
  R2_ACCESS_KEY_ID: z.preprocess(emptyToUndefined, z.string().optional()),
  R2_SECRET_ACCESS_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  R2_BUCKET_NAME: z.preprocess(emptyToUndefined, z.string().optional()),

  // Cloudinary (reserved)
  CLOUDINARY_CLOUD_NAME: z.preprocess(emptyToUndefined, z.string().optional()),
  CLOUDINARY_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  CLOUDINARY_API_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),

  SMTP_HOST: z.preprocess(emptyToUndefined, z.string().optional()),
  SMTP_PORT: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(65535).optional()),
  SMTP_USER: z.preprocess(emptyToUndefined, z.string().optional()),
  SMTP_PASSWORD: z.preprocess(emptyToUndefined, z.string().optional()),
  SMTP_FROM: z.preprocess(emptyToUndefined, z.string().optional()),

  RATE_LIMIT_MAX: z.preprocess(emptyToUndefined, z.coerce.number().int().min(50).max(100000).default(600)),
  PERF_SAMPLE_RATE: z.preprocess(emptyToUndefined, z.coerce.number().min(0).max(1).default(0.05)),
  TRUST_PROXY: z.preprocess(emptyToUndefined, z.coerce.number().int().min(0).max(5).default(0)),
  JOB_ALERTS_CRON_SECRET: z.preprocess(emptyToUndefined, z.string().min(32).optional()),
}).superRefine((config, ctx) => {
  const origins = config.CLIENT_URL.split(",").map((value) => value.trim()).filter(Boolean);

  if (origins.length === 0) {
    ctx.addIssue({
      code: "custom",
      path: ["CLIENT_URL"],
      message: "CLIENT_URL must contain at least one frontend origin.",
    });
  }

  if (config.NODE_ENV === "production") {
    if (!config.ML_SERVICE_TOKEN?.trim()) {
      ctx.addIssue({
        code: "custom",
        path: ["ML_SERVICE_TOKEN"],
        message: "ML_SERVICE_TOKEN is required in production.",
      });
    }

    try {
      if (new URL(config.ML_SERVICE_URL).protocol !== "https:") {
        ctx.addIssue({
          code: "custom",
          path: ["ML_SERVICE_URL"],
          message: "ML_SERVICE_URL must use HTTPS in production.",
        });
      }
    } catch {
      // The z.string().url() validator reports malformed URLs without exposing the supplied value.
    }
  }

  for (const origin of origins) {
    let parsedOrigin: URL | undefined;
    try {
      parsedOrigin = new URL(origin);
    } catch {
      // Report a config issue below.
    }

    const normalizedOrigin = origin.replace(/\/$/, "");

    if (!parsedOrigin || parsedOrigin.origin !== normalizedOrigin) {
      ctx.addIssue({
        code: "custom",
        path: ["CLIENT_URL"],
        message: "CLIENT_URL entries must be exact origins, such as https://jobs.example.com, with no path.",
      });
      continue;
    }

    if (config.NODE_ENV === "production" && parsedOrigin.protocol !== "https:") {
      ctx.addIssue({
        code: "custom",
        path: ["CLIENT_URL"],
        message: "Every production CLIENT_URL origin must use HTTPS.",
      });
    }

    const hostname = parsedOrigin.hostname.toLowerCase();
    const octets = hostname.split(".").map(Number);

    const privateIpv4 =
      octets.length === 4 &&
      octets.every((part) => Number.isInteger(part) && part >= 0 && part <= 255) &&
      (
        octets[0] === 10 ||
        octets[0] === 127 ||
        (octets[0] === 192 && octets[1] === 168) ||
        (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
        (octets[0] === 169 && octets[1] === 254)
      );

    if (
      config.NODE_ENV === "production" &&
      (
        ["localhost", "127.0.0.1", "::1"].includes(hostname) ||
        hostname.endsWith(".localhost") ||
        hostname.endsWith(".local") ||
        privateIpv4
      )
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["CLIENT_URL"],
        message: "Production CLIENT_URL must use a public frontend hostname, not a local or private-network address.",
      });
    }
  }

  // R2 settings must be provided together when R2 is enabled.
  const r2Values = [
    config.R2_ACCOUNT_ID,
    config.R2_ACCESS_KEY_ID,
    config.R2_SECRET_ACCESS_KEY,
    config.R2_BUCKET_NAME,
  ];

  if (r2Values.some(Boolean) && !r2Values.every(Boolean)) {
    ctx.addIssue({
      code: "custom",
      path: ["R2_ACCOUNT_ID"],
      message: "All four R2 settings are required when Cloudflare R2 is configured.",
    });
  }

  if (config.SMTP_USER && !config.SMTP_PASSWORD) {
    ctx.addIssue({
      code: "custom",
      path: ["SMTP_PASSWORD"],
      message: "SMTP_PASSWORD is required when SMTP_USER is set.",
    });
  }

  if (config.SMTP_PASSWORD && !config.SMTP_USER) {
    ctx.addIssue({
      code: "custom",
      path: ["SMTP_USER"],
      message: "SMTP_USER is required when SMTP_PASSWORD is set.",
    });
  }

  if ((config.SMTP_USER || config.SMTP_PASSWORD) && !config.SMTP_HOST) {
    ctx.addIssue({
      code: "custom",
      path: ["SMTP_HOST"],
      message: "SMTP_HOST is required when SMTP credentials are set.",
    });
  }

  if (
    config.SMTP_HOST?.toLowerCase() === "smtp.gmail.com" &&
    (!config.SMTP_USER || !config.SMTP_PASSWORD)
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["SMTP_USER"],
      message: "Gmail SMTP requires SMTP_USER and a Google App Password in SMTP_PASSWORD.",
    });
  }
});

export const validateEnvironment = (input: NodeJS.ProcessEnv | Record<string, string | undefined>) =>
  schema.safeParse(input);

const parsed = validateEnvironment(process.env);

if (!parsed.success) {
  const problems = parsed.error.issues
    .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
    .join("\n");

  console.error(
    `Invalid environment configuration:\n${problems}\nCopy backend/.env.example to backend/.env and fill it in.`
  );

  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === "production";

// Refuse to start in production with obviously unsafe settings.
if (isProd) {
  const problems: string[] = [];

  if (/replace-with|changeme|secret$/i.test(env.JWT_SECRET)) {
    problems.push("JWT_SECRET still looks like the example value; generate a random one.");
  }

  if (problems.length) {
    console.error(
      `Unsafe production configuration:\n${problems.map((p) => `  - ${p}`).join("\n")}`
    );
    process.exit(1);
  }
}

export const emailEnabled = Boolean(env.SMTP_HOST);
export const missingSmtpSettings = env.SMTP_HOST ? [] : ["SMTP_HOST"];

if (!emailEnabled && env.NODE_ENV !== "test") {
  console.warn(
    `[email] SMTP disabled; missing required setting: ${missingSmtpSettings.join(", ")}. Set it in backend/.env or the backend process environment.`
  );
}
