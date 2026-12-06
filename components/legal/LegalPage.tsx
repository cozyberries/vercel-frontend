import type { ReactNode } from "react";
import Link from "next/link";
import BackButton from "@/components/BackButton";
import { SELLER } from "@/lib/config/business";
import { POLICIES_LAST_UPDATED, PRIVACY_PATH, TERMS_PATH } from "@/lib/config/policies";
import { SOCIAL_CONTACTS } from "@/lib/constants/social";

/**
 * Shell for `/privacy` and `/terms`. A server component: the whole text ships in the
 * HTML, which is what Google's OAuth branding review and search crawlers read.
 */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="container mx-auto px-4 py-6 max-w-3xl">
      <div className="flex items-center gap-3 mb-2">
        <BackButton />
        <h1 className="text-lg font-bold text-cb-fg">{title}</h1>
      </div>
      <p className="mb-6 text-xs text-cb-muted-fg">Last updated: {POLICIES_LAST_UPDATED}</p>

      <div className="space-y-8 text-sm leading-relaxed text-cb-fg">{children}</div>

      <nav
        aria-label="Policies"
        className="mt-10 flex flex-wrap gap-x-4 gap-y-2 border-t border-cb-border pt-6 text-sm font-semibold text-cb-terracotta-deep"
      >
        <Link href={PRIVACY_PATH}>Privacy Policy</Link>
        <Link href={TERMS_PATH}>Terms of Service</Link>
        <Link href="/contact">Contact &amp; Support</Link>
      </nav>
    </div>
  );
}

export function LegalSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-20">
      <h2 id={`${id}-heading`} className="mb-2 text-base font-bold text-cb-fg">
        {title}
      </h2>
      <div className="space-y-3 [&_a]:font-semibold [&_a]:text-cb-terracotta-deep [&_a]:underline [&_h3]:pt-1 [&_h3]:font-semibold [&_li]:pl-1 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}

/** Who to write to. Both pages end with it, so the details can never disagree. */
export function LegalContact() {
  return (
    <address className="not-italic rounded-2xl border border-cb-border bg-white p-4">
      <p className="font-semibold">Grievance Officer, {SELLER.legalName}</p>
      {SELLER.addressLines.map((line) => (
        <p key={line}>{line}</p>
      ))}
      <p className="mt-2">
        Email: <a href={`mailto:${SOCIAL_CONTACTS.EMAIL}`}>{SOCIAL_CONTACTS.EMAIL}</a>
      </p>
      <p>
        Phone / WhatsApp:{" "}
        <a href={`tel:+${SOCIAL_CONTACTS.WHATSAPP_NUMBER_CLEAN}`}>{SOCIAL_CONTACTS.WHATSAPP_NUMBER}</a>
      </p>
      <p className="mt-2 text-cb-muted-fg">
        We acknowledge a complaint within 48 hours and aim to resolve it within one month.
      </p>
    </address>
  );
}
