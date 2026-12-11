import type { Metadata } from "next";
import { AdminPartenaires } from "@/components/admin/AdminPartenaires";

export const metadata: Metadata = { title: "Back-office · Partenaires NaviTravel" };

export default function Page() {
  return <AdminPartenaires />;
}
