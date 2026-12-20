import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2, Mail, RefreshCw, Trash2, UserPlus, X } from "lucide-react";
import { apiJson } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { btnDanger, btnOutline, btnPrimary, btnQuiet, dialogCls, dialogDescCls, dialogHeaderCls, dialogTitleCls, field, footerCls, labelCls } from "@/components/jobs/jobs-ui";
import { SectionHead } from "./settings-ui";
import { ACCESS, RANK, ROLES, roleLabel, rolesUpTo } from "./roles";

interface Member { id: string; userId: string; fullName: string; email: string; role: string; status: "active" | "suspended"; joinedAt: string; isOwner: boolean; isYou: boolean }
interface Invitation { id: string; email: string; role: string; createdAt: string; expiresAt: string }

const sel = "lp-focus h-10 w-full max-w-[200px] rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-2 text-[14px] text-[var(--lp-ink)] disabled:opacity-60";
const alertCls = "lp-root rounded-[6px] border-[var(--lp-line-strong)] bg-[var(--lp-card)] text-[var(--lp-ink)]";

/** People and invitations, plus a plain reference for what each role can do. Same endpoints and rank rules as before; the server still decides. */
export default function TeamSection() {
  const { user } = useAuth();
  const { toast } = useToast();
  const myRank = RANK[user?.role ?? ""] ?? 99;
  const canInvite = myRank <= 3;
  const [inviting, setInviting] = useState(false);
  const [email, setEmail] = useState(""), [role, setRole] = useState("hiringManager");
  const [removing, setRemoving] = useState<Member | null>(null);
  const [handing, setHanding] = useState<Member | null>(null);

  const members = useQuery<Member[]>({ queryKey: ["/api/team/members"] });
  const invites = useQuery<Invitation[]>({ queryKey: ["/api/team/invitations"], enabled: canInvite });
  const refresh = () => { queryClient.invalidateQueries({ queryKey: ["/api/team/members"] }); queryClient.invalidateQueries({ queryKey: ["/api/team/invitations"] }); };
  const oops = (title: string) => (e: Error) => toast({ title, description: e.message, variant: "destructive" });

  const invite = useMutation({
    mutationFn: () => apiJson("POST", "/api/team/invitations", { email: email.trim(), role }),
    onSuccess: (r: { emailSent: boolean }) => {
      refresh(); setInviting(false); setEmail("");
      toast(r.emailSent ? { title: "Invitation sent", description: "They will get an email with a link to join." }
        : { title: "Invitation created, but the email could not be sent", description: "Use Resend on the invitation to try again.", variant: "destructive" });
    },
    onError: oops("Could not invite"),
  });
  const change = useMutation({
    mutationFn: ({ id, body }: { id: string; body: { role?: string; status?: string } }) => apiJson("PATCH", `/api/team/members/${id}`, body),
    onSuccess: refresh, onError: oops("Could not update"),
  });
  const transfer = useMutation({
    mutationFn: (id: string) => apiJson("POST", "/api/team/transfer-ownership", { memberId: id }),
    onSuccess: () => { refresh(); queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] }); setHanding(null); toast({ title: "Ownership transferred" }); },
    onError: (e: Error & { code?: string }) => { setHanding(null); if (e.code === "mfa_required") toast({ title: "One more step", description: "Confirm with your authenticator app, then try again." }); else oops("Could not transfer ownership")(e); },
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiJson("DELETE", `/api/team/members/${id}`),
    onSuccess: () => { refresh(); setRemoving(null); toast({ title: "Removed from the workspace" }); }, onError: (e: Error) => { setRemoving(null); oops("Could not remove")(e); },
  });
  const resend = useMutation({
    mutationFn: (id: string) => apiJson("POST", `/api/team/invitations/${id}/resend`, {}),
    onSuccess: (r: { emailSent: boolean }) => { refresh(); toast({ title: r.emailSent ? "Invitation sent again" : "The email could not be sent", variant: r.emailSent ? "default" : "destructive" }); },
    onError: oops("Could not resend"),
  });
  const cancel = useMutation({
    mutationFn: (id: string) => apiJson("DELETE", `/api/team/invitations/${id}`),
    onSuccess: () => { refresh(); toast({ title: "Invitation cancelled" }); }, onError: oops("Could not cancel"),
  });

  // you can only manage people ranked below you, never yourself or the owner (the server enforces this too)
  const iAmOwner = !!members.data?.find((m) => m.isYou)?.isOwner;
  const manageable = (m: Member) => canInvite && !m.isYou && !m.isOwner && myRank < (RANK[m.role] ?? 0);
  const rolesFor = (m?: Member) => ROLES.filter((r) => r.rank > myRank || r.key === m?.role);
  const emailOk = /^\S+@\S+\.\S+$/.test(email.trim());

  return (
    <section aria-labelledby="set-team">
      <SectionHead id="set-team" title="Team and access" desc="Who can sign in to this workspace, and what each role is allowed to do."
        action={canInvite && <button type="button" className={btnPrimary} onClick={() => setInviting(true)} data-testid="invite-button"><UserPlus aria-hidden className="h-4 w-4" />Invite someone</button>} />

      <h3 className="mt-6 text-[13px] font-medium text-[var(--lp-muted)]">People{members.data ? ` (${members.data.length})` : ""}</h3>
      {members.isLoading ? <div className="flex justify-center py-10"><Loader2 aria-label="Loading" className="h-5 w-5 animate-spin text-[var(--lp-muted)]" /></div>
        : members.isError ? <p role="alert" className="py-4 text-[14px] text-[var(--lp-signal)]">Could not load the team. <button type="button" className="lp-focus lp-link font-medium" onClick={() => members.refetch()}>Try again</button></p> : (
        <ul className="mt-2 divide-y divide-[var(--lp-line)] border-y border-[var(--lp-line)]">
          {members.data!.map((m) => (
            <li key={m.id} className="grid items-center gap-x-4 gap-y-2 py-3.5 md:grid-cols-[minmax(0,1fr)_200px_auto]">
              <div className="min-w-0">
                <p className="truncate text-[15px] font-medium">{m.fullName}{m.isYou && <span className="font-normal text-[var(--lp-muted)]"> (you)</span>}{m.isOwner && <span className="font-normal text-[var(--lp-muted)]"> · owner</span>}</p>
                <p className="truncate text-[13px] text-[var(--lp-muted)]">{m.email}{m.status === "suspended" && <span className="ml-2 inline-flex items-center gap-1.5 text-[var(--lp-amber)]"><span aria-hidden className="h-1.5 w-1.5 rounded-full bg-[var(--lp-amber)]" />Suspended</span>}</p>
              </div>
              <div>
                {manageable(m) ? (
                  <select aria-label={`Role for ${m.fullName}`} className={sel} value={m.role} disabled={change.isPending} onChange={(e) => change.mutate({ id: m.id, body: { role: e.target.value } })}>
                    {rolesFor(m).map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                  </select>
                ) : <p className="text-[14px] text-[var(--lp-ink-2)]">{roleLabel(m.role)}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2 md:justify-end">
                {iAmOwner && !m.isYou && m.status === "active" && <button type="button" className={btnOutline} onClick={() => setHanding(m)}>Make owner</button>}
                {manageable(m) && (
                  <>
                    <button type="button" className={btnOutline} disabled={change.isPending} onClick={() => change.mutate({ id: m.id, body: { status: m.status === "active" ? "suspended" : "active" } })}>{m.status === "active" ? "Suspend" : "Reactivate"}</button>
                    <button type="button" aria-label={`Remove ${m.fullName}`} className="lp-focus rounded-[3px] p-2 text-[var(--lp-muted)] hover:bg-[rgba(200,68,43,0.08)] hover:text-[var(--lp-signal)]" onClick={() => setRemoving(m)}><Trash2 aria-hidden className="h-4 w-4" /></button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {canInvite && (
        <>
          <h3 className="mt-10 text-[13px] font-medium text-[var(--lp-muted)]">Pending invitations</h3>
          {invites.isLoading ? <div className="flex justify-center py-6"><Loader2 aria-label="Loading" className="h-5 w-5 animate-spin text-[var(--lp-muted)]" /></div>
            : invites.isError ? <p role="alert" className="py-3 text-[14px] text-[var(--lp-signal)]">Could not load invitations.</p>
            : !invites.data?.length ? <p className="mt-2 border-y border-[var(--lp-line)] py-4 text-[14px] text-[var(--lp-muted)]">No pending invitations. Each one works once and expires after 7 days.</p> : (
            <ul className="mt-2 divide-y divide-[var(--lp-line)] border-y border-[var(--lp-line)]">
              {invites.data.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 truncate text-[15px]"><Mail aria-hidden className="h-4 w-4 shrink-0 text-[var(--lp-muted)]" />{i.email}</p>
                    <p className="text-[13px] text-[var(--lp-muted)]">{roleLabel(i.role)} · expires {new Date(i.expiresAt).toLocaleDateString()}</p>
                  </div>
                  <button type="button" className={btnOutline} disabled={resend.isPending} onClick={() => resend.mutate(i.id)}><RefreshCw aria-hidden className="h-3.5 w-3.5" />Resend</button>
                  <button type="button" aria-label={`Cancel invitation for ${i.email}`} disabled={cancel.isPending} className="lp-focus rounded-[3px] p-2 text-[var(--lp-muted)] hover:bg-[rgba(22,20,15,0.06)] hover:text-[var(--lp-ink)]" onClick={() => cancel.mutate(i.id)}><X aria-hidden className="h-4 w-4" /></button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <h3 className="mt-10 text-[13px] font-medium text-[var(--lp-muted)]">What each role can do</h3>
      <p className="mt-1 max-w-[62ch] text-[13px] leading-relaxed text-[var(--lp-muted)]">Roles are ranked from Admin down to Hiring Manager. Someone can only manage people ranked below them.</p>
      <dl className="mt-2 divide-y divide-[var(--lp-line)] border-y border-[var(--lp-line)]">
        {ACCESS.map((a) => (
          <div key={a.what} className="grid gap-x-8 gap-y-1 py-3.5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div><dt className="text-[14px] font-medium">{a.what}</dt><dd className="mt-0.5 text-[13px] leading-relaxed text-[var(--lp-muted)]">{a.detail}</dd></div>
            <dd className="text-[14px] text-[var(--lp-ink-2)] md:pt-0.5">{a.upTo >= 6 ? "Everyone" : rolesUpTo(a.upTo).join(", ")}</dd>
          </div>
        ))}
      </dl>

      <Dialog open={inviting} onOpenChange={(o) => { if (!invite.isPending) { setInviting(o); if (!o) setEmail(""); } }}>
        <DialogContent className={`${dialogCls} sm:max-w-[480px]`}>
          <DialogHeader className={dialogHeaderCls}><DialogTitle className={dialogTitleCls}>Invite someone</DialogTitle><DialogDescription className={dialogDescCls}>They get an email with a link to create their account and join this workspace.</DialogDescription></DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); if (emailOk && !invite.isPending) invite.mutate(); }} className="flex min-h-0 flex-1 flex-col">
            <div className="space-y-4 px-6 py-5">
              <div><label htmlFor="inv-email" className={labelCls}>Email address</label><input id="inv-email" type="email" autoComplete="off" className={field} placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
              <div><label htmlFor="inv-role" className={labelCls}>Role</label>
                <select id="inv-role" className={`${sel} !h-11 max-w-none`} value={role} onChange={(e) => setRole(e.target.value)}>{ROLES.filter((r) => r.rank > myRank && r.key !== "admin").map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select></div>
            </div>
            <div className={footerCls}>
              <button type="button" className={btnQuiet} disabled={invite.isPending} onClick={() => { setInviting(false); setEmail(""); }}>Cancel</button>
              <button type="submit" className={btnPrimary} disabled={invite.isPending || !emailOk}>{invite.isPending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Send invitation</button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!handing} onOpenChange={(o) => !o && !transfer.isPending && setHanding(null)}>
        <AlertDialogContent className={alertCls}>
          <AlertDialogHeader><AlertDialogTitle className="lp-serif text-[28px] font-normal">Make {handing?.fullName} the owner?</AlertDialogTitle><AlertDialogDescription>The owner cannot be removed or have their access changed by anyone else. {handing?.fullName} becomes the owner with the Admin role, and you stay in the workspace with your current role. Only the new owner can undo this. You will be asked to confirm with your authenticator app.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel className={btnOutline}>Cancel</AlertDialogCancel><AlertDialogAction className={btnPrimary} disabled={transfer.isPending} onClick={(e) => { e.preventDefault(); if (handing) transfer.mutate(handing.id); }}>{transfer.isPending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Transfer ownership</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!removing} onOpenChange={(o) => !o && !remove.isPending && setRemoving(null)}>
        <AlertDialogContent className={alertCls}>
          <AlertDialogHeader><AlertDialogTitle className="lp-serif text-[28px] font-normal">Remove {removing?.fullName}?</AlertDialogTitle><AlertDialogDescription>They lose access to this workspace straight away. Their past comments and evaluations stay.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel className={btnOutline}>Keep</AlertDialogCancel><AlertDialogAction className={btnDanger} disabled={remove.isPending} onClick={(e) => { e.preventDefault(); if (removing) remove.mutate(removing.id); }}>{remove.isPending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Remove</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
