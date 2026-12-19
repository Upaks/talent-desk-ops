import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";
import { CRITERIA } from "./evaluation-form";
import type { Evaluation, Interview } from "@/types";
import { useAuth } from "@/hooks/use-auth";
import { canDecideCandidates } from "@/lib/candidate-status";

function Feedback({ interview }: { interview: Interview }) {
  const { user } = useAuth();
  const { data, isLoading } = useQuery<{ submitted: boolean; items: Evaluation[] }>({ queryKey: [`/api/interviews/${interview.id}/evaluations`], staleTime: 0 });
  return (
    <div className="border rounded-md p-4 space-y-3">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium">{interview.type.charAt(0).toUpperCase() + interview.type.slice(1)} interview{interview.interviewerName ? ` with ${interview.interviewerName}` : ""}</span>
        <span className="text-slate-500">{interview.conductedAt ?? interview.scheduledAt ? new Date((interview.conductedAt ?? interview.scheduledAt)!).toLocaleDateString() : ""}</span>
      </div>
      {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : !data || data.items.length === 0 ? <p className="text-sm text-slate-500">{data && !data.submitted && !canDecideCandidates(user?.role) ? "You see colleagues' evaluations after you submit your own." : "No evaluation yet."}</p> : data.items.map((e) => (
        <div key={e.id} className="bg-slate-50 rounded p-3 space-y-1">
          <div className="flex items-center justify-between"><span className="text-sm font-medium">{e.evaluatorName ?? "Former member"}</span><Badge variant="outline">{e.overallRating}</Badge></div>
          <div className="flex flex-wrap gap-x-4 text-sm text-slate-700">{CRITERIA.filter((c) => e.scores?.[c.key]).map((c) => <span key={c.key}>{c.label}: <b>{e.scores[c.key]!.score}/5</b></span>)}</div>
          {e.overallComments && <p className="text-sm text-slate-700 whitespace-pre-wrap">{e.overallComments}</p>}
        </div>
      ))}
    </div>
  );
}

export default function InterviewFeedbackDialog({ candidate, onClose }: { candidate: { id: string; name: string } | null; onClose: () => void }) {
  const { data, isLoading } = useQuery<Interview[]>({ queryKey: [`/api/interviews?candidateId=${candidate?.id}`], enabled: !!candidate, staleTime: 0 });
  const list = (Array.isArray(data) ? data : []).filter((i) => i.status !== "cancelled");
  return (
    <Dialog open={!!candidate} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Interview feedback: {candidate?.name}</DialogTitle><DialogDescription>Evaluations submitted by the interviewers.</DialogDescription></DialogHeader>
        {isLoading ? <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
          : list.length === 0 ? <p className="text-sm text-slate-500 py-4">No interviews on record.</p>
          : <div className="space-y-4">{list.map((i) => <Feedback key={i.id} interview={i} />)}</div>}
      </DialogContent>
    </Dialog>
  );
}
