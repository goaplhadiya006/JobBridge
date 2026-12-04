import os from "node:os";
import path from "node:path";
import { defineConfig } from "vitest/config";

// Tests need a running MongoDB (docker compose up -d). They use a separate database that is dropped afterwards.
export default defineConfig({
  test: {
    environment: "node",
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 20000,
    env: {
      NODE_ENV: "test",
      MONGODB_URI: process.env.MONGODB_URI_TEST ?? "mongodb://127.0.0.1:27017/jobbridge_test",
      JWT_SECRET: "test-secret-test-secret-test-secret-123456",
      CLIENT_URL: "http://localhost:5173",
      ML_SERVICE_URL: "http://ml.test:8000", // never contacted: tests replace fetch
      ML_SERVICE_TOKEN: "test-ml-token",
      UPLOAD_DIR: path.join(os.tmpdir(), "jobbridge-test-uploads"),
    },
  },
});
