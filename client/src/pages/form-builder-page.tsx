import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useRoute } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, ClipboardList, Eye, Loader2, Plus, Settings2, Share2, X } from "lucide-react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { apiJson, queryClient } from "@/lib/queryClient";
import { ApiError } from "@/lib/api";
import { btnDanger, btnPrimary, btnQuiet, footerCls } from "@/components/jobs/jobs-ui";
import {
  HAS_OPTIONS, STANDARD_FIELDS, TYPE_BY_ID, isLayout, makeField, missingBasics, newId, questionCount,
  type FieldType, type FormField, type FormSettings, type FormTemplate,
} from "@/components/forms/form-types";
import { useFormPermissions, useFormUsage, useForms } from "@/components/forms/use-forms";
import { FormSheet } from "@/components/forms/form-preview";
import PreviewDialog from "@/components/forms/preview-dialog";
import ShareDialog from "@/components/forms/share-dialog";
import Palette from "@/components/forms/builder/palette";
import QuestionBlock from "@/components/forms/builder/question-block";
import QuestionInspector from "@/components/forms/builder/question-inspector";
import FormInspector, { validRedirect } from "@/components/forms/builder/form-inspector";
import { smallBtn } from "@/components/forms/builder/controls";

export type { FormSettings };

/* What is compared and sent: trimmed names, no empty choices. State keeps exactly what is typed, so typing a space is never "fixed" under the cursor. */
interface Doc { name: string; description: string; fields: FormField[]; settings: FormSettings }
/** Drops empty values so "cleared a box" and "never filled it" compare as equal. */
function prune<T>(v: T): T {
  if (Array.isArray(v)) return v.map(prune) as unknown as T;
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (x === undefined || x === null || x === "") continue;
      const p = prune(x);
      if (p && typeof p === "object" && !Array.isArray(p) && Object.keys(p).length === 0) continue;
      out[k] = p;
    }
    return out as T;
  }
  return v;
}
function normalise(d: Doc): Doc {
  return prune({
    name: d.name.trim(), description: d.description.trim(),
    settings: d.settings,
    fields: d.fields.map((f) => ({
      ...f, label: f.label.trim(),
      // a checkbox with no choices is one yes/no box, so an empty list is left alone
      ...(HAS_OPTIONS.includes(f.type) && f.options !== undefined ? { options: f.options.map((o) => o.trim()).filter(Boolean) } : {}),
    })),
  });
}
/** Questions only travel up and down. */
const lockToColumn = ({ transform }: { transform: { x: number; y: number; scaleX: number; scaleY: number } }) => ({ ...transform, x: 0 });
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function useWide() {
  const q = "(min-width: 1024px)";
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.matchMedia(q).matches);
  useEffect(() => { const m = window.matchMedia(q); const on = () => setWide(m.matches); m.addEventListener("change", on); return () => m.removeEventListener("change", on); }, []);
  return wide;
}

const errMsg = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong");
const topBtn = "lp-focus inline-flex h-9 items-center justify-center gap-2 rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-3 text-[13px] font-medium text-[var(--lp-ink)] transition-colors hover:border-[var(--lp-ink)] disabled:opacity-50";

export default function FormBuilderPage() {
  const [location, setLocation] = useLocation();
  const [, params] = useRoute("/forms/:id/edit");
  const { toast } = useToast();
  const { canEdit, canEditLive } = useFormPermissions();
  const wide = useWide();
  const isNew = location === "/forms/new";
  const templateId = !isNew && params?.id ? params.id : null;

  const { data: template, isLoading, isError } = useQuery<FormTemplate>({ queryKey: [`/api/form-templates/${templateId}`], enabled: !!templateId, staleTime: 0, refetchOnWindowFocus: false });
  const { forms } = useForms();
  const { usage, jobsLoading, jobsFailed } = useFormUsage(forms);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [fields, setFields] = useState<FormField[]>(() => (location === "/forms/new" ? STANDARD_FIELDS() : []));
  const [settings, setSettings] = useState<FormSettings>({});
  const [saved, setSaved] = useState<Doc | null>(() => (location === "/forms/new" ? normalise({ name: "", description: "", fields: STANDARD_FIELDS(), settings: {} }) : null));
  const loadedFor = useRef<string | null>(null);

  // fill the editor once per form; later refetches never overwrite what you are typing
  useEffect(() => {
    if (!template || loadedFor.current === template.id) return;
    loadedFor.current = template.id;
    const doc: Doc = { name: template.name, description: template.description ?? "", fields: Array.isArray(template.fields) ? template.fields : [], settings: (template.settings ?? {}) as FormSettings };
    setName(doc.name); setDescription(doc.description); setFields(doc.fields); setSettings(doc.settings);
    setSaved(normalise(doc));
  }, [template]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [panel, setPanel] = useState<"question" | "form">("form");
  const [addOpen, setAddOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [attempted, setAttempted] = useState(false);
  const labelRef = useRef<HTMLInputElement>(null);
  const focusNext = useRef(false);

  const live = (templateId && usage.get(templateId)?.live) || [];
  const used = (templateId && usage.get(templateId)?.jobs) || [];
  // the server refuses question/setting changes from a project manager only when an active job chose this very form
const liveDirect = used.filter((j) => j.formTemplateId === templateId && j.status === "active");
  const locked = !canEdit || (!canEditLive && (liveDirect.length > 0 || (!!templateId && (jobsLoading || jobsFailed)))); // questions and settings
  const cur = useMemo(() => normalise({ name, description, fields, settings }), [name, description, fields, settings]);
  const dirty = saved ? !same(cur, saved) : false;
  const selected = fields.find((f) => f.id === selectedId) ?? null;
  const selectedIdx = selected ? fields.indexOf(selected) : -1;

  /* ---------- checks before saving ---------- */
  const problems = useMemo(() => {
    const map = new Map<string, string>();
    fields.forEach((f, i) => {
      if (f.type !== "pagebreak" && !f.label.trim()) map.set(f.id, f.type === "section" ? "This heading is empty" : "This question needs a label");
      else if (HAS_OPTIONS.includes(f.type) && f.type !== "checkbox" && f.type !== "multiselect" && !(f.options ?? []).some((o) => o.trim())) map.set(f.id, "Add at least one choice");
      else if (f.settings?.showWhen && !fields.slice(0, i).some((o) => o.id === f.settings!.showWhen!.fieldId)) map.set(f.id, "Its “show only when” points at a question that is no longer above it");
    });
    return map;
  }, [fields]);
  const basics = missingBasics(fields);
  const formErrors = {
    basics: fields.length > 0 && basics.length > 0 ? `Add ${basics.join(" and ")}: applicants can't apply without a name and an email address.` : null,
    name: !name.trim() ? "Give the form a name." : null,
    questions: questionCount(fields) === 0 ? "Add at least one question." : null,
    redirect: validRedirect(settings.redirectUrl) ? null : "Use a full link that starts with https://",
    limit: settings.submissionLimit != null && (!Number.isInteger(settings.submissionLimit) || settings.submissionLimit < 1 || settings.submissionLimit > 1_000_000) ? "Use a whole number from 1 to 1,000,000." : null,
  };
  const blocked = locked ? !!formErrors.name : !!(formErrors.name || formErrors.questions || formErrors.basics || formErrors.redirect || formErrors.limit || problems.size);

  /* ---------- editing ---------- */
  const edit = (fn: (f: FormField[]) => FormField[]) => setFields((f) => fn(f));
  const addAt = useCallback((type: FieldType, silent?: boolean) => {
    if (fields.length >= 100) { toast({ title: "This form is full", description: "A form can hold up to 100 items. Remove one to add another.", variant: "destructive" }); return; }
    const next = makeField(type);
    setFields((f) => {
      const at = selectedId ? f.findIndex((x) => x.id === selectedId) : -1;
      const copy = [...f]; copy.splice(at >= 0 ? at + 1 : copy.length, 0, next); return copy;
    });
    setSelectedId(next.id); setPanel("question"); focusNext.current = !silent;
    requestAnimationFrame(() => document.querySelector(`[data-qid="${next.id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }));
  }, [selectedId, fields.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (focusNext.current && selected) { focusNext.current = false; const t = setTimeout(() => labelRef.current?.select(), 60); return () => clearTimeout(t); } }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const addBasic = (id: "name" | "email") => {
    const f: FormField = id === "name" ? { id: "name", type: "text", label: "Full name", required: true } : { id: "email", type: "email", label: "Email address", required: true };
    const unique = fields.some((x) => x.id === f.id) ? { ...f, id: newId() } : f;
    setFields((all) => [unique, ...all]); setSelectedId(unique.id); setPanel("question");
  };
  const patch = (id: string, p: Partial<FormField>) => edit((fs) => fs.map((f) => (f.id === id ? { ...f, ...p } : f)));
  const move = (id: string, d: -1 | 1) => edit((fs) => { const i = fs.findIndex((f) => f.id === id), j = i + d; return j < 0 || j >= fs.length ? fs : arrayMove(fs, i, j); });
  const duplicate = (id: string) => {
    const src = fields.find((f) => f.id === id); if (!src) return;
    const dup: FormField = { ...src, id: newId(), label: `${src.label.slice(0, 292)} (copy)`, settings: src.settings ? { ...src.settings } : undefined };
    edit((fs) => { const i = fs.findIndex((f) => f.id === id); const c = [...fs]; c.splice(i + 1, 0, dup); return c; });
    setSelectedId(dup.id); setPanel("question");
  };
  const remove = (id: string) => {
    const i = fields.findIndex((f) => f.id === id); const gone = fields[i]; if (!gone) return;
    // questions that were waiting on this one would stay hidden forever, so they are released (and restored by Undo)
    const released = fields.filter((f) => f.settings?.showWhen?.fieldId === id).map((f) => [f.id, f.settings!.showWhen!] as const);
    edit((fs) => fs.filter((f) => f.id !== id).map((f) => (f.settings?.showWhen?.fieldId === id ? { ...f, settings: { ...f.settings, showWhen: undefined } } : f)));
    if (selectedId === id) { setSelectedId(null); setPanel("form"); }
    toast({
      title: isLayout(gone.type) ? "Removed" : "Question removed", description: gone.label || undefined,
      action: <ToastAction altText="Undo, bring the question back" onClick={() => {
        edit((fs) => { const c = fs.map((f) => { const r = released.find(([rid]) => rid === f.id); return r ? { ...f, settings: { ...f.settings, showWhen: r[1] } } : f; }); c.splice(Math.min(i, c.length), 0, gone); return c; });
        setSelectedId(gone.id); setPanel("question");
      }}>Undo</ToastAction>,
    });
  };
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const dragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    edit((fs) => { const a = fs.findIndex((f) => f.id === e.active.id), b = fs.findIndex((f) => f.id === e.over!.id); return a < 0 || b < 0 ? fs : arrayMove(fs, a, b); });
  };
  const select = (id: string) => { setSelectedId(id); setPanel("question"); };
  const settingsPatch = (p: Partial<FormSettings>) => setSettings((s) => ({ ...s, ...p }));

  /* ---------- saving ---------- */
  const save = useMutation({
    mutationFn: async (cur: Doc) => {
      if (isNew || !templateId) return apiJson<FormTemplate>("POST", "/api/form-templates", { name: cur.name, ...(cur.description ? { description: cur.description } : {}), fields: cur.fields, settings: cur.settings, isDefault: false });
      // only what changed is sent: a project manager can still rename a form that is live without touching its questions
      const body: Record<string, unknown> = {};
      if (!saved || cur.name !== saved.name) body.name = cur.name;
      if (!saved || cur.description !== saved.description) body.description = cur.description || null;
      if (!saved || !same(cur.fields, saved.fields)) body.fields = cur.fields;
      if (!saved || !same(cur.settings, saved.settings)) body.settings = cur.settings;
      return apiJson<FormTemplate>("PATCH", `/api/form-templates/${templateId}`, body);
    },
    onSuccess: (t, sent) => {
      setSaved(sent); setAttempted(false);
      queryClient.invalidateQueries({ queryKey: ["/api/form-templates"] });
      queryClient.invalidateQueries({ queryKey: [`/api/form-templates/${t.id}`] });
      queryClient.invalidateQueries({ queryKey: [`/api/form-templates/${t.id}/jobs`] });
      toast({ title: isNew ? "Form created" : "Form saved", description: live.length ? "Applicants see the change straight away." : undefined });
      if (isNew) { loadedFor.current = t.id; setLocation(`/forms/${t.id}/edit`, { replace: true }); }
    },
    onError: (e) => toast({ title: "The form was not saved", description: errMsg(e), variant: "destructive" }),
  });
  const doSave = useCallback(() => {
    if (!canEdit || save.isPending) return;
    setAttempted(true);
    if (blocked) {
      const first = fields.find((f) => problems.has(f.id));
      if (first) { select(first.id); requestAnimationFrame(() => document.querySelector(`[data-qid="${first.id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" })); }
      else if (formErrors.redirect || formErrors.limit) { setSelectedId(null); setPanel("form"); }
      toast({ title: "Fix these before saving", description: formErrors.name ?? formErrors.questions ?? formErrors.basics ?? formErrors.redirect ?? formErrors.limit ?? `${problems.size} ${problems.size === 1 ? "question needs" : "questions need"} attention.`, variant: "destructive" });
      return;
    }
    save.mutate(cur);
  }, [canEdit, save, blocked, fields, problems, formErrors]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); doSave(); } };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, [doSave]);
  useEffect(() => {
    if (!dirty) return;
    const on = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", on); return () => window.removeEventListener("beforeunload", on);
  }, [dirty]);
  const go = (to: string) => { if (dirty) setLeaving(to); else setLocation(to); };

  /* ---------- states before the editor appears ---------- */
  if (!isNew && !templateId) return <Centered title="This form link is not valid." action={() => setLocation("/forms")} actionLabel="Back to forms" />;
  if (!isNew && isError) return <Centered title="This form could not be opened." body="It may have been deleted, or the connection dropped." action={() => setLocation("/forms")} actionLabel="Back to forms" />;
  if (!isNew && (isLoading || !saved)) return (
    <div role="status" aria-label="Opening the form" className="lp-root fixed inset-0 z-50 flex items-center justify-center bg-[var(--lp-paper)]"><Loader2 aria-hidden className="h-7 w-7 animate-spin text-[var(--lp-green)]" /></div>
  );

  const blockWhen = (f: FormField) => {
    const w = f.settings?.showWhen; if (!w) return null;
    const src = fields.find((x) => x.id === w.fieldId);
    const op = w.operator === "equals" ? "is" : w.operator === "notEquals" ? "is not" : w.operator === "contains" ? "contains" : "is empty";
    return `Shown only when “${src?.label || "a question"}” ${op}${w.operator === "empty" ? "" : ` “${w.value ?? ""}”`}`;
  };
  let pageNo = 1;
  const inspector = selected && panel === "question" ? (
    <>
      <PanelHead title={isLayout(selected.type) ? TYPE_BY_ID[selected.type].label : "Question"} sub={TYPE_BY_ID[selected.type].label} Icon={TYPE_BY_ID[selected.type].Icon} onClose={() => { setSelectedId(null); setPanel("form"); }} closeLabel="Done" />
      <div className="px-5 pb-8 pt-4">
        <QuestionInspector ref={labelRef} field={selected} others={fields.slice(0, Math.max(0, selectedIdx))} locked={locked} labelError={attempted ? problems.get(selected.id) ?? null : null} onChange={(p) => patch(selected.id, p)} />
        {!locked && (
          <div className="mt-6 flex flex-wrap gap-2 border-t border-[var(--lp-line)] pt-4">
            {selected.type !== "pagebreak" && <button type="button" className={`${smallBtn} border border-[var(--lp-line-strong)]`} onClick={() => duplicate(selected.id)}>Duplicate</button>}
            <button type="button" className={`${smallBtn} border border-[var(--lp-line-strong)] !text-[var(--lp-signal)]`} onClick={() => remove(selected.id)}>Delete</button>
          </div>
        )}
      </div>
    </>
  ) : (
    <>
      <PanelHead title="Form settings" sub="Applies to the whole form" Icon={Settings2} />
      <div className="px-5 pb-8 pt-4"><FormInspector settings={settings} onChange={settingsPatch} locked={locked} redirectError={attempted ? formErrors.redirect : null} limitError={attempted ? formErrors.limit : null} /></div>
    </>
  );

  return (
    <div className="lp-root fixed inset-0 z-50 flex flex-col bg-[var(--lp-paper)] text-[var(--lp-ink)]">
      {/* top bar */}
      <header className="flex shrink-0 items-center gap-2 border-b border-[var(--lp-line)] bg-[var(--lp-paper)] px-3 py-2.5 sm:gap-3 sm:px-5">
        <button type="button" onClick={() => go("/forms")} className={`${topBtn} !border-transparent !bg-transparent !px-2 hover:!bg-[rgba(22,20,15,0.06)]`} aria-label="Back to forms"><ArrowLeft aria-hidden className="h-4 w-4" /><span className="hidden sm:inline">Forms</span></button>
        <div className="min-w-0 flex-1">
          <p className="lp-serif truncate text-[22px] leading-none sm:text-[26px]">{name.trim() || (isNew ? "New form" : "Untitled form")}</p>
          <p className="mt-1 hidden items-center gap-2 text-[12px] text-[var(--lp-muted)] sm:flex" role="status">
            {save.isPending ? "Saving…" : !canEdit ? "You can look, but not change this form" : dirty || isNew ? <><span aria-hidden className="h-[6px] w-[6px] rounded-full bg-[var(--lp-amber)]" />{isNew ? "Not saved yet" : "Unsaved changes"}</> : <><span aria-hidden className="h-[6px] w-[6px] rounded-full bg-[var(--lp-green)]" />All changes saved</>}
            {live.length > 0 && <span className="text-[var(--lp-green)]">· Live on {live.length} {live.length === 1 ? "job" : "jobs"}</span>}
          </p>
        </div>
        <button type="button" className={topBtn} onClick={() => setPreviewing(true)} aria-label="Preview"><Eye aria-hidden className="h-4 w-4" /><span className="hidden md:inline">Preview</span></button>
        {!isNew && <button type="button" className={topBtn} onClick={() => setSharing(true)} aria-label="Share"><Share2 aria-hidden className="h-4 w-4" /><span className="hidden md:inline">Share</span></button>}
        {!isNew && <button type="button" className={`${topBtn} hidden sm:inline-flex`} onClick={() => go(`/forms/${templateId}/responses`)} aria-label="Responses"><ClipboardList aria-hidden className="h-4 w-4" /><span className="hidden md:inline">Responses</span></button>}
        {canEdit && (
          <button type="button" onClick={doSave} disabled={save.isPending || (!isNew && !dirty)} title="Save (Ctrl+S)"
            className="lp-focus inline-flex h-9 items-center gap-2 rounded-[3px] bg-[var(--lp-green)] px-4 text-[14px] font-medium text-[var(--lp-paper)] transition-colors hover:bg-[#173d2f] disabled:bg-[rgba(30,77,59,0.45)]">
            {save.isPending ? <><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Saving…</> : isNew ? "Create form" : "Save"}
          </button>
        )}
      </header>

      {(live.length > 0 || !canEdit) && (
        <div className="shrink-0 border-b border-[var(--lp-line)] bg-[var(--lp-green-soft)] px-4 py-2 text-[13px] leading-relaxed text-[var(--lp-ink-2)] sm:px-5" role="note">
          {!canEdit ? "You have view-only access to forms. Ask a project manager or above to make changes."
            : locked ? `This form is live on ${live.length} ${live.length === 1 ? "job" : "jobs"}. Only a director or above can change its questions or settings. You can still rename it.`
            : `This form is live on ${live.length} ${live.length === 1 ? "job" : "jobs"} (${live.slice(0, 2).map((j) => j.title).join(", ")}${live.length > 2 ? ` and ${live.length - 2} more` : ""}). Saved changes reach applicants straight away.`}
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[272px_minmax(0,1fr)_344px]">
        {/* add questions */}
        <aside aria-label="Add a question" className="hidden overflow-y-auto border-r border-[var(--lp-line)] px-3 py-4 lg:block">
          <h2 className="mb-3 px-1.5 text-[13px] font-semibold">Add a question</h2>
          <Palette onAdd={(t) => addAt(t)} disabled={locked} />
        </aside>

        {/* the form itself */}
        <main className="min-h-0 overflow-y-auto bg-[var(--lp-paper-2)] pb-20 lg:pb-0" aria-label="The form">
          <FormSheet settings={settings} className="!min-h-full">
            {basics.length > 0 && fields.length > 0 && !locked && (
              <div role="note" className="-mx-1 mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[4px] bg-[#fbf0d6] px-4 py-3 text-[13px] leading-relaxed text-[#6b4a0f]">
                <span className="min-w-0 flex-1">Applicants cannot submit without a name and an email address, so this form can't be saved yet. It has no {basics.join(" and no ")}.</span>
                <span className="flex gap-2">
                  {basics.includes("a name question") && <button type="button" onClick={() => addBasic("name")} className="lp-focus rounded-[3px] border border-[#b7791f] px-2.5 py-1 font-medium hover:bg-[rgba(183,121,31,0.12)]">Add name</button>}
                  {basics.includes("an email question") && <button type="button" onClick={() => addBasic("email")} className="lp-focus rounded-[3px] border border-[#b7791f] px-2.5 py-1 font-medium hover:bg-[rgba(183,121,31,0.12)]">Add email</button>}
                </span>
              </div>
            )}
            <div className="mb-7">
              <input aria-label="Form title" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} placeholder="Untitled form" readOnly={!canEdit} aria-invalid={(attempted && !!formErrors.name) || undefined}
                onFocus={() => { setSelectedId(null); setPanel("form"); }}
                className={`block w-full rounded-[3px] bg-transparent px-1 py-0.5 -mx-1 text-[30px] font-semibold leading-[1.1] tracking-[-0.01em] outline-none placeholder:text-[color-mix(in_srgb,var(--f-muted)_70%,transparent)] focus:bg-[color-mix(in_srgb,var(--f-ink)_5%,transparent)] ${attempted && formErrors.name ? "shadow-[0_0_0_2px_#c8442b]" : ""}`} />
              {attempted && formErrors.name && <p role="alert" className="mt-1 text-[13px]" style={{ color: "#c8442b" }}>{formErrors.name}</p>}
              <textarea aria-label="Form description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={2} readOnly={!canEdit} placeholder="Add a short introduction for applicants (optional)"
                onFocus={() => { setSelectedId(null); setPanel("form"); }}
                className="mt-2 block w-full resize-none rounded-[3px] bg-transparent px-1 py-0.5 -mx-1 text-[15px] leading-relaxed text-[var(--f-muted)] outline-none placeholder:text-[color-mix(in_srgb,var(--f-muted)_65%,transparent)] focus:bg-[color-mix(in_srgb,var(--f-ink)_5%,transparent)]" />
            </div>

            {fields.length === 0 ? (
              <div className="rounded-[4px] border border-dashed px-6 py-12 text-center" style={{ borderColor: "var(--f-line)" }}>
                <p className="text-[16px] font-medium">No questions yet</p>
                <p className="mt-1 text-[14px] text-[var(--f-muted)]">{wide ? "Choose a question type on the left to add it here." : "Tap “Add question” below to begin."}</p>
                {attempted && formErrors.questions && <p role="alert" className="mt-2 text-[13px]" style={{ color: "#c8442b" }}>{formErrors.questions}</p>}
              </div>
            ) : (
              <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[lockToColumn]} onDragEnd={dragEnd}>
                <SortableContext items={fields.map((f) => f.id)} strategy={verticalListSortingStrategy}>
                  <div className="space-y-1">
                    {fields.map((f, i) => {
                      if (f.type === "pagebreak") pageNo += 1;
                      return <QuestionBlock key={f.id} field={f} page={f.type === "pagebreak" ? pageNo : undefined} selected={selectedId === f.id} problem={attempted ? problems.get(f.id) ?? null : null} when={blockWhen(f)} locked={locked}
                        first={i === 0} last={i === fields.length - 1} onSelect={() => select(f.id)} onMove={(d) => move(f.id, d)} onDuplicate={() => duplicate(f.id)} onDelete={() => remove(f.id)} />;
                    })}
                  </div>
                </SortableContext>
              </DndContext>
            )}
            {fields.length > 0 && (
              <div aria-hidden className="mt-8 flex justify-end border-t pt-5" style={{ borderColor: "var(--f-line)" }}>
                <span className="inline-flex h-11 items-center px-6 text-[14px] font-medium" style={{ background: "var(--f-accent)", color: "var(--f-accent-on)", borderRadius: "var(--f-radius)" }}>{pageNo > 1 ? "Next" : "Submit application"}</span>
              </div>
            )}
          </FormSheet>
        </main>

        {/* settings of the selection, or of the form */}
        <aside aria-label="Settings" className="hidden overflow-y-auto border-l border-[var(--lp-line)] lg:block">{inspector}</aside>
      </div>

      {/* phones and tablets: two buttons, and the panels slide up */}
      {!wide && canEdit && (
        <div className="fixed inset-x-0 bottom-0 z-10 flex gap-2 border-t border-[var(--lp-line)] bg-[var(--lp-paper)] px-3 py-2.5">
          <button type="button" disabled={locked} onClick={() => setAddOpen(true)} className="lp-focus inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-[3px] bg-[var(--lp-green)] text-[14px] font-medium text-[var(--lp-paper)] disabled:opacity-50"><Plus aria-hidden className="h-4 w-4" />Add question</button>
          <button type="button" onClick={() => { setSelectedId(null); setPanel("form"); setSettingsOpen(true); }} className="lp-focus inline-flex h-11 items-center justify-center gap-2 rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-4 text-[14px] font-medium"><Settings2 aria-hidden className="h-4 w-4" />Settings</button>
        </div>
      )}
      <Sheet open={!wide && addOpen} onOpenChange={setAddOpen}>
        <SheetContent side="bottom" className="lp-root max-h-[85vh] overflow-y-auto rounded-t-[10px] border-[var(--lp-line-strong)] bg-[var(--lp-paper)] px-4 pb-8 text-[var(--lp-ink)]">
          <SheetHeader className="mb-3 text-left"><SheetTitle className="lp-serif text-[28px] font-normal">Add a question</SheetTitle><SheetDescription className="sr-only">Choose the kind of question to add</SheetDescription></SheetHeader>
          <Palette onAdd={(t) => addAt(t)} onDone={() => setAddOpen(false)} />
        </SheetContent>
      </Sheet>
      <Sheet open={!wide && (selectedId !== null || settingsOpen)} onOpenChange={(o) => { if (!o) { setSelectedId(null); setPanel("form"); setSettingsOpen(false); } }}>
        <SheetContent side="bottom" className="lp-root max-h-[88vh] overflow-y-auto rounded-t-[10px] border-[var(--lp-line-strong)] bg-[var(--lp-paper)] p-0 text-[var(--lp-ink)]">
          <SheetHeader className="sr-only"><SheetTitle>{selected ? "Question settings" : "Form settings"}</SheetTitle><SheetDescription>Change how this part of the form works</SheetDescription></SheetHeader>
          {inspector}
        </SheetContent>
      </Sheet>

      {previewing && <PreviewDialog open onOpenChange={setPreviewing} name={name} description={description} fields={fields} settings={settings} />}
      {sharing && templateId && <ShareDialog open onOpenChange={setSharing} form={{ id: templateId, name, isDefault: !!template?.isDefault, settings }} jobs={used} />}

      <AlertDialog open={leaving !== null} onOpenChange={(o) => { if (!o) setLeaving(null); }}>
        <AlertDialogContent className="lp-root w-[calc(100vw-1.5rem)] gap-0 rounded-[6px] border-[var(--lp-line-strong)] bg-[var(--lp-paper)] p-0 text-[var(--lp-ink)] sm:max-w-[460px] sm:rounded-[6px]">
          <AlertDialogHeader className="space-y-3 px-6 pb-5 pt-6 text-left">
            <AlertDialogTitle className="lp-serif text-[30px] font-normal leading-tight tracking-normal">Leave without saving?</AlertDialogTitle>
            <AlertDialogDescription className="text-[14px] leading-relaxed text-[var(--lp-ink-2)]">Your latest changes to this form have not been saved. If you leave now they are lost.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className={`${footerCls} space-x-0`}>
            <button type="button" className={btnQuiet} onClick={() => setLeaving(null)}>Keep editing</button>
            <button type="button" className={btnDanger} onClick={() => { const to = leaving!; setLeaving(null); setSaved(cur); setTimeout(() => setLocation(to), 0); }}>Leave without saving</button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function PanelHead({ title, sub, Icon, onClose, closeLabel }: { title: string; sub: string; Icon: React.ComponentType<{ className?: string }>; onClose?: () => void; closeLabel?: string }) {
  return (
    <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-[var(--lp-line)] bg-[var(--lp-paper)] px-5 py-3.5">
      <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[3px] bg-[var(--lp-green-soft)] text-[var(--lp-green)]"><Icon className="h-[18px] w-[18px]" /></span>
      <div className="min-w-0 flex-1"><h2 className="truncate text-[15px] font-semibold leading-tight">{title}</h2><p className="truncate text-[12px] text-[var(--lp-muted)]">{sub}</p></div>
      {onClose && <button type="button" onClick={onClose} className="lp-focus inline-flex h-8 items-center gap-1 rounded-[3px] px-2.5 text-[13px] font-medium text-[var(--lp-ink-2)] hover:bg-[rgba(22,20,15,0.07)]"><X aria-hidden className="h-4 w-4" />{closeLabel}</button>}
    </div>
  );
}

function Centered({ title, body, action, actionLabel }: { title: string; body?: string; action: () => void; actionLabel: string }) {
  return (
    <div className="lp-root fixed inset-0 z-50 flex items-center justify-center bg-[var(--lp-paper)] p-6 text-center text-[var(--lp-ink)]">
      <div role="alert"><h1 className="lp-serif text-[34px] leading-tight">{title}</h1>{body && <p className="mx-auto mt-2 max-w-[40ch] text-[14px] text-[var(--lp-muted)]">{body}</p>}<button type="button" onClick={action} className={`${btnPrimary} mt-5`}>{actionLabel}</button></div>
    </div>
  );
}
