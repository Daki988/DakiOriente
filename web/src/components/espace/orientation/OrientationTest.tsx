"use client";
import { useApresPremierRendu } from "@/components/motion/Reveal";
import Link from "@/components/ui/Link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, Images, Sparkles, Timer } from "lucide-react";
import { useEffect, useState } from "react";
import { AISANCE, NIVEAUX, QUESTIONS, fiabilite, type Aisance } from "@/lib/test";
import { APRES_ETUDES, type ApresEtudes } from "@/lib/apres-etudes";
import { RESULT_KEY, computeResult } from "@/lib/riasec";
import { TestIcon } from "@/components/ui/TestIcon";
import { useSession } from "@/components/app/Session";
import { api } from "@/lib/api";
import { OrientationProfile } from "./OrientationProfile";

/** Test d'orientation à images (planche) : choix illustrés, progression, précédent / suivant. */
export function OrientationTest() {
  const anime = useApresPremierRendu(); // contenu visible au chargement, animé ensuite
  const user = useSession();
  const router = useRouter();
  const student = !!user && (user.role === "eleve" || user.role === "etudiant");
  const [step, setStep] = useState<"intro" | "test" | "aisance" | "result">("intro");
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const [answers, setAnswers] = useState<(number | null)[]>(() => QUESTIONS.map(() => null));
  const [saved, setSaved] = useState<{ date: string } | null>(null);
  const [saving, setSaving] = useState(false);
  // Durée réelle de la passation : seul signe fiable d'une réponse au hasard (voir `fiabilite`).
  // Remise à zéro à chaque « Commencer » ; nulle pour un test repris d'une visite précédente.
  const [debut, setDebut] = useState<number | null>(null);
  const [duree, setDuree] = useState<number | null>(null);
  const [aisance, setAisance] = useState<Aisance>({});
  const [apres, setApres] = useState<ApresEtudes | "">("");
  // Après « Y aller » vers une question oubliée : on enchaîne les questions manquantes puis on revient à la fin
  const [retour, setRetour] = useState(false);
  const N = QUESTIONS.length;

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(RESULT_KEY) || "null");
      if (s?.answers?.length === N) { setAnswers(s.answers); setSaved({ date: s.date }); }
    } catch { /* stockage indisponible */ }
  }, [N]);

  const start = () => { setAnswers(QUESTIONS.map(() => null)); setI(0); setDir(1); setRetour(false); setAisance({}); setApres(""); setDuree(null); setDebut(Date.now()); setStep("test"); window.scrollTo({ top: 0 }); };
  const aller = (k: number) => { setDir(k > i ? 1 : -1); setI(k); };
  const choose = (k: number) => {
    const next = [...answers]; next[i] = k; setAnswers(next);
    const manquante = next.findIndex((a) => a === null);
    const cible = retour ? (manquante === -1 ? N - 1 : manquante) : i + 1;
    if (retour && manquante === -1) setRetour(false);
    // Avance automatique, sauf si la question a déjà changé entre-temps (clic sur « Suivant ») : sinon on sauterait une question
    if (cible !== i && cible < N) setTimeout(() => { setDir(cible > i ? 1 : -1); setI((x) => (x === i ? cible : x)); }, 420);
  };
  // La durée est figée à la fin des dix questions : le temps passé sur l'aisance ne doit pas masquer un
  // questionnaire bouclé à la va-vite (voir `fiabilite`).
  const versAisance = () => {
    setDuree(debut ? Math.round((Date.now() - debut) / 1000) : null);
    setStep("aisance"); window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const finish = async (ais: Aisance) => {
    const r = computeResult(answers);
    const date = new Date().toISOString();
    const secondes = duree;
    const envoi = Object.keys(ais).length ? ais : null;
    setAisance(ais);
    try { localStorage.setItem(RESULT_KEY, JSON.stringify({ answers, top: r.top, values: r.values, date, secondes, aisance: envoi })); } catch { /* ignore */ }
    if (student) {
      setSaving(true);
      try {
        await api("/orientation/resultats", { body: { answers, scores: r.values, top: r.top, secondes, aisance: envoi } });
        // Projet d'après-études : une préférence du profil, pas un résultat de test. Son échec ne doit
        // jamais faire perdre le résultat, donc elle part à part et son erreur est ignorée.
        if (apres) await api("/moi", { method: "PATCH", body: { preferences: { apresEtudes: apres } } }).catch(() => {});
        router.push("/espace/orientation?nouveau=1"); return;
      }
      catch { /* hors ligne : résultat affiché localement */ } finally { setSaving(false); }
    }
    setSaved({ date }); setStep("result"); window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (step === "result") {
    const r = computeResult(answers);
    return <OrientationProfile scores={r.values} top={r.top} date={saved?.date ?? null} guest={!student} onRestart={start} fiable={fiabilite(answers, duree)} aisance={Object.keys(aisance).length ? aisance : null} />;
  }

  if (step === "intro")
    return (
      <div className="flex flex-col gap-5">
        <div><h1 className="text-[26px] font-extrabold tracking-tight sm:text-3xl">Test d&apos;orientation</h1><p className="text-ink-mute">Découvre ton profil et les métiers qui te correspondent.</p></div>
        <motion.div initial={anime ? { opacity: 0, y: 16 } : false} animate={{ opacity: 1, y: 0 }} className="card relative grid overflow-hidden rounded-[28px] md:grid-cols-[1.1fr_.9fr]">
          <div className="relative flex flex-col gap-4 p-5 sm:p-10">
            <span className="text-[12px] font-extrabold uppercase tracking-[.16em] text-brand-600">Modèle RIASEC · lycée et études supérieures</span>
            <h2 className="text-2xl font-extrabold leading-tight tracking-tight sm:text-4xl">Quelle activité te ressemble le plus ?</h2>
            <p className="leading-relaxed text-ink-soft">{N} questions en images sur tes goûts et ta façon de travailler, puis six phrases sur ce que tu sais déjà faire (facultatif). Résultat : ton profil dominant, tes traits principaux, les domaines et les métiers recommandés, puis les formations des établissements au Maroc qui te correspondent.</p>
            <div className="flex flex-wrap gap-2 text-sm font-semibold"><span className="chip bg-brand-50 text-brand-700"><Timer size={14} /> 5 minutes</span><span className="chip bg-[#e8f8ef] text-[#0b7a3d]"><Check size={14} /> Gratuit</span><span className="chip bg-sun-100 text-[#a55a00]"><Images size={14} /> Choix illustrés</span></div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button onClick={start} className="btn-primary btn-shine min-h-[48px] px-7 text-base">{saved ? "Repasser le test" : "Commencer le test"} <ArrowRight size={18} /></button>
              {saved && (student ? <Link href="/espace/orientation" className="btn-ghost min-h-[48px]">Voir mon profil d&apos;orientation</Link> : <button onClick={() => setStep("result")} className="btn-ghost min-h-[48px]">Revoir mon dernier résultat</button>)}
            </div>
            {!user && <p className="text-xs text-ink-mute">Sans compte, ton résultat reste sur cet appareil. <Link href="/inscription?suite=/orientation" className="font-bold text-brand-600">Crée un compte</Link> pour le garder et recevoir tes recommandations.</p>}
          </div>
          <div className="grid grid-cols-2 content-center gap-2 p-3 md:p-4" aria-hidden>
            {QUESTIONS[0].choices.map((c) => c.img && (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={c.t} src={c.img} alt="" className="aspect-[4/3] w-full rounded-2xl object-cover" />
            ))}
          </div>
        </motion.div>
        <p className="text-xs text-ink-mute">Photos : Pexels (licence libre). Ce test est une aide à la réflexion : parles-en avec tes parents, tes professeurs ou un conseiller Navigoal.</p>
      </div>
    );

  if (step === "aisance") {
    const complet = AISANCE.every((it) => aisance[it.code] !== undefined);
    return (
      <div className="flex flex-col gap-4 sm:gap-5">
        <div><h1 className="text-[24px] font-extrabold tracking-tight sm:text-3xl">Presque fini</h1><p className="text-sm text-ink-mute sm:text-base">Six phrases sur ce que tu sais déjà faire. Rien à réviser : réponds comme tu le sens.</p></div>
        <div className="card flex flex-col gap-5 rounded-[24px] p-4 sm:gap-6 sm:p-8">
          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-extrabold uppercase tracking-[.16em] text-brand-600">Deuxième partie · facultative</span>
            <h2 className="text-xl font-extrabold tracking-tight sm:text-2xl">Tu te sens à l&apos;aise pour…</h2>
            <p className="text-sm leading-relaxed text-ink-soft">
              Les questions précédentes disaient ce qui t&apos;<b>intéresse</b>. Celles-ci disent ce pour quoi tu te sens
              <b> prêt·e</b> aujourd&apos;hui — ce n&apos;est pas la même chose, et ce qui manque, des études sont justement là pour te l&apos;apprendre.
              Tes réponses ici ne retirent aucune piste de tes recommandations.
            </p>
          </div>
          <ul className="flex flex-col gap-3">
            {AISANCE.map((it) => (
              <li key={it.code} className="flex flex-col gap-2.5 rounded-[18px] border-[1.5px] border-slate-200 p-3 sm:flex-row sm:items-center sm:gap-4 sm:p-4">
                <span className="flex items-center gap-3 sm:flex-1">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><TestIcon name={it.icon} size={22} /></span>
                  <span className="text-[14px] font-bold leading-snug sm:text-[15px]">{it.t}</span>
                </span>
                <span className="flex gap-2" role="radiogroup" aria-label={it.t}>
                  {NIVEAUX.map((n) => {
                    const sel = aisance[it.code] === n.v;
                    return (
                      <button key={n.v} type="button" role="radio" aria-checked={sel}
                        onClick={() => setAisance((x) => ({ ...x, [it.code]: n.v }))}
                        className={`min-h-[40px] flex-1 whitespace-nowrap rounded-xl px-3 text-[13px] font-extrabold transition-colors sm:flex-none ${sel ? "bg-brand-600 text-white" : "bg-[#f3f6fd] text-ink-soft hover:bg-brand-50"}`}>{n.t}</button>
                    );
                  })}
                </span>
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-2.5 border-t border-[#eef1f8] pt-5">
            <b>Et après tes études, tu te vois travailler où ?</b>
            <p className="text-[13px] leading-relaxed text-ink-mute">
              C&apos;est la première question des parents, et elle change les démarches à prévoir. Ta réponse ne retire aucune piste :
              elle sert à Navi et au conseiller qui te suivra.
            </p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Après tes études, tu te vois travailler où ?">
              {APRES_ETUDES.map((o) => {
                const sel = apres === o.v;
                return (
                  <button key={o.v} type="button" role="radio" aria-checked={sel} onClick={() => setApres((x) => (x === o.v ? "" : o.v))}
                    className={`min-h-[40px] rounded-xl px-3.5 text-[13px] font-extrabold transition-colors ${sel ? "bg-brand-600 text-white" : "bg-[#f3f6fd] text-ink-soft hover:bg-brand-50"}`}>{o.t}</button>
                );
              })}
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <button type="button" onClick={() => finish({})} disabled={saving} className="btn-ghost min-h-[44px] disabled:opacity-40">Passer cette partie</button>
            <button type="button" onClick={() => finish(aisance)} disabled={saving} className="btn-sun btn-shine min-h-[44px] disabled:opacity-40">
              {saving ? "Enregistrement…" : complet ? "Voir mon profil" : "Voir mon profil sans tout remplir"} <Sparkles size={16} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  const q = QUESTIONS[i];
  const answered = answers.filter((a) => a !== null).length;
  // Questions sautées : sans réponse alors qu'une question suivante a été atteinte
  const oubliees = answers.flatMap((a, k) => (a === null && k < i ? [k] : []));
  const aLaFin = i === N - 1;
  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <div><h1 className="text-[24px] font-extrabold tracking-tight sm:text-3xl">Test d&apos;orientation</h1><p className="text-sm text-ink-mute sm:text-base">Découvre ton profil et les métiers qui te correspondent.</p></div>
      <div className="card flex flex-col gap-5 rounded-[24px] p-4 sm:gap-7 sm:p-8">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-[13px] font-bold"><span>Question {i + 1} sur {N}</span><span className="text-ink-mute">{answered} réponse{answered > 1 ? "s" : ""} sur {N}</span></div>
          <div className="flex gap-1" role="group" aria-label="Questions du test">
            {QUESTIONS.map((_, k) => {
              const oubliee = oubliees.includes(k);
              const ouvrable = answers[k] !== null || oubliee || k === i;
              return (
                <button key={k} type="button" disabled={!ouvrable} onClick={() => aller(k)} aria-current={k === i ? "step" : undefined}
                  aria-label={`Question ${k + 1}${answers[k] !== null ? " (répondue)" : oubliee ? " (sans réponse)" : ""}`}
                  className={`h-2 flex-1 rounded-full transition-colors ${oubliee ? "bg-[#ff8a3d]" : answers[k] !== null ? "bg-brand-600" : k === i ? "bg-brand-200" : "bg-[#e8edfa]"} ${k === i ? "ring-2 ring-brand-600/30 ring-offset-1" : ""}`} />
              );
            })}
          </div>
        </div>
        <AnimatePresence mode="wait" custom={dir}>
          <motion.div key={i} custom={dir} initial={{ opacity: 0, x: dir * 50 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: dir * -50 }} transition={{ type: "spring", stiffness: 320, damping: 30 }} className="flex flex-col gap-4 sm:gap-6">
            <div><h2 className="text-xl font-extrabold tracking-tight sm:text-[28px]">{q.q}</h2><p className="text-sm text-ink-mute">Choisis la réponse qui te correspond le plus.</p></div>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" role="radiogroup" aria-label={q.q}>
              {q.choices.map((c, k) => {
                const sel = answers[i] === k;
                return (
                  <motion.button key={c.t} type="button" role="radio" aria-checked={sel} onClick={() => choose(k)} whileHover={{ y: -3 }} whileTap={{ scale: 0.97 }}
                    className={`relative flex flex-col overflow-hidden rounded-[18px] bg-white text-left transition-shadow ${sel ? "border-[2.5px] border-brand-600 shadow-glow" : "border-[1.5px] border-slate-200 hover:border-brand-300"}`}>
                    {c.img ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.img} alt="" loading={i < 2 ? "eager" : "lazy"} className="aspect-[4/3] w-full object-cover" />
                    ) : <span className="flex aspect-[4/3] w-full items-center justify-center bg-brand-50 text-brand-600"><TestIcon name={c.icon} size={48} /></span>}
                    <AnimatePresence>{sel && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-brand-600 text-white shadow"><Check size={16} strokeWidth={3} /></motion.span>}</AnimatePresence>
                    <span className="flex min-h-[56px] items-center p-2.5 text-[13px] font-bold leading-snug sm:p-3 sm:text-[15px]">{c.t}</span>
                  </motion.button>
                );
              })}
            </div>
          </motion.div>
        </AnimatePresence>
        {/* Préchargement de la question suivante */}
        <div className="hidden" aria-hidden>{QUESTIONS[i + 1]?.choices.map((c) => c.img && (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={c.t} src={c.img} alt="" loading="eager" />
        ))}</div>
        {aLaFin && oubliees.length > 0 && (
          <div className="flex items-center gap-3 rounded-2xl border border-[#ffd2ad] bg-[#fff4e8] px-4 py-3" role="status">
            <p className="flex-1 text-[13px] font-semibold leading-snug text-[#8a4b00] sm:text-sm">
              {oubliees.length === 1 ? <>Il te manque une réponse : <b>question {oubliees[0] + 1}</b>.</> : <>Il te manque {oubliees.length} réponses : <b>questions {oubliees.map((k) => k + 1).join(", ")}</b>.</>}
            </p>
            <button type="button" onClick={() => { setRetour(true); aller(oubliees[0]); }} className="shrink-0 rounded-xl bg-[#ff8a3d] px-3.5 py-2 text-[13px] font-extrabold text-white">Y aller</button>
          </div>
        )}
        <div className="flex items-center justify-between gap-3">
          <button disabled={i === 0} onClick={() => aller(i - 1)} className="btn-ghost min-h-[44px] disabled:opacity-40"><ArrowLeft size={16} /> Précédent</button>
          {i < N - 1
            ? <button disabled={answers[i] === null} onClick={() => aller(i + 1)} className="btn-primary min-h-[44px] disabled:opacity-40">Suivant <ArrowRight size={16} /></button>
            : <button disabled={answers.some((a) => a === null)} onClick={versAisance} className="btn-primary min-h-[44px] disabled:opacity-40">Continuer <ArrowRight size={16} /></button>}
        </div>
      </div>
    </div>
  );
}
