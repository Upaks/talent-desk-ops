import { useState, type ReactNode } from "react";
import { Check, Copy, Loader2, RefreshCw, Upload } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Switch } from "@/components/ui/switch";
import { btnDanger, btnOutline, btnPrimary, btnQuiet, field, hintCls, labelCls } from "@/components/jobs/jobs-ui";
import type { ImportSource } from "./import-wizard";
import type { Def } from "./catalog";
import { STATE_LABEL, stateOf, type Integration, type useIntegrations } from "./use-integrations";
import AvailabilityEditor from "./availability-editor";

type Api = ReturnType<typeof useIntegrations>;

export function StatePill({ i, none = true }: { i?: Integration; none?: boolean }) {
  const s = stateOf(i);
  if (s === "none" && !none) return null;
  const tone = s === "on" ? "bg-[var(--lp-green-soft)] text-[var(--lp-green)]" : s === "error" ? "bg-[rgba(200,68,43,0.12)] text-[var(--lp-signal)]" : s === "paused" ? "bg-[rgba(183,121,31,0.15)] text-[#8a5a12]" : "bg-[rgba(22,20,15,0.06)] text-[var(--lp-muted)]";
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-[3px] px-2 py-0.5 text-[12px] font-medium ${tone}`}><span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />{STATE_LABEL[s]}</span>;
}

const H = ({ children }: { children: ReactNode }) => <h3 className="mb-2 text-[13px] font-semibold text-[var(--lp-ink)]">{children}</h3>;
const Block = ({ title, children }: { title: string; children: ReactNode }) => <section className="border-t border-[var(--lp-line)] py-5"><H>{title}</H>{children}</section>;
const List = ({ items }: { items: string[] }) => <ul className="space-y-1.5 text-[14px] leading-relaxed text-[var(--lp-ink-2)]">{items.map((t) => <li key={t} className="flex gap-2"><Check aria-hidden className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--lp-green)]" /><span>{t}</span></li>)}</ul>;

/** The secret is typed here, sent once, and never read back. */
function SecretForm({ def, i, api, onDone }: { def: Def; i?: Integration; api: Api; onDone: () => void }) {
  const [secret, setSecret] = useState("");
  const [cfg, setCfg] = useState<Record<string, string>>({ model: i?.config?.model ?? "", baseId: i?.config?.baseId ?? "", tableName: i?.config?.tableName ?? "" });
  const pending = api.saveService.isPending || api.calendly.isPending;
  // a key is needed to connect; once connected, settings such as the model can be changed without re-entering it
  const optional = i?.status === "connected" && (def.key === "openrouter" || def.key === "airtable");
  const label = def.key === "slack" ? "Incoming webhook address" : def.key === "calendly" ? "Personal Access Token" : "API key";
  const submit = () => {
    if (def.key === "calendly") api.calendly.mutate(secret.trim(), { onSuccess: () => { setSecret(""); onDone(); } });
    else api.saveService.mutate({ p: def.key as "slack" | "openrouter" | "ghl" | "airtable", secret, cfg, existing: i }, { onSuccess: () => { setSecret(""); onDone(); } });
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-4">
      <div>
        <label htmlFor="int-secret" className={labelCls}>{label}</label>
        <input id="int-secret" type="password" autoComplete="new-password" data-1p-ignore data-lpignore="true" name="integration-secret" value={secret} onChange={(e) => setSecret(e.target.value)} className={field}
          placeholder={def.key === "slack" ? "https://hooks.slack.com/services/…" : i ? "Enter a new one to replace the saved one" : ""} />
        <p className={hintCls}>Stored encrypted. It cannot be shown again{i?.status === "connected" && def.key !== "calendly" ? "; leave this empty to keep the saved one" : ""}.</p>
      </div>
      {def.key === "openrouter" && <div><label htmlFor="int-model" className={labelCls}>Model (optional)</label><input id="int-model" value={cfg.model} onChange={(e) => setCfg({ ...cfg, model: e.target.value })} className={field} /></div>}
      {def.key === "airtable" && <>
        <div><label htmlFor="int-base" className={labelCls}>Base id (starts with app)</label><input id="int-base" value={cfg.baseId} onChange={(e) => setCfg({ ...cfg, baseId: e.target.value })} className={field} /></div>
        <div><label htmlFor="int-table" className={labelCls}>Table name</label><input id="int-table" value={cfg.tableName} onChange={(e) => setCfg({ ...cfg, tableName: e.target.value })} className={field} /></div>
      </>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending || (!secret.trim() && !optional) || (def.key === "airtable" && !/^app[A-Za-z0-9]{10,30}$/.test(cfg.baseId.trim()))} className={btnPrimary}>{pending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}{i?.status === "connected" ? "Save changes" : "Connect"}</button>
        {i?.status === "connected" && <button type="button" onClick={onDone} className={btnQuiet}>Cancel</button>}
      </div>
    </form>
  );
}

export default function IntegrationSheet({ def, i, api, onClose, onImport }: { def: Def | null; i?: Integration; api: Api; onClose: () => void; onImport: (s: ImportSource) => void }) {
  const [editing, setEditing] = useState(false);
  const [askRemove, setAskRemove] = useState(false);
  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => api.toast({ title: "Booking link copied" }), () => api.toast({ title: "Could not copy", description: "Select the link and copy it by hand.", variant: "destructive" }));
  const open = !!def;
  const close = () => { setEditing(false); onClose(); };
  const s = stateOf(i);
  const connected = i?.status === "connected";
  const bookUrl = i?.bookingSlug ? `${window.location.origin}/book/${encodeURIComponent(i.bookingSlug)}` : null;
  const googleKind = def?.key === "google-calendar" ? "google" : def?.key === "gmail" ? "gmail" : "sheets";

  return (
    <>
      <Sheet open={open} onOpenChange={(o) => { if (!o) close(); }}>
        <SheetContent side="right" className="lp-root flex w-full flex-col gap-0 overflow-y-auto border-l border-[var(--lp-line-strong)] bg-[var(--lp-paper)] p-0 text-[var(--lp-ink)] sm:max-w-[520px]">
          {def && (
            <>
              <SheetHeader className="space-y-3 px-6 pb-5 pr-14 pt-6 text-left">
                <div className="flex items-center gap-3">
                  <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] text-[var(--lp-green)]"><def.icon className="h-6 w-6" /></span>
                  <div className="min-w-0">
                    <SheetTitle className="lp-serif text-[30px] font-normal leading-none text-[var(--lp-ink)]">{def.name}</SheetTitle>
                    <p className="mt-1.5 text-[12px] text-[var(--lp-muted)]">{def.scope === "person" ? "Each person connects their own" : "Set up once for the whole workspace"}</p>
                  </div>
                </div>
                <SheetDescription className="text-[14px] leading-relaxed text-[var(--lp-muted)]">{def.blurb}</SheetDescription>
              </SheetHeader>

              <div className="px-6 pb-8">
                {def.how !== "tool" && (
                  <section aria-label="Connection" className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatePill i={i} />
                      {i && s !== "none" && (
                        <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[var(--lp-ink-2)]">
                          <Switch className="data-[state=checked]:bg-[var(--lp-green)]" disabled={api.toggle.isPending} checked={i.isEnabled} onCheckedChange={(v) => api.toggle.mutate({ id: i.id, isEnabled: v })} aria-describedby="pause-hint" />{i.isEnabled ? "On" : "Paused"}
                        </label>
                      )}
                    </div>
                    {i && s !== "none" && <p id="pause-hint" className={hintCls}>Pausing keeps the connection but HireOS stops using it until you turn it back on.</p>}
                    {s !== "error" && i?.lastError && <p className="mt-3 text-[13px] leading-relaxed text-[#8a5a12]">Last problem: {i.lastError}</p>}
                    {s === "error" && <p role="alert" className="mt-3 text-[13px] leading-relaxed text-[var(--lp-signal)]">{i?.lastError || "This connection stopped working."} Reconnect to fix it.</p>}
                    {i?.lastSyncedAt && <p className={hintCls}>Last used {new Date(i.lastSyncedAt).toLocaleString()}.</p>}

                    <div className="mt-4">
                      {def.how === "google" && (
                        <button type="button" disabled={api.google.isPending} onClick={() => api.google.mutate(googleKind)} className={btnPrimary}>
                          {api.google.isPending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}{s !== "none" ? "Reconnect with Google" : "Connect with Google"}
                        </button>
                      )}
                      {(def.how === "secret" || def.how === "calendly") && (editing || !connected
                        ? <SecretForm key={def.key} def={def} i={i} api={api} onDone={() => setEditing(false)} />
                        : <button type="button" onClick={() => setEditing(true)} className={btnOutline}>{def.how === "calendly" ? "Use a new token" : def.key === "slack" ? "Change webhook" : "Change settings or key"}</button>)}
                    </div>
                    {def.how === "google" && !connected && <p className={hintCls}>You will go to Google to approve access, then come straight back here.</p>}
                  </section>
                )}

                {def.how === "tool" && (
                  <section className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] p-4">
                    <button type="button" onClick={() => { close(); onImport({ kind: "csv" }); }} className={btnPrimary}><Upload aria-hidden className="h-4 w-4" />Import a CSV file</button>
                    <p className={hintCls}>Nothing is connected. You choose a file each time.</p>
                  </section>
                )}

                {connected && (def.key === "google-calendar" || def.key === "calendly") && i && (
                  <Block title="Your booking page">
                    {!bookUrl && <div className="mb-5"><button type="button" onClick={() => api.rotateSlug.mutate(i.id)} disabled={api.rotateSlug.isPending} className={btnOutline}>Create your booking link</button><p className={hintCls}>Candidates use this link to pick a time within the hours below.</p></div>}
                    {bookUrl && (
                      <div className="mb-5">
                        <label htmlFor="book-url" className={labelCls}>Booking link</label>
                        <div className="flex gap-2">
                          <input id="book-url" readOnly value={bookUrl} onFocus={(e) => e.currentTarget.select()} className={`${field} lp-mono !text-[13px]`} />
                          <button type="button" onClick={() => copy(bookUrl)} aria-label="Copy booking link" className={`${btnOutline} !h-11 w-11 !px-0`}><Copy aria-hidden className="h-4 w-4" /></button>
                          <RotateButton onConfirm={() => api.rotateSlug.mutate(i.id)} />
                        </div>
                        <p className={hintCls}>Share it with candidates. Making a new link stops the old one working.</p>
                      </div>
                    )}
                    <AvailabilityEditor id={i.id} />
                  </Block>
                )}
                {connected && def.key === "slack" && i && <Block title="Check it works"><button type="button" onClick={() => api.testSlack.mutate(i.id)} disabled={api.testSlack.isPending} className={btnOutline}>{api.testSlack.isPending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Send a test message</button></Block>}
                {connected && i?.isEnabled && def.key === "google-sheets" && <Block title="Use it"><button type="button" onClick={() => { close(); onImport({ kind: "sheets" }); }} className={btnOutline}><Upload aria-hidden className="h-4 w-4" />Import from a sheet</button></Block>}
                {connected && i?.isEnabled && (def.key === "ghl" || def.key === "airtable") && i && <Block title="Use it"><button type="button" onClick={() => { close(); onImport({ kind: "connector", integrationId: i.id, label: def.name }); }} className={btnOutline}><Upload aria-hidden className="h-4 w-4" />{def.key === "ghl" ? "Import contacts" : "Import records"}</button></Block>}

                <Block title="What it does"><List items={def.does} /></Block>
                <Block title="What HireOS can access"><List items={def.access} /></Block>
                <Block title="What you need"><p className="text-[14px] leading-relaxed text-[var(--lp-ink-2)]">{def.needs}</p></Block>

                {i && (
                  <Block title="Disconnect">
                    <p className="mb-3 text-[14px] leading-relaxed text-[var(--lp-ink-2)]">Removes this connection and its saved credentials from HireOS. This does not cancel access inside the other service, so to remove it fully also {def.how === "google" ? "remove HireOS from your Google account's third-party access list" : def.how === "calendly" ? "delete the token and the webhook in Calendly" : "delete the key or webhook in that service"}. You can connect again later.</p>
                    <button type="button" onClick={() => setAskRemove(true)} className={btnOutline}>Disconnect {def.name}</button>
                  </Block>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <AlertDialog open={askRemove} onOpenChange={setAskRemove}>
        <AlertDialogContent className="lp-root border-[var(--lp-line-strong)] bg-[var(--lp-paper)] text-[var(--lp-ink)]">
          <AlertDialogHeader>
            <AlertDialogTitle className="lp-serif text-[26px] font-normal">Disconnect {def?.name}?</AlertDialogTitle>
            <AlertDialogDescription className="text-[14px] leading-relaxed text-[var(--lp-muted)]">
              {def?.key === "calendly" ? "Connecting again later makes a new webhook in Calendly; delete the old one there. " : ""}{def?.key === "google-calendar" ? "Your booking link stops working and candidates can no longer book you. " : def?.key === "gmail" ? "Emails that need to go from your address will not send until you connect again. " : ""}
              The saved credentials are deleted from HireOS. Access inside the other service is not cancelled, so remove it there too if you want it gone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className={`${btnQuiet} mt-0`}>Keep it</AlertDialogCancel>
            <AlertDialogAction className={btnDanger} onClick={() => { if (i) api.remove.mutate(i.id, { onSuccess: close }); }}>Disconnect</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function RotateButton({ onConfirm }: { onConfirm: () => void }) {
  const [ask, setAsk] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAsk(true)} aria-label="Make a new booking link" className={`${btnOutline} !h-11 w-11 !px-0`}><RefreshCw aria-hidden className="h-4 w-4" /></button>
      <AlertDialog open={ask} onOpenChange={setAsk}>
        <AlertDialogContent className="lp-root border-[var(--lp-line-strong)] bg-[var(--lp-paper)] text-[var(--lp-ink)]">
          <AlertDialogHeader>
            <AlertDialogTitle className="lp-serif text-[26px] font-normal">Make a new booking link?</AlertDialogTitle>
            <AlertDialogDescription className="text-[14px] leading-relaxed text-[var(--lp-muted)]">The old link stops working straight away. Anyone you already sent it to will need the new one.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className={`${btnQuiet} mt-0`}>Keep the old one</AlertDialogCancel>
            <AlertDialogAction className={btnPrimary} onClick={onConfirm}>Make a new link</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
