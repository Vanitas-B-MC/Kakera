// Fiche d'une carte non possédée, façon Kyara : nom, numéro, silhouette, rareté, chances par pack,
// et « Autres persos de [œuvre] ». La biographie reste verrouillée tant que la carte n'est pas obtenue.
import { RARITY_BY_KEY, CATALOGUE_SIZE } from "../core/config.js";
import { cardChances } from "../core/catalog.js";
import { fetchCharacterByRank, fetchSeriesCharacters } from "../core/anilist.js";
import { game, currentRarityOf, blockedBySettings } from "../core/state.js";
import { imageStatus } from "../core/moderation.js";
import { h, modal, fmt } from "./dom.js";
import { picture } from "./cards.js";
import { openDetails } from "./details.js";

const pad = (n) => String(n).padStart(4, "0");
const pctSmall = (x, pack) => (x === null ? (pack && ["theme", "daily"].includes(pack.pool.type) ? "selon le thème" : "au hasard") : x === 0 ? "—" : x < 0.0001 ? "< 0,01 %" : `${(x * 100).toLocaleString("fr-FR", { maximumFractionDigits: x < 0.01 ? 3 : 2 })} %`);
const cache = new Map(); // rang → personnage (session)

/** Ouvre la fiche d'une carte manquante, à partir de son rang (#0042) ou d'un personnage déjà chargé. */
export async function openLocked({ rank = 0, character = null }) {
  const owned = character && game.state.cards[character.id];
  if (owned) return openDetails(owned);

  const body = h("div", { class: "locked" }, h("p", { class: "muted" }, "Chargement de la carte…"));
  modal({ title: rank ? `Carte #${pad(rank)}` : "Carte à trouver", wide: true, className: "modal-locked", body });

  let c = character;
  try {
    if (!c) {
      if (!cache.has(rank)) cache.set(rank, await fetchCharacterByRank(rank));
      c = cache.get(rank);
    }
  } catch (err) {
    body.replaceChildren(h("p", { class: "muted" }, err.message));
    return;
  }
  if (!c) { body.replaceChildren(h("p", { class: "muted" }, "Personnage introuvable sur AniList.")); return; }
  if (game.state.cards[c.id]) { body.closest(".overlay")?.remove(); return openDetails(game.state.cards[c.id]); }

  const key = rank ? currentRarityOf({ rank }) : currentRarityOf(c);
  const r = RARITY_BY_KEY[key];
  const refusal = blockedBySettings(c);
  const chances = cardChances(rank || c.rank, key, game.state.settings);
  const best = chances.find((x) => x.chance);

  // Silhouette : image en gris très sombre. Une carte que les réglages masquent n'affiche aucune image.
  const silhouette = h("div", { class: `locked-card r-${key}` },
    refusal ? h("div", { class: "pic locked-pic" }) : picture(c.img, imageStatus(c), { cls: "locked-pic", alt: "" }),
    h("span", { class: "locked-q", "aria-hidden": "true" }, "?"),
    h("span", { class: "locked-name" }, c.name),
    h("span", { class: "locked-foot mono" }, h("span", {}, c.series), rank ? h("span", {}, `#${pad(rank)}/${fmt.format(CATALOGUE_SIZE)}`) : null));

  const others = h("div", { class: "locked-others" }, h("p", { class: "muted small" }, "Chargement…"));

  body.replaceChildren(
    h("header", { class: "locked-head" },
      h("h2", { class: "locked-title" }, c.name),
      h("p", { class: "locked-sub" }, h("span", { lang: "ja" }, c.native), rank ? h("span", { class: "mono" }, ` · #${pad(rank)}/${fmt.format(CATALOGUE_SIZE)}`) : null),
      c.native && h("span", { class: "locked-bg", "aria-hidden": "true", lang: "ja" }, c.native)),
    h("div", { class: "locked-grid" },
      h("div", { class: "locked-main" },
        h("section", { class: "locked-box" },
          h("span", { class: "locked-lock", "aria-hidden": "true" }, "🔒"),
          h("h3", {}, "Fiche verrouillée"),
          h("p", {}, "Obtiens la carte ", h("b", {}, c.name), " dans un pack pour débloquer sa fiche complète : biographie, surnoms et infos."),
          refusal
            ? h("p", { class: "locked-warn small" }, refusal)
            : best && h("p", { class: "mono small muted" }, `${r.label} · ${pctSmall(best.chance)} de chance par pack « ${best.pack.name} »`),
          h("div", { class: "locked-actions" },
            h("a", { class: "btn pp-open locked-open", href: "#booster", onclick: () => document.querySelectorAll(".overlay").forEach((o) => o.remove()) }, "Ouvrir un pack")),
          h("div", { class: "locked-lines", "aria-hidden": "true" }, h("span"), h("span"), h("span"), h("span"))),
        h("section", {},
          h("p", { class: "locked-kicker" }, "Même univers"),
          h("h3", { class: "locked-h3" }, `Autres persos de ${c.series || "cette œuvre"}`),
          others)),
      h("aside", { class: "locked-side" },
        silhouette,
        h("p", { class: "locked-status", style: `color:var(--rc)` }, `${r.label} · non possédée`),
        h("dl", { class: "facts locked-facts" },
          h("dt", {}, "Nom japonais"), h("dd", { lang: "ja" }, c.native || "—"),
          h("dt", {}, "Univers"), h("dd", {}, c.series || "—"),
          h("dt", {}, "Rang favoris"), h("dd", {}, rank ? `#${fmt.format(rank)}` : "hors top 5 000"),
          h("dt", {}, "Favoris"), h("dd", {}, fmt.format(c.favs))),
        h("div", { class: "locked-chances" },
          h("p", { class: "pp-caption" }, "Chance par pack"),
          h("table", {}, h("tbody", {}, chances.map((x) =>
            h("tr", {}, h("th", {}, x.pack.name), h("td", { class: "mono", style: x.chance ? "color:var(--rc)" : "" }, pctSmall(x.chance, x.pack))))))))));
  body.closest(".modal")?.setAttribute("aria-label", c.name);
  body.closest(".modal")?.querySelector(".modal-title")?.remove();
  body.closest(".modal")?.classList.add(`r-${key}`);

  // Autres persos de l'œuvre : ceux qu'on possède sont visibles, les autres restent « ??? ».
  if (!c.seriesId) { others.replaceChildren(h("p", { class: "muted small" }, "Œuvre inconnue.")); return; }
  try {
    const list = (await fetchSeriesCharacters(c.seriesId)).filter((x) => x.id !== c.id);
    others.replaceChildren(...list.map((x) => {
      const mine = game.state.cards[x.id];
      const k = mine ? mine.rarity : currentRarityOf(x);
      return h("button", { class: `locked-other r-${k}`, type: "button", onclick: () => (mine ? openDetails(mine) : openLocked({ character: x })) },
        mine ? picture(mine.img, imageStatus(mine), { cls: "locked-other-pic" }) : h("span", { class: "locked-other-pic locked-other-q" }, "?"),
        h("span", { class: "locked-other-text" },
          h("b", {}, mine ? mine.name : "???"),
          h("span", { style: "color:var(--rc)" }, `${RARITY_BY_KEY[k].label} · ${mine ? "possédée" : "à trouver"}`)));
    }));
    if (!list.length) others.replaceChildren(h("p", { class: "muted small" }, "Pas d'autre personnage connu."));
  } catch (err) {
    others.replaceChildren(h("p", { class: "muted small" }, err.message));
  }
}
