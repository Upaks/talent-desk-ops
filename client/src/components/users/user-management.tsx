import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiJson } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Loader2, Mail, RefreshCw, Trash2, UserPlus, X } from "lucide-react";

interface Member { id: string; userId: string; fullName: string; email: string; role: string; status: "active" | "suspended"; joinedAt: string; isOwner: boolean; isYou: boolean }
interface Invitation { id: string; email: string; role: string; createdAt: string; expiresAt: string }

const ROLES: Array<[string, string]> = [["admin", "Admin"], ["ceo", "CEO"], ["coo", "COO"], ["director", "Director"], ["projectManager", "Project Manager"], ["hiringManager", "Hiring Manager"]];
const RANK: Record<string, number> = { admin: 1, ceo: 2, coo: 3, director: 4, projectManager: 5, hiringManager: 6 };
const label = (r: string) => ROLES.find(([k]) => k === r)?.[1] ?? r;

/** People and invitations. Nobody is created with a password any more: people are invited by email and choose their own. */
export default function UserManagement() {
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
    mutationFn: () => apiJson("POST", "/api/team/invitations", { email, role }),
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
  const rolesFor = (m?: Member) => ROLES.filter(([k]) => RANK[k] > myRank || k === m?.role);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-start justify-between space-y-0">
          <div><CardTitle>Team</CardTitle><CardDescription>People who can sign in to this workspace.</CardDescription></div>
          {canInvite && <Button onClick={() => setInviting(true)} data-testid="invite-button"><UserPlus className="mr-2 h-4 w-4" />Invite someone</Button>}
        </CardHeader>
        <CardContent>
          {members.isLoading ? <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div> : members.isError ? <p className="text-sm text-destructive">Could not load the team.</p> : (
            <Table>
              <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Role</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
              <TableBody>
                {members.data!.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell><div className="font-medium">{m.fullName}{m.isYou ? " (you)" : ""}{m.isOwner ? " · owner" : ""}</div><div className="text-sm text-muted-foreground">{m.email}</div></TableCell>
                    <TableCell>
                      {manageable(m) ? (
                        <Select value={m.role} disabled={change.isPending} onValueChange={(v) => change.mutate({ id: m.id, body: { role: v } })}>
                          <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
                          <SelectContent>{rolesFor(m).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                        </Select>
                      ) : label(m.role)}
                    </TableCell>
                    <TableCell><Badge variant={m.status === "active" ? "default" : "secondary"}>{m.status === "active" ? "Active" : "Suspended"}</Badge></TableCell>
                    <TableCell className="text-right space-x-2">
                      {iAmOwner && !m.isYou && m.status === "active" && <Button size="sm" variant="outline" onClick={() => setHanding(m)}>Make owner</Button>}
                      {manageable(m) && (
                        <>
                          <Button size="sm" variant="outline" disabled={change.isPending} onClick={() => change.mutate({ id: m.id, body: { status: m.status === "active" ? "suspended" : "active" } })}>{m.status === "active" ? "Suspend" : "Reactivate"}</Button>
                          <Button size="sm" variant="ghost" aria-label={`Remove ${m.fullName}`} onClick={() => setRemoving(m)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                        </>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {canInvite && (
        <Card>
          <CardHeader><CardTitle>Pending invitations</CardTitle><CardDescription>Invitations work once and expire after 7 days.</CardDescription></CardHeader>
          <CardContent>
            {invites.isLoading ? <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin" /></div> : invites.isError ? <p className="text-sm text-destructive">Could not load invitations.</p> : !invites.data?.length ? <p className="text-sm text-muted-foreground">No pending invitations.</p> : (
              <Table>
                <TableBody>
                  {invites.data.map((i) => (
                    <TableRow key={i.id}>
                      <TableCell><Mail className="mr-2 inline h-4 w-4 text-muted-foreground" />{i.email}</TableCell>
                      <TableCell>{label(i.role)}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">expires {new Date(i.expiresAt).toLocaleDateString()}</TableCell>
                      <TableCell className="text-right space-x-2">
                        <Button size="sm" variant="outline" disabled={resend.isPending} onClick={() => resend.mutate(i.id)}><RefreshCw className="mr-1 h-3 w-3" />Resend</Button>
                        <Button size="sm" variant="ghost" aria-label={`Cancel invitation for ${i.email}`} onClick={() => cancel.mutate(i.id)}><X className="h-4 w-4" /></Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog open={inviting} onOpenChange={setInviting}>
        <DialogContent>
          <DialogHeader><DialogTitle>Invite someone</DialogTitle><DialogDescription>They get an email with a link to create their account and join this workspace.</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <Input type="email" placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Select value={role} onValueChange={setRole}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{ROLES.filter(([k]) => RANK[k] > myRank).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <DialogFooter><Button disabled={invite.isPending || !/^\S+@\S+\.\S+$/.test(email)} onClick={() => invite.mutate()}>{invite.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Send invitation</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!handing} onOpenChange={(o) => !o && setHanding(null)}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Make {handing?.fullName} the owner?</AlertDialogTitle><AlertDialogDescription>The owner cannot be removed or have their access changed by anyone else. {handing?.fullName} becomes the owner with the Admin role, and you stay in the workspace with your current role. Only the new owner can undo this. You will be asked to confirm with your authenticator app.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction disabled={transfer.isPending} onClick={(e) => { e.preventDefault(); if (handing) transfer.mutate(handing.id); }}>Transfer ownership</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Remove {removing?.fullName}?</AlertDialogTitle><AlertDialogDescription>They lose access to this workspace straight away. Their past comments and evaluations stay.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Keep</AlertDialogCancel><AlertDialogAction disabled={remove.isPending} onClick={(e) => { e.preventDefault(); if (removing) remove.mutate(removing.id); }}>Remove</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
