// Photo de profil (13/12/2026, demande de l'utilisateur). Chaque compte peut choisir sa photo (appareil photo ou
// galerie, recadrée en carré dans le navigateur). Pour un élève ou un étudiant qui n'en a pas choisi, la photo
// d'identité déposée dans son dossier (image JPG, PNG ou WebP, la plus récente) sert de photo de profil.
// Lecture : la personne elle-même, l'équipe (admin, conseiller), un parent lié, l'enfant d'un parent lié,
// une école à qui une candidature de l'élève a été transmise. Sinon : introuvable (aucune fuite d'existence).
import { and, desc, eq, inArray, isNotNull, or } from "drizzle-orm";
import { db, schema } from "../db";
import { AppError, notFound } from "../lib/errors";
import { deleteFile, getFile, putFile, sniffMime } from "../lib/storage";

type User = typeof schema.users.$inferSelect;
const IMAGES = ["image/jpeg", "image/png", "image/webp"];
const ELEVES = new Set(["eleve", "etudiant"]);
const MAX = 5 * 1024 * 1024;

/** Source de la photo : clé de stockage et version (change à chaque nouvelle photo, pour le cache du navigateur). */
async function source(userId: string, role?: string): Promise<{ key: string; version: string; choisie: boolean } | null> {
  const [p] = await db.select({ k: schema.profiles.avatarKey }).from(schema.profiles).where(eq(schema.profiles.userId, userId));
  if (p?.k) return { key: p.k, version: p.k.split("/").pop()!.slice(0, 12), choisie: true };
  if (!role) {
    const [u] = await db.select({ role: schema.users.role }).from(schema.users).where(eq(schema.users.id, userId));
    role = u?.role;
  }
  if (!role || !ELEVES.has(role)) return null;
  const [d] = await db.select({ id: schema.documents.id, key: schema.documents.storageKey }).from(schema.documents)
    .where(and(eq(schema.documents.ownerId, userId), eq(schema.documents.type, "photo"), inArray(schema.documents.mime, IMAGES)))
    .orderBy(desc(schema.documents.createdAt)).limit(1);
  return d ? { key: d.key, version: d.id.slice(0, 12), choisie: false } : null;
}

/** Adresse de la photo d'un compte (null s'il n'en a pas) : versionnée, donc gardée en cache sans risque. */
export async function urlPhoto(userId: string, role?: string) {
  const s = await source(userId, role);
  return s ? `/api/utilisateurs/${userId}/photo/?v=${s.version}` : null;
}

export async function etatPhoto(me: User) {
  const s = await source(me.id, me.role);
  return { url: s ? `/api/utilisateurs/${me.id}/photo/?v=${s.version}` : null, choisie: !!s?.choisie, identite: !!s && !s.choisie, eleve: ELEVES.has(me.role) };
}

async function peutVoir(viewer: User, userId: string) {
  if (viewer.id === userId || viewer.role === "admin" || viewer.role === "conseiller") return true;
  if (viewer.role === "parent" || ELEVES.has(viewer.role)) {
    const g = await db.select({ id: schema.guardianships.id }).from(schema.guardianships).where(and(eq(schema.guardianships.status, "actif"),
      or(and(eq(schema.guardianships.parentId, viewer.id), eq(schema.guardianships.childId, userId)), and(eq(schema.guardianships.parentId, userId), eq(schema.guardianships.childId, viewer.id))))).limit(1);
    if (g.length) return true;
  }
  if (viewer.role === "etablissement") {
    const etabs = (await db.select({ e: schema.establishmentMembers.establishmentId }).from(schema.establishmentMembers).where(eq(schema.establishmentMembers.userId, viewer.id))).map((x) => x.e);
    if (!etabs.length) return false;
    const a = await db.select({ id: schema.applications.id }).from(schema.applications)
      .where(and(eq(schema.applications.studentId, userId), inArray(schema.applications.establishmentId, etabs), isNotNull(schema.applications.transmiseLe))).limit(1);
    return a.length > 0;
  }
  return false;
}

export async function lirePhoto(viewer: User, userId: string) {
  if (!(await peutVoir(viewer, userId))) throw notFound("Photo");
  const s = await source(userId);
  const f = s && (await getFile(s.key));
  if (!f) throw notFound("Photo");
  return f;
}

export async function changerPhoto(me: User, bytes: Uint8Array) {
  if (!bytes.byteLength) throw new AppError("Photo manquante.");
  if (bytes.byteLength > MAX) throw new AppError("Photo trop volumineuse (5 Mo maximum).");
  const mime = sniffMime(bytes);
  if (!mime || !IMAGES.includes(mime)) throw new AppError("Format non accepté : photo JPG, PNG ou WebP uniquement.");
  const key = `avatars/${me.id}/${crypto.randomUUID()}`;
  await putFile(key, bytes, mime);
  const [avant] = await db.select({ k: schema.profiles.avatarKey }).from(schema.profiles).where(eq(schema.profiles.userId, me.id));
  await db.insert(schema.profiles).values({ userId: me.id, avatarKey: key }).onConflictDoUpdate({ target: schema.profiles.userId, set: { avatarKey: key } });
  if (avant?.k) await deleteFile(avant.k).catch(() => {});
  return etatPhoto(me);
}

export async function retirerPhoto(me: User) {
  const [avant] = await db.select({ k: schema.profiles.avatarKey }).from(schema.profiles).where(eq(schema.profiles.userId, me.id));
  if (avant?.k) {
    await db.update(schema.profiles).set({ avatarKey: null }).where(eq(schema.profiles.userId, me.id));
    await deleteFile(avant.k).catch(() => {});
  }
  return etatPhoto(me);
}
