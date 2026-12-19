import { formatDistanceToNow } from "date-fns";

export interface ActivityItem { id: string; text: string; at: string }

export default function ActivityFeed({ activities }: { activities: ActivityItem[] }) {
  if (!activities || activities.length === 0) {
    return <p className="py-6 text-[14px] leading-relaxed text-[var(--lp-muted)]">Nothing has happened yet. Activity shows up here as your team works.</p>;
  }
  return (
    <ul>
      {activities.map((a) => (
        <li key={a.id} className="border-b border-[var(--lp-line)] py-3 last:border-b-0">
          <p className="text-[14px] leading-snug text-[var(--lp-ink-2)]">{a.text}</p>
          <p className="lp-mono mt-1 text-[12px] text-[var(--lp-muted)]">{formatDistanceToNow(new Date(a.at), { addSuffix: true })}</p>
        </li>
      ))}
    </ul>
  );
}
