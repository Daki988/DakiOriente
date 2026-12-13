"use client";
// Photo de profil : prise sur le moment (appareil photo du téléphone, ou caméra de l'ordinateur) ou choisie dans la
// galerie. Recadrée en carré et réduite à 512 px dans le navigateur avant l'envoi (≈ 60 Ko au lieu de plusieurs Mo).
import { Camera, ImageUp, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Avatar, Button, Dialog, useToast } from "@/components/app/kit";
import { FormError } from "@/components/app/form";
import { useAction, useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";

type Etat = { url: string | null; choisie: boolean; identite: boolean; eleve: boolean };
const COTE = 512;

/** Recadre au centre en carré, réduit à 512 px et encode en JPEG. */
async function carre(source: Blob | HTMLVideoElement): Promise<Blob> {
  let img: CanvasImageSource, w: number, h: number;
  if (source instanceof HTMLVideoElement) { img = source; w = source.videoWidth; h = source.videoHeight; }
  else {
    const bmp = await createImageBitmap(source, { imageOrientation: "from-image" }).catch(() => null);
    if (bmp) { img = bmp; w = bmp.width; h = bmp.height; }
    else {
      const el = new Image(); const url = URL.createObjectURL(source);
      await new Promise((ok, ko) => { el.onload = ok; el.onerror = () => ko(new Error("Cette image ne peut pas être lue. Essaie une photo JPG ou PNG.")); el.src = url; });
      URL.revokeObjectURL(url); img = el; w = el.naturalWidth; h = el.naturalHeight;
    }
  }
  if (!w || !h) throw new Error("Cette image ne peut pas être lue.");
  const c = Math.min(w, h), cote = Math.min(COTE, c);
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = cote;
  const ctx = canvas.getContext("2d")!;
  if (source instanceof HTMLVideoElement) { ctx.translate(cote, 0); ctx.scale(-1, 1); } // aperçu en miroir : la photo garde le même sens
  ctx.drawImage(img, (w - c) / 2, (h - c) / 2, c, c, 0, 0, cote, cote);
  return new Promise((ok, ko) => canvas.toBlob((b) => (b ? ok(b) : ko(new Error("Photo impossible à préparer."))), "image/jpeg", 0.88));
}

function CameraOrdinateur({ onPhoto, onClose }: { onPhoto: (b: Blob) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let flux: MediaStream | null = null;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 } }, audio: false })
      .then((s) => { flux = s; if (video.current) { video.current.srcObject = s; void video.current.play(); } })
      .catch(() => setErr("Caméra inaccessible : autorise-la dans ton navigateur, ou choisis une photo dans ta galerie."));
    return () => flux?.getTracks().forEach((t) => t.stop());
  }, []);
  return (
    <div className="flex flex-col items-center gap-4">
      {err ? <p className="text-sm text-[#b8213f]">{err}</p> : (
        <div className="relative aspect-square w-full max-w-[360px] overflow-hidden rounded-full bg-ink">
          <video ref={video} playsInline muted className="h-full w-full -scale-x-100 object-cover" aria-label="Aperçu de la caméra" />
        </div>
      )}
      <div className="flex gap-2">
        <Button variant="ghost" icon={X} onClick={onClose}>Annuler</Button>
        {!err && <Button icon={Camera} onClick={async () => { if (video.current?.videoWidth) onPhoto(await carre(video.current)); }}>Prendre la photo</Button>}
      </div>
    </div>
  );
}

export function PhotoProfil({ name, compact }: { name: string; compact?: boolean }) {
  const r = useApi<Etat>("/moi/photo");
  const a = useAction();
  const toast = useToast();
  const router = useRouter();
  const galerie = useRef<HTMLInputElement>(null);
  const appareil = useRef<HTMLInputElement>(null);
  const [camera, setCamera] = useState(false);

  const envoyer = (b: Blob) => a.run(async () => {
    const fd = new FormData(); fd.append("fichier", b, "photo.jpg");
    await api("/moi/photo", { form: fd });
    r.reload(); router.refresh(); setCamera(false); toast("Photo de profil mise à jour");
  });
  const fichier = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    a.run(async () => { const b = await carre(f); const fd = new FormData(); fd.append("fichier", b, "photo.jpg"); await api("/moi/photo", { form: fd }); r.reload(); router.refresh(); toast("Photo de profil mise à jour"); });
  };
  const prendre = () => {
    // Téléphone ou tablette : l'appareil photo du système (capture). Ordinateur : la caméra dans une fenêtre.
    const tactile = window.matchMedia("(pointer: coarse)").matches;
    if (!tactile && typeof navigator.mediaDevices?.getUserMedia === "function") setCamera(true);
    else appareil.current?.click();
  };
  const retirer = () => a.run(async () => { await api("/moi/photo", { method: "DELETE" }); r.reload(); router.refresh(); toast(r.data?.eleve ? "Photo retirée : ta photo d'identité est utilisée" : "Photo retirée"); });
  const e = r.data;

  return (
    <div className={`flex flex-col items-center gap-3 ${compact ? "" : "text-center"}`}>
      <Avatar name={name} size={compact ? 72 : 96} photo={e?.url} />
      <div className="flex flex-wrap justify-center gap-2">
        <Button variant="ghost" icon={Camera} onClick={prendre} loading={a.pending} size="sm">Prendre une photo</Button>
        <Button variant="ghost" icon={ImageUp} onClick={() => galerie.current?.click()} disabled={a.pending} size="sm">Choisir dans ma galerie</Button>
        {e?.choisie && <Button variant="quiet" icon={Trash2} onClick={retirer} disabled={a.pending} size="sm">Retirer</Button>}
      </div>
      <input ref={appareil} type="file" accept="image/*" capture="user" className="hidden" onChange={fichier} aria-label="Prendre une photo" />
      <input ref={galerie} type="file" accept="image/*" className="hidden" onChange={fichier} aria-label="Choisir une photo dans la galerie" />
      {e?.eleve && <p className="max-w-xs text-xs text-ink-mute">{e.identite ? "Ta photo d'identité déposée dans ton dossier sert de photo de profil. Tu peux en choisir une autre : ta photo d'identité reste inchangée dans ton dossier." : e.choisie ? "Photo choisie par toi. Ta photo d'identité reste inchangée dans ton dossier." : "Dès que tu déposes ta photo d'identité dans ton dossier, elle sert de photo de profil."}</p>}
      <FormError error={a.error} />
      <Dialog open={camera} onClose={() => setCamera(false)} title="Prendre une photo">
        {camera && <CameraOrdinateur onPhoto={envoyer} onClose={() => setCamera(false)} />}
      </Dialog>
    </div>
  );
}
