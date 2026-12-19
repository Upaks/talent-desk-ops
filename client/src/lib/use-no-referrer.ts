import { useEffect } from "react";

/** Pages reached through a secret link must not leak it to other sites: no Referer header while the page is open. */
export function useNoReferrer() {
  useEffect(() => {
    const m = document.createElement("meta");
    m.name = "referrer"; m.content = "no-referrer";
    document.head.appendChild(m);
    return () => { m.remove(); };
  }, []);
}
