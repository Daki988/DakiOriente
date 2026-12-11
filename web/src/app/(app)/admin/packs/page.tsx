import type { Metadata } from "next";
import { AdminPacks } from "@/components/admin/AdminPacks";

export const metadata: Metadata = { title: "Back-office · Frais de dossier et packs" };

export default function Page() {
  return <AdminPacks />;
}
