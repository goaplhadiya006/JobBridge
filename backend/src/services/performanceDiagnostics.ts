import { AsyncLocalStorage } from "node:async_hooks";
import type { Request } from "express";
import { performance } from "node:perf_hooks";

type RequestContext = { method: string; route: string; sampled: boolean };

const context = new AsyncLocalStorage<RequestContext>();
const sampledRequests = new WeakMap<object, boolean>();
const requestRoutes = new WeakMap<object, string>();
const SLOW_REQUEST_MS = 500;
const SLOW_DATABASE_MS = 100;
const SLOW_DEPENDENCY_MS = 500;

function routeTemplate(req: Request): string {
  const path = req.route?.path;
  if (typeof path !== "string") return req.baseUrl ? `${req.baseUrl}/<middleware>` : "<unmatched>";
  return `${req.baseUrl}${path}` || "/";
}

export function runWithRequestContext<T>(req: Request, run: () => T): T {
  const route = routeTemplate(req);
  requestRoutes.set(req, route);
  return context.run({ method: req.method, route, sampled: sampledRequests.get(req) ?? false }, run);
}

export function setRequestSample(req: Request, sampled: boolean) {
  sampledRequests.set(req, sampled);
}

export function requestRoute(req: Request): string {
  return requestRoutes.get(req) ?? routeTemplate(req);
}

export function currentRequestContext(): RequestContext | undefined {
  return context.getStore();
}

function log(event: string, fields: Record<string, string | number | boolean | undefined>) {
  // Deliberately omit query filters, document contents, identifiers and request bodies.
  console.warn(JSON.stringify({ event, ...fields }));
}

export function logSlowRequest(fields: {
  method: string;
  route: string;
  status: number;
  durationMs: number;
  responseBytes?: number;
  sampled?: boolean;
}) {
  if (fields.durationMs < SLOW_REQUEST_MS && !fields.sampled) return;
  log("performance.api.request", fields);
}

export function logSlowDatabase(fields: {
  collection: string;
  operation: string;
  durationMs: number;
}) {
  const request = currentRequestContext();
  if (!request || (fields.durationMs < SLOW_DATABASE_MS && !request.sampled)) return;
  log("performance.mongodb.query", { ...request, ...fields });
}

export function logSlowDependency(fields: {
  dependency: string;
  operation: string;
  durationMs: number;
  status?: number;
  failed?: boolean;
}) {
  const request = currentRequestContext();
  if (!request || (!fields.failed && fields.durationMs < SLOW_DEPENDENCY_MS && !request.sampled)) return;
  log("performance.dependency", { ...request, ...fields });
}
