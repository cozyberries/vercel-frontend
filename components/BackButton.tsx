"use client";

import { useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";

/** The "go back" chevron beside a page title. A client island so the page around it stays static. */
export default function BackButton() {
  const router = useRouter();

  return (
    <button type="button" onClick={() => router.back()} aria-label="Go back" className="text-cb-fg">
      <ChevronLeft className="h-5 w-5" />
    </button>
  );
}
