
import bcrypt from "bcrypt";
import { connectDB, disconnectDB } from "../config/db";
import { env } from "../config/env";
import { User } from "../models/User";
import { Company } from "../models/Company";
import { Job } from "../models/Job";
import { slugify } from "../utils/slug";

const DEMO_PASSWORD = "Demo@123";

const COMPANIES = [
  { name: "Nimbus Software", industry: "Software", size: "51-200", location: "Ahmedabad", about: "Product engineering for logistics and fintech teams." },
  { name: "DataLeaf Analytics", industry: "Data & AI", size: "11-50", location: "Bengaluru", about: "Analytics and machine learning for retail brands." },
  { name: "PixelCraft Studio", industry: "Design", size: "11-50", location: "Mumbai", about: "UI/UX and brand design studio." },
  { name: "GrowthLoop Marketing", industry: "Marketing", size: "11-50", location: "Pune", about: "Performance marketing agency." },
  { name: "LedgerWorks", industry: "Finance", size: "201-1000", location: "Ahmedabad", about: "Accounting, GST and payroll services." },
] as const;

type Category =
  | "Web Developer" | "Python Developer" | "Data Analyst"
  | "Data Scientist" | "ML Engineer" | "Software Developer"
  | "UI/UX Designer" | "Digital Marketing" | "Accountant" | "HR";

interface Template {
  title: string;
  category: Category;
  skills: string[];
  company: number;
  level: "fresher" | "junior" | "mid";
  education: "any" | "bachelors";
  summary: string;
}

const JOBS: Template[] = [
  { title: "Python Backend Developer", category: "Python Developer", skills: ["Python", "Django", "REST API", "PostgreSQL", "Docker", "Git"], company: 0, level: "junior", education: "bachelors", summary: "Build Django REST services for our logistics platform." },
  { title: "Full-Stack Web Developer", category: "Web Developer", skills: ["React", "Node.js", "Express", "MongoDB", "TypeScript", "Git"], company: 0, level: "junior", education: "bachelors", summary: "Build features across React and Node.js." },
  { title: "Frontend Developer", category: "Web Developer", skills: ["React", "JavaScript", "HTML", "CSS", "Tailwind CSS"], company: 0, level: "fresher", education: "any", summary: "Build responsive React interfaces." },
  { title: "Java Software Engineer", category: "Software Developer", skills: ["Java", "Spring Boot", "SQL", "Microservices", "Git"], company: 0, level: "mid", education: "bachelors", summary: "Develop Spring Boot microservices." },
  { title: "DevOps Engineer", category: "Software Developer", skills: ["Docker", "Kubernetes", "AWS", "CI/CD", "Linux"], company: 0, level: "mid", education: "bachelors", summary: "Automate cloud infrastructure." },
  { title: "Data Analyst", category: "Data Analyst", skills: ["SQL", "Excel", "Power BI", "Python", "Pandas"], company: 1, level: "fresher", education: "bachelors", summary: "Turn retail data into useful insights." },
  { title: "Business Intelligence Analyst", category: "Data Analyst", skills: ["Tableau", "SQL", "Data Analysis", "Excel"], company: 1, level: "junior", education: "bachelors", summary: "Build reporting for client teams." },
  { title: "Data Scientist", category: "Data Scientist", skills: ["Python", "Pandas", "NumPy", "Scikit-learn", "Statistics", "Matplotlib"], company: 1, level: "junior", education: "bachelors", summary: "Build models for customer behaviour." },
  { title: "Machine Learning Engineer", category: "ML Engineer", skills: ["Python", "TensorFlow", "PyTorch", "Machine Learning", "Docker", "FastAPI"], company: 1, level: "mid", education: "bachelors", summary: "Take machine learning models to production." },
  { title: "NLP Engineer", category: "ML Engineer", skills: ["Python", "NLP", "Hugging Face", "PyTorch", "Deep Learning"], company: 1, level: "mid", education: "bachelors", summary: "Build natural language processing features." },
  { title: "UI/UX Designer", category: "UI/UX Designer", skills: ["Figma", "UI/UX", "Wireframing", "User Research"], company: 2, level: "junior", education: "any", summary: "Design product experiences." },
  { title: "Graphic Designer", category: "UI/UX Designer", skills: ["Photoshop", "Illustrator", "Canva", "Graphic Design"], company: 2, level: "fresher", education: "any", summary: "Create brand and campaign visuals." },
  { title: "Product Designer", category: "UI/UX Designer", skills: ["Figma", "UI/UX", "Responsive Design", "User Research"], company: 2, level: "mid", education: "bachelors", summary: "Lead design for a B2B product." },
  { title: "Digital Marketing Executive", category: "Digital Marketing", skills: ["SEO", "Google Ads", "Social Media Marketing", "Google Analytics"], company: 3, level: "fresher", education: "any", summary: "Plan and run digital campaigns." },
  { title: "SEO Specialist", category: "Digital Marketing", skills: ["SEO", "Google Analytics", "Content Marketing"], company: 3, level: "junior", education: "any", summary: "Grow organic traffic." },
  { title: "Email Marketing Manager", category: "Digital Marketing", skills: ["Email Marketing", "Google Analytics", "Communication"], company: 3, level: "mid", education: "bachelors", summary: "Manage lifecycle email campaigns." },
  { title: "Junior Accountant", category: "Accountant", skills: ["Tally", "GST", "Excel", "Accounting"], company: 4, level: "fresher", education: "bachelors", summary: "Maintain books and file GST returns." },
  { title: "Accounts Executive", category: "Accountant", skills: ["Accounts Payable", "QuickBooks", "Excel"], company: 4, level: "junior", education: "bachelors", summary: "Handle payables and reporting." },
  { title: "HR Executive", category: "HR", skills: ["Recruitment", "Onboarding", "Communication", "HRMS"], company: 4, level: "junior", education: "bachelors", summary: "Coordinate hiring and onboarding." },
  { title: "Payroll Specialist", category: "HR", skills: ["Payroll", "Excel", "HRMS", "Taxation"], company: 4, level: "mid", education: "bachelors", summary: "Manage payroll processing." },
];

const INTERNSHIPS: Template[] = [
  { title: "Python Developer Intern", category: "Python Developer", skills: ["Python", "Flask", "SQL", "Git"], company: 0, level: "fresher", education: "any", summary: "Work on internal tools with a mentor." },
  { title: "Web Development Intern", category: "Web Developer", skills: ["HTML", "CSS", "JavaScript", "React"], company: 0, level: "fresher", education: "any", summary: "Build UI features in React." },
  { title: "Data Analyst Intern", category: "Data Analyst", skills: ["Excel", "SQL", "Power BI", "Python"], company: 1, level: "fresher", education: "any", summary: "Support dashboards and reporting." },
  { title: "Machine Learning Intern", category: "ML Engineer", skills: ["Python", "Scikit-learn", "Pandas", "NumPy"], company: 1, level: "fresher", education: "any", summary: "Help prototype machine learning models." },
  { title: "Data Science Intern", category: "Data Scientist", skills: ["Python", "Statistics", "Pandas", "Matplotlib"], company: 1, level: "fresher", education: "any", summary: "Explore data and test hypotheses." },
  { title: "UI/UX Design Intern", category: "UI/UX Designer", skills: ["Figma", "Wireframing", "UI/UX"], company: 2, level: "fresher", education: "any", summary: "Assist with design research." },
  { title: "Social Media Intern", category: "Digital Marketing", skills: ["Social Media Marketing", "Canva", "Content Marketing"], company: 3, level: "fresher", education: "any", summary: "Create and schedule content." },
  { title: "SEO Intern", category: "Digital Marketing", skills: ["SEO", "Google Analytics", "Content Marketing"], company: 3, level: "fresher", education: "any", summary: "Perform keyword research." },
  { title: "Accounts Intern", category: "Accountant", skills: ["Tally", "Excel", "Accounting"], company: 4, level: "fresher", education: "any", summary: "Learn bookkeeping and GST filing." },
  { title: "HR Intern", category: "HR", skills: ["Recruitment", "Communication", "Excel"], company: 4, level: "fresher", education: "any", summary: "Assist with recruitment." },
];

async function main() {
  if (env.NODE_ENV === "production") {
    throw new Error("Run this script locally, not in production.");
  }

  await connectDB();

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);
  const recruiters = [];
  const companies = [];

  for (let i = 0; i < COMPANIES.length; i++) {
    const c = COMPANIES[i];
    const email = `recruiter${i + 1}@jobbridge.demo`;

    let recruiter = await User.findOne({ email });

    if (recruiter && recruiter.role !== "recruiter") {
      throw new Error(`Email ${email} already belongs to a non-recruiter account.`);
    }

    if (!recruiter) {
      recruiter = await User.create({
        name: `Demo Recruiter ${i + 1}`,
        email,
        role: "recruiter",
        emailVerified: true,
        passwordHash,
        location: c.location,
      });
      console.log(`Created recruiter: ${email}`);
    } else {
      console.log(`Recruiter already exists: ${email}`);
    }

    recruiters.push(recruiter);

    let company = await Company.findOne({ owner: recruiter._id });

    if (!company) {
      const slug = slugify(c.name);
      const slugOwner = await Company.findOne({ slug });

      if (slugOwner) {
        throw new Error(`Company slug ${slug} is already used by another owner.`);
      }

      company = await Company.create({
        owner: recruiter._id,
        name: c.name,
        slug,
        description: c.about,
        industry: c.industry,
        size: c.size,
        location: c.location,
        website: `https://${slug}.example.com`,
        isVerified: true,
        isBlocked: false,
      });
      console.log(`Created company: ${c.name}`);
    } else {
      console.log(`Company already exists for: ${email}`);
    }

    companies.push(company);
  }

  let createdJobs = 0;
  let existingJobs = 0;

  const allTemplates = [
    ...JOBS.map((job) => ({ ...job, type: "full_time" as const })),
    ...INTERNSHIPS.map((job) => ({ ...job, type: "internship" as const })),
  ];

  for (let i = 0; i < allTemplates.length; i++) {
    const t = allTemplates[i];
    const company = companies[t.company];
    const recruiter = recruiters[t.company];

    const existing = await Job.findOne({
      company: company._id,
      title: t.title,
      type: t.type,
    });

    if (existing) {
      existingJobs++;
      continue;
    }

    const isInternship = t.type === "internship";
    await Job.create({
      company: company._id,
      postedBy: recruiter._id,
      title: t.title,
      category: t.category,
      skills: t.skills,
      type: t.type,
      description: `${t.summary} You will work with ${t.skills.slice(0, 4).join(", ")} in a collaborative team.`,
      requirements: `Hands-on experience with ${t.skills.slice(0, 3).join(", ")}. ${t.education === "bachelors" ? "A bachelor's degree is preferred." : "Degree not required."}`,
      location: COMPANIES[t.company].location,
      isRemote: i % 5 === 0,
      workplaceType: i % 5 === 0 ? "remote" : "onsite",
      experienceLevel: t.level,
      minExperienceYears: t.level === "mid" ? 3 : t.level === "junior" ? 1 : 0,
      educationLevel: t.education,
      salary: isInternship
        ? { min: 8000, max: 15000, currency: "INR", period: "month" }
        : { min: 300000 + i * 10000, max: 500000 + i * 10000, currency: "INR", period: "year" },
      openings: 1 + (i % 3),
      status: "published",
      isBlocked: false,
      publishedAt: new Date(),
      deadline: new Date(Date.now() + 30 * 86400000),
    });

    createdJobs++;
  }

  console.log("\nDemo data completed.");
  console.log(`Recruiters: ${recruiters.length}`);
  console.log(`Companies: ${companies.length}`);
  console.log(`New jobs/internships: ${createdJobs}`);
  console.log(`Already existing jobs: ${existingJobs}`);
  console.log(`Demo recruiter password for newly created accounts: ${DEMO_PASSWORD}`);
}

main()
  .catch((error) => {
    console.error("Demo seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDB();
  });
