// Écran d'ouverture des packs, façon Kyara : une carte à la fois sur une pile, barre de progression,
// « Passer à la prochaine Épique ou + », « Tout révéler », raccourcis clavier, puis récapitulatif.
import { GAME, RARITIES, RARITY_BY_KEY, RARITY_ORDER, BOOSTER } from "../core/config.js";
import { h } from "./dom.js";
import { cardEl } from "./cards.js";
import { openDetails } from "./details.js";
import { playFlip, playOpen, toggleMute, isMuted } from "./sound.js";

const GOOD = RARITY_ORDER.epique; // « Épique ou + »
const FAST_DELAY = 90;           // avance rapide (Espace maintenu)

const badgeOf = ({ card, isNew }) => (isNew
  ? { kind: "new", text: "Nouveau !" }
  : { kind: "dup", text: `Double · vaut ${RARITY_BY_KEY[card.rarity].shards} ◆` });

function cardBack() {
  return h("div", { class: "rv-back", "aria-hidden": "true" },
    h("span", { class: "rv-back-corner c1" }), h("span", { class: "rv-back-corner c2" }),
    h("span", { class: "rv-back-corner c3" }), h("span", { class: "rv-back-corner c4" }),
    h("span", { class: "rv-back-seal" }, "片"),
    h("span", { class: "rv-back-name" }, GAME.name.toUpperCase()),
    h("span", { class: "rv-back-sub" }, "キャラクター・カード"));
}

/** pulled = [{ card, isNew }] (voir core/packs.js → openPacks). */
export function showReveal(pulled) {
  // Les meilleures cartes à la fin, pour le suspense.
  const order = [...pulled].sort((a, b) => RARITY_ORDER[b.card.rarity] - RARITY_ORDER[a.card.rarity]);
  const n = order.length;
  let idx = 0;
  let flipped = false;
  let lastStep = 0;
  const previous = document.activeElement;

  const counter = h("span", { class: "rv-count mono" });
  const label = h("span", { class: "rv-pack-label" }, n > BOOSTER.size ? `${n / BOOSTER.size} packs` : "1 pack");
  const segments = order.map(() => h("span", { class: "rv-seg" }));
  const bar = h("div", { class: "rv-bar", "aria-hidden": "true" }, segments);
  const stage = h("div", { class: "rv-stage" });
  const stack = h("div", { class: "rv-stack" });
  const skipBtn = h("button", { class: "btn", type: "button" }, "Passer à la prochaine Épique ou +");
  const allBtn = h("button", { class: "btn", type: "button" }, "Tout révéler");
  const hint = h("p", { class: "rv-hint mono" }, "Espace : suivante · maintenir : avance rapide · Échap : récapitulatif");
  const controls = h("div", { class: "rv-controls" }, h("span", { class: "muted small" }, "Touche la carte pour la retourner"), skipBtn, allBtn);
  const muteBtn = h("button", { class: "icon-btn rv-icon", type: "button", title: "Son", "aria-pressed": String(!isMuted()) }, isMuted() ? "🔇" : "🔊");
  const fullBtn = h("button", { class: "icon-btn rv-icon", type: "button", title: "Plein écran" }, "⛶");
  const closeBtn = h("button", { class: "icon-btn rv-icon", type: "button", title: "Fermer" }, "✕");

  const root = h("div", { class: "rv", role: "dialog", "aria-modal": "true", "aria-label": "Ouverture des packs" },
    h("div", { class: "rv-glow", "aria-hidden": "true" }),
    h("header", { class: "rv-top" },
      h("div", { class: "rv-progress" }, counter, label),
      h("div", { class: "rv-actions" }, muteBtn, fullBtn, closeBtn)),
    stage,
    h("footer", { class: "rv-foot" }, bar, controls, hint));

  /* ---------- Une carte à la fois ---------- */

  function setGlow(rarity) {
    root.className = `rv${rarity ? ` rv-${rarity}` : ""}`;
  }

  function drawCurrent() {
    counter.replaceChildren(h("b", {}, String(Math.min(idx + 1, n))), `/${n}`);
    const left = n - idx - 1;
    stack.replaceChildren(
      ...Array.from({ length: Math.min(left, 4) }, (_, i) => h("div", { class: "rv-shadow", style: `--d:${i + 1}` })),
      flipped ? currentCard() : h("button", { class: "rv-card rv-down", type: "button", "aria-label": `Carte ${idx + 1} sur ${n}, retourner`, onclick: step }, cardBack()));
    if (!stage.contains(stack)) stage.replaceChildren(stack);
    setGlow(flipped ? order[idx].card.rarity : null);
  }

  function currentCard() {
    const p = order[idx];
    const el = cardEl(p.card, { badge: badgeOf(p) });
    return h("button", { class: `rv-card rv-up r-${p.card.rarity}`, type: "button", "aria-label": `${p.card.name}, ${RARITY_BY_KEY[p.card.rarity].label} : carte suivante`, onclick: step }, el);
  }

  function markSeg(i) {
    segments[i].className = `rv-seg r-${order[i].card.rarity} on`;
  }

  /** Retourne la carte courante, ou passe à la suivante si elle l'est déjà. */
  function step() {
    if (idx >= n) return;
    if (!flipped) {
      flipped = true;
      markSeg(idx);
      playFlip(order[idx].card.rarity);
      drawCurrent();
      return;
    }
    idx++;
    flipped = false;
    if (idx >= n) summary();
    else drawCurrent();
  }

  /** Révèle d'un coup tout ce qui est en dessous d'Épique, et s'arrête sur la prochaine Épique ou mieux. */
  function skipToGood() {
    if (flipped) { idx++; flipped = false; }
    while (idx < n && RARITY_ORDER[order[idx].card.rarity] > GOOD) { markSeg(idx); idx++; }
    if (idx >= n) return summary();
    flipped = true;
    markSeg(idx);
    playFlip(order[idx].card.rarity);
    drawCurrent();
  }

  /* ---------- Récapitulatif ---------- */

  function summary() {
    idx = n;
    order.forEach((_, i) => markSeg(i));
    setGlow(order.length ? order.at(-1).card.rarity : null);
    counter.replaceChildren(h("b", {}, String(n)), `/${n}`);
    const tally = [...RARITIES].reverse().map((r) => [r, order.filter((p) => p.card.rarity === r.key).length]).filter(([, k]) => k);
    const news = order.filter((p) => p.isNew).length;
    const best = [...order].reverse();
    stage.replaceChildren(h("div", { class: "rv-summary" },
      h("ul", { class: "reveal-tally" },
        tally.map(([r, k]) => h("li", { class: `r-${r.key}` }, h("b", {}, String(k)), ` ${r.label}`)),
        h("li", { class: "reveal-new" }, h("b", {}, String(news)), " nouvelle(s)")),
      h("div", { class: "kgrid rv-grid" }, best.map((p) => cardEl(p.card, { badge: badgeOf(p), onClick: () => openDetails(p.card) })))));
    controls.replaceChildren(h("button", { class: "btn primary", type: "button", onclick: close }, "Terminer"));
    hint.textContent = "Clique sur une carte pour voir sa fiche · Échap : fermer";
    controls.querySelector("button").focus();
  }

  /* ---------- Clavier, boutons, fermeture ---------- */

  function onKey(e) {
    if (document.querySelector(".overlay")) return; // une fiche est ouverte par-dessus
    if (e.key === "Escape") { e.preventDefault(); idx >= n ? close() : summary(); return; }
    if (idx >= n) return;
    if (e.key === " " || e.key === "Enter" || e.key === "ArrowRight") {
      e.preventDefault();
      const now = Date.now();
      if (e.repeat && now - lastStep < FAST_DELAY) return; // maintenu : avance rapide, mais lisible
      lastStep = now;
      step();
    }
  }

  function close() {
    document.removeEventListener("keydown", onKey, true);
    if (document.fullscreenElement) document.exitFullscreen?.();
    root.remove();
    previous?.focus?.();
  }

  skipBtn.addEventListener("click", skipToGood);
  allBtn.addEventListener("click", summary);
  closeBtn.addEventListener("click", close);
  fullBtn.addEventListener("click", () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else root.requestFullscreen?.().catch(() => {});
  });
  muteBtn.addEventListener("click", () => {
    const muted = toggleMute();
    muteBtn.textContent = muted ? "🔇" : "🔊";
    muteBtn.setAttribute("aria-pressed", String(!muted));
  });
  document.addEventListener("keydown", onKey, true);

  document.body.append(root);
  playOpen();
  drawCurrent();
  stack.querySelector("button")?.focus();
}
