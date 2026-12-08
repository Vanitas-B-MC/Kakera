// Fiche détaillée d'un personnage.
import { RARITY_BY_KEY } from "../core/config.js";
import { fetchCharacterDetails } from "../core/anilist.js";
import { game } from "../core/state.js";
import { imageStatus, blockCard } from "../core/moderation.js";
import { h, modal, toast, fmt } from "./dom.js";
import { portrait } from "./cards.js";

const cache = new Map(); // fiches chargées pendant la session
const GENDERS = { Male: "Masculin", Female: "Féminin", "Non-binary": "Non binaire" };

function renderDescription(text) {
  const box = h("div", { class: "desc" });
  if (!text) { box.append(h("p", { class: "muted" }, "Pas de description sur AniList.")); return box; }
  const clean = text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/&quot;/g, "\"").replace(/&#0?39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
    .trim();
  clean.split(/~!([\s\S]*?)!~/).forEach((part, i) => {
    if (!part) return;
    if (i % 2 === 0) { box.append(part); return; }
    if (!game.state.settings.hideSpoilers) { box.append(h("span", { class: "spoiler-open" }, part)); return; }
    const s = h("button", { class: "spoiler", type: "button", title: "Spoiler : cliquer pour afficher" }, h("span", {}, part));
    s.addEventListener("click", () => s.classList.add("shown"), { once: true });
    box.append(s);
  });
  return box;
}

export async function openDetails(card) {
  const r = RARITY_BY_KEY[card.rarity];
  const descSlot = h("div", { class: "desc-slot" }, h("p", { class: "muted" }, "Chargement de la fiche…"));
  const facts = h("dl", { class: "facts" },
    h("dt", {}, "Rareté"), h("dd", {}, r.label),
    h("dt", {}, "Rang au tirage"), h("dd", {}, card.rank ? `#${fmt.format(card.rank)}` : "hors du top 5 000"),
    h("dt", {}, "Favoris AniList"), h("dd", {}, fmt.format(card.favs)),
    h("dt", {}, "Exemplaires"), h("dd", {}, String(card.count)));
  const side = h("div", { class: `fiche-side r-${card.rarity}` }, portrait(card, "fiche-face", false));
  if (card.adult && imageStatus(card) === "ok") {
    const hide = h("button", {
      class: "btn small-btn",
      type: "button",
      onclick: () => {
        blockCard(card);
        side.firstChild.replaceWith(portrait(card, "fiche-face", false));
        hide.remove();
        toast("Cette image sera floutée.");
      }
    }, "Masquer cette image");
    side.append(hide);
  }
  const body = h("div", { class: "fiche" },
    side,
    h("div", { class: "fiche-main" },
      h("p", { class: "fiche-native", lang: "ja" }, card.native),
      h("p", { class: "fiche-series" }, card.series),
      facts,
      descSlot,
      h("p", { class: "small" }, h("a", { href: `https://anilist.co/character/${card.id}`, target: "_blank", rel: "noopener noreferrer" }, "Voir sur AniList ↗"))));
  modal({ title: card.name, body, wide: true });

  try {
    if (!cache.has(card.id)) cache.set(card.id, await fetchCharacterDetails(card.id));
    const d = cache.get(card.id);
    const extra = [];
    if (d.gender) extra.push(["Genre", GENDERS[d.gender] || d.gender]);
    if (d.age) extra.push(["Âge", d.age]);
    if (d.dateOfBirth?.day && d.dateOfBirth?.month) extra.push(["Anniversaire", `${d.dateOfBirth.day}/${d.dateOfBirth.month}`]);
    const aka = (d.name?.alternative || []).filter(Boolean);
    if (aka.length) extra.push(["Surnoms", aka.slice(0, 4).join(", ")]);
    for (const [k, v] of extra) facts.append(h("dt", {}, k), h("dd", {}, v));
    descSlot.replaceChildren(renderDescription(d.description));
  } catch (err) {
    descSlot.replaceChildren(h("p", { class: "muted" }, err.message));
  }
}
