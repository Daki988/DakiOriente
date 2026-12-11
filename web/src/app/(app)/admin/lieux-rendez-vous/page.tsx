import type { Metadata } from "next";
import { AdminLieuxRdv } from "@/components/admin/AdminLieuxRdv";

export const metadata: Metadata = { title: "Back-office · Lieux des rendez-vous" };

export default function Page() {
  return <AdminLieuxRdv />;
}
