import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Google's OAuth branding review requires the home page itself to link to the privacy policy
// (the storefront footer is switched off, so the closing blurb carries the links). The sign-in
// screens say "you agree to our Terms and Privacy Policy", so those words must be links too.

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

import ClosingBlurb from "@/components/closing-blurb";
import sitemap from "@/app/sitemap";
import LegalConsent from "./LegalConsent";

vi.mock("@/lib/supabase-server", () => ({
  createPublicSupabaseClient: () => {
    throw new Error("no database in unit tests");
  },
}));

describe("links to the policy pages", () => {
  it("the home page's closing blurb links to both policies in its server-rendered HTML", () => {
    const html = renderToStaticMarkup(<ClosingBlurb />);
    expect(html).toMatch(/<a href="\/privacy">Privacy Policy<\/a>/);
    expect(html).toMatch(/<a href="\/terms">Terms of Service<\/a>/);
  });

  it("the sign-in consent line links both documents it names", () => {
    const html = renderToStaticMarkup(<LegalConsent />);
    expect(html).toMatch(/<a href="\/terms">Terms of Service<\/a>/);
    expect(html).toMatch(/<a href="\/privacy">Privacy Policy<\/a>/);
  });

  it("the sitemap lists both pages even when products cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const urls = (await sitemap()).map((entry) => entry.url);
    expect(urls).toContain("https://cozyberries.in/privacy");
    expect(urls).toContain("https://cozyberries.in/terms");
  });
});
