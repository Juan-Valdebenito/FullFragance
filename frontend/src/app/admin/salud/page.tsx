import type { Metadata } from "next";
import { HealthSection } from "@/features/admin/components/HealthSection";

export const metadata: Metadata = { title: "Salud · Admin" };

export default function AdminHealthPage() {
  return <HealthSection />;
}
