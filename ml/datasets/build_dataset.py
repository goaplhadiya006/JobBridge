"""Builds the SYNTHETIC resume-category dataset used by Phase 7.

    python datasets/build_dataset.py

Writes (deterministically, fixed seeds):
  datasets/resumes.csv          training/test pool. Built only from the "seen" sentence templates and project names.
  datasets/resumes_holdout.csv  separate harder set. Built ONLY from sentence templates and project names that never appear in
                                resumes.csv (the last two of each role's lists), plus more cross-role skills, misleading titles and
                                more "hybrid" resumes. It measures how the model copes with phrasing it has not seen.
                                Never used for training or model selection.

Both files also contain "hybrid" resumes: a person whose experience mixes two neighbouring roles (for example Python developer who
does machine learning), labelled with their main role. Some of these are genuinely ambiguous, so a perfect score is not expected.

IMPORTANT: this data is generated from hand-written skill pools and sentence templates, not collected from real resumes.
A classifier trained on it learns this generator's vocabulary, so scores measured on the normal test split are optimistic.
Replace resumes.csv with real, labelled resumes (columns: text,label) to get meaningful numbers; see datasets/README.md.
"""
from __future__ import annotations

import csv
import random
from pathlib import Path

HERE = Path(__file__).resolve().parent

# core = almost always present, secondary = often, mixin = skills that really do appear on neighbouring roles (creates realistic overlap)
ROLES: dict[str, dict] = {
    "Web Developer": {
        "core": ["HTML", "CSS", "JavaScript", "React", "Node.js", "Express", "MongoDB", "Responsive Design"],
        "secondary": ["TypeScript", "Tailwind CSS", "Bootstrap", "Redux", "Next.js", "REST API", "Git", "Angular", "Vue.js", "PHP", "MySQL", "Webpack"],
        "mixin": ["Python", "Django", "Flask", "Docker", "SQL", "Figma"],
        "titles": ["Web Developer", "Frontend Developer", "Full Stack Developer", "MERN Stack Developer", "Junior Web Developer"],
        "tasks": [
            "Built responsive web pages with {a} and {b} that work on mobile and desktop",
            "Developed a single page application using {a} with reusable components and {b} for state management",
            "Created REST APIs with {a} and connected the frontend to a {b} database",
            "Improved page load time by {n}% by optimizing images and bundling assets",
            "Implemented user login with JWT and role based routes in a {a} application",
            "Converted Figma designs into pixel accurate {a} and {b} layouts",
            "Fixed cross browser layout bugs and improved website accessibility",
            "Deployed the website and set up a contact form that sends email notifications",
        ],
        "projects": ["E-commerce website with cart and payment checkout", "Portfolio website with blog", "Online food ordering web app", "Real time chat application", "Job portal website", "Weather dashboard web app"],
        "edu": ["BCA", "B.Tech in Computer Engineering", "B.Sc in Information Technology", "Diploma in Computer Engineering", "MCA"],
    },
    "Python Developer": {
        "core": ["Python", "Django", "Flask", "FastAPI", "REST API", "PostgreSQL", "SQL"],
        "secondary": ["Docker", "Git", "Redis", "MongoDB", "Pytest", "Linux", "AWS", "Celery", "Pandas", "Automation", "Selenium", "MySQL"],
        "mixin": ["JavaScript", "React", "Machine Learning", "Java", "NumPy", "HTML"],
        "titles": ["Python Developer", "Backend Developer", "Django Developer", "Python Software Engineer", "Junior Python Developer"],
        "tasks": [
            "Developed backend services in {a} exposing REST APIs consumed by web and mobile clients",
            "Designed {b} database schemas and wrote optimized SQL queries for reporting",
            "Wrote unit tests with Pytest and raised code coverage to {n}%",
            "Automated repetitive manual tasks with Python scripts, saving hours every week",
            "Built background jobs with {a} to send emails and process uploaded files",
            "Containerized the application with Docker and deployed it on a Linux server",
            "Integrated third party payment and messaging APIs into the {a} application",
            "Reviewed pull requests and refactored legacy Python modules",
        ],
        "projects": ["Inventory management system in Django", "REST API for a library system", "Web scraper that collects product prices", "Task scheduler with email reminders", "URL shortener service", "Blog platform with user authentication"],
        "edu": ["BCA", "B.Tech in Computer Engineering", "B.E. in Information Technology", "MCA", "B.Sc in Computer Science"],
    },
    "Data Analyst": {
        "core": ["Excel", "SQL", "Power BI", "Tableau", "Data Analysis", "Data Visualization", "Statistics"],
        "secondary": ["Python", "Pandas", "Matplotlib", "Seaborn", "MySQL", "Google Analytics", "ETL", "Pivot Tables", "VLOOKUP", "Reporting"],
        "mixin": ["Machine Learning", "NumPy", "R", "Scikit-learn", "Communication"],
        "titles": ["Data Analyst", "Business Analyst", "Junior Data Analyst", "MIS Analyst", "Reporting Analyst"],
        "tasks": [
            "Built interactive dashboards in {a} that track sales, revenue and customer trends",
            "Wrote SQL queries to extract and clean data from multiple sources for weekly reports",
            "Analyzed customer data with {a} and {b} and presented insights to the management team",
            "Automated monthly reports and reduced manual reporting time by {n}%",
            "Identified trends and outliers using statistics and communicated findings to stakeholders",
            "Cleaned and validated large datasets, removing duplicates and handling missing values",
            "Created pivot tables and charts in Excel to summarize business performance",
            "Defined KPIs with the operations team and monitored them in {a}",
        ],
        "projects": ["Sales performance dashboard in Power BI", "Customer churn analysis using SQL and Excel", "Retail store data analysis", "COVID-19 data visualization dashboard", "Employee attrition report", "Website traffic analysis with Google Analytics"],
        "edu": ["B.Com", "BCA", "B.Sc in Statistics", "MBA", "B.Tech in Information Technology", "B.Sc in Mathematics"],
    },
    "Data Scientist": {
        "core": ["Python", "Machine Learning", "Statistics", "Pandas", "NumPy", "Scikit-learn", "Data Visualization"],
        "secondary": ["SQL", "Deep Learning", "TensorFlow", "Matplotlib", "Seaborn", "NLP", "Spark", "R", "Jupyter", "Feature Engineering", "A/B Testing", "Hypothesis Testing"],
        "mixin": ["Tableau", "Excel", "Docker", "PyTorch", "Flask", "Power BI"],
        "titles": ["Data Scientist", "Junior Data Scientist", "Data Science Intern", "Applied Data Scientist", "Data Scientist - Analytics"],
        "tasks": [
            "Built predictive models with {a} and {b} to forecast demand and customer churn",
            "Performed exploratory data analysis and feature engineering on datasets with over {n}000 rows",
            "Evaluated models using cross validation, precision, recall and ROC AUC",
            "Applied statistical tests and A/B testing to measure the impact of product changes",
            "Trained classification and regression models and improved accuracy by {n}% through hyperparameter tuning",
            "Presented model findings and visualizations to non technical stakeholders",
            "Used NLP techniques such as TF-IDF to classify customer feedback",
            "Documented experiments in Jupyter notebooks for reproducibility",
        ],
        "projects": ["Customer churn prediction model", "House price prediction with regression", "Sentiment analysis of product reviews", "Credit risk scoring model", "Sales forecasting with time series", "Movie recommendation system"],
        "edu": ["M.Sc in Data Science", "B.Tech in Computer Engineering", "M.Sc in Statistics", "MCA", "B.Sc in Mathematics", "M.Tech in Computer Science"],
    },
    "ML Engineer": {
        "core": ["Python", "Machine Learning", "Deep Learning", "TensorFlow", "PyTorch", "Docker", "MLOps"],
        "secondary": ["Kubernetes", "AWS", "FastAPI", "NLP", "Computer Vision", "Hugging Face", "Git", "CI/CD", "Large Language Models", "Model Deployment", "OpenCV", "Keras"],
        "mixin": ["Pandas", "SQL", "Scikit-learn", "Flask", "Statistics"],
        "titles": ["Machine Learning Engineer", "ML Engineer", "AI Engineer", "Junior ML Engineer", "Deep Learning Engineer"],
        "tasks": [
            "Trained and deployed deep learning models with {a} and served predictions through a {b} API",
            "Built a model training pipeline and tracked experiments, versions and metrics",
            "Optimized inference latency by {n}% using model quantization and batching",
            "Containerized machine learning services with Docker and deployed them on Kubernetes",
            "Fine tuned transformer models from Hugging Face for text classification and question answering",
            "Developed computer vision models for image classification and object detection",
            "Set up CI/CD pipelines that test, package and release models automatically",
            "Monitored model performance in production and retrained models when data drifted",
        ],
        "projects": ["Image classifier deployed as a REST API", "Chatbot using large language models", "Object detection for traffic monitoring", "Resume screening NLP model", "Real time face mask detection", "Document question answering with transformers"],
        "edu": ["B.Tech in Computer Engineering", "M.Tech in Artificial Intelligence", "M.Sc in Computer Science", "B.E. in Information Technology", "MCA"],
    },
    "Software Developer": {
        "core": ["Java", "C++", "Data Structures", "Algorithms", "OOP", "Git", "SQL", "Spring Boot"],
        "secondary": ["C#", ".NET", "Python", "Linux", "Microservices", "MySQL", "Agile", "Testing", "Docker", "Design Patterns", "Multithreading", "JUnit"],
        "mixin": ["JavaScript", "React", "REST API", "AWS", "Android", "HTML"],
        "titles": ["Software Developer", "Software Engineer", "Java Developer", "Associate Software Engineer", "Junior Software Developer"],
        "tasks": [
            "Developed enterprise application modules in {a} following object oriented design principles",
            "Implemented efficient algorithms and data structures that reduced processing time by {n}%",
            "Built microservices with {a} and integrated them through REST endpoints",
            "Wrote unit and integration tests with JUnit and fixed defects reported by QA",
            "Participated in code reviews, sprint planning and daily stand ups in an Agile team",
            "Optimized {b} queries and application memory usage in a high traffic system",
            "Maintained and extended a legacy codebase and wrote technical documentation",
            "Practiced competitive programming and solved {n}00 problems on coding platforms",
        ],
        "projects": ["Banking application in Java", "Hospital management system", "Library management desktop app", "Online examination system", "Chess game in C++", "Employee management system with Spring Boot"],
        "edu": ["B.E. in Computer Engineering", "B.Tech in Information Technology", "BCA", "MCA", "B.Sc in Computer Science"],
    },
    "UI/UX Designer": {
        "core": ["Figma", "Wireframing", "User Research", "UI/UX", "Adobe XD", "Photoshop", "Illustrator", "Prototyping"],
        "secondary": ["Canva", "Graphic Design", "Usability Testing", "Design Systems", "User Personas", "Information Architecture", "Sketch", "Typography", "Color Theory"],
        "mixin": ["HTML", "CSS", "JavaScript", "Responsive Design", "Google Analytics"],
        "titles": ["UI/UX Designer", "Product Designer", "UX Designer", "UI Designer", "Junior UX Designer"],
        "tasks": [
            "Designed user flows, wireframes and high fidelity prototypes in {a} for a mobile app",
            "Conducted user interviews and usability testing sessions and turned findings into design improvements",
            "Created a design system with reusable components, typography and color guidelines",
            "Collaborated with developers to hand off designs and review the final implementation",
            "Improved the onboarding flow which increased sign up completion by {n}%",
            "Built user personas and journey maps to guide product decisions",
            "Designed landing pages, icons and illustrations using {a} and {b}",
            "Ran A/B tests on interface variations and reported the results to the product team",
        ],
        "projects": ["Mobile banking app redesign", "Food delivery app UI kit", "E-learning platform case study", "Travel booking website redesign", "Fitness app prototype", "Dashboard design for a SaaS tool"],
        "edu": ["B.Des", "BCA", "Diploma in Graphic Design", "B.A. in Fine Arts", "M.Des", "B.Sc in Multimedia"],
    },
    "Digital Marketing": {
        "core": ["SEO", "SEM", "Google Ads", "Google Analytics", "Social Media Marketing", "Content Marketing", "Email Marketing", "Facebook Ads"],
        "secondary": ["Canva", "Mailchimp", "Market Research", "Copywriting", "Instagram", "WordPress", "Excel", "Keyword Research", "Lead Generation", "Brand Awareness"],
        "mixin": ["Data Analysis", "Communication", "HTML", "Photoshop"],
        "titles": ["Digital Marketing Executive", "SEO Specialist", "Social Media Manager", "Digital Marketing Intern", "Performance Marketer"],
        "tasks": [
            "Planned and ran {a} campaigns that generated {n}00 qualified leads per month",
            "Improved organic traffic by {n}% through keyword research, on page SEO and link building",
            "Managed social media calendars and grew the Instagram following by {n}%",
            "Wrote blog posts, ad copy and newsletters that increased email open rates",
            "Tracked campaign performance in Google Analytics and reported conversions and cost per click",
            "Optimized ad budgets on {a} and {b} to lower the cost per acquisition",
            "Coordinated with designers to create creatives and landing pages for campaigns",
            "Researched competitors and target audiences to refine the marketing strategy",
        ],
        "projects": ["SEO audit for a local business website", "Instagram growth campaign", "Email marketing funnel for an online store", "Google Ads campaign for lead generation", "Content calendar for a startup", "Brand awareness campaign on social media"],
        "edu": ["BBA", "MBA in Marketing", "B.Com", "B.A. in Mass Communication", "BCA", "Diploma in Digital Marketing"],
    },
    "Accountant": {
        "core": ["Tally", "GST", "Accounting", "Taxation", "Financial Reporting", "Auditing", "Accounts Payable"],
        "secondary": ["QuickBooks", "Excel", "Budgeting", "SAP", "Bank Reconciliation", "TDS", "Balance Sheet", "Accounts Receivable", "Ledger", "Invoicing"],
        "mixin": ["Communication", "Data Analysis", "Payroll", "MS Office"],
        "titles": ["Accountant", "Junior Accountant", "Accounts Executive", "Senior Accountant", "Accounts Assistant"],
        "tasks": [
            "Maintained books of accounts, ledgers and daily vouchers in {a}",
            "Prepared and filed monthly GST returns and TDS statements before due dates",
            "Reconciled bank statements and resolved discrepancies in {n}0 accounts",
            "Prepared balance sheets, profit and loss statements and monthly financial reports",
            "Processed vendor invoices and managed accounts payable and receivable",
            "Assisted auditors during statutory and internal audits and supplied supporting documents",
            "Prepared budgets and variance reports and reduced reporting errors by {n}%",
            "Handled taxation matters including income tax computation and advance tax",
        ],
        "projects": ["Annual financial statements preparation", "GST reconciliation project", "Inventory costing in Tally", "Budget planning for a small business", "Audit support for a manufacturing company"],
        "edu": ["B.Com", "M.Com", "CA Inter", "BBA", "MBA in Finance", "B.Com with Accounting"],
    },
    "HR": {
        "core": ["Recruitment", "Onboarding", "Payroll", "Employee Engagement", "HRMS", "Performance Management"],
        "secondary": ["Talent Acquisition", "Training and Development", "Excel", "Labor Law", "Interviewing", "HR Policies", "Exit Interviews", "Sourcing", "Attendance Management", "Compensation"],
        "mixin": ["Communication", "Accounting", "Leadership", "Project Management"],
        "titles": ["HR Executive", "HR Recruiter", "Human Resources Associate", "Talent Acquisition Specialist", "HR Generalist"],
        "tasks": [
            "Managed end to end recruitment from sourcing and screening to interviews and offer rollout",
            "Conducted onboarding and induction sessions for {n}0 new joiners every quarter",
            "Processed monthly payroll and maintained attendance and leave records in {a}",
            "Organized employee engagement activities that improved retention by {n}%",
            "Coordinated performance appraisal cycles and collected feedback from managers",
            "Drafted HR policies and made sure they follow labor law requirements",
            "Maintained employee records and resolved queries about benefits and compensation",
            "Arranged training programs and tracked skill development for teams",
        ],
        "projects": ["Campus recruitment drive", "Employee engagement survey", "HR policy handbook", "Onboarding process redesign", "Attrition analysis and retention plan"],
        "edu": ["MBA in Human Resources", "BBA", "B.Com", "B.A. in Psychology", "MBA", "PGDM in HR"],
    },
}
HELD_OUT = 2  # the last N tasks and projects of every role are reserved for resumes_holdout.csv
NEIGHBOURS = {
    "Web Developer": ["Python Developer", "Software Developer", "UI/UX Designer"],
    "Python Developer": ["Web Developer", "Software Developer", "Data Scientist", "ML Engineer"],
    "Data Analyst": ["Data Scientist", "Digital Marketing", "Accountant"],
    "Data Scientist": ["Data Analyst", "ML Engineer", "Python Developer"],
    "ML Engineer": ["Data Scientist", "Python Developer", "Software Developer"],
    "Software Developer": ["Python Developer", "Web Developer", "ML Engineer"],
    "UI/UX Designer": ["Web Developer", "Digital Marketing"],
    "Digital Marketing": ["Data Analyst", "UI/UX Designer", "HR"],
    "Accountant": ["Data Analyst", "HR"],
    "HR": ["Accountant", "Digital Marketing"],
}
GENERIC_TASKS = [
    "Collaborated with cross functional teams to deliver projects on time",
    "Communicated progress regularly to the team lead and clients",
    "Mentored interns and shared knowledge through documentation",
    "Took ownership of tasks and met deadlines in a fast paced environment",
    "Participated in weekly meetings and contributed ideas to improve processes",
]
GENERIC_TITLES = ["Associate", "Executive", "Trainee", "Intern", "Analyst", "Consultant"]
COMPANIES = ["Acme Tech", "Zenith Labs", "Nova Systems", "BlueOak Solutions", "Pioneer Infotech", "Kiran Enterprises", "Skyline Digital", "Orbit Softwares", "Lotus Consulting", "Meridian Services", "Sahyog Technologies", "Greenfield Corp"]
CERTS = ["Coursera certificate", "Udemy course completion", "NPTEL certification", "Google certificate", "LinkedIn Learning course", "Internship completion certificate"]


def _fmt(tpl: str, rng: random.Random, pool: list[str]) -> str:
    return tpl.format(a=rng.choice(pool), b=rng.choice(pool), n=rng.randint(10, 60))


def _slice(items: list[str], held_out: bool) -> list[str]:
    return items[-HELD_OUT:] if held_out else items[:-HELD_OUT]


def make_resume(label: str, rng: random.Random, noise: float, held_out: bool = False, hybrid_p: float = 0.0) -> str:
    """noise 0..1: higher = fewer core skills, more skills from other roles, more misleading titles and bullets.
    held_out: use only the reserved sentence templates and projects. hybrid_p: chance the person mixes in a neighbouring role."""
    role = ROLES[label]
    others = [r for r in ROLES if r != label]
    partner = ROLES[rng.choice(NEIGHBOURS[label])] if rng.random() < hybrid_p else None

    keep_core = max(0.35, 0.9 - 0.5 * noise) * (0.6 if partner else 1.0)
    core = [x for x in role["core"] if rng.random() < keep_core] or [rng.choice(role["core"])]
    sec = rng.sample(role["secondary"], k=rng.randint(1, min(6, len(role["secondary"]))))
    mix = rng.sample(role["mixin"], k=min(len(role["mixin"]), rng.randint(0, 1 + int(3 * noise))))
    if partner:  # the neighbouring role contributes about as many skills as the main one
        mix += rng.sample(partner["core"], k=rng.randint(2, min(5, len(partner["core"]))))
        mix += rng.sample(partner["secondary"], k=rng.randint(1, 3))
    elif rng.random() < noise:  # or borrow a couple of skills straight from an unrelated role
        mix += rng.sample(ROLES[rng.choice(others)]["core"], k=rng.randint(1, 3))
    skills = list(dict.fromkeys(core + sec + mix))
    rng.shuffle(skills)
    pool = core + sec

    years = rng.choice([0, 0, 1, 1, 2, 3, 4, 5])
    title = rng.choice(role["titles"])
    if partner and rng.random() < 0.5:
        title = rng.choice(partner["titles"])
    elif rng.random() < 0.25 + 0.4 * noise:  # job titles are often vague or belong to a neighbouring role
        title = rng.choice([rng.choice(ROLES[rng.choice(others)]["titles"]), rng.choice(GENERIC_TITLES)])
    lines = [f"Summary: {title} with {years} years of experience." if years else f"Summary: Fresher looking for a {title} position.", "", "Skills: " + ", ".join(skills), "", "Experience"]

    own_tasks = _slice(role["tasks"], held_out)
    for _ in range(rng.randint(1, 3) if years else rng.randint(0, 1)):
        lines.append(f"{rng.choice(role['titles'][:2] + [title])}, {rng.choice(COMPANIES)}")
        k = rng.randint(1, 2) if held_out else rng.randint(2, 4)
        tasks = rng.sample(own_tasks, k=min(k, len(own_tasks)))
        if partner:
            tasks.append(rng.choice(_slice(partner["tasks"], held_out)))
        if rng.random() < 0.5:
            tasks.append(rng.choice(GENERIC_TASKS))
        if rng.random() < noise * 0.6:  # a bullet from some unrelated role
            tasks.append(rng.choice(_slice(ROLES[rng.choice(others)]["tasks"], held_out)))
        lines += ["- " + _fmt(t, rng, pool) for t in tasks]
    lines += ["", "Projects"]
    for pr in rng.sample(_slice(role["projects"], held_out), k=rng.randint(1, min(2, HELD_OUT) if held_out else 3)):
        lines += [pr, "- " + _fmt(rng.choice(own_tasks), rng, pool)]
    lines += ["", "Education", rng.choice(role["edu"])]
    if rng.random() < 0.5:
        lines += ["", "Certifications", rng.choice(CERTS)]
    return "\n".join(lines)


def build(path: Path, per_class: int, seed: int, noise_lo: float, noise_hi: float, held_out: bool, hybrid_p: float) -> None:
    rng = random.Random(seed)
    rows = [(make_resume(label, rng, rng.uniform(noise_lo, noise_hi), held_out, hybrid_p), label) for label in ROLES for _ in range(per_class)]
    rng.shuffle(rows)
    with path.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["text", "label"])
        w.writerows(rows)
    print(f"wrote {len(rows)} rows -> {path.name}")


if __name__ == "__main__":
    build(HERE / "resumes.csv", per_class=130, seed=7, noise_lo=0.0, noise_hi=0.5, held_out=False, hybrid_p=0.15)
    build(HERE / "resumes_holdout.csv", per_class=40, seed=99, noise_lo=0.5, noise_hi=1.0, held_out=True, hybrid_p=0.30)
