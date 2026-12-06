import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ back: vi.fn() }) }));

import { POLICIES_LAST_UPDATED, REFUND_WORKING_DAYS, RETURN_WINDOW_DAYS } from "@/lib/config/policies";
import { DELIVERY_CHARGE_INR, FREE_DELIVERY_THRESHOLD } from "@/lib/constants";
import { SOCIAL_CONTACTS } from "@/lib/constants/social";
import TermsOfServicePage, { metadata } from "./page";

const html = renderToStaticMarkup(<TermsOfServicePage />);
const section = (id: string) => html.match(new RegExp(`<section id="${id}".*?</section>`, "s"))?.[0] ?? "";

describe("/terms", () => {
  it("renders the title and the last-updated date in the static HTML", () => {
    expect(html).toMatch(/<h1[^>]*>Terms of Service<\/h1>/);
    expect(html).toContain(`Last updated: ${POLICIES_LAST_UPDATED}`);
  });

  it("quotes the delivery charge and free-delivery threshold that checkout applies", () => {
    const prices = section("prices");
    expect(prices).toContain(`₹${DELIVERY_CHARGE_INR} on orders below ₹${FREE_DELIVERY_THRESHOLD.toLocaleString("en-IN")}`);
    expect(prices).toContain("Collecting from our stall is free");
  });

  it("states the return window and refund time from the policy config", () => {
    const returns = section("returns");
    expect(returns).toContain(`within ${RETURN_WINDOW_DAYS} days of delivery`);
    expect(returns).toContain(`within ${REFUND_WORKING_DAYS} working days`);
    expect(returns).toContain(`mailto:${SOCIAL_CONTACTS.EMAIL}`);
  });

  it("says a payment is confirmed by us, not by the I Have Paid button", () => {
    expect(section("orders")).toContain("it does not confirm the order by itself");
  });

  it("names the governing law and the complaints contact", () => {
    expect(section("law")).toContain("courts of Bengaluru, Karnataka");
    expect(section("contact")).toContain("Grievance Officer");
  });

  it("links to the privacy policy", () => {
    expect(html).toContain('href="/privacy"');
  });

  it("has its own page title", () => {
    expect(metadata.title).toBe("Terms of Service | CozyBerries");
  });
});
