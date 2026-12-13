"use client";
/* eslint-disable @next/next/no-img-element -- logos déjà optimisés */
import Link from "@/components/ui/Link";
import { AlarmClock, Building2, CalendarDays, CheckCircle2, Crown, FileCheck2, Gavel, Inbox, KeyRound, LifeBuoy, Mail, MessagesSquare, PenSquare, Search, Send, StickyNote, Timer, Undo2, X, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, Button, Chip, Empty, Kpi, Loading, Panel, StatusBadge, Table, dateFr, since, useToast } from "@/components/app/kit";
import { DOC_TYPES, Field, FormError, Input, Select, Textarea } from "@/components/app/form";
import { useAction, useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { CorpsMessage, LancerAppel } from "@/components/espace/Conversation";
import { dateLongue } from "@/lib/calendrier";
import { AdminHeader, Flag, LoadError, PAYS_OPTS, Pager, Toggle, qs, useDebounced } from "./shared";

// ---------------------------------------------------------------- Toutes les candidatures
type Ligne = { id: string; number: string; status: string; submittedAt: string | null; attente: number | null; student: { id: string; firstName: string; lastName: string; country: string | null }; program: string; establishment: { id: string; sigle: string; nom: string; logo: string | null; assisted: boolean } };
type Liste = { items: Ligne[]; page: number; stats: { total: number; enRetard: number; accompagnees: number; pieces: number; ecolesAccompagnees: number; aVerifier: number } };
const STATUTS: [string, string][] = [["", "Tous les statuts"], ["verification_navigoal", "À vérifier par Navigoal"], ["paiement_requis", "Paiement attendu"], ["soumise", "Transmise à l'école"], ["paiement_confirme", "Paiement confirmé"], ["en_verification", "En vérification"], ["piece_demandee", "Pièce demandée"], ["complet", "Dossier complet"], ["en_traitement", "En traitement"], ["acceptee", "Acceptée"], ["refusee", "Refusée"], ["liste_attente", "Liste d'attente"], ["desistee", "Désistement"]];

export function AdminCandidatures() {
  const [q, setQ] = useState("");
  // Lien d'une notification « Dossier à vérifier » : /admin/candidatures/?q=<numéro>
  useEffect(() => { const v = new URLSearchParams(window.location.search).get("q"); if (v) setQ(v); }, []);
  const dq = useDebounced(q);
  const [f, setF] = useState({ statut: "", pays: "", gere: "", attente: false, page: 1 });
  const r = useApi<Liste>(`/admin/candidatures${qs({ q: dq, statut: f.statut, pays: f.pays, gere: f.gere, attente: f.attente ? "1" : "", page: f.page })}`);
  const a = useAction();
  const ouvrir = (id: string) => a.run(async () => { const c = await api<{ id: string }>(`/admin/candidatures/${id}/fil`, { method: "POST" }); location.href = `/admin/messagerie?fil=${c.id}`; });
  const s = r.data?.stats;
  return (
    <div className="min-w-0">
      <AdminHeader title="Candidatures" sub={s ? `Toutes les écoles · ${s.total} candidatures · ${s.enRetard} en attente de l'école depuis 3 jours ou plus` : "Toutes les écoles"} />
      {s && (
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi icon={AlarmClock} tone="rose" label="En attente ≥ 3 jours" value={s.enRetard} sub="à reprendre par l'équipe" />
          <Kpi icon={LifeBuoy} label="Gérées par Navigoal" value={s.accompagnees} sub={`mode accompagné : ${s.ecolesAccompagnees} école${s.ecolesAccompagnees > 1 ? "s" : ""}`} />
          <Kpi icon={FileCheck2} tone="sun" label="Pièces en attente" value={s.pieces} sub="le candidat doit déposer" />
          <button type="button" onClick={() => setF({ ...f, statut: "verification_navigoal", page: 1 })} className="text-left"><Kpi icon={Inbox} tone="violet" label="À vérifier par Navigoal" value={s.aVerifier} sub={`sur ${s.total} candidatures envoyées`} /></button>
        </div>
      )}
      <Panel>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative basis-full sm:min-w-[240px] sm:flex-1 sm:basis-auto"><Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-mute" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, n° de dossier, e-mail…" className="pl-10" aria-label="Rechercher" /></div>
          <Select aria-label="Statut" value={f.statut} onChange={(e) => setF({ ...f, statut: e.target.value, page: 1 })} options={STATUTS} className="w-full sm:w-auto" />
          <Select aria-label="Pays" value={f.pays} onChange={(e) => setF({ ...f, pays: e.target.value, page: 1 })} options={[["", "Tous les pays"], ...PAYS_OPTS]} className="w-full sm:w-auto" />
          <Select aria-label="Géré par" value={f.gere} onChange={(e) => setF({ ...f, gere: e.target.value, page: 1 })} options={[["", "Géré par : tous"], ["navigoal", "Navigoal (accompagné)"], ["ecole", "École"]]} className="w-full sm:w-auto" />
          <button onClick={() => setF({ ...f, attente: !f.attente, page: 1 })} className={`chip gap-1.5 px-3 py-2 ${f.attente ? "bg-[#d42a50] text-white" : "bg-[#ffecef] text-[#b8213f]"}`}><AlarmClock size={14} />En attente ≥ 3 j</button>
        </div>
        <FormError error={a.error} />
        {r.error ? <LoadError error={r.error} reload={r.reload} /> : r.loading && !r.data ? <Loading /> : !r.data?.items.length ? <Empty icon={Inbox} title="Aucune candidature" /> : (
          <>
            <Table
              rows={r.data.items} rowKey={(x) => x.id} empty="Aucune candidature"
              cols={[
                { h: "Candidature", c: (x) => <span><b className="whitespace-nowrap">{x.number}</b><span className="block text-xs font-normal text-ink-mute">{x.student.firstName} {x.student.lastName[0]}. <Flag code={x.student.country} /></span></span> },
                { h: "École", c: (x) => <span className="flex items-center gap-2">{x.establishment.logo && <img src={x.establishment.logo} alt="" className="h-7 w-7 shrink-0 rounded-lg border border-slate-100 object-contain" />}<b>{x.establishment.sigle}</b></span> },
                { h: "Formation", c: (x) => <span className="block max-w-[220px] truncate">{x.program}</span> },
                { h: "Statut", c: (x) => <StatusBadge status={x.status} /> },
                { h: "En attente", c: (x) => <b className={(x.attente ?? 0) >= 3 ? "text-[#b8213f]" : ""}>{x.attente == null ? "—" : `${x.attente} j`}</b> },
                { h: "Géré par", c: (x) => x.establishment.assisted ? <Chip><LifeBuoy size={12} className="mr-1 inline" />Navigoal</Chip> : <Chip tone="grey"><Building2 size={12} className="mr-1 inline" />École</Chip> },
                { h: <span className="sr-only">Actions</span>, className: "text-right", c: (x) => <span className="inline-flex flex-wrap justify-end gap-1.5"><Button size="sm" variant="ghost" onClick={() => ouvrir(x.id)}>Échanger</Button><Link href={`/etablissement/candidatures/${x.id}?eid=${x.establishment.id}`} className={`${x.status === "verification_navigoal" ? "btn-primary" : "btn-ghost"} px-3 py-2 text-[13px]`}>{x.status === "verification_navigoal" ? "Vérifier" : "Dossier"}</Link></span> },
              ]}
            />
            <Pager page={f.page} total={r.data.items.length === 50 ? f.page * 50 + 1 : (f.page - 1) * 50 + r.data.items.length} size={50} onPage={(p) => setF({ ...f, page: p })} />
          </>
        )}
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------- Messagerie (relais)
type Conv = { id: string; subject: string; contextKind: string | null; lastMessageAt: string; enAttente: boolean; jours: number | null; participants: { id: string; firstName: string; lastName: string; role: string }[]; last: { body: string; created_at: string; role: string; on_behalf_of: string | null } | null };
type Ctx =
  | { type: "application"; pourLeCompteDe: string; establishment: { id: string; nom: string; sigle: string; logo: string | null; assisted: boolean }; application: { id: string; number: string; status: string; programme: string; submittedAt: string | null; requestedDocuments: string[] }; documents: { id: string; type: string; label: string | null; status: string }[] }
  | { type: "booking"; pourLeCompteDe: string; booking: { id: string; number: string; status: string; logement: string } }
  | { type: "invitation"; pourLeCompteDe: string; establishment: { id: string; nom: string; sigle: string; logo: string | null; assisted: boolean } }
  | { type: "autre"; pourLeCompteDe: null };
type Fil = { conversation: { id: string; subject: string }; participants: { id: string; firstName: string; lastName: string; role: string }[]; contexte: Ctx;
  messages: { m: { id: string; body: string; createdAt: string; internal: boolean; onBehalfOf: string | null; masked: boolean }; a: { id: string; firstName: string; lastName: string; role: string } }[] };
const PRO = ["etablissement", "bailleur", "admin", "conseiller"];
const ROLE: Record<string, string> = { eleve: "candidat", etudiant: "candidat", parent: "parent", etablissement: "école", bailleur: "bailleur", conseiller: "conseiller", admin: "équipe Navigoal" };

// Nouveau message de l'équipe Navigoal à n'importe quel compte : recherche par nom, e-mail ou téléphone.
function NouveauMessage({ ouvrir, fermer }: { ouvrir: (id: string) => void; fermer: () => void }) {
  const [q, setQ] = useState("");
  // Lien d'une notification « Dossier à vérifier » : /admin/candidatures/?q=<numéro>
  useEffect(() => { const v = new URLSearchParams(window.location.search).get("q"); if (v) setQ(v); }, []);
  const dq = useDebounced(q);
  const r = useApi<{ rows: { id: string; firstName: string; lastName: string; email: string | null; phone: string | null; role: string }[] }>(dq.trim().length >= 2 ? `/admin/utilisateurs${qs({ q: dq.trim() })}` : null);
  const act = useAction();
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-brand-100 bg-brand-50/60 p-3">
      <div className="flex items-center justify-between"><b className="text-[13px]">Écrire à un utilisateur</b><button onClick={fermer} aria-label="Fermer" className="rounded-lg p-1 text-ink-mute hover:bg-white"><X size={16} /></button></div>
      <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, e-mail ou téléphone…" aria-label="Rechercher un utilisateur" className="py-2" />
      <FormError error={act.error} />
      {dq.trim().length >= 2 && (r.loading && !r.data ? <Loading /> : !r.data?.rows.filter((u) => u.role !== "admin").length ? <p className="py-2 text-center text-[13px] text-ink-mute">Aucun compte trouvé.</p> : (
        <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">
          {r.data.rows.filter((u) => u.role !== "admin").slice(0, 12).map((u) => (
            <li key={u.id}><button disabled={act.pending} onClick={() => act.run(async () => { const c = await api<{ id: string }>(`/admin/utilisateurs/${u.id}/echange`, { body: {} }); ouvrir(c.id); })}
              className="flex w-full items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-left hover:bg-[#f6f8fe]">
              <span className="min-w-0"><b className="block truncate text-[13px]">{u.firstName} {u.lastName}</b><span className="block truncate text-[11.5px] text-ink-mute">{ROLE[u.role] ?? u.role} · {u.email ?? u.phone}</span></span><Send size={15} className="shrink-0 text-brand-600" />
            </button></li>))}
        </ul>))}
    </div>
  );
}

export function AdminMessagerie() {
  const [type, setType] = useState("application");
  const [attente, setAttente] = useState(false);
  const [q, setQ] = useState("");
  // Lien d'une notification « Dossier à vérifier » : /admin/candidatures/?q=<numéro>
  useEffect(() => { const v = new URLSearchParams(window.location.search).get("q"); if (v) setQ(v); }, []);
  const dq = useDebounced(q);
  const [sel, setSel] = useState<string | null>(null);
  const [nouveau, setNouveau] = useState(false);
  useEffect(() => { const f = new URLSearchParams(location.search).get("fil"); if (f) { setSel(f); setType(""); } }, []);
  const list = useApi<{ items: Conv[]; counts: Record<string, number> }>(`/admin/conversations${qs({ type, q: dq, attente: attente ? "1" : "" })}`, { refreshMs: 30000 });
  return (
    <div className="min-w-0">
      <AdminHeader title="Messagerie" sub="Tous les échanges candidat ↔ école et locataire ↔ bailleur, et vos échanges directs avec chaque utilisateur · réponses signées « Équipe Navigoal »" />
      <div className="grid items-start gap-4 xl:grid-cols-[340px_1fr]">
        <Panel className="xl:sticky xl:top-4">
          <div className="flex flex-wrap gap-1.5">{[["application", "Candidatures"], ["navilease", "Navilease"], ["conseil", "Conseil"], ["direct", "Direct"], ["", "Tout"]].map(([k, t]) => (
            <button key={k} onClick={() => setType(k)} className={`chip px-3 py-1.5 ${type === k ? "bg-brand-600 text-white" : "bg-[#eef1f8] text-ink-soft"}`}>{t}{k && list.data?.counts[k] != null ? ` ${list.data.counts[k]}` : ""}</button>))}</div>
          {nouveau ? <NouveauMessage fermer={() => setNouveau(false)} ouvrir={(id) => { setNouveau(false); setType("direct"); setSel(id); list.reload(); }} />
            : <Button size="sm" icon={PenSquare} onClick={() => setNouveau(true)}>Nouveau message</Button>}
          <div className="flex gap-2"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un sujet…" aria-label="Rechercher" className="py-2" />
            <button onClick={() => setAttente(!attente)} title="Dernier message du candidat sans réponse" className={`chip shrink-0 px-3 ${attente ? "bg-[#d42a50] text-white" : "bg-[#ffecef] text-[#b8213f]"}`}><Timer size={14} /></button></div>
          {list.loading && !list.data ? <Loading /> : !list.data?.items.length ? <p className="py-6 text-center text-sm text-ink-mute">Aucun échange.</p> : (
            <ul className="-mx-2 flex max-h-[65vh] flex-col gap-1.5 overflow-y-auto px-2">
              {list.data.items.map((c) => (
                <li key={c.id}><button onClick={() => setSel(c.id)} className={`w-full rounded-2xl border p-3 text-left ${sel === c.id ? "border-[#c9d6ff] bg-brand-50" : "border-[#eef1f8] hover:bg-[#f6f8fe]"}`}>
                  <span className="flex justify-between gap-2"><b className="truncate text-[13.5px]">{c.participants.filter((p) => p.role !== "admin").map((p) => p.firstName).slice(0, 3).join(" ↔ ")}</b><span className={`shrink-0 text-xs font-bold ${c.enAttente && (c.jours ?? 0) >= 1 ? "text-[#b8213f]" : "text-ink-mute"}`}>{since(c.lastMessageAt)}</span></span>
                  <span className="block truncate text-xs text-ink-mute">{c.subject}</span>
                  {c.last && <span className="mt-1 block truncate text-xs">{c.last.on_behalf_of && c.last.role === "admin" ? "Navigoal : " : ""}{c.last.body}</span>}
                </button></li>
              ))}
            </ul>
          )}
        </Panel>
        {sel ? <FilAdmin id={sel} onChange={list.reload} /> : <Empty icon={MessagesSquare} title="Choisissez un échange" text="Les fils où le candidat attend une réponse sont signalés en rouge." />}
      </div>
    </div>
  );
}

function FilAdmin({ id, onChange }: { id: string; onChange: () => void }) {
  const toast = useToast();
  const f = useApi<Fil>(`/admin/conversations/${id}`, { refreshMs: 20000 });
  const [texte, setTexte] = useState("");
  const [interne, setInterne] = useState(false);
  const a = useAction();
  const envoyer = () => a.run(async () => { await api(`/admin/conversations/${id}/messages`, { body: { texte, interne } }); setTexte(""); f.reload(); onChange(); toast(interne ? "Note interne ajoutée" : "Réponse envoyée"); });
  if (f.error) return <LoadError error={f.error} reload={f.reload} />;
  if (!f.data) return <Loading />;
  const { contexte: ctx } = f.data;
  return (
    <div className="grid items-start gap-4 2xl:grid-cols-[1fr_320px]">
      <Panel title={f.data.conversation.subject} icon={MessagesSquare} action={ctx.type !== "autre" && <Chip><LifeBuoy size={12} className="mr-1 inline" />Pour le compte de {ctx.pourLeCompteDe}</Chip>}>
        <div className="mb-3"><LancerAppel conversationId={id} apres={() => { void f.reload(); onChange(); }} /></div>
        <div className="flex max-h-[55vh] flex-col gap-3.5 overflow-y-auto pr-1">
          {!f.data.messages.length && <p className="py-6 text-center text-sm text-ink-mute">Aucun message : écrivez le premier.</p>}
          {f.data.messages.map(({ m, a: au }) => {
            const pro = PRO.includes(au.role);
            return (
              <div key={m.id} className={`flex flex-col ${pro ? "items-end" : "items-start"}`}>
                <span className="mb-1 text-[11px] text-ink-mute"><b className="text-ink">{au.role === "admin" ? `${au.firstName}, équipe Navigoal` : `${au.firstName} ${au.lastName}`}</b> · {ROLE[au.role] ?? au.role}{m.onBehalfOf && au.role === "admin" ? ` · pour le compte de ${m.onBehalfOf}` : ""} · {dateFr(m.createdAt, true)}{m.internal && <span className="ml-1.5 rounded-full bg-sun-100 px-1.5 py-0.5 text-[10px] font-bold text-[#a55a00]">NOTE INTERNE</span>}</span>
                <p className={`max-w-[85%] whitespace-pre-wrap rounded-2xl border px-4 py-2.5 text-sm ${m.internal ? "border-[#ffe59a] bg-[#fff7dd]" : au.role === "admin" ? "border-[#c9d6ff] bg-brand-50" : pro ? "border-[#e6eaf3] bg-white" : "border-transparent bg-[#f1f4fb]"}`}><CorpsMessage body={m.body} /></p>
              </div>
            );
          })}
        </div>
        <div className="border-t border-[#eef1f8] pt-3">
          <div className="mb-2 flex gap-1.5"><button onClick={() => setInterne(false)} className={`chip px-3 py-1.5 ${!interne ? "bg-brand-600 text-white" : "bg-[#eef1f8] text-ink-soft"}`}><Send size={13} className="mr-1 inline" />Répondre</button>
            <button onClick={() => setInterne(true)} className={`chip px-3 py-1.5 ${interne ? "bg-[#ffc21f] text-ink" : "bg-[#eef1f8] text-ink-soft"}`}><StickyNote size={13} className="mr-1 inline" />Note interne</button></div>
          <Textarea value={texte} onChange={(e) => setTexte(e.target.value)} maxLength={5000} aria-label="Message"
            placeholder={interne ? "Visible de l'équipe et de l'école ou du bailleur uniquement…" : `Votre message, signé « Équipe Navigoal${ctx.pourLeCompteDe ? `, pour le compte de ${ctx.pourLeCompteDe}` : ""} »…`} />
          <FormError error={a.error} />
          <div className="mt-2 flex items-center justify-between gap-2"><span className="text-xs text-ink-mute">{interne ? "Le candidat ne voit pas les notes internes." : "Copie par e-mail à tous les participants."}</span><Button icon={interne ? StickyNote : Send} loading={a.pending} disabled={!texte.trim()} onClick={envoyer}>{interne ? "Ajouter la note" : "Envoyer"}</Button></div>
        </div>
      </Panel>
      {ctx.type === "application" && <DossierRelais ctx={ctx} onDone={f.reload} />}
      {ctx.type === "booking" && <Panel title={`Réservation ${ctx.booking.number}`} icon={KeyRound}><StatusBadge status={ctx.booking.status} /><p className="text-sm">{ctx.booking.logement}</p><Link href="/admin/navilease" className="btn-ghost text-[13px]">Navilease · modération</Link></Panel>}
    </div>
  );
}

function DossierRelais({ ctx, onDone }: { ctx: Extract<Ctx, { type: "application" }>; onDone: () => void }) {
  const toast = useToast();
  const a = useAction();
  const [piece, setPiece] = useState("releve_notes");
  const [note, setNote] = useState("");
  const statut = (status: string, extra: Record<string, unknown> = {}) => a.run(async () => { await api(`/ecole/candidatures/${ctx.application.id}/statut`, { body: { status, note: note || undefined, ...extra } }); setNote(""); onDone(); toast("Dossier mis à jour, l'école est prévenue"); });
  const rendre = () => a.run(async () => { await api(`/admin/etablissements/${ctx.establishment.id}/accompagnement`, { body: { actif: false } }); onDone(); toast("Dossiers rendus à l'école"); });
  const ok = ctx.establishment.assisted;
  return (
    <Panel title={`Dossier ${ctx.application.number}`} icon={FileCheck2}>
      <div className="flex flex-wrap gap-1.5"><StatusBadge status={ctx.application.status} />{ok ? <Chip><LifeBuoy size={12} className="mr-1 inline" />Accompagné</Chip> : <Chip tone="grey">École autonome</Chip>}</div>
      <p className="text-sm"><b>{ctx.application.programme}</b><span className="block text-xs text-ink-mute">{ctx.establishment.nom} · envoyée le {dateFr(ctx.application.submittedAt)}</span></p>
      <div><b className="text-[12px] uppercase text-ink-mute">Pièces</b>
        <ul className="mt-1.5 flex flex-col gap-1 text-[13px]">{ctx.documents.map((d) => <li key={d.id} className="flex justify-between">{d.label ?? DOC_TYPES.find(([k]) => k === d.type)?.[1] ?? d.type}<CheckCircle2 size={15} className={d.status === "refuse" ? "text-[#b8213f]" : "text-[#0b7a3d]"} /></li>)}{!ctx.documents.length && <li className="text-ink-mute">Aucune pièce jointe.</li>}</ul></div>
      <Field label="Note (envoyée au candidat avec le statut)">{(id) => <Input id={id} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      <div className="flex flex-col gap-2">
        <b className="text-[12px] uppercase text-ink-mute">Agir au nom de l&apos;école</b>
        <Button size="sm" variant="ghost" icon={FileCheck2} onClick={() => statut("en_verification")} loading={a.pending}>Passer « en vérification »</Button>
        <Button size="sm" variant="ghost" onClick={() => statut("complet")} loading={a.pending}>Dossier complet</Button>
        <div className="flex gap-2"><Select aria-label="Pièce à demander" value={piece} onChange={(e) => setPiece(e.target.value)} options={DOC_TYPES} className="py-2" /><Button size="sm" variant="ghost" onClick={() => statut("piece_demandee", { requestedDocuments: [piece] })}>Demander</Button></div>
        {ok ? (
          <div className="grid grid-cols-1 gap-1.5 min-[420px]:grid-cols-3"><Button size="sm" icon={CheckCircle2} onClick={() => statut("acceptee")}>Accepter</Button><Button size="sm" variant="ghost" onClick={() => statut("liste_attente")}>Attente</Button><Button size="sm" variant="danger" icon={XCircle} onClick={() => statut("refusee")}>Refuser</Button></div>
        ) : <p className="flex items-start gap-2 rounded-xl bg-[#f6f8fe] p-3 text-xs text-ink-mute"><Gavel size={15} className="shrink-0" />Décision finale réservée à l&apos;école. Activez le mode accompagné pour décider à sa place.</p>}
      </div>
      <FormError error={a.error} />
      {ok && <Button size="sm" variant="quiet" icon={Undo2} onClick={rendre}>Rendre les dossiers à l&apos;école</Button>}
      <Alert tone="info">L&apos;école est prévenue de chaque action et peut reprendre la main. Tout est tracé dans le journal.</Alert>
    </Panel>
  );
}

// ---------------------------------------------------------------- Mode accompagné et Premium
type Acc = { ecoles: { id: string; nom: string; sigle: string; logo: string | null; ville: string; assisted: boolean; attente: number; membres: number; plan: string; premiumUntil: string | null; completude: { score: number; criteres: { cle: string; libelle: string; ok: boolean; lien: string }[] } }[]; bailleurs: { id: string; firstName: string; lastName: string; city: string | null; assisted: boolean; company: string | null; annonces: number; demandes: number }[] };

export function AdminAccompagnement() {
  const toast = useToast();
  const r = useApi<Acc>("/admin/accompagnement");
  const cal = useApi<VueCalendrier>("/admin/calendrier-candidatures");
  const [vue, setVue] = useState<"toutes" | "a_completer" | "accompagnees">("toutes");
  const [q, setQ] = useState("");
  // Lien d'une notification « Dossier à vérifier » : /admin/candidatures/?q=<numéro>
  useEffect(() => { const v = new URLSearchParams(window.location.search).get("q"); if (v) setQ(v); }, []);
  const a = useAction();
  const basculer = (url: string, actif: boolean, msg: string) => a.run(async () => { await api(url, { body: { actif } }); r.reload(); toast(msg); });
  const premium = (e: Acc["ecoles"][number]) => (e.plan === "premium" && (!e.premiumUntil || new Date(e.premiumUntil) > new Date()) ? e : null);
  return (
    <div className="min-w-0">
      <AdminHeader title="Mode accompagné" sub="Navigoal tient la fiche, les formations, le calendrier et les dossiers des écoles qui ne prennent pas encore la plateforme en main. « Gérer l'école » ouvre son espace avec son menu ; chaque pièce manquante mène directement à la page à compléter." />
      <FormError error={a.error} />
      {r.error ? <LoadError error={r.error} reload={r.reload} /> : !r.data ? <Loading /> : (
        <div className="grid items-start gap-5 xl:grid-cols-[1.4fr_1fr]">
          <Panel title="Établissements" icon={Building2} action={<Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrer…" className="w-44 py-2" aria-label="Filtrer" />}>
            {(() => {
              const tous = r.data.ecoles;
              const nb = { toutes: tous.length, a_completer: tous.filter((e) => e.completude.score < 100).length, accompagnees: tous.filter((e) => e.assisted).length };
              const liste = tous.filter((e) => (vue === "toutes" || (vue === "a_completer" ? e.completude.score < 100 : e.assisted)) && (!q || `${e.sigle} ${e.nom} ${e.ville}`.toLowerCase().includes(q.toLowerCase())))
                .sort((x, y) => (vue === "a_completer" ? x.completude.score - y.completude.score : 0));
              return (<>
                <div className="flex flex-wrap gap-2" role="tablist" aria-label="Vue des établissements">
                  {([["toutes", "Toutes"], ["a_completer", "Fiches à compléter"], ["accompagnees", "En mode accompagné"]] as const).map(([k, l]) => (
                    <button key={k} type="button" role="tab" aria-selected={vue === k} onClick={() => setVue(k)} className={`chip px-3 py-1.5 text-[13px] ${vue === k ? "bg-ink text-white" : "bg-[#eef1f8] text-ink-soft"}`}>{l} · {nb[k]}</button>
                  ))}
                </div>
                <ul className="-mr-2 max-h-[70vh] divide-y divide-[#eef1f8] overflow-y-auto pr-2">
                  {liste.map((e) => {
                    const p = premium(e);
                    const c = cal.data?.ecoles[e.id];
                    const manque = e.completude.criteres.filter((x) => !x.ok);
                    const eid = `eid=${encodeURIComponent(e.id)}`;
                    return (
                      <li key={e.id} className="flex flex-col gap-2 py-3">
                        <div className="flex flex-wrap items-center gap-3">
                          {e.logo ? <img src={e.logo} alt="" className="h-9 w-9 rounded-lg border border-slate-100 object-contain" /> : <Building2 size={20} className="text-ink-mute" />}
                          <span className="min-w-[220px] flex-1"><b className="text-sm">{e.sigle}</b> <span className="text-xs text-ink-mute">· {e.ville}</span><span className="block text-xs text-ink-mute">{e.attente} dossier{e.attente > 1 ? "s" : ""} en cours · {e.membres ? `${e.membres} compte${e.membres > 1 ? "s" : ""}` : "aucun compte actif"}</span>
                            {c && <Link href={`/etablissement/dossier/?${eid}#calendrier`} className={`mt-0.5 flex items-center gap-1 text-xs font-semibold ${c.ouvert ? "text-[#0b7a3d]" : "text-[#a55a00]"}`} title="Modifier les dates de candidature de l'école"><CalendarDays size={12} />{c.ouvert ? `Candidatures jusqu'au ${dateLongue(c.cloture)}` : `Fermées · ouverture le ${dateLongue(c.ouverture)}`}{c.personnalise ? " (dates de l'école)" : ""}</Link>}</span>
                          <span className="flex flex-wrap items-center gap-2">
                            <Link href={`/etablissement/?${eid}`} className="btn-primary min-h-[36px] px-3 py-1.5 text-[13px]"><PenSquare size={14} />Gérer l&apos;école</Link>
                            <Link href="/admin/offres" className={`chip gap-1 px-2.5 py-1.5 ${p ? "bg-gradient-to-br from-[#ffd34a] to-[#f9a806] text-ink" : "bg-[#eef1f8] text-ink-mute"}`} title={p?.premiumUntil ? `Premium jusqu'au ${dateFr(p.premiumUntil)}` : "Gérer dans Offres et abonnements"}><Crown size={12} />{p ? "Premium" : "Gratuit"}</Link>
                            <Chip tone={e.assisted ? "blue" : "grey"}>{e.assisted ? "Accompagné" : "Autonome"}</Chip>
                            <Toggle on={e.assisted} label={`Mode accompagné ${e.sigle}`} onChange={(v) => basculer(`/admin/etablissements/${e.id}/accompagnement`, v, v ? `${e.sigle} : mode accompagné activé` : `${e.sigle} : dossiers rendus à l'école`)} />
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 pl-12">
                          <span className="flex items-center gap-2 text-xs font-bold" title="Complétude de la fiche">
                            <span className="h-1.5 w-20 overflow-hidden rounded-full bg-[#eef1f8]"><span className={`block h-full rounded-full ${e.completude.score === 100 ? "bg-[#0b7a3d]" : e.completude.score >= 60 ? "bg-[#f9a806]" : "bg-[#b8213f]"}`} style={{ width: `${e.completude.score}%` }} /></span>
                            Fiche {e.completude.score} %
                          </span>
                          {manque.length ? manque.map((x) => <Link key={x.cle} href={`${x.lien}?${eid}`} className="chip bg-[#fff4e0] px-2 py-1 text-[11px] font-semibold text-[#a55a00] hover:underline" title="Compléter pour l'école">+ {x.libelle}</Link>)
                            : <span className="text-xs font-semibold text-[#0b7a3d]">Fiche complète</span>}
                        </div>
                      </li>
                    );
                  })}
                  {!liste.length && <li className="py-6 text-center text-sm text-ink-mute">Aucun établissement dans cette vue.</li>}
                </ul>
              </>);
            })()}
          </Panel>
          <div className="flex flex-col gap-5">
            <CalendrierDefaut vue={cal.data} onSaved={cal.reload} />
            <AlertesEquipe />
            <Panel title="Bailleurs Navilease" icon={KeyRound}>
              {!r.data.bailleurs.length ? <p className="text-sm text-ink-mute">Aucun bailleur.</p> : (
                <ul className="divide-y divide-[#eef1f8]">{r.data.bailleurs.map((b) => (
                  <li key={b.id} className="flex items-center gap-3 py-3">
                    <span className="min-w-0 flex-1"><b className="text-sm">{b.company ?? `${b.firstName} ${b.lastName}`}</b><span className="block text-xs text-ink-mute">{b.city ?? ""} · {b.annonces} annonce{b.annonces > 1 ? "s" : ""} · <span className={b.demandes ? "font-bold text-[#b8213f]" : ""}>{b.demandes} demande{b.demandes > 1 ? "s" : ""} en attente</span></span></span>
                    <Toggle on={b.assisted} label={`Mode accompagné ${b.firstName}`} onChange={(v) => basculer(`/admin/bailleurs/${b.id}/accompagnement`, v, v ? "Mode accompagné activé" : "Mode accompagné désactivé")} />
                  </li>))}</ul>
              )}
              <Link href="/admin/messagerie" className="btn-ghost text-[13px]"><MessagesSquare size={15} />Échanges Navilease</Link>
            </Panel>
            <Alert tone="info" title="Ce que permet le mode accompagné">Répondre aux candidats au nom de l&apos;équipe Navigoal, faire avancer les dossiers et prendre les décisions d&apos;admission à la place de l&apos;école. L&apos;école ou le bailleur est prévenu de chaque action et peut reprendre la main.</Alert>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Calendrier des candidatures par défaut
type JM = { mois: number; jour: number };
type VueCalendrier = { regle: { ouverture: JM; cloture: JM }; defaut: { rentree: number; ouverture: string; cloture: string; ouvert: boolean }; ecoles: Record<string, { ouverture: string; cloture: string; ouvert: boolean; personnalise: boolean }> };
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

function CalendrierDefaut({ vue, onSaved }: { vue?: VueCalendrier; onSaved: () => void }) {
  const toast = useToast();
  const a = useAction();
  const [regle, setRegle] = useState<{ ouverture: JM; cloture: JM } | null>(null);
  useEffect(() => { if (vue) setRegle(vue.regle); }, [vue]);
  if (!vue || !regle) return <Panel title="Calendrier des candidatures" icon={CalendarDays}><Loading /></Panel>;
  const choix = (k: "ouverture" | "cloture", label: string) => (
    <div className="flex flex-col gap-1">
      <span className="text-[13px] font-semibold">{label}</span>
      <div className="flex gap-2">
        <Select aria-label={`${label} : jour`} value={String(regle[k].jour)} onChange={(e) => setRegle({ ...regle, [k]: { ...regle[k], jour: Number(e.target.value) } })} className="w-20" options={Array.from({ length: 31 }, (_, i): [string, string] => [String(i + 1), String(i + 1)])} />
        <Select aria-label={`${label} : mois`} value={String(regle[k].mois)} onChange={(e) => setRegle({ ...regle, [k]: { ...regle[k], mois: Number(e.target.value) } })} className="flex-1" options={MOIS.map((m, i): [string, string] => [String(i + 1), m])} />
      </div>
    </div>
  );
  const enregistrer = () => a.run(async () => { await api("/admin/calendrier-candidatures", { method: "PUT", body: regle }); onSaved(); toast("Calendrier par défaut enregistré"); });
  const d = vue.defaut;
  return (
    <Panel title="Calendrier des candidatures" icon={CalendarDays}>
      <p className="text-[13px] text-ink-mute">Par défaut, calé sur l&apos;année universitaire marocaine : il s&apos;applique à toute école qui n&apos;a pas fixé ses propres dates. Pour une école, cliquez sur ses dates dans la liste (l&apos;école peut aussi les fixer elle-même dans « Dossier de candidature »).</p>
      {choix("ouverture", "Ouverture (l'année précédant la rentrée)")}
      {choix("cloture", "Clôture (l'année de la rentrée, incluse)")}
      <p className="rounded-2xl bg-[#f6f8fe] p-3 text-[13px]">Rentrée {d.rentree} : du {dateLongue(d.ouverture)} au {dateLongue(d.cloture)} · <b className={d.ouvert ? "text-[#0b7a3d]" : "text-[#a55a00]"}>{d.ouvert ? "ouvertes" : "fermées"}</b></p>
      <FormError error={a.error} />
      <Button onClick={enregistrer} loading={a.pending} className="self-start">Enregistrer</Button>
    </Panel>
  );
}

// ---------------------------------------------------------------- Alertes e-mail de l'équipe
type VueAlertes = { adresses: string[]; evenements: Record<string, boolean>; libelles: Record<string, string> };

function AlertesEquipe() {
  const toast = useToast();
  const r = useApi<VueAlertes>("/admin/alertes-equipe");
  const a = useAction();
  const [adresses, setAdresses] = useState("");
  const [evts, setEvts] = useState<Record<string, boolean>>({});
  useEffect(() => { if (r.data) { setAdresses(r.data.adresses.join("\n")); setEvts(r.data.evenements); } }, [r.data]);
  if (r.error) return <LoadError error={r.error} reload={r.reload} />;
  if (!r.data) return <Panel title="Alertes e-mail de l'équipe" icon={Mail}><Loading /></Panel>;
  const liste = adresses.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
  const enregistrer = () => a.run(async () => { await api("/admin/alertes-equipe", { method: "PUT", body: { adresses: liste, evenements: evts } }); r.reload(); toast("Alertes de l'équipe enregistrées"); });
  return (
    <Panel title="Alertes e-mail de l'équipe" icon={Mail}>
      <p className="text-[13px] text-ink-mute">Ces adresses reçoivent un e-mail à chaque événement coché, avec un lien vers le back-office. Les comptes administrateurs reçoivent déjà leurs notifications : leur adresse n&apos;est pas prévenue deux fois.</p>
      <Field label="Adresses (une par ligne)">{(id) => <Textarea id={id} rows={3} className="min-h-[90px]" value={adresses} onChange={(e) => setAdresses(e.target.value)} />}</Field>
      <ul className="flex flex-col gap-2">
        {Object.entries(r.data.libelles).map(([k, l]) => (
          <li key={k} className="flex items-center justify-between gap-3 text-[13px]"><span>{l}</span><Toggle on={!!evts[k]} label={l} onChange={(v) => setEvts({ ...evts, [k]: v })} /></li>
        ))}
      </ul>
      <FormError error={a.error} />
      <Button onClick={enregistrer} loading={a.pending} className="self-start">Enregistrer</Button>
    </Panel>
  );
}

// ---------------------------------------------------------------- Campagnes de prospection à relire
type Prosp = { p: { id: string; subject: string; body: string; link: string | null; offer: string; status: string; audience: number; criteria: Record<string, unknown>; createdAt: string; reviewNote: string | null }; e: { id: string; sigle: string; nom: string } };

export function AdminProspection() {
  const toast = useToast();
  const r = useApi<Prosp[]>("/admin/prospections");
  const [note, setNote] = useState<Record<string, string>>({});
  const a = useAction();
  const decider = (id: string, valider: boolean) => a.run(async () => { const x = await api<{ envoyes: number }>(`/admin/prospections/${id}/validation`, { body: { valider, note: note[id] } }); r.reload(); toast(valider ? `Campagne envoyée à ${x.envoyes} élèves` : "Campagne refusée, l'école est prévenue"); });
  const attente = (r.data ?? []).filter((x) => x.p.status === "en_validation");
  return (
    <div className="min-w-0">
      <AdminHeader title="Prospection des écoles" sub="Chaque campagne Premium est relue avant envoi : pas de spam, pas de fausse promesse, 1 message par école et par élève tous les 30 jours." />
      <FormError error={a.error} />
      {r.loading ? <Loading /> : !r.data?.length ? <Empty icon={Send} title="Aucune campagne" /> : (
        <div className="flex flex-col gap-4">
          {!attente.length && <Alert tone="success">Aucune campagne en attente de relecture.</Alert>}
          {r.data.map((x) => (
            <Panel key={x.p.id} title={`${x.e.sigle} · ${x.p.subject}`} icon={Send} action={<StatusBadge status={x.p.status} label={{ en_validation: "À relire", envoyee: "Envoyée", refusee: "Refusée", validee: "Validée" }[x.p.status]} />}>
              <p className="text-xs text-ink-mute">{x.e.nom} · {x.p.audience} élève{x.p.audience > 1 ? "s" : ""} ciblé{x.p.audience > 1 ? "s" : ""} · {dateFr(x.p.createdAt, true)}{x.p.link ? ` · lien : ${x.p.link}` : ""}</p>
              <p className="whitespace-pre-wrap rounded-2xl bg-[#f6f8fe] p-4 text-sm">{x.p.body}</p>
              {x.p.status === "en_validation" ? (
                <div className="flex flex-wrap items-end gap-2"><Input value={note[x.p.id] ?? ""} onChange={(e) => setNote({ ...note, [x.p.id]: e.target.value })} placeholder="Note pour l'école (facultatif, obligatoire en cas de refus)" className="min-w-[260px] flex-1" aria-label="Note" />
                  <Button variant="danger" onClick={() => decider(x.p.id, false)} disabled={!note[x.p.id]}>Refuser</Button><Button icon={Send} onClick={() => decider(x.p.id, true)} loading={a.pending}>Valider et envoyer</Button></div>
              ) : x.p.reviewNote && <p className="text-xs text-ink-mute">Note : {x.p.reviewNote}</p>}
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}
