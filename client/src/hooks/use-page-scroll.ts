import { useEffect } from "react";

/** The app window itself does not scroll (the dashboard scrolls inside its own frame). Public pages call this so the whole page can scroll. */
export function usePageScroll() {
  useEffect(() => {
    const els = [document.documentElement, document.body, document.getElementById("root")].filter(Boolean) as HTMLElement[];
    const old = els.map((e) => e.style.overflow);
    els.forEach((e) => { e.style.overflow = "auto"; });
    return () => { els.forEach((e, i) => { e.style.overflow = old[i]; }); };
  }, []);
}
