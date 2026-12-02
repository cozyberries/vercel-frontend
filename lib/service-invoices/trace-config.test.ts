import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("next.config.mjs file tracing", () => {
  const cfg = readFileSync(join(process.cwd(), "next.config.mjs"), "utf8");

  it("ships the invoice fonts with the services PDF route", () => {
    expect(cfg).toMatch(/'\/api\/admin\/services\/\*\*':\s*\[[^\]]*'\.\/lib\/service-invoices\/fonts\/\*\*'/);
  });

  it("keeps the bill route's standard fonts", () => {
    expect(cfg).toContain("'/bill/**'");
  });

  it("keeps pdf.js out of the service worker precache", () => {
    expect(cfg).toContain("/pdf\\.worker/");
    expect(cfg).toContain("/[\\\\/]pdfjs[-.]/");
    const pdf = readFileSync(join(process.cwd(), "components/admin/services/PdfPreview.tsx"), "utf8");
    expect(pdf).toContain('webpackChunkName: "pdfjs"');
  });
});
