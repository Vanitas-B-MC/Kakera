// Point d'entrée : relie le fond (js/core) à la forme (js/ui).
import { GAME } from "./core/config.js";
import { setRateListener, rateInfo, searchCharacters, fetchCharactersById, fetchThresholds } from "./core/anilist.js";
import { tickCharges } from "./core/store.js";
import { game, on, persist, commit, reloadFromStorage, visibleCards, addToCollection, currentRarityOf, blockedBySettings } from "./core/state.js";
import { rollRarity, drawPacks } from "./core/packs.js";
import { forgetVerdicts, moderationInfo, diagnose, thresholds as modThresholds, setThresholds as setModThresholds, analyses, CLASSES } from "./core/moderation.js";
import { $, h, toast, fmt } from "./ui/dom.js";
import { renderPacks, chargeText, open, bindPackKeys } from "./ui/packs-view.js";
import { toggleMute, isMuted } from "./ui/sound.js";
import { bindCollection, renderCollection, setMode, getMode } from "./ui/collection.js";
import { setImageTest, isImageTest } from "./ui/cards.js";
import { bindSettings, syncSettings } from "./ui/settings.js";
import { renderProfile } from "./ui/profile.js";
import { renderExpedition } from "./ui/expedition.js";
import { resetDailyCases } from "./core/expedition.js";

/* ---------- Rendu ---------- */

function renderHeader() {
  $("#shards").textContent = fmt.format(game.state.shards);
  $("#owned").textContent = fmt.format(visibleCards().length);
  $("#mute").textContent = isMuted() ? "🔇" : "🔊";
  $("#mute").setAttribute("aria-pressed", String(isMuted()));
}

function renderAll() {
  renderHeader();
  renderPacks();
  renderCollection();
  renderProfile();
  renderExpedition();
}

let rerenderTimer = 0;
function renderCardsSoon() { // après une analyse d'image : on regroupe les redessins
  clearTimeout(rerenderTimer);
  rerenderTimer = setTimeout(() => { renderCollection(); renderProfile(); }, 250);
}

on("change", renderAll);
on("busy", renderPacks);
on("moderation", renderCardsSoon);
on("saveError", () => toast("Sauvegarde impossible (stockage du navigateur plein ou bloqué).", "error"));

let lastWaitToast = 0;
setRateListener((ms) => {
  if (Date.now() - lastWaitToast < 15000) return;
  lastWaitToast = Date.now();
  toast(`Limite de requêtes AniList : pause de ${Math.ceil(ms / 1000)} s, ça repart tout seul.`);
});

/* ---------- Navigation ---------- */

const VIEWS = ["booster", "collection", "expedition", "profil", "parametres"];

function showView() {
  let id = location.hash.slice(1);
  if (id === "albums" || id === "collection") {
    if (getMode() !== (id === "albums" ? "albums" : "cards")) setMode(id === "albums" ? "albums" : "cards");
    id = "collection";
  }
  const view = VIEWS.includes(id) ? id : "booster";
  for (const v of VIEWS) $(`#view-${v}`).hidden = v !== view;
  document.querySelectorAll(".tab").forEach((t) => t.setAttribute("aria-current", String(t.dataset.view === view)));
  // Sur téléphone, la barre des onglets défile : on ramène l'onglet actif dans la vue.
  document.querySelector('.tab[aria-current="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/* ---------- Debug (local uniquement) ---------- */

// Taper « debug » (hors d'un champ de texte) ouvre ou ferme le panneau.
// Sur le site publié, le module n'est même pas chargé.
function bindDebug() {
  if (!["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) return;
  const api = {
    get state() { return game.state; },
    h, toast, rateInfo, rollRarity, forgetVerdicts, moderationInfo, diagnose,
    modThresholds, setModThresholds, analyses, CLASSES,
    save: commit,
    openPack: (forced, count = 1, packId = "mix") => open({ packId, forced, free: true, count }),
    drawPacks: (forced, count = 1, packId = "mix") => drawPacks({ packId, forced, count }),
    grant: (c, rarity) => addToCollection(c, rarity),
    blockedBySettings,
    rarityOf: currentRarityOf,
    setThresholds: (t) => { if (t) game.state.thresholds = t; },
    search: searchCharacters,
    byId: fetchCharactersById,
    fetchThresholds,
    resetDailyCases,
    get imageTest() { return isImageTest(); },
    setImageTest: (on) => { setImageTest(on); renderAll(); }
  };
  let typed = "";
  window.addEventListener("keydown", async (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
    if (e.target.closest?.("input, textarea, select, [contenteditable]")) return;
    typed = (typed + e.key.toLowerCase()).slice(-5);
    if (typed !== "debug") return;
    typed = "";
    (await import("./ui/debug.js")).toggle(api);
  });
}

/* ---------- Démarrage ---------- */

document.title = `${GAME.name} · cartes de personnages d'anime`;
document.querySelectorAll("[data-game-name]").forEach((el) => { el.textContent = GAME.name; });
$("#portfolio-link").href = GAME.portfolio;
tickCharges(game.state);
persist();

bindCollection();
bindSettings();
bindDebug();
window.addEventListener("hashchange", showView);
showView();
bindPackKeys();
$("#mute").addEventListener("click", toggleMute);
renderAll();

// Compte à rebours, et synchronisation si le jeu est ouvert dans un autre onglet.
setInterval(() => {
  const before = game.state.charges;
  if (tickCharges(game.state)) persist();
  if (game.state.charges !== before) renderAll();
  else { const t = $("#timer"); if (t) t.textContent = chargeText(); }
}, 1000);
window.addEventListener("storage", (e) => {
  if (e.key !== GAME.saveKey || game.busy) return;
  reloadFromStorage();
  syncSettings();
});
