// Tirage des packs : raretés (catalog.js), requête AniList, choix des cartes, paiement. Aucun accès à la page.
import { RARITIES, RARITY_BY_KEY, BOOSTER, rarityOf } from "./config.js";
import { PACK_BY_ID, rollPack, poolOf, packAvailable, todayKey, dailyTheme } from "./catalog.js";
import { fetchBooster, fetchThemePool } from "./anilist.js";
import { tickCharges, useCharge } from "./store.js";
import { game, isVisible, addToCollection, commit, emit } from "./state.js";

const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const THRESHOLDS_TTL = 24 * 60 * 60 * 1000; // les seuils du classement sont relus une fois par jour
const KEYS = RARITIES.map((r) => r.key); // de Mythique à Commune

export const rollRarity = () => RARITY_BY_KEY[rollPack(PACK_BY_ID.mix)[0]];

const acceptable = (c) => c.img && c.seriesId && isVisible(c);
const staleThresholds = () => !game.state.thresholds || Date.now() - game.state.thresholds.at > THRESHOLDS_TTL;

/** Identifiants distincts tirés au hasard dans tout le catalogue. */
function randomIds(n) {
  const ids = new Set();
  while (ids.size < n) ids.add(randInt(1, game.state.maxCharId));
  return [...ids];
}

/** Choisit au hasard un candidat acceptable et pas encore pris. */
function taker() {
  const taken = new Set();
  return (list = []) => {
    const options = list.filter((c) => acceptable(c) && !taken.has(c.id));
    if (!options.length) return null;
    const c = options[randInt(0, options.length - 1)];
    taken.add(c.id);
    return c;
  };
}

/** Pages du classement pour les emplacements Épique à Mythique, limitées aux rangs [min, max] du pool. */
function rankedPages(slots, pool = {}) {
  const pages = [];
  for (const r of RARITIES.filter((x) => !x.random)) {
    const k = slots.filter((x) => x === r.key).length;
    if (!k) continue;
    const lo = Math.max(r.min, pool.min || 1);
    const hi = Math.min(r.max, pool.max || Infinity);
    if (lo > hi) continue;
    const perPage = k <= 2 ? 5 : 50;
    const first = Math.ceil(lo / perPage);
    const last = Math.min(Math.floor(BOOSTER.maxDepth / perPage), Math.ceil(hi / perPage));
    const wanted = perPage === 5 ? Math.min(k, last - first + 1) : Math.min(last - first + 1, Math.ceil(k / 20));
    const chosen = new Set();
    while (chosen.size < wanted) chosen.add(randInt(first, last));
    for (const page of chosen) pages.push({ page, perPage, rarity: r.key, lo, hi });
  }
  return pages;
}

/** Range les candidats classés par rareté, en gardant ceux qui sont bien dans leur plage. */
function rankedPools(pages, results) {
  const pools = {};
  results.forEach((list, i) => {
    const p = pages[i];
    (pools[p.rarity] ||= []).push(...list.filter((c) => c.rank >= p.lo && c.rank <= p.hi));
  });
  return pools;
}

/* ---------- Pool « tout AniList » ou « tranche du classement » ---------- */

async function drawFromCatalogue(slots, pool, count) {
  const state = game.state;
  const pages = rankedPages(slots, pool);
  const randomCount = slots.filter((k) => RARITY_BY_KEY[k].random).length;
  const res = await fetchBooster({
    pages,
    rareIds: randomCount ? randomIds(BOOSTER.rareIds * count) : [],
    rareKeep: Math.min(50, BOOSTER.rareKeep * count),
    // Plusieurs listes : AniList renvoie au plus 50 personnages par liste.
    communeIds: !randomCount ? [] : count > 1 ? [randomIds(80), randomIds(80), randomIds(80)] : [randomIds(BOOSTER.communeIds)],
    withThresholds: staleThresholds()
  });
  if (res.maxId > 1000) state.maxCharId = res.maxId;
  if (res.thresholds) state.thresholds = res.thresholds;
  const th = state.thresholds || {};

  const ranked = rankedPools(pages, res.pages);
  // Personnages tirés au hasard : ceux du top 5 000 (déjà couverts par le classement) sont écartés,
  // les autres sont répartis entre Rares (assez de favoris) et Communes.
  const random = res.random.filter((c) => !th.t5000 || c.favs < th.t5000);
  const pools = {
    ...ranked,
    rare: random.filter((c) => rarityOf(c, th) === "rare"),
    commune: random.filter((c) => rarityOf(c, th) === "commune")
  };
  const everythingRanked = Object.values(ranked).flat();
  const take = taker();
  const picked = [];
  for (const key of slots) {
    const r = RARITY_BY_KEY[key];
    let c;
    if (!r.random) c = take(pools[key]) || take(everythingRanked);
    // Pas de Rare disponible : la carte devient Commune (et inversement), plutôt qu'une carte vide.
    else c = take(pools[key]) || take(pools[key === "rare" ? "commune" : "rare"]);
    // Dernier recours : n'importe quel candidat restant, pour que le pack soit toujours complet.
    c ||= take([...pools.commune, ...pools.rare, ...everythingRanked]);
    if (c) picked.push({ c, rarity: rarityOf(c, th) });
  }
  return picked;
}

/* ---------- Pool « thème » ---------- */

async function drawFromTheme(slots, theme, count) {
  const state = game.state;
  const aliases = count > 1 ? 4 : 2;
  const maxPage = theme.genres || theme.tags || theme.isAdult ? 15 : 60;
  const mediaPages = new Set();
  while (mediaPages.size < aliases) mediaPages.add(randInt(1, maxPage));
  // Une Mythique dans le pack (rare, ou garantie) : on ajoute une page du top 100 au cas où le thème n'en a pas.
  const extraPages = slots.includes("mythique") ? [{ page: randInt(1, 20), perPage: 5, rarity: "mythique", lo: 1, hi: 100 }] : [];
  const res = await fetchThemePool({ theme, mediaPages: [...mediaPages], perMedia: 3, perSide: count > 1 ? 15 : 12, extraPages, withThresholds: staleThresholds() });
  if (res.thresholds) state.thresholds = res.thresholds;
  const th = state.thresholds || {};

  const fits = (c) => !theme.gender || c.gender === theme.gender;
  const pools = Object.fromEntries(KEYS.map((k) => [k, []]));
  for (const c of res.pool.filter(fits)) pools[rarityOf(c, th)].push(c);
  const extra = rankedPools(extraPages, res.pages);
  const take = taker();
  const picked = [];
  for (const key of slots) {
    // Rareté absente du thème : on descend d'un cran (puis on remonte si vraiment rien).
    const i = KEYS.indexOf(key);
    const order = [key, ...KEYS.slice(i + 1), ...KEYS.slice(0, i).reverse()];
    let c = null;
    if (key === "mythique") c = take(pools.mythique) || take((extra.mythique || []).filter(fits));
    for (const k of order) { if (c) break; c = take(pools[k]); }
    if (c) picked.push({ c, rarity: rarityOf(c, th) });
  }
  return picked;
}

/* ---------- Tirage d'un ou plusieurs packs ---------- */

/**
 * Tire `count` packs d'un type en UNE requête. forced = rareté imposée (debug).
 * pity = { value } : compteur de garantie Mythique, mis à jour seulement si la requête réussit.
 * Renvoie [{ c, rarity }]. Ne modifie pas la collection.
 */
async function drawOnce({ pack, forced = null, count = 1, pity = null }) {
  const slots = [];
  let pityAfter = pity?.value ?? 0;
  for (let p = 0; p < count; p++) {
    const one = forced ? Array(pack.size).fill(forced) : rollPack(pack);
    // Garantie : un pack qui atteint le seuil sans Mythique en reçoit une (sa dernière carte).
    if (pity) {
      if (one.includes("mythique")) pityAfter = 0;
      else if (++pityAfter >= BOOSTER.pity) { one[one.length - 1] = "mythique"; pityAfter = 0; }
    }
    slots.push(...one);
  }
  const pool = poolOf(pack);
  const picked = pool.type === "theme" ? await drawFromTheme(slots, pool, count) : await drawFromCatalogue(slots, pool, count);
  if (pity) pity.value = pityAfter;
  return picked;
}

/** Comme drawOnce, mais coupe un gros tirage en deux si AniList trouve la requête trop lourde. */
export async function drawPacks(opts) {
  const pack = opts.pack || PACK_BY_ID[opts.packId || "mix"];
  try {
    return await drawOnce({ ...opts, pack });
  } catch (err) {
    if (opts.count > 1 && /complex/i.test(err.message)) {
      const half = Math.ceil(opts.count / 2);
      return [...await drawPacks({ ...opts, pack, count: half }), ...await drawPacks({ ...opts, pack, count: opts.count - half })];
    }
    throw err;
  }
}

/* ---------- Paiement et ouverture ---------- */

export const dailyOpened = () => game.state.dailyOpened === todayKey();

/** Le pack peut-il être ouvert ainsi ? Renvoie un message d'erreur, ou "" si c'est possible. */
export function cannotOpen({ packId = "mix", paid = false, free = false, count = 1 } = {}) {
  const state = game.state;
  const pack = PACK_BY_ID[packId];
  tickCharges(state);
  if (!pack) return "Ce pack n'existe pas.";
  if (game.busy) return "Un tirage est déjà en cours.";
  if (!packAvailable(pack, state.settings)) return "Ce pack est désactivé par tes paramètres de contenu.";
  if (free) return "";
  if (pack.oncePerDay) {
    if (count > 1) return "Le pack du jour s'ouvre une seule fois.";
    if (dailyOpened()) return "Tu as déjà ouvert le pack du jour. Reviens demain !";
  }
  if (paid) {
    if (!pack.cost.shards) return "Ce pack ne s'achète pas.";
    return state.shards < pack.cost.shards * count ? "Pas assez d'éclats." : "";
  }
  if (!pack.cost.charges) return "Ce pack s'achète avec des éclats.";
  if (state.charges >= pack.cost.charges * count) return "";
  return count > 1 ? `Il te faut ${pack.cost.charges * count} packs gratuits en réserve.` : "Pas encore de pack gratuit. Patiente un peu !";
}

/**
 * Ouvre des packs : tirage, paiement (packs gratuits ou éclats), ajout à la collection.
 * Renvoie [{ card, isNew }]. Lève une erreur (message lisible) si c'est impossible.
 */
export async function openPacks({ packId = "mix", paid = false, free = false, forced = null, count = 1 } = {}) {
  const refusal = cannotOpen({ packId, paid, free, count });
  if (refusal) throw new Error(refusal);
  const pack = PACK_BY_ID[packId];
  game.busy = true;
  emit("busy", true);
  try {
    // Le compteur de garantie n'avance que pour les vrais packs (pas les packs forcés du debug).
    const pity = forced ? null : { value: game.state.pity };
    const picked = (await drawPacks({ pack, forced, count, pity })).filter(({ c }) => isVisible(c));
    if (!picked.length) throw new Error("Ce tirage était vide à cause des filtres. Tes packs n'ont pas été utilisés.");
    const state = game.state;
    if (!free) {
      if (paid) state.shards -= pack.cost.shards * count;
      else for (let i = 0; i < pack.cost.charges * count; i++) useCharge(state);
      if (pack.oncePerDay) state.dailyOpened = todayKey();
    }
    state.stats.boosters += count;
    if (pity) state.pity = pity.value;
    return picked.map(({ c, rarity }) => addToCollection(c, rarity));
  } finally {
    game.busy = false;
    commit();
    emit("busy", false);
  }
}

export { dailyTheme };
