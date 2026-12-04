import { useState } from "react";
import { Plus } from "lucide-react";
import { AdminPageFrame, DataTable, PageHeader, SelectFilter } from "@/components/AdminBits";
import { BarList, ChartCard, Histogram, LineChart, NoData, ShareBar, StatCard } from "@/components/charts";
import { CardSkeletons } from "@/components/JobCard";
import { ErrorState } from "@/components/StateMessage";
import { useToast } from "@/contexts/ToastContext";
import { useResource } from "@/hooks/useResource";
import { errorMessage } from "@/services/api";
import { analyticsRequest, createSkillRequest } from "@/services/adminService";
import type { SkillCount } from "@/types";

const asBars = (items: SkillCount[]) => items.map((s) => ({ label: s.label, count: s.count, muted: !s.inCatalog }));

export default function AdminAnalytics() {
  const toast = useToast();
  const [days, setDays] = useState("30");
  const { data: a, state, error, reload } = useResource(() => analyticsRequest(Number(days)), [days]);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState<Set<string>>(new Set());

  async function addToCatalog(label: string) {
    setAdding((s) => new Set(s).add(label));
    try {
      await createSkillRequest({ name: label, category: "Other", aliases: [], isActive: true });
      setAdded((s) => new Set(s).add(label));
      toast.success(`${label} added or reactivated in the catalogue (category Other)`);
      reload();
    } catch (e) {
      const message = errorMessage(e);
      // A stale analytics response or a near-simultaneous admin click can race
      // the unique index. Re-fetch so an already-catalogued skill disappears.
      if (message === "Duplicate value for a unique field") {
        setAdded((s) => new Set(s).add(label));
        toast.success(`${label} is already in the catalogue; refreshing the list.`);
        reload();
      } else toast.error(message);
    }
    finally { setAdding((s) => { const next = new Set(s); next.delete(label); return next; }); }
  }

  return (
    <AdminPageFrame>
      <PageHeader title="Analytics" subtitle="Every figure is computed from the database when this page loads.">
        <SelectFilter label="Time range" value={days} onChange={setDays} options={[{ value: "7", label: "Last 7 days" }, { value: "30", label: "Last 30 days" }, { value: "90", label: "Last 90 days" }]} />
      </PageHeader>

      {state === "loading" && !a && <CardSkeletons count={4} />}
      {state === "error" && <ErrorState message={error} onRetry={reload} />}
      {a && (
        <div className={state === "loading" ? "space-y-6 opacity-60" : "space-y-6"} aria-busy={state === "loading"}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Users" value={a.totals.users} hint={`${a.totals.jobSeekers} seekers · ${a.totals.recruiters} recruiters`} />
            <StatCard label="Companies" value={a.totals.companies} />
            <StatCard label="Jobs / internships" value={`${a.totals.jobs} / ${a.totals.internships}`} hint={`${a.totals.openListings} live`} />
            <StatCard label="Applications" value={a.totals.applications} />
          </div>

          <ChartCard title={`Activity over the last ${a.trends.days} days`} subtitle="Per day, UTC">
            <LineChart series={[{ name: "New users", points: a.trends.users }, { name: "Jobs created", points: a.trends.jobs }, { name: "Applications", points: a.trends.applications }]} />
          </ChartCard>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ChartCard title="Application statuses"><ShareBar items={a.distributions.applicationStatuses} /></ChartCard>
            <ChartCard title="Users by role"><ShareBar items={a.distributions.userRoles} /></ChartCard>
            <ChartCard title="Live jobs by category" subtitle="Published, not blocked"><BarList items={a.distributions.jobCategories} /></ChartCard>
            <ChartCard title="Live listings by type"><BarList items={a.distributions.jobTypes.map((t) => ({ ...t, label: t.label.replace("_", " ") }))} /></ChartCard>
          </div>

          <h2 className="pt-2 text-xl font-extrabold">Skills</h2>
          {a.skills.capped && <p role="status" className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">The database is large, so only the newest 20,000 records per collection were read for the skill figures.</p>}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ChartCard title="Most demanded in jobs" subtitle={`Skills listed on ${a.skills.liveJobs} live listing${a.skills.liveJobs === 1 ? "" : "s"}. Amber = not in the skill catalogue`}>
              <BarList items={asBars(a.skills.mostDemandedInJobs)} empty="No live jobs list any skills yet." />
            </ChartCard>
            <ChartCard title="Most common on resumes" subtitle={`Detected in ${a.skills.resumesAnalysed} analysed resume${a.skills.resumesAnalysed === 1 ? "" : "s"}`}>
              <BarList items={asBars(a.skills.mostCommonOnResumes)} empty="No resumes have been analysed yet." />
            </ChartCard>
            <ChartCard title="Most frequently missing: applications" subtitle={`Skills a job asked for that the applicant lacked (${a.skills.applicationsWithGaps} scored application${a.skills.applicationsWithGaps === 1 ? "" : "s"} with gaps)`}>
              <BarList items={asBars(a.skills.mostMissingInApplications)} empty="No scored application has a skill gap yet." />
            </ChartCard>
            <ChartCard title="Most frequently missing: recommendations" subtitle={`Counted once per user, from the latest list of ${a.skills.usersWithRecommendations} user${a.skills.usersWithRecommendations === 1 ? "" : "s"}`}>
              <BarList items={asBars(a.skills.mostMissingInRecommendations)} empty="No recommendation lists have been generated yet." />
            </ChartCard>
          </div>
          <ChartCard title="Used by people but not in the catalogue" subtitle="Add a missing skill with one click, or reactivate it if it already exists but is inactive. New skills use category Other; edit the category in Skills.">
            {a.skills.notInCatalog.length === 0 ? <NoData>Every skill in use is already in the catalogue.</NoData> : (
              <ul className="flex flex-wrap gap-2">
                {a.skills.notInCatalog.map((s) => (
                  <li key={s.label}>
                    <button className="btn-ghost py-1.5" disabled={added.has(s.label) || adding.has(s.label)} onClick={() => addToCatalog(s.label)} aria-label={`Add ${s.label} to the catalogue`}>
                      <Plus className="h-3.5 w-3.5" aria-hidden /> {s.label} <span className="text-ink-soft">({s.count})</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </ChartCard>

          <h2 className="pt-2 text-xl font-extrabold">AI / ML</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard label="AI service" value={a.mlService.status === "up" ? "Running" : "Unavailable"}
              hint={a.mlService.status === "up" ? `v${a.mlService.version ?? "?"} · models: ${a.mlService.models?.join(", ") || "none trained"}` : "These statistics come from stored results, so they still work."} />
            <StatCard label="Average resume score" value={a.ml.resumeScore.average === null ? "—" : `${a.ml.resumeScore.average}/100`} hint={a.ml.resumeScore.analysed ? `${a.ml.resumeScore.analysed} resume${a.ml.resumeScore.analysed === 1 ? "" : "s"} analysed (range ${a.ml.resumeScore.min}–${a.ml.resumeScore.max})` : "no resumes analysed yet"} />
            <StatCard label="Average job match" value={a.ml.matchScore.average === null ? "—" : `${a.ml.matchScore.average}%`} hint={a.ml.matchScore.scoredApplications ? `${a.ml.matchScore.scoredApplications} scored application${a.ml.matchScore.scoredApplications === 1 ? "" : "s"} (range ${a.ml.matchScore.min}–${a.ml.matchScore.max})` : "no scored applications yet"} />
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ChartCard title="Resume score distribution" subtitle="Resumes per score range"><Histogram items={a.ml.resumeScore.distribution} /></ChartCard>
            <ChartCard title="Application match distribution" subtitle="Scored applications per match range (%)"><Histogram items={a.ml.matchScore.distribution} color="#E0A100" /></ChartCard>
            <ChartCard title="Resume categories" subtitle={a.ml.resumeCategories.classified ? `${a.ml.resumeCategories.lowConfidence} of ${a.ml.resumeCategories.classified} predictions were flagged low confidence` : "Predicted by the classifier"}>
              <BarList items={a.ml.resumeCategories.items} empty="No resume has a predicted category yet (the classifier may not be trained)." />
            </ChartCard>
            <ChartCard title="Top recommended jobs" subtitle="Jobs that appear most often in users' latest recommendation lists">
              {a.ml.topRecommendedJobs.length === 0 ? <NoData>No recommendation lists have been generated yet.</NoData> : (
                <DataTable caption="Top recommended jobs" head={["Job", "Users", "Avg match"]}>
                  {a.ml.topRecommendedJobs.map((j) => (
                    <tr key={j.jobId}><td className="px-4 py-2.5"><p className="font-semibold">{j.title}</p><p className="text-xs text-ink-soft">{j.company} · {j.category}</p></td><td className="px-4 py-2.5 tabular-nums">{j.timesRecommended}</td><td className="px-4 py-2.5 tabular-nums">{j.averageMatch}%</td></tr>
                  ))}
                </DataTable>
              )}
            </ChartCard>
          </div>
          <p className="text-xs text-ink-soft">
            Match scores and resume scores describe how the models rated candidates, not how recruiters decided. The resume score is a quality checklist and the classifier was trained on synthetic data, so treat these as indicators. Generated {new Date(a.generatedAt).toLocaleString("en-IN")}.
          </p>
        </div>
      )}
    </AdminPageFrame>
  );
}
