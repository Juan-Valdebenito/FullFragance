import type { Metadata } from "next";
import { SeasonsSection } from "@/features/admin/components/SeasonsSection";

export const metadata: Metadata = { title: "Temporadas · Admin" };

export default function AdminSeasonsPage() {
  return <SeasonsSection />;
}
