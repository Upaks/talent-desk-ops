import { Menu } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import Sidebar from "./sidebar";

export default function MobileHeader({ title }: { title: string }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => { setOpen(false); trigger.current?.focus(); }, []);
  return (
    <>
      <div className="lp-root md:hidden border-b border-[var(--lp-line)] bg-[var(--lp-paper-2)]">
        <div className="flex items-center justify-between px-4 py-3">
          <span className="inline-flex items-baseline gap-2">
            <span aria-hidden className="inline-block h-[11px] w-[11px] bg-[var(--lp-green)]" />
            <span className="lp-serif text-[24px] leading-none">{title}</span>
          </span>
          <button type="button" ref={trigger} onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open} className="lp-focus rounded-[3px] p-2 text-[var(--lp-ink)]">
            <Menu className="h-6 w-6" />
          </button>
        </div>
      </div>
      {open && <Sidebar mobileMenuOpen onCloseMobileMenu={close} />}
    </>
  );
}
