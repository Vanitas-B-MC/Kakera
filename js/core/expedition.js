// Expédition : une route de chapitres (une œuvre par chapitre), 10 cases par chapitre, boss aux cases 5 et 10.
// L'équipe (jusqu'à 5 de tes cartes, dans un budget de 20 points) gagne de l'expérience ; chaque case gagnée rapporte des éclats ◆.
// Cinq cases gagnées par jour au maximum. Aucun accès à la page.
import { fetchChapter } from "./anilist.js";
import { todayKey } from "./catalog.js";
import { makeFighter, playerLevel, newBattle, XP_PER_LEVEL, MAX_BONUS_LEVEL } from "./battle.js";
import { game, isVisible, commit } from "./state.js";

// Œuvres des chapitres (identifiants AniList des séries animées).
export const CHAPTERS = [
  { mediaId: 21, name: "ONE PIECE" },
  { mediaId: 20, name: "Naruto" },
  { mediaId: 269, name: "Bleach" },
  { mediaId: 11061, name: "Hunter x Hunter" },
  { mediaId: 5114, name: "Fullmetal Alchemist: Brotherhood" },
  { mediaId: 16498, name: "L'Attaque des Titans" },
  { mediaId: 21459, name: "My Hero Academia" },
  { mediaId: 101922, name: "Demon Slayer" },
  { mediaId: 113415, name: "Jujutsu Kaisen" },
  { mediaId: 1535, name: "Death Note" }
];
export const CASES_PER_CHAPTER = 10;
export const DAILY_CASES = 5;
export const TEAM_SIZE = 5;
export const TEAM_BUDGET = 20;
// Plafond de niveau des ennemis : sans lui, la route finit par dépasser les cartes (au mieux 32 niveaux).
export const ENEMY_MAX_LEVEL = 21; // + 1 pour les boss
// Coût d'une carte dans le budget d'équipe, selon sa rareté (comme Kyara : C 1, R 3, E 5, L 8, M 12).
export const TEAM_COST = { commune: 1, rare: 3, epique: 5, legendaire: 8, mythique: 12 };
export const teamCost = (cards) => cards.reduce((sum, c) => sum + (TEAM_COST[c.rarity] || 1), 0);
export const isBossCase = (step) => step === 4 || step === 9;

/* ---------- État ---------- */

const exp = () => game.state.expedition;

/** Remet le compteur du jour à zéro si on a changé de jour. */
function rollDay() {
  const e = exp();
  if (e.day !== todayKey()) { e.day = todayKey(); e.today = 0; }
  return e;
}

export function expeditionInfo() {
  const e = rollDay();
  const chapter = CHAPTERS[e.chapter % CHAPTERS.length];
  return {
    chapterIndex: e.chapter,
    chapter,
    loop: Math.floor(e.chapter / CHAPTERS.length), // tours complets de la route (les ennemis montent jusqu'à leur plafond)
    step: e.step,
    today: e.today,
    left: Math.max(0, DAILY_CASES - e.today),
    earned: e.earned,
    team: e.team.map((id) => game.state.cards[id]).filter((c) => c && isVisible(c))
  };
}

/** Enregistre l'équipe si elle respecte la taille et le budget ; renvoie un message d'erreur ou "". */
export function setTeam(ids) {
  const cards = ids.map((id) => game.state.cards[id]).filter(Boolean);
  if (cards.length > TEAM_SIZE) return `${TEAM_SIZE} cartes au maximum.`;
  if (teamCost(cards) > TEAM_BUDGET) return `Budget dépassé : ${teamCost(cards)} / ${TEAM_BUDGET} points.`;
  exp().team = cards.map((c) => c.id);
  commit();
  return "";
}

export const cardXp = (id) => game.state.xp[id] || 0;
export const cardLevel = (c) => playerLevel(c, cardXp(c.id));

/* ---------- Préparation d'une case ---------- */

const chapterCache = new Map(); // œuvre → { title, banner, characters } (session)

export async function loadChapter(index) {
  const ch = CHAPTERS[index % CHAPTERS.length];
  if (!chapterCache.has(ch.mediaId)) chapterCache.set(ch.mediaId, await fetchChapter(ch.mediaId));
  return chapterCache.get(ch.mediaId);
}

export function enemyLevel(chapter, step, boss) {
  const base = Math.min(ENEMY_MAX_LEVEL, Math.round(chapter * 2.5 + step * 0.35));
  return Math.max(1, base + (boss ? 1 : 0));
}

/** Petit hasard déterministe : la même case donne toujours les mêmes ennemis. */
function seeded(seed) {
  let x = seed >>> 0 || 1;
  return () => ((x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

/** Ennemis d'une case : 3 vagues normalement, un boss (les persos les plus aimés de l'œuvre) aux cases 5 et 10. */
export function foesFor(chapterData, chapterIndex, step) {
  const chars = chapterData.characters.filter((c) => c.img && isVisible(c));
  if (!chars.length) return [];
  if (isBossCase(step)) {
    const boss = chars[step === 9 ? 0 : Math.min(1, chars.length - 1)];
    return [makeFighter(boss, enemyLevel(chapterIndex, step, true), { boss: true })];
  }
  const rand = seeded(chapterIndex * 100 + step + 7);
  const pool = chars.slice(Math.min(3, chars.length - 1));
  const picked = new Set();
  while (picked.size < Math.min(3, pool.length)) picked.add(pool[Math.floor(rand() * pool.length)]);
  return [...picked].map((c) => makeFighter(c, enemyLevel(chapterIndex, step, false)));
}

/** Vérifie qu'on peut jouer ; renvoie un message d'erreur ou "". */
export function cannotPlay() {
  const info = expeditionInfo();
  if (!info.team.length) return "Choisis au moins une carte pour ton équipe.";
  if (teamCost(info.team) > TEAM_BUDGET) return `Ton équipe dépasse le budget (${teamCost(info.team)} / ${TEAM_BUDGET} points).`;
  if (info.left <= 0) return `Tu as joué tes ${DAILY_CASES} cases du jour. Reviens demain !`;
  return "";
}

/** Prépare le combat de la case actuelle. */
export async function startCase() {
  const refusal = cannotPlay();
  if (refusal) throw new Error(refusal);
  const info = expeditionInfo();
  const data = await loadChapter(info.chapterIndex);
  const foes = foesFor(data, info.chapterIndex, info.step);
  if (!foes.length) throw new Error("Impossible de préparer cette case (aucun ennemi trouvé).");
  const team = info.team.map((c) => makeFighter(c, cardLevel(c)));
  return newBattle(team, foes);
}

/* ---------- Fin d'une case ---------- */

export function rewardFor(chapter, step) {
  return 8 + chapter * 4 + step * 2 + (isBossCase(step) ? 25 : 0);
}

/**
 * Applique le résultat : en cas de victoire, éclats, expérience et case suivante (et une case du jour en moins).
 * En cas de défaite, un peu d'expérience, et la case reste à refaire (sans coûter de case du jour).
 * Renvoie { win, shards, xp: [{ card, gained, levelUp }], chapterDone }.
 */
export function finishCase(battle) {
  const e = rollDay();
  const win = battle.over === "win";
  const boss = isBossCase(e.step);
  const shards = win ? rewardFor(e.chapter, e.step) + (e.step === CASES_PER_CHAPTER - 1 ? 100 : 0) : 0;
  const xpGain = win ? (boss ? 80 : 40) : 10;
  const xp = battle.team.map((f) => {
    const card = game.state.cards[f.id];
    if (!card) return null;
    const before = cardLevel(card);
    const cap = MAX_BONUS_LEVEL * XP_PER_LEVEL;
    game.state.xp[f.id] = Math.min(cap, cardXp(f.id) + xpGain);
    return { card, gained: xpGain, levelUp: cardLevel(card) > before };
  }).filter(Boolean);
  let chapterDone = false;
  if (win) {
    game.state.shards += shards;
    e.earned += shards;
    e.today++;
    e.step++;
    if (e.step >= CASES_PER_CHAPTER) { e.step = 0; e.chapter++; chapterDone = true; }
  }
  commit();
  return { win, shards, xp, chapterDone };
}

/** Debug : rend les cases du jour. */
export function resetDailyCases() {
  rollDay().today = 0;
  commit();
}
