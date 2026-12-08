// Affichage des cartes et des images (nettes, floutées ou en test).
import { RARITY_BY_KEY, CATALOGUE_SIZE } from "../core/config.js";
import { imageStatus } from "../core/moderation.js";
import { h } from "./dom.js";

const VEIL_TEXT = { pending: "Vérification de l'image…", unverified: "Image floutée (vérification indisponible)", blocked: "Image masquée" };
const TEST_TEXT = { ok: "TEST ✔ validée", pending: "TEST · en cours", unverified: "TEST · indisponible", blocked: "TEST · refusée" };
const TEST_SHORT = { ok: "TEST ✔", pending: "TEST …", unverified: "TEST !", blocked: "TEST ✘" };
export const testLabel = (status, short = false) =>
  h("span", { class: `pic-test pic-test-${status}`, title: TEST_TEXT[status] }, (short ? TEST_SHORT : TEST_TEXT)[status]);

// Mode test (panneau de debug, en local) : chaque image d'œuvre adulte porte une étiquette « TEST »
// avec le résultat de la modération, pour vérifier qu'elle fonctionne.
let imageTest = false;
export function setImageTest(on) { imageTest = !!on; }
export const isImageTest = () => imageTest;

/**
 * Image toujours entière. Si la modération ne l'a pas validée, elle est floutée avec une mention :
 * le cadre reste le même pour toutes les cartes.
 */
export function picture(src, status, { alt = "", cls = "", lazy = true, moderated = false, shortTest = false } = {}) {
  return h("div", { class: `${cls} pic pic-${status}` },
    src
      ? h("img", { src, alt, loading: lazy ? "lazy" : null, referrerpolicy: "no-referrer", decoding: "async" })
      : h("span", { class: "card-noimg", "aria-hidden": "true" }, "?"),
    status !== "ok" && src && h("span", { class: "pic-veil" }, VEIL_TEXT[status]),
    imageTest && moderated && testLabel(status, shortTest));
}

export const portrait = (c, cls, lazy = true) =>
  picture(c.img, imageStatus(c), { alt: `Portrait de ${c.name}`, cls, lazy, moderated: !!c.adult });

const pad = (n) => String(n).padStart(4, "0");

/** Carte façon Kyara : image pleine, nom en haut, lettre de rareté, œuvre et numéro en bas. */
export function cardEl(c, { onClick, badge, faceDown = false } = {}) {
  const r = RARITY_BY_KEY[c.rarity];
  return h(onClick ? "button" : "div", {
    class: `card r-${c.rarity}${faceDown ? " face-down" : ""}`,
    type: onClick ? "button" : null,
    onclick: onClick,
    title: `${c.name} · ${r.label}`
  },
    portrait(c, "card-art"),
    h("span", { class: "card-shade", "aria-hidden": "true" }),
    h("span", { class: "card-name" }, c.name),
    h("span", { class: "card-gem", "aria-label": r.label }, r.letter),
    h("span", { class: "card-foot" },
      h("span", { class: "card-series" }, c.series || "Origine inconnue"),
      h("span", { class: "card-num mono" }, c.rank && c.rank <= CATALOGUE_SIZE ? `#${pad(c.rank)}` : "")),
    c.count > 1 && h("span", { class: "card-count mono", title: `${c.count} exemplaires` }, `×${c.count}`),
    badge && h("span", { class: `card-badge badge-${badge.kind}` }, badge.text));
}
