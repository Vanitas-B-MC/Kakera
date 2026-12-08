// Profil façon WikiMasters : bannière (illustration d'un de ses albums), avatar (une de ses cartes),
// pseudo, titre, bio, statistiques et vitrines de cartes. Tout reste dans ce navigateur.
import { RARITIES } from "../core/config.js";
import { fetchAlbumArt } from "../core/anilist.js";
import { game, albums, visibleCards, isVisible, updateProfile, profileTitle, collectionStats, commit, SORTS } from "../core/state.js";
import { artStatus, imageStatus } from "../core/moderation.js";
import { $, h, fmt, modal, toast, confirmBox } from "./dom.js";
import { cardEl, picture } from "./cards.js";
import { openDetails } from "./details.js";
import { albumThumb } from "./albums.js";

const MAX_SHOWCASES = 4;
const MAX_CARDS = 12;
const since = (t) => new Date(t).toLocaleDateString("fr-FR", { month: "short", year: "numeric" });

/* ---------- Affichage ---------- */

export function renderProfile() {
  const view = $("#view-profil");
  if (!view) return;
  const p = game.state.profile;
  const st = collectionStats();
  const owned = Object.values(game.state.cards);
  const total = owned.reduce((sum, c) => sum + c.count, 0);
  const avatar = p.avatar && game.state.cards[p.avatar] && isVisible(game.state.cards[p.avatar]) ? game.state.cards[p.avatar] : null;
  const count = (k) => visibleCards().filter((c) => c.rarity === k).length;

  const banner = p.banner
    ? picture(p.banner.big || p.banner.url, artStatus(p.banner), { cls: "pf-banner-img", lazy: false, moderated: p.banner.adult })
    : h("div", { class: "pf-banner-img pf-banner-empty" });

  view.replaceChildren(
    h("h1", { class: "view-title" }, "Mon profil"),
    h("section", { class: "pf-hero" },
      banner,
      h("div", { class: "pf-shade", "aria-hidden": "true" }),
      h("button", { class: "btn pf-edit", type: "button", onclick: editProfile }, "✎ Personnaliser"),
      h("div", { class: "pf-id" },
        h("div", { class: `pf-avatar${avatar ? ` r-${avatar.rarity}` : ""}` },
          avatar ? picture(avatar.img, imageStatus(avatar), { cls: "pf-avatar-img", lazy: false, moderated: avatar.adult }) : h("span", {}, "?")),
        h("div", { class: "pf-name-row" },
          h("h2", { class: "pf-name" }, p.name || "Collectionneur anonyme"),
          h("span", { class: "pf-badge" }, `★ ${profileTitle()}`)),
        h("p", { class: "pf-meta mono" }, `${fmt.format(total)} cartes · depuis ${since(p.since)}`),
        p.bio && h("p", { class: "pf-bio" }, p.bio))),
    h("dl", { class: "pf-stats" },
      [["Cartes uniques", fmt.format(st.unique)],
       ["Complétion top 5 000", `${(st.completion * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`],
       ...[...RARITIES].slice(0, 3).map((r) => [r.label + "s", fmt.format(count(r.key))]),
       ["Packs ouverts", fmt.format(game.state.stats.boosters)]]
        .map(([k, v], i) => h("div", { class: `pf-stat${i >= 2 && i <= 4 ? ` r-${RARITIES[i - 2].key}` : ""}` }, h("dd", {}, v), h("dt", {}, k)))),
    h("section", { class: "pf-showcase" },
      h("h2", { class: "pf-h2" }, "🏆 Vitrine"),
      p.showcases.map((sc, i) => showcase(sc, i)),
      p.showcases.length < MAX_SHOWCASES && h("button", { class: "btn", type: "button", onclick: () => {
        p.showcases.push({ title: "Nouvelle vitrine", cards: [] });
        commit();
      } }, "+ Nouvelle vitrine")));
}

function showcase(sc, i) {
  const cards = sc.cards.map((id) => game.state.cards[id]).filter((c) => c && isVisible(c));
  const remove = (id) => { sc.cards = sc.cards.filter((x) => x !== id); commit(); };
  const cell = (c, big) => h("div", { class: `pf-cell${big ? " pf-big" : ""}` },
    cardEl(c, { onClick: () => openDetails(c) }),
    h("button", { class: "pf-remove", type: "button", title: "Retirer de la vitrine", onclick: () => remove(c.id) }, "✕"));
  return h("div", { class: "pf-sc" },
    h("div", { class: "pf-sc-head" },
      h("h3", {}, sc.title),
      h("button", { class: "pf-icon", type: "button", title: "Renommer", onclick: () => rename(sc) }, "✎"),
      h("button", { class: "pf-icon", type: "button", title: "Choisir les cartes", onclick: async () => {
        const ids = await pickCards({ title: `Vitrine « ${sc.title} »`, selected: sc.cards, max: MAX_CARDS });
        if (ids) { sc.cards = ids; commit(); }
      } }, "＋"),
      h("button", { class: "pf-icon", type: "button", title: "Supprimer la vitrine", onclick: async () => {
        if (await confirmBox({ title: "Supprimer la vitrine ?", text: `« ${sc.title} » sera retirée de ton profil (les cartes restent dans ta collection).`, confirm: "Supprimer", danger: true })) {
          game.state.profile.showcases.splice(i, 1);
          commit();
        }
      } }, "🗑")),
    cards.length
      ? h("div", { class: "pf-sc-cards" },
          h("div", { class: "pf-sc-big" }, cell(cards[0], true)),
          cards.length > 1 && h("div", { class: "pf-sc-small" }, cards.slice(1).map((c) => cell(c, false))))
      : h("p", { class: "muted small" }, "Vitrine vide : clique sur ＋ pour y mettre tes plus belles cartes. La première s'affiche en grand."));
}

function rename(sc) {
  const input = h("input", { class: "pf-input", type: "text", maxlength: "40", value: sc.title });
  modal({
    title: "Renommer la vitrine",
    body: h("label", { class: "pf-field" }, h("span", {}, "Titre"), input),
    actions: [{ label: "Annuler" }, { label: "Enregistrer", kind: "primary", onClick: () => { sc.title = input.value.trim() || "Vitrine"; commit(); } }]
  });
  input.focus();
  input.select();
}

/* ---------- Choix de cartes ---------- */

/** Fenêtre de choix parmi ses cartes. Renvoie la liste d'identifiants choisis, ou null si annulé. */
function pickCards({ title, selected = [], max = 1 }) {
  return new Promise((resolve) => {
    let result = null;
    const chosen = [...selected];
    const search = h("input", { class: "pf-input", type: "search", placeholder: "Rechercher un perso ou une œuvre…" });
    const counter = h("span", { class: "muted small" });
    const grid = h("div", { class: "kgrid pf-pick" });
    const render = () => {
      const q = search.value.trim().toLowerCase();
      const list = visibleCards().filter((c) => !q || c.name.toLowerCase().includes(q) || c.series.toLowerCase().includes(q)).sort(SORTS.rarity).slice(0, 120);
      counter.textContent = max > 1 ? `${chosen.length} / ${max} carte(s)` : "";
      grid.replaceChildren(...list.map((c) => {
        const el = cardEl(c, { onClick: () => {
          const i = chosen.indexOf(c.id);
          if (i >= 0) chosen.splice(i, 1);
          else if (max === 1) chosen.splice(0, chosen.length, c.id);
          else if (chosen.length < max) chosen.push(c.id);
          else return toast(`${max} cartes au maximum.`);
          render();
        } });
        const pos = chosen.indexOf(c.id);
        if (pos >= 0) el.append(h("span", { class: "pf-check" }, max > 1 ? String(pos + 1) : "✔"));
        el.classList.toggle("is-picked", pos >= 0);
        return el;
      }));
      if (!list.length) grid.replaceChildren(h("p", { class: "empty" }, "Aucune carte."));
    };
    search.addEventListener("input", render);
    render();
    modal({
      title,
      wide: true,
      body: h("div", { class: "pf-picker" }, h("div", { class: "pf-picker-bar" }, search, counter), grid),
      onClose: () => resolve(result),
      actions: [{ label: "Annuler" }, { label: "Valider", kind: "primary", onClick: () => { result = [...chosen]; } }]
    });
  });
}

/* ---------- Choix de la bannière ---------- */

function pickBanner() {
  return new Promise((resolve) => {
    let result;
    const list = h("div", { class: "pf-albums" });
    const art = h("div", { class: "pf-art" }, h("p", { class: "muted small" }, "Choisis un de tes albums pour voir ses illustrations."));
    for (const g of albums()) {
      list.append(h("button", { class: "pf-album", type: "button", onclick: async (e) => {
        list.querySelectorAll(".is-active").forEach((x) => x.classList.remove("is-active"));
        e.currentTarget.classList.add("is-active");
        art.replaceChildren(h("p", { class: "muted small" }, "Chargement des illustrations…"));
        try {
          const items = (await fetchAlbumArt(g.id)).sort((a, b) => (a.kind === "banner" ? -1 : 0) - (b.kind === "banner" ? -1 : 0));
          art.replaceChildren(...items.map((a) => {
            const status = artStatus(a);
            return h("button", {
              class: `pf-art-item${a.kind === "banner" ? " is-banner" : ""}`, type: "button", disabled: status !== "ok",
              title: status === "ok" ? `${a.title} · ${a.kind === "banner" ? "bannière" : "couverture"}` : "Illustration en attente de vérification",
              onclick: () => { result = { ...a, albumId: g.id }; close(); }
            }, picture(a.url, status, { cls: "pf-art-img", moderated: a.adult }), h("span", {}, a.kind === "banner" ? "Bannière" : a.title));
          }));
          if (!items.length) art.replaceChildren(h("p", { class: "muted small" }, "Pas d'illustration pour cette œuvre."));
        } catch (err) {
          art.replaceChildren(h("p", { class: "muted small" }, err.message));
        }
      } }, albumThumb(g), h("span", {}, g.title)));
    }
    if (!list.children.length) list.append(h("p", { class: "muted small" }, "Ouvre des packs pour débloquer des albums."));
    const close = modal({
      title: "Choisir la bannière",
      wide: true,
      body: h("div", { class: "pf-banner-picker" }, list, art),
      onClose: () => resolve(result),
      actions: [{ label: "Annuler" }]
    });
  });
}

/* ---------- Personnaliser ---------- */

function editProfile() {
  const p = game.state.profile;
  const name = h("input", { class: "pf-input", type: "text", maxlength: "24", value: p.name, placeholder: "Ton pseudo" });
  const bio = h("textarea", { class: "pf-input", rows: "4", maxlength: "500", placeholder: "Une phrase, une citation, tes persos préférés…" }, p.bio);
  let avatar = p.avatar;
  let banner = p.banner;
  const avatarPrev = h("div", { class: "pf-prev pf-prev-avatar" });
  const bannerPrev = h("div", { class: "pf-prev pf-prev-banner" });
  const drawPrev = () => {
    const c = game.state.cards[avatar];
    avatarPrev.replaceChildren(c ? picture(c.img, imageStatus(c), { cls: "pf-prev-img" }) : h("span", {}, "?"));
    bannerPrev.replaceChildren(banner ? picture(banner.url, artStatus(banner), { cls: "pf-prev-img" }) : h("span", { class: "muted small" }, "Aucune bannière"));
  };
  drawPrev();
  modal({
    title: "Personnaliser le profil",
    wide: true,
    body: h("div", { class: "pf-form" },
      h("label", { class: "pf-field" }, h("span", {}, "Pseudo"), name),
      h("label", { class: "pf-field" }, h("span", {}, "Bio"), bio),
      h("div", { class: "pf-field" }, h("span", {}, "Avatar : une de tes cartes"),
        h("div", { class: "pf-row" }, avatarPrev,
          h("button", { class: "btn", type: "button", onclick: async () => { const ids = await pickCards({ title: "Choisir l'avatar", selected: avatar ? [avatar] : [], max: 1 }); if (ids) { avatar = ids[0] || 0; drawPrev(); } } }, "Choisir"),
          h("button", { class: "btn", type: "button", onclick: () => { avatar = 0; drawPrev(); } }, "Retirer"))),
      h("div", { class: "pf-field" }, h("span", {}, "Bannière : une illustration d'un de tes albums"),
        h("div", { class: "pf-row" }, bannerPrev,
          h("button", { class: "btn", type: "button", onclick: async () => { const b = await pickBanner(); if (b) { banner = b; drawPrev(); } } }, "Choisir"),
          h("button", { class: "btn", type: "button", onclick: () => { banner = null; drawPrev(); } }, "Retirer")))),
    actions: [
      { label: "Annuler" },
      { label: "Enregistrer", kind: "primary", onClick: () => {
        updateProfile({
          name: name.value.trim(),
          bio: bio.value.trim(),
          avatar,
          banner: banner && { key: banner.key, url: banner.url, big: banner.big, adult: !!banner.adult, albumId: banner.albumId }
        });
        toast("Profil enregistré.");
      } }
    ]
  });
  name.focus();
}
