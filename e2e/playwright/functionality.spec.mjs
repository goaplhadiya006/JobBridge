import { expect, request, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

const apiBase = process.env.E2E_API_URL ?? "http://127.0.0.1:5001/api";
const password = "Demo@123";
const account = {
  candidate: "seeker10@jobbridge.demo",
  recruiter: "recruiter1@jobbridge.demo",
  otherRecruiter: "recruiter2@jobbridge.demo",
  admin: "admin@jobbridge.demo",
};

function apiClient(context) {
  return new Proxy(context, {
    get(target, property) {
      const value = Reflect.get(target, property, target);
      if (["get", "post", "put", "patch", "delete"].includes(String(property))) {
        return (path, ...args) => value.call(target, `${apiBase}${path}`, ...args);
      }
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

async function signIn(email, pass = password) {
  const client = apiClient(await request.newContext());
  const response = await client.post("/auth/login", { data: { email, password: pass } });
  return { client, response, body: await response.json().catch(() => ({})) };
}

async function authorized(email) {
  const result = await signIn(email);
  expect(result.response.status(), `test account ${email} should authenticate`).toBe(200);
  await result.client.dispose();
  return apiClient(await request.newContext({
    extraHTTPHeaders: { Authorization: `Bearer ${result.body.token}` },
  }));
}

async function json(response) {
  return response.json().catch(() => ({}));
}

test("authentication UI validation, password visibility, invalid login, refresh persistence, and logout", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: /^Log in/i }).click();
  await expect(page.getByRole("alert").first()).toBeVisible();

  const passwordInput = page.getByLabel("Password", { exact: true });
  await passwordInput.fill(password);
  await page.getByRole("button", { name: /show password/i }).click();
  await expect(passwordInput).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: /hide password/i }).click();
  await expect(passwordInput).toHaveAttribute("type", "password");

  await page.getByLabel("Email address").fill("missing-functional-user@example.invalid");
  await page.getByRole("button", { name: /^Log in/i }).click();
  await expect(page.getByText(/incorrect email or password/i)).toBeVisible();

  await page.getByLabel("Email address").fill(account.candidate);
  await page.getByRole("button", { name: /^Log in/i }).click();
  await expect(page).toHaveURL(/\/dashboard(?:$|[?#])/);
  await page.reload();
  await expect(page).toHaveURL(/\/dashboard(?:$|[?#])/);
  await expect(page.locator("#root").getByRole("heading").first()).toBeVisible();

  const logoutResponse = page.waitForResponse((response) => response.request().method() === "POST" && response.url().endsWith("/api/auth/logout"));
  await page.getByRole("button", { name: /log out/i }).first().click();
  expect((await logoutResponse).status()).toBe(200);
  await expect(page).toHaveURL("http://127.0.0.1:5173/");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("jobbridge_token"))).toBeNull();
  await page.goto("/dashboard/profile");
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
});

test("signup validation and registration/duplicate handling in the isolated test database", async ({ page }) => {
  await page.goto("/register");
  await expect(page.getByRole("button", { name: /create account/i })).toBeDisabled();
  await page.locator("#email").fill("not-an-email");
  await page.locator("#name").click();
  await expect(page.getByText(/valid email address/i)).toBeVisible();

  const client = apiClient(await request.newContext());
  const invalidEmail = await client.post("/auth/register", { data: {
    name: "Functional Test", email: "invalid-email", password: "bad", role: "job_seeker",
  } });
  expect(invalidEmail.status()).toBe(400);

  const email = `pw-functional-${Date.now()}@example.test`;
  const registration = { name: "Playwright Functional", email, password: "QApass@1", role: "job_seeker" };
  const created = await client.post("/auth/register", { data: registration });
  expect(created.status()).toBe(201);
  const createdBody = await json(created);
  expect(createdBody.verificationRequired).toBe(true);
  const duplicate = await client.post("/auth/register", { data: registration });
  expect(duplicate.status()).toBe(409);
  const pendingLogin = await client.post("/auth/login", { data: { email, password: registration.password } });
  expect(pendingLogin.status()).toBe(403);
  expect((await json(pendingLogin)).details?.code).toBe("EMAIL_NOT_VERIFIED");

  const recruiterMissingCompany = await client.post("/auth/register", { data: {
    ...registration, email: `pw-recruiter-${Date.now()}@example.test`, role: "recruiter",
  } });
  expect(recruiterMissingCompany.status()).toBe(400);
  await client.dispose();
});

test("candidate profile, preferences, saved jobs, notifications, alerts, portfolio, and recommendations persist", async () => {
  const candidate = await authorized(account.candidate);
  const jobsResponse = await candidate.get("/jobs", { params: { q: "Python", page: 1, limit: 5 } });
  expect(jobsResponse.status()).toBe(200);
  const jobsBody = await json(jobsResponse);
  expect(jobsBody.jobs.length).toBeGreaterThan(0);
  expect(jobsBody.pagination.page).toBe(1);
  const emptySearch = await json(await candidate.get("/jobs", { params: { q: `no-such-job-${Date.now()}` } }));
  expect(emptySearch.jobs).toHaveLength(0);
  const locationFiltered = await json(await candidate.get("/jobs", { params: { location: "Ahmedabad" } }));
  expect(locationFiltered.jobs.every((job) => /ahmedabad/i.test(job.location) || job.isRemote)).toBe(true);

  const profileBefore = await json(await candidate.get("/auth/me"));
  const profileUpdate = await candidate.put("/users/me", { data: {
    name: profileBefore.user.name,
    location: "Playwright Test City",
    headline: "Functional audit candidate",
    bio: "Profile persistence check in the isolated test database.",
    skills: ["Python", "React", "Playwright"],
    preferences: { jobTypes: ["full_time"], locations: ["Playwright Test City"] },
  } });
  expect(profileUpdate.status()).toBe(200);
  const invalidProfile = await candidate.put("/users/me", { data: { name: "" } });
  expect(invalidProfile.status()).toBe(400);
  const profileAfter = await json(await candidate.get("/auth/me"));
  expect(profileAfter.user.location).toBe("Playwright Test City");
  expect(profileAfter.user.skills).toContain("Playwright");

  const job = jobsBody.jobs.find((item) => item.type !== "internship");
  const saveOne = await candidate.post(`/saved-jobs/${job._id}`);
  expect(saveOne.status()).toBe(201);
  expect((await candidate.post(`/saved-jobs/${job._id}`)).status()).toBe(201);
  const saved = await json(await candidate.get("/saved-jobs"));
  expect(saved.jobs.filter((item) => item._id === job._id)).toHaveLength(1);
  await candidate.delete(`/saved-jobs/${job._id}`);
  expect((await json(await candidate.get("/saved-jobs"))).jobs.some((item) => item._id === job._id)).toBe(false);

  const notificationList = await json(await candidate.get("/notifications", { params: { page: 1 } }));
  expect(notificationList.notifications.length).toBeGreaterThan(0);
  const unread = notificationList.notifications.find((item) => !item.isRead);
  if (unread) {
    expect((await candidate.put(`/notifications/${unread._id}/read`)).status()).toBe(200);
    expect((await json(await candidate.get("/notifications", { params: { page: 1 } }))).notifications.find((item) => item._id === unread._id).isRead).toBe(true);
  }
  expect((await candidate.put("/notifications/read-all")).status()).toBe(200);
  expect((await json(await candidate.get("/notifications/unread-count"))).unreadCount).toBe(0);

  const invalidAlert = await candidate.post("/job-alerts", { data: { title: "", skills: [], workplaceType: "any", inAppEnabled: true, emailEnabled: false } });
  expect(invalidAlert.status()).toBe(400);
  const alertResponse = await candidate.post("/job-alerts", { data: {
    title: "Playwright QA role", skills: ["Playwright"], location: "Ahmedabad", workplaceType: "any",
    frequency: "daily", inAppEnabled: true, emailEnabled: false,
  } });
  expect(alertResponse.status()).toBe(201);
  const alert = (await json(alertResponse)).alert;
  expect((await candidate.patch(`/job-alerts/${alert._id}`, { data: { status: "paused", frequency: "weekly" } })).status()).toBe(200);
  expect((await json(await candidate.get("/job-alerts"))).alerts.find((item) => item._id === alert._id).status).toBe("paused");
  expect((await candidate.delete(`/job-alerts/${alert._id}`)).status()).toBe(200);

  const slug = `pw-functional-${Date.now()}`;
  const portfolio = { slug, isPublic: true, introduction: "Functional audit portfolio", projects: [], certifications: [], achievements: [] };
  expect((await candidate.put("/portfolios/me", { data: portfolio })).status()).toBe(200);
  expect((await json(await candidate.get("/portfolios/me"))).portfolio.slug).toBe(slug);
  expect((await candidate.get(`/portfolios/${slug}`)).status()).toBe(200);

  expect((await candidate.patch("/users/me/notification-preferences", { data: { jobAlertsInApp: false } })).status()).toBe(200);
  expect((await json(await candidate.get("/users/me/notification-preferences"))).preferences.jobAlertsInApp).toBe(false);

  const recommendations = await candidate.get("/recommendations");
  expect(recommendations.status()).toBe(200);
  const skillGap = await candidate.get("/skill-gap");
  expect([200, 400, 503]).toContain(skillGap.status());
  if (skillGap.status() === 200) expect((await json(skillGap)).gap).toBeTruthy();

  const roadmapResponse = await candidate.post("/career-roadmaps", { data: {
    target: { kind: "role", roleTitle: "Web Developer" }, hoursPerWeek: 5,
  } });
  expect(roadmapResponse.status()).toBe(201);
  const roadmap = (await json(roadmapResponse)).roadmap;
  expect(roadmap.milestones.length).toBeGreaterThan(0);
  expect((await candidate.patch(`/career-roadmaps/${roadmap._id}`, { data: { title: "Playwright roadmap" } })).status()).toBe(200);
  expect((await json(await candidate.get(`/career-roadmaps/${roadmap._id}`))).roadmap.title).toBe("Playwright roadmap");
  expect((await candidate.delete(`/career-roadmaps/${roadmap._id}`)).status()).toBe(200);
  await candidate.dispose();
});

test("resume upload validation, download, and deletion persist correctly", async () => {
  const candidate = await authorized(account.candidate);
  const invalid = await candidate.post("/resumes", { multipart: { resume: { name: "not-a-pdf.txt", mimeType: "text/plain", buffer: Buffer.from("not a PDF") } } });
  expect(invalid.status()).toBe(400);

  const buffer = await readFile(new URL("../resume.pdf", import.meta.url));
  const upload = await candidate.post("/resumes", { multipart: { resume: { name: "functional-test-resume.pdf", mimeType: "application/pdf", buffer } } });
  expect(upload.status()).toBe(201);
  const resume = (await json(upload)).resume;
  expect(resume.originalName).toBe("functional-test-resume.pdf");
  expect((await candidate.get("/resumes/mine")).status()).toBe(200);
  expect((await json(await candidate.get("/resumes/mine"))).resumes.some((item) => item._id === resume._id)).toBe(true);
  const download = await candidate.get(`/resumes/${resume._id}/file`);
  expect(download.status()).toBe(200);
  expect(download.headers()["content-type"]).toContain("application/pdf");
  const duplicate = await candidate.post("/resumes", { multipart: { resume: { name: "duplicate-test-resume.pdf", mimeType: "application/pdf", buffer } } });
  expect(duplicate.status()).toBe(409);
  expect((await candidate.delete(`/resumes/${resume._id}`)).status()).toBe(200);
  expect((await json(await candidate.get("/resumes/mine"))).resumes.some((item) => item._id === resume._id)).toBe(false);
  await candidate.dispose();
});

test("recruiter-owned job lifecycle, candidate application, status changes, and interview scheduling", async () => {
  const recruiter = await authorized(account.recruiter);
  const otherRecruiter = await authorized(account.otherRecruiter);
  const candidate = await authorized(account.candidate);
  const companyBody = await json(await recruiter.get("/companies/mine"));
  expect(companyBody.company?._id).toBeTruthy();

  const title = `Playwright Functional Engineer ${Date.now()}`;
  const jobResponse = await recruiter.post("/jobs", { data: {
    title, description: "A functional audit test role with enough detail to validate publishing and application workflows.",
    requirements: "Use test data only.", skills: ["Playwright", "TypeScript"], category: "Software Developer",
    type: "full_time", location: "Ahmedabad", isRemote: false, experienceLevel: "junior", minExperienceYears: 1,
    educationLevel: "bachelors", openings: 1, status: "published",
  } });
  expect(jobResponse.status()).toBe(201);
  const job = (await json(jobResponse)).job;
  expect(job.status).toBe("published");
  const search = await json(await candidate.get("/jobs", { params: { q: title } }));
  expect(search.jobs.some((item) => item._id === job._id)).toBe(true);

  const forbiddenEdit = await otherRecruiter.put(`/jobs/${job._id}`, { data: { title: `${title} altered` } });
  expect(forbiddenEdit.status()).toBe(403);
  const update = await recruiter.put(`/jobs/${job._id}`, { data: { title: `${title} Updated` } });
  expect(update.status()).toBe(200);
  expect((await json(await candidate.get("/jobs", { params: { q: `${title} Updated` } }))).jobs.some((item) => item._id === job._id)).toBe(true);
  expect((await recruiter.patch(`/jobs/${job._id}/status`, { data: { status: "closed" } })).status()).toBe(200);
  expect((await candidate.get(`/jobs/${job._id}`)).status()).toBe(404);
  expect((await recruiter.patch(`/jobs/${job._id}/status`, { data: { status: "published" } })).status()).toBe(200);

  const applyResponse = await candidate.post("/applications", { data: { jobId: job._id, coverLetter: "I would like to apply for this isolated test role." } });
  expect(applyResponse.status()).toBe(201);
  const application = (await json(applyResponse)).application;
  expect(application.status).toBe("applied");
  expect((await candidate.post("/applications", { data: { jobId: job._id } })).status()).toBe(409);
  expect((await recruiter.patch(`/applications/${application._id}/status`, { data: { status: "reviewing" } })).status()).toBe(200);
  const myApplications = await json(await candidate.get("/applications/mine"));
  expect(myApplications.applications.find((item) => item._id === application._id).status).toBe("reviewing");

  const invalidSchedule = await recruiter.put(`/applications/${application._id}/interview`, { data: {
    interviewType: "technical", durationMinutes: 10, timezone: "Not/AZone", meetingInstructions: "", slots: [new Date(Date.now() + 60_000).toISOString()],
  } });
  expect(invalidSchedule.status()).toBe(400);
  // Keep this slot away from prior audit runs and seeded schedules for this recruiter.
  const start = new Date(Math.ceil((Date.now() + (30 + Math.floor(Math.random() * 300)) * 86_400_000) / 900_000) * 900_000).toISOString();
  const proposed = await recruiter.put(`/applications/${application._id}/interview`, { data: {
    interviewType: "technical", durationMinutes: 30, timezone: "Asia/Kolkata", meetingInstructions: "Use the test meeting link.", slots: [start],
  } });
  expect(proposed.status()).toBe(200);
  const schedule = (await json(proposed)).interview;
  expect(schedule.status).toBe("proposed");
  const forbiddenInterview = await otherRecruiter.get(`/applications/${application._id}/interview`);
  expect(forbiddenInterview.status()).toBe(404);
  const accepted = await candidate.post(`/applications/${application._id}/interview/accept`, { data: { slotId: schedule.slots[0]._id } });
  expect(accepted.status()).toBe(200);
  expect((await json(accepted)).interview.status).toBe("confirmed");
  expect((await json(await candidate.get("/applications/mine/interviews"))).interviews.some((item) => item._id === schedule._id && item.status === "confirmed")).toBe(true);

  expect((await recruiter.patch(`/jobs/${job._id}/status`, { data: { status: "draft" } })).status()).toBe(200);
  expect((await candidate.get(`/jobs/${job._id}`)).status()).toBe(404); // unpublished jobs are hidden from public readers
  const hiddenDraft = await json(await candidate.get("/jobs", { params: { q: title } }));
  expect(hiddenDraft.jobs.some((item) => item._id === job._id)).toBe(false);

  expect((await recruiter.delete(`/jobs/${job._id}`)).status()).toBe(200);
  expect((await recruiter.get(`/jobs/${job._id}`)).status()).toBe(404);
  await Promise.all([recruiter.dispose(), otherRecruiter.dispose(), candidate.dispose()]);
});

test("admin dashboard data, skill catalogue CRUD, and contact inbox handling", async () => {
  const admin = await authorized(account.admin);
  const candidate = await authorized(account.candidate);

  expect((await admin.get("/admin/overview")).status()).toBe(200);
  expect((await admin.get("/admin/analytics")).status()).toBe(200);
  expect((await admin.get("/admin/users")).status()).toBe(200);

  const skillName = `Playwright QA ${Date.now()}`;
  const createdSkillResponse = await admin.post("/admin/skills", { data: { name: skillName, category: "Testing", aliases: ["PW QA"] } });
  expect(createdSkillResponse.status()).toBe(201);
  const skill = (await json(createdSkillResponse)).skill;
  expect(skill.name).toBe(skillName);
  expect((await admin.put(`/admin/skills/${skill._id}`, { data: { category: "Quality Assurance" } })).status()).toBe(200);
  expect((await json(await admin.get("/admin/skills", { params: { q: skillName } }))).skills.some((item) => item._id === skill._id && item.category === "Quality Assurance")).toBe(true);
  expect((await admin.delete(`/admin/skills/${skill._id}`)).status()).toBe(200);
  expect((await admin.get(`/admin/skills/${skill._id}`)).status()).toBe(404);

  const contactEmail = `playwright-${Date.now()}@example.test`;
  const contact = await candidate.post("/contact", { data: {
    name: "Playwright Auditor", email: contactEmail,
    subject: "Functional audit contact", message: "This isolated test message checks the admin inbox workflow.",
  } });
  expect(contact.status()).toBe(201);
  const inbox = await json(await admin.get("/admin/messages", { params: { status: "new" } }));
  const message = inbox.messages.find((item) => item.email === contactEmail);
  expect(message).toBeTruthy();
  const resolved = await admin.patch(`/admin/messages/${message._id}`, { data: { status: "resolved" } });
  expect(resolved.status()).toBe(200);
  expect((await json(resolved)).message.status).toBe("resolved");
  expect((await admin.get("/admin/messages", { params: { status: "resolved" } })).status()).toBe(200);
  expect((await admin.delete(`/admin/messages/${message._id}`)).status()).toBe(200);

  expect((await candidate.get("/admin/overview")).status()).toBe(403);
  await Promise.all([admin.dispose(), candidate.dispose()]);
});
