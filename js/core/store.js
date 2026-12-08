// Sauvegarde locale (localStorage) et recharge des packs gratuits. On ne garde que les cartes possédées par le joueur.
import { GAME, BOOSTER, RARITY_BY_KEY } from "./config.js";

const str = (v, max = 300) => (typeof v === "string" ? v.slice(0, max) : "");
const int = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
};
const url = (v) => (typeof v === "string" && /^https:\/\/[^\s"'<>]+$/.test(v) ? v.slice(0, 400) : "");

export function fresh() {
  return {
    v: 1,
    cards: {},
    shards: 0,
    charges: BOOSTER.maxCharges,
    chargeAt: 0,
    seriesTotals: {},
    modScores: {},   // "card:123" / "cover:456" → [Drawing, Hentai, Neutral, Porn, Sexy] (analyses NSFWJS)
    modBlocked: {},  // images masquées à la main par le joueur
    albumArt: {},    // œuvre → illustration choisie { key, url, big, adult }
    profile: { name: "", bio: "", avatar: 0, banner: null, since: Date.now(), showcases: [{ title: "Mes favoris", layout: "vedette", cards: [] }] },
    maxCharId: BOOSTER.defaultMaxId,
    thresholds: null, // favoris du 100e, 500e et 5 000e personnage du classement (relus chaque jour) // œuvre adulte → 1 affiche vérifiée sans risque, 0 masquée
    stats: { boosters: 0, pulled: 0 },
    pity: 0,         // packs ouverts depuis la dernière Mythique
    dailyOpened: "", // jour (AAAA-MM-JJ) où le pack du jour a été ouvert
    expedition: { chapter: 0, step: 0, day: "", today: 0, earned: 0, team: [] },
    xp: {},          // carte → expérience gagnée dans l'Expédition
    settings: { hideAdult: true, hideEcchi: false, hideSpoilers: true, mute: false }
  };
}

function sanitizeCard(c) {
  if (!c || typeof c !== "object") return null;
  const id = int(c.id, 1);
  if (!id) return null;
  return {
    id,
    name: str(c.name, 120) || "???",
    native: str(c.native, 120),
    img: url(c.img),
    favs: int(c.favs),
    rank: int(c.rank), // 0 = hors du top 5 000
    series: str(c.series, 200),
    seriesId: int(c.seriesId),
    seriesType: str(c.seriesType, 10),
    seriesCover: url(c.seriesCover),
    adult: !!c.adult,
    // Anciennes sauvegardes : « adult » ne regardait que l'œuvre principale, c'était donc l'œuvre de l'album.
    gender: str(c.gender, 20),
    seriesAdult: typeof c.seriesAdult === "boolean" ? c.seriesAdult : !!c.adult,
    ecchi: !!c.ecchi,
    rarity: RARITY_BY_KEY[c.rarity] ? c.rarity : "commune",
    count: int(c.count, 1, 9999),
    first: int(c.first)
  };
}

export function sanitize(raw) {
  const base = fresh();
  if (!raw || typeof raw !== "object") return base;
  for (const c of Object.values(raw.cards || {})) {
    const card = sanitizeCard(c);
    if (card) base.cards[card.id] = card;
  }
  base.shards = int(raw.shards, 0, 1e9);
  base.charges = int(raw.charges ?? BOOSTER.maxCharges, 0, BOOSTER.maxCharges);
  base.chargeAt = int(raw.chargeAt);
  for (const [k, v] of Object.entries(raw.seriesTotals || {})) {
    if (int(k)) base.seriesTotals[int(k)] = int(v, 0, 100000);
  }
  const modKey = (k) => /^(card|cover|banner):\d{1,9}$/.test(k);
  for (const [k, v] of Object.entries(raw.albumArt || {})) {
    if (int(k) && v && modKey(v.key) && url(v.url)) base.albumArt[int(k)] = { key: v.key, url: url(v.url), big: url(v.big) || url(v.url), adult: !!v.adult };
  }
  for (const [k, v] of Object.entries(raw.modScores || {})) {
    if (modKey(k) && Array.isArray(v) && v.length === 5 && v.every((x) => typeof x === "number" && x >= 0 && x <= 1)) base.modScores[k] = v;
  }
  for (const k of Object.keys(raw.modBlocked || {})) if (modKey(k)) base.modBlocked[k] = 1;
  const t = raw.thresholds;
  if (t && int(t.t100) && int(t.t500) && int(t.t5000)) base.thresholds = { t100: int(t.t100), t500: int(t.t500), t5000: int(t.t5000), at: int(t.at) };
  base.maxCharId = int(raw.maxCharId, 1000, 10000000) || BOOSTER.defaultMaxId;
  base.stats.boosters = int(raw.stats?.boosters);
  base.stats.pulled = int(raw.stats?.pulled);
  const s = raw.settings || {};
  base.settings.hideAdult = s.hideAdult !== false;
  base.settings.hideEcchi = s.hideEcchi === true;
  base.settings.hideSpoilers = s.hideSpoilers !== false;
  base.settings.mute = s.mute === true;
  base.pity = int(raw.pity, 0, BOOSTER.pity);
  const pr = raw.profile || {};
  base.profile.name = str(pr.name, 24);
  base.profile.bio = str(pr.bio, 500);
  base.profile.avatar = int(pr.avatar);
  base.profile.since = int(pr.since) || Date.now();
  const b = pr.banner;
  base.profile.banner = b && /^(cover|banner):\d{1,9}$/.test(b.key) && url(b.url) ? { key: b.key, url: url(b.url), big: url(b.big) || url(b.url), adult: !!b.adult, albumId: int(b.albumId) } : null;
  if (Array.isArray(pr.showcases)) {
    base.profile.showcases = pr.showcases.slice(0, 4).map((sc) => ({
      title: str(sc?.title, 40) || "Vitrine",
      layout: /^[a-z]{3,12}$/.test(sc?.layout) ? sc.layout : "vedette",
      cards: (Array.isArray(sc?.cards) ? sc.cards : []).map((x) => int(x)).filter(Boolean).slice(0, 12)
    }));
  }
  const ex = raw.expedition || {};
  base.expedition = {
    chapter: int(ex.chapter, 0, 9999),
    step: int(ex.step, 0, 9),
    day: /^\d{4}-\d{2}-\d{2}$/.test(ex.day) ? ex.day : "",
    today: int(ex.today, 0, 99),
    earned: int(ex.earned, 0, 1e9),
    team: (Array.isArray(ex.team) ? ex.team : []).map((x) => int(x)).filter(Boolean).slice(0, 5)
  };
  for (const [k, v] of Object.entries(raw.xp || {})) if (int(k)) base.xp[int(k)] = int(v, 0, 100000);
  base.dailyOpened = /^\d{4}-\d{2}-\d{2}$/.test(raw.dailyOpened) ? raw.dailyOpened : "";
  return base;
}

export function load() {
  try {
    let raw = localStorage.getItem(GAME.saveKey);
    // Ancien nom du jeu : on reprend la sauvegarde sous la nouvelle clé (l'ancienne reste en secours).
    for (const key of GAME.legacySaveKeys || []) {
      if (raw) break;
      raw = localStorage.getItem(key);
      if (raw) localStorage.setItem(GAME.saveKey, raw);
    }
    return sanitize(JSON.parse(raw));
  } catch { return fresh(); }
}

export function save(state) {
  try { localStorage.setItem(GAME.saveKey, JSON.stringify(state)); return true; } catch { return false; }
}

/** Met à jour les boosters gratuits accumulés. Renvoie true si quelque chose a changé. */
export function tickCharges(state, now = Date.now()) {
  let changed = false;
  if (state.charges >= BOOSTER.maxCharges) {
    if (state.chargeAt) { state.chargeAt = 0; changed = true; }
    return changed;
  }
  if (!state.chargeAt) { state.chargeAt = now + BOOSTER.cooldownMs; return true; }
  while (state.charges < BOOSTER.maxCharges && now >= state.chargeAt) {
    state.charges++;
    state.chargeAt += BOOSTER.cooldownMs;
    changed = true;
  }
  if (state.charges >= BOOSTER.maxCharges) state.chargeAt = 0;
  return changed;
}

export function useCharge(state, now = Date.now()) {
  tickCharges(state, now);
  if (state.charges <= 0) return false;
  if (state.charges >= BOOSTER.maxCharges) state.chargeAt = now + BOOSTER.cooldownMs;
  state.charges--;
  return true;
}
