import type { Metadata } from "next";
import { AdminPacks } from "@/components/admin/AdminPacks";

export const metadata: Metadata = { title: "Back-office · Packs et tarifs élèves" };

export default function Page() {
  return <AdminPacks />;
}
