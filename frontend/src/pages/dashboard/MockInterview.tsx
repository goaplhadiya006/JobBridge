import { FormEvent, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2, MessageSquareText, Sparkles } from "lucide-react";
import {
  createMockInterviewRequest,
  getMockInterviewRequest,
  listMockInterviewsRequest,
  submitMockInterviewAnswerRequest,
  type InterviewDifficulty,
  type InterviewExperience,
  type InterviewType,
  type MockInterviewSession,
  type MockInterviewHistoryItem,
  type RubricKey,
} from "@/services/mockInterviewService";

const RUBRIC: { key: RubricKey; title: string; meaning: string }[] = [
  { key: "relevance", title: "Relevance", meaning: "Does the answer address the question?" },
  { key: "completeness", title: "Completeness", meaning: "Does it cover the key parts with enough detail?" },
  { key: "clarity", title: "Clarity", meaning: "Is it understandable and appropriately concise?" },
  { key: "structure", title: "Structure", meaning: "Does it follow a logical sequence?" },
];
const dateLabel = (value: string) => new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" });
const label = (value: string) => value === "hr" ? "HR" : value.charAt(0).toUpperCase() + value.slice(1);

export default function MockInterview() {
  const [history, setHistory] = useState<MockInterviewHistoryItem[]>([]);
  const [session, setSession] = useState<MockInterviewSession | null>(null);
  const [roleTitle, setRoleTitle] = useState("");
  const [experienceLevel, setExperienceLevel] = useState<InterviewExperience>("fresher");
  const [interviewType, setInterviewType] = useState<InterviewType>("technical");
  const [difficulty, setDifficulty] = useState<InterviewDifficulty>("medium");
  const [answer, setAnswer] = useState("");
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function refreshHistory() {
    try { setHistory(await listMockInterviewsRequest()); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load interview history."); }
    finally { setLoadingHistory(false); }
  }

  useEffect(() => { void refreshHistory(); }, []);

  const activeQuestion = session?.questions.find((question) => !question.evaluation);
  const comparablePrevious = useMemo(() => {
    if (!session || session.status !== "completed" || session.scoreSummary.averageScore === null) return null;
    return history.find((item) => item._id !== session._id && item.status === "completed" && item.scoreSummary.averageScore !== null &&
      new Date(item.createdAt) < new Date(session.createdAt) && item.roleTitle.trim().toLowerCase() === session.roleTitle.trim().toLowerCase() &&
      item.experienceLevel === session.experienceLevel && item.interviewType === session.interviewType && item.difficulty === session.difficulty) ?? null;
  }, [history, session]);

  async function startInterview(event: FormEvent) {
    event.preventDefault();
    setStarting(true);
    setError("");
    setSession(null);
    setAnswer("");
    try {
      const created = await createMockInterviewRequest({ roleTitle, experienceLevel, interviewType, difficulty });
      setSession(created);
      await refreshHistory();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to start a mock interview.");
    } finally { setStarting(false); }
  }

  async function openSession(id: string) {
    setError("");
    setAnswer("");
    try { setSession(await getMockInterviewRequest(id)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to open this interview."); }
  }

  async function submitAnswer(event: FormEvent) {
    event.preventDefault();
    if (!session || !activeQuestion) return;
    setSubmitting(true);
    setError("");
    try {
      const updated = await submitMockInterviewAnswerRequest(session._id, { questionId: activeQuestion._id, answer });
      setSession(updated);
      setAnswer("");
      if (updated.status === "completed") await refreshHistory();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to evaluate this answer. Please try again.");
    } finally { setSubmitting(false); }
  }

  return (
    <div className="candidate-tool candidate-tool--interview">
      <header className="candidate-tool__heading interview-heading">
        <div className="flex items-center gap-2">
          <MessageSquareText className="h-6 w-6 text-bridge" aria-hidden />
          <h1 className="text-2xl font-extrabold">AI Mock Interview</h1>
        </div>
        <p className="mt-2 max-w-3xl text-sm text-ink-soft">Practice with role-focused questions and feedback on relevance, completeness, clarity, and structure. This is practice guidance only: it does not assess personality or honesty and is not a hiring decision.</p>
      </header>

      {error && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800">{error}</p>}

      <section className="interview-setup rounded-lg border border-line bg-white p-5" aria-labelledby="setup-heading">
        <div className="interview-section-heading"><span className="interview-section-icon"><Sparkles size={17} aria-hidden /></span><div><h2 id="setup-heading" className="text-lg font-bold">Set up a practice session</h2><p>Choose a role and practice format to get started.</p></div></div>
        <div className="interview-features" aria-label="Session details"><span>Text-based practice</span><span>Private session history</span><span>Question-by-question feedback</span></div>
        <form className="interview-setup-form mt-4 grid gap-4 sm:grid-cols-2" onSubmit={startInterview}>
          <label className="sm:col-span-2">
            <span className="mb-1 block text-sm font-semibold">Job title</span>
            <input className="input w-full" value={roleTitle} onChange={(event) => setRoleTitle(event.target.value)} minLength={2} maxLength={120} required placeholder="e.g. Data Analyst" />
          </label>
          <label>
            <span className="mb-1 block text-sm font-semibold">Experience level</span>
            <select className="input w-full" value={experienceLevel} onChange={(event) => setExperienceLevel(event.target.value as InterviewExperience)}>
              {(["fresher", "junior", "mid", "senior"] as const).map((level) => <option key={level} value={level}>{label(level)}</option>)}
            </select>
          </label>
          <label>
            <span className="mb-1 block text-sm font-semibold">Interview type</span>
            <select className="input w-full" value={interviewType} onChange={(event) => setInterviewType(event.target.value as InterviewType)}>
              <option value="hr">HR</option><option value="technical">Technical</option><option value="behavioral">Behavioral</option>
            </select>
          </label>
          <label>
            <span className="mb-1 block text-sm font-semibold">Difficulty</span>
            <select className="input w-full" value={difficulty} onChange={(event) => setDifficulty(event.target.value as InterviewDifficulty)}>
              <option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
            </select>
          </label>
          <div className="flex items-end">
            <button className="btn-primary w-full" type="submit" disabled={starting || !roleTitle.trim()}>
              {starting ? <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Generating questions…</span> : <span className="inline-flex items-center gap-2"><Sparkles className="h-4 w-4" aria-hidden />Start interview</span>}
            </button>
          </div>
        </form>
      </section>

      {session && <InterviewSessionCard session={session} activeQuestion={activeQuestion} answer={answer} setAnswer={setAnswer} submitting={submitting} onSubmit={submitAnswer} onBack={() => setSession(null)} previous={comparablePrevious} />}

      <section className="interview-history space-y-3" aria-labelledby="history-heading">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div><h2 id="history-heading" className="text-lg font-bold">Your practice history</h2><p className="text-sm text-ink-soft">Open an unfinished session to continue or review completed feedback.</p></div>
          {session && <button type="button" className="btn-ghost" onClick={() => setSession(null)}><ArrowLeft className="h-4 w-4" aria-hidden /> New session</button>}
        </div>
        {loadingHistory ? <p role="status" className="rounded-lg border border-line bg-white p-4 text-sm text-ink-soft">Loading your interview history…</p> : history.length === 0 ? (
          <p className="rounded-lg border border-line bg-white p-5 text-sm text-ink-soft">No sessions yet. Create one above to begin practicing.</p>
        ) : <div className="grid gap-3 sm:grid-cols-2">{history.map((item) => (
          <article key={item._id} className="interview-history-card rounded-lg border border-line bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div><h3 className="font-bold">{item.roleTitle}</h3><p className="interview-history-meta text-sm text-ink-soft">{label(item.interviewType)} · {label(item.difficulty)} · {label(item.experienceLevel)}</p><p className="mt-1 text-xs text-ink-soft">{dateLabel(item.createdAt)} · {item.scoreSummary.answeredCount}/{item.scoreSummary.questionCount} answered</p></div>
              <span className={`interview-status ${item.status}`}>{item.status === "completed" ? "Completed" : "In progress"}</span>
              {item.scoreSummary.averageScore !== null && <p className="shrink-0 text-right font-bold">{item.scoreSummary.averageScore}<span className="text-sm font-normal text-ink-soft"> / 5</span></p>}
            </div>
            <button type="button" className="btn-ghost mt-3 w-full justify-center" onClick={() => void openSession(item._id)}>{item.status === "completed" ? "Review feedback" : "Continue session"}<ArrowRight className="h-4 w-4" aria-hidden /></button>
          </article>
        ))}</div>}
      </section>
    </div>
  );
}

function InterviewSessionCard({ session, activeQuestion, answer, setAnswer, submitting, onSubmit, onBack, previous }: {
  session: MockInterviewSession;
  activeQuestion?: MockInterviewSession["questions"][number];
  answer: string;
  setAnswer: (value: string) => void;
  submitting: boolean;
  onSubmit: (event: FormEvent) => void;
  onBack: () => void;
  previous: MockInterviewHistoryItem | null;
}) {
  const summary = session.scoreSummary;
  const delta = previous?.scoreSummary.averageScore !== null && previous?.scoreSummary.averageScore !== undefined && summary.averageScore !== null
    ? Math.round((summary.averageScore - previous.scoreSummary.averageScore) * 10) / 10
    : null;
  return (
    <section className="interview-session space-y-4 rounded-lg border border-bridge/30 bg-white p-5" aria-labelledby="session-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="text-xs font-semibold uppercase tracking-wide text-bridge">{session.status === "completed" ? "Session complete" : "In progress"}</p><h2 id="session-heading" className="mt-1 text-xl font-bold">{session.roleTitle} · {label(session.interviewType)}</h2><p className="text-sm text-ink-soft">{label(session.experienceLevel)} level · {label(session.difficulty)} difficulty · {summary.answeredCount} of {summary.questionCount} answered</p></div>
        <button type="button" className="btn-ghost" onClick={onBack}><ArrowLeft className="h-4 w-4" aria-hidden /> History</button>
      </div>

      {summary.averageScore !== null && <div className="grid gap-3 rounded-lg bg-paper p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div><p className="text-xs text-ink-soft">Practice average</p><p className="text-xl font-extrabold">{summary.averageScore}<span className="text-sm font-medium"> / 5</span></p></div>
        {RUBRIC.map(({ key, title }) => <div key={key}><p className="text-xs text-ink-soft">{title}</p><p className="font-bold">{summary.rubricAverages[key] ?? "—"}<span className="text-xs font-normal"> / 5</span></p></div>)}
      </div>}
      {delta !== null && previous && <p role="status" className="rounded border border-line px-3 py-2 text-sm">Compared with your previous completed {label(session.interviewType)} session for {session.roleTitle} at the same experience level and difficulty: {delta > 0 ? `+${delta}` : delta} points on the 5-point practice average. AI ratings can vary, so use this as a guide rather than a calibrated progress measure.</p>}

      {activeQuestion && <form onSubmit={onSubmit} className="rounded-lg border border-line p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">Question {summary.answeredCount + 1} of {summary.questionCount} · {activeQuestion.focus}</p>
        <h3 className="mt-2 text-lg font-bold">{activeQuestion.prompt}</h3>
        <label className="mt-4 block"><span className="mb-1 block text-sm font-semibold">Your text answer</span><textarea className="input min-h-36 w-full" value={answer} onChange={(event) => setAnswer(event.target.value)} minLength={10} maxLength={4000} required placeholder="Write your answer as you would say it in an interview…" /></label>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-ink-soft">At least 10 characters. Your answer is saved to this private session.</p><button type="submit" className="btn-primary" disabled={submitting || answer.trim().length < 10}>{submitting ? <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Evaluating answer…</span> : "Submit answer"}</button></div>
      </form>}

      {session.questions.filter((question) => question.evaluation).map((question, index) => {
        const feedback = question.evaluation!;
        return <article key={question._id} className="space-y-3 rounded-lg border border-line p-4">
          <div><p className="text-xs font-semibold text-ink-soft">Answered question {index + 1} · {question.focus}</p><h3 className="mt-1 font-bold">{question.prompt}</h3></div>
          <div className="rounded bg-paper p-3"><p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">Your answer</p><p className="mt-1 whitespace-pre-wrap text-sm">{question.answer}</p></div>
          <div className="grid gap-2 sm:grid-cols-2">{RUBRIC.map(({ key, title, meaning }) => <div key={key} className="rounded border border-line p-3"><div className="flex items-center justify-between gap-2"><h4 className="text-sm font-semibold">{title}</h4><span className="text-sm font-bold">{feedback.rubric[key].score}/5</span></div><p className="mt-1 text-xs text-ink-soft">{meaning}</p><p className="mt-1 text-sm">{feedback.rubric[key].rationale}</p></div>)}</div>
          <div className="grid gap-4 sm:grid-cols-2"><div><h4 className="flex items-center gap-1 text-sm font-bold"><CheckCircle2 className="h-4 w-4 text-bridge" aria-hidden />Strengths</h4><ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{feedback.strengths.map((item) => <li key={item}>{item}</li>)}</ul></div><div><h4 className="text-sm font-bold">Improvement points</h4><ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{feedback.improvementPoints.map((item) => <li key={item}>{item}</li>)}</ul></div></div>
          <details className="rounded border border-line px-3 py-2"><summary className="cursor-pointer text-sm font-semibold">Example answer (illustrative only)</summary><p className="mt-2 text-xs text-ink-soft">Use this as a structure example. Replace placeholders with your own real experience; do not present sample details as your own.</p><p className="mt-2 whitespace-pre-wrap text-sm">{feedback.exampleAnswer}</p></details>
        </article>;
      })}
      {session.status === "completed" && <p className="rounded-lg bg-bridge-tint p-4 text-sm font-semibold text-bridge-dark">You completed this practice set. Review the rubric feedback above and choose another session when ready.</p>}
      <p className="text-xs text-ink-soft">Rating guide: 1 = not yet demonstrated · 2 = limited · 3 = adequate · 4 = strong · 5 = very clear and complete. Feedback concerns the written answer only; it is not a reliable assessment of personality or honesty.</p>
    </section>
  );
}
