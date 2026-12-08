// Accès à l'API GraphQL publique d'AniList (https://docs.anilist.co).
// Usage non commercial. Limite : 90 requêtes/minute (30 en mode dégradé). On en fait une par action du joueur,
// et un limiteur local attend tout seul si on approche de la limite (utile en debug quand on enchaîne les packs).
import { RATE } from "./config.js";

const ENDPOINT = "https://graphql.anilist.co";

export class ApiError extends Error {
  constructor(message, { status = 0, retryAfter = 0 } = {}) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

/* ---------- Limiteur de requêtes ---------- */

const stamps = [];          // instants des requêtes de la dernière minute
let limit = RATE.perMinute; // ajusté avec l'en-tête X-RateLimit-Limit d'AniList
let blockedUntil = 0;       // après une réponse 429
let onWait = () => {};

/** Fonction appelée quand une requête doit patienter : onWait(millisecondes). */
export function setRateListener(fn) { onWait = fn; }

export function rateInfo() {
  const now = Date.now();
  while (stamps.length && now - stamps[0] > 60000) stamps.shift();
  return { used: stamps.length, limit, blockedFor: Math.max(0, blockedUntil - now) };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForSlot() {
  for (;;) {
    const now = Date.now();
    while (stamps.length && now - stamps[0] > 60000) stamps.shift();
    const wait = Math.max(blockedUntil - now, stamps.length >= limit ? stamps[0] + 60000 - now + 50 : 0);
    if (wait <= 0) break;
    onWait(wait);
    await sleep(Math.min(wait, 1000));
  }
  stamps.push(Date.now());
}

async function query(gql, variables = {}) {
  await waitForSlot();
  let response;
  try {
    response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query: gql, variables })
    });
  } catch {
    throw new ApiError("Impossible de joindre AniList. Vérifie ta connexion.");
  }
  const announced = Number(response.headers.get("X-RateLimit-Limit"));
  if (announced > RATE.margin) limit = Math.min(announced - RATE.margin, 85);
  if (response.status === 429) {
    const retryAfter = Number(response.headers.get("Retry-After")) || 60;
    blockedUntil = Date.now() + retryAfter * 1000;
    throw new ApiError(`Limite de requêtes AniList atteinte : nouvel essai possible dans ${retryAfter} s.`, { status: 429, retryAfter });
  }
  let json = null;
  try { json = await response.json(); } catch { /* réponse vide */ }
  if (!response.ok || !json || json.errors?.length) {
    const detail = json?.errors?.[0]?.message;
    throw new ApiError(detail ? `AniList : ${detail}` : `AniList ne répond pas (${response.status}).`, { status: response.status });
  }
  return json.data;
}

/* ---------- Requêtes ---------- */

const CHARACTER_FIELDS = `
fragment C on Character {
  id
  gender
  name { full native }
  image { large }
  favourites
  media(sort: [POPULARITY_DESC], perPage: 3) {
    nodes { id type isAdult genres title { romaji english } coverImage { medium } }
  }
}`;

// Favoris du 100e, du 500e et du 5 000e personnage : servent à classer les personnages tirés au hasard.
const THRESHOLD_PARTS = [
  "t100: Page(page: 20, perPage: 5) { characters(sort: [FAVOURITES_DESC]) { favourites } }",
  "t500: Page(page: 100, perPage: 5) { characters(sort: [FAVOURITES_DESC]) { favourites } }",
  "t5000: Page(page: 1000, perPage: 5) { characters(sort: [FAVOURITES_DESC]) { favourites } }"
];
function readThresholds(data) {
  const last = (k) => data[k]?.characters?.at(-1)?.favourites || 0;
  const t = { t100: last("t100"), t500: last("t500"), t5000: last("t5000") };
  return t.t100 && t.t500 && t.t5000 ? { ...t, at: Date.now() } : null;
}

/**
 * Un pack = une seule requête GraphQL avec des alias :
 *  - s0, s1… : une page du classement des favoris (Épique à Mythique) ;
 *  - r : parmi des identifiants tirés au hasard, les plus mis en favoris (candidats Rares) ;
 *  - q0, q1… : d'autres identifiants au hasard, gardés tels quels (candidats Communes) ;
 *  - m : le plus grand identifiant actuel, pour couvrir tout le catalogue la fois suivante ;
 *  - t100, t500, t5000 : les seuils du classement, seulement s'ils ne sont pas en cache.
 * Renvoie { pages: [[persos]…], random: [persos], maxId, thresholds }.
 */
export async function fetchBooster({ pages, rareIds = [], rareKeep = 15, communeIds = [], withThresholds = false }) {
  const vars = [
    rareIds.length && "$ids: [Int]",
    ...communeIds.map((_, i) => `$c${i}: [Int]`),
    ...pages.map((_, i) => `$p${i}: Int`)
  ].filter(Boolean).join(", ");
  // pages : [{ page, perPage }] (perPage 5 pour un emplacement isolé, 50 pour plusieurs de la même rareté)
  const parts = pages.map((p, i) =>
    `s${i}: Page(page: $p${i}, perPage: ${p.perPage}) { characters(sort: [FAVOURITES_DESC]) { ...C } }`);
  if (rareIds.length) parts.push(`r: Page(perPage: ${rareKeep}) { characters(id_in: $ids, sort: [FAVOURITES_DESC]) { ...C } }`);
  communeIds.forEach((_, i) => parts.push(`q${i}: Page(perPage: 50) { characters(id_in: $c${i}) { ...C } }`));
  parts.push("m: Page(perPage: 1) { characters(sort: [ID_DESC]) { id } }");
  if (withThresholds) parts.push(...THRESHOLD_PARTS);
  const usesFragment = pages.length > 0 || rareIds.length > 0 || communeIds.length > 0;
  const gql = `query${vars ? ` (${vars})` : ""} {\n${parts.join("\n")}\n}\n${usesFragment ? CHARACTER_FIELDS : ""}`;
  const variables = {
    ...(rareIds.length ? { ids: rareIds } : {}),
    ...Object.fromEntries(communeIds.map((ids, i) => [`c${i}`, ids])),
    ...Object.fromEntries(pages.map((p, i) => [`p${i}`, p.page]))
  };
  const data = await query(gql, variables);
  const random = [data.r, ...communeIds.map((_, i) => data[`q${i}`])].flatMap((p) => p?.characters || []);
  return {
    pages: pages.map((p, i) => (data[`s${i}`]?.characters || []).map((c, j) => normalize(c, (p.page - 1) * p.perPage + j + 1))),
    random: [...new Map(random.map((c) => [c.id, c])).values()].map((c) => normalize(c, 0)),
    maxId: data.m?.characters?.[0]?.id || 0,
    thresholds: withThresholds ? readThresholds(data) : null
  };
}

/**
 * Pack à thème, en une requête : quelques œuvres populaires du thème (pages au hasard), et pour chacune
 * ses personnages les plus aimés (candidats Rares et mieux) et les moins aimés (candidats Communes).
 * extraPages : pages du classement des favoris en plus (ex. la Mythique garantie), comme dans fetchBooster.
 */
export async function fetchThemePool({ theme, mediaPages, perMedia = 3, perSide = 12, extraPages = [], withThresholds = false }) {
  const filters = ["sort: [POPULARITY_DESC]"];
  if (theme.genres?.length) filters.push(`genre_in: ${JSON.stringify(theme.genres)}`);
  if (theme.tags?.length) filters.push(`tag_in: ${JSON.stringify(theme.tags)}`);
  filters.push(`isAdult: ${theme.isAdult ? "true" : "false"}`);
  const parts = mediaPages.map((page, i) => `w${i}: Page(page: ${Number(page)}, perPage: ${perMedia}) {
    media(${filters.join(", ")}) {
      hi: characters(sort: [FAVOURITES_DESC], perPage: ${perSide}) { nodes { ...C } }
      lo: characters(sort: [FAVOURITES], perPage: ${perSide}) { nodes { ...C } }
    }
  }`);
  extraPages.forEach((p, i) => parts.push(`s${i}: Page(page: ${Number(p.page)}, perPage: ${p.perPage}) { characters(sort: [FAVOURITES_DESC]) { ...C } }`));
  if (withThresholds) parts.push(...THRESHOLD_PARTS);
  const data = await query(`query {\n${parts.join("\n")}\n}\n${CHARACTER_FIELDS}`);
  const seen = new Map();
  for (let i = 0; i < mediaPages.length; i++) {
    for (const m of data[`w${i}`]?.media || []) {
      for (const c of [...(m.hi?.nodes || []), ...(m.lo?.nodes || [])]) if (!seen.has(c.id)) seen.set(c.id, c);
    }
  }
  return {
    pool: [...seen.values()].map((c) => normalize(c, 0)),
    pages: extraPages.map((p, i) => (data[`s${i}`]?.characters || []).map((c, j) => normalize(c, (p.page - 1) * p.perPage + j + 1))),
    thresholds: withThresholds ? readThresholds(data) : null
  };
}

export async function fetchThresholds() {
  return readThresholds(await query(`query {\n${THRESHOLD_PARTS.join("\n")}\n}`));
}

/** Recherche par nom (panneau de debug). */
export async function searchCharacters(search) {
  const data = await query(`query ($q: String) {
    Page(perPage: 12) { characters(search: $q, sort: [SEARCH_MATCH]) { ...C } }
  }\n${CHARACTER_FIELDS}`, { q: search });
  return (data.Page?.characters || []).map((c) => normalize(c, 0));
}

/** Personnages précis par identifiant (panneau de debug). */
export async function fetchCharactersById(ids) {
  const data = await query(`query ($ids: [Int]) {
    Page(perPage: 50) { characters(id_in: $ids, sort: [FAVOURITES_DESC]) { ...C } }
  }\n${CHARACTER_FIELDS}`, { ids });
  return (data.Page?.characters || []).map((c) => normalize(c, 0));
}

/** Le personnage d'un rang précis du classement des favoris (fiche d'une carte manquante). */
export async function fetchCharacterByRank(rank) {
  const data = await query(`query ($p: Int) {
    Page(page: $p, perPage: 1) { characters(sort: [FAVOURITES_DESC]) { ...C } }
  }\n${CHARACTER_FIELDS}`, { p: rank });
  const c = data.Page?.characters?.[0];
  return c ? normalize(c, rank) : null;
}

/** Chapitre de l'Expédition : titre, bannière et les 25 personnages les plus aimés de l'œuvre. */
export async function fetchChapter(mediaId) {
  const data = await query(`query ($id: Int) {
    Media(id: $id) {
      title { romaji english } bannerImage coverImage { large }
      characters(sort: [FAVOURITES_DESC], perPage: 25) { nodes { ...C } }
    }
  }\n${CHARACTER_FIELDS}`, { id: mediaId });
  const m = data.Media;
  return {
    title: m?.title?.english || m?.title?.romaji || "",
    banner: m?.bannerImage || "",
    cover: m?.coverImage?.large || "",
    characters: (m?.characters?.nodes || []).map((c) => normalize(c, 0))
  };
}

/** Les personnages les plus aimés d'une œuvre (« Autres persos de … »). */
export async function fetchSeriesCharacters(mediaId, perPage = 12) {
  const data = await query(`query ($id: Int) {
    Media(id: $id) { characters(sort: [FAVOURITES_DESC], perPage: ${perPage}) { nodes { ...C } } }
  }\n${CHARACTER_FIELDS}`, { id: mediaId });
  return (data.Media?.characters?.nodes || []).map((c) => normalize(c, 0));
}

function normalize(c, rank) {
  const nodes = c.media?.nodes || [];
  const main = nodes[0];
  const img = c.image?.large || "";
  // Carte +18 dès qu'une des œuvres du personnage est classée adulte, pas seulement la plus populaire.
  const adult = nodes.some((m) => m.isAdult);
  return {
    id: c.id,
    name: c.name?.full || "???",
    native: c.name?.native || "",
    img: /\/default\.(jpg|png)$/.test(img) ? "" : img,
    favs: c.favourites || 0,
    rank,
    series: main ? (main.title?.english || main.title?.romaji || "Sans titre") : "",
    seriesId: main?.id || 0,
    seriesType: main?.type || "",
    // Pour une œuvre adulte, l'affiche n'est montrée qu'après vérification (voir albumCover dans app.js).
    seriesCover: main?.coverImage?.medium || "",
    seriesAdult: !!main?.isAdult,
    adult,
    gender: c.gender || "",
    ecchi: nodes.some((m) => (m.genres || []).includes("Ecchi"))
  };
}

export async function fetchCharacterDetails(id) {
  const data = await query(`query ($id: Int) {
    Character(id: $id) {
      description age gender siteUrl
      name { alternative }
      dateOfBirth { day month }
    }
  }`, { id });
  return data.Character;
}

/** Nombre de personnages de plusieurs œuvres en une seule requête (25 au maximum). */
export async function fetchSeriesTotals(ids) {
  const list = ids.slice(0, 25);
  if (!list.length) return {};
  const parts = list.map((id) => `a${id}: Media(id: ${Number(id)}) { characters(perPage: 1) { pageInfo { total } } }`);
  const data = await query(`query {\n${parts.join("\n")}\n}`);
  return Object.fromEntries(list.map((id) => [id, data[`a${id}`]?.characters?.pageInfo?.total || 0]));
}

/**
 * Illustrations d'une œuvre et de ses œuvres liées (une requête) :
 * couverture et bannière de l'œuvre, puis celles de chaque œuvre liée (version alternative, autre,
 * personnages en commun, suite…). Renvoie [{ key, url, big, title, mediaId, adult, group, kind }].
 */
export async function fetchAlbumArt(id) {
  const data = await query(`query ($id: Int) {
    Media(id: $id) {
      id isAdult title { romaji english }
      coverImage { large extraLarge } bannerImage
      relations {
        edges {
          relationType(version: 2)
          node { id type format isAdult title { romaji english } coverImage { large extraLarge } bannerImage }
        }
      }
    }
  }`, { id });
  const m = data.Media;
  if (!m) return [];
  const title = (x) => x.title?.english || x.title?.romaji || "Sans titre";
  const art = [];
  const push = (media, group) => {
    if (media.coverImage?.large) art.push({ key: `cover:${media.id}`, url: media.coverImage.large, big: media.coverImage.extraLarge || media.coverImage.large, title: title(media), mediaId: media.id, adult: !!media.isAdult, group, kind: "cover" });
    if (media.bannerImage) art.push({ key: `banner:${media.id}`, url: media.bannerImage, big: media.bannerImage, title: title(media), mediaId: media.id, adult: !!media.isAdult, group, kind: "banner" });
  };
  push(m, "SELF");
  const seen = new Set([m.id]);
  for (const edge of m.relations?.edges || []) {
    const node = edge.node;
    if (!node || seen.has(node.id)) continue;
    seen.add(node.id);
    push(node, edge.relationType || "OTHER");
  }
  return art;
}

export async function fetchSeriesTotal(id) {
  const data = await query(`query ($id: Int) {
    Media(id: $id) { siteUrl characters(perPage: 1) { pageInfo { total } } }
  }`, { id });
  return { total: data.Media?.characters?.pageInfo?.total || 0, url: data.Media?.siteUrl || "" };
}
