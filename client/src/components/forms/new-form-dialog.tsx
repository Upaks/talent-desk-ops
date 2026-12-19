import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiJson, queryClient } from "@/lib/queryClient";
import { ApiError } from "@/lib/api";
import { Choice, btnPrimary, btnQuiet, dialogCls, dialogDescCls, dialogHeaderCls, dialogTitleCls, field, footerCls, hintCls, labelCls } from "@/components/jobs/jobs-ui";
import { MINIMAL_FIELDS, STANDARD_FIELDS, type FormTemplate } from "./form-types";

type Start = "standard" | "minimal" | "copy";

/** Name it, choose where to start, and land in the editor with a form that already exists. */
export default function NewFormDialog({ open, onOpenChange, forms, initialStart = "standard" }: { open: boolean; onOpenChange: (o: boolean) => void; forms: FormTemplate[]; initialStart?: Start }) {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [start, setStart] = useState<Start>(initialStart);
  const [source, setSource] = useState("");
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (open) { setName(""); setStart(initialStart); setSource(forms.find((f) => f.isDefault)?.id ?? forms[0]?.id ?? ""); setTouched(false); setError(null); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const create = useMutation({
    mutationFn: async () => {
      const title = name.trim();
      if (start === "copy") {
        const copy = await apiJson<FormTemplate>("POST", `/api/form-templates/${source}/duplicate`);
        // the copy keeps every question and setting; only the name is yours
        try { await apiJson("PATCH", `/api/form-templates/${copy.id}`, { name: title }); } catch { /* the form exists; it just keeps the "(Copy)" name */ }
        return copy;
      }
      return apiJson<FormTemplate>("POST", "/api/form-templates", { name: title, fields: start === "minimal" ? MINIMAL_FIELDS() : STANDARD_FIELDS(), settings: {} });
    },
    onSuccess: (f) => {
      queryClient.invalidateQueries({ queryKey: ["/api/form-templates"] });
      onOpenChange(false);
      setLocation(`/forms/${f.id}/edit`);
    },
    onError: (e) => { const m = e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong"; setError(m); toast({ title: "The form was not created", description: m, variant: "destructive" }); },
  });

  const bad = touched && !name.trim();
  const submit = () => { setTouched(true); setError(null); if (!name.trim() || (start === "copy" && !source)) return; create.mutate(); };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!create.isPending) onOpenChange(o); }}>
      <DialogContent className={`${dialogCls} sm:max-w-[560px]`}>
        <DialogHeader className={dialogHeaderCls}>
          <DialogTitle className={dialogTitleCls}>New form</DialogTitle>
          <DialogDescription className={dialogDescCls}>Give it a name and a starting point. You add and change the questions next.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
            <div>
              <label htmlFor="nf-name" className={labelCls}>Form name</label>
              <input id="nf-name" autoFocus value={name} maxLength={200} onChange={(e) => setName(e.target.value)} placeholder="e.g. Engineering application" aria-invalid={bad || undefined} aria-describedby="nf-name-h"
                className={`${field} lp-focus ${bad ? "border-[var(--lp-signal)]" : ""}`} />
              <p id="nf-name-h" className={bad ? "mt-1.5 text-[12px] text-[var(--lp-signal)]" : hintCls} role={bad ? "alert" : undefined}>{bad ? "Give the form a name so you can find it later." : "This is also the form's title in the editor. You can change it any time."}</p>
            </div>
            <Choice legend="Start from" name="nf-start" value={start} onChange={(v) => setStart(v as Start)} cols="grid-cols-1" disabled={create.isPending}
              options={[
                { value: "standard", name: "Standard application", hint: "Full name, email, phone and résumé" },
                { value: "minimal", name: "Name and email only", hint: "The two answers every application needs" },
                ...(forms.length ? [{ value: "copy", name: "A copy of an existing form", hint: "Keeps its questions, settings and look" }] : []),
              ]} />
            {start === "copy" && (
              <div>
                <label htmlFor="nf-src" className={labelCls}>Copy from</label>
                <select id="nf-src" value={source} onChange={(e) => setSource(e.target.value)} className={`${field} lp-focus`}>
                  {forms.map((f) => <option key={f.id} value={f.id}>{f.name}{f.isDefault ? " (default)" : ""}</option>)}
                </select>
              </div>
            )}
            {error && <p role="alert" className="text-[13px] text-[var(--lp-signal)]">{error}</p>}
          </div>
          <div className={footerCls}>
            <button type="button" className={btnQuiet} disabled={create.isPending} onClick={() => onOpenChange(false)}>Cancel</button>
            <button type="submit" className={btnPrimary} disabled={create.isPending}>
              {create.isPending ? <><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Creating…</> : "Create and start editing"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
