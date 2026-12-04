import fs from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app";
import { registerVerified } from "./helpers/auth";
import { connectDB, disconnectDB } from "../src/config/db";
import { env } from "../src/config/env";
import { Application } from "../src/models/Application";
import { Company } from "../src/models/Company";
import { Job } from "../src/models/Job";
import { Notification } from "../src/models/Notification";
import { Resume } from "../src/models/Resume";
import { User } from "../src/models/User";
import { makePdf, resumePdf } from "./helpers/pdf";

const app = createApp();
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const signup = async (email: string, role: "job_seeker" | "recruiter") =>
  registerVerified(app, { name: email.split("@")[0], email, password: "Pas123!x", role });
const upload = (token: string, buf: Buffer, name = "cv.pdf", type = "application/pdf") =>
  request(app).post("/api/resumes").set(bearer(token)).attach("resume", buf, { filename: name, contentType: type });

let rec: string, rec2: string, seeker: string, seeker2: string, jobId: string;

beforeAll(async () => {
  await connectDB();
  // The one-primary-per-user index is a partial index. Real MongoDB supports it; emulators such as FerretDB do not and reject
  // it after the other indexes are built, so tolerate that here. The app logic below still keeps a single primary.
  await Resume.init().catch((e) => { if (!/partialFilterExpression/.test(String(e))) throw e; });
  await Application.init();
});
afterAll(async () => { await mongoose.connection.dropDatabase(); await disconnectDB(); fs.rmSync(env.UPLOAD_DIR, { recursive: true, force: true }); });
beforeEach(async () => {
  await Promise.all([User, Company, Job, Application, Resume, Notification].map((m) => m.deleteMany({})));
  [rec, rec2, seeker, seeker2] = [
    await signup("rec@example.com", "recruiter"), await signup("rec2@example.com", "recruiter"),
    await signup("asha@example.com", "job_seeker"), await signup("ravi@example.com", "job_seeker"),
  ];
  await request(app).post("/api/companies").set(bearer(rec)).send({ name: "Acme Tech" });
  jobId = (await request(app).post("/api/jobs").set(bearer(rec)).send({
    title: "Python Developer", description: "Build backend services with Python and MongoDB for our product.",
    type: "full_time", location: "Ahmedabad", skills: ["Python"], status: "published",
  })).body.job._id;
});

describe("uploading resumes", () => {
  it("accepts a real PDF, reads page and word counts, and makes the first one primary", async () => {
    const res = await upload(seeker, resumePdf("one"), "Asha CV.pdf");
    expect(res.status).toBe(201);
    expect(res.body.resume).toMatchObject({ originalName: "Asha CV.pdf", pageCount: 1, hasText: true, isPrimary: true });
    expect(res.body.resume.wordCount).toBeGreaterThan(50);
    expect(res.body.resume.storageKey).toBeUndefined(); // internal path and hash never leave the server
    expect(res.body.resume.sha256).toBeUndefined();
    const second = await upload(seeker, resumePdf("two"));
    expect(second.body.resume.isPrimary).toBe(false);
  });
  it("stores the file under a server-generated name, not the client's filename", async () => {
    const res = await upload(seeker, resumePdf("name"), "../../evil name.pdf");
    expect(res.status).toBe(201);
    const stored = await Resume.findById(res.body.resume._id).select("+storageKey");
    expect(stored!.storageKey).toMatch(/^resumes\/[a-f\d]{24}\/[0-9a-f-]{36}\.pdf$/);
    expect(res.body.resume.originalName).not.toContain("/");
    expect(fs.existsSync(`${env.UPLOAD_DIR}/${stored!.storageKey}`)).toBe(true);
  });
  it("flags scanned/image-only PDFs instead of pretending they were analysed", async () => {
    const res = await upload(seeker, makePdf(["Hi"]));
    expect(res.status).toBe(201);
    expect(res.body.resume.hasText).toBe(false);
  });
  it("rejects non-PDF content even when the name and MIME type claim PDF", async () => {
    const res = await upload(seeker, Buffer.from("just some text, not a pdf at all"), "fake.pdf");
    expect(res.status).toBe(400);
    expect(await Resume.countDocuments()).toBe(0);
  });
  it("rejects wrong MIME type or extension, oversize files, corrupt PDFs and over-long PDFs", async () => {
    expect((await upload(seeker, resumePdf("x"), "cv.docx")).status).toBe(400);
    expect((await upload(seeker, resumePdf("x"), "cv.pdf", "text/plain")).status).toBe(400);
    const big = Buffer.concat([resumePdf("big"), Buffer.alloc(env.MAX_RESUME_MB * 1024 * 1024 + 10)]);
    expect((await upload(seeker, big)).status).toBe(413);
    expect((await upload(seeker, Buffer.from("%PDF-1.4\nthis is not really a pdf body"))).status).toBe(400);
    expect((await upload(seeker, makePdf(["Many pages"], 20))).status).toBe(400);
    expect(await Resume.countDocuments()).toBe(0);
    expect((await request(app).post("/api/resumes").set(bearer(seeker))).status).toBe(400); // no file
  });
  it("blocks duplicates of the same file and caps how many resumes a user can keep", async () => {
    const pdf = resumePdf("dup");
    expect((await upload(seeker, pdf)).status).toBe(201);
    expect((await upload(seeker, pdf)).status).toBe(409);
    for (let i = 0; i < 4; i++) expect((await upload(seeker, resumePdf(`n${i}`))).status).toBe(201);
    expect((await upload(seeker, resumePdf("sixth"))).status).toBe(409);
  });
  it("requires a job seeker account", async () => {
    expect((await request(app).post("/api/resumes").attach("resume", resumePdf("a"), "cv.pdf")).status).toBe(401);
    expect((await upload(rec, resumePdf("a"))).status).toBe(403);
  });
});

describe("managing resumes", () => {
  it("lists only my resumes, primary first, and switches the primary", async () => {
    const a = (await upload(seeker, resumePdf("a"))).body.resume;
    const b = (await upload(seeker, resumePdf("b"))).body.resume;
    await upload(seeker2, resumePdf("theirs"));
    let list = (await request(app).get("/api/resumes/mine").set(bearer(seeker))).body.resumes;
    expect(list.map((r: { _id: string }) => r._id)).toEqual([a._id, b._id]);
    expect((await request(app).patch(`/api/resumes/${b._id}/primary`).set(bearer(seeker))).status).toBe(200);
    list = (await request(app).get("/api/resumes/mine").set(bearer(seeker))).body.resumes;
    expect(list[0]._id).toBe(b._id);
    expect(list.filter((r: { isPrimary: boolean }) => r.isPrimary)).toHaveLength(1);
    expect((await request(app).patch(`/api/resumes/${a._id}/primary`).set(bearer(seeker2))).status).toBe(404);
  });
  it("deletes the file and record, promotes another resume, and detaches it from applications", async () => {
    const a = (await upload(seeker, resumePdf("a"))).body.resume;
    const b = (await upload(seeker, resumePdf("b"))).body.resume;
    const key = (await Resume.findById(a._id).select("+storageKey"))!.storageKey;
    const app1 = (await request(app).post("/api/applications").set(bearer(seeker)).send({ jobId })).body.application;
    expect(app1.resume).toBe(a._id);

    expect((await request(app).delete(`/api/resumes/${a._id}`).set(bearer(seeker2))).status).toBe(404);
    expect((await request(app).delete(`/api/resumes/${a._id}`).set(bearer(seeker))).status).toBe(200);
    expect(fs.existsSync(`${env.UPLOAD_DIR}/${key}`)).toBe(false);
    expect((await Resume.findById(b._id))!.isPrimary).toBe(true);
    expect((await Application.findById(app1._id))!.resume).toBeUndefined();
  });
});

describe("downloading resumes", () => {
  it("lets the owner download the exact PDF", async () => {
    const pdf = resumePdf("dl");
    const r = (await upload(seeker, pdf)).body.resume;
    const res = await request(app).get(`/api/resumes/${r._id}/file`).set(bearer(seeker)).buffer(true).parse((resp, cb) => {
      const chunks: Buffer[] = []; resp.on("data", (c) => chunks.push(c)); resp.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("application/pdf");
    expect(res.headers["cache-control"]).toContain("no-store");
    expect(Buffer.compare(res.body as Buffer, pdf)).toBe(0);
  });
  it("lets only the recruiter who received it (and admins) open it; strangers get 404", async () => {
    const r = (await upload(seeker, resumePdf("priv"))).body.resume;
    const path = `/api/resumes/${r._id}/file`;
    expect((await request(app).get(path)).status).toBe(401);
    expect((await request(app).get(path).set(bearer(seeker2))).status).toBe(404);
    expect((await request(app).get(path).set(bearer(rec))).status).toBe(404); // not applied yet, so no access
    await request(app).post("/api/applications").set(bearer(seeker)).send({ jobId });
    expect((await request(app).get(path).set(bearer(rec))).status).toBe(200);
    expect((await request(app).get(path).set(bearer(rec2))).status).toBe(404); // a different recruiter still can't
    expect((await request(app).get("/api/resumes/not-an-id/file").set(bearer(seeker))).status).toBe(404);
  });
});

describe("applying with a resume", () => {
  it("attaches the primary resume by default and a chosen one when asked", async () => {
    const a = (await upload(seeker, resumePdf("a"))).body.resume;
    const b = (await upload(seeker, resumePdf("b"))).body.resume;
    const res = await request(app).post("/api/applications").set(bearer(seeker)).send({ jobId, resumeId: b._id });
    expect(res.status).toBe(201);
    expect(res.body.application.resume).toBe(b._id);
    const other = await signup("kiran@example.com", "job_seeker");
    await upload(other, resumePdf("k"));
    expect((await request(app).post("/api/applications").set(bearer(other)).send({ jobId })).body.application.resume).toBeDefined();
    expect(a._id).not.toBe(b._id);
  });
  it("refuses someone else's resume and still allows applying without any resume", async () => {
    const theirs = (await upload(seeker2, resumePdf("theirs"))).body.resume;
    expect((await request(app).post("/api/applications").set(bearer(seeker)).send({ jobId, resumeId: theirs._id })).status).toBe(404);
    const ok = await request(app).post("/api/applications").set(bearer(seeker)).send({ jobId });
    expect(ok.status).toBe(201);
    expect(ok.body.application.resume).toBeUndefined();
  });
  it("shows the recruiter which resume came with the application", async () => {
    const r = (await upload(seeker, resumePdf("a"), "Asha.pdf")).body.resume;
    const created = (await request(app).post("/api/applications").set(bearer(seeker)).send({ jobId })).body.application;
    const detail = await request(app).get(`/api/applications/${created._id}`).set(bearer(rec));
    expect(detail.body.application.resume).toMatchObject({ _id: r._id, originalName: "Asha.pdf", hasText: true });
    expect(detail.body.application.resume.storageKey).toBeUndefined();
  });
});
