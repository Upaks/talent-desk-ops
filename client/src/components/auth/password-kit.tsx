import { useState } from "react";
import { Check, Copy, Eye, EyeOff, Sparkles } from "lucide-react";

/** The same rules the server enforces (12 to 128 characters, upper, lower, number, symbol). */
export const PASSWORD_RULES: { label: string; ok: (p: string) => boolean }[] = [
  { label: "At least 12 characters", ok: (p) => p.length >= 12 },
  { label: "An uppercase and a lowercase letter", ok: (p) => /[A-Z]/.test(p) && /[a-z]/.test(p) },
  { label: "A number", ok: (p) => /[0-9]/.test(p) },
  { label: "A symbol, like ! or ?", ok: (p) => /[^A-Za-z0-9]/.test(p) },
];
/** Put on password inputs: when the text is shown, spellcheck and autocorrect must not see it. */
export const PASSWORD_ATTRS = { spellCheck: false, autoCapitalize: "off", autoCorrect: "off" } as const;
export const passwordMeetsRules = (p: string) => p.length <= 128 && PASSWORD_RULES.every((r) => r.ok(p));

const COMMON = /(password|passw0rd|qwerty|letmein|welcome|admin|hireos|iloveyou|123456|abcdef)/i;
/** 0 = nothing typed, 1 = weak, 2 = fair, 3 = good, 4 = strong. A rough guide for the person typing, not a promise. */
export function passwordScore(p: string): { level: 0 | 1 | 2 | 3 | 4; label: string } {
  if (!p) return { level: 0, label: "" };
  if (!passwordMeetsRules(p)) return { level: 1, label: p.length > 128 ? "Too long" : "Weak: not all rules met yet" };
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length;
  const distinct = new Set(p).size;
  const weakPattern = COMMON.test(p) || /(.)\1{2,}/.test(p) || distinct < Math.ceil(p.length / 2.5);
  if (weakPattern || p.length < 14) return { level: 2, label: weakPattern ? "Fair: easy to guess" : "Fair: longer is stronger" };
  if (p.length >= 18 && classes === 4 && distinct >= 12) return { level: 4, label: "Strong" };
  return { level: 3, label: "Good" };
}

/** A password that meets every rule, from the browser's secure random generator. Easily confused characters are left out. */
export function generatePassword(): string {
  for (let tries = 0; tries < 50; tries++) { const p = generateOnce(); if (passwordScore(p).level >= 4) return p; } // skip the rare unlucky draw (a repeated run, a common word)
  return generateOnce();
}
function generateOnce(): string {
  const sets = ["abcdefghijkmnpqrstuvwxyz", "ABCDEFGHJKLMNPQRSTUVWXYZ", "23456789", "!@#$%^&*?-_=+"];
  const all = sets.join("");
  const pick = (chars: string) => { // no modulo bias
    const lim = Math.floor(0x100000000 / chars.length) * chars.length, b = new Uint32Array(1);
    do crypto.getRandomValues(b); while (b[0] >= lim);
    return chars[b[0] % chars.length];
  };
  const out = sets.map(pick);
  while (out.length < 18) out.push(pick(all));
  for (let i = out.length - 1; i > 0; i--) { // shuffle
    const b = new Uint32Array(1); const lim = Math.floor(0x100000000 / (i + 1)) * (i + 1);
    do crypto.getRandomValues(b); while (b[0] >= lim);
    const j = b[0] % (i + 1); [out[i], out[j]] = [out[j], out[i]];
  }
  return out.join("");
}

const BAR = ["", "bg-[var(--lp-signal)]", "bg-[var(--lp-amber)]", "bg-[var(--lp-green)]", "bg-[var(--lp-green)]"];
/** Four-segment strength gauge with the rules ticked off as they are met. */
export function PasswordMeter({ value }: { value: string }) {
  const s = passwordScore(value);
  return (
    <div className="mt-2">
      <div className="flex items-center gap-3">
        <div className="flex flex-1 gap-1" role="img" aria-label={s.level ? `Password strength: ${s.label}` : "Password strength"}>
          {[1, 2, 3, 4].map((i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${s.level >= i ? BAR[s.level] : "bg-[var(--lp-line-strong)]"}`} />)}
        </div>
        <span aria-live="polite" className="text-right text-[12.5px] text-[var(--lp-muted)]">{s.label}</span>
      </div>
      <ul className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
        {PASSWORD_RULES.map((r) => {
          const ok = r.ok(value);
          return <li key={r.label} className={`flex items-center gap-1.5 text-[13px] ${ok ? "text-[var(--lp-green)]" : "text-[var(--lp-muted)]"}`}><Check aria-hidden className={`h-3.5 w-3.5 ${ok ? "" : "opacity-30"}`} />{r.label}<span className="sr-only">{ok ? " (done)" : " (not yet)"}</span></li>;
        })}
      </ul>
    </div>
  );
}

/** "Show passwords" switch and "Suggest a strong password" button. `onPick` receives the suggestion; the caller fills both fields. */
export function PasswordTools({ show, onToggle, onPick, suggestion }: { show: boolean; onToggle: () => void; onPick: (p: string) => void; suggestion: string }) {
  const [copied, setCopied] = useState(false);
  const btn = "lp-focus inline-flex items-center gap-1.5 text-[13.5px] text-[var(--lp-muted)] transition-colors hover:text-[var(--lp-ink)]";
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <button type="button" className={btn} aria-pressed={show} onClick={onToggle}>{show ? <EyeOff aria-hidden className="h-4 w-4" /> : <Eye aria-hidden className="h-4 w-4" />}Show password</button>
        <button type="button" className={btn} onClick={async () => { const p = generatePassword(); setCopied(false); onPick(p); try { await navigator.clipboard.writeText(p); setCopied(true); } catch { /* blocked: it is shown on screen to copy by hand */ } }}><Sparkles aria-hidden className="h-4 w-4" />Suggest a strong password</button>
        {suggestion && (
          <button type="button" className={btn} onClick={async () => { try { await navigator.clipboard.writeText(suggestion); setCopied(true); } catch { /* clipboard blocked: the password is visible to copy by hand */ } }}>
            <Copy aria-hidden className="h-4 w-4" />{copied ? "Copied" : "Copy it"}
          </button>
        )}
      </div>
      {suggestion && <p role="status" className="mt-2 text-[13px] leading-relaxed text-[var(--lp-muted)]">Fields are filled in and shown{copied ? ", and the password is copied" : ""}. Save it in your password manager now: it can't be shown again after you leave this page.</p>}
    </div>
  );
}
