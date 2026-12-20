import { useState } from "react";
import { Check, Copy, Link2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { btnOutline, btnPrimary, dialogCls, dialogDescCls, dialogHeaderCls, dialogTitleCls, footerCls } from "@/components/jobs/jobs-ui";
import { useToast } from "@/hooks/use-toast";

/** Shown when an invitation or offer was created but no email went out: the personal link can be passed on by hand. */
export default function BookingLinkDialog({ link, onClose, title = "Send this booking link yourself", description = "The invitation is saved, but no email went out. This personal link lets the candidate pick a time. Anyone with it can book, so share it only with them." }: { link: string | null; onClose: () => void; title?: string; description?: string }) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(link ?? ""); setCopied(true); window.setTimeout(() => setCopied(false), 2000); toast({ title: "Link copied" }); }
    catch { toast({ title: "Copy failed", description: "Select the link and copy it by hand.", variant: "destructive" }); }
  };
  return (
    <Dialog open={!!link} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className={`${dialogCls} sm:max-w-[520px]`}>
        <DialogHeader className={`${dialogHeaderCls} text-left`}>
          <DialogTitle className={`${dialogTitleCls} text-[30px]`}>{title}</DialogTitle>
          <DialogDescription className={dialogDescCls}>{description}</DialogDescription>
        </DialogHeader>
        <div className="px-6 py-5">
          <label htmlFor="private-link" className="mb-1.5 flex items-center gap-1.5 text-[13px] font-medium text-[var(--lp-ink-2)]"><Link2 aria-hidden className="h-3.5 w-3.5" />Private link</label>
          <input id="private-link" readOnly value={link ?? ""} onFocus={(e) => e.currentTarget.select()} className="lp-focus lp-mono h-11 w-full rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-3 text-[13px] text-[var(--lp-ink)]" />
        </div>
        <div className={footerCls}>
          <button type="button" onClick={onClose} className={`${btnOutline} h-11 px-5`}>Close</button>
          <button type="button" onClick={copy} className={btnPrimary}>{copied ? <Check aria-hidden className="h-4 w-4" /> : <Copy aria-hidden className="h-4 w-4" />}{copied ? "Copied" : "Copy link"}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
