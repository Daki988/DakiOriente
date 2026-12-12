import type { Metadata } from "next";
import { Suspense } from "react";
import { MonDossier } from "@/components/espace/MonDossier";

export const metadata: Metadata = { title: "Mon dossier de candidature" };
export default function Page() { return <Suspense><MonDossier /></Suspense>; }
