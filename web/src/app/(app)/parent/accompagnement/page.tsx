import type { Metadata } from "next";
import { Suspense } from "react";
import { Accompagnement } from "@/components/espace/Accompagnement";

export const metadata: Metadata = { title: "Frais de dossier" };
export default function Page() { return <Suspense><Accompagnement asParent /></Suspense>; }
