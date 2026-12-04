import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { BadgeCheck, Globe, MapPin } from "lucide-react";
import JobCard, { CardSkeletons } from "@/components/JobCard";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { errorMessage } from "@/services/api";
import { getCompanyRequest } from "@/services/jobService";
import type { Company, Job } from "@/types";
import SeoMetadata from "@/components/SeoMetadata";
import SuspiciousReportAction from "@/components/SuspiciousReportAction";

export default function CompanyDetail() {
  const { slug = "" } = useParams();
  const [data, setData] = useState<{ company: Company; jobs: Job[] } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setData(null); setError("");
    getCompanyRequest(slug).then(setData).catch((e) => setError(errorMessage(e)));
  }, [slug]);

  if (error) return <div className="mx-auto max-w-3xl px-4 py-12"><ErrorState message={error} /><Link to="/companies" className="btn-ghost mt-4">All companies</Link></div>;
  if (!data) return <div className="mx-auto max-w-3xl px-4 py-12"><CardSkeletons count={2} /></div>;
  const { company, jobs } = data;
  const safeSite = company.website && /^https?:\/\//i.test(company.website) ? company.website : null;
  const pageDescription = `${company.name}${company.industry ? `, ${company.industry}` : ""}${company.location ? ` in ${company.location}` : ""}. Browse open roles on JobBridge.`;

  return (
    <>
      <SeoMetadata title={`${company.name} Jobs | JobBridge`} description={pageDescription.slice(0, 160)} />
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="rounded-lg border border-line bg-white p-6">
        <div className="flex flex-wrap items-center gap-2"><h1 className="text-3xl font-extrabold">{company.name}</h1>{company.isVerified && <span className="inline-flex items-center gap-1 rounded-full bg-bridge-tint px-2.5 py-1 text-xs font-semibold text-bridge-dark"><BadgeCheck className="h-4 w-4" aria-hidden />Verified company</span>}</div>
        <p className="mt-1 text-ink-soft">{[company.industry, company.size && `${company.size} employees`].filter(Boolean).join(" · ")}</p>
        <div className="mt-3 flex flex-wrap gap-4 text-sm">
          {company.location && <span className="flex items-center gap-1"><MapPin className="h-4 w-4" aria-hidden />{company.location}</span>}
          {safeSite && <a href={safeSite} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-bridge hover:underline"><Globe className="h-4 w-4" aria-hidden />Website</a>}
        </div>
        {company.description && <p className="mt-4 whitespace-pre-line text-sm leading-relaxed">{company.description}</p>}
      </div>
      <div className="mt-4"><SuspiciousReportAction targetType="company" targetId={company._id} /></div>
      <h2 className="mb-3 mt-8 text-xl font-bold">Open roles ({jobs.length})</h2>
      {jobs.length === 0 ? <EmptyState title="No open roles right now" /> : <div className="space-y-4">{jobs.map((j) => <JobCard key={j._id} job={{ ...j, company }} />)}</div>}
    </div>
    </>
  );
}
