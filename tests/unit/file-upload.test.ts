import { describe, it, expect } from "vitest";
import { validateMimeType } from "../../server/security/file-upload";

describe("validateMimeType", () => {
  it("accepts a real PDF header", async () => {
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
    expect(await validateMimeType(pdf, "cv.pdf")).toBe(true);
  });
  it("rejects a non-PDF renamed to .pdf", async () => {
    expect(await validateMimeType(Buffer.from("hello world, not a pdf"), "cv.pdf")).toBe(false);
  });
  it("rejects a PDF with a wrong extension", async () => {
    expect(await validateMimeType(Buffer.from("%PDF-1.4\n"), "cv.exe")).toBe(false);
  });
  it("rejects HTML renamed to .pdf", async () => {
    expect(await validateMimeType(Buffer.from("<html><script>alert(1)</script></html>"), "cv.pdf")).toBe(false);
  });
});
