import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { PRIVACY_PATH, TERMS_PATH } from "@/lib/config/policies";

export default function ClosingBlurb() {
  return (
    <div className="container mx-auto px-4 py-10 flex flex-col items-center gap-3 text-center">
      <p className="max-w-md text-sm text-muted-foreground">
        Adorable, high-quality clothing for your little ones. Crafted with
        love, designed for comfort, and made to last.
      </p>
      <Link
        href="/about"
        className="inline-flex items-center gap-1 text-sm font-semibold text-cb-terracotta-deep hover:text-cb-terracotta"
      >
        Read our story
        <ChevronRight className="h-4 w-4" />
      </Link>
      {/* Google's OAuth branding review reads the home page HTML for these links; keep them server-rendered. */}
      <nav
        aria-label="Policies"
        className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-2 text-xs text-muted-foreground"
      >
        <Link href={PRIVACY_PATH} className="underline-offset-2 hover:underline">
          Privacy Policy
        </Link>
        <Link href={TERMS_PATH} className="underline-offset-2 hover:underline">
          Terms of Service
        </Link>
        <Link href="/contact" className="underline-offset-2 hover:underline">
          Contact
        </Link>
      </nav>
    </div>
  );
}
