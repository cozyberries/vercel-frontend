import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// The privacy policy is registered on the Google Auth Platform branding page. Google's review reads
// the served HTML, so everything asserted here must be in the static markup, with no client fetch.

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ back: vi.fn() }) }));

import { POLICIES_LAST_UPDATED } from "@/lib/config/policies";
import { SOCIAL_CONTACTS } from "@/lib/constants/social";
import PrivacyPolicyPage, { metadata } from "./page";

const html = renderToStaticMarkup(<PrivacyPolicyPage />);
const section = (id: string) => html.match(new RegExp(`<section id="${id}".*?</section>`, "s"))?.[0] ?? "";

describe("/privacy", () => {
  it("renders the title and the last-updated date in the static HTML", () => {
    expect(html).toMatch(/<h1[^>]*>Privacy Policy<\/h1>/);
    expect(html).toContain(`Last updated: ${POLICIES_LAST_UPDATED}`);
  });

  it("says which Google user data is received and what it is used for", () => {
    const google = section("google-sign-in");
    expect(google).toContain("your name");
    expect(google).toContain("your email address");
    expect(google).toContain("your profile picture");
    expect(google).toContain("create your CozyBerries account and sign you in");
    expect(google).toContain("We do not sell Google user data");
    expect(google).toContain("do not use it for advertising");
  });

  it("names every outside service customer data goes to", () => {
    const sharing = section("sharing");
    for (const name of ["Delhivery", "Supabase", "Vercel", "Upstash", "Cloudinary", "Message Central", "Google", "Meta"]) {
      expect(sharing).toContain(name);
    }
  });

  it("tells people how to have their data deleted and who to complain to", () => {
    expect(section("your-choices")).toContain("delete your account");
    const contact = section("contact");
    expect(contact).toContain("Grievance Officer");
    expect(contact).toContain(`mailto:${SOCIAL_CONTACTS.EMAIL}`);
    expect(contact).toContain(SOCIAL_CONTACTS.WHATSAPP_NUMBER);
  });

  it("links to the terms of service", () => {
    expect(html).toContain('href="/terms"');
  });

  it("has its own page title", () => {
    expect(metadata.title).toBe("Privacy Policy | CozyBerries");
  });
});
