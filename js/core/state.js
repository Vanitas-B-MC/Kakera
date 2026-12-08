// État du jeu et règles de la collection. Aucun accès à la page ici : l'interface s'abonne aux changements.
import { RARITY_BY_KEY, RARITY_ORDER, CATALOGUE_SIZE, rarityOf } from "./config.js";
import { load, save, fresh, sanitize } from "./store.js";

export const game = {
  state: load(),
  busy: false // un tirage est en cours
};

/* ---------- Événements ---------- */

const listeners = {};
export function on(event, fn) { (listeners[event] ||= new Set()).add(fn); }
export function emit(event, data) { for (const fn of listeners[event] || []) fn(data); }

/** Enregistre la partie. Émet « saveError » si le navigateur refuse. */
export function persist() {
  if (!save(game.state)) emit("saveError");
}

/** Enregistre puis prévient l'interface que tout doit être redessiné. */
export function commit() {
  persist();
  emit("change");
}

export function replaceState(next) {
  game.state = next ? sanitize(next) : fresh();
  commit();
}

export function reloadFromStorage() {
  game.state = load();
  emit("change");
}

/* ---------- Collection ---------- */

const s = () => game.state;

export const isVisible = (c) => !(s().settings.hideAdult && c.adult) && !(s().settings.hideEcchi && c.ecchi);
export const ownedCards = () => Object.values(s().cards);
export const visibleCards = () => ownedCards().filter(isVisible);
export const currentRarityOf = (c) => rarityOf(c, s().thresholds || {});

/** Raison pour laquelle une carte ne peut pas être obtenue avec les réglages actuels, ou "" si elle peut l'être. */
export function blockedBySettings(c) {
  if (s().settings.hideAdult && c.adult) return "Carte +18 : active les œuvres adultes dans les paramètres (réglages avancés).";
  if (s().settings.hideEcchi && c.ecchi) return "Carte ecchi : désactive « Masquer les œuvres ecchi » dans les paramètres.";
  return "";
}

/**
 * Ajoute un personnage à la collection (pack ou debug). Renvoie { card, isNew }.
 * Une carte +18 (ou ecchi masquée) est refusée tant que le paramètre correspondant ne l'autorise pas.
 */
export function addToCollection(c, rarity = currentRarityOf(c)) {
  const refusal = blockedBySettings(c);
  if (refusal) throw new Error(refusal);
  const state = s();
  const owned = state.cards[c.id];
  state.stats.pulled++;
  if (owned) {
    owned.count++;
    // On rafraîchit les infos, mais la rareté reste celle du premier tirage.
    if (c.img && c.img !== owned.img) delete state.modScores[`card:${c.id}`]; // nouvelle image : nouvelle analyse
    Object.assign(owned, { img: c.img || owned.img, favs: c.favs, series: c.series || owned.series, seriesCover: c.seriesCover || owned.seriesCover });
    return { card: owned, isNew: false };
  }
  const card = { ...c, rarity, count: 1, first: Date.now() };
  state.cards[c.id] = card;
  return { card, isNew: true };
}

export const duplicateValue = (cards = visibleCards()) =>
  cards.reduce((sum, c) => sum + (c.count - 1) * RARITY_BY_KEY[c.rarity].shards, 0);

/** Transforme les doubles visibles en éclats. Renvoie le gain. */
export function recycleDuplicates() {
  const cards = visibleCards();
  const gain = duplicateValue(cards);
  for (const c of cards) c.count = 1;
  s().shards += gain;
  commit();
  return gain;
}

/** Vend un exemplaire d'une carte contre des éclats. Renvoie le gain. */
export function sellCard(id) {
  const state = s();
  const card = state.cards[id];
  if (!card) return 0;
  const gain = RARITY_BY_KEY[card.rarity].shards;
  if (card.count > 1) card.count--;
  else delete state.cards[id];
  state.shards += gain;
  commit();
  return gain;
}

/** Choisit l'illustration d'un album (null = revenir à la couverture de l'œuvre). */
export function setAlbumArt(albumId, art) {
  if (art) s().albumArt[albumId] = { key: art.key, url: art.url, big: art.big, adult: !!art.adult };
  else delete s().albumArt[albumId];
  commit();
}

/* ---------- Profil ---------- */

/** Modifie le profil (nom, bio, avatar, bannière…) et enregistre. */
export function updateProfile(patch) {
  Object.assign(s().profile, patch);
  commit();
}

/** Titre affiché à côté du pseudo, selon la collection. */
export function profileTitle() {
  const n = visibleCards().length;
  if (n >= 2000) return "Légende vivante";
  if (n >= 500) return "Ultra collectionneur";
  if (n >= 100) return "Grand collectionneur";
  if (n >= 25) return "Collectionneur";
  return "Nouveau venu";
}

export const cardValue = (c) => RARITY_BY_KEY[c.rarity].shards;

/** Chiffres de l'en-tête de la collection. */
export function collectionStats() {
  const cards = visibleCards();
  const numbered = cards.filter((c) => c.rank && c.rank <= CATALOGUE_SIZE).length;
  return {
    unique: cards.length,
    numbered,
    completion: numbered / CATALOGUE_SIZE,
    duplicates: cards.reduce((sum, c) => sum + c.count - 1, 0)
  };
}

export const SORTS = {
  number: (a, b) => (a.rank || Infinity) - (b.rank || Infinity) || b.favs - a.favs,
  rarity: (a, b) => RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity] || (a.rank || Infinity) - (b.rank || Infinity) || b.favs - a.favs,
  recent: (a, b) => b.first - a.first,
  name: (a, b) => a.name.localeCompare(b.name, "fr"),
  count: (a, b) => b.count - a.count || RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity]
};

/** Regroupe les cartes visibles par œuvre (albums). */
export function albums() {
  const groups = new Map();
  for (const c of visibleCards()) {
    if (!c.seriesId) continue;
    if (!groups.has(c.seriesId)) groups.set(c.seriesId, { id: c.seriesId, title: c.series, cover: "", adult: false, type: c.seriesType, cards: [] });
    const g = groups.get(c.seriesId);
    g.cards.push(c);
    if (!g.cover && c.seriesCover) g.cover = c.seriesCover;
    if (c.seriesAdult) g.adult = true; // l'album est adulte si son œuvre l'est
  }
  for (const g of groups.values()) {
    g.cards.sort(SORTS.rarity);
    g.best = g.cards[0].rarity;
    g.total = s().seriesTotals[g.id] || 0;
    g.art = s().albumArt[g.id] || null; // illustration préférée du joueur
    g.complete = g.total > 0 && g.cards.length >= g.total;
    g.progress = g.total ? Math.min(1, g.cards.length / g.total) : 0;
  }
  return [...groups.values()].sort((a, b) => b.cards.length - a.cards.length || a.title.localeCompare(b.title, "fr"));
}
