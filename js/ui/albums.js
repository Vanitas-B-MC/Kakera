// Albums (une page par œuvre), affichés dans la Collection en mode « Albums ».
import { RARITIES } from "../core/config.js";
import { fetchSeriesTotal, fetchSeriesTotals, fetchAlbumArt } from "../core/anilist.js";
import { game, albums, persist, emit, setAlbumArt } from "../core/state.js";
import { coverStatus, artStatus, blockArt } from "../core/moderation.js";
import { $, h, fmt, modal, toast } from "./dom.js";
import { cardEl, picture, isImageTest, testLabel } from "./cards.js";
import { openDetails } from "./details.js";

export const albumFilters = { show: "all", sort: "cards" };

const SORTERS = {
  cards: (a, b) => b.cards.length - a.cards.length || a.title.localeCompare(b.title, "fr"),
  progress: (a, b) => b.progress - a.progress || b.cards.length - a.cards.length,
  name: (a, b) => a.title.localeCompare(b.title, "fr")
};

/**
 * Image de présentation d'un album : l'illustration choisie par le joueur, sinon l'affiche de l'œuvre.
 * Pour une œuvre adulte, l'image n'est montrée qu'une fois validée par la modération ;
 * avant, une vignette générée (initiales et couleurs) la remplace.
 */
export function albumThumb(g, cls = "album-thumb") {
  const art = g.art || (g.cover ? { key: `cover:${g.id}`, url: g.cover, adult: g.adult } : null);
  const status = !art ? "none" : g.art ? artStatus(art) : coverStatus(g);
  if (status === "ok") return picture(art.url, "ok", { cls: `${cls}${art.key.startsWith("banner:") ? " is-banner" : ""}`, moderated: art.adult, shortTest: true });
  return tile(g.title, cls, status, g.adult);
}

function tile(title, cls, status, adult) {
  let hash = 0;
  for (const ch of title) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  const initials = title.replace(/[^\p{L}\p{N} ]/gu, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
  return h("div", { class: `${cls} album-tile`, style: `--hue:${hash}`, title: status === "none" ? "" : "Illustration en attente de vérification" },
    h("span", {}, initials),
    isImageTest() && adult && status !== "none" && testLabel(status, true));
}

/* ---------- Illustrations d'un album ---------- */

const GROUPS = {
  SELF: "Cette œuvre",
  ALTERNATIVE: "Versions alternatives",
  OTHER: "Autres",
  CHARACTER: "Personnages en commun",
  PARENT: "Œuvre principale",
  SOURCE: "Œuvre source",
  ADAPTATION: "Adaptations",
  PREQUEL: "Préquelles",
  SEQUEL: "Suites",
  SIDE_STORY: "Histoires parallèles",
  SPIN_OFF: "Spin-offs",
  SUMMARY: "Résumés",
  COMPILATION: "Compilations",
  CONTAINS: "Contient"
};
const artCache = new Map(); // œuvre → illustrations (session)

/** Affiche une illustration en grand. */
export function showLarge(art, { onChoose } = {}) {
  const status = artStatus(art);
  const body = h("figure", { class: `lightbox${art.kind === "banner" ? " is-banner" : ""}` },
    picture(art.big || art.url, status, { cls: "lightbox-pic", lazy: false, moderated: art.adult }),
    h("figcaption", { class: "muted" }, `${art.title} · ${art.kind === "banner" ? "bannière" : "couverture"}`));
  modal({
    title: art.title,
    wide: true,
    className: "modal-lightbox",
    body,
    actions: [
      art.adult && status === "ok" && { label: "Masquer cette image", onClick: () => { blockArt(art.key); toast("Image masquée."); } },
      onChoose && status === "ok" && { label: "Choisir pour l'album", kind: "primary", onClick: onChoose }
    ].filter(Boolean)
  });
}

function gallery(g, onChange) {
  const box = h("div", { class: "gallery" }, h("p", { class: "muted small" }, "Chargement des illustrations…"));
  const render = (art) => {
    const chosen = g.art?.key || `cover:${g.id}`;
    const groups = new Map();
    for (const a of art) (groups.get(a.group) || groups.set(a.group, []).get(a.group)).push(a);
    box.replaceChildren(...[...groups].map(([group, list]) => h("section", { class: "gallery-group" },
      h("h3", {}, GROUPS[group] || group.charAt(0) + group.slice(1).toLowerCase().replace(/_/g, " ")),
      h("div", { class: "gallery-row" }, list.map((a) => {
        const status = artStatus(a);
        const choose = () => {
          setAlbumArt(g.id, a.key === `cover:${g.id}` ? null : a);
          g.art = a.key === `cover:${g.id}` ? null : a;
          render(art);
          onChange();
          toast("Illustration de l'album changée.");
        };
        return h("div", { class: `gallery-item${a.key === chosen ? " is-chosen" : ""}${a.kind === "banner" ? " is-banner" : ""}` },
          h("button", { class: "gallery-pic", type: "button", title: "Voir en grand", onclick: () => showLarge(a, { onChoose: choose }) },
            picture(a.url, status, { cls: "gallery-img", moderated: a.adult, shortTest: true })),
          h("span", { class: "gallery-title" }, a.kind === "banner" ? `${a.title} · bannière` : a.title),
          a.key === chosen
            ? h("span", { class: "gallery-chosen" }, "★ Illustration de l'album")
            : h("button", { class: "sell-btn", type: "button", disabled: status !== "ok", onclick: choose }, "Choisir"));
      })))));
  };
  (async () => {
    try {
      if (!artCache.has(g.id)) artCache.set(g.id, await fetchAlbumArt(g.id));
      const art = artCache.get(g.id);
      if (!art.length) box.replaceChildren(h("p", { class: "muted small" }, "Aucune illustration sur AniList pour cette œuvre."));
      else render(art);
    } catch (err) {
      box.replaceChildren(h("p", { class: "muted small" }, err.message));
    }
  })();
  return box;
}

// Totaux des albums : lus par lots de 25 œuvres en une requête, au plus une fois toutes les 20 s.
let lastTotalsFetch = 0;
async function fetchMissingTotals(list) {
  const missing = list.filter((g) => !g.total).map((g) => g.id);
  if (!missing.length || Date.now() - lastTotalsFetch < 20000) return;
  lastTotalsFetch = Date.now();
  try {
    const totals = await fetchSeriesTotals(missing);
    Object.assign(game.state.seriesTotals, Object.fromEntries(Object.entries(totals).filter(([, n]) => n > 0)));
    persist();
    emit("change");
  } catch { /* les totaux sont un bonus */ }
}

export function renderAlbums(query = "") {
  const q = query.trim().toLowerCase();
  const all = albums();
  let list = all.filter((g) => !q || g.title.toLowerCase().includes(q) || g.cards.some((c) => c.name.toLowerCase().includes(q)));
  if (albumFilters.show === "done") list = list.filter((g) => g.complete);
  if (albumFilters.show === "todo") list = list.filter((g) => !g.complete);
  list.sort(SORTERS[albumFilters.sort]);
  $("#coll-count").textContent = `${fmt.format(list.length)} album(s)`;

  const grid = $("#albums-grid");
  if (!list.length) {
    grid.replaceChildren(h("p", { class: "empty" }, all.length ? "Aucun album ne correspond." : "Tes albums apparaîtront ici, une page par œuvre."));
    return;
  }
  grid.replaceChildren(...list.map((g) => {
    const counts = [...RARITIES].reverse().map((r) => [r, g.cards.filter((c) => c.rarity === r.key).length]).filter(([, n]) => n);
    return h("button", { class: "arow", type: "button", onclick: () => openAlbum(g) },
      albumThumb(g),
      h("div", { class: "arow-text" },
        h("span", { class: "arow-title" }, g.title),
        h("span", { class: "arow-progress mono" }, g.total
          ? `${g.cards.length}/${g.total} · ${Math.round(g.progress * 100)} %`
          : `${g.cards.length} carte(s)`),
        h("span", { class: "arow-rarities mono" }, counts.map(([r, n]) => h("span", { class: `r-${r.key}` }, `${r.letter} ${n}`)))),
      g.complete && h("span", { class: "arow-done" }, "Complet"));
  }));
  fetchMissingTotals(list.slice(0, 25));
}

async function openAlbum(g) {
  const progress = h("p", { class: "muted" }, g.total ? `${g.cards.length} / ${g.total} personnages` : `${g.cards.length} carte(s) obtenue(s)`);
  const grid = h("div", { class: "kgrid" }, g.cards.map((c) => cardEl(c, { onClick: () => openDetails(c) })));
  const heroSlot = h("div", { class: "album-hero-slot" });
  const drawHero = () => {
    const art = g.art || (g.cover ? { key: `cover:${g.id}`, url: g.cover, big: g.cover, title: g.title, adult: g.adult, kind: "cover" } : null);
    const hero = albumThumb(g, "album-hero");
    heroSlot.replaceChildren(art
      ? h("button", { class: "album-hero-btn", type: "button", title: "Voir en grand", onclick: () => showLarge({ title: g.title, kind: "cover", ...art }) }, hero, h("span", { class: "zoom-hint" }, "⤢"))
      : hero);
  };
  drawHero();
  const tabs = h("div", { class: "seg seg-small", role: "group" });
  const panels = { cards: grid, art: null };
  const content = h("div", { class: "album-content" }, grid);
  const show = (which) => {
    tabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tab === which)));
    if (which === "art" && !panels.art) panels.art = gallery(g, () => { drawHero(); emit("change"); });
    content.replaceChildren(panels[which]);
  };
  tabs.append(
    h("button", { type: "button", "data-tab": "cards", "aria-pressed": "true", onclick: () => show("cards") }, "Cartes"),
    h("button", { type: "button", "data-tab": "art", "aria-pressed": "false", onclick: () => show("art") }, "Illustrations"));

  modal({
    title: g.title,
    wide: true,
    body: h("div", { class: "album-page" },
      h("div", { class: "album-head" }, heroSlot, h("div", { class: "album-head-text" }, progress, tabs)),
      content)
  });
  try {
    const { total, url } = await fetchSeriesTotal(g.id);
    if (!total) return;
    game.state.seriesTotals[g.id] = total;
    persist();
    const missing = Math.max(0, total - g.cards.length);
    progress.replaceChildren(`${g.cards.length} / ${total} personnages · `,
      h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, "fiche de l'œuvre ↗"));
    grid.append(...Array.from({ length: Math.min(missing, 24) }, () => h("div", { class: "card ghost", "aria-hidden": "true" }, h("span", { class: "ghost-q" }, "?"))));
    if (missing > 24) grid.append(h("p", { class: "muted ghost-more" }, `… et ${missing - 24} autres à découvrir`));
  } catch { /* le total est un bonus : on garde la page sans */ }
}
