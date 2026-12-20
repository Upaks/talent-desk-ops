import { useState, useEffect, useRef, useCallback, useMemo, type RefCallback } from "react";
import { useParams } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { addDays, format, parseISO, startOfDay, startOfWeek } from "date-fns";
import { CalendarCheck, CalendarX, Clock, Download, Globe, Loader2, SearchX, User, Video } from "lucide-react";
import { usePageScroll } from "@/hooks/use-page-scroll";
import { apiJson, queryClient } from "@/lib/queryClient";
import { useNoReferrer } from "@/lib/use-no-referrer";
import { Turnstile } from "@/components/ui/turnstile";
import { btnOutline, btnPrimary, field, labelCls, hintCls } from "@/components/jobs/jobs-ui";

interface Slot { start: string; end: string }
interface BookingInfo { interviewerName: string | null; company: string; timeZone: string; slotMinutes: number }

const SLUG_RE = /^[A-Za-z0-9_-]{22,128}$/;
const CODE_RE = /^[0-9a-f]{48}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAYS = 14;
const dayKey = (d: Date) => format(d, "yyyy-MM-dd");

/** A calendar file the candidate can open to add the interview to any calendar app. */
function icsFor(info: BookingInfo, slot: Slot, link: string | null) {
  const esc = (t: string) => t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
  const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const who = info.interviewerName ? ` with ${info.interviewerName}` : "";
  const fold = (line: string) => line.length <= 73 ? line : line.match(/.{1,73}/g)!.join("\r\n ");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//HireOS//Interview//EN", "BEGIN:VEVENT",
    `UID:${stamp(slot.start)}-${info.company.replace(/[^A-Za-z0-9]/g, "").slice(0, 24)}@hireos`, `DTSTAMP:${stamp(new Date().toISOString())}`,
    `DTSTART:${stamp(slot.start)}`, `DTEND:${stamp(slot.end)}`, `SUMMARY:${esc(`Interview${who} (${info.company})`)}`, ...(link ? [`LOCATION:${esc(link)}`, `DESCRIPTION:${esc(`Join here: ${link}`)}`] : []), "END:VEVENT", "END:VCALENDAR"].map(fold).join("\r\n") + "\r\n";
}

/** Moves focus to a heading once, when it first appears (a stable callback, so re-renders do not steal focus back). */
const focusOnce: RefCallback<HTMLElement> = (el) => { if (el && !el.dataset.focused) { el.dataset.focused = "1"; el.focus(); } };

function Frame({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="lp-root min-h-screen bg-[var(--lp-paper)] text-[var(--lp-ink)]">
      <main className={`mx-auto w-full ${wide ? "max-w-[1040px]" : "max-w-[560px]"} px-4 pb-16 pt-8 sm:px-6 sm:pt-12`}>{children}</main>
    </div>
  );
}

function Notice({ icon, title, children, action }: { icon: React.ReactNode; title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <Frame>
      <div className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-6 py-10 text-center sm:px-10">
        <div aria-hidden className="mx-auto mb-4 flex h-12 w-12 items-center justify-center text-[var(--lp-muted)]">{icon}</div>
        <h1 ref={focusOnce} tabIndex={-1} className="lp-serif text-[30px] leading-[1.1] outline-none">{title}</h1>
        <div className="mx-auto mt-3 max-w-[44ch] text-[15px] leading-relaxed text-[var(--lp-ink-2)]">{children}</div>
        {action}
      </div>
    </Frame>
  );
}

export default function BookPage() {
  useNoReferrer();
  usePageScroll(); // this page scrolls (the app shell normally does not)
  const { slug: slugParam } = useParams<{ slug: string }>();
  const slug = slugParam && SLUG_RE.test(slugParam) ? slugParam : null;

  // The personal code arrives in the link. Keep it in memory and take it out of the address bar right away.
  // (The code may sit after # in the link, which browsers never send to a server, or after ? in older links.)
  // It is also kept for this tab only (sessionStorage), so a reload does not leave the person with a "link isn't complete" page.
  const [code] = useState<string | null>(() => {
    const codeKey = `hireos-bookcode-${slugParam ?? ""}`;
    const c = new URLSearchParams(window.location.hash.replace(/^#/, "")).get("code") ?? new URLSearchParams(window.location.search).get("code");
    if (window.location.search || window.location.hash) window.history.replaceState(null, "", window.location.pathname);
    if (c && CODE_RE.test(c)) { try { sessionStorage.setItem(codeKey, c); } catch { /* private mode */ } return c; }
    try { const kept = sessionStorage.getItem(codeKey); return kept && CODE_RE.test(kept) ? kept : null; } catch { return null; }
  });
  useEffect(() => { const m = document.createElement("meta"); m.name = "robots"; m.content = "noindex, nofollow"; document.head.appendChild(m); return () => { m.remove(); }; }, []);

  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [email, setEmail] = useState("");
  const [emailTouched, setEmailTouched] = useState(false);
  const doneKey = `hireos-booked-${slug ?? ""}`;
  const [done, setDone] = useState<{ slot: Slot; email: string; meetingLink: string | null } | null>(() => { try { const v = JSON.parse(sessionStorage.getItem(doneKey) ?? "null"); return v?.slot?.start && v?.email ? { slot: v.slot, email: v.email, meetingLink: typeof v.meetingLink === "string" && /^https:\/\//i.test(v.meetingLink) ? v.meetingLink : null } : null; } catch { return null; } });
  const [problem, setProblem] = useState<string | null>(null);
  const [capNonce, setCapNonce] = useState(0);
  const tokenRef = useRef<string | null>(null);
  const [hasToken, setHasToken] = useState(false);
  const onCaptcha = useCallback((t: string) => { tokenRef.current = t; setHasToken(true); }, []);
  const panelRef = useRef<HTMLDivElement>(null);

  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { data: info, isLoading: loadingInfo, error: infoError, refetch: refetchInfo } = useQuery<BookingInfo>({ queryKey: [`/api/public/booking/${slug}`], enabled: !!slug });
  const [range] = useState(() => { const from = new Date(); return { from: from.toISOString(), to: new Date(from.getTime() + DAYS * 86_400_000 - 60_000).toISOString() }; });
  const slotsKey = `/api/public/booking/${slug}/slots?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`;
  const { data: slotData, isLoading: loadingSlots, error: slotsError, refetch: refetchSlots, isFetching: fetchingSlots } = useQuery<{ slots: Slot[] }>({ queryKey: [slotsKey], enabled: !!slug && !!info });

  const byDay = useMemo(() => (slotData?.slots ?? []).reduce<Record<string, Slot[]>>((a, s) => { (a[dayKey(parseISO(s.start))] ||= []).push(s); return a; }, {}), [slotData]);
  const firstFree = useMemo(() => Object.keys(byDay).sort()[0] ?? null, [byDay]);
  // open on the first day that has a free time, and recover if the chosen day lost all its times
  useEffect(() => { if (firstFree && (!day || !byDay[day])) setDay(firstFree); }, [firstFree, day, byDay]);

  // the 14 days as week rows, so the person sees a calendar they already know
  const weeks = useMemo(() => {
    const start = startOfDay(new Date(range.from)), end = addDays(start, DAYS);
    const out: Date[][] = [];
    for (let w = startOfWeek(start, { weekStartsOn: 1 }); w <= end; w = addDays(w, 7)) out.push(Array.from({ length: 7 }, (_, i) => addDays(w, i)));
    return { rows: out, start, end };
  }, [range.from]);
  const monthLabel = weeks.start.getMonth() === weeks.end.getMonth() ? format(weeks.start, "MMMM yyyy") : weeks.start.getFullYear() === weeks.end.getFullYear() ? `${format(weeks.start, "MMMM")} – ${format(weeks.end, "MMMM yyyy")}` : `${format(weeks.start, "MMMM yyyy")} – ${format(weeks.end, "MMMM yyyy")}`;

  useEffect(() => { if (!slot) { tokenRef.current = null; setHasToken(false); } }, [slot]); // the check unmounts with the slot, so its answer is no longer valid
  useEffect(() => { if (slot && slotData && !(byDay[dayKey(parseISO(slot.start))] ?? []).some((s) => s.start === slot.start)) setSlot(null); }, [slotData, byDay, slot]);

  const book = useMutation({
    mutationFn: async () => {
      const captchaToken = tokenRef.current;
      tokenRef.current = null; setHasToken(false); setCapNonce((n) => n + 1); // a security-check answer works once
      if (!captchaToken) throw new Error("Please wait for the security check to finish, then try again.");
      return apiJson<{ meetingLink?: string | null }>("POST", `/api/public/booking/${slug}/book`, { email: email.trim(), start: slot!.start, captchaToken, code });
    },
    onSuccess: (r) => { setProblem(null); const d = { slot: slot!, email: email.trim(), meetingLink: typeof r?.meetingLink === "string" && /^https:\/\//i.test(r.meetingLink) ? r.meetingLink : null }; setDone(d); try { sessionStorage.setItem(doneKey, JSON.stringify(d)); } catch { /* private mode */ }  window.scrollTo({ top: 0 }); },
    onError: (e: Error) => {
      // the time may just have been taken: reload the free times and let the person choose again
      setProblem((e as { status?: number }).status ? e.message : "We couldn't reach the server. Check your connection and try again.");
      queryClient.invalidateQueries({ queryKey: [slotsKey] });
    },
  });

  if (!slug || (!code && !done)) return <Notice icon={<SearchX className="h-10 w-10" />} title="This booking link isn't complete">Open the full link from your invitation email again. If you have already booked, check your email for the confirmation. If it keeps happening, ask the team to send a new invitation.</Notice>;
  if (loadingInfo) return <Frame><div role="status" aria-live="polite" className="flex items-center justify-center gap-3 rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-6 py-16 text-[15px] text-[var(--lp-ink-2)]"><Loader2 aria-hidden className="h-5 w-5 animate-spin" />Opening the booking page…</div></Frame>;
  if (!info) {
    const gone = (infoError as { status?: number } | null)?.status === 404;
    return gone
      ? <Notice icon={<SearchX className="h-10 w-10" />} title="This booking link no longer works">It may have been replaced or switched off. Please ask the team for a new invitation.</Notice>
      : <Notice icon={<CalendarX className="h-10 w-10" />} title="We couldn't load the booking page" action={<button type="button" className={`${btnPrimary} mt-5`} onClick={() => refetchInfo()}>Try again</button>}>This is probably a short connection problem. Please try again.<span className="mt-3 block text-[12px] text-[var(--lp-muted)]">Technical detail: {(infoError as { status?: number } | null)?.status ? `server answered ${(infoError as { status?: number }).status}` : (infoError as Error | null)?.message || "no answer from the server"}</span></Notice>;
  }

  const who = info.interviewerName?.trim() || "the team";
  const emailOk = EMAIL_RE.test(email.trim());
  const showEmailErr = emailTouched && !emailOk;

  if (done) {
    const download = () => {
      const url = URL.createObjectURL(new Blob([icsFor(info, done.slot, done.meetingLink)], { type: "text/calendar;charset=utf-8" }));
      const a = document.createElement("a"); a.href = url; a.download = "interview.ics"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    return (
      <Frame>
        <p className="lp-serif mb-5 text-[22px] text-[var(--lp-ink-2)]">{info.company}</p>
        <div className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)]">
          <div className="border-b border-[var(--lp-line)] px-6 py-8 text-center sm:px-10">
            <CalendarCheck aria-hidden className="mx-auto mb-3 h-11 w-11 text-[var(--lp-green)]" />
            <h1 ref={focusOnce} tabIndex={-1} className="lp-serif text-[34px] leading-[1.1] outline-none">Your interview is booked</h1>
          </div>
          <div className="px-6 py-7 sm:px-10">
            <p className="lp-serif text-[28px] leading-tight">{format(parseISO(done.slot.start), "EEEE, MMMM d")}</p>
            <p className="lp-tab mt-1 text-[18px]">{format(parseISO(done.slot.start), "h:mm a")} – {format(parseISO(done.slot.end), "h:mm a")} <span className="text-[14px] text-[var(--lp-muted)]">{zone}</span></p>
            <dl className="mt-5 grid gap-3 text-[14.5px] text-[var(--lp-ink-2)]">
              <div className="flex gap-3"><User aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-[var(--lp-muted)]" /><dd>With {who}, {info.slotMinutes} minutes</dd></div>
              <div className="flex gap-3"><CalendarCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-[var(--lp-muted)]" /><dd className="min-w-0 break-words">Your booking is recorded under <strong className="font-medium text-[var(--lp-ink)]">{done.email}</strong>. {done.meetingLink ? "A confirmation email with the same link arrives within a minute or two." : "The team will email you the joining details. If nothing arrives within a few minutes, check your spam folder or reply to your invitation."}</dd></div>
            </dl>
            {done.meetingLink && (
              <div className="mt-6 rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-paper)] p-4">
                <p className="flex items-center gap-2 text-[13px] text-[var(--lp-muted)]"><Video aria-hidden className="h-4 w-4" />Where to join</p>
                <p className="mt-1 break-all text-[14px] text-[var(--lp-ink-2)]">{(() => { try { return new URL(done.meetingLink).hostname; } catch { return "Online meeting"; } })()}</p>
                <a href={done.meetingLink} target="_blank" rel="noopener noreferrer" className={`${btnPrimary} mt-3 !h-11`}><Video aria-hidden className="h-4 w-4" />Open the meeting link</a>
                <p className={`${hintCls} mt-2`}>Save this page or the email. Use the link at the time of your interview.</p>
              </div>
            )}
            <button type="button" onClick={download} className={`${btnOutline} !h-11 mt-6 !px-4`}><Download aria-hidden className="h-4 w-4" />Add to my calendar</button>
            <p className={`${hintCls} mt-5`}>Need to change the time? Reply to the email you were sent and the team will help.</p>
          </div>
        </div>
      </Frame>
    );
  }

  const times = day ? byDay[day] ?? [] : [];
  const periods: { label: string; items: Slot[] }[] = [
    { label: "Morning", items: times.filter((s) => parseISO(s.start).getHours() < 12) },
    { label: "Afternoon", items: times.filter((s) => { const h = parseISO(s.start).getHours(); return h >= 12 && h < 17; }) },
    { label: "Evening", items: times.filter((s) => parseISO(s.start).getHours() >= 17) },
  ].filter((p) => p.items.length > 0);
  const noSlots = !loadingSlots && !slotsError && !firstFree;
  const canBook = !!slot && emailOk && hasToken && !book.isPending;

  return (
    <Frame wide>
      <header className="mb-7 max-w-[60ch]">
        <p className="lp-serif text-[22px] text-[var(--lp-ink-2)]">{info.company}</p>
        <h1 className="lp-serif mt-1 text-[38px] leading-[1.05] sm:text-[46px]">Choose a time for your interview</h1>
        <p className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[14.5px] text-[var(--lp-ink-2)]">
          <span className="inline-flex items-center gap-1.5"><User aria-hidden className="h-4 w-4 text-[var(--lp-muted)]" />With {who}</span>
          <span className="inline-flex items-center gap-1.5"><Clock aria-hidden className="h-4 w-4 text-[var(--lp-muted)]" />{info.slotMinutes} minutes</span>
          <span className="inline-flex items-center gap-1.5"><Globe aria-hidden className="h-4 w-4 text-[var(--lp-muted)]" />Times in your time zone ({zone})</span>
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <section aria-label="Pick a day and time" className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)]">
          {loadingSlots ? (
            <div role="status" aria-live="polite" className="flex items-center justify-center gap-3 px-6 py-20 text-[15px] text-[var(--lp-ink-2)]"><Loader2 aria-hidden className="h-5 w-5 animate-spin" />Finding free times…</div>
          ) : slotsError ? (
            <div role="alert" className="px-6 py-14 text-center">
              <p className="text-[15px] text-[var(--lp-ink-2)]">{(slotsError as Error).message || "The free times couldn't be loaded."}</p>
              <button type="button" className={`${btnPrimary} mt-4`} disabled={fetchingSlots} onClick={() => refetchSlots()}>{fetchingSlots && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Try again</button>
            </div>
          ) : noSlots ? (
            <div className="px-6 py-14 text-center">
              <CalendarX aria-hidden className="mx-auto mb-3 h-9 w-9 text-[var(--lp-muted)]" />
              <h2 className="lp-serif text-[24px]">No free times in the next two weeks</h2>
              <p className="mx-auto mt-2 max-w-[42ch] text-[14.5px] text-[var(--lp-ink-2)]">Please reply to your invitation email and the team will find a time with you.</p>
            </div>
          ) : (
            <div className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
              <div className="border-b border-[var(--lp-line)] p-5 sm:p-6 md:border-b-0 md:border-r">
                <h2 className="text-[13px] font-normal text-[var(--lp-muted)]">1. Pick a day</h2>
                <p className="lp-serif mt-1 text-[24px]">{monthLabel}</p>
                <div role="group" aria-label="Days with free times" className="mt-4">
                  <div aria-hidden className="mb-1 grid grid-cols-7 text-center text-[11.5px] text-[var(--lp-muted)]">
                    {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d}>{d}</div>)}
                  </div>
                  {weeks.rows.map((row) => (
                    <div key={dayKey(row[0])} className="grid grid-cols-7 gap-1">
                      {row.map((d) => {
                        const k = dayKey(d), n = byDay[k]?.length ?? 0, inRange = d >= weeks.start && d <= weeks.end, on = day === k;
                        return (
                          <div key={k} className="p-0">
                            {inRange && n > 0 ? (
                              <button type="button" aria-pressed={on} aria-label={`${format(d, "EEEE, MMMM d")}, ${n} free time${n === 1 ? "" : "s"}`}
                                onClick={() => { if (k !== day) { setDay(k); setSlot(null); } setProblem(null); }}
                                className={`lp-focus lp-tab flex h-11 w-full items-center justify-center rounded-[3px] text-[15px] font-medium transition-colors ${on ? "bg-[var(--lp-green)] text-[var(--lp-paper)]" : "bg-[var(--lp-green-soft)] text-[var(--lp-green)] hover:bg-[var(--lp-paper-2)]"}`}>{format(d, "d")}</button>
                            ) : (
                              <div aria-hidden={!inRange} className={`lp-tab flex h-11 w-full items-center justify-center text-[14px] ${inRange ? "text-[var(--lp-muted)] line-through decoration-[var(--lp-line-strong)]" : "text-transparent"}`}>{format(d, "d")}{inRange && <span className="sr-only"> {format(d, "EEEE, MMMM d")}, no free times</span>}</div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
                <p className={`${hintCls} mt-3`}>Green days have free times.</p>
              </div>

              <div className="p-5 sm:p-6">
                <h2 className="text-[13px] font-normal text-[var(--lp-muted)]">2. Pick a time</h2>
                <p className="lp-serif mt-1 text-[24px]">{day ? format(parseISO(day), "EEEE, MMMM d") : "Choose a day first"}</p>
                <p className="sr-only" role="status">{day ? `${times.length} time${times.length === 1 ? "" : "s"} on ${format(parseISO(day), "EEEE, MMMM d")}` : ""}</p>
                <div className="mt-4 space-y-5">
                  {periods.map((p) => (
                    <div key={p.label}>
                      <p className="mb-2 text-[12.5px] text-[var(--lp-muted)]">{p.label}</p>
                      <div className="grid grid-cols-2 gap-2">
                        {p.items.map((s) => {
                          const on = slot?.start === s.start;
                          return <button key={s.start} type="button" aria-pressed={on} onClick={() => { setSlot(s); setProblem(null); setTimeout(() => panelRef.current?.scrollIntoView({ block: "end", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }), 350); }}
                            className={`lp-focus lp-tab h-11 rounded-[3px] border text-[14.5px] font-medium transition-colors ${on ? "border-[var(--lp-green)] bg-[var(--lp-green)] text-[var(--lp-paper)]" : "border-[var(--lp-line-strong)] bg-[var(--lp-card)] text-[var(--lp-ink)] hover:border-[var(--lp-ink)]"}`}>{format(parseISO(s.start), "h:mm a")}</button>;
                        })}
                      </div>
                    </div>
                  ))}
                  {day && periods.length === 0 && <p className="text-[14px] text-[var(--lp-ink-2)]">No times are left on this day. Pick another one.</p>}
                </div>
              </div>
            </div>
          )}
        </section>

        <aside ref={panelRef} aria-label="Confirm your booking" className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] p-5 sm:p-6 lg:sticky lg:top-6">
          <h2 className="text-[13px] font-normal text-[var(--lp-muted)]">3. Confirm</h2>
          {slot ? (
            <div className="mt-2">
              <p className="lp-serif text-[26px] leading-tight">{format(parseISO(slot.start), "EEEE, MMMM d")}</p>
              <p className="lp-tab text-[17px]">{format(parseISO(slot.start), "h:mm a")} – {format(parseISO(slot.end), "h:mm a")}</p>
            </div>
          ) : <p className="mt-2 text-[14.5px] text-[var(--lp-ink-2)]">Choose a day and a time and it will show up here.</p>}

          {problem && <p role="alert" className="mt-4 rounded-[3px] border border-[var(--lp-signal)] px-3 py-2.5 text-[14px] text-[var(--lp-signal)]">{problem}</p>}

          <div className="mt-5">
            <label htmlFor="bk-email" className={labelCls}>Your email address</label>
            <input id="bk-email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => { setEmail(e.target.value); setProblem(null); }} onBlur={() => setEmailTouched(true)}
              aria-invalid={showEmailErr} aria-describedby={showEmailErr ? "bk-email-e" : "bk-email-h"} placeholder="you@example.com" className={field} />
            {showEmailErr ? <p id="bk-email-e" role="alert" className="mt-1.5 text-[13px] text-[var(--lp-signal)]">Enter a valid email address.</p>
              : <p id="bk-email-h" className={`${hintCls} mt-1.5`}>Use the address this invitation was sent to. The calendar invitation goes there.</p>}
          </div>

          {slot && <div className="mt-4 flex justify-center"><Turnstile key={capNonce} onVerify={onCaptcha} onExpire={() => { tokenRef.current = null; setHasToken(false); }} theme="light" /></div>}

          <button type="button" className={`${btnPrimary} mt-5 w-full`} disabled={!canBook} onClick={() => { setEmailTouched(true); if (emailOk) book.mutate(); }}>
            {book.isPending ? <><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Booking…</> : <><CalendarCheck aria-hidden className="h-4 w-4" />Confirm interview</>}
          </button>
          {!slot ? <p className={`${hintCls} mt-2 text-center`}>Choose a time to continue.</p> : !emailOk ? <p className={`${hintCls} mt-2 text-center`}>Enter your email address to continue.</p> : null}
          {slot && emailOk && !hasToken && !book.isPending && <p className={`${hintCls} mt-2 text-center`}>One moment, finishing the security check…</p>}
        </aside>
      </div>
    </Frame>
  );
}
