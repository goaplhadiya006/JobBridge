import type { Express } from "express";
import request from "supertest";
import { User } from "../../src/models/User";

/** Existing feature suites need an authenticated fixture; mark it verified explicitly after exercising signup. */
export async function registerVerified(app: Express, data: { name: string; email: string; password?: string; role?: "job_seeker" | "recruiter" }) {
  const password = data.password ?? "Pas123!x";
  const registered = await request(app).post("/api/auth/register").send({ ...data, ...(data.role === "recruiter" ? { companyName: "Test Company" } : {}), password });
  if (registered.status !== 201) throw new Error(`Fixture registration failed (${registered.status}): ${registered.body.message}`);
  await User.updateOne({ email: data.email.toLowerCase() }, { $set: { emailVerified: true }, $unset: { emailVerificationTokenHash: "", emailVerificationExpiresAt: "" } });
  const loggedIn = await request(app).post("/api/auth/login").send({ email: data.email, password });
  if (loggedIn.status !== 200) throw new Error(`Fixture login failed (${loggedIn.status}): ${loggedIn.body.message}`);
  return loggedIn.body.token as string;
}
