// Usage: npm run seed [-- --reset]
// Loads a demo dataset: 1 admin, 5 recruiters (one company each), 10 job seekers, 20 jobs, 10 internships, the skill catalogue, sample
// applications and notifications. Demo logins are listed in the README.
//
// Honest-data rules: NO AI scores are written. Applications are created without a match score and resumes are not faked, so every
// score you see later was produced by the real ML service (recruiters can press "Re-score" on an application; job seekers can upload and
// analyse a resume). The seeder refuses to run in production, and refuses to touch a database that already has users unless --reset.
import type { Model } from "mongoose";
import bcrypt from "bcrypt";
import { connectDB, disconnectDB } from "../config/db";
import { env } from "../config/env";
import { ActivityLog } from "../models/ActivityLog";
import { AIRecommendation } from "../models/AIRecommendation";
import { Application, ApplicationStatus } from "../models/Application";
import { Company } from "../models/Company";
import { ContactMessage } from "../models/ContactMessage";
import { Job } from "../models/Job";
import { Notification } from "../models/Notification";
import { SavedJob } from "../models/SavedJob";
import { User } from "../models/User";
import { slugify } from "../utils/slug";
import { importSkills } from "./seedSkills";

export const DEMO_PASSWORD = "Demo@123";
const DAY = 86400000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);

const COMPANIES = [
  { name: "Nimbus Software", industry: "Software", size: "51-200", location: "Ahmedabad", about: "Product engineering for logistics and fintech teams." },
  { name: "DataLeaf Analytics", industry: "Data & AI", size: "11-50", location: "Bengaluru", about: "Analytics and machine learning for retail brands." },
  { name: "PixelCraft Studio", industry: "Design", size: "11-50", location: "Mumbai", about: "UI/UX and brand design studio." },
  { name: "GrowthLoop Marketing", industry: "Marketing", size: "11-50", location: "Pune", about: "Performance marketing agency." },
  { name: "LedgerWorks", industry: "Finance", size: "201-1000", location: "Ahmedabad", about: "Accounting, GST and payroll services." },
] as const;

type Cat = "Web Developer" | "Python Developer" | "Data Analyst" | "Data Scientist" | "ML Engineer" | "Software Developer" | "UI/UX Designer" | "Digital Marketing" | "Accountant" | "HR";
interface Tpl { title: string; category: Cat; skills: string[]; company: number; level: "fresher" | "junior" | "mid"; edu: "any" | "bachelors"; summary: string }
const JOBS: Tpl[] = [
  { title: "Python Backend Developer", category: "Python Developer", skills: ["Python", "Django", "REST API", "PostgreSQL", "Docker", "Git"], company: 0, level: "junior", edu: "bachelors", summary: "Build and maintain Django REST services for our logistics platform." },
  { title: "Full-Stack Web Developer", category: "Web Developer", skills: ["React", "Node.js", "Express", "MongoDB", "TypeScript", "Git"], company: 0, level: "junior", edu: "bachelors", summary: "Own features end to end across a React frontend and a Node.js API." },
  { title: "Frontend Developer", category: "Web Developer", skills: ["React", "JavaScript", "HTML", "CSS", "Tailwind CSS", "Responsive Design"], company: 0, level: "fresher", edu: "any", summary: "Turn designs into fast, accessible React interfaces." },
  { title: "Java Software Engineer", category: "Software Developer", skills: ["Java", "Spring Boot", "SQL", "Microservices", "Git", "Testing"], company: 0, level: "mid", edu: "bachelors", summary: "Develop Spring Boot microservices for payments." },
  { title: "DevOps Engineer", category: "Software Developer", skills: ["Docker", "Kubernetes", "AWS", "CI/CD", "Linux", "Terraform"], company: 0, level: "mid", edu: "bachelors", summary: "Run and automate our cloud infrastructure." },
  { title: "Data Analyst", category: "Data Analyst", skills: ["SQL", "Excel", "Power BI", "Python", "Pandas", "Data Visualization"], company: 1, level: "fresher", edu: "bachelors", summary: "Turn retail sales data into dashboards and decisions." },
  { title: "Business Intelligence Analyst", category: "Data Analyst", skills: ["Tableau", "SQL", "Data Analysis", "Excel", "Communication"], company: 1, level: "junior", edu: "bachelors", summary: "Build reporting for client teams." },
  { title: "Data Scientist", category: "Data Scientist", skills: ["Python", "Pandas", "NumPy", "Scikit-learn", "Statistics", "SQL", "Matplotlib"], company: 1, level: "junior", edu: "bachelors", summary: "Model demand and customer behaviour." },
  { title: "Machine Learning Engineer", category: "ML Engineer", skills: ["Python", "TensorFlow", "PyTorch", "Machine Learning", "Docker", "FastAPI", "Git"], company: 1, level: "mid", edu: "bachelors", summary: "Take models from notebook to production." },
  { title: "NLP Engineer", category: "ML Engineer", skills: ["Python", "NLP", "Hugging Face", "PyTorch", "Deep Learning"], company: 1, level: "mid", edu: "bachelors", summary: "Build text-understanding features." },
  { title: "UI/UX Designer", category: "UI/UX Designer", skills: ["Figma", "UI/UX", "Wireframing", "User Research", "Adobe XD"], company: 2, level: "junior", edu: "any", summary: "Design product flows backed by research." },
  { title: "Graphic Designer", category: "UI/UX Designer", skills: ["Photoshop", "Illustrator", "Canva", "Graphic Design"], company: 2, level: "fresher", edu: "any", summary: "Create brand and campaign visuals." },
  { title: "Product Designer", category: "UI/UX Designer", skills: ["Figma", "UI/UX", "Responsive Design", "User Research", "Communication"], company: 2, level: "mid", edu: "bachelors", summary: "Lead design for a B2B product." },
  { title: "Digital Marketing Executive", category: "Digital Marketing", skills: ["SEO", "Google Ads", "Social Media Marketing", "Google Analytics", "Content Marketing"], company: 3, level: "fresher", edu: "any", summary: "Plan and run paid and organic campaigns." },
  { title: "SEO Specialist", category: "Digital Marketing", skills: ["SEO", "Google Analytics", "Content Marketing", "Market Research"], company: 3, level: "junior", edu: "any", summary: "Grow organic traffic for client sites." },
  { title: "Email Marketing Manager", category: "Digital Marketing", skills: ["Email Marketing", "Google Analytics", "Communication", "Project Management"], company: 3, level: "mid", edu: "bachelors", summary: "Own lifecycle email programmes." },
  { title: "Junior Accountant", category: "Accountant", skills: ["Tally", "GST", "Excel", "Accounting", "Taxation"], company: 4, level: "fresher", edu: "bachelors", summary: "Maintain books and file GST returns." },
  { title: "Accounts Executive", category: "Accountant", skills: ["Accounts Payable", "QuickBooks", "Excel", "Financial Reporting"], company: 4, level: "junior", edu: "bachelors", summary: "Handle payables and month-end close." },
  { title: "HR Executive", category: "HR", skills: ["Recruitment", "Onboarding", "Communication", "HRMS", "Employee Engagement"], company: 4, level: "junior", edu: "bachelors", summary: "Run hiring and onboarding for our teams." },
  { title: "Payroll Specialist", category: "HR", skills: ["Payroll", "Excel", "HRMS", "Taxation"], company: 4, level: "mid", edu: "bachelors", summary: "Own payroll processing for 400+ staff." },
];
const INTERNSHIPS: Tpl[] = [
  { title: "Python Developer Intern", category: "Python Developer", skills: ["Python", "Flask", "SQL", "Git"], company: 0, level: "fresher", edu: "any", summary: "Work on internal tools with a mentor." },
  { title: "Web Development Intern", category: "Web Developer", skills: ["HTML", "CSS", "JavaScript", "React"], company: 0, level: "fresher", edu: "any", summary: "Build UI features in React." },
  { title: "Data Analyst Intern", category: "Data Analyst", skills: ["Excel", "SQL", "Power BI", "Python"], company: 1, level: "fresher", edu: "any", summary: "Support dashboard and reporting work." },
  { title: "Machine Learning Intern", category: "ML Engineer", skills: ["Python", "Scikit-learn", "Pandas", "NumPy", "Machine Learning"], company: 1, level: "fresher", edu: "any", summary: "Help prototype and evaluate models." },
  { title: "Data Science Intern", category: "Data Scientist", skills: ["Python", "Statistics", "Pandas", "Matplotlib"], company: 1, level: "fresher", edu: "any", summary: "Explore data and test hypotheses." },
  { title: "UI/UX Design Intern", category: "UI/UX Designer", skills: ["Figma", "Wireframing", "UI/UX"], company: 2, level: "fresher", edu: "any", summary: "Assist on research and prototypes." },
  { title: "Social Media Intern", category: "Digital Marketing", skills: ["Social Media Marketing", "Canva", "Content Marketing"], company: 3, level: "fresher", edu: "any", summary: "Create and schedule content." },
  { title: "SEO Intern", category: "Digital Marketing", skills: ["SEO", "Google Analytics", "Content Marketing"], company: 3, level: "fresher", edu: "any", summary: "Keyword research and reporting." },
  { title: "Accounts Intern", category: "Accountant", skills: ["Tally", "Excel", "Accounting"], company: 4, level: "fresher", edu: "any", summary: "Learn bookkeeping and GST filing." },
  { title: "HR Intern", category: "HR", skills: ["Recruitment", "Communication", "Excel"], company: 4, level: "fresher", edu: "any", summary: "Screen candidates and coordinate interviews." },
];

const SEEKERS = [
  { name: "Asha Patel", headline: "Python developer", location: "Ahmedabad", skills: ["Python", "Pandas", "NumPy", "Flask", "MongoDB", "Git"], degree: "BCA", field: "Computer Applications", years: 0 },
  { name: "Ravi Shah", headline: "Full-stack developer", location: "Ahmedabad", skills: ["React", "Node.js", "Express", "MongoDB", "JavaScript", "HTML", "CSS"], degree: "B.Tech", field: "Computer Engineering", years: 1 },
  { name: "Neha Joshi", headline: "Aspiring data analyst", location: "Surat", skills: ["Excel", "SQL", "Power BI", "Python"], degree: "BCA", field: "Computer Applications", years: 0 },
  { name: "Karan Mehta", headline: "ML enthusiast", location: "Bengaluru", skills: ["Python", "Scikit-learn", "TensorFlow", "Pandas", "NumPy", "Machine Learning"], degree: "M.Sc", field: "Data Science", years: 1 },
  { name: "Pooja Desai", headline: "UI/UX designer", location: "Mumbai", skills: ["Figma", "Wireframing", "UI/UX", "Adobe XD"], degree: "B.Des", field: "Design", years: 2 },
  { name: "Imran Khan", headline: "Digital marketer", location: "Pune", skills: ["SEO", "Google Ads", "Social Media Marketing", "Google Analytics"], degree: "BBA", field: "Marketing", years: 2 },
  { name: "Sneha Iyer", headline: "Accounts fresher", location: "Ahmedabad", skills: ["Tally", "GST", "Excel", "Accounting"], degree: "B.Com", field: "Commerce", years: 0 },
  { name: "Dev Trivedi", headline: "Java developer", location: "Vadodara", skills: ["Java", "Spring Boot", "SQL", "Git", "Microservices"], degree: "B.Tech", field: "Information Technology", years: 3 },
  { name: "Meera Nair", headline: "HR generalist", location: "Ahmedabad", skills: ["Recruitment", "Onboarding", "Communication", "HRMS"], degree: "MBA", field: "Human Resources", years: 2 },
  { name: "Arjun Verma", headline: "Frontend developer", location: "Remote", skills: ["React", "TypeScript", "Tailwind CSS", "JavaScript", "HTML", "CSS"], degree: "BCA", field: "Computer Applications", years: 1 },
];

const STATUS_PLAN: ApplicationStatus[] = ["applied", "reviewing", "shortlisted", "interview", "selected", "rejected", "applied", "reviewing"];
const STATUS_TEXT: Partial<Record<ApplicationStatus, string>> = { reviewing: "is being reviewed", shortlisted: "was shortlisted", interview: "moved to the interview stage", selected: "was selected", rejected: "was not taken forward" };

async function main() {
  if (env.NODE_ENV === "production") { console.error("Refusing to seed demo data in production."); process.exit(1); }
  const reset = process.argv.includes("--reset");
  await connectDB();
  if (!reset && (await User.countDocuments({})) > 0) {
    console.error("The database already has users. Run `npm run seed -- --reset` to wipe users, companies, jobs, applications and related data first.");
    await disconnectDB(); process.exit(1);
  }
  if (reset) {
    await Promise.all([User, Company, Job, Application, Notification, SavedJob, AIRecommendation, ActivityLog, ContactMessage].map((m: Model<any>) => m.deleteMany({})));
    console.log("Existing data removed. Uploaded resume files and analyses are untouched (none belong to the seeded users).");
  }

  const skills = await importSkills();
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);

  const admin = await User.create({ name: "Admin", email: "admin@jobbridge.demo", role: "admin", passwordHash });
  const recruiters = await User.insertMany(COMPANIES.map((c, i) => ({
    name: `${["Priya", "Rahul", "Anita", "Vikram", "Kavita"][i]} (${c.name})`, email: `recruiter${i + 1}@jobbridge.demo`, role: "recruiter", emailVerified: true, passwordHash, location: c.location,
  })));
  const companies = await Company.insertMany(COMPANIES.map((c, i) => ({
    owner: recruiters[i]._id, name: c.name, slug: slugify(c.name), description: c.about, industry: c.industry, size: c.size, location: c.location,
    isVerified: i < 3, website: `https://${slugify(c.name)}.example.com`,
  })));
  const seekers = await User.insertMany(SEEKERS.map((s, i) => ({
    name: s.name, email: `seeker${i + 1}@jobbridge.demo`, role: "job_seeker", emailVerified: true, passwordHash, location: s.location, headline: s.headline, skills: s.skills,
    education: [{ institution: "Gujarat University", degree: s.degree, fieldOfStudy: s.field, startYear: 2019, endYear: 2023 }],
    experience: s.years ? [{ company: "Previous employer", title: s.headline, startDate: `${2024 - s.years}-06`, description: `Worked as ${s.headline.toLowerCase()}.` }] : [],
    preferences: { jobTypes: i % 3 === 0 ? ["internship", "full_time"] : ["full_time"], locations: [s.location] },
  })));

  const make = (t: Tpl, type: "full_time" | "internship", n: number) => ({
    company: companies[t.company]._id, postedBy: recruiters[t.company]._id, title: t.title, category: t.category, skills: t.skills, type,
    description: `${t.summary} You will work with ${t.skills.slice(0, 4).join(", ")} in a collaborative team. ${type === "internship" ? "This is a learning-focused internship with mentoring and a chance of a full-time offer." : "You will own your work, review others' work and help the team improve."}`,
    requirements: `Hands-on experience with ${t.skills.slice(0, 3).join(", ")}. ${t.edu === "bachelors" ? "A bachelor's degree is preferred." : "Degree not required."}`,
    location: COMPANIES[t.company].location, isRemote: n % 5 === 0, experienceLevel: t.level, minExperienceYears: t.level === "mid" ? 3 : t.level === "junior" ? 1 : 0, educationLevel: t.edu,
    salary: type === "internship" ? { min: 8000, max: 15000, currency: "INR", period: "month" } : { min: 300000 + n * 40000, max: 500000 + n * 60000, currency: "INR", period: "year" },
    openings: 1 + (n % 3), status: n === 17 ? "closed" : "published", publishedAt: daysAgo(1 + (n % 25)), deadline: daysAgo(-30 - n),
  });
  const jobs = await Job.insertMany([...JOBS.map((t, i) => make(t, "full_time", i)), ...INTERNSHIPS.map((t, i) => make(t, "internship", i + 20))]);

  // Applications: each seeker applies to jobs in their own field. No matchScore is written: scores come from the ML service only.
  const FIELD: Record<number, Cat[]> = { 0: ["Python Developer", "Data Analyst"], 1: ["Web Developer", "Software Developer"], 2: ["Data Analyst"], 3: ["ML Engineer", "Data Scientist"], 4: ["UI/UX Designer"], 5: ["Digital Marketing"], 6: ["Accountant"], 7: ["Software Developer"], 8: ["HR"], 9: ["Web Developer"] };
  const apps: { user: typeof seekers[number]; job: typeof jobs[number]; status: ApplicationStatus }[] = [];
  let k = 0;
  seekers.forEach((u, i) => {
    jobs.filter((j) => j.status === "published" && FIELD[i].includes(j.category as Cat)).slice(0, 3).forEach((job) => apps.push({ user: u, job, status: STATUS_PLAN[k++ % STATUS_PLAN.length] }));
  });
  const created = await Application.insertMany(apps.map((a, i) => ({ user: a.user._id, job: a.job._id, status: a.status, coverLetter: `I'm interested in the ${a.job.title} role and would love to contribute.`, createdAt: daysAgo(2 + (i % 20)) })));

  const notes = created.flatMap((app, i) => {
    const a = apps[i];
    const list = [
      { user: a.user._id, type: "application_submitted", title: "Application submitted", message: `You applied for ${a.job.title}.`, link: "/dashboard/applications" },
      { user: a.job.postedBy, type: "new_application", title: "New application", message: `${a.user.name} applied for ${a.job.title}.`, link: `/recruiter/applications/${app.id}` },
    ];
    if (a.status !== "applied") list.push({ user: a.user._id, type: "application_status", title: "Application update", message: `Your application for ${a.job.title} ${STATUS_TEXT[a.status]}.`, link: "/dashboard/applications" });
    return list;
  });
  await Notification.insertMany(notes);
  await SavedJob.insertMany(seekers.slice(0, 6).map((u, i) => ({ user: u._id, job: jobs[(i * 3) % jobs.length]._id })));
  await ContactMessage.create({ name: "Demo Visitor", email: "visitor@example.com", subject: "How do I reset my password?", message: "I can't remember my password. Can you help me get back in?" });

  console.log(`Seeded: 1 admin, ${recruiters.length} recruiters, ${companies.length} companies, ${seekers.length} job seekers, ${jobs.filter((j) => j.type !== "internship").length} jobs, ${jobs.filter((j) => j.type === "internship").length} internships, ${skills.total} skills, ${created.length} applications, ${notes.length} notifications.`);
  console.log(`Demo logins (password ${DEMO_PASSWORD}): admin@jobbridge.demo, recruiter1..5@jobbridge.demo, seeker1..10@jobbridge.demo`);
  console.log(`Admin created: ${admin.email}`);
  await disconnectDB();
}
main().catch((e) => { console.error(e); process.exit(1); });
