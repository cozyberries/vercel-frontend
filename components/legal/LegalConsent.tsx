import Link from "next/link";
import { PRIVACY_PATH, TERMS_PATH } from "@/lib/config/policies";

/** The "By continuing you agree…" line under every sign-in and sign-up form. */
export default function LegalConsent({ className = "" }: { className?: string }) {
  return (
    <p className={`text-center text-xs text-cb-muted-fg ${className}`}>
      By continuing you agree to CozyBerries&apos;{" "}
      <Link href={TERMS_PATH} className="underline">
        Terms of Service
      </Link>{" "}
      and{" "}
      <Link href={PRIVACY_PATH} className="underline">
        Privacy Policy
      </Link>
      .
    </p>
  );
}
