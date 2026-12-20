import { describe, expect, it } from "vitest";
import { jobContract, jobContractIssues } from "../../client/src/lib/job-contract";

// A job exactly as the server sends it for a brand-new draft: UUID id, no description yet, nothing optional filled in.
const draft = {
  id: "0b1f3a52-7c1e-4a37-9d53-1f1d2c0e6a11", jobNumber: 7, title: "Backend Engineer", suggestedTitle: null, description: null,
  employmentType: null, department: null, urgency: null, skills: [], teamContext: null, status: "draft", hipeopleLink: null,
  expressReview: false, submittedBy: null, formTemplateId: null, postedAt: null, closedAt: null,
  createdAt: "2026-12-19T10:00:00.000Z", updatedAt: "2026-12-19T10:00:00.000Z", candidateCount: 0,
};

describe("job contract (what the jobs screens accept from the server)", () => {
  it("accepts a fresh draft: UUID id and no description (this used to raise 'Data validation error')", () => {
    expect(jobContractIssues(draft)).toEqual([]);
  });
  it("accepts a live, fully filled job", () => {
    expect(jobContract.safeParse({ ...draft, status: "active", description: "# Role\n- Build things", department: "Engineering", skills: ["Go"], postedAt: "2026-12-19T10:00:00.000Z", candidateCount: 4 }).success).toBe(true);
  });
  it("still reports genuinely broken data", () => {
    expect(jobContractIssues({ ...draft, id: 12 }).join()).toMatch(/id/);
    expect(jobContractIssues({ ...draft, status: "published" }).join()).toMatch(/status/);
    expect(jobContractIssues({ ...draft, title: undefined }).join()).toMatch(/title/);
  });
  it("ignores fields it does not know, so the server can add data without breaking the screens", () => {
    expect(jobContract.safeParse({ ...draft, somethingNew: 1 }).success).toBe(true);
  });
});
