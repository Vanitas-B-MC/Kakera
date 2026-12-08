// Écran « Packs », façon Kyara : onglets Gratuits / Du jour / Boutique, grille de packs,
// et panneau du pack sélectionné (chances, garanties, boutons d'ouverture, minuteurs).
import { BOOSTER, GAME } from "../core/config.js";
import { PACKS, PACK_BY_ID, packChances, packAvailable, dailyTheme } from "../core/catalog.js";
import { game } from "../core/state.js";
import { openPacks, cannotOpen, dailyOpened } from "../core/packs.js";
import { tickCharges } from "../core/store.js";
import { RARITIES } from "../core/config.js";
import { $, h, toast, pct, fmt } from "./dom.js";
import { showReveal } from "./reveal.js";

const TABS = [["free", "Gratuits"], ["daily", "Du jour"], ["shop", "Boutique"]];
const ui = { tab: "free", selected: { free: "mix", daily: "daily", shop: "prestige" } };

export async function open(opts) {
  const refusal = cannotOpen(opts);
  if (refusal) return toast(refusal);
  try {
    showReveal(await openPacks(opts));
  } catch (err) {
    toast(err.message, "error");
  }
}

function formatDelay(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((x) => String(x).padStart(2, "0")).join(":");
}

function untilMidnight() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return next - now;
}

/** Texte des minuteurs (rafraîchi chaque seconde par main.js). */
export function chargeText() {
  const pack = selectedPack();
  if (pack.oncePerDay && dailyOpened()) return `De retour dans ${formatDelay(untilMidnight())}`;
  const { charges, chargeAt } = game.state;
  if (charges >= BOOSTER.maxCharges) return "Réserve pleine : ouvre un pack !";
  return `Prochain gratuit dans ${formatDelay(chargeAt - Date.now())}`;
}

const visiblePacks = (group) => PACKS.filter((p) => p.group === group && packAvailable(p, game.state.settings));

function selectedPack() {
  const list = visiblePacks(ui.tab);
  return list.find((p) => p.id === ui.selected[ui.tab]) || list[0] || PACK_BY_ID.mix;
}

function priceLabel(pack) {
  if (pack.oncePerDay) return dailyOpened() ? "Revient demain" : "1 pack gratuit · 1×/jour";
  if (pack.cost.charges) return `1 pack gratuit · ou ${pack.cost.shards} ◆`;
  return `${fmt.format(pack.cost.shards)} ◆`;
}

function packVisual(pack, selected) {
  const shown = pack.oncePerDay ? { ...pack, name: `${pack.name}`, sub: dailyTheme().name } : pack;
  return h("button", {
    class: `pk${selected ? " is-selected" : ""}${pack.oncePerDay && dailyOpened() ? " is-used" : ""}`,
    type: "button",
    style: `--pc:${pack.color || "#facc15"}`,
    "aria-pressed": String(selected),
    onclick: () => { ui.selected[ui.tab] = pack.id; renderPacks(); }
  },
    h("span", { class: "pk-body" },
      h("span", { class: "pk-brand" }, `✦ ${GAME.name.toUpperCase()}`),
      pack.oncePerDay && h("span", { class: "pk-ribbon" }, dailyTheme().name),
      h("span", { class: "pk-seal" }, pack.kanji),
      h("span", { class: "pk-name" }, shown.name),
      h("span", { class: "pk-desc" }, pack.oncePerDay ? `Thème : ${dailyTheme().name}` : pack.desc),
      h("span", { class: "pk-size" }, `${pack.size} cartes`)),
    h("span", { class: "pk-price mono" }, priceLabel(pack)));
}

function panel(pack) {
  const state = game.state;
  const busy = game.busy;
  const multi = BOOSTER.multi;
  const chances = packChances(pack);
  const shown = RARITIES.filter((r) => r.key !== "commune").reverse();
  const maxChance = Math.max(...shown.map((r) => chances[r.key] || 0), 0.0001);

  const tiles = [
    h("div", { class: "pp-tile" }, h("b", {}, String(pack.size)), h("span", {}, "cartes par pack")),
    pack.guarantee && h("div", { class: "pp-tile" }, h("b", { class: "pp-epic" }, "Épique"), h("span", {}, "ou mieux, garantie")),
    h("div", { class: "pp-tile" }, h("b", { class: "pp-myth" }, String(BOOSTER.pity - state.pity)), h("span", {}, "avant Mythique sûre")),
    pack.oncePerDay && h("div", { class: "pp-tile" }, h("b", { class: "pp-theme" }, dailyTheme().name), h("span", {}, "thème du jour")),
    pack.cost.charges && h("div", { class: "pp-tile pp-wide" },
      h("div", { class: "pips", title: `${state.charges} pack(s) gratuit(s) en réserve` },
        Array.from({ length: BOOSTER.maxCharges }, (_, i) => h("span", { class: `pip${i < state.charges ? " on" : ""}`, "aria-hidden": "true" }))),
      h("span", {}, `${state.charges} / ${BOOSTER.maxCharges} packs gratuits en réserve`))
  ];

  const bars = h("div", { class: "pp-chances" },
    h("p", { class: "pp-caption" }, "Chance par pack"),
    shown.map((r) => h("div", { class: `pp-row r-${r.key}` },
      h("span", { class: "pp-name" }, r.label),
      h("span", { class: "pp-bar" }, h("span", { style: `--w:${chances[r.key] ? Math.max(1.5, (chances[r.key] / maxChance) * 100) : 0}%` })),
      h("span", { class: "pp-pct mono" }, pct(chances[r.key] || 0)))));

  const buttons = [];
  if (pack.oncePerDay) {
    const used = dailyOpened();
    buttons.push(h("button", { class: "btn pp-open pp-wide-btn", type: "button", disabled: busy || used || state.charges < 1, onclick: () => open({ packId: pack.id }) },
      used ? "Déjà ouvert" : "Ouvrir", !used && h("span", { class: "pp-cost" }, "1 gratuit")));
  } else if (pack.cost.charges) {
    buttons.push(
      h("button", { class: "btn pp-open", type: "button", disabled: busy || state.charges < 1, onclick: () => open({ packId: pack.id }) },
        busy ? "Ouverture…" : "Ouvrir", h("span", { class: "pp-cost" }, "gratuit")),
      h("button", { class: "btn pp-open pp-open-10", type: "button", disabled: busy || state.charges < multi, onclick: () => open({ packId: pack.id, count: multi }),
        title: `${multi * pack.size} cartes, une seule requête` }, `Ouvrir ×${multi}`, h("span", { class: "pp-cost" }, `${multi} gratuits`)),
      h("div", { class: "pp-buy" },
        h("button", { class: "btn", type: "button", disabled: busy || state.shards < pack.cost.shards, onclick: () => open({ packId: pack.id, paid: true }) },
          `Acheter ×1 · ${pack.cost.shards} ◆`),
        h("button", { class: "btn", type: "button", disabled: busy || state.shards < pack.cost.shards * multi, onclick: () => open({ packId: pack.id, paid: true, count: multi }) },
          `Acheter ×${multi} · ${fmt.format(pack.cost.shards * multi)} ◆`)));
  } else {
    buttons.push(
      h("button", { class: "btn pp-open pp-shop", type: "button", disabled: busy || state.shards < pack.cost.shards, onclick: () => open({ packId: pack.id, paid: true }) },
        busy ? "Ouverture…" : "Ouvrir", h("span", { class: "pp-cost" }, `${fmt.format(pack.cost.shards)} ◆`)),
      h("button", { class: "btn pp-open pp-shop pp-open-10", type: "button", disabled: busy || state.shards < pack.cost.shards * multi, onclick: () => open({ packId: pack.id, paid: true, count: multi }) },
        `×${multi}`, h("span", { class: "pp-cost" }, `${fmt.format(pack.cost.shards * multi)} ◆`)));
  }

  return h("aside", { class: "pp-panel", style: `--pc:${pack.color || "#facc15"}` },
    h("div", { class: "pp-head" }, h("span", { class: "pp-seal", "aria-hidden": "true" }, pack.kanji),
      h("div", {}, h("h2", {}, pack.name), h("p", { class: "muted small" }, pack.oncePerDay ? `Un thème par jour · aujourd'hui : ${dailyTheme().name}` : pack.desc))),
    h("div", { class: "pp-tiles" }, tiles),
    bars,
    h("div", { class: "pp-buttons" }, buttons),
    h("p", { class: "pp-wallet mono" }, "Tes éclats : ", h("b", {}, fmt.format(state.shards)), " ", h("span", { class: "money" }, "◆"),
      h("span", { class: "muted" }, " · gagne-en en vendant, en recyclant et dans l'Expédition")),
    h("p", { class: "timer mono", id: "timer" }, chargeText()),
    h("p", { class: "muted small" }, "Raccourcis : Entrée ouvre le pack sélectionné · Maj + Entrée ×10"));
}

export function renderPacks() {
  tickCharges(game.state);
  const pack = selectedPack();
  const list = visiblePacks(ui.tab);
  $("#booster-panel").replaceChildren(
    h("div", { class: "pk-side" },
      h("div", { class: "pk-head" },
        h("div", { class: "seg seg-small pk-tabs", role: "group", "aria-label": "Catégories de packs" },
          TABS.map(([id, label]) => h("button", { type: "button", "aria-pressed": String(ui.tab === id), onclick: () => { ui.tab = id; renderPacks(); } }, label)))),
      h("div", { class: "pk-grid" }, list.map((p) => packVisual(p, p.id === pack.id)))),
    panel(pack));
}

/** Entrée / Maj + Entrée sur l'écran des packs : ouvre le pack sélectionné. */
export function bindPackKeys() {
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || $("#view-booster").hidden || document.querySelector(".overlay, .rv")) return;
    if (e.target.closest?.("input, textarea, select, button, a, .dbg")) return;
    e.preventDefault();
    const pack = selectedPack();
    const count = e.shiftKey && !pack.oncePerDay ? BOOSTER.multi : 1;
    open({ packId: pack.id, count, paid: !pack.cost.charges });
  });
}
