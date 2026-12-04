# JobBridge – AI-Powered Job & Internship Portal

An AI/ML-powered platform that connects job seekers with recruiters through intelligent resume analysis, job matching, skill-gap insights, and application management.

## Overview

JobBridge is a full-stack job and internship portal designed to simplify recruitment and help candidates discover relevant career opportunities.

The platform provides separate experiences for job seekers, recruiters, and administrators, supported by a dedicated Python-based Machine Learning service.

## Key Features

### Job Seekers
- Register, log in, and manage profiles.
- Browse and search jobs and internships.
- Upload and manage PDF resumes.
- Analyze resumes using AI/ML.
- View resume scores, skills, strengths, and improvement suggestions.
- Discover relevant jobs through job matching and recommendations.
- Identify missing skills through skill-gap analysis.
- Apply for jobs and track application status.
- Save jobs and manage notifications.
- Create and manage multiple resume versions using the Resume Builder.

### Recruiters
- Create and manage company profiles.
- Publish, edit, and manage job listings and internships.
- Review applications from candidates.
- Access resumes attached to applications.
- View candidate matching information.
- Update application statuses and notify candidates.

### Admin Dashboard
- Manage users, companies, jobs, and internships.
- Block or unblock users and moderate listings.
- Manage the skills catalogue.
- Review contact messages.
- Monitor platform activity and analytics.
- View application, recruitment, and AI/ML statistics.

## AI & Machine Learning

JobBridge includes a separate Python FastAPI service for:

- Resume parsing and analysis.
- Skill extraction and classification.
- Resume scoring using a rule-based evaluation system.
- Job and candidate matching.
- Job recommendations.
- Skill-gap analysis.

**Important:** The classifier and matching models use synthetic training data. Their real-world accuracy has not been established. Resume scoring and skill-gap analysis are rule-based, and recommendations are content-based.

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite |
| Backend | Node.js, Express, TypeScript |
| Database | MongoDB |
| Machine Learning API | Python, FastAPI |
| ML Libraries | Scikit-learn and supporting Python libraries |
| Authentication | JWT, bcrypt |
| Email | Nodemailer, SMTP |
| Testing | Backend tests, ML tests, browser automation |

## Architecture

```text
                 JobBridge
                     |
          React + TypeScript
                 Frontend
                     |
              Express API
                 Backend
                     |
                 MongoDB
                     |
          Python FastAPI Service
                     |
             ML Models & Data
```

The frontend communicates with the Node.js backend. The backend communicates with the Python ML service. The portal's core functionality can continue working when the ML service is unavailable, although AI-powered features will be unavailable.

## Project Structure

```text
JobBridge/
├── backend/       # Express API and business logic
├── frontend/      # React application
├── ml/            # Python ML service and models
├── e2e/           # Browser test scripts and test assets
├── docker-compose.yml
└── README.md
```

## Getting Started

### Prerequisites

- Node.js 20.16+
- Python 3.10+
- MongoDB 6+ or Docker
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/goaplhadiya006/JobBridge.git
cd JobBridge
```

### 2. Start MongoDB

```bash
docker compose up -d
```

Alternatively, configure a MongoDB Atlas connection string.

### 3. Configure and Start Backend

```bash
cd backend
```

Create a `.env` file using `.env.example` and configure the required environment variables, including a strong `JWT_SECRET` and `MONGODB_URI`.

```bash
npm install
npm run dev
```

Backend API health check:

`http://localhost:5000/api/health`

### 4. Start Frontend

Open another terminal:

```bash
cd frontend
```

Create `.env` using `.env.example`.

```bash
npm install
npm run dev
```

Frontend:

`http://localhost:5173`

### 5. Start the ML Service

Open another terminal:

```bash
cd ml
```

Create and activate a Python virtual environment:

```bash
python -m venv .venv
```

Windows:

```powershell
.venv\Scripts\Activate.ps1
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Start FastAPI:

```bash
python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

API documentation:

`http://localhost:8000/docs`

For trained-model functionality, use the model training and evaluation instructions in the ML service.

## Environment Variables

Use the provided `.env.example` files as templates.

Configure the appropriate variables for each service:

- Backend: MongoDB, JWT, frontend URL, SMTP, ML service connection and upload storage.
- Frontend: API URL and public site URL.
- ML service: model path, allowed origins and optional service authentication token.

**Never commit real `.env` files, passwords, API keys, OAuth secrets, or SMTP credentials.**

## Testing

The project includes backend tests, ML tests, frontend checks, and browser-based end-to-end test scripts.

Run the relevant checks:

```bash
cd backend
npm run typecheck
npm test
```

```bash
cd frontend
npm run typecheck
npm run build
```

```bash
cd ml
python -m unittest discover -s tests -t . -v
```

Some integration tests require a real MongoDB instance. Historical test results and environment-specific limitations are documented in the development notes.

## Security & Privacy

- Password hashing with bcrypt.
- JWT authentication and role-based authorization.
- Validated API inputs.
- Resume file validation and authenticated access.
- Rate limiting and security headers.
- Resume text is not stored as raw text in the database.
- Secrets are configured through environment variables.

## Known Limitations

- ML training uses synthetic data; real-world model accuracy is not established.
- Resume scoring and skill-gap analysis use rule-based logic.
- Recommendations are content-based.
- Resume files use local disk storage by default; production deployment needs persistent or external storage.
- Two-factor authentication is not implemented.
- Some administrative and analytics operations have documented scaling limitations.
- Real MongoDB, external SMTP delivery, and deployment have not all been verified in production.

## Deployment Status

The project is maintained as a local full-stack application and has not yet been verified as a public production deployment.

Production deployment requires a hosted MongoDB database, public HTTPS service URLs, secure environment variables, persistent resume storage, and a deployed ML service for AI features.

## Author

**Gopal Hadiya**

GitHub: https://github.com/goaplhadiya006

---

*JobBridge – Making job discovery and recruitment smarter with AI & Machine Learning.*