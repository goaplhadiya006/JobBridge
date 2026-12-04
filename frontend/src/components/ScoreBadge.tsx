import { scoreText } from "@/utils/match";

/** Small "87% match" pill for lists. Renders nothing when the application has no score. */
export default function ScoreBadge({ score }: { score?: number }) {
  if (score === undefined) return null;
  return (
    <span
      className={`rounded-full bg-paper dark:bg-slate-800 border border-line/60 dark:border-slate-700/80 px-2.5 py-1 text-xs font-bold ${scoreText(score)}`}
      title="AI match score"
    >
      {score}% match
    </span>
  );
}
