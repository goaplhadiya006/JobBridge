import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";
import mongoose from "mongoose";
import { connectDB, disconnectDB } from "../src/config/db";

const originalVercel = process.env.VERCEL;
let storage: typeof import("../src/services/fileStorage");
const savedKeys: string[] = [];

beforeAll(async () => {
  process.env.VERCEL = "1";

  await connectDB();

  storage = await import("../src/services/fileStorage");
});

afterAll(async () => {
  await Promise.all(
    savedKeys.map((key) => storage.deleteFile(key))
  );

  await mongoose.connection.dropDatabase();
  await disconnectDB();

  if (originalVercel === undefined) {
    delete process.env.VERCEL;
  } else {
    process.env.VERCEL = originalVercel;
  }
});

describe("MongoDB GridFS file storage", () => {
  it("saves a resume file to GridFS and returns a GridFS key", async () => {
    const content = Buffer.from("JobBridge GridFS resume test");

    const key = await storage.saveResumeFile(
      new mongoose.Types.ObjectId().toString(),
      content
    );

    savedKeys.push(key);

    expect(key).toMatch(/^gridfs:[a-f\d]{24}$/i);
  });

  it("reads the original file contents from GridFS", async () => {
    const content = Buffer.from("GridFS read test content");

    const key = await storage.saveResumeFile(
      new mongoose.Types.ObjectId().toString(),
      content
    );

    savedKeys.push(key);

    const result = await storage.readFileBuffer(key);

    expect(result).not.toBeNull();
    expect(result).toEqual(content);
  });

  it("deletes a GridFS file successfully", async () => {
    const content = Buffer.from("GridFS delete test content");

    const key = await storage.saveResumeFile(
      new mongoose.Types.ObjectId().toString(),
      content
    );

    savedKeys.push(key);

    expect(await storage.readFileBuffer(key)).toEqual(content);

    await storage.deleteFile(key);

    expect(await storage.readFileBuffer(key)).toBeNull();

    savedKeys.splice(savedKeys.indexOf(key), 1);
  });

  it("rejects an invalid GridFS storage key", async () => {
    await expect(
      storage.readFileBuffer("gridfs:invalid-id")
    ).rejects.toThrow("Invalid GridFS storage key");
  });
});