"use client";
import Link from "@/components/ui/Link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, ArrowLeft, ArrowRight, Bookmark, Check, CheckCircle2, Clock, Download, FileText, GraduationCap, MapPin, PartyPopper, ShieldCheck, Upload } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { EtabLogo } from "@/components/ui/EtabLogo";
import { LabelChip } from "@/components/ui/Cards";
import { Prix } from "@/components/ui/Devise";
import { Alert, Button, Empty, Loading, PageHeader, Panel, useToast } from "@/components/app/kit";
import { Check as Checkbox, FileDrop, FormError, Textarea, docLabel, type Doc } from "@/components/app/form";
import { api, apiUrl } from "@/lib/api";
import { useAction, useApi } from "@/hooks/useApi";
import { dateLongue } from "@/lib/calendrier";
import { RelectureNavi } from "./RelectureNavi";
import { auPays, destinationById, etabById, niveauLabel, serieById, type Label } from "@/lib/data";
import { useUser } from "@/components/app/Session";
import { visaDestination } from "@/lib/pays-origine";
import { AppProgress } from "./AppProgress";
import type { AppDetail, PieceRequise, Program } from "./types";

type Me = { profile: { serie: string | null } | null; birthYear: number | null };
type Guardian = { link: { status: string; consentAt: string | null }; parent: { id: string; firstName: string; lastName: string } | null }[];
const STEPS = ["Choix de la formation", "Dossier", "Récapitulatif", "Confirmation"];

/** Candidature en étapes (planche) : formation et campus → dossier (pièces requises) → paiement → confirmation. */
export function NewApplication() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const user = useUser();
  const [appId, setAppId] = useState<string | null>(params.get("id"));
  const [boot, setBoot] = useState<string | null>(null);
  const start = useAction();

  // Démarrage : à partir d'une offre (établissement + formation type, ou programme) on crée ou reprend le brouillon.
  useEffect(() => {
    if (appId) return;
    const etab = params.get("etab"), formation = params.get("formation"), program = params.get("programme");
    if (!etab && !program) { setBoot("Choisis d'abord une formation dans le catalogue."); return; }
    start.run(async () => {
      let pid = program;
      if (!pid) {
        const list = await api<Program[]>(`/etablissements/${etab}/formations`);
        const p = list.find((x) => x.formationId === formation) ?? (formation ? undefined : list[0]);
        if (!p) { setBoot("Cette formation n'est pas ouverte aux candidatures en ligne dans cet établissement."); return; }
        pid = p.id;
      }
      const a = await api<{ id: string }>("/candidatures", { body: { programId: pid } });
      setAppId(a.id);
      router.replace(`/espace/candidatures/nouvelle?id=${a.id}`, { scroll: false });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const d = useApi<AppDetail>(appId ? `/candidatures/${appId}` : null);
  const me = useApi<Me>("/moi");
  const docs = useApi<Doc[]>("/documents");
  const guardians = useApi<Guardian>("/moi/tuteurs");
  const cal = useApi<{ rentree: number; ouverture: string; cloture: string; ouvert: boolean }>(d.data ? `/etablissements/${d.data.establishment.id}/calendrier` : null);
  const [step, setStep] = useState(params.get("etape") === "confirmation" ? 3 : 0);
  const [motivation, setMotivation] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [certify, setCertify] = useState(false);
  const [campus, setCampus] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const save = useAction();
  const submit = useAction();

  const status = d.data?.application.status;
  const editable = status === "brouillon" || status === "piece_demandee";
  useEffect(() => {
    if (!d.data) return;
    if (!editable && step !== 3) router.replace(`/espace/candidatures/${d.data.application.id}`);
    setMotivation(d.data.application.motivation ?? "");
    setCampus(d.data.application.campus ?? (d.data.program.campuses.length === 1 ? d.data.program.campuses[0] : ""));
    setSelected(d.data.application.documentIds);
    if (status === "piece_demandee" && step === 0) setStep(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.data]);

  const p = d.data?.program, e = d.data?.establishment;
  // Pièces exigées par l'école (formation, fiche de candidature, pièces propres à l'école, pièces demandées en complément).
  const required = useMemo(() => d.data?.pieces ?? [], [d.data]);
  const correspond = (pc: PieceRequise, x: Doc) => x.type === pc.type && (pc.scope ? x.scope === pc.scope : true);
  // Une pièce retournée par l'équipe Navigoal ne compte plus (comme côté serveur) : l'élève doit la remplacer.
  const utilisable = (x: Doc) => x.status !== "refuse";
  const chosenDocs = (docs.data ?? []).filter((x) => selected.includes(x.id) && utilisable(x));
  /** Pièces envoyées avec le dossier : sans les pièces retournées, remplacées par les nouvelles. */
  const idsEnvoyes = () => selected.filter((id) => !(docs.data ?? []).some((x) => x.id === id && !utilisable(x)));
  const missing = required.filter((pc) => pc.obligatoire && !chosenDocs.some((x) => correspond(pc, x)));
  const nbOblig = required.filter((pc) => pc.obligatoire).length;
  const serie = me.data?.profile?.serie;
  const serieOk = !p?.admission.series?.length || !serie || p.admission.series.includes(serie);
  const words = motivation.trim() ? motivation.trim().split(/\s+/).length : 0;
  const minor = !!me.data?.birthYear && new Date().getFullYear() - me.data.birthYear < 18;
  const consent = (guardians.data ?? []).some((g) => g.link.consentAt);
  const needCampus = (p?.campuses.length ?? 0) > 1;

  const persist = () => save.run(async () => { await api(`/candidatures/${appId}`, { method: "PATCH", body: { motivation, documentIds: idsEnvoyes(), campus: campus || null } }); return true; });
  const go = async (n: number) => {
    if (n > step && step === 0 && needCampus && !campus) { save.setError("Choisis ton campus pour continuer."); return; }
    if (editable && !(await persist())) return;
    setStep(n); window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const send = () => submit.run(async () => {
    await api(`/candidatures/${appId}`, { method: "PATCH", body: { motivation, documentIds: idsEnvoyes(), campus: campus || null } });
    const r = await api<{ paiementRequis?: boolean }>(`/candidatures/${appId}/envoyer`, { body: {} });
    toast(r.paiementRequis ? "Vœu enregistré : il reste les frais de dossier." : "Dossier envoyé en vérification !");
    await d.reload(); setStep(3); window.scrollTo({ top: 0, behavior: "smooth" });
  });

  if (boot) return <Empty icon={FileText} title="Impossible de démarrer la candidature" text={boot} action={<span className="flex flex-wrap justify-center gap-2"><Link href="/espace/candidatures" className="btn-primary">Ma liste de vœux</Link><Link href="/formations" className="btn-ghost">Explorer les formations</Link></span>} />;
  if (start.error) return <Alert tone="error" title="Erreur">{start.error}</Alert>;
  if (d.error) return <Alert tone="error" title="Candidature introuvable">{d.error.message}</Alert>;
  if (!d.data || !p || !e) return <Loading label="Préparation de ton dossier…" />;
  const a = d.data.application;
  const etab = etabById[e.id];

  return (
    <>
      <PageHeader crumbs={[["Mes candidatures", "/espace/candidatures"], [step === 3 ? "Confirmation" : "Nouvelle candidature"]]}
        title={`Candidature – ${p.title}`}
        sub={`${e.nom} · ${campus || e.ville} · n° ${a.number}`}
        actions={editable && step < 3 ? <Button variant="ghost" icon={Bookmark} loading={save.pending} onClick={async () => { if (await persist()) toast("Brouillon enregistré"); }}>Enregistrer le brouillon</Button> : undefined} />

      <ol className="card mb-5 grid grid-cols-4 gap-1 rounded-[22px] p-3 sm:mb-6 sm:p-5" aria-label="Étapes de la candidature">
        {STEPS.map((t, i) => {
          const done = i < step || (i === 3 && step === 3);
          return (
            <li key={t} className="relative flex flex-col items-center gap-1.5 text-center" aria-current={i === step ? "step" : undefined}>
              {i > 0 && <span className={`absolute right-1/2 top-4 h-0.5 w-full sm:top-[18px] ${i <= step ? "bg-brand-600" : "bg-[#dbe3f7]"}`} aria-hidden />}
              <button type="button" onClick={() => editable && i < step && go(i)} disabled={!editable || i >= step} className={`relative flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold sm:h-9 sm:w-9 ${done && i !== step ? "bg-brand-600 text-white" : i === step ? "bg-brand-600 text-white ring-4 ring-brand-100" : "border-2 border-[#dbe3f7] bg-white text-ink-mute"}`} aria-label={t}>{done && i !== step ? <Check size={16} /> : i + 1}</button>
              <span className={`text-[11px] font-bold leading-tight sm:text-[13px] ${i === step ? "text-ink" : "text-ink-mute"}`}>{t}</span>
            </li>
          );
        })}
      </ol>
      {status === "piece_demandee" && step < 3 && <div className="mb-5"><Alert tone="warn" title={(a as { transmiseLe?: string | null }).transmiseLe ? "L'établissement demande une pièce complémentaire" : "L'équipe Navigoal te demande de corriger ton dossier"}>{a.requestedDocuments.map(docLabel).join(", ")}. Ajoute la nouvelle pièce ci-dessous, puis renvoie ton dossier.</Alert></div>}

      <div className="mx-auto flex max-w-4xl flex-col gap-4">
        {step === 0 && (
          <>
            <Panel title="Formation choisie" icon={GraduationCap}>
              <div className="flex items-start gap-3 sm:gap-4">
                <EtabLogo e={etab ?? e} size={56} />
                <div className="flex min-w-0 flex-col gap-1">
                  <b className="text-[17px] leading-snug">{p.title}</b>
                  <span className="text-sm text-ink-mute">{e.nom}</span>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {e.label && <LabelChip label={e.label as Label} court />}
                    {p.homologated ? <span className="chip bg-[#e8f8ef] text-[#0b7a3d]"><ShieldCheck size={12} />Filière homologuée</span> : p.homologation?.statut === "recente" ? <span className="chip bg-sun-100 text-[#8a4b00]"><ShieldCheck size={12} />Renouvellement en attente</span> : <span className="chip bg-[#eef1f8] text-ink-soft">Diplôme d&apos;établissement</span>}
                    {p.level && <span className="chip bg-[#eef1f8] text-ink-soft">{niveauLabel(p.level)}</span>}
                    {p.durationYears && <span className="chip bg-[#eef1f8] text-ink-soft"><Clock size={12} />{p.durationYears} an{p.durationYears > 1 ? "s" : ""}</span>}
                  </div>
                </div>
              </div>
              <div className="grid gap-2 text-sm sm:grid-cols-2">
                {p.diploma && <div className="rounded-xl bg-[#f6f8fe] p-3"><span className="block text-xs font-bold uppercase text-ink-mute">Diplôme</span>{p.diploma}</div>}
                <div className="rounded-xl bg-[#f6f8fe] p-3"><span className="block text-xs font-bold uppercase text-ink-mute">Scolarité annuelle{p.feesConfirmed ? "" : " (indicative)"}</span>{p.tuitionMin ? <>{p.tuitionMax && p.tuitionMax !== p.tuitionMin ? "À partir de " : ""}<Prix mad={p.tuitionMin} /></> : "Sur demande"}</div>
                <div className="rounded-xl bg-[#f6f8fe] p-3"><span className="block text-xs font-bold uppercase text-ink-mute">Liste de vœux</span>Jusqu&apos;à 10 formations dans l&apos;année ; ton dossier est vérifié par un conseiller Navigoal avant l&apos;envoi à l&apos;école</div>
                <div className="rounded-xl bg-[#f6f8fe] p-3"><span className="block text-xs font-bold uppercase text-ink-mute">Rentrée</span>{p.startDate ?? "Septembre"}</div>
              </div>
            </Panel>
            <Panel title={needCampus ? "Choisis ton campus" : "Campus"} icon={MapPin}>
              {needCampus ? (
                <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Campus">
                  {p.campuses.map((c) => (
                    <button key={c} type="button" role="radio" aria-checked={campus === c} onClick={() => { setCampus(c); save.setError(null); }} className={`flex min-h-[52px] items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left text-sm font-bold ${campus === c ? "border-brand-600 bg-brand-50 text-brand-700" : "border-slate-200 bg-white hover:border-brand-300"}`}>
                      <MapPin size={17} className="shrink-0" /><span className="flex-1">Campus de {c}</span>{campus === c && <Check size={17} />}
                    </button>
                  ))}
                </div>
              ) : <p className="flex items-center gap-2 text-sm"><MapPin size={16} className="text-brand-600" />{campus || p.campus || e.ville}, {destinationById[etab?.pays ?? "MA"]?.nom}</p>}
              {needCampus && <span className="text-xs text-ink-mute">{e.nom} est un réseau multi-campus : cette formation est ouverte dans {p.campuses.length} villes. Compare quartiers et transports sur <Link href={`/etablissements/${e.id}/#campus`} className="font-bold text-brand-600">la fiche de l&apos;établissement</Link>.</span>}
            </Panel>
            <Panel title="Conditions d'admission" icon={CheckCircle2}>
              <Cond ok={serieOk} t="Série du bac" s={p.admission.series?.length ? `Séries admises : ${p.admission.series.map((x) => serieById[x]?.code ?? x).slice(0, 10).join(", ")}${serie ? ` · ta série : ${serieById[serie]?.code ?? serie}` : " · renseigne ta série dans ton profil"}` : "Toutes séries acceptées"} />
              {p.admission.noteMin != null && <Cond ok t="Moyenne minimale" s={`Moyenne exigée : ${p.admission.noteMin}/20, vérifiée sur tes relevés de notes.`} />}
              {status === "brouillon" && cal.data && <Cond ok={cal.data.ouvert} t={cal.data.ouvert ? `Candidatures ouvertes jusqu'au ${dateLongue(cal.data.cloture)}` : "Candidatures fermées"} s={cal.data.ouvert ? `Rentrée de septembre ${cal.data.rentree} : envoie ton dossier avant la clôture.` : `Ouverture le ${dateLongue(cal.data.ouverture)} pour la rentrée ${cal.data.rentree}. Tu pourras envoyer ton dossier à partir de cette date.`} />}
              <Cond ok t={`Venir étudier ${auPays(etab?.pays ?? "MA")}`} s={user.country && user.country !== (etab?.pays ?? "MA") ? `Depuis ton pays : ${visaDestination(etab?.pays ?? "MA", user.country)}.` : "Candidatures ouvertes aux étudiants de tous les pays."} />
              {(p.admission.concours || p.admission.entretien) && <Alert tone="warn">Admission {p.admission.concours ? "sur concours" : "avec entretien"}{p.admission.prerequis ? ` : ${p.admission.prerequis}` : " (épreuves organisées par l'établissement, souvent à distance pour l'international)."}</Alert>}
              {minor && !consent && <Alert tone="error" title="Consentement parental requis" action={<Link href="/espace/profil#parent" className="btn-sun py-2.5">Inviter mon parent</Link>}>Tu peux préparer ton dossier, mais l&apos;envoi nécessite l&apos;accord de ton parent ou tuteur.</Alert>}
              {!serieOk && <Alert tone="warn">Ta série ne figure pas parmi les séries habituellement admises. Tu peux candidater : l&apos;établissement étudiera ton dossier.</Alert>}
            </Panel>
            <FormError error={save.error} />
            <div className="flex justify-end"><Button onClick={() => go(1)} loading={save.pending} className="min-h-[46px] w-full sm:w-auto">Suivant <ArrowRight size={17} /></Button></div>
          </>
        )}

        {step === 1 && (
          <>
            <div className="grid items-start gap-4 lg:grid-cols-[1fr_280px]">
              <Panel title="Pièces demandées par l'école" icon={FileText} action={<span className="chip bg-brand-50 text-brand-700">{nbOblig - missing.length} / {nbOblig}</span>}>
                {!!(docs.data ?? []).length && <p className="rounded-xl bg-brand-50 px-3.5 py-2.5 text-[13px] font-semibold text-brand-700">Tes documents déjà déposés sont réutilisables : coche ceux à joindre.</p>}
                {d.data.fiche && (
                  <div className="flex flex-col gap-2.5 rounded-2xl border-2 border-brand-600 p-4">
                    <div className="flex items-center gap-3"><span className="flex h-12 w-10 shrink-0 items-center justify-center rounded-lg bg-[#fdecec] text-[11px] font-extrabold text-[#b8213f]">PDF</span>
                      <span className="min-w-0 flex-1"><b className="block text-sm">Fiche de candidature {e.sigle}</b><span className="text-xs text-ink-mute">{d.data.fiche.nom} · mise à jour le {new Date(d.data.fiche.maj).toLocaleDateString("fr-FR")}</span></span>
                      <a href={d.data.fiche.url} target="_blank" rel="noopener" className="btn-ghost shrink-0 px-3 py-2 text-[13px]"><Download size={15} />Télécharger</a></div>
                    <ol className="flex flex-col gap-1 text-[13px] text-ink-soft"><li><b className="text-brand-600">1.</b> Télécharge la fiche et imprime-la (ou remplis-la sur ton ordinateur).</li><li><b className="text-brand-600">2.</b> Remplis, date et signe (« lu et approuvé »).</li><li><b className="text-brand-600">3.</b> Scanne-la ou prends chaque page en photo, puis envoie-la ci-dessous.</li></ol>
                  </div>
                )}
                <ul className="flex flex-col gap-2">
                  {required.map((pc) => {
                    const mine = (docs.data ?? []).filter((x) => correspond(pc, x));
                    const chosen = mine.find((x) => selected.includes(x.id) && utilisable(x));
                    const retournee = !chosen ? mine.find((x) => selected.includes(x.id) && !utilisable(x)) : undefined;
                    const autres = mine.filter(utilisable);
                    return (
                      <li key={pc.code} className="rounded-2xl border border-[#eef1f8] p-3">
                        <div className="flex items-center gap-3">
                          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${chosen ? "bg-brand-600 text-white" : "border-2 border-[#dbe3f7]"}`} aria-hidden>{chosen && <Check size={14} strokeWidth={3} />}</span>
                          <span className="min-w-0 flex-1 text-sm font-semibold">{pc.libelle}{!pc.obligatoire && <span className="ml-1.5 text-xs font-normal text-ink-mute">(facultatif)</span>}{pc.ecole && <span className="chip ml-1.5 bg-sun-100 px-2 py-0.5 text-[11px] text-[#a55a00]">propre à {e.sigle}</span>}{chosen && <span className="block truncate text-xs font-normal text-ink-mute">{chosen.fileName}</span>}{retournee && <span className="mt-0.5 block text-xs font-semibold text-[#b8213f]">Retournée{retournee.motifRetour ? ` : ${retournee.motifRetour}` : ""} — dépose un nouveau fichier.</span>}</span>
                          {chosen ? <span className="flex shrink-0 flex-col items-end gap-1"><span className="chip bg-[#e8f8ef] text-[#0b7a3d]"><Check size={12} />Ajouté</span>{editable && <button type="button" onClick={() => setOpen(open === pc.code ? null : pc.code)} className="text-[12px] font-bold text-brand-600">{open === pc.code ? "Fermer" : "Changer"}</button>}</span>
                            : <button type="button" onClick={() => setOpen(open === pc.code ? null : pc.code)} className="btn-ghost min-h-[36px] px-3 py-1.5 text-[13px]"><Upload size={14} />{retournee ? "Remplacer" : pc.type === "fiche_candidature" ? "Téléverser remplie" : "Ajouter"}</button>}
                        </div>
                        {(open === pc.code || (!chosen && mine.length > 0)) && (
                          <div className="mt-3 flex flex-col gap-2 border-t border-[#eef1f8] pt-3">
                            {mine.map((x) => utilisable(x)
                              ? <label key={x.id} className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-[13px]"><input type="checkbox" className="h-4 w-4 accent-brand-600" checked={selected.includes(x.id)} onChange={(ev) => setSelected((sel) => ev.target.checked ? [...sel, x.id] : sel.filter((y) => y !== x.id))} /><span className="truncate">{x.fileName}</span><span className="shrink-0 text-ink-mute">· {new Date(x.createdAt).toLocaleDateString("fr-FR")}</span></label>
                              : <span key={x.id} className="flex min-h-[36px] items-center gap-2.5 text-[13px] text-ink-mute line-through decoration-[#b8213f]/60"><AlertCircle size={15} className="shrink-0 text-[#b8213f] no-underline" /><span className="truncate">{x.fileName}</span><span className="shrink-0 no-underline">· retournée</span></span>)}
                            {autres.length > 0 && open !== pc.code && !chosen && <button type="button" onClick={() => setOpen(pc.code)} className="self-start text-[13px] font-bold text-brand-600">+ Déposer un nouveau fichier</button>}
                            {(open === pc.code || (!chosen && autres.length === 0)) && <FileDrop type={pc.type} scope={pc.scope} libelle={pc.ecole ? pc.libelle : undefined} pages={pc.type === "fiche_candidature" || pc.ecole} compact onUploaded={(doc) => { docs.setData([doc, ...(docs.data ?? [])]); setSelected((sel) => [...sel.filter((id) => !mine.some((m) => m.id === id)), doc.id]); setOpen(null); toast(chosen || retournee ? "Pièce remplacée" : "Document ajouté"); }} />}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <details className="rounded-2xl border border-dashed border-slate-300 p-3"><summary className="cursor-pointer text-sm font-bold">Ajouter une autre pièce (facultatif)</summary><div className="mt-3"><FileDrop onUploaded={(doc) => { docs.setData([doc, ...(docs.data ?? [])]); setSelected((s) => [...s, doc.id]); }} /></div></details>
              </Panel>
              <aside className="card flex flex-col gap-2.5 rounded-[22px] p-4 text-sm sm:p-5">
                <b>Format accepté</b>
                <span className="flex items-center gap-2 text-ink-soft"><FileText size={15} className="text-brand-600" />PDF, JPG, PNG ou WebP</span>
                <span className="flex items-center gap-2 text-ink-soft"><Upload size={15} className="text-brand-600" />Taille maximale : 8 Mo</span>
                <span className="flex items-center gap-2 text-ink-soft"><Check size={15} className="text-brand-600" />Documents lisibles et complets</span>
                <span className="text-xs text-ink-mute">Pièces en langue étrangère : joins une traduction en français si l&apos;établissement la demande.</span>
              </aside>
            </div>
            <Panel title="Lettre de motivation" icon={FileText} action={<span className="text-xs text-ink-mute">{words} mots</span>}>
              <Textarea id="motiv" aria-label="Lettre de motivation" value={motivation} onChange={(ev) => setMotivation(ev.target.value)} rows={8} placeholder={`Pourquoi ${p.title} à ${e.sigle} ? Parle de ton parcours, de ce qui te motive et de ton projet professionnel.`} />
              <span className="text-xs text-ink-mute">Conseil : 250 à 500 mots. Ton brouillon est enregistré à chaque étape.</span>
              {status === "brouillon" && <RelectureNavi texte={motivation} programmeId={p.id} />}
            </Panel>
            <FormError error={save.error} />
            <div className="flex flex-col-reverse justify-between gap-2 sm:flex-row">
              {status === "brouillon" ? <Button variant="ghost" onClick={() => go(0)} className="min-h-[46px]"><ArrowLeft size={17} />Précédent</Button> : <span />}
              <Button onClick={() => go(2)} loading={save.pending} className="min-h-[46px]">Suivant <ArrowRight size={17} /></Button>
            </div>
          </>
        )}

        {step === 2 && (
          <Panel title={status === "piece_demandee" ? "Renvoyer le dossier" : "Récapitulatif"} icon={FileText}>
            <dl className="flex flex-col gap-2 text-sm">
              {[["Établissement", e.nom], ["Formation", p.title], ["Campus", campus || e.ville], ["Pièces jointes", `${nbOblig - missing.length} / ${nbOblig}`], ["Motivation", `${words} mots`]].map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-ink-mute">{k}</dt><dd className="text-right font-bold">{v}</dd></div>)}
            </dl>
            {missing.length > 0 && <Alert tone="error" title="Pièces manquantes" action={<button onClick={() => go(1)} className="btn-ghost py-2">Compléter</button>}>{missing.map((m) => m.libelle).join(", ")}.</Alert>}
            <Checkbox checked={certify} onChange={setCertify}>Je certifie l&apos;exactitude des informations et j&apos;accepte que l&apos;équipe Navigoal vérifie mon dossier puis le transmette à {e.nom}.</Checkbox>
            {status === "brouillon" && <p className="rounded-xl bg-[#f6f8fe] p-3 text-[13px] text-ink-soft">Après l&apos;envoi, il te reste à régler les frais de dossier, une seule fois pour toute ta liste de vœux de l&apos;année (en espèces au cabinet, par mobile money, par virement ou par carte ; rien à payer si c&apos;est déjà fait). Un conseiller Navigoal vérifie alors tes pièces et, si tout est complet et conforme, envoie ton dossier à l&apos;école.</p>}
            <FormError error={submit.error} />
            <div className="flex flex-col-reverse justify-between gap-2 sm:flex-row"><Button variant="ghost" onClick={() => go(1)} className="min-h-[46px]"><ArrowLeft size={17} />Précédent</Button>
              <Button onClick={send} loading={submit.pending} className="min-h-[46px]" disabled={!certify || missing.length > 0}>{status === "piece_demandee" ? "Renvoyer le dossier" : "Envoyer ma candidature"} <ArrowRight size={17} /></Button></div>
          </Panel>
        )}

        {step === 3 && (
          <Panel>
            <div className="flex flex-col items-center gap-3 py-2 text-center">
              <span className={`flex h-16 w-16 items-center justify-center rounded-full ${editable ? "bg-sun-100 text-[#a55a00]" : "bg-[#e8f8ef] text-[#0b7a3d]"}`}>{editable ? <AlertCircle size={32} /> : <PartyPopper size={32} />}</span>
              <h2 className="text-2xl font-extrabold">{editable ? "Candidature pas encore envoyée" : a.status === "paiement_requis" ? "Vœu enregistré !" : "Candidature envoyée !"}</h2>
              <p className="max-w-lg text-sm text-ink-soft">{editable ? "Termine ton dossier puis envoie-le pour qu'il soit transmis à l'établissement." : a.status === "paiement_requis" ? `Ton dossier n° ${a.number} est prêt. Dernière étape : les frais de dossier, une seule fois pour toute ta liste de vœux de l'année. Un conseiller Navigoal vérifie ensuite tes pièces avant l'envoi à ${e.nom}.` : (a as { transmiseLe?: string | null }).transmiseLe ? `Ton dossier n° ${a.number} a été transmis à ${e.nom}. Tu recevras une notification (et un e-mail) à chaque étape.` : `Ton dossier n° ${a.number} est entre les mains de l'équipe Navigoal, qui vérifie tes pièces avant de le transmettre à ${e.nom}. Tu recevras une notification (et un e-mail) à chaque étape.`}</p>
            </div>
            <div className="rounded-2xl border border-[#eef1f8] p-4"><AppProgress status={a.status} transmise={!!(a as { transmiseLe?: string | null }).transmiseLe} /></div>
            <div className="flex flex-col gap-2 sm:flex-row">
              {editable ? <Button onClick={() => setStep(status === "piece_demandee" ? 1 : 0)} className="min-h-[46px]">Reprendre mon dossier</Button> : <>
                {a.status === "paiement_requis" ? <Link href="/espace/accompagnement" className="btn-primary min-h-[46px]">Régler les frais de dossier</Link> : <Link href={`/espace/candidatures/${a.id}`} className="btn-primary min-h-[46px]">Suivre ma candidature</Link>}
                {a.submittedAt && <a href={apiUrl(`/candidatures/${a.id}/bordereau.pdf`)} className="btn-ghost min-h-[46px]"><Download size={16} />Bordereau PDF</a>}
              </>}
              <Link href="/formations" className="btn-ghost min-h-[46px]">Ajouter un autre vœu</Link>
            </div>
          </Panel>
        )}
        <p className="text-center text-xs text-ink-mute">Connecté·e en tant que {user.firstName} {user.lastName}.</p>
      </div>
    </>
  );
}

function Cond({ ok, t, s }: { ok: boolean; t: string; s: string }) {
  return <div className="flex items-start gap-3 rounded-2xl border border-[#eef1f8] p-3.5">{ok ? <CheckCircle2 size={20} className="shrink-0 text-[#0b7a3d]" /> : <AlertCircle size={20} className="shrink-0 text-[#a55a00]" />}<span><b className="block text-sm">{t}</b><span className="text-[13px] text-ink-mute">{s}</span></span></div>;
}
