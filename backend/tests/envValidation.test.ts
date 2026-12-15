import { describe, expect, it } from "vitest";
import { validateEnvironment } from "../src/config/env";

const productionEnv = {
  NODE_ENV: "production",
  MONGODB_URI: "mongodb://127.0.0.1:27017/env_validation_test",
  JWT_SECRET: "unit-test-jwt-secret-that-is-never-a-production-secret-4821",
  CLIENT_URL: "https://jobbridge-frontend.vercel.app",
  ML_SERVICE_URL: "https://jobbridge-ml.vercel.app",
};

const issuePaths = (result: ReturnType<typeof validateEnvironment>) =>
  result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));

describe("production ML service configuration", () => {
  it("rejects a missing ML_SERVICE_TOKEN without exposing a value", () => {
    const result = validateEnvironment(productionEnv);
    expect(issuePaths(result)).toContain("ML_SERVICE_TOKEN");
    if (!result.success) expect(result.error.message).not.toContain("unit-test");
  });

  it("rejects an empty ML_SERVICE_TOKEN", () => {
    const result = validateEnvironment({ ...productionEnv, ML_SERVICE_TOKEN: "" });
    expect(issuePaths(result)).toContain("ML_SERVICE_TOKEN");
  });

  it("accepts an HTTPS ML_SERVICE_URL with a configured token", () => {
    const result = validateEnvironment({ ...productionEnv, ML_SERVICE_TOKEN: "unit-test-token-value" });
    expect(result.success).toBe(true);
  });

  it("rejects an HTTP ML_SERVICE_URL without echoing the configured token", () => {
    const result = validateEnvironment({
      ...productionEnv,
      ML_SERVICE_URL: "http://jobbridge-ml.vercel.app",
      ML_SERVICE_TOKEN: "unit-test-token-value",
    });
    expect(issuePaths(result)).toContain("ML_SERVICE_URL");
    if (!result.success) expect(result.error.message).not.toContain("unit-test-token-value");
  });
});

describe("non-production ML service configuration", () => {
  it.each(["development", "test"])("keeps the ML token optional in %s", (NODE_ENV) => {
    const result = validateEnvironment({
      ...productionEnv,
      NODE_ENV,
      ML_SERVICE_URL: "http://127.0.0.1:8000",
    });
    expect(result.success).toBe(true);
  });
});
