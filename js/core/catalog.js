// Catalogue des packs : gratuits (packs gratuits de la réserve), pack du jour, boutique (éclats).
//
// Deux façons de décrire les chances :
//  - odds: { model: "card", card: { rareté: chance par carte } }  → chaque carte est tirée indépendamment ;
//  - odds: { model: "pack", pack: { rareté: chance d'en avoir AU MOINS une } } → reproduit exactement
//    les pourcentages affichés par Kyara (une carte de chaque rareté obtenue, le reste en Communes).
// guarantee: "epique" → au moins une Épique ou mieux dans chaque pack.
//
// pool : où sont pris les personnages.
//  - { type: "all" } : tout AniList (classement des favoris + tirage au hasard) ;
//  - { type: "ranked", min, max } : seulement les rangs min à max du classement des favoris ;
//  - { type: "theme", genres, tags, isAdult, gender } : personnages des œuvres populaires d'un genre/tag AniList.
// requires: "ecchi" / "adult" → le pack n'apparaît que si le paramètre correspondant l'autorise.

import { RARITIES } from "./config.js";

const BASE = Object.fromEntries(RARITIES.map((r) => [r.key, r.cardChance])); // taux du pack gratuit (Kyara)

const theme = (id, kanji, name, desc, filter, extra = {}) => ({
  id, kanji, name, desc, group: "free", size: 5, cost: { charges: 1, shards: 25 },
  odds: { model: "card", card: BASE }, pool: { type: "theme", ...filter }, ...extra
});

export const PACKS = [
  /* ---------- Gratuits (1 pack gratuit, ou 25 éclats) ---------- */
  { id: "mix", kanji: "混", name: "Mix", desc: "Tous les persos", group: "free", size: 5, cost: { charges: 1, shards: 25 },
    odds: { model: "card", card: BASE }, pool: { type: "all" }, color: "#facc15" },
  theme("shonen", "少", "Shōnen", "Œuvres shōnen", { tags: ["Shounen"] }, { color: "#f59e0b" }),
  theme("isekai", "異", "Isekai", "Un autre monde", { tags: ["Isekai"] }, { color: "#14b8a6" }),
  theme("seinen", "青", "Seinen", "Œuvres seinen", { tags: ["Seinen"] }, { color: "#94a3b8" }),
  theme("shojo", "花", "Shōjo", "Œuvres shōjo", { tags: ["Shoujo"] }, { color: "#f472b6" }),
  theme("sport", "球", "Sport", "Terrains et compétitions", { genres: ["Sports"] }, { color: "#22c55e" }),
  theme("mecha", "機", "Mecha", "Robots géants", { genres: ["Mecha"] }, { color: "#a1a1aa" }),
  theme("romance", "恋", "Romance", "Histoires d'amour", { genres: ["Romance"] }, { color: "#fb7185" }),
  theme("horreur", "怖", "Horreur", "Frissons garantis", { genres: ["Horror"] }, { color: "#7f1d1d" }),
  theme("magie", "魔", "Magical girls", "Mahō shōjo", { genres: ["Mahou Shoujo"] }, { color: "#c084fc" }),
  theme("waifus", "姫", "Waifus", "Personnages féminins", { gender: "Female" }, { color: "#f9a8d4" }),
  theme("husbandos", "侍", "Husbandos", "Personnages masculins", { gender: "Male" }, { color: "#60a5fa" }),
  theme("ecchi", "艶", "Ecchi", "Œuvres ecchi", { genres: ["Ecchi"] }, { color: "#e11d48", requires: "ecchi" }),
  theme("adulte", "禁", "Adulte", "Œuvres +18", { isAdult: true }, { color: "#be123c", requires: "adult" }),

  /* ---------- Pack du jour (une fois par jour, 1 pack gratuit) ---------- */
  { id: "daily", kanji: "日", name: "Pack du jour", desc: "Un thème par jour, Épique ou mieux garantie", group: "daily", size: 5,
    cost: { charges: 1 }, oncePerDay: true, guarantee: "epique", color: "#fb923c",
    odds: { model: "pack", pack: { rare: 0.933, epique: 0.907, legendaire: 0.112, mythique: 0.019 } }, pool: { type: "daily" } },

  /* ---------- Boutique (éclats) ---------- */
  { id: "halloffame", kanji: "王", name: "Hall of Fame", desc: "Top 1 000 des favoris", group: "shop", size: 5, cost: { shards: 120 },
    odds: { model: "card", card: { mythique: 0.03, legendaire: 0.17, epique: 0.8 } }, pool: { type: "ranked", min: 1, max: 1000 }, color: "#ef4444" },
  { id: "deepcuts", kanji: "影", name: "Deep Cuts", desc: "Rang 1 000+, pas de Communes", group: "shop", size: 5, cost: { shards: 15 },
    odds: { model: "card", card: { epique: 0.2, rare: 0.8 } }, pool: { type: "ranked", min: 1001, max: Infinity }, color: "#3b82f6" },
  { id: "mini", kanji: "小", name: "Mini-pack", desc: "3 cartes", group: "shop", size: 3, cost: { shards: 15 },
    odds: { model: "card", card: BASE }, pool: { type: "all" }, color: "#d6d3d1" },
  { id: "coffret", kanji: "箱", name: "Coffret", desc: "20 cartes, Épique garantie", group: "shop", size: 20, cost: { shards: 85 },
    odds: { model: "card", card: BASE }, guarantee: "epique", pool: { type: "all" }, color: "#7c3aed" },
  { id: "prestige", kanji: "極", name: "Prestige", desc: "Légendaires et Mythiques ×2,7", group: "shop", size: 5, cost: { shards: 90 }, guarantee: "epique",
    odds: { model: "pack", pack: { rare: 0.986, epique: 0.951, legendaire: 0.425, mythique: 0.085 } }, pool: { type: "all" }, color: "#f97316" }
];

export const PACK_BY_ID = Object.fromEntries(PACKS.map((p) => [p.id, p]));

/** Thèmes possibles pour le pack du jour (jamais ecchi ni adulte). */
const DAILY_THEMES = PACKS.filter((p) => p.pool.type === "theme" && !p.requires);

const dayIndex = (d = new Date()) => Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
export const todayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const dailyTheme = (d = new Date()) => DAILY_THEMES[dayIndex(d) % DAILY_THEMES.length];

/** Le pool réel d'un pack (le pack du jour prend celui du thème du jour). */
export const poolOf = (pack) => (pack.pool.type === "daily" ? dailyTheme().pool : pack.pool);

/** Le pack est-il proposé avec ces réglages ? */
export function packAvailable(pack, settings) {
  if (pack.requires === "ecchi") return !settings.hideEcchi;
  if (pack.requires === "adult") return !settings.hideAdult;
  return true;
}

/* ---------- Tirage des raretés ---------- */

const ORDER = ["mythique", "legendaire", "epique", "rare", "commune"];
const GOOD = ["mythique", "legendaire", "epique"];

function pick(weights) {
  const total = Object.values(weights).reduce((s, x) => s + x, 0);
  let x = Math.random() * total;
  for (const k of ORDER) if (weights[k]) { if ((x -= weights[k]) < 0) return k; }
  return Object.keys(weights).find((k) => weights[k]) || "commune";
}

/** Chances par carte complètes (la rareté manquante la plus basse reçoit le reste). */
function cardWeights(card) {
  const w = { ...card };
  const used = Object.values(w).reduce((s, x) => s + x, 0);
  if (used < 1 && w.commune === undefined) w.commune = 1 - used;
  return w;
}

/** Pack « au moins une » : probabilités de base avant garantie (pour retomber exactement sur les cibles). */
function packBase(pack) {
  const t = pack.odds.pack;
  const base = { ...t };
  if (pack.guarantee === "epique" && t.epique) {
    const q = (1 - (t.legendaire || 0)) * (1 - (t.mythique || 0));
    base.epique = Math.max(0, (t.epique - q) / (1 - q));
  }
  return base;
}

/** Tire les raretés d'UN pack. Renvoie un tableau de clés de rareté (taille du pack). */
export function rollPack(pack) {
  const size = pack.size;
  let slots;
  if (pack.odds.model === "pack") {
    const base = packBase(pack);
    const got = ORDER.filter((k) => k !== "commune" && Math.random() < (base[k] || 0));
    if (pack.guarantee === "epique" && !got.some((k) => GOOD.includes(k))) got.push("epique");
    slots = [...got.slice(0, size)];
    while (slots.length < size) slots.push("commune");
  } else {
    const w = cardWeights(pack.odds.card);
    slots = Array.from({ length: size }, () => pick(w));
    if (pack.guarantee === "epique" && !slots.some((k) => GOOD.includes(k))) {
      const good = Object.fromEntries(GOOD.map((k) => [k, w[k] || 0]));
      slots[size - 1] = pick(good);
    }
  }
  return slots;
}

/** Chance d'avoir au moins une carte de chaque rareté dans un pack (affichage). */
export function packChances(pack) {
  if (pack.odds.model === "pack") return { ...pack.odds.pack };
  const w = cardWeights(pack.odds.card);
  const total = Object.values(w).reduce((s, x) => s + x, 0);
  const p = Object.fromEntries(ORDER.map((k) => [k, (w[k] || 0) / total]));
  const none = (k) => (1 - p[k]) ** pack.size;
  const out = Object.fromEntries(ORDER.map((k) => [k, 1 - none(k)]));
  if (pack.guarantee === "epique") {
    // Si les (taille − 1) premières cartes n'ont aucune Épique+, la dernière est tirée parmi É/L/M.
    const n1 = pack.size - 1;
    const g = GOOD.reduce((sum, k) => sum + p[k], 0);
    for (const k of ORDER) {
      const good = GOOD.includes(k);
      const firstNoK = (1 - p[k]) ** n1;
      const firstNoKNoGood = (1 - g - (good ? 0 : p[k])) ** n1; // aucune k ni Épique+ au début
      const lastNoKIfForced = good ? 1 - p[k] / g : 1;
      out[k] = 1 - ((firstNoK - firstNoKNoGood) * (1 - p[k]) + firstNoKNoGood * lastNoKIfForced);
    }
  }
  return out;
}

/* ---------- Chance pour une carte précise (fiche d'une carte manquante) ---------- */

/** Nombre de personnages de la rareté `key` qu'un pack peut donner (null si inconnu : thèmes, communes…). */
function tierSize(key, pool) {
  const r = RARITIES.find((x) => x.key === key);
  if (!r || r.random) return null;
  if (pool.type === "theme") return null;
  const lo = Math.max(r.min, pool.min || 1);
  const hi = Math.min(r.max, pool.max || Infinity);
  return hi >= lo ? hi - lo + 1 : 0;
}

/** Nombre moyen de cartes de chaque rareté dans un pack. */
function expectedPerPack(pack) {
  if (pack.odds.model === "pack") {
    const base = packBase(pack);
    const out = Object.fromEntries(ORDER.map((k) => [k, base[k] || 0]));
    if (pack.guarantee === "epique") out.epique += (1 - (base.epique || 0)) * (1 - (base.legendaire || 0)) * (1 - (base.mythique || 0));
    return out;
  }
  const w = cardWeights(pack.odds.card);
  const total = Object.values(w).reduce((x, y) => x + y, 0);
  const p = Object.fromEntries(ORDER.map((k) => [k, (w[k] || 0) / total]));
  const out = Object.fromEntries(ORDER.map((k) => [k, p[k] * pack.size]));
  if (pack.guarantee === "epique") {
    const g = GOOD.reduce((x, k) => x + p[k], 0);
    const forced = (1 - g) ** (pack.size - 1);
    for (const k of GOOD) out[k] += forced * (g ? p[k] / g : 0) - forced * p[k]; // la dernière carte est remplacée
  }
  return out;
}

/**
 * Chance qu'un personnage de rang `rank` (et de rareté `key`) sorte dans un pack, pour chaque pack.
 * Renvoie [{ pack, chance }] (chance = null si on ne peut pas la calculer, ex. packs à thème).
 */
export function cardChances(rank, key, settings) {
  return PACKS.filter((p) => packAvailable(p, settings)).map((pack) => {
    const pool = pack.pool.type === "daily" ? { type: "theme" } : pack.pool;
    const inRange = rank && (!pool.min || rank >= pool.min) && (!pool.max || rank <= pool.max);
    const n = tierSize(key, pool);
    if (pool.type === "theme" || !rank) return { pack, chance: null };
    if (!inRange || !n) return { pack, chance: 0 };
    return { pack, chance: Math.min(1, expectedPerPack(pack)[key] / n) };
  }).sort((a, b) => (b.chance ?? -1) - (a.chance ?? -1));
}
