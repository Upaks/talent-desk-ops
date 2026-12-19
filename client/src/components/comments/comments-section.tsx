import { useState, useRef, Fragment } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiJson, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Loader2, Trash2, Send } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

interface Comment { id: string; authorId: string; authorName: string | null; body: string; mentions: string[]; createdAt: string }
interface Member { id: string; fullName: string }

const initials = (n: string) => n.split(/\s+/).filter(Boolean).map((x) => x[0]).join("").toUpperCase().slice(0, 2) || "?";

export default function CommentsSection({ entityType, entityId }: { entityType: "candidate" | "job"; entityId: string }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<Member[]>([]); // people chosen from the @ list
  const [mention, setMention] = useState<{ start: number; query: string } | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const key = `/api/comments?${entityType}Id=${entityId}`;

  const { data: comments = [], isLoading } = useQuery<Comment[]>({ queryKey: [key], staleTime: 0 });
  const { data: people = [] } = useQuery<Member[]>({
    queryKey: [`/api/members/mentions${mention?.query ? `?q=${encodeURIComponent(mention.query)}` : ""}`],
    enabled: !!mention,
  });
  // everyone mentionable, used to highlight @names in posted comments
  const { data: everyone = [] } = useQuery<Member[]>({ queryKey: ["/api/members/mentions"] });

  const post = useMutation({
    mutationFn: () => {
      // only people whose @Name is still in the text are notified
      const ids = Array.from(new Set(picked.filter((p) => text.includes(`@${p.fullName}`)).map((p) => p.id)));
      return apiJson("POST", "/api/comments", { [`${entityType}Id`]: entityId, body: text.trim(), mentions: ids });
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: [key] }); setText(""); setPicked([]); toast({ title: "Comment posted" }); },
    onError: (e: Error) => toast({ title: "Could not post the comment", description: e.message, variant: "destructive" }),
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiJson("DELETE", `/api/comments/${id}`),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: [key] }); toast({ title: "Comment deleted" }); },
    onError: (e: Error) => toast({ title: "Could not delete the comment", description: e.message, variant: "destructive" }),
  });

  const onChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const v = e.target.value; setText(v);
    const before = v.slice(0, e.target.selectionStart), at = before.lastIndexOf("@");
    const q = at >= 0 ? before.slice(at + 1) : "";
    setMention(at >= 0 && (at === 0 || /\s/.test(before[at - 1])) && !q.includes("\n") && q.length <= 40 ? { start: at, query: q } : null);
  };
  const choose = (m: Member) => {
    if (!mention) return;
    const after = text.slice(mention.start + 1 + mention.query.length);
    const next = `${text.slice(0, mention.start)}@${m.fullName} ${after}`;
    setText(next); setPicked((p) => (p.some((x) => x.id === m.id) ? p : [...p, m])); setMention(null);
    setTimeout(() => { ref.current?.focus(); const pos = mention.start + m.fullName.length + 2; ref.current?.setSelectionRange(pos, pos); }, 0);
  };

  // highlight "@Full Name" for people mentioned in the comment (React escapes the text; nothing is injected as HTML)
  const render = (c: Comment) => {
    const names = c.mentions.map((id) => everyone.find((m) => m.id === id)?.fullName).filter((n): n is string => !!n).sort((x, y) => y.length - x.length); // longest first, so "Ann Lee" wins over "Ann"
    if (!names.length) return c.body;
    const re = new RegExp(`(@(?:${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")}))`, "g");
    return c.body.split(re).map((part, i) => (i % 2 ? <span key={i} className="text-blue-600 font-medium">{part}</span> : <Fragment key={i}>{part}</Fragment>));
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2 relative">
        <Textarea ref={ref} placeholder="Add a comment... Use @ to mention a colleague" value={text} onChange={onChange} className="min-h-[100px]" maxLength={10000} disabled={post.isPending} />
        {mention && (
          <div className="absolute z-10 mt-1 w-64 max-h-48 overflow-auto rounded-md border bg-white shadow">
            {people.length === 0 ? <div className="p-3 text-sm text-muted-foreground text-center">No one found</div> : people.map((m) => (
              <button type="button" key={m.id} onClick={() => choose(m)} className="w-full px-3 py-2 text-left hover:bg-accent flex items-center gap-2">
                <Avatar className="h-6 w-6"><AvatarFallback className="text-xs">{initials(m.fullName)}</AvatarFallback></Avatar>
                <span className="text-sm truncate">{m.fullName}</span>
              </button>
            ))}
          </div>
        )}
        <div className="flex justify-end">
          <Button onClick={() => post.mutate()} disabled={!text.trim() || post.isPending} size="sm">
            {post.isPending ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Posting...</> : <><Send className="h-4 w-4 mr-2" />Post Comment</>}
          </Button>
        </div>
      </div>

      <div className="space-y-4">
        {isLoading ? <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          : comments.length === 0 ? <div className="text-center py-8 text-muted-foreground text-sm">No comments yet. Be the first to comment!</div>
          : comments.map((c) => (
            <div key={c.id} className="flex space-x-3">
              <Avatar className="h-8 w-8"><AvatarFallback className="text-xs">{initials(c.authorName ?? "")}</AvatarFallback></Avatar>
              <div className="flex-1 space-y-1 min-w-0">
                <div className="flex items-center space-x-2">
                  <span className="text-sm font-medium">{c.authorName || "Former member"}</span>
                  <span className="text-xs text-muted-foreground">{formatDistanceToNow(new Date(c.createdAt), { addSuffix: true })}</span>
                  {(user?.id === c.authorId || user?.role === "admin") && (
                    <Button variant="ghost" size="icon" className="h-6 w-6 ml-auto" aria-label="Delete comment" disabled={remove.isPending}
                      onClick={() => { if (window.confirm("Delete this comment?")) remove.mutate(c.id); }}><Trash2 className="h-3 w-3" /></Button>
                  )}
                </div>
                <div className="text-sm whitespace-pre-wrap break-words">{render(c)}</div>
              </div>
            </div>
          ))}
      </div>
    </div>
  );
}
