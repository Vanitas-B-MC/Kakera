// Écran « Collection » : en-tête de stats, recherche, pastilles de rareté, tri, recyclage,
// et bascule Cartes / Albums. En mode Cartes, les cartes manquantes du top 5 000 apparaissent en pointillés.
import { RARITIES, RARITY_BY_KEY, CATALOGUE_SIZE, rarityOf } from "../core/config.js";
import { game, ownedCards, isVisible, duplicateValue, recycleDuplicates, sellCard, cardValue, collectionStats, SORTS } from "../core/state.js";
import { $, h, fmt, toast, confirmBox } from "./dom.js";
import { cardEl } from "./cards.js";
import { openDetails } from "./details.js";
import { openLocked } from "./locked.js";
import { renderAlbums, albumFilters } from "./albums.js";

const PAGE = 120; // cartes affichées par tranche (le catalogue complet fait 5 000 cases)
const ui = { q: "", rarity: "all", sort: "number", missing: true, mode: "cards", limit: PAGE };

export const getMode = () => ui.mode;
export function setMode(mode) {
  ui.mode = mode === "albums" ? "albums" : "cards";
  ui.limit = PAGE;
  renderCollection();
}

export function bindCollection() {
  $("#search").addEventListener("input", (e) => { ui.q = e.target.value; ui.limit = PAGE; renderCollection(); });
  $("#sort").addEventListener("change", (e) => { ui.sort = e.target.value; ui.limit = PAGE; renderCollection(); });
  $("#show-missing").addEventListener("change", (e) => { ui.missing = e.target.checked; ui.limit = PAGE; renderCollection(); });
  $("#recycle").addEventListener("click", recycle);
  $("#more").addEventListener("click", () => { ui.limit += PAGE; renderCollection(); });

  const chips = $("#rarity-chips");
  const chip = (key, label, letter) => h("button", {
    class: `rchip${key === "all" ? " rchip-all" : ` r-${key}`}`, type: "button", "data-rarity": key, title: label,
    "aria-pressed": String(key === ui.rarity),
    onclick: () => { ui.rarity = key; ui.limit = PAGE; renderCollection(); }
  }, h("span", { class: "rchip-dot", "aria-hidden": "true" }, letter), key === "all" && h("span", {}, label), key !== "all" && h("span", { class: "sr-only" }, label));
  chips.append(chip("all", "Toutes", ""), ...[...RARITIES].reverse().map((r) => chip(r.key, r.label, r.letter)));

  document.querySelectorAll(".seg [data-mode]").forEach((b) => b.addEventListener("click", () => {
    location.hash = b.dataset.mode === "albums" ? "#albums" : "#collection";
  }));
  document.querySelectorAll("[data-show]").forEach((b) => b.addEventListener("click", () => { albumFilters.show = b.dataset.show; renderCollection(); }));
  document.querySelectorAll("[data-asort]").forEach((b) => b.addEventListener("click", () => { albumFilters.sort = b.dataset.asort; renderCollection(); }));
}

function renderStats() {
  const st = collectionStats();
  $("#coll-stats").replaceChildren(
    h("div", { class: "stat-box" }, h("dd", {}, fmt.format(st.unique), h("span", { class: "stat-of" }, ` · ${fmt.format(st.numbered)}/${fmt.format(CATALOGUE_SIZE)}`)), h("dt", {}, "Cartes uniques · top 5 000")),
    h("div", { class: "stat-box stat-accent" }, h("dd", {}, `${(st.completion * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`),
      h("dt", {}, "Complétion"), h("span", { class: "stat-bar", style: `--p:${st.completion * 100}%` })),
    h("div", { class: "stat-box" }, h("dd", {}, fmt.format(st.duplicates)), h("dt", {}, "Doublons")));

  const gain = duplicateValue();
  $("#recycle").disabled = gain === 0;
  $("#recycle").title = gain ? `Recycler les doubles : +${fmt.format(gain)} éclats` : "Aucun double à recycler";
  const badge = $("#recycle-count");
  badge.hidden = !st.duplicates;
  badge.textContent = st.duplicates > 99 ? "99+" : String(st.duplicates);
}

function syncControls() {
  const view = $("#view-collection");
  view.dataset.mode = ui.mode;
  document.querySelectorAll(".seg [data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === ui.mode)));
  document.querySelectorAll("#rarity-chips [data-rarity]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.rarity === ui.rarity)));
  document.querySelectorAll("[data-show]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.show === albumFilters.show)));
  document.querySelectorAll("[data-asort]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.asort === albumFilters.sort)));
}

const pad = (n) => String(n).padStart(4, "0");

function ghost(rank) {
  const key = rarityOf({ rank });
  return h("button", { class: `card ghost r-${key}`, type: "button", "aria-label": `Carte n° ${rank} manquante : voir sa fiche`, onclick: () => openLocked({ rank }) },
    h("span", { class: "ghost-q", "aria-hidden": "true" }, "?"),
    h("span", { class: "ghost-num" }, `#${pad(rank)}`),
    h("span", { class: "ghost-rarity" }, RARITY_BY_KEY[key].label));
}

function cell(c) {
  return h("div", { class: "card-cell" },
    cardEl(c, { onClick: () => openDetails(c) }),
    h("div", { class: "card-actions" },
      h("span", { class: "card-value", title: "Valeur à la vente" }, `≈ ${fmt.format(cardValue(c))} ◆`),
      h("button", { class: "sell-btn", type: "button", onclick: () => sell(c) }, "Vendre")));
}

async function sell(c) {
  if (c.count === 1) {
    const ok = await confirmBox({
      title: `Vendre ${c.name} ?`,
      text: `C'est ton seul exemplaire : la carte quittera ta collection contre ${cardValue(c)} éclat(s).`,
      confirm: "Vendre",
      danger: true
    });
    if (!ok) return;
  }
  toast(`${c.name} vendu : +${sellCard(c.id)} éclat(s).`);
}

function renderCards() {
  const q = ui.q.trim().toLowerCase();
  const all = ownedCards();
  const visible = all.filter(isVisible);
  const owned = visible.filter((c) =>
    (ui.rarity === "all" || c.rarity === ui.rarity) &&
    (!q || c.name.toLowerCase().includes(q) || c.native.includes(q) || c.series.toLowerCase().includes(q)));

  // Catalogue : cases numérotées du top 5 000, seulement sans recherche et en tri par numéro.
  const catalogue = ui.missing && !q && ui.sort === "number";
  let items;
  if (catalogue) {
    const byRank = new Map(owned.filter((c) => c.rank && c.rank <= CATALOGUE_SIZE).map((c) => [c.rank, c]));
    const ranks = [];
    for (let rank = 1; rank <= CATALOGUE_SIZE; rank++) {
      if (ui.rarity === "all" || rarityOf({ rank }) === ui.rarity) ranks.push(rank);
    }
    const extra = owned.filter((c) => !c.rank || c.rank > CATALOGUE_SIZE).sort(SORTS.rarity);
    items = [...ranks.map((rank) => byRank.get(rank) || rank), ...extra];
    $("#coll-count").textContent = `${fmt.format(items.length)} cartes · ${fmt.format(byRank.size)} du top 5 000 possédées · ${fmt.format(extra.length)} hors classement`;
  } else {
    items = owned.sort(SORTS[ui.sort]);
    $("#coll-count").textContent = `${fmt.format(items.length)} carte(s)`;
  }

  const grid = $("#collection-grid");
  const shown = items.slice(0, ui.limit);
  if (!shown.length) grid.replaceChildren(h("p", { class: "empty" }, all.length ? "Aucune carte ne correspond à ta recherche." : "Ta collection est vide. Ouvre ton premier pack !"));
  else grid.replaceChildren(...shown.map((it) => (typeof it === "number" ? ghost(it) : cell(it))));
  $("#more").hidden = items.length <= ui.limit;
  $("#more").textContent = `Afficher plus (${fmt.format(items.length - ui.limit)} restantes)`;

  const hidden = all.length - visible.length;
  $("#hidden-note").textContent = hidden ? `${hidden} carte(s) masquée(s) par tes filtres de contenu.` : "";
}

export function renderCollection() {
  renderStats();
  syncControls();
  if (ui.mode === "albums") {
    $("#more").hidden = true;
    $("#hidden-note").textContent = "";
    renderAlbums(ui.q);
  } else {
    renderCards();
  }
}

async function recycle() {
  const gain = duplicateValue();
  if (!gain) return;
  const ok = await confirmBox({
    title: "Recycler les doubles",
    text: `Chaque carte garde un exemplaire. Les autres sont transformés en ${fmt.format(gain)} éclats.`,
    confirm: "Recycler"
  });
  if (ok) toast(`+${fmt.format(recycleDuplicates())} éclats !`);
}
