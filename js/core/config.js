// Réglages du jeu : tout ce qui se modifie facilement est ici.

export const GAME = {
  name: "Kakera",             // nom affiché (« kakera » = éclat, fragment en japonais)
  portfolio: "https://vanitas-b-mc.github.io/",
  saveKey: "kakera.save.v1",
  legacySaveKeys: ["cancerb.save.v1"] // anciennes clés, reprises automatiquement au premier lancement
};

// ---------- Raretés ----------
// La rareté d'un personnage dépend de sa popularité sur AniList (nombre de personnes qui l'ont mis en favori) :
//   Mythique   : top 100 du classement des favoris
//   Légendaire : rangs 101 à 500
//   Épique     : rangs 501 à 5 000 (l'API ne laisse pas lire un classement plus loin)
//   Rare       : hors du top 5 000, avec au moins RARE_MIN_FAVS favoris
//   Commune    : tous les autres personnages (tirés au hasard dans tout le catalogue)
//
// packChance = chance d'avoir AU MOINS une carte de cette rareté dans un pack (mêmes taux que Kyara).
// La chance par carte en est déduite : p = 1 - (1 - packChance)^(1 / taille du pack).
export const RARE_MIN_FAVS = 25;
export const CATALOGUE_SIZE = 5000; // cartes numérotées : le top 5 000 des favoris (#0001 = le plus aimé)

const PACK_SIZE = 5;
const RAW = [
  { key: "mythique", letter: "M",   label: "Mythique",   rule: "top 100",            min: 1,   max: 100,  packChance: 0.0033, shards: 60 },
  { key: "legendaire", letter: "L", label: "Légendaire", rule: "top 500",            min: 101, max: 500,  packChance: 0.02,   shards: 20 },
  { key: "epique", letter: "E",     label: "Épique",     rule: "top 5 000",          min: 501, max: 5000, packChance: 0.176,  shards: 8 },
  { key: "rare", letter: "R",       label: "Rare",       rule: `hors top 5 000, ${RARE_MIN_FAVS}+ favoris`, random: true, packChance: 0.941, shards: 3 },
  { key: "commune", letter: "C",    label: "Commune",    rule: "tous les autres",    random: true, shards: 1 }
];
for (const r of RAW) if (r.packChance) r.cardChance = 1 - (1 - r.packChance) ** (1 / PACK_SIZE);
RAW.at(-1).cardChance = 1 - RAW.slice(0, -1).reduce((s, r) => s + r.cardChance, 0);
RAW.at(-1).packChance = 1 - (1 - RAW.at(-1).cardChance) ** PACK_SIZE;
export const RARITIES = RAW;
export const RARITY_BY_KEY = Object.fromEntries(RARITIES.map((r) => [r.key, r]));
export const RARITY_ORDER = Object.fromEntries(RARITIES.map((r, i) => [r.key, i]));

/**
 * Rareté d'un personnage. Avec son rang (tiré du classement) c'est direct ; sinon on compare
 * ses favoris aux seuils du classement (favoris du 100e, du 500e et du 5 000e), lus sur AniList.
 */
export function rarityOf(c, thresholds = {}) {
  if (c.rank) return (RARITIES.find((r) => r.max && c.rank <= r.max) || RARITY_BY_KEY.rare).key;
  const { t100, t500, t5000 } = thresholds;
  if (t100 && c.favs >= t100) return "mythique";
  if (t500 && c.favs >= t500) return "legendaire";
  if (t5000 && c.favs >= t5000) return "epique";
  return c.favs >= RARE_MIN_FAVS ? "rare" : "commune";
}

export const BOOSTER = {
  size: PACK_SIZE,             // cartes par pack
  cooldownMs: 10 * 60 * 1000,  // un pack gratuit toutes les 10 minutes
  maxCharges: 10,              // packs gratuits qu'on peut mettre de côté
  shardCost: 25,               // prix d'un pack en éclats
  pity: 130,                   // Mythique garantie au plus tard au 130e pack sans Mythique
  perPage: 5,                  // candidats par emplacement classé (5 000 / 5 = page 1 000 au maximum)
  maxDepth: 5000,              // limite de l'API AniList
  multi: 10,                   // tirage multiple : 10 packs (50 cartes) en une seule requête
  rareIds: 200,                // identifiants au hasard parmi lesquels on garde les plus mis en favoris (Rares), par pack
  rareKeep: 15,                // candidats Rares gardés pour un pack (50 au maximum pour un tirage ×10)
  communeIds: 50,              // identifiants au hasard pour les Communes, par pack (3 listes de 80 pour un ×10)
  defaultMaxId: 280000         // estimation du plus grand identifiant ; mise à jour à chaque pack
};

// Limite de requêtes AniList : 90 par minute en temps normal, 30 quand leur service est en mode dégradé.
// On s'impose une marge ; si AniList annonce sa limite dans ses en-têtes, on s'y adapte automatiquement.
export const RATE = { perMinute: 25, margin: 5 };

// Affiches des œuvres adultes (identifiants AniList des œuvres).
// Par défaut elles passent par la détection automatique (js/cover-check.js) ; ces listes la court-circuitent.
export const ADULT_COVERS = {
  allow: [],  // affiches vérifiées à la main et correctes : toujours affichées
  block: []   // affiches à ne jamais afficher, même si la détection les accepte
};

// Modération des images d'œuvres adultes (js/core/moderation.js). NSFWJS donne 5 scores par image :
// Drawing (dessin sans risque), Neutral, Hentai (dessin explicite), Porn, Sexy.
// Sur des dessins d'anime, « Hentai » monte souvent un peu même sur un simple visage : on ne bloque
// que si un score dépasse franchement son seuil. Réglable en direct dans le panneau de debug.
export const MODERATION = { hentai: 0.5, porn: 0.3, sexy: 0.6 };
