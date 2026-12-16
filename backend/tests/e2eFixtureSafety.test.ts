import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  E2E_MONGO_URI,
  connectOnlyAfterValidation,
  validateE2EFixtureTarget,
  type FixtureEnvironment,
} from "../scripts/e2eFixtureSafety";

const validEnv: FixtureEnvironment = {
  NODE_ENV: "test",
  MONGODB_URI: E2E_MONGO_URI,
};

describe("local E2E fixture database guard", () => {
  it("accepts only the exact loopback test target", () => {
    expect(validateE2EFixtureTarget(validEnv)).toEqual({
      uri: E2E_MONGO_URI,
      host: "127.0.0.1",
      port: 27017,
      database: "jobbridge_test",
    });
  });

  it.each([
    ["remote MongoDB", "mongodb://db.example.net:27017/jobbridge_test"],
    ["wrong database", "mongodb://127.0.0.1:27017/jobbridge"],
    ["wrong port", "mongodb://127.0.0.1:27018/jobbridge_test"],
    ["SRV URI", "mongodb+srv://cluster.example.net/jobbridge_test"],
    ["credentials", "mongodb://user:pass@127.0.0.1:27017/jobbridge_test"],
    ["query options", "mongodb://127.0.0.1:27017/jobbridge_test?replicaSet=rs0"],
    ["other loopback alias", "mongodb://localhost:27017/jobbridge_test"],
  ])("rejects %s", (_label, uri) => {
    expect(() => validateE2EFixtureTarget({ ...validEnv, MONGODB_URI: uri })).toThrow();
  });

  it("rejects missing or non-test configuration", () => {
    expect(() => validateE2EFixtureTarget({ NODE_ENV: "test" })).toThrow();
    expect(() => validateE2EFixtureTarget({ MONGODB_URI: E2E_MONGO_URI })).toThrow();
    expect(() => validateE2EFixtureTarget({ ...validEnv, NODE_ENV: "development" })).toThrow();
    expect(() => validateE2EFixtureTarget({ ...validEnv, MONGODB_URI_TEST: "unexpected" })).toThrow();
  });

  it("never invokes a connector when the configured target is rejected", async () => {
    const connector = vi.fn(async () => "connected");
    await expect(connectOnlyAfterValidation(
      { ...validEnv, MONGODB_URI: "mongodb://remote.example.net/jobbridge_test" },
      connector,
    )).rejects.toThrow();
    expect(connector).not.toHaveBeenCalled();
  });

  it("does not load backend dotenv config or contain database deletion calls", async () => {
    const source = await readFile(path.resolve(__dirname, "../scripts/prepareE2eFixtures.ts"), "utf8");
    expect(source).not.toMatch(/from\s+["']dotenv["']|require\(["']dotenv["']\)|backend\\?\.env/);
    expect(source).not.toMatch(/\.(?:dropDatabase|deleteMany|deleteOne|deleteMany|remove)\s*\(/);
  });
});
