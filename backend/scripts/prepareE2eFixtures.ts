import crypto from "node:crypto";
import type { Express } from "express";
import mongoose from "mongoose";
import bcrypt from "bcrypt";
import request from "supertest";
import { Company } from "../src/models/Company";
import { User } from "../src/models/User";
import { registerSchema } from "../src/validators/auth.validators";
import { connectOnlyAfterValidation, validateE2EFixtureTarget } from "./e2eFixtureSafety";
import { storeFixtureCredentials, type E2EFixtureCredentials } from "./e2eFixtureCredentials";

function makePassword(): string {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%^&*";
  const all = letters + digits + symbols;
  const chars = [
    letters[crypto.randomInt(letters.length)],
    digits[crypto.randomInt(digits.length)],
    symbols[crypto.randomInt(symbols.length)],
    ...Array.from({ length: 5 }, () => all[crypto.randomInt(all.length)]),
  ];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

function makeFixtureCredentials(): { credentials: E2EFixtureCredentials; suffix: string } {
  const suffix = crypto.randomBytes(6).toString("hex");
  return {
    suffix,
    credentials: {
      candidate: { email: `phase5-candidate-${suffix}@example.test`, password: makePassword() },
      recruiter: { email: `phase5-recruiter-${suffix}@example.test`, password: makePassword() },
      admin: { email: `phase5-admin-${suffix}@example.test`, password: makePassword() },
    },
  };
}

function configureIsolatedApplication(targetUri: string): void {
  // NODE_ENV is already guard-checked. This makes config/env.ts skip dotenv entirely.
  process.env.NODE_ENV = "test";
  process.env.MONGODB_URI = targetUri;
  process.env.JWT_SECRET = crypto.randomBytes(48).toString("base64url");
  process.env.CLIENT_URL = "http://127.0.0.1:5173";
  process.env.ML_SERVICE_URL = "http://127.0.0.1:8000";
  process.env.ML_SERVICE_TOKEN = "";
  for (const name of ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME"]) {
    process.env[name] = "";
  }
}

function assertVerifiedLocalConnection(): void {
  if (
    mongoose.connection.host !== "127.0.0.1" ||
    mongoose.connection.port !== 27017 ||
    mongoose.connection.name !== "jobbridge_test"
  ) {
    throw new Error("Connected MongoDB target did not match the approved local test database.");
  }
}

async function validateEmptyFixtureCollections(): Promise<void> {
  const [userCount, companyCount] = await Promise.all([
    User.countDocuments({}),
    Company.countDocuments({}),
  ]);
  if (userCount !== 0 || companyCount !== 0) {
    throw new Error("Unexpected user or company records exist in the isolated test database; no records were changed.");
  }
}

async function createRegisteredFixture(
  app: Express,
  name: string,
  email: string,
  password: string,
  role: "job_seeker" | "recruiter",
  companyName?: string,
): Promise<void> {
  const registration = registerSchema.safeParse({ name, email, password, role, ...(companyName ? { companyName } : {}) });
  if (!registration.success) throw new Error("Synthetic account did not pass the application registration schema.");

  const registered = await request(app).post("/api/auth/register").send(registration.data);
  if (registered.status !== 201 || registered.body.verificationRequired !== true) {
    throw new Error("Candidate or recruiter registration did not complete through the normal API route.");
  }

  // Matches backend/tests/helpers/auth.ts: registration is real; email delivery is disabled in this test process.
  // The existing test helper marks the account verified directly rather than bypassing login/token checks.
  const verified = await User.updateOne(
    { email },
    { $set: { emailVerified: true }, $unset: { emailVerificationTokenHash: "", emailVerificationExpiresAt: "" } },
  );
  if (verified.modifiedCount !== 1) throw new Error("Synthetic account verification fixture was not updated.");

  const login = await request(app).post("/api/auth/login").send({ email, password });
  if (login.status !== 200 || typeof login.body.token !== "string" || !login.body.token) {
    throw new Error("Normal candidate or recruiter login did not succeed.");
  }
}

async function createAdminFixture(
  app: Express,
  email: string,
  password: string,
): Promise<void> {
  const admin = new User({
    name: "Phase 5 E2E Admin",
    email,
    role: "admin",
    emailVerified: true,
    passwordHash: await bcrypt.hash(password, 4),
  });
  await admin.validate();
  await admin.save();

  const login = await request(app).post("/api/auth/login").send({ email, password });
  if (login.status !== 200 || typeof login.body.token !== "string" || !login.body.token) {
    throw new Error("Normal admin login did not succeed.");
  }
}

export async function prepareE2EFixtures(verifyOnly = false): Promise<void> {
  const target = validateE2EFixtureTarget(process.env);
  if (verifyOnly) {
    await connectOnlyAfterValidation(process.env, (uri) => mongoose.connect(uri, { serverSelectionTimeoutMS: 3000 }));
    try {
      assertVerifiedLocalConnection();
      await mongoose.connection.db!.admin().command({ ping: 1 });
      await validateEmptyFixtureCollections();
      console.log("Local test MongoDB target verified; no records changed.");
    } finally {
      await mongoose.disconnect();
    }
    return;
  }

  const { credentials, suffix } = makeFixtureCredentials();
  await connectOnlyAfterValidation(process.env, (uri) => mongoose.connect(uri, { serverSelectionTimeoutMS: 3000 }));
  try {
    assertVerifiedLocalConnection();
    await mongoose.connection.db!.admin().command({ ping: 1 });
    await validateEmptyFixtureCollections();

    configureIsolatedApplication(target.uri);
    const { createApp } = await import("../src/app");
    const app = createApp();

    const companyName = `Phase 5 E2E Company ${suffix}`;
    const slug = `phase5-e2e-company-${suffix}`;
    const recruiterPayload = registerSchema.safeParse({
      name: "Phase 5 E2E Recruiter",
      email: credentials.recruiter.email,
      password: credentials.recruiter.password,
      role: "recruiter",
      companyName,
    });
    const candidatePayload = registerSchema.safeParse({
      name: "Phase 5 E2E Candidate",
      email: credentials.candidate.email,
      password: credentials.candidate.password,
      role: "job_seeker",
    });
    if (!candidatePayload.success || !recruiterPayload.success) {
      throw new Error("Synthetic accounts did not pass the application registration schema.");
    }

    const companyOwner = new mongoose.Types.ObjectId();
    const company = new Company({ owner: companyOwner, name: companyName, slug });
    await company.validate();
    await storeFixtureCredentials(credentials);

    await createRegisteredFixture(app, "Phase 5 E2E Candidate", credentials.candidate.email, credentials.candidate.password, "job_seeker");
    await createRegisteredFixture(app, "Phase 5 E2E Recruiter", credentials.recruiter.email, credentials.recruiter.password, "recruiter", companyName);

    const recruiter = await User.findOne({ email: credentials.recruiter.email });
    if (!recruiter) throw new Error("Registered recruiter fixture could not be reloaded.");
    company.owner = recruiter._id;
    await company.validate();
    await company.save();

    await createAdminFixture(app, credentials.admin.email, credentials.admin.password);
    console.log("Synthetic candidate, recruiter, and admin fixtures were created and authenticated in the local test database. Credentials are DPAPI-protected in the current Windows user profile.");
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1]?.toLowerCase().endsWith("preparee2efixtures.ts")) {
  const verifyOnly = process.argv.includes("--verify-only");
  prepareE2EFixtures(verifyOnly).catch(() => {
    console.error("E2E fixture preparation stopped. Error details were suppressed; inspect the local test database read-only before retrying.");
    process.exitCode = 1;
  });
}
