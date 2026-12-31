"use client";
import { useDestination } from "@/components/ui/Destination";
import { ArrowRight, CalendarCheck, Calculator, Check, FileText, GraduationCap, Home, Mic, MessageCircle, Presentation, RotateCcw, Scale, Send, ShieldCheck, Sparkles, ThumbsDown, ThumbsUp, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "@/components/ui/Link";
import { useDevise } from "@/components/ui/Devise";
import type { Carte } from "@/server/services/navi";
import { EVENEMENT_CONSENTEMENT, lireChoix } from "@/lib/consentement";
import { logoLeger } from "@/lib/photo-variantes";

// Navi, l'assistant IA : bouton flottant sur toutes les pages, panneau de conversation (maquettes Figma validées).
// Il ne s'affiche que si le serveur a une clé API (GET /api/navi), comme le bouton Google.

type Msg = { role: "user" | "assistant"; texte: string; cartes?: Carte[]; erreur?: boolean; trace?: string; avis?: "utile" | "inutile" };
const CLE = "navigoal-navi";

// Bouton déplaçable : glissé à la souris ou au doigt, calé ensuite contre le bord gauche ou droit le plus proche,
// position mémorisée sur cet appareil (localStorage). Un clic sans déplacement ouvre Navi.
type Place = { cote: "gauche" | "droite"; bas: number };
const TAILLE = 64, MARGE = 16;
const basMin = () => (window.innerWidth < 1024 ? 88 : MARGE); // au-dessus de la barre de navigation mobile
const borner = (p: Place): Place => ({ cote: p.cote, bas: Math.round(Math.min(Math.max(p.bas, basMin()), window.innerHeight - TAILLE - MARGE)) });
function useDeplacable() {
  const [place, setPlace] = useState<Place | null>(null);
  const [glisse, setGlisse] = useState<{ x: number; y: number } | null>(null);
  const depart = useRef<{ px: number; py: number; ox: number; oy: number } | null>(null);
  const aBouge = useRef(false);
  const bouton = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    try { const v = localStorage.getItem(`${CLE}-place`); if (v) setPlace(borner(JSON.parse(v) as Place)); } catch { /* stockage indisponible */ }
    const redim = () => setPlace((p) => (p ? borner(p) : p));
    window.addEventListener("resize", redim);
    return () => window.removeEventListener("resize", redim);
  }, []);
  const commencer = useCallback((x: number, y: number) => {
    const r = bouton.current?.getBoundingClientRect();
    if (!r) return;
    depart.current = { px: x, py: y, ox: r.left, oy: r.top };
    aBouge.current = false;
  }, []);
  const bouger = useCallback((x: number, y: number) => {
    const d = depart.current;
    if (!d) return false;
    const dx = x - d.px, dy = y - d.py;
    if (!aBouge.current && Math.hypot(dx, dy) < 6) return false;
    aBouge.current = true;
    setGlisse({ x: Math.min(Math.max(d.ox + dx, 8), window.innerWidth - TAILLE - 8), y: Math.min(Math.max(d.oy + dy, 8), window.innerHeight - TAILLE - 8) });
    return true;
  }, []);
  const finir = useCallback((x: number, y: number) => {
    if (!depart.current) return;
    depart.current = null;
    if (!aBouge.current) return;
    const p = borner({ cote: x < window.innerWidth / 2 ? "gauche" : "droite", bas: window.innerHeight - y - TAILLE / 2 });
    setPlace(p);
    setGlisse(null);
    try { localStorage.setItem(`${CLE}-place`, JSON.stringify(p)); } catch { /* stockage indisponible */ }
  }, []);
  // Doigt : événements tactiles natifs non passifs, pour empêcher le défilement de la page pendant le déplacement
  // (Safari iOS ignore souvent touch-action et annule les événements « pointer » dès que la page défile).
  const refBouton = useCallback((el: HTMLButtonElement | null) => {
    const ancien = bouton.current as (HTMLButtonElement & { _detacher?: () => void }) | null;
    ancien?._detacher?.();
    bouton.current = el;
    if (!el) return;
    let dernier = { x: 0, y: 0 };
    const debut = (e: TouchEvent) => { const t = e.touches[0]; dernier = { x: t.clientX, y: t.clientY }; commencer(t.clientX, t.clientY); };
    const deplacement = (e: TouchEvent) => { const t = e.touches[0]; dernier = { x: t.clientX, y: t.clientY }; if (bouger(t.clientX, t.clientY) && e.cancelable) e.preventDefault(); };
    const fin = (e: TouchEvent) => { if (aBouge.current && e.cancelable) e.preventDefault(); finir(dernier.x, dernier.y); };
    el.addEventListener("touchstart", debut, { passive: true });
    el.addEventListener("touchmove", deplacement, { passive: false });
    el.addEventListener("touchend", fin, { passive: false });
    el.addEventListener("touchcancel", fin, { passive: false });
    (el as HTMLButtonElement & { _detacher?: () => void })._detacher = () => {
      el.removeEventListener("touchstart", debut); el.removeEventListener("touchmove", deplacement);
      el.removeEventListener("touchend", fin); el.removeEventListener("touchcancel", fin);
    };
  }, [commencer, bouger, finir]);
  // Souris et stylet : événements « pointer » (le doigt passe par les événements tactiles ci-dessus).
  const souris = (e: React.PointerEvent) => e.pointerType !== "touch";
  const poignee = {
    ref: refBouton,
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => { if (!souris(e)) return; commencer(e.clientX, e.clientY); e.currentTarget.setPointerCapture(e.pointerId); },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => { if (souris(e)) bouger(e.clientX, e.clientY); },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => { if (souris(e)) finir(e.clientX, e.clientY); },
    onPointerCancel: (e: React.PointerEvent<HTMLElement>) => { if (souris(e)) finir(e.clientX, e.clientY); },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
  /** À appeler dans onClick : faux si le geste était un déplacement. */
  const clicVrai = () => { const ok = !aBouge.current; aBouge.current = false; return ok; };
  const style: React.CSSProperties | undefined = glisse
    ? { left: glisse.x, top: glisse.y, right: "auto", bottom: "auto" }
    : place ? (place.cote === "gauche" ? { left: MARGE, right: "auto", bottom: place.bas } : { right: MARGE, left: "auto", bottom: place.bas }) : undefined;
  return { poignee, clicVrai, style, enGlisse: !!glisse, aGauche: place?.cote === "gauche" && !glisse };
}
const lire = <T,>(k: string, d: T): T => { try { const v = sessionStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const ecrire = (k: string, v: unknown) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible */ } };

const SUGGESTIONS: { icone: ReactNode; texte: string }[] = [
  { icone: <GraduationCap size={15} />, texte: "Je ne sais pas quoi faire après le bac" },
  { icone: <GraduationCap size={15} />, texte: "Trouver ma formation" },
  { icone: <Calculator size={15} />, texte: "Combien ça coûte ?" },
  { icone: <FileText size={15} />, texte: "Où en est mon dossier ?" },
  { icone: <Home size={15} />, texte: "Trouver un logement" },
  { icone: <Scale size={15} />, texte: "Comparer des écoles" },
];

/** Question d'accroche selon la page ouverte. */
function accroche(path: string) {
  if (/^\/formations\/[^/]+/.test(path)) return "Une question sur cette formation ?";
  if (/^\/etablissements\/[^/]+/.test(path)) return "Une question sur cette école ?";
  if (/^\/metiers\/[^/]+/.test(path)) return "Comment devenir ce métier ?";
  if (path.startsWith("/devis")) return "Besoin d'aide pour le budget ?";
  if (path.startsWith("/espace/candidatures")) return "Où en est mon dossier ?";
  return null;
}

/** Gras (**…**), listes à puces ou numérotées, paragraphes ; aucun HTML interprété. */
const PUCE = /^\s*(?:[-•*]|\d+[.)])\s+/;
function Texte({ v }: { v: string }) {
  const ligne = (l: string) => l.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith("**") && p.endsWith("**") ? <strong key={i} className="font-bold text-ink">{p.slice(2, -2)}</strong> : p));
  // Regroupe les lignes en paragraphes et en listes (une liste peut suivre une phrase d'introduction sans ligne vide)
  const blocs: { liste: boolean; num: boolean; lignes: string[] }[] = [];
  for (const brut of v.trim().replace(/^#+\s*/gm, "").split("\n")) {
    const l = brut.trimEnd();
    if (!l.trim()) { blocs.push({ liste: false, num: false, lignes: [] }); continue; }
    const puce = PUCE.test(l);
    const der = blocs[blocs.length - 1];
    if (der && der.lignes.length && der.liste === puce) der.lignes.push(puce ? l.replace(PUCE, "") : l);
    else blocs.push({ liste: puce, num: puce && /^\s*\d/.test(l), lignes: [puce ? l.replace(PUCE, "") : l] });
  }
  return (
    <div className="space-y-2.5 leading-relaxed">
      {blocs.filter((b) => b.lignes.length).map((b, i) => b.liste
        ? (b.num
          ? <ol key={i} className="list-decimal space-y-1.5 pl-5 marker:font-bold marker:text-brand-600">{b.lignes.map((l, k) => <li key={k}>{ligne(l)}</li>)}</ol>
          : <ul key={i} className="space-y-1.5">{b.lignes.map((l, k) => <li key={k} className="flex gap-2"><span aria-hidden className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" /><span>{ligne(l)}</span></li>)}</ul>)
        : <p key={i}>{b.lignes.map((l, k) => <span key={k}>{k > 0 && <br />}{ligne(l)}</span>)}</p>)}
    </div>
  );
}

// Geste proposé par Navi : rien ne se passe sans le clic « Confirmer » de la personne.
function Action({ c, fermer }: { c: Extract<Carte, { type: "action" }>; fermer: () => void }) {
  const [etat, setEtat] = useState<"attente" | "envoi" | "fait" | "erreur">("attente");
  const [contact, setContact] = useState(false); // salon : l'école peut me recontacter (facultatif)
  const [lien, setLien] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const confirmer = async () => {
    setEtat("envoi");
    try {
      const r = c.action === "candidature"
        ? await fetch("/api/candidatures/", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ programId: c.programmeId }) })
        : c.action === "salon"
        ? await fetch(`/api/salons/${c.salonId}/inscription/?via=navi`, { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ accordContact: contact }) })
        : await fetch("/api/rendez-vous/", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ topic: c.sujet, channel: "whatsapp", notes: "Demande faite depuis Navi." }) });
      const d = await r.json().catch(() => null);
      if (!r.ok && c.action === "rendez_vous" && d?.error?.code === "paiement_requis") { setMessage("Ce rendez-vous est payant : choisis ton moyen de paiement sur la page du conseiller."); setLien(c.suivi || "/espace/conseiller/"); setEtat("erreur"); return; }
      if (!r.ok) { setMessage(d?.error?.message ?? "Ça n'a pas marché. Réessaie."); setEtat("erreur"); return; }
      setLien(c.action === "candidature" ? "/espace/candidatures/" : c.action === "salon" ? `/salons/${c.salonId}/` : c.suivi);
      setEtat("fait");
    } catch { setMessage("Connexion interrompue. Réessaie."); setEtat("erreur"); }
  };
  const Icone = c.action === "candidature" ? FileText : c.action === "salon" ? Presentation : CalendarCheck;
  return (
    <div className="rounded-2xl border border-brand-200 bg-white p-3.5">
      <div className="flex items-start gap-2.5 text-[13.5px] font-bold text-ink"><Icone size={17} className="mt-0.5 shrink-0 text-brand-600" />{c.libelle}</div>
      {etat === "fait"
        ? <div className="mt-2.5 space-y-2">
            <p className="flex items-center gap-1.5 text-[12.5px] font-bold text-[#0b7a3d]"><Check size={15} />{c.action === "candidature" ? "Ajoutée à ta liste de vœux : complète ton dossier une seule fois, puis soumets toute ta liste à Navigoal." : c.action === "salon" ? "Inscription confirmée : tu recevras le lien et un rappel avant le salon." : "Demande envoyée : un conseiller te recontacte."}</p>
            {lien && <Link href={lien} onClick={fermer} className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-[13px] font-bold text-white hover:bg-brand-700">{c.action === "candidature" ? "Voir ma liste de vœux" : c.action === "salon" ? "Voir le salon" : "Voir mes rendez-vous"}<ArrowRight size={14} /></Link>}
          </div>
        : <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {c.action === "salon" && <label className="flex w-full items-start gap-2 text-[12px] text-ink-soft"><input type="checkbox" checked={contact} onChange={(e) => setContact(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-600" />{c.ecole} peut me recontacter (facultatif)</label>}
            <button type="button" onClick={confirmer} disabled={etat === "envoi"} className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-[13px] font-bold text-white hover:bg-brand-700 disabled:opacity-60"><Check size={15} />{etat === "envoi" ? "Un instant…" : "Confirmer"}</button>
            <span className="text-[11.5px] text-ink-mute">Rien n&apos;est fait sans ta confirmation.</span>
            {etat === "erreur" && <span className="w-full text-[12px] font-bold text-[#b8213f]">{message}</span>}
            {etat === "erreur" && lien && <Link href={lien} onClick={fermer} className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-[13px] font-bold text-white hover:bg-brand-700">Réserver et payer<ArrowRight size={14} /></Link>}
          </div>}
    </div>
  );
}

// Avis sur une réponse : une fois par réponse, enregistré dans le suivi de Navi (/admin/navi).
function Avis({ m, noter }: { m: Msg; noter: (a: "utile" | "inutile") => void }) {
  if (!m.trace || m.erreur || !m.texte) return null;
  if (m.avis) return <p className="mt-1.5 pl-1 text-[11.5px] text-ink-mute">{m.avis === "utile" ? "Merci, ça m'aide à progresser 🙏" : "Merci. Reformule ta question ou demande un conseiller."}</p>;
  const B = ({ a, I, l }: { a: "utile" | "inutile"; I: typeof ThumbsUp; l: string }) => <button type="button" onClick={() => noter(a)} aria-label={l} title={l} className="rounded-lg p-1.5 text-ink-mute hover:bg-white hover:text-brand-700"><I size={14} /></button>;
  return <div className="mt-1 flex items-center gap-0.5 pl-0.5"><B a="utile" I={ThumbsUp} l="Réponse utile" /><B a="inutile" I={ThumbsDown} l="Réponse pas utile" /></div>;
}

function Cartes({ cartes, whatsapp, resume, onSuggestion, fermer }: { cartes: Carte[]; whatsapp: string | null; resume: string; onSuggestion: (s: string) => void; fermer: () => void }) {
  return (
    <div className="mt-2.5 space-y-2.5">
      {cartes.map((c, i) => {
        if (c.type === "etablissement") return (
          <Link key={i} href={c.href} onClick={fermer} className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 transition hover:border-brand-300 hover:shadow-sm">
            <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl border border-slate-100 bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element -- logos déjà optimisés, servis tels quels */}
              {c.logo ? <img src={logoLeger(c.logo)} alt="" className="h-full w-full object-contain" loading="lazy" /> : <GraduationCap size={18} className="text-brand-600" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-1.5 text-[14px] font-extrabold text-ink">{c.sigle}<span className="text-[12px] font-medium text-ink-mute">· {c.ville}</span>{c.badge && <span className="rounded-full bg-sun-100 px-2 py-0.5 text-[10.5px] font-bold text-[#a55a00]">{c.badge}</span>}</span>
              <span className="block truncate text-[12px] text-ink-mute">{c.nom}</span>
              <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[11.5px]"><span className="rounded-full bg-[#e8f8ef] px-2 py-0.5 font-bold text-[#0b7a3d]">{c.label}</span>{c.parAn && <span className="font-bold text-brand-700">{c.parAn}</span>}</span>
            </span>
            <ArrowRight size={16} className="shrink-0 text-brand-600" />
          </Link>
        );
        if (c.type === "devis") return (
          <div key={i} className="rounded-2xl border border-slate-200/80 bg-white p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wide text-ink-mute">{c.titre}</div>
            <div className="mt-1 text-[22px] font-extrabold leading-tight text-ink">{c.total}</div>
            <div className="text-[12px] text-ink-mute">{c.sousTotal}</div>
            <div className="mt-1 text-[12px] text-ink-soft">{c.detail}</div>
            <Link href={c.href} onClick={fermer} className="mt-2.5 flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-[13px] font-bold text-brand-700 hover:border-brand-300"><Calculator size={15} />Voir le devis complet (visa, billets…)</Link>
          </div>
        );
        if (c.type === "liens") return (
          <div key={i} className="flex flex-wrap gap-2">
            {c.liens.map((l) => <Link key={l.href} href={l.href} onClick={fermer} className={l.principal ? "inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-[13px] font-bold text-white hover:bg-brand-700" : "inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-[13px] font-bold text-brand-700 hover:border-brand-300"}>{l.libelle}<ArrowRight size={14} /></Link>)}
          </div>
        );
        if (c.type === "conseiller") return whatsapp
          ? <a key={i} href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(`Bonjour, je viens de Navi (assistant Navigoal). ${resume}`.slice(0, 900))}`} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-2.5 text-[14px] font-extrabold text-ink"><MessageCircle size={17} />Continuer sur WhatsApp</a>
          : <a key={i} href={`mailto:contact@navigoal.net?subject=${encodeURIComponent("Question (depuis Navi)")}&body=${encodeURIComponent(resume.slice(0, 900))}`} className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-[14px] font-bold text-brand-700"><MessageCircle size={17} />Écrire à un conseiller</a>;
        if (c.type === "action") return <Action key={i} c={c} fermer={fermer} />;
        if (c.type === "suggestions") return (
          <div key={i} className="flex flex-wrap gap-1.5">
            {c.suggestions.map((s) => <button key={s} type="button" onClick={() => onSuggestion(s)} className="rounded-full bg-brand-50 px-3 py-1.5 text-[12.5px] font-bold text-brand-700 hover:bg-brand-100">{s}</button>)}
          </div>
        );
        return null;
      })}
    </div>
  );
}

// Mascotte de Navi : fennec futé en 3D (public/brand/navi-fennec.webp).
// eslint-disable-next-line @next/next/no-img-element -- petite image statique, déjà optimisée (WebP 8 Ko)
const Fennec = ({ className }: { className: string }) => <img src="/brand/navi-fennec.webp" alt="" draggable={false} width={200} height={200} className={`shrink-0 bg-white object-cover ${className}`} />;
const Avatar = () => <Fennec className="mt-0.5 h-8 w-8 rounded-full ring-1 ring-brand-100" />;

// Invitation à tester Navi : fenêtre affichée 10 secondes à l'arrivée sur le site public, une fois tous les 7 jours.
// Elle se ferme seule, avec la croix, la touche Échap ou un clic n'importe où ; son bouton ouvre Navi.
const INVITATION_DUREE = 10000;
const INVITATION_DELAI = 1200; // laisse la page s'afficher avant
const INVITATION_INTERVALLE = 7 * 864e5;
const SANS_INVITATION = /^\/(admin|etablissement|bailleur|conseiller|connexion|inscription|verification|mot-de-passe-oublie|premiere-connexion|paiement|acces-restreint)(\/|$)/;
const invitationVue = () => { try { return Date.now() - Number(localStorage.getItem(`${CLE}-invitation`) ?? 0) < INVITATION_INTERVALLE; } catch { return true; } };
const noterInvitation = () => { try { localStorage.setItem(`${CLE}-invitation`, String(Date.now())); } catch { /* stockage indisponible */ } };

function Invitation({ fermer, ouvrirNavi }: { fermer: () => void; ouvrirNavi: () => void }) {
  useEffect(() => {
    const t = setTimeout(fermer, INVITATION_DUREE);
    const echap = (e: KeyboardEvent) => { if (e.key === "Escape") fermer(); };
    window.addEventListener("keydown", echap);
    return () => { clearTimeout(t); window.removeEventListener("keydown", echap); };
  }, [fermer]);
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[2px] motion-safe:animate-[naviFondu_.25s_ease-out] print:hidden" onClick={fermer}>
      <section role="dialog" aria-modal="true" aria-labelledby="navi-invitation-titre" className="relative w-full max-w-sm overflow-hidden rounded-[28px] bg-white text-center shadow-[0_30px_80px_-20px_rgba(10,20,60,.45)] motion-safe:animate-[naviApparition_.35s_cubic-bezier(.2,.9,.3,1.2)]">
        <button type="button" onClick={fermer} aria-label="Fermer" className="absolute right-3 top-3 rounded-full p-2 text-ink-mute transition hover:bg-[#f1f4fd] hover:text-ink"><X size={18} /></button>
        <div className="bg-gradient-to-b from-brand-50 to-white px-6 pb-2 pt-8">
          <Fennec className="mx-auto h-24 w-24 rounded-full ring-4 ring-white shadow-lg" />
          <span className="chip mt-4 bg-brand-600 text-white"><Sparkles size={13} />Nouveau · Intelligence artificielle</span>
        </div>
        <div className="px-6 pb-6 pt-3">
          <h2 id="navi-invitation-titre" className="text-[22px] font-extrabold leading-tight">Viens tester Navi, notre IA</h2>
          <p className="mt-2 text-[15px] text-ink-soft">Construis ton projet scolaire et professionnel avec un seul outil : métiers, formations, écoles et budget, au même endroit.</p>
          <button type="button" onClick={(e) => { e.stopPropagation(); ouvrirNavi(); }} className="btn-primary mt-5 w-full justify-center"><MessageCircle size={18} />Discuter avec Navi<ArrowRight size={16} /></button>
        </div>
        <span aria-hidden className="absolute bottom-0 left-0 h-1 w-full origin-left bg-brand-600 motion-safe:animate-[naviCompte_10s_linear_forwards] motion-reduce:hidden" />
      </section>
    </div>
  );
}

export function Navi() {
  const path = usePathname() ?? "/";
  const { pays } = useDevise();
  const { destination: dest, choisie } = useDestination();
  const destination = choisie ? dest : null;
  const [actif, setActif] = useState(false);
  const [ouvert, setOuvert] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [saisie, setSaisie] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [connecte, setConnecte] = useState<boolean | null>(null);
  // Accueil personnalisé (élève ou parent connecté) : profil du compte et fiche de suivi de Navi.
  const [accueil, setAccueil] = useState<{ texte: string | null; suggestions: string[] }>({ texte: null, suggestions: [] });
  const [whatsapp, setWhatsapp] = useState<string | null>(null);
  const [bulle, setBulle] = useState(false);
  const [ecoute, setEcoute] = useState(false);
  const [invitation, setInvitation] = useState(false);
  const [invitationActive, setInvitationActive] = useState(false);
  const [ia, setIa] = useState(true); // faux : version simplifiée, sans IA (service d'IA en panne)
  const deplace = useDeplacable();
  const fil = useRef<HTMLDivElement>(null);
  const champ = useRef<HTMLTextAreaElement>(null);
  const annule = useRef<AbortController | null>(null);

  useEffect(() => {
    const memo = lire<{ actif: boolean; invitation: boolean; ia?: boolean } | null>(`${CLE}-etat`, null);
    if (memo !== null) { setActif(memo.actif); setInvitationActive(memo.invitation); setIa(memo.ia !== false); }
    else fetch("/api/navi/").then((r) => r.json()).then((d) => {
      const e = { actif: !!d.actif, invitation: !!d.invitation, ia: d.ia !== false };
      setActif(e.actif); setInvitationActive(e.invitation); setIa(e.ia); ecrire(`${CLE}-etat`, e);
    }).catch(() => {});
    setMsgs(lire<Msg[]>(`${CLE}-fil`, []));
  }, []);
  useEffect(() => { ecrire(`${CLE}-fil`, msgs.slice(-30)); }, [msgs]);
  useEffect(() => {
    if (!ouvert) return;
    fetch("/api/session/").then((r) => r.json()).then((d) => {
      setConnecte(!!d?.user);
      if (d?.user) fetch("/api/navi/accueil/").then((r) => r.json()).then((a) => setAccueil({ texte: a?.texte ?? null, suggestions: Array.isArray(a?.suggestions) ? a.suggestions : [] })).catch(() => {});
    }).catch(() => setConnecte(false));
    fetch("/api/contact/").then((r) => r.json()).then((d) => setWhatsapp(d?.whatsapp ?? null)).catch(() => {});
    setTimeout(() => champ.current?.focus(), 50);
    const echap = (e: KeyboardEvent) => { if (e.key === "Escape") setOuvert(false); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [ouvert]);
  useEffect(() => { fil.current?.scrollTo({ top: fil.current.scrollHeight }); }, [msgs, ouvert]);
  // L'invitation attend la réponse au bandeau des cookies (deux fenêtres l'une sur l'autre sinon).
  const [choixCookies, setChoixCookies] = useState(true);
  useEffect(() => {
    const maj = () => setChoixCookies(lireChoix() !== null);
    maj();
    window.addEventListener(EVENEMENT_CONSENTEMENT, maj);
    return () => window.removeEventListener(EVENEMENT_CONSENTEMENT, maj);
  }, []);
  // Invitation à tester Navi (site public seulement, une fois tous les 7 jours).
  useEffect(() => {
    if (!actif || !invitationActive || ouvert || !choixCookies || SANS_INVITATION.test(path) || invitationVue()) return;
    ecrire(`${CLE}-bulle-${path}`, true); // pas de bulle d'accroche en plus sur cette page
    const t = setTimeout(() => { noterInvitation(); setInvitation(true); }, INVITATION_DELAI);
    return () => clearTimeout(t);
  }, [actif, invitationActive, ouvert, choixCookies, path]);
  const fermerInvitation = useCallback(() => setInvitation(false), []);

  // Bulle d'accroche contextuelle, une fois par page et par session.
  const question = accroche(path);
  useEffect(() => {
    if (!actif || !question || ouvert || lire(`${CLE}-bulle-${path}`, false)) return;
    const t = setTimeout(() => { setBulle(true); ecrire(`${CLE}-bulle-${path}`, true); }, 2500);
    const u = setTimeout(() => setBulle(false), 12000);
    return () => { clearTimeout(t); clearTimeout(u); setBulle(false); };
  }, [actif, question, path, ouvert]);

  const envoyer = useCallback(async (texte: string) => {
    const t = texte.trim();
    if (!t || envoi) return;
    const histo: Msg[] = [...msgs.filter((m) => !m.erreur), { role: "user", texte: t }];
    setMsgs([...msgs, { role: "user", texte: t }, { role: "assistant", texte: "" }]);
    setSaisie(""); setEnvoi(true); setBulle(false);
    const maj = (f: (m: Msg) => Msg) => setMsgs((xs) => [...xs.slice(0, -1), f(xs[xs.length - 1])]);
    const ctrl = new AbortController();
    annule.current = ctrl;
    try {
      const r = await fetch("/api/navi/", {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", signal: ctrl.signal,
        body: JSON.stringify({ messages: histo.slice(-24).map((m) => ({ role: m.role, texte: m.texte.slice(0, 4000) })), page: { chemin: window.location.pathname + window.location.search, titre: document.title }, pays, destination }),
      });
      if (!r.ok || !r.body) {
        const d = await r.json().catch(() => null);
        // Fin de l'essai d'un visiteur : on propose la création de compte plutôt qu'une impasse.
        // `suite` ramène sur la page en cours après l'inscription ; l'échange reste dans l'onglet.
        const suite = encodeURIComponent(window.location.pathname + window.location.search);
        const cartes: Carte[] | undefined = d?.error?.code === "essai"
          ? [{ type: "liens", liens: [{ libelle: "Créer mon compte", href: `/inscription/?suite=${suite}`, principal: true }, { libelle: "J'ai déjà un compte", href: `/connexion/?suite=${suite}` }] }, { type: "conseiller" }]
          : r.status === 429 ? [{ type: "conseiller" }] : undefined;
        maj((m) => ({ ...m, texte: d?.error?.message ?? "Navi est momentanément indisponible. Réessaie dans un instant.", erreur: true, cartes }));
        return;
      }
      const lecteur = r.body.getReader();
      const dec = new TextDecoder();
      let tampon = "", base = "", tour = "";
      for (;;) {
        const { done, value } = await lecteur.read();
        if (done) break;
        tampon += dec.decode(value, { stream: true });
        const lignes = tampon.split("\n");
        tampon = lignes.pop() ?? "";
        for (const l of lignes) {
          if (!l.trim()) continue;
          const e = JSON.parse(l) as { t: string; v?: unknown };
          if (e.t === "trace") { setIa(true); maj((m) => ({ ...m, trace: e.v as string })); }
          else if (e.t === "mode") setIa(false);
          else if (e.t === "etape") { if (tour.trim()) base = `${base}${base ? "\n\n" : ""}${tour.trim()}`; tour = ""; }
          else if (e.t === "texte") tour += e.v as string;
          else if (e.t === "efface") tour = "";
          else if (e.t === "cartes") maj((m) => ({ ...m, cartes: [...(m.cartes ?? []), ...(e.v as Carte[])] }));
          else if (e.t === "erreur") maj((m) => ({ ...m, texte: e.v as string, erreur: true }));
          if (e.t === "texte" || e.t === "efface" || e.t === "etape") { const v = `${base}${base && tour.trim() ? "\n\n" : ""}${tour}`; maj((m) => ({ ...m, texte: v })); }
        }
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") maj((m) => ({ ...m, texte: "Connexion interrompue. Réessaie.", erreur: true }));
    } finally {
      setEnvoi(false);
      annule.current = null;
    }
  }, [envoi, msgs, pays, destination]);

  const noter = (i: number, avis: "utile" | "inutile") => {
    const trace = msgs[i]?.trace;
    if (!trace) return;
    setMsgs((xs) => xs.map((m, j) => (j === i ? { ...m, avis } : m)));
    void fetch("/api/navi/avis/", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ trace, avis }) }).catch(() => {});
  };

  const dicter = () => {
    const W = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    const SR = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!SR) return;
    const rec = new SR();
    rec.lang = "fr-FR"; rec.interimResults = false;
    rec.onresult = (ev) => setSaisie((s) => `${s}${s ? " " : ""}${ev.results[0][0].transcript}`);
    rec.onend = () => setEcoute(false);
    setEcoute(true); rec.start();
  };
  const dictee = typeof window !== "undefined" && ("webkitSpeechRecognition" in window || "SpeechRecognition" in window);

  if (!actif) return null;
  const resume = msgs.filter((m) => m.role === "user").slice(-3).map((m) => m.texte).join(" / ");
  const fermer = () => setOuvert(false);

  return (
    <>
      {invitation && !ouvert && <Invitation fermer={fermerInvitation} ouvrirNavi={() => { setInvitation(false); setOuvert(true); }} />}
      {!ouvert && (
        <div style={deplace.style} className={`fixed bottom-24 right-4 z-40 flex items-center gap-3 lg:bottom-6 lg:right-6 print:hidden max-lg:[html[data-bandeau-cookies]_&]:hidden ${deplace.aGauche ? "flex-row-reverse" : ""}`}>
          {bulle && question && !deplace.enGlisse && <button type="button" onClick={() => { setOuvert(true); void envoyer(question); }} className="hidden rounded-full border border-slate-200 bg-white px-4 py-2.5 text-[13.5px] font-bold text-ink shadow-[0_10px_30px_-12px_rgba(11,21,51,.35)] sm:block">{question}</button>}
          <button type="button" {...deplace.poignee} onClick={() => { if (deplace.clicVrai()) setOuvert(true); }} aria-label="Ouvrir Navi, l'assistant Navigoal (vous pouvez déplacer ce bouton)" title="Cliquer pour discuter · glisser pour déplacer" style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none" }} className={`relative h-16 w-16 touch-none select-none rounded-full bg-white p-0.5 ring-[3px] ring-brand-600 shadow-[0_14px_34px_-10px_rgba(26,71,245,.6)] transition ${deplace.enGlisse ? "scale-110 cursor-grabbing shadow-[0_24px_44px_-12px_rgba(26,71,245,.7)]" : "cursor-grab hover:-rotate-6 hover:scale-105"}`}>
            <Fennec className="h-full w-full rounded-full" />
            <span aria-hidden className="absolute -right-0.5 -top-0.5 h-4 w-4 rounded-full border-2 border-white bg-[#22c55e]" />
          </button>
        </div>
      )}
      {ouvert && (
        <section role="dialog" aria-label="Navi, assistant Navigoal" className="fixed inset-0 z-50 flex flex-col bg-[#f6f8fe] sm:inset-auto sm:bottom-6 sm:right-6 sm:h-[min(700px,calc(100vh-48px))] sm:w-[410px] sm:overflow-hidden sm:rounded-3xl sm:border sm:border-slate-200 sm:shadow-[0_30px_80px_-20px_rgba(11,21,51,.45)] print:hidden">
          <header className="flex items-center gap-3 border-b border-slate-200/80 bg-white px-4 py-3">
            <Fennec className="h-10 w-10 rounded-full ring-2 ring-brand-100" />
            <div className="min-w-0 flex-1">
              <div className="text-[15.5px] font-extrabold text-ink">Navi</div>
              <div className="flex items-center gap-1.5 truncate text-[12px] text-ink-mute"><span className="h-2 w-2 shrink-0 rounded-full bg-[#22c55e]" /><span className="truncate">Répond avec les données Navigoal</span></div>
            </div>
            {msgs.length > 0 && !envoi && <button type="button" onClick={() => setMsgs([])} aria-label="Nouvelle conversation" title="Nouvelle conversation" className="rounded-lg p-1.5 text-ink-mute hover:bg-slate-100"><RotateCcw size={17} /></button>}
            <button type="button" onClick={fermer} aria-label="Fermer" className="rounded-lg p-1.5 text-ink-soft hover:bg-slate-100"><X size={20} /></button>
          </header>

          <div ref={fil} className="flex-1 space-y-3.5 overflow-y-auto px-4 py-4 text-[14.5px] leading-relaxed text-ink-soft">
            <div className="flex gap-2.5">
              <Avatar />
              <div className="rounded-2xl rounded-tl-md border border-slate-200/80 bg-white px-3.5 py-2.5">{accueil.texte ?? <>Salut 👋 Moi c&apos;est Navi. Tu sais déjà ce que tu veux faire, ou tu hésites encore ? Raconte-moi, on regarde ça ensemble : métiers, formations, écoles et budget.</>}</div>
            </div>
            {msgs.length === 0 && (
              <div className="pl-[38px]">
                <div className="mb-2 text-[11.5px] font-bold uppercase tracking-wide text-ink-mute">Suggestions</div>
                <div className="flex flex-col items-start gap-2">
                  {accueil.suggestions.map((s) => <button key={s} type="button" onClick={() => envoyer(s)} className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3.5 py-2 text-left text-[13.5px] font-bold text-brand-700"><Sparkles size={15} className="shrink-0" />{s}</button>)}
                  {question && <button type="button" onClick={() => envoyer(question)} className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3.5 py-2 text-[13.5px] font-bold text-brand-700"><Sparkles size={15} />{question}</button>}
                  {SUGGESTIONS.filter((s) => s.texte !== question).slice(0, accueil.suggestions.length ? 2 : undefined).map((s) => <button key={s.texte} type="button" onClick={() => envoyer(s.texte)} className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-[13.5px] font-bold text-ink hover:border-brand-300"><span className="text-brand-600">{s.icone}</span>{s.texte}</button>)}
                </div>
                {connecte === false && (
                  <div className="mt-4 flex gap-2.5 rounded-2xl border border-brand-100 bg-brand-50/70 p-3 text-[12.5px] text-ink-soft">
                    <ShieldCheck size={16} className="mt-0.5 shrink-0 text-brand-600" />
                    <span><Link href={`/connexion/?suite=${encodeURIComponent(path)}`} onClick={fermer} className="font-bold text-ink underline-offset-2 hover:underline">Connecte-toi</Link> pour que Navi suive tes candidatures, tes paiements et ton logement.</span>
                  </div>
                )}
              </div>
            )}
            {msgs.map((m, i) => m.role === "user"
              ? <div key={i} className="flex justify-end"><div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-tr-md bg-brand-600 px-3.5 py-2.5 text-white">{m.texte}</div></div>
              : (
                <div key={i} className="flex gap-2.5">
                  <Avatar />
                  <div className="min-w-0 flex-1">
                    <div className={`rounded-2xl rounded-tl-md border px-3.5 py-2.5 ${m.erreur ? "border-[#ffd0da] bg-[#fff5f7]" : "border-slate-200/80 bg-white"}`}>
                      {m.texte ? <Texte v={m.texte} /> : <span className="inline-flex gap-1 py-1" aria-label="Navi réfléchit"><span className="h-2 w-2 animate-bounce rounded-full bg-brand-400" /><span className="h-2 w-2 animate-bounce rounded-full bg-brand-400 [animation-delay:120ms]" /><span className="h-2 w-2 animate-bounce rounded-full bg-brand-400 [animation-delay:240ms]" /></span>}
                    </div>
                    {m.cartes && <Cartes cartes={m.cartes} whatsapp={whatsapp} resume={resume} onSuggestion={envoyer} fermer={fermer} />}
                    {!(envoi && i === msgs.length - 1) && <Avis m={m} noter={(a) => noter(i, a)} />}
                  </div>
                </div>
              ))}
          </div>

          <form onSubmit={(e) => { e.preventDefault(); void envoyer(saisie); }} className="border-t border-slate-200/80 bg-white px-3.5 pb-3 pt-3">
            <div className="flex items-end gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 focus-within:border-brand-400">
              <textarea ref={champ} value={saisie} onChange={(e) => setSaisie(e.target.value)} maxLength={1500} rows={1} placeholder={msgs.length ? "Écris-moi…" : "Ex. : je suis en terminale D, j'hésite…"}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void envoyer(saisie); } }}
                className="max-h-28 min-h-[36px] flex-1 resize-none border-0 bg-transparent py-1.5 shadow-none outline-none ring-0 focus:border-0 focus:shadow-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 text-[16px] text-ink placeholder:text-ink-mute sm:text-[14.5px]" aria-label="Ton message pour Navi" />
              {dictee && <button type="button" onClick={dicter} aria-label="Dicter" className={`rounded-lg p-2 ${ecoute ? "text-[#b8213f]" : "text-ink-mute hover:text-ink"}`}><Mic size={18} /></button>}
              {envoi
                ? <button type="button" onClick={() => annule.current?.abort()} aria-label="Arrêter" className="grid h-9 w-9 place-items-center rounded-xl bg-ink text-white"><X size={16} /></button>
                : <button type="submit" disabled={!saisie.trim()} aria-label="Envoyer" className="grid h-9 w-9 place-items-center rounded-xl bg-brand-600 text-white disabled:opacity-40"><Send size={16} /></button>}
            </div>
            <p className="mt-2 text-center text-[11px] leading-snug text-ink-mute">{ia ? "Réponses générées par une IA à partir des données Navigoal." : "Version simplifiée : réponses automatiques à partir des données Navigoal."} Vérifie toujours avant de payer.</p>
          </form>
        </section>
      )}
    </>
  );
}

type SpeechRec = { lang: string; interimResults: boolean; start: () => void; onresult: (ev: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void; onend: () => void };
