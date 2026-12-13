// Photos d'écoles, de villes et de résidences (/photos/…) : variantes WebP 400, 640 et 840 px produites par
// scripts/variantes_images.py ; le JPEG d'origine (jusqu'à 1 280 px et plus) n'est chargé que sur grand écran.
const SOURCE = /^\/photos\/.+\.(jpe?g|png)$/i;

/** srcset d'une photo de /photos/, ou undefined pour une autre image (servie telle quelle). */
export function srcsetPhoto(src: string): string | undefined {
  if (!SOURCE.test(src)) return undefined;
  const base = src.replace(/\.[a-z]+$/i, "");
  return `${base}-400.webp 400w, ${base}-640.webp 640w, ${base}-840.webp 840w, ${src} 1600w`;
}

// Logos des écoles (/logos/…, PNG ou JPEG de 500 à 2 000 px, jusqu'à 141 Ko) affichés en 28 à 96 px :
// variante WebP 256 px (scripts/variantes_images.py, contrôlée à la livraison). SVG et adresses distantes : inchangés.
const LOGO = /^\/logos\/.+\.(png|jpe?g)$/i;

/** Adresse légère d'un logo d'école, à utiliser pour l'affichage (le fichier d'origine reste pour schema.org). */
export function logoLeger(src: string): string {
  return LOGO.test(src) ? src.replace(/\.[a-z]+$/i, "-256.webp") : src;
}
