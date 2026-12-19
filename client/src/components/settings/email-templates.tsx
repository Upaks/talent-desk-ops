import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiJson } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";

interface Tpl { key: string; subject: string; body: string; isCustom: boolean }
interface Resp { variables: string[]; items: Tpl[] }

const NAMES: Record<string, string> = {
  welcome: "Application received", interview_invitation: "Interview invitation", interview_confirmation: "Interview confirmation",
  rejection: "Rejection", talent_pool: "Talent pool", offer: "Job offer", assessment: "Assessment", onboarding: "Onboarding", direct: "Direct message",
};
const HELP: Record<string, string> = {
  interview_invitation: "Must include {{bookingLink}}: the personal link where the candidate picks a time.",
  offer: "Must include {{offerUrl}}: the link where the candidate reviews and answers the offer.",
};
const KEY = ["/api/email-templates"];

/** Wording of the emails HireOS sends for your company. Plain text only. */
export default function EmailTemplates() {
  const { toast } = useToast();
  const { data, isLoading, isError, error } = useQuery<Resp>({ queryKey: KEY });
  const [sel, setSel] = useState("welcome");
  const current = data?.items.find((t) => t.key === sel);
  const [subject, setSubject] = useState(""), [body, setBody] = useState("");
  useEffect(() => { if (current) { setSubject(current.subject); setBody(current.body); } }, [current?.key, current?.subject, current?.body]);

  const save = useMutation({
    mutationFn: () => apiJson("PUT", `/api/email-templates/${sel}`, { subject, body }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: KEY }); toast({ title: "Template saved" }); },
    onError: (e: Error) => toast({ title: "Could not save", description: e.message, variant: "destructive" }),
  });
  const reset = useMutation({
    mutationFn: () => apiJson("DELETE", `/api/email-templates/${sel}`),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: KEY }); toast({ title: "Back to the standard wording" }); },
    onError: (e: Error) => toast({ title: "Could not reset", description: e.message, variant: "destructive" }),
  });

  if (isLoading) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (isError || !data) return <p className="text-sm text-destructive">{(error as { status?: number } | null)?.status === 403 ? "Only admin, CEO and COO can edit email templates." : "Email templates could not be loaded. Try again shortly."}</p>;
  const dirty = !!current && (subject !== current.subject || body !== current.body);

  return (
    <Card>
      <CardHeader><CardTitle>Email templates</CardTitle><CardDescription>Emails go out from the Gmail account of the person who triggers them. Placeholders in double braces are filled in automatically.</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-3">
          <Select value={sel} onValueChange={setSel}>
            <SelectTrigger className="w-64"><SelectValue /></SelectTrigger>
            <SelectContent>{data.items.map((t) => <SelectItem key={t.key} value={t.key}>{NAMES[t.key] ?? t.key}</SelectItem>)}</SelectContent>
          </Select>
          {current?.isCustom && <Badge variant="secondary">Customised</Badge>}
        </div>
        {HELP[sel] && <p className="text-sm text-muted-foreground">{HELP[sel]}</p>}
        <div className="space-y-2"><Label htmlFor="tpl-subject">Subject</Label><Input id="tpl-subject" value={subject} maxLength={300} onChange={(e) => setSubject(e.target.value)} /></div>
        <div className="space-y-2"><Label htmlFor="tpl-body">Message</Label><Textarea id="tpl-body" rows={12} value={body} maxLength={20000} onChange={(e) => setBody(e.target.value)} /></div>
        <p className="text-xs text-muted-foreground">You can use: {data.variables.map((v) => `{{${v}}}`).join("  ")}</p>
        <div className="flex gap-2">
          <Button disabled={!dirty || save.isPending || !subject.trim() || !body.trim()} onClick={() => save.mutate()}>{save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Save</Button>
          <Button variant="outline" disabled={!current?.isCustom || reset.isPending} onClick={() => reset.mutate()}>Use standard wording</Button>
        </div>
      </CardContent>
    </Card>
  );
}
