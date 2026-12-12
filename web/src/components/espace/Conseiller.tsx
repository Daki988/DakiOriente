"use client";
import Link from "@/components/ui/Link";
import { BadgeCheck, CalendarClock, Headset, Lock, MapPin, MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, Empty, Loading, PageHeader, Panel, StatusBadge, dateFr, useToast } from "@/components/app/kit";
import { Field, FormError, Input, Select, Textarea } from "@/components/app/form";
import { api } from "@/lib/api";
import { useAction, useApi } from "@/hooks/useApi";
import { useSession } from "@/components/app/Session";
import { moyensPour, type Moyen } from "@/lib/paiement";

type Lieu = { id: string; nom: string; adresse: string; ville: string; horaires: string; consignes: string };
type Tarif = { prix: number; prixNormal: number; dureeMin: number; devise: string; inclus: string | null };
type Appt = { a: { id: string; topic: string; channel: string; lieu: Lieu | null; status: string; prix: number | null; inclusPack: string | null; preferredAt: string | null; scheduledAt: string | null; notes: string | null; createdAt: string } };
const CANAUX: Record<string, string> = { visio: "Visio", telephone: "Téléphone", whatsapp: "WhatsApp", presentiel: "En présentiel" };
const PACKS = "Packs d'accompagnement"; // = SUJET_PACKS côté serveur : rendez-vous sans frais
const REFUS = "Aucune admission : trouver une solution"; // = SUJET_REFUS côté serveur : rendez-vous sans frais après des refus
const TOPICS = ["Choisir ma série", "Choisir une formation", "Étudier à l'étranger (visa, budget)", "Préparer ma candidature", "Logement et installation", PACKS, "Autre"];

export function Conseiller() {
  const toast = useToast();
  const list = useApi<Appt[]>("/rendez-vous");
  const convs = useApi<{ id: string; contextKind: string | null; contextId: string | null }[]>("/conversations");
  const a = useAction();
  const [topic, setTopic] = useState(TOPICS[0]);
  // Lien « Parler des packs avec un conseiller » : ?sujet=packs
  // Toutes les écoles ont refusé (frais de dossier réglés) : ?sujet=refus, rendez-vous offert.
  const [refusOk, setRefusOk] = useState(false);
  useEffect(() => {
    const s = new URLSearchParams(window.location.search).get("sujet");
    if (s === "packs") setTopic(PACKS);
    if (s === "refus") { setRefusOk(true); setTopic(REFUS); }
  }, []);
  const sujets = refusOk ? [REFUS, ...TOPICS] : TOPICS;
  const surPacks = topic === PACKS;
  const surRefus = topic === REFUS;
  const [detail, setDetail] = useState("");
  const [when, setWhen] = useState("");
  const [channel, setChannel] = useState("visio");
  const lieux = useApi<Lieu[]>("/rendez-vous/lieux");
  const [lieuId, setLieuId] = useState("");
  const presentiel = !!lieux.data?.length;
  const lieu = channel === "presentiel" ? lieux.data?.find((l) => l.id === lieuId) ?? (lieux.data?.length === 1 ? lieux.data[0] : undefined) : undefined;
  const user = useSession();
  const tarif = useApi<Tarif>("/conseiller/tarif");
  const payant = (tarif.data?.prix ?? 0) > 0 && !surPacks && !surRefus;
  const moyens = useApi<Record<string, Moyen[]>>((tarif.data?.prix ?? 0) > 0 ? `/paiements/moyens?devise=${tarif.data!.devise}` : null);
  const options = moyensPour(moyens.data?.MA, user?.country).map((m) => [m.id, m.label] as [string, string]);
  const [moyen, setMoyen] = useState("");
  const [tel, setTel] = useState("");
  const mobile = moyen === "airtel_money" || moyen === "moov_money";
  const fcfa = (n: number) => `${n.toLocaleString("fr-FR")} F CFA`;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (payant && !moyen) { a.setError("Choisis un moyen de paiement."); return; }
    if (mobile && tel.replace(/\D/g, "").length < 8) { a.setError("Indique ton numéro de mobile money."); return; }
    a.run(async () => {
      const r = await api<{ redirectUrl?: string | null }>("/rendez-vous", { body: { topic: detail ? `${topic} — ${detail}` : topic, preferredAt: when || undefined, channel, lieuId: lieu?.id, ...(surPacks ? { objet: "pack" } : surRefus ? { objet: "refus" } : {}), ...(payant ? { moyen, telephone: mobile ? tel : undefined } : {}) } });
      if (r.redirectUrl) { window.location.href = r.redirectUrl; return; }
      toast(payant ? "Réservation enregistrée : ta demande part au conseiller dès que l'équipe a confirmé ton paiement." : "Demande envoyée : un conseiller te confirme le créneau.");
      setDetail(""); list.reload();
    });
  };
  return (
    <>
      <PageHeader title="Conseiller d'orientation" sub={presentiel ? "Un accompagnement humain, en visio, par téléphone, sur WhatsApp ou en présentiel." : "Un accompagnement humain, en visio, par téléphone ou sur WhatsApp."} />
      <div className="grid items-start gap-6 xl:grid-cols-[420px_1fr]">
        <Panel title="Prendre rendez-vous" icon={CalendarClock}>
          <form onSubmit={submit} className="flex flex-col gap-4">
            <Field label="Sujet">{(i) => <Select id={i} value={topic} onChange={(e) => setTopic(e.target.value)} options={sujets.map((t) => [t, t])} />}</Field>
            <Field label="Précisions">{(i) => <Textarea id={i} value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="Ta situation, tes questions…" />}</Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Créneau souhaité">{(i) => <Input id={i} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />}</Field>
              <Field label="Canal">{(i) => <Select id={i} value={channel} onChange={(e) => setChannel(e.target.value)} options={[["visio", "Visio"], ["telephone", "Téléphone"], ["whatsapp", "WhatsApp"], ...(presentiel ? [["presentiel", "En présentiel"] as [string, string]] : [])]} />}</Field>
            </div>
            {channel === "presentiel" && (lieux.data?.length ?? 0) > 1 && <Field label="Lieu">{(i) => <Select id={i} value={lieuId} onChange={(e) => setLieuId(e.target.value)} options={[["", "Choisis un lieu"], ...(lieux.data ?? []).map((l) => [l.id, `${l.nom} · ${l.ville}`] as [string, string])]} />}</Field>}
            {lieu && <LieuCarte l={lieu} />}
            {surPacks && <p className="flex items-start gap-2 rounded-2xl bg-[#e8f8ef] p-3.5 text-sm text-[#0b7a3d]"><BadgeCheck size={18} className="mt-0.5 shrink-0" /><span><b>Rendez-vous sans frais</b> · le conseiller présente les packs et en convient avec toi selon ton projet.</span></p>}
            {surRefus && <p className="flex items-start gap-2 rounded-2xl bg-[#e8f8ef] p-3.5 text-sm text-[#0b7a3d]"><BadgeCheck size={18} className="mt-0.5 shrink-0" /><span><b>Rendez-vous offert</b> · les écoles de ta liste n&apos;ont pas retenu ton dossier : un conseiller Navigoal t&apos;aide à trouver une solution (autres écoles, autres formations, rentrée suivante).</span></p>}
            {tarif.data && !surPacks && !surRefus && (tarif.data.inclus
              ? <p className="flex items-start gap-2 rounded-2xl bg-[#e8f8ef] p-3.5 text-sm text-[#0b7a3d]"><BadgeCheck size={18} className="mt-0.5 shrink-0" /><span><b>Inclus dans ton pack {tarif.data.inclus === "premium" ? "Premium" : "Médium"}</b> · séance de {tarif.data.dureeMin} min sans frais.</span></p>
              : payant && <div className="flex flex-col gap-3 rounded-2xl bg-[#f6f8fc] p-3.5">
                  <p className="text-sm"><b>Séance de {tarif.data.dureeMin} min : {fcfa(tarif.data.prix)}</b><span className="block text-ink-mute">Réglée à la réservation ; ta demande part au conseiller dès le paiement confirmé.</span></p>
                  <Field label="Moyen de paiement" required>{(i) => <Select id={i} value={moyen} onChange={(e) => setMoyen(e.target.value)} options={options} placeholder={moyens.loading ? "Chargement…" : "Choisir…"} />}</Field>
                  {mobile && <Field label="Numéro de mobile money" required>{(i) => <Input id={i} type="tel" inputMode="tel" autoComplete="tel" value={tel} onChange={(e) => setTel(e.target.value)} placeholder="077 12 34 56" />}</Field>}
                </div>)}
            <FormError error={a.error} />
            <Button loading={a.pending} icon={payant ? Lock : undefined} disabled={channel === "presentiel" && !lieu}>{payant && tarif.data ? `Réserver et payer · ${fcfa(tarif.data.prix)}` : "Demander un rendez-vous"}</Button>
          </form>
        </Panel>
        <Panel title="Mes rendez-vous" icon={Headset}>
          {list.loading ? <Loading /> : !list.data?.length ? <Empty icon={Headset} title="Aucun rendez-vous" text="Ta première séance permet de faire le point sur ton profil et ton projet." /> : list.data.map(({ a: x }) => {
            const conv = convs.data?.find((c) => c.contextKind === "conseil" && c.contextId === x.id);
            return (
              <div key={x.id} className="flex flex-col gap-2 rounded-2xl border border-[#eef1f8] p-4 sm:flex-row sm:items-center sm:justify-between">
                <span><b className="block text-sm">{x.topic}</b><span className="text-xs text-ink-mute">{x.scheduledAt ? `Confirmé le ${dateFr(x.scheduledAt, true)}` : x.preferredAt ? `Souhaité le ${dateFr(x.preferredAt, true)}` : `Demandé le ${dateFr(x.createdAt)}`} · {CANAUX[x.channel] ?? x.channel}{x.lieu ? ` · ${x.lieu.nom}, ${x.lieu.adresse}, ${x.lieu.ville}` : ""}</span></span>
                <span className="flex items-center gap-2"><StatusBadge status={x.status} />{x.status === "paiement_requis" && <Link href={user?.role === "parent" ? "/parent/paiements" : "/espace/paiements"} className="text-[13px] font-bold text-brand-600">Finaliser le paiement</Link>}{conv && <Link href={`/messages/${conv.id}`} className="flex items-center gap-1 text-[13px] font-bold text-brand-600"><MessageCircle size={14} />Échanger</Link>}</span>
              </div>
            );
          })}
        </Panel>
      </div>
    </>
  );
}

function LieuCarte({ l }: { l: Lieu }) {
  return (
    <div className="flex gap-3 rounded-2xl bg-[#f6f8fc] p-3.5 text-sm">
      <MapPin size={18} className="mt-0.5 shrink-0 text-brand-600" />
      <span className="flex min-w-0 flex-col gap-0.5">
        <b>{l.nom}</b>
        <span>{l.adresse}, {l.ville}</span>
        {l.horaires && <span className="text-ink-mute">{l.horaires}</span>}
        {l.consignes && <span className="text-ink-mute">{l.consignes}</span>}
      </span>
    </div>
  );
}
