import { describe, expect, it } from "vitest";
import { generatePassword, passwordMeetsRules, passwordScore } from "../../client/src/components/auth/password-kit";

describe("password kit", () => {
  it("every suggestion meets the rules and is long", () => {
    for (let i = 0; i < 200; i++) { const p = generatePassword(); expect(passwordMeetsRules(p)).toBe(true); expect(p.length).toBe(18); expect(passwordScore(p).level).toBe(4); }
  });
  it("suggestions differ", () => { expect(new Set(Array.from({ length: 50 }, generatePassword)).size).toBe(50); });
  it("scores weak, fair, good and strong", () => {
    expect(passwordScore("").level).toBe(0);
    expect(passwordScore("abc").level).toBe(1);
    expect(passwordScore("Password123!!").level).toBe(2); // meets the rules but is a common word
    expect(passwordScore("Tr1cky-Horse9").level).toBe(2); // 13 characters
    expect(passwordScore("Tr1cky-Horse9-Stapl").level).toBeGreaterThanOrEqual(3);
  });
  it("matches the server rules", () => {
    expect(passwordMeetsRules("Abcdefghij1!")).toBe(true);
    expect(passwordMeetsRules("Abcdefghij1")).toBe(false);
    expect(passwordMeetsRules("abcdefghij1!")).toBe(false);
    expect(passwordMeetsRules("A".repeat(129) + "a1!")).toBe(false);
  });
});
