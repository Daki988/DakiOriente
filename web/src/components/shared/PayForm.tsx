"use client";
// Formulaire de paiement commun (mobile money, carte via Stripe, espèces validées par l'équipe).
import { Lock } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/app/kit";
import { Field, FormError, Select } from "@/components/app/form";

export function PayForm({ amount, options, loading, pending, error, onPay, cta }: { amount: string; options: [string, string][]; loading: boolean; pending: boolean; error: string | null; onPay: (m: string, telephone?: string) => void; cta: string }) {
  const [m, setM] = useState("");
  const [tel, setTel] = useState("");
  const mobile = m === "airtel_money" || m === "moov_money";
  const [err, setErr] = useState<string | null>(null);
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (!m) { setErr("Choisis un moyen de paiement."); return; } if (mobile && tel.replace(/\D/g, "").length < 8) { setErr("Indique ton numéro de mobile money."); return; } setErr(null); onPay(m, mobile ? tel : undefined); }}>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <Field label="Moyen de paiement" required error={err}>{(id) => <Select id={id} value={m} onChange={(e) => setM(e.target.value)} options={options} placeholder={loading ? "Chargement…" : "Choisir…"} />}</Field>
        <Button type="submit" icon={Lock} loading={pending}>{cta} · {amount}</Button>
      </div>
      {mobile && <Field label="Numéro de mobile money" required>{(id) => <input id={id} className="input" type="tel" inputMode="tel" autoComplete="tel" value={tel} onChange={(e) => setTel(e.target.value)} placeholder="077 12 34 56" />}</Field>}
      {!loading && options.length === 0 && <p className="text-[13px] font-semibold text-[#a55a00]">Aucun moyen de paiement n&apos;est ouvert pour le moment : contactez l&apos;équipe Navigoal.</p>}
      <FormError error={error} />
      <p className="text-xs text-ink-mute">Paiement sécurisé ({options.some(([k]) => k === "carte") ? "mobile money, carte via Stripe, " : "mobile money, "}espèces au cabinet ou virement validés par l&apos;équipe Navigoal).</p>
    </form>
  );
}

