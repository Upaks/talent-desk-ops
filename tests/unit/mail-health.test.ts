import { describe, it, expect, vi } from "vitest";
import { classifyMailError, createMailHealth, maskAddress } from "../../server/email/mail-health";

const msg = { to: "ada.lovelace@example.com", subject: "Reset your HireOS password", text: "SECRET-LINK https://x/y?token_hash=abc", html: "<p>SECRET-LINK</p>" };

describe("classifyMailError", () => {
  it("recognises the common failures", () => {
    expect(classifyMailError({ code: "EAUTH", responseCode: 535 }).kind).toBe("login");
    expect(classifyMailError({ code: "ETIMEDOUT" }).kind).toBe("unreachable");
    expect(classifyMailError({ code: "ECONNECTION" }).kind).toBe("unreachable");
    expect(classifyMailError({ code: "EENVELOPE", responseCode: 550 }).kind).toBe("sender");
    expect(classifyMailError({ responseCode: 421 }).kind).toBe("limit");
    expect(classifyMailError(new Error("weird")).kind).toBe("other");
    // Gmail's daily quota arrives as a 550: it is a limit, not a sender problem
    expect(classifyMailError({ responseCode: 550, message: "550 5.4.5 Daily user sending quota exceeded" }).kind).toBe("limit");
    expect(classifyMailError({ responseCode: 550, message: "550 5.1.1 User unknown" }).kind).toBe("recipient");
    expect(classifyMailError({ code: "ESOCKET", message: "error:0A00010B:SSL routines:wrong version number" }).hint).toContain("SMTP_SECURE");
    expect(classifyMailError({ message: "an accurate migrate message" }).kind).toBe("other"); // no loose substring matches
    expect(classifyMailError(undefined).kind).toBe("other");
  });
  it("masks addresses", () => {
    expect(maskAddress("ada.lovelace@example.com")).toBe("a***@example.com");
    expect(maskAddress("nonsense")).toBe("***");
  });
});

describe("mail health", () => {
  const boom = Object.assign(new Error("Invalid login"), { code: "EAUTH", responseCode: 535 });

  it("passes errors through unchanged and never logs the body, links or full address", async () => {
    const lines: string[] = [];
    const h = createMailHealth({ log: (m) => lines.push(m) });
    const m = h.wrap({ send: async () => { throw boom; } });
    await expect(m.send(msg)).rejects.toBe(boom);
    const all = lines.join("\n");
    expect(all).toContain("a***@example.com");
    expect(all).not.toContain("ada.lovelace");
    expect(all).not.toContain("SECRET-LINK");
    expect(all).not.toContain("token_hash");
  });

  it("alerts after three failures in a row, once, and again only after the quiet period", async () => {
    let t = 1_000_000; const alert = vi.fn(async () => {});
    const h = createMailHealth({ log: () => {}, alert, now: () => t, alertEveryMs: 60_000 });
    const m = h.wrap({ send: async () => { throw boom; } });
    for (let i = 0; i < 2; i++) await m.send(msg).catch(() => {});
    expect(alert).not.toHaveBeenCalled();
    await m.send(msg).catch(() => {});
    await Promise.resolve();
    expect(alert).toHaveBeenCalledTimes(1);
    expect(String(alert.mock.calls[0]?.[0])).toContain("SMTP_USER");
    await m.send(msg).catch(() => {}); await Promise.resolve();
    expect(alert).toHaveBeenCalledTimes(1);          // still inside the quiet period
    t += 61_000;
    await m.send(msg).catch(() => {}); await Promise.resolve();
    expect(alert).toHaveBeenCalledTimes(2);
  });

  it("one refused recipient is logged but never counts toward an alert", async () => {
    const alert = vi.fn(async () => {}); const lines: string[] = [];
    const bad = Object.assign(new Error("550 5.1.1 User unknown"), { responseCode: 550 });
    const h = createMailHealth({ log: (m) => lines.push(m), alert });
    const m = h.wrap({ send: async () => { throw bad; } });
    for (let i = 0; i < 5; i++) await m.send(msg).catch(() => {});
    await Promise.resolve();
    expect(alert).not.toHaveBeenCalled();
    expect(h.snapshot().failuresInARow).toBe(0);
    expect(lines.length).toBe(5);
  });

  it("flapping mail does not bypass the quiet period", async () => {
    let t = 1_000_000, fail = true; const alert = vi.fn(async () => {});
    const h = createMailHealth({ log: () => {}, alert, now: () => t, alertEveryMs: 60_000 });
    const m = h.wrap({ send: async () => { if (fail) throw boom; } });
    for (let cycle = 0; cycle < 3; cycle++) {
      fail = true; for (let i = 0; i < 3; i++) await m.send(msg).catch(() => {});
      fail = false; await m.send(msg); t += 1000;
    }
    await Promise.resolve();
    expect(alert).toHaveBeenCalledTimes(1);
  });

  it("a success resets the count", async () => {
    const alert = vi.fn(async () => {}); let fail = true;
    const h = createMailHealth({ log: () => {}, alert });
    const m = h.wrap({ send: async () => { if (fail) throw boom; } });
    await m.send(msg).catch(() => {}); await m.send(msg).catch(() => {});
    fail = false; await m.send(msg);
    fail = true; await m.send(msg).catch(() => {}); await m.send(msg).catch(() => {});
    await Promise.resolve();
    expect(alert).not.toHaveBeenCalled();
    expect(h.snapshot().failuresInARow).toBe(2);
  });

  it("a failing alert channel never breaks sending", async () => {
    const h = createMailHealth({ log: () => {}, alert: async () => { throw new Error("slack down"); } });
    const m = h.wrap({ send: async () => { throw boom; } });
    for (let i = 0; i < 3; i++) await expect(m.send(msg)).rejects.toBe(boom);
  });

  it("start-up check logs success or the reason", async () => {
    const lines: string[] = [];
    const h = createMailHealth({ log: (m) => lines.push(m) });
    await h.checkAtStart(async () => true);
    await h.checkAtStart(async () => { throw boom; });
    await h.checkAtStart(undefined);
    expect(lines[0]).toContain("working");
    expect(lines[1]).toContain("SMTP CHECK FAILED");
  });
});
