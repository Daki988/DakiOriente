// Ce que le menu d'un élève ou d'un étudiant doit montrer, selon ce qu'il a réellement commencé.
//
// Décision du 19/12/2026 (demande de l'utilisateur, sans maquette Figma) : le menu comptait 20 entrées, dont
// 13 vides le jour de l'inscription. Un écran vide n'est pas neutre — il apprend à l'élève que le produit
// n'est pas pour lui. On ne supprime rien : chaque rubrique réapparaît quand elle a un contenu.
//
// Une seule requête, uniquement des « existe-t-il ? » : rien n'est compté ni lu.
import { sql } from "drizzle-orm";

import { db } from "../db";
import * as schema from "../db/schema";

type User = typeof schema.users.$inferSelect;

/** Rubriques du menu qui n'apparaissent qu'une fois qu'elles servent à quelque chose. */
export type MenuEleve = {
  voeux: boolean;        // au moins un vœu : documents, paiements
  paiements: boolean;    // un paiement existe (ou une liste clôturée)
  logement: boolean;     // une candidature transmise ou une réservation
  invitations: boolean;  // une école l'a invité
  avis: boolean;         // inscription confirmée : il peut déposer un avis vérifié
  rappels: boolean;      // un échéancier ou une réservation à rappeler
  rendezVous: boolean;   // un rendez-vous conseiller ou un appel planifié
  test: boolean;         // test d'orientation passé
};

const VIDE: MenuEleve = { voeux: false, paiements: false, logement: false, invitations: false, avis: false, rappels: false, rendezVous: false, test: false };

export async function menuEleve(u: User): Promise<MenuEleve> {
  if (u.role !== "eleve" && u.role !== "etudiant") return VIDE;
  const { rows } = await db.execute<Record<keyof MenuEleve, boolean>>(sql`
    select
      exists (select 1 from applications where student_id = ${u.id})                                as voeux,
      exists (select 1 from payments where payer_id = ${u.id})                                      as paiements,
      exists (select 1 from applications where student_id = ${u.id} and transmise_le is not null)
        or exists (select 1 from bookings where tenant_id = ${u.id})                                as logement,
      exists (select 1 from invitations where student_id = ${u.id})                                 as invitations,
      exists (select 1 from echeanciers_scolarite e join applications a on a.id = e.application_id
              where a.student_id = ${u.id} and e.inscription_confirmee is not null)                 as avis,
      exists (select 1 from echeanciers_scolarite e join applications a on a.id = e.application_id
              where a.student_id = ${u.id})
        or exists (select 1 from bookings where tenant_id = ${u.id})
        or exists (select 1 from rappels_paiement where user_id = ${u.id})                          as rappels,
      exists (select 1 from appointments where student_id = ${u.id})
        or exists (select 1 from appels where cree_par = ${u.id})                                   as rendez_vous,
      exists (select 1 from orientation_results where user_id = ${u.id})                            as test
  `);
  const r = rows[0] as unknown as Record<string, boolean> | undefined;
  if (!r) return VIDE;
  // Une pièce déposée ou un paiement réglé suffit aussi à rouvrir les démarches, même sans vœu en cours.
  return {
    voeux: !!r.voeux,
    paiements: !!r.paiements || !!r.voeux,
    logement: !!r.logement,
    invitations: !!r.invitations,
    avis: !!r.avis,
    rappels: !!r.rappels,
    rendezVous: !!r.rendez_vous,
    test: !!r.test,
  };
}
