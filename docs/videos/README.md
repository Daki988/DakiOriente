# Vidéos de présentation Navigoal (novembre 2026)

| Fichier | Style | Durée |
|---|---|---|
| `navigoal-demo-application-16x9.mp4` | Démonstration de l'application dans un téléphone (vrais écrans du site), texte animé, curseur qui clique, téléphones flous en arrière-plan ; intro logo, 8 fonctionnalités (test d'orientation, métiers, écoles, devis en F CFA, bourses, candidature, Navilease, NaviTravel), récapitulatif, fin avec QR | 71 s |
| `navigoal-demo-application-9x16.mp4` | Même démonstration au format vertical (titre en haut, téléphone en dessous) pour TikTok, Reels, stories, statut WhatsApp | 71 s |
| `navigoal-demo-courte-30s-16x9.mp4` / `-9x16.mp4` | Version courte pour la publicité : intro, test d'orientation, vrai coût, candidature, fin avec QR | 32 s |
| `navigoal-video-explicative-9x16.mp4` | Vidéo explicative au format vertical | 67,5 s |
| `navigoal-video-explicative-16x9.mp4` | Vidéo explicative en motion design : les questions d'une élève après le bac, réponse Navigoal, site et téléphone, parcours en 6 étapes sur la route orange du logo jusqu'au Maroc, les parents rassurés, accroche avec la photo de groupe, fin avec QR | 67,5 s |

| `navigoal-reel-teaser-1er-decembre.mp4` | Reel d'annonce (Instagram, TikTok, statut WhatsApp) : « Bac 2027. Et après ? », « Tu envisages d'étudier au Maroc ? », rafale de questions (école, reconnaissance, coût, départ), « Bientôt, toutes les réponses au même endroit », logo, « Navigoal arrive le 1er décembre », navigoal.net, « Abonne-toi ». Couverture : `-couverture.jpg` | 19 s |
| `navigoal-reel-teaser-bientot.mp4` | Même Reel avec « Très bientôt » à la place de la date | 19 s |

| `navigoal-reel-lancement-1er-decembre.mp4` | Reel de lancement du 1er décembre (plan Instagram, j01) : « Tu veux étudier au Maroc ? Tu ne sais pas par où commencer », 103 écoles et leur label officiel (vrai écran), des bourses jusqu'à 100 % annoncées par 13 écoles (aucun montant total à l'écran : il ferait fuir), 96 métiers, « C'est lancé. Gratuit. Lien en bio. » Écrans capturés sur une base sans données de démonstration (`design/videos/assets/lancement/`) | 17,6 s |

| `navigoal-presentation-eleves-tiktok-61s.mp4` | Publicité TikTok pour les élèves et étudiants (28/12/2026) : dialogue à deux voix (une élève demande, Navigoal répond), six étapes avec les vrais écrans (test, écoles, devis, bourses, liste de vœux et frais de dossier de 25 000 F CFA, réponses), sous-titres mot à mot. Couverture : `navigoal-presentation-eleves-tiktok-couverture.jpg`. Source `design/videos/presentation-eleves.html`, voix de synthèse vidIQ (`assets/presentation/voix.mp3`). Écran du devis : total sur cinq ans masqué ; écran des réponses : noms d'écoles remplacés (admissions fictives) | 61 s |
| `navigoal-presentation-accompagnement-tiktok-61s.mp4` | Variante de la précédente (28/12/2026) : test d'orientation présenté comme facultatif, puis accompagnement en option (billet d'avion à prix réduit, accueil à l'aéroport, logement, démarches sur place, carte de séjour). Couverture : `-couverture.jpg`. Source `design/videos/presentation-accompagnement.html`, voix `assets/presentation/voix-accompagnement.mp3` | 61 s |

Formats 16:9 (1920 × 1080) et 9:16 (1080 × 1920), 30 images/s, H.264 + AAC. Musique originale générée (aucun droit à payer). Pas de voix off, sauf la présentation aux élèves : texte à l'écran, compréhensible sans le son. QR codes suivis : `utm_source=video&utm_campaign=video-demo` / `video-explication`.

À valider avant diffusion : droits des photos fournies (famille, groupe d'étudiants) et de la photo de l'étudiante ; captures prises sur le serveur de test (comptes de démonstration, données fictives).

## Régénérer
Sources dans `design/videos/` : captures des écrans (`ecrans*.cjs`, `bureau.cjs`, serveur local lancé), animations (`demo.html`, `explication.py`, `teaser.html` : `?date=0` pour la version sans date, `lancement.html`), rendu image par image (`rendu.cjs page.html sortie.mp4 30 1920 1080`), musique (`musique.py sortie.wav durée clics tonalité bpm`, numpy), puis `ffmpeg -i video.mp4 -i musique.wav -c:v copy -c:a aac`.

Paramètres des pages d'animation : `?v=1` (vertical 1080 × 1920), `?court=1` (version courte de la démo). Ex. : `node rendu.cjs "demo.html?court=1&v=1" sortie.mp4 30 1080 1920`.

Synchronisation des deux présentations TikTok : les instants viennent de la voix, mesurés mot par mot (`assets/presentation/mots-*.json`), et sont reportés dans les pages par `design/videos/synchro.py`. Pour espacer des répliques, couper seulement au milieu d'un silence mesuré (`ffmpeg -af silencedetect`), jamais aux bornes annoncées par l'outil de voix : elles tombent dans les mots. Les questions de l'élève s'écrivent dans une bulle de message (plus de photo d'étudiante dans ces deux vidéos : ses lèvres ne suivaient pas la voix).

`navigoal-accompagnement-anime-tiktok-61s.mp4` (30/12/2026, 1080 × 1920, 60 i/s) : même voix que la version « accompagnement », animation plus riche d'après une vidéo fournie par l'utilisateur (transitions en cercles, étiquettes, écrans redessinés et animés). Source `design/videos/presentation-accompagnement-anime.html`, rendu par `rendu.cjs` en 60 i/s.

`navigoal-parents-anime-tiktok-61s.mp4` (31/12/2026, 1080 × 1920, 60 i/s) : pour les parents. Un père (portrait fictif généré par IA, `assets/presentation/pere.webp`) pose les questions, Navigoal répond en le vouvoyant. Source `design/videos/presentation-parents-anime.html`, voix `voix-parents.mp3`, instants `mots-parents.json`.
