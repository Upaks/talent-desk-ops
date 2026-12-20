import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { apiJson } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { btnPrimary, hintCls, labelCls } from "@/components/jobs/jobs-ui";
import { errText } from "./use-integrations";

interface Availability { daysOfWeek: number[]; startTime: string; endTime: string; timeZone: string; slotDuration: number; meetingLink?: string | null }
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const TIMES = Array.from({ length: 96 }, (_, k) => `${String(Math.floor(k / 4)).padStart(2, "0")}:${["00", "15", "30", "45"][k % 4]}`);
const sel = "lp-focus h-10 w-full rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-2 text-[14px] text-[var(--lp-ink)]";

/** When candidates can book you through your booking link. Same endpoint and rules as before. */
export default function AvailabilityEditor({ id }: { id: string }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data, isError } = useQuery<Availability>({ queryKey: [`/api/calendar/${id}/availability`] });
  const [a, setA] = useState<Availability | null>(null);
  useEffect(() => { if (data) setA(data); }, [data]);
  const save = useMutation({
    mutationFn: async () => { const body = { ...a!, meetingLink: a?.meetingLink?.trim() ? a.meetingLink.trim() : null }; await apiJson("PUT", `/api/calendar/${id}/availability`, body); return body; },
    onSuccess: (saved) => { setA(saved); qc.setQueryData([`/api/calendar/${id}/availability`], saved); toast({ title: "Working hours saved" }); },
    onError: (e) => toast({ title: "Could not save", description: errText(e), variant: "destructive" }),
  });
  if (isError) return <p className="text-[13px] text-[var(--lp-signal)]">Working hours could not be loaded. Close this panel and open it again.</p>;
  if (!a) return <Loader2 aria-label="Loading" className="h-4 w-4 animate-spin text-[var(--lp-muted)]" />;
  const link = a.meetingLink?.trim() ?? "";
  const linkOk = !link || (/^https:\/\/[^\s<>"\\\x00-\x1f\x7f]+$/i.test(link) && link.length <= 480 && (() => { try { const u = new URL(link); return !u.username && !u.password; } catch { return false; } })());
  const bad = a.daysOfWeek.length === 0 ? "Pick at least one day." : a.startTime >= a.endTime ? "The end time must be after the start time." : !linkOk ? "The meeting link must start with https://, have no spaces and no user name or password." : "";
  return (
    <div>
      <p className={labelCls}>Days candidates can book</p>
      <div role="group" aria-label="Days candidates can book" className="flex flex-wrap gap-1.5">
        {DAYS.map((d, n) => {
          const on = a.daysOfWeek.includes(n);
          return (
            <button key={d} type="button" aria-pressed={on} onClick={() => setA({ ...a, daysOfWeek: on ? a.daysOfWeek.filter((x) => x !== n) : [...a.daysOfWeek, n].sort() })}
              className={`lp-focus h-9 min-w-[3rem] rounded-[3px] border px-3 text-[13px] font-medium transition-colors ${on ? "border-[var(--lp-green)] bg-[var(--lp-green)] text-[var(--lp-paper)]" : "border-[var(--lp-line-strong)] bg-[var(--lp-card)] text-[var(--lp-ink-2)] hover:border-[var(--lp-ink)]"}`}>{d}</button>
          );
        })}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div><label htmlFor="av-from" className={labelCls}>From</label><select id="av-from" className={sel} value={a.startTime} onChange={(e) => setA({ ...a, startTime: e.target.value })}>{TIMES.map((t) => <option key={t}>{t}</option>)}</select></div>
        <div><label htmlFor="av-to" className={labelCls}>To</label><select id="av-to" className={sel} value={a.endTime} onChange={(e) => setA({ ...a, endTime: e.target.value })}>{TIMES.map((t) => <option key={t}>{t}</option>)}</select></div>
        <div><label htmlFor="av-len" className={labelCls}>Interview length</label><select id="av-len" className={sel} value={String(a.slotDuration)} onChange={(e) => setA({ ...a, slotDuration: Number(e.target.value) })}>{[15, 30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m} minutes</option>)}</select></div>
        <div><label htmlFor="av-tz" className={labelCls}>Time zone</label><input id="av-tz" className={`${sel} px-3`} value={a.timeZone} onChange={(e) => setA({ ...a, timeZone: e.target.value })} /></div>
      </div>
      <div className="mt-4">
        <label htmlFor="av-link" className={labelCls}>Meeting link (optional)</label>
        <input id="av-link" type="url" inputMode="url" autoComplete="off" placeholder="https://" value={a.meetingLink ?? ""} onChange={(e) => setA({ ...a, meetingLink: e.target.value })} aria-invalid={!linkOk} aria-describedby="av-link-h" className={`${sel} px-3`} />
        <p id="av-link-h" className={hintCls}>Your own Zoom, Teams or Meet room. Leave it empty and HireOS adds a new Google Meet link to every interview a candidate books.</p>
      </div>
      {bad && <p role="alert" className={`${hintCls} !text-[var(--lp-signal)]`}>{bad}</p>}
      <button type="button" onClick={() => save.mutate()} disabled={save.isPending || !!bad} className={`${btnPrimary} mt-4`}>{save.isPending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Save working hours</button>
    </div>
  );
}
