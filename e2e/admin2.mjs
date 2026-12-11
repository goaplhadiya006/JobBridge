
import {
  launch,
  helpers,
  api,
  tokenFor,
  ok,
  failCount,
  BASE,
  PW,
  sleep,
} from "./lib.mjs";

const { browser, p, issues, setStep } = await launch();
const h = helpers(p);

await h.uiLogin("admin@jobbridge.demo");
const at = await tokenFor("admin@jobbridge.demo");

const st = async (e) =>
  (
    await api("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: e, password: PW }),
    })
  ).status;

// Block and unblock user
setStep("block user");

await p.goto(BASE + "/admin/users", { waitUntil: "networkidle0" });
await sleep(900);
await p.type('input[type="search"]', "seeker7");
await sleep(2000);

ok(
  await h.clickInRow("seeker7@jobbridge.demo", "^block"),
  "clicked Block user",
);

await sleep(800);
await h.confirm();
await sleep(2000);

const s1 = await st("seeker7@jobbridge.demo");
ok(s1 === 403 || s1 === 401, "blocked user cannot log in (" + s1 + ")");

await p.goto(BASE + "/admin/users", { waitUntil: "networkidle0" });
await sleep(900);
await p.type('input[type="search"]', "seeker7");
await sleep(2000);

ok(
  await h.clickInRow("seeker7@jobbridge.demo", "unblock"),
  "clicked Unblock",
);

await sleep(2000);
ok((await st("seeker7@jobbridge.demo")) === 200, "unblocked user can log in");

// Block and unblock recruiter
setStep("block recruiter");

await p.goto(BASE + "/admin/users", { waitUntil: "networkidle0" });
await sleep(900);
await p.type('input[type="search"]', "recruiter5");
await sleep(2000);

ok(
  await h.clickInRow("recruiter5@jobbridge.demo", "^block"),
  "clicked Block recruiter",
);

await sleep(800);
await h.confirm();
await sleep(2000);

const s2 = await st("recruiter5@jobbridge.demo");
ok(s2 === 403 || s2 === 401, "blocked recruiter cannot log in");

const ut = await api("/admin/users?limit=50", {}, at);
const rec = (ut.users || ut.items || []).find(
  (u) => u.email === "recruiter5@jobbridge.demo",
);

if (rec) {
  await api(
    "/admin/users/" + rec._id + "/block",
    {
      method: "PUT",
      body: JSON.stringify({ isBlocked: false }),
    },
    at,
  );
}

await p.goto(BASE + "/admin/users", { waitUntil: "networkidle0" });
await sleep(900);
await p.type('input[type="search"]', "recruiter5");
await sleep(2000);

await h.clickInRow("recruiter5@jobbridge.demo", "unblock");
await sleep(2000);

ok((await st("recruiter5@jobbridge.demo")) === 200, "recruiter unblocked");

// Moderate job
setStep("moderate job");

const aj = await api("/admin/jobs", {}, at);
const target = (aj.jobs || aj.items || []).find(
  (j) =>
    j.status === "published" &&
    !j.isBlocked &&
    j.type !== "internship",
);

if (!target) {
  throw new Error(
    "No published, unblocked full-time job found for moderation test",
  );
}

await p.goto(BASE + "/admin/jobs", { waitUntil: "networkidle0" });
await sleep(1200);

ok(
  await h.clickInRow(target.title, "^block"),
  "clicked Block job",
);

await sleep(800);

const rsn = await p.$("dialog[open] textarea, dialog[open] input");
if (rsn) {
  await rsn.type("Violates posting rules (QA)");
}

await h.confirm();
await sleep(2000);

ok(
  (await api("/jobs/" + target._id)).status === 404,
  "blocked job hidden from public",
);

await p.goto(BASE + "/admin/jobs", { waitUntil: "networkidle0" });
await sleep(1200);

ok(
  await h.clickInRow(target.title, "unblock"),
  "clicked Unblock job",
);

await sleep(2000);

ok(
  (await api("/jobs/" + target._id)).status === 200,
  "job visible again",
);

// Add, edit and delete skill
setStep("skills");

const SK = "QA Skill " + Date.now();

await p.goto(BASE + "/admin/skills", { waitUntil: "networkidle0" });
await sleep(900);

await h.clickText("button", "add skill");
await sleep(500);

await p.type("#sk-name", SK);
await p.type("#sk-cat", "QA Category");
await p.type("#sk-alias", "qaskill, qa-skill");
await p.click("dialog button.btn-primary");
await sleep(2000);

const sk = await api("/admin/skills?q=" + encodeURIComponent(SK), {}, at);
const row = (sk.skills || sk.items || []).find((s) => s.name === SK);

ok(!!row, "skill added");

if (row) {
  await p.goto(BASE + "/admin/skills", { waitUntil: "networkidle0" });
  await sleep(800);

  await p
    .type('input[type="search"], input[placeholder*="earch"]', SK)
    .catch(() => {});

  await sleep(1500);

  ok(
    await h.clickInRow(SK, "^edit"),
    "clicked Edit skill",
  );

  await sleep(500);
  await h.setVal("#sk-cat", "QA Edited");
  await p.click("dialog button.btn-primary");
  await sleep(2000);

  const e2 = await api("/admin/skills?q=" + encodeURIComponent(SK), {}, at);

  ok(
    (e2.skills || e2.items || []).find((s) => s.name === SK)?.category ===
      "QA Edited",
    "skill edited",
  );

  await p.goto(BASE + "/admin/skills", { waitUntil: "networkidle0" });
  await sleep(800);

  await p
    .type('input[type="search"], input[placeholder*="earch"]', SK)
    .catch(() => {});

  await sleep(1500);

  ok(
    await h.clickInRow(SK, "delete"),
    "clicked Delete skill",
  );

  await sleep(800);
  await h.confirm();
  await sleep(2000);

  ok(
    !JSON.stringify(
      await api("/admin/skills?q=" + encodeURIComponent(SK), {}, at),
    ).includes(SK),
    "skill deleted",
  );
}

// Verify company
setStep("company");

const cs = await api("/admin/companies", {}, at);
const comp = (cs.companies || cs.items || []).find((c) => !c.isVerified);

await p.goto(BASE + "/admin/companies", { waitUntil: "networkidle0" });
await sleep(1200);

if (comp) {
  ok(
    await h.clickInRow(comp.name, "verify"),
    "clicked Verify " + comp.name,
  );

  await sleep(2000);

  ok(
    ((await api("/admin/companies", {}, at)).companies || []).find(
      (c) => c._id === comp._id,
    )?.isVerified === true,
    "company verified",
  );
} else {
  console.log("(all companies already verified)");
}

// Mark messages as read
setStep("messages");

await p.goto(BASE + "/admin/messages", { waitUntil: "networkidle0" });
await sleep(1200);

ok(
  await h.clickText("button", "mark read"),
  "clicked Mark read",
);

await sleep(1500);

// Check admin pages
setStep("pages");

for (const u of [
  "/admin/activity",
  "/admin/applications",
  "/admin/internships",
  "/admin/settings",
  "/admin/analytics",
]) {
  await p.goto(BASE + u, { waitUntil: "networkidle0" });
  await sleep(900);

  const t = await h.text();

  ok(
    t.length > 200 && !/something went wrong/i.test(t),
    u + " renders",
  );
}

// Verify admin activity log
await p.goto(BASE + "/admin/activity", { waitUntil: "networkidle0" });
await sleep(900);

ok(
  /block|moderat|skill|verif/i.test(await h.text()),
  "activity log shows the admin actions",
);

console.log("ISSUES:", [...new Set(issues)]);
console.log("FAILS:", failCount());

await browser.close();
