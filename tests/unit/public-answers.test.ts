import { describe, expect, it } from "vitest";
import { checkAnswers } from "../../server/v2/public";

const box = { id: "agree", type: "checkbox", label: "I agree", required: true } as any;
describe("checkAnswers: single yes/no checkbox", () => {
  it("a required box must be ticked", () => {
    expect(checkAnswers([box], { agree: false }).ok).toBe(false);
    expect(checkAnswers([box], {}).ok).toBe(false);
    expect(checkAnswers([box], { agree: true }).ok).toBe(true);
  });
  it("an optional box may be left unticked and is dropped", () => {
    const r = checkAnswers([{ ...box, required: false }], { agree: false });
    expect(r).toEqual({ ok: true, clean: {} });
  });
  it("a box with options is unchanged", () => {
    const list = { id: "x", type: "checkbox", label: "x", required: true, options: ["a", "b"] } as any;
    expect(checkAnswers([list], { x: ["a"] }).ok).toBe(true);
    expect(checkAnswers([list], { x: [] }).ok).toBe(false);
  });
});
