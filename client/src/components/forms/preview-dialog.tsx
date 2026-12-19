import { useState } from "react";
import { Monitor, Smartphone } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { dialogCls, dialogHeaderCls, dialogTitleCls, dialogDescCls } from "@/components/jobs/jobs-ui";
import FormPreview from "./form-preview";
import type { FormField, FormSettings } from "./form-types";

/** Try the form the way an applicant would: real inputs, pages, required checks. Nothing is sent. */
export default function PreviewDialog({ open, onOpenChange, name, description, fields, settings }: {
  open: boolean; onOpenChange: (o: boolean) => void; name: string; description?: string; fields: FormField[]; settings?: FormSettings;
}) {
  const [device, setDevice] = useState<"computer" | "phone">("computer");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={`${dialogCls} h-[92vh] sm:max-w-[920px]`}>
        <DialogHeader className={`${dialogHeaderCls} flex-row items-end justify-between gap-4 space-y-0`}>
          <div className="min-w-0 space-y-2">
            <DialogTitle className={dialogTitleCls}>Preview</DialogTitle>
            <DialogDescription className={dialogDescCls}>Fill it in as an applicant would. Nothing you type here is saved or sent.</DialogDescription>
          </div>
          <div role="group" aria-label="Screen size" className="hidden shrink-0 rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] p-0.5 sm:flex">
            {([["computer", "Computer", Monitor], ["phone", "Phone", Smartphone]] as const).map(([v, label, Icon]) => (
              <button key={v} type="button" aria-pressed={device === v} onClick={() => setDevice(v)}
                className={`lp-focus inline-flex h-8 items-center gap-1.5 rounded-[2px] px-3 text-[13px] font-medium transition-colors ${device === v ? "bg-[var(--lp-green)] text-[var(--lp-paper)]" : "text-[var(--lp-ink-2)] hover:bg-[rgba(22,20,15,0.06)]"}`}>
                <Icon aria-hidden className="h-4 w-4" />{label}
              </button>
            ))}
          </div>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--lp-paper-2)] p-3 sm:p-6">
          <div className={`mx-auto overflow-hidden rounded-[6px] border border-[var(--lp-line-strong)] shadow-[0_8px_24px_rgba(22,20,15,0.1)] transition-[max-width] duration-300 ${device === "phone" ? "max-w-[390px]" : "max-w-[760px]"}`}>
            <FormPreview key={`${device}`} name={name} description={description} fields={fields} settings={settings} />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
