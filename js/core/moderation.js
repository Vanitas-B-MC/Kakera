// Modération des images des œuvres adultes, avec NSFWJS (détection d'images dans le navigateur).
//
// Seules les œuvres classées « adulte » sur AniList sont concernées : les images de personnages
// et les affiches d'albums. Les œuvres ecchi sont tout public au sens d'AniList : pas d'analyse.
//
// Chaque image est analysée une fois ; ses 5 scores sont gardés dans la sauvegarde (modScores).
// La décision est recalculée à partir des scores et des seuils (config.js → MODERATION),
// donc changer les seuils ne demande aucune nouvelle analyse.
//
// États d'une image : "ok" (affichée), "pending" (analyse en cours), "unverified" (analyse impossible pour
// l'instant, nouvel essai dans 5 minutes), "blocked" (refusée par les seuils ou masquée par le joueur).
//
// NSFWJS (~6 Mo avec TensorFlow.js et le modèle) n'est téléchargé que si une image adulte doit être analysée,
// donc jamais pour les joueurs qui gardent le filtre adulte.

import { ADULT_COVERS, MODERATION } from "./config.js";
import { game, persist, emit } from "./state.js";

const NSFWJS = "https://cdn.jsdelivr.net/npm/nsfwjs@4.4.0/dist/";
// Proxy d'images public qui ajoute l'autorisation CORS, utilisé seulement si AniList refuse la lecture des pixels.
const CORS_PROXY = (url) => `https://wsrv.nl/?url=${encodeURIComponent(url)}&w=300&output=jpg`;
const RETRY_DELAY = 5 * 60 * 1000; // après un échec de chargement, on attend avant de retenter
export const CLASSES = ["Drawing", "Hentai", "Neutral", "Porn", "Sexy"];

/* ---------- Décision ---------- */

// Seuils en cours (modifiables depuis le panneau de debug, sans être enregistrés).
export const thresholds = { ...MODERATION };

/** Scores [Drawing, Hentai, Neutral, Porn, Sexy] → true si l'image peut être affichée. */
export function allowed(scores) {
  const [, hentai, , porn, sexy] = scores;
  return hentai < thresholds.hentai && porn < thresholds.porn && sexy < thresholds.sexy;
}

function statusFor(key, url) {
  if (game.state.modBlocked[key]) return "blocked";
  const scores = game.state.modScores[key];
  if (scores) return allowed(scores) ? "ok" : "blocked";
  enqueue(key, url);
  return waitingStatus();
}

/* ---------- Statut des images ---------- */

/** Statut de l'image d'une carte. Lance l'analyse si besoin. */
export function imageStatus(card) {
  if (!card.adult) return "ok";
  return statusFor(`card:${card.id}`, card.img);
}

/** Statut de l'affiche d'un album (voir core/state.js → albums()). */
export function coverStatus(album) {
  if (!album.adult) return "ok";
  if (ADULT_COVERS.block.includes(album.id)) return "blocked";
  if (ADULT_COVERS.allow.includes(album.id)) return "ok";
  return statusFor(`cover:${album.id}`, album.cover);
}

/** Statut d'une illustration d'album ({ key, url, adult }, voir anilist.js → fetchAlbumArt). */
export function artStatus(art) {
  if (!art.adult) return "ok";
  const id = Number(art.key.split(":")[1]);
  if (art.key.startsWith("cover:") && ADULT_COVERS.block.includes(id)) return "blocked";
  if (art.key.startsWith("cover:") && ADULT_COVERS.allow.includes(id)) return "ok";
  return statusFor(art.key, art.url);
}

/** Le joueur masque lui-même une image affichée. */
export function blockCard(card) { block(`card:${card.id}`); }
export function blockCover(albumId) { block(`cover:${albumId}`); }
export function blockArt(key) { block(key); }
function block(key) {
  game.state.modBlocked[key] = 1;
  persist();
  emit("moderation");
}

/** Oublie toutes les analyses et tous les masquages (debug) : les images seront réanalysées. */
export function forgetVerdicts() {
  game.state.modScores = {};
  game.state.modBlocked = {};
  retryAt = 0;
  lastError = null;
  persist();
  emit("moderation");
}

/** Debug : change les seuils et redessine (aucune nouvelle analyse). */
export function setThresholds(next) {
  Object.assign(thresholds, next);
  emit("moderation");
}

/** Debug : toutes les analyses enregistrées, avec leur décision. */
export function analyses() {
  return Object.entries(game.state.modScores).map(([key, scores]) => ({
    key, scores, allowed: allowed(scores), manual: !!game.state.modBlocked[key]
  }));
}

/* ---------- File d'analyse ---------- */

const waitingStatus = () => (Date.now() < retryAt ? "unverified" : "pending");

const queue = new Map(); // clé → url
let worker = null;
let retryAt = 0;
let lastError = null;
let imageRoute = null; // "direct" ou "proxy" : la méthode qui a marché, pour ne pas retenter l'autre à chaque image

/** Infos pour le panneau de debug. */
export function moderationInfo() {
  return { queued: queue.size, retryIn: Math.max(0, retryAt - Date.now()), lastError, imageRoute, modelLoaded: !!modelReady };
}

function enqueue(key, url) {
  if (!url || queue.has(key) || Date.now() < retryAt) return;
  queue.set(key, url);
  worker ||= run().finally(() => { worker = null; });
}

async function run() {
  for (const [key, url] of queue) {
    queue.delete(key);
    try {
      game.state.modScores[key] = await analyse(url);
      persist();
      emit("moderation");
    } catch (err) {
      // Analyse impossible (réseau, CORS…) : rien n'est enregistré, l'image reste floutée, on réessaiera plus tard.
      lastError = { message: err.message, at: Date.now() };
      console.warn("[modération] analyse impossible :", err.message);
      queue.clear();
      retryAt = Date.now() + RETRY_DELAY;
      emit("moderation");
      return;
    }
  }
}

/* ---------- NSFWJS ---------- */

let modelPromise = null;
let modelReady = null;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = src;
    el.crossOrigin = "anonymous";
    el.onload = resolve;
    el.onerror = () => reject(new Error(`Échec du chargement : ${src}`));
    document.head.append(el);
  });
}

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error("Délai dépassé")), ms))]);
}

function getModel() {
  modelPromise ||= withTimeout((async () => {
    await loadScript(`${NSFWJS}models/mobilenet_v2/model.min.js`);
    await loadScript(`${NSFWJS}models/mobilenet_v2/group1-shard1of1.min.js`);
    await loadScript(`${NSFWJS}browser/nsfwjs.min.js`);
    if (!window.nsfwjs?.load) throw new Error("NSFWJS chargé mais introuvable (window.nsfwjs)");
    modelReady = await window.nsfwjs.load("MobileNetV2");
    return modelReady;
  })(), 90000).catch((err) => { modelPromise = null; throw new Error(`Modèle NSFWJS : ${err.message}`); });
  return modelPromise;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous"; // indispensable pour analyser les pixels
    img.referrerPolicy = "no-referrer";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("refusée"));
    img.src = src;
  });
}

/** Vérifie que les pixels sont lisibles (sinon le navigateur bloque l'analyse : « canvas tainted »). */
function assertReadable(img) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 2;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, 2, 2);
  ctx.getImageData(0, 0, 1, 1);
}

/**
 * Charge l'image en mode CORS. Deux essais :
 *  1. directement sur AniList, avec un paramètre en plus : sinon Chrome réutilise la copie déjà affichée
 *     (chargée sans CORS) et refuse la lecture ;
 *  2. via un proxy d'images qui ajoute l'autorisation CORS.
 */
async function loadReadableImage(url) {
  const routes = imageRoute === "proxy" ? ["proxy"] : ["direct", "proxy"];
  const errors = [];
  for (const route of routes) {
    const src = route === "direct" ? `${url}${url.includes("?") ? "&" : "?"}cors=1` : CORS_PROXY(url);
    try {
      const img = await withTimeout(loadImage(src), 20000);
      assertReadable(img);
      imageRoute = route;
      return img;
    } catch (err) {
      errors.push(`${route === "direct" ? "AniList" : "proxy"} : ${err.message}`);
    }
  }
  throw new Error(`Image illisible (${errors.join(" · ")})`);
}

/** Debug : teste chaque étape sur une image et renvoie le détail. */
export async function diagnose(url) {
  const steps = [];
  try { await getModel(); steps.push("✔ modèle NSFWJS chargé"); } catch (err) { steps.push(`✘ ${err.message}`); return steps; }
  try {
    const img = await loadReadableImage(url);
    steps.push(`✔ image lisible (${imageRoute === "direct" ? "directement sur AniList" : "via le proxy"})`);
    const p = Object.fromEntries((await modelReady.classify(img, 5)).map((x) => [x.className, x.probability]));
    const scores = CLASSES.map((k) => p[k] || 0);
    steps.push(`✔ analyse : ${CLASSES.map((k, i) => `${k} ${Math.round(scores[i] * 1000) / 10} %`).join(", ")}`);
    steps.push(allowed(scores) ? "→ image affichée avec les seuils actuels" : "→ image floutée avec les seuils actuels");
  } catch (err) { steps.push(`✘ ${err.message}`); }
  return steps;
}

/** Analyse une image : renvoie ses 5 scores [Drawing, Hentai, Neutral, Porn, Sexy], arrondis. */
async function analyse(url) {
  const model = await getModel();
  const img = await loadReadableImage(url);
  const p = Object.fromEntries((await model.classify(img, 5)).map((x) => [x.className, x.probability]));
  const scores = CLASSES.map((k) => Math.round((p[k] || 0) * 1000) / 1000);
  console.info("[modération]", url, Object.fromEntries(CLASSES.map((k, i) => [k, scores[i]])), allowed(scores) ? "→ affichée" : "→ floutée");
  return scores;
}
