import { useEffect, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useParams, useLocation } from "wouter";
import { format, formatDistanceToNowStrict } from "date-fns";
import { ArrowLeft, ExternalLink, Loader2, Pencil, Play, UserRound, Video } from "lucide-react";
import AppShell from "@/components/layout/app-shell";
import { Input } from "@/components/ui/input";
import EvaluationForm, { CRITERIA } from "@/components/interview/evaluation-form";
import RescheduleDialog from "@/components/interview/reschedule-dialog";
import ChangeInterviewerDialog from "@/components/interview/change-interviewer-dialog";
import CandidateDetailDialog from "@/components/candidates/candidate-detail-dialog";
import { Avatar } from "@/components/candidates/candidate-ui";
import { StatusMark, TypeMark } from "@/components/interviews/interview-ui";
import type { Candidate, Evaluation, Interview } from "@/types";
import { useToast } from "@/hooks/use-toast";
import { apiJson, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { canEditCandidates, canDecideCandidates } from "@/lib/candidate-status";
import { isOpen, needsCloseout } from "@/lib/interview-rules";
import { btnOutline, btnPrimary, btnQuiet, field, hintCls, labelCls } from "@/components/jobs/jobs-ui";
import "@/components/candidates/candidate-ui";

const UUID = /^[0-9a-f-]{36}$/i;
const httpsOnly = (u?: string | null) => (u && /^https:\/\//i.test(u) ? u : null);
const RATING_TONE: Record<string, string> = { "Strong Hire": "text-[var(--lp-green)]", Hire: "text-[var(--lp-green)]", Neutral: "text-[var(--lp-ink-2)]", "Do Not Hire": "text-[var(--lp-signal)]", "Strong Do Not Hire": "text-[var(--lp-signal)]" };

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="grid grid-cols-[7rem_1fr] gap-3 border-b border-[var(--lp-line)] py-2.5 text-[14px] last:border-b-0"><dt className="text-[var(--lp-muted)]">{label}</dt><dd className="min-w-0 text-[var(--lp-ink)]">{children}</dd></div>;
}

export default function InterviewGrading() {
  const params = useParams<{ id: string }>();
  const id = params?.id && UUID.test(params.id) ? params.id : null;
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const [url, setUrl] = useState("");
  const [showCandidate, setShowCandidate] = useState(false);
  const [moving, setMoving] = useState(false);
  const [reassigning, setReassigning] = useState(false);

  const { data: interview, isLoading } = useQuery<Interview>({ queryKey: [`/api/interviews/${id}`], enabled: !!id, staleTime: 0 });
  const { data: candidate } = useQuery<Candidate>({ queryKey: [`/api/candidates/${interview?.candidateId}`], enabled: !!interview?.candidateId });
  const canEvaluateEarly = !!interview && (interview.interviewerId === user?.id || canDecideCandidates(user?.role));
  // 404 simply means "you have not evaluated this interview yet"
  const { data: mine, isLoading: loadingMine } = useQuery<Evaluation>({ queryKey: [`/api/interviews/${id}/evaluation`], enabled: !!id && !!canEvaluateEarly, staleTime: 0 });
  const { data: all } = useQuery<{ submitted: boolean; items: Evaluation[] }>({ queryKey: [`/api/interviews/${id}/evaluations`], enabled: !!id, staleTime: 0 });

  useEffect(() => { if (!editing) setUrl(interview?.videoUrl ?? ""); }, [interview?.videoUrl, editing]);

  const saveUrl = useMutation({
    mutationFn: () => {
      const v = url.trim();
      if (v && !httpsOnly(v)) throw new Error("The link must start with https://");
      return apiJson("PATCH", `/api/interviews/${id}`, { videoUrl: v || null });
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/interviews/${id}`] }); toast({ title: "Link saved" }); setEditing(false); },
    onError: (e: Error) => toast({ title: "Could not save the link", description: e.message, variant: "destructive" }),
  });

  const link = httpsOnly(interview?.videoUrl);
  // the database lets only the assigned interviewer (or a director and above) evaluate; schedulers may also edit the link
  const decide = canDecideCandidates(user?.role);
  const canEvaluate = !!interview && (interview.interviewerId === user?.id || decide);
  const canEditLink = canEvaluate || canEditCandidates(user?.role);
  const canMove = canEditCandidates(user?.role) && !!interview && isOpen(interview);
  const when = interview?.scheduledAt ? new Date(interview.scheduledAt) : null;
  const done = interview?.status === "completed";
  const name = interview?.candidateName ?? candidate?.name ?? "Candidate";

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-[1180px] px-4 pb-16 pt-5 sm:px-6 lg:px-8">
        <button type="button" onClick={() => navigate("/interviews")} className="lp-focus lp-link mb-4 inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--lp-green)]"><ArrowLeft aria-hidden className="h-4 w-4" />All interviews</button>

        {isLoading || loadingMine ? <div className="flex justify-center py-16"><Loader2 aria-label="Loading" className="h-6 w-6 animate-spin text-[var(--lp-muted)]" /></div>
          : !id || !interview ? <p role="alert" className="py-14 text-center text-[var(--lp-signal)]">This interview could not be found. Check the link and try again.</p> : (
          <>
            <header className="mb-8 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
              <div className="flex min-w-0 items-center gap-4">
                <Avatar name={name} size={52} />
                <div className="min-w-0">
                  <h1 className="lp-serif truncate text-[34px] font-normal leading-[1.05] text-[var(--lp-ink)]">{name}</h1>
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[var(--lp-muted)]">
                    <StatusMark status={interview.status} overdue={needsCloseout(interview)} /><TypeMark type={interview.type} />
                    <span>{candidate?.job?.title ?? "No job attached"}</span>
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={btnOutline} onClick={() => setShowCandidate(true)}><UserRound aria-hidden className="h-4 w-4" />View candidate</button>
                {canMove && <button type="button" className={btnOutline} onClick={() => setMoving(true)}>Reschedule</button>}
                {isOpen(interview) && link && <a href={link} target="_blank" rel="noopener noreferrer" className={btnPrimary}><Video aria-hidden className="h-4 w-4" />Join the call</a>}
              </div>
            </header>

            <div className="grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_340px]">
              <div className="flex min-w-0 flex-col gap-10 lg:order-1">
                <section aria-labelledby="iv-eval">
                  <h2 id="iv-eval" className="lp-serif mb-4 text-[26px] leading-none text-[var(--lp-ink)]">{mine ? "Your evaluation" : "Evaluate this interview"}</h2>
                  {interview.status === "cancelled" ? <p className="text-[14px] text-[var(--lp-muted)]">This interview was cancelled and cannot be evaluated.</p>
                    : !canEvaluate ? <p className="text-[14px] leading-relaxed text-[var(--lp-muted)]">Only the assigned interviewer or a director can evaluate this interview.</p>
                    : <EvaluationForm interview={{ ...interview, candidateName: name }} existingEvaluation={mine ?? null} onComplete={() => navigate("/interviews")} />}
                </section>

                <section aria-labelledby="iv-fb" className={!isOpen(interview) && (all?.items.length ?? 0) > 0 ? "order-first" : ""}>
                  <h2 id="iv-fb" className="lp-serif mb-4 text-[26px] leading-none text-[var(--lp-ink)]">Feedback{all && all.items.length > 0 && <span className="lp-tab ml-3 text-[16px] text-[var(--lp-muted)]">{all.items.length}</span>}</h2>
                  {!all ? <Loader2 aria-label="Loading feedback" className="h-5 w-5 animate-spin text-[var(--lp-muted)]" />
                    : all.items.length === 0 ? (
                      <p className="text-[14px] leading-relaxed text-[var(--lp-muted)]">
                        {!all.submitted && !decide ? (canEvaluate ? "Colleagues’ feedback appears here after you submit your own." : "Feedback is visible to the interviewer and to directors.") : done || needsCloseout(interview) ? "No feedback has been submitted yet." : "Feedback can be submitted once the interview has taken place."}
                      </p>
                    ) : (
                      <ul className="space-y-3">
                        {all.items.map((e) => (
                          <li key={e.id} className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-4 py-4">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <p className="text-[15px] font-medium text-[var(--lp-ink)]">{e.evaluatorName ?? "Former member"}{e.evaluatorId === user?.id && <span className="ml-2 text-[13px] font-normal text-[var(--lp-muted)]">you</span>}</p>
                              <p className={`text-[14px] font-medium ${RATING_TONE[e.overallRating] ?? ""}`}>{e.overallRating}</p>
                            </div>
                            <p className="mt-0.5 text-[12px] text-[var(--lp-muted)]">{format(new Date(e.createdAt), "d MMM yyyy, HH:mm")}</p>
                            {CRITERIA.some((c) => e.scores?.[c.key]) && (
                              <dl className="mt-3 grid gap-x-8 gap-y-1.5 sm:grid-cols-2">
                                {CRITERIA.filter((c) => e.scores?.[c.key]).map((c) => (
                                  <div key={c.key} className="flex items-center justify-between gap-3 text-[14px]">
                                    <dt className="text-[var(--lp-ink-2)]">{c.label}</dt>
                                    <dd className="flex items-center gap-2"><span aria-hidden className="flex gap-0.5">{[1, 2, 3, 4, 5].map((n) => <span key={n} className={`h-[6px] w-4 rounded-[1px] ${n <= e.scores[c.key]!.score ? "bg-[var(--lp-green)]" : "bg-[rgba(22,20,15,0.1)]"}`} />)}</span><span className="lp-tab w-8 text-right">{e.scores[c.key]!.score}/5</span></dd>
                                  </div>
                                ))}
                              </dl>
                            )}
                            {CRITERIA.filter((c) => e.scores?.[c.key]?.comment).map((c) => <p key={c.key} className="mt-2 text-[14px] leading-relaxed text-[var(--lp-ink-2)]"><span className="text-[var(--lp-muted)]">{c.label}: </span>{e.scores[c.key]!.comment}</p>)}
                            {e.overallComments && <p className="mt-3 whitespace-pre-wrap border-t border-[var(--lp-line)] pt-3 text-[14px] leading-relaxed text-[var(--lp-ink-2)]">{e.overallComments}</p>}
                          </li>
                        ))}
                      </ul>
                    )}
                </section>
              </div>

              <aside aria-label="Interview details" className="min-w-0 space-y-8 lg:order-2 lg:border-l lg:border-[var(--lp-line)] lg:pl-8">
                <section>
                  <h2 className="mb-1 text-[13px] font-medium text-[var(--lp-muted)]">The interview</h2>
                  <dl>
                    <Fact label="When">{when ? <>{format(when, "EEEE d MMM yyyy")}<br /><span className="lp-tab">{format(when, "HH:mm")}</span>{when.getTime() > Date.now() && isOpen(interview) ? <span className="text-[var(--lp-muted)]"> · in {formatDistanceToNowStrict(when)}</span> : null}</> : <span className="text-[var(--lp-amber)]">No time set yet</span>}</Fact>
                    <Fact label="Interviewer">{interview.interviewerName ?? "Not assigned"}{canMove && <button type="button" onClick={() => setReassigning(true)} className="lp-focus lp-link ml-3 text-[13px] font-medium text-[var(--lp-green)]">Change</button>}</Fact>
                    <Fact label="Type">{interview.type === "onsite" ? "On site" : interview.type.charAt(0).toUpperCase() + interview.type.slice(1)}</Fact>
                    {interview.conductedAt && <Fact label="Completed">{format(new Date(interview.conductedAt), "d MMM yyyy, HH:mm")}</Fact>}
                    <Fact label="Candidate"><button type="button" onClick={() => setShowCandidate(true)} className="lp-focus lp-link font-medium text-[var(--lp-green)]">{name}</button>{candidate?.email && <span className="block break-all text-[13px] text-[var(--lp-muted)]">{candidate.email}</span>}</Fact>
                  </dl>
                </section>

                <section aria-labelledby="iv-link">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h2 id="iv-link" className="text-[13px] font-medium text-[var(--lp-muted)]">Call or recording link</h2>
                    {canEditLink && !editing && <button type="button" onClick={() => setEditing(true)} className="lp-focus inline-flex items-center gap-1 rounded-[2px] px-1.5 py-1 text-[13px] font-medium text-[var(--lp-green)] hover:bg-[rgba(30,77,59,0.08)]"><Pencil aria-hidden className="h-3.5 w-3.5" />{interview.videoUrl ? "Edit" : "Add"}</button>}
                  </div>
                  {editing ? (
                    <div className="space-y-2">
                      <label htmlFor="rec-url" className="sr-only">Link</label>
                      <Input id="rec-url" type="url" className={field} placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />
                      <p className={hintCls}>Zoom, Google Meet, YouTube, Vimeo and so on. It opens in a new tab.</p>
                      <div className="flex gap-2">
                        <button type="button" className={btnPrimary} disabled={saveUrl.isPending} onClick={() => saveUrl.mutate()}>{saveUrl.isPending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : null}Save</button>
                        <button type="button" className={btnQuiet} disabled={saveUrl.isPending} onClick={() => { setUrl(interview.videoUrl ?? ""); setEditing(false); }}>Cancel</button>
                      </div>
                    </div>
                  ) : link ? (
                    <a href={link} target="_blank" rel="noopener noreferrer" className="lp-focus lp-link inline-flex items-center gap-2 text-[14px] font-medium text-[var(--lp-green)]">{done ? <Play aria-hidden className="h-4 w-4" /> : <ExternalLink aria-hidden className="h-4 w-4" />}{done ? "Open the recording" : "Open the link"}</a>
                  ) : <p className="text-[14px] text-[var(--lp-muted)]">No link yet.</p>}
                </section>

                {interview.notes && (
                  <section>
                    <h2 className="mb-2 text-[13px] font-medium text-[var(--lp-muted)]">Scheduling notes</h2>
                    <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-[var(--lp-ink-2)]">{interview.notes}</p>
                    <p className={hintCls}>Only the interviewer and managers can read these.</p>
                  </section>
                )}
              </aside>
            </div>

            <CandidateDetailDialog candidateId={interview.candidateId} isOpen={showCandidate} onClose={() => setShowCandidate(false)} />
            {reassigning && <ChangeInterviewerDialog key={`ci-${interview.id}`} interview={interview} open onOpenChange={(o) => { if (!o) setReassigning(false); }} />}
            {moving && <RescheduleDialog key={interview.id} interview={interview} open onOpenChange={(o) => { if (!o) setMoving(false); }} />}
          </>
        )}
      </div>
    </AppShell>
  );
}
