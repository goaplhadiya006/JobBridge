
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { connectDB, disconnectDB } from "../config/db";
import { User } from "../models/User";
import { registerSchema } from "../validators/auth.validators";

async function main() {
  if (process.env.NODE_ENV !== "production") {
    throw new Error("NODE_ENV must be production.");
  }

  const email = "admin@jobbridge.com";
  const name = "JobBridge Admin";
  const password = process.env.ADMIN_BOOTSTRAP_PASSWORD;

  if (!password) {
    throw new Error("Admin password was not supplied.");
  }

  const parsed = registerSchema.safeParse({ name, email, password });

  if (!parsed.success) {
    throw new Error(
      parsed.error.issues.map(i => i.message).join("; ")
    );
  }

  await connectDB();

  const host = mongoose.connection.host;
  const database = mongoose.connection.name;

  const configuredUri = new URL(process.env.MONGODB_URI!);
  const configuredHost = configuredUri.hostname.toLowerCase();

  console.log("Connected MongoDB shard:", host);
  console.log("Configured Atlas cluster:", configuredHost);
  console.log("Connected database:", database);

  if (database !== "jobbridge") {
    throw new Error("Wrong database. No account created.");
  }

  if (configuredHost !== "gopal03.ndzvqio.mongodb.net") {
    throw new Error("Unexpected Atlas cluster. No account created.");
  }

  if (!host.toLowerCase().endsWith(".ndzvqio.mongodb.net")) {
    throw new Error("Unexpected MongoDB shard host. No account created.");
  }

  const rl = createInterface({
    input: stdin,
    output: stdout
  });

  const confirmation = await rl.question(
    'Type CREATE PRODUCTION ADMIN to continue: '
  );

  rl.close();

  if (confirmation !== "CREATE PRODUCTION ADMIN") {
    throw new Error("Confirmation failed. No account created.");
  }

  const existing = await User.findOne({ email });

  if (existing) {
    throw new Error("This email already exists. No account created.");
  }

  await User.create({
    name,
    email,
    role: "admin",
    passwordHash: await bcrypt.hash(password, 12)
  });

  console.log(
    "Production admin created successfully:",
    email
  );
}

main()
  .catch(error => {
    console.error("Admin creation failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    delete process.env.ADMIN_BOOTSTRAP_PASSWORD;
    await disconnectDB().catch(() => undefined);
  });
