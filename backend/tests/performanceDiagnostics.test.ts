import type { Request } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import { logSlowDatabase, logSlowRequest, runWithRequestContext } from "../src/services/performanceDiagnostics";

describe("performance diagnostics", () => {
  afterEach(() => vi.restoreAllMocks());

  it("logs route templates and timings without request values", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const req = { method: "GET", baseUrl: "/api/jobs", route: { path: "/:id" } } as unknown as Request;

    runWithRequestContext(req, () => logSlowDatabase({ collection: "jobs", operation: "find", durationMs: 125 }));
    logSlowRequest({ method: "GET", route: "/api/jobs/:id", status: 200, durationMs: 550, responseBytes: 128 });

    const records = warn.mock.calls.map(([line]) => JSON.parse(String(line)) as Record<string, unknown>);
    expect(records[0]).toMatchObject({ event: "performance.mongodb.query", method: "GET", route: "/api/jobs/:id", collection: "jobs", operation: "find", durationMs: 125 });
    expect(records[1]).toMatchObject({ event: "performance.api.request", method: "GET", route: "/api/jobs/:id", status: 200, responseBytes: 128 });
    expect(JSON.stringify(records)).not.toContain("secret");
  });

  it("samples ordinary requests while always retaining slow requests", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    logSlowRequest({ method: "GET", route: "/api/jobs", status: 200, durationMs: 25, sampled: true });
    logSlowRequest({ method: "GET", route: "/api/jobs", status: 200, durationMs: 800, sampled: false });
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
