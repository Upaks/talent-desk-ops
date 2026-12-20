import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { apiJson } from "@/lib/queryClient";

/**
 * The email exactly as a candidate receives it: the server builds it with the same code as real emails and sample details.
 * It is shown in a locked frame (no scripts, no navigation), so nothing inside it can act on this page.
 */
export default function EmailPreview({ tplKey, subject, body, senderName }: { tplKey: string; subject: string; body: string; senderName?: string }) {
  const [state, setState] = useState<{ subject: string; html: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(true);
  const [height, setHeight] = useState(520);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => { setState(null); setFailed(false); }, [tplKey]); // never show the previous email while the next one loads
  useEffect(() => {
    let current = true;
    setBusy(true);
    const t = setTimeout(async () => {
      try {
        const r = await apiJson<{ subject: string; html: string }>("POST", "/api/email-templates/preview", { key: tplKey, subject, body, ...(senderName ? { senderName } : {}) });
        if (current) { setState(r); setFailed(false); }
      } catch { if (current) setFailed(true); }
      finally { if (current) setBusy(false); }
    }, 450); // wait for a pause in typing
    return () => { current = false; clearTimeout(t); };
  }, [tplKey, subject, body, senderName]);

  const fit = () => {
    try {
      const d = frame.current?.contentDocument;
      const h = d?.body?.scrollHeight; // the body, not the page: the page is never shorter than the frame, so it could not shrink
      if (h) setHeight(Math.min(Math.max(h + 4, 320), 1400));
    } catch { /* keep the default height */ }
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <h4 className="text-[13px] font-medium text-[var(--lp-ink-2)]">Preview as the candidate sees it</h4>
        <span role="status" className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--lp-muted)]">{busy && <><Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" />Updating</>}</span>
      </div>
      {state && (
        <div className="mt-2 rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-card)]">
          <p className="border-b border-[var(--lp-line)] px-4 py-2.5 text-[13.5px]"><span className="text-[var(--lp-muted)]">Subject: </span><span className="font-medium text-[var(--lp-ink)]">{state.subject}</span></p>
          {/* allow-same-origin only lets this page measure the frame; without allow-scripts nothing in it can run */}
          <iframe ref={frame} title="Email preview" sandbox="allow-same-origin" srcDoc={state.html} onLoad={fit} style={{ height }} className="block w-full border-0 bg-[#f4f1ea]" />
        </div>
      )}
      {!state && !failed && <div className="mt-2 flex h-40 items-center justify-center rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-paper-2)]"><Loader2 aria-label="Loading preview" className="h-5 w-5 animate-spin text-[var(--lp-muted)]" /></div>}
      {failed && <p role="alert" className="mt-2 text-[13.5px] text-[var(--lp-signal)]">The preview could not be loaded. Your wording is not affected.</p>}
      <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--lp-muted)]">Sample candidate, job and links. Real emails use the real details, and the links work. The call link in a confirmation appears only when the interview has one. Candidates also receive the plain-text words next to this version.</p>
    </div>
  );
}
