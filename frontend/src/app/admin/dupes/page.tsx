import type { Metadata } from "next";
import { DupesSection } from "@/features/admin/components/DupesSection";
export const metadata: Metadata = { title: "Dupes · Admin" };
export default function DupesPage() { return <DupesSection />; }
