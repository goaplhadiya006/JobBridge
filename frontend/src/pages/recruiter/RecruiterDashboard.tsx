import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { myCompanyRequest, myJobsRequest } from "@/services/jobService";
import type { Company, Job } from "@/types";

export default function RecruiterDashboard() {
  const { user } = useAuth();
  const [company, setCompany] = useState<Company | null | undefined>(undefined);
  const [jobs, setJobs] = useState<Job[]>([]);

  useEffect(() => {
    myCompanyRequest().then(setCompany).catch(() => setCompany(null));
    myJobsRequest().then(setJobs).catch(() => setJobs([]));
  }, []);

  const count = (s: Job["status"]) => jobs.filter((j) => j.status === s).length;
  const stats = [
    { label: "Published", value: count("published") }, { label: "Drafts", value: count("draft") },
    { label: "Closed", value: count("closed") }, { label: "Internships", value: jobs.filter((j) => j.type === "internship").length },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Welcome, {user?.name.split(" ")[0]}</h1>
        <p className="text-ink-soft">{company ? company.name : "Set up your company to start hiring."}</p>
      </div>
      {company === null && (
        <div className="rounded-lg border border-signal bg-white p-5">
          <p className="font-semibold">You haven't created a company profile yet.</p>
          <Link to="/recruiter/profile" className="btn-primary mt-3">Create company profile</Link>
        </div>
      )}
      <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg border border-line bg-white p-4">
            <dt className="text-sm text-ink-soft">{s.label}</dt><dd className="text-2xl font-extrabold">{s.value}</dd>
          </div>
        ))}
      </dl>
      {company && <Link to="/recruiter/jobs/create" className="btn-primary">Post a job or internship</Link>}
    </div>
  );
}
