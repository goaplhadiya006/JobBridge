import { lazy, Suspense, useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import ErrorBoundary from "@/components/ErrorBoundary";
import GuestRoute from "@/components/GuestRoute";
import ProtectedRoute from "@/components/ProtectedRoute";
import DashboardLayout from "@/layouts/DashboardLayout";
import PublicLayout from "@/layouts/PublicLayout";
import RecruiterLayout from "@/layouts/RecruiterLayout";
import { useAuth } from "@/contexts/AuthContext";

// Keep route-specific screens out of the startup bundle. Each screen is loaded
// when its route is visited, while shared layouts and route guards stay eager.
const ForgotPassword = lazy(() => import("@/pages/auth/ForgotPassword"));
const Login = lazy(() => import("@/pages/auth/Login"));
const OAuthCallback = lazy(() => import("@/pages/auth/OAuthCallback"));
const Register = lazy(() => import("@/pages/auth/Register"));
const ResetPassword = lazy(() => import("@/pages/auth/ResetPassword"));
const VerifyEmail = lazy(() => import("@/pages/auth/VerifyEmail"));
const CompanyDetail = lazy(() => import("@/pages/companies/CompanyDetail"));
const PublicPortfolio = lazy(() => import("@/pages/portfolio/PublicPortfolio"));
const CompanyList = lazy(() => import("@/pages/companies/CompanyList"));
const JobDetail = lazy(() => import("@/pages/jobs/JobDetail"));
const JobList = lazy(() => import("@/pages/jobs/JobList"));
const CompanyProfile = lazy(() => import("@/pages/recruiter/CompanyProfile"));
const JobFormPage = lazy(() => import("@/pages/recruiter/JobFormPage"));
const MyJobs = lazy(() => import("@/pages/recruiter/MyJobs"));
const RecruiterDashboard = lazy(
  () => import("@/pages/recruiter/RecruiterDashboard"),
);
const Applications = lazy(() => import("@/pages/dashboard/Applications"));
const SavedJobs = lazy(() => import("@/pages/dashboard/SavedJobs"));
const Notifications = lazy(() => import("@/pages/Notifications"));
const ApplicationDetail = lazy(
  () => import("@/pages/recruiter/ApplicationDetail"),
);
const RecruiterInterviews = lazy(() => import("@/pages/recruiter/Interviews"));
const ReceivedApplications = lazy(
  () => import("@/pages/recruiter/ReceivedApplications"),
);
const About = lazy(() => import("@/pages/About"));
const Contact = lazy(() => import("@/pages/Contact"));
const DashboardHome = lazy(() => import("@/pages/dashboard/DashboardHome"));
const Profile = lazy(() => import("@/pages/dashboard/Profile"));
const Recommendations = lazy(() => import("@/pages/dashboard/Recommendations"));
const ResumePage = lazy(() => import("@/pages/dashboard/ResumePage"));
const Settings = lazy(() => import("@/pages/dashboard/Settings"));
const SkillGap = lazy(() => import("@/pages/dashboard/SkillGap"));
const CareerRoadmap = lazy(() => import("@/pages/dashboard/CareerRoadmap"));
const JobAlerts = lazy(() => import("@/pages/dashboard/JobAlerts"));
const UnsubscribeJobAlert = lazy(() => import("@/pages/UnsubscribeJobAlert"));
const Home = lazy(() => import("@/pages/Home"));
const NotFound = lazy(() => import("@/pages/NotFound"));

// The admin area is only needed by admins, so it is loaded on demand and stays out of everyone else's first download.
const AdminLayout = lazy(() => import("@/layouts/AdminLayout"));
const AdminActivity = lazy(() => import("@/pages/admin/AdminActivity"));
const AdminAnalytics = lazy(() => import("@/pages/admin/AdminAnalytics"));
const AdminApplications = lazy(() => import("@/pages/admin/AdminApplications"));
const AdminCompanies = lazy(() => import("@/pages/admin/AdminCompanies"));
const AdminDashboard = lazy(() => import("@/pages/admin/AdminDashboard"));
const AdminJobs = lazy(() => import("@/pages/admin/AdminJobs"));
const AdminMessages = lazy(() => import("@/pages/admin/AdminMessages"));
const ModerationQueue = lazy(() => import("@/pages/admin/ModerationQueue"));
const AdminSettings = lazy(() => import("@/pages/admin/AdminSettings"));
const AdminSkills = lazy(() => import("@/pages/admin/AdminSkills"));
const AdminUsers = lazy(() => import("@/pages/admin/AdminUsers"));
const MockInterview = lazy(() => import("@/pages/dashboard/MockInterview"));
const ResumeBuilder = lazy(() => import("@/pages/dashboard/ResumeBuilder"));
const PortfolioEditor = lazy(() => import("@/pages/dashboard/PortfolioEditor"));

const Loading = () => (
  <div
    role="status"
    aria-live="polite"
    className="mx-auto flex min-h-48 max-w-6xl items-center justify-center px-4 py-16 text-sm text-ink-soft"
  >
    <span className="animate-pulse rounded-full bg-paper px-4 py-2">
      Loading page…
    </span>
  </div>
);

function RouteRobots() {
  const { pathname } = useLocation();
  useEffect(() => {
    const publicPage = [
      "/",
      "/jobs",
      "/internships",
      "/companies",
      "/about",
      "/contact",
    ].includes(pathname);
    // Detail pages begin as noindex while data loads; their page metadata opts them in only when the listing is public.
    const indexable = publicPage;
    const robots = document.head.querySelector<HTMLMetaElement>(
      'meta[name="robots"]',
    );
    if (robots)
      robots.content = indexable ? "index,follow" : "noindex,nofollow";
  }, [pathname]);
  return null;
}

function NotificationsEntry() {
  const { user } = useAuth();
  return user?.role === "job_seeker" ? (
    <Navigate to="/dashboard/notifications" replace />
  ) : (
    <Notifications />
  );
}

export default function AppRoutes() {
  return (
    <ErrorBoundary>
      <Suspense fallback={<Loading />}>
        <RouteRobots />
        <Routes>
          <Route element={<PublicLayout />}>
            <Route index element={<Home />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/about" element={<About />} />
            <Route path="/jobs" element={<JobList />} />
            <Route path="/jobs/:id" element={<JobDetail />} />
            <Route path="/internships" element={<JobList internships />} />
            <Route path="/companies" element={<CompanyList />} />
            <Route path="/companies/:slug" element={<CompanyDetail />} />
            <Route path="/portfolio/:slug" element={<PublicPortfolio />} />
            <Route path="/verify-email" element={<VerifyEmail />} />
            <Route
              path="/unsubscribe-job-alert/:id"
              element={<UnsubscribeJobAlert />}
            />
            <Route element={<GuestRoute />}>
              <Route path="/login" element={<Login />} />
              <Route path="/oauth/callback" element={<OAuthCallback />} />
              <Route path="/register" element={<Register />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route
                path="/reset-password/:token"
                element={<ResetPassword />}
              />
            </Route>
            <Route
              path="/admin/login"
              element={<Navigate to="/login" replace />}
            />

            <Route
              element={
                <ProtectedRoute roles={["job_seeker", "recruiter", "admin"]} />
              }
            >
              <Route path="/notifications" element={<NotificationsEntry />} />
            </Route>
            <Route element={<ProtectedRoute roles={["recruiter"]} />}>
              <Route path="/recruiter" element={<RecruiterLayout />}>
                <Route index element={<Navigate to="dashboard" replace />} />
                <Route path="dashboard" element={<RecruiterDashboard />} />
                <Route path="profile" element={<CompanyProfile />} />
                <Route path="jobs" element={<MyJobs />} />
                <Route path="jobs/create" element={<JobFormPage />} />
                <Route path="jobs/:id/edit" element={<JobFormPage />} />
                <Route path="applications" element={<ReceivedApplications />} />
                <Route path="interviews" element={<RecruiterInterviews />} />
                <Route
                  path="applications/:id"
                  element={<ApplicationDetail />}
                />
                <Route path="*" element={<NotFound />} />
              </Route>
            </Route>
            <Route path="*" element={<NotFound />} />
          </Route>

          <Route element={<ProtectedRoute roles={["admin"]} />}>
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<AdminDashboard />} />
              <Route path="users" element={<AdminUsers />} />
              <Route path="companies" element={<AdminCompanies />} />
              <Route path="moderation" element={<ModerationQueue />} />
              <Route
                path="jobs"
                element={<AdminJobs key="jobs" kind="jobs" />}
              />
              <Route
                path="internships"
                element={<AdminJobs key="internships" kind="internships" />}
              />
              <Route path="applications" element={<AdminApplications />} />
              <Route path="skills" element={<AdminSkills />} />
              <Route path="analytics" element={<AdminAnalytics />} />
              <Route path="activity" element={<AdminActivity />} />
              <Route path="messages" element={<AdminMessages />} />
              <Route path="settings" element={<AdminSettings />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Route>

          <Route element={<PublicLayout />}>
            <Route
              path="/dashboard"
              element={<ProtectedRoute roles={["job_seeker"]} />}
            >
              <Route element={<DashboardLayout />}>
                <Route index element={<DashboardHome />} />
                <Route path="profile" element={<Profile />} />
                <Route path="resume" element={<ResumePage />} />
                <Route path="resume-builder" element={<ResumeBuilder />} />
                <Route path="portfolio" element={<PortfolioEditor />} />
                <Route path="applications" element={<Applications />} />
                <Route path="notifications" element={<Notifications />} />
                <Route path="saved-jobs" element={<SavedJobs />} />
                <Route path="job-alerts" element={<JobAlerts />} />
                <Route path="recommendations" element={<Recommendations />} />
                <Route path="settings" element={<Settings />} />
                <Route path="skill-gap" element={<SkillGap />} />
                <Route path="career-roadmap" element={<CareerRoadmap />} />
                <Route path="mock-interview" element={<MockInterview />} />
              </Route>
            </Route>
          </Route>
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}
