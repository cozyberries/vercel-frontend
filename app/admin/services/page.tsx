import type { Metadata } from "next";
import ServicesClient from "./services-client";

export const metadata: Metadata = { title: "Services — Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default function AdminServicesPage() {
  return <ServicesClient />;
}
