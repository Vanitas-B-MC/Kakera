// Écran « Expédition » (route façon Kyara) et écran de combat au tour par tour (façon Pokémon).
import { TYPES, effectiveness, alive, activeFighter, activeFoe, playTurn, makeFighter, XP_PER_LEVEL } from "../core/battle.js";
import { RARITIES } from "../core/config.js";
import {
  CASES_PER_CHAPTER, DAILY_CASES, TEAM_SIZE, TEAM_BUDGET, TEAM_COST, teamCost, isBossCase, expeditionInfo, setTeam, cardXp, cardLevel,
  loadChapter, startCase, finishCase, cannotPlay, rewardFor
} from "../core/expedition.js";
import { game, visibleCards } from "../core/state.js";
import { imageStatus } from "../core/moderation.js";
import { $, h, fmt, modal, toast } from "./dom.js";
import { picture } from "./cards.js";
import { cardEl } from "./cards.js";
import { playHit, playHeal, playFaint, playWin, playClick, toggleMute, isMuted } from "./sound.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let chapterData = null;     // chapitre affiché (chargé une fois)
let chapterLoading = null;

const RULES = `Choisis jusqu'à ${TEAM_SIZE} cartes de ta collection, dans un budget de ${TEAM_BUDGET} points (Commune 1, Rare 3, Épique 5, Légendaire 8, Mythique 12). Chaque case est un combat au tour par tour : trois ennemis à battre l'un après l'autre, ou un boss aux cases 5 et 10. À chaque tour, choisis une attaque ou change de personnage ; le plus rapide agit en premier. Les types comptent : 🔥 bat 🌿, 🌿 bat 💧, 💧 bat 🔥, ⚡ bat 💧, 🌑 et ✨ se battent mutuellement (×1,5). Les attaques puissantes ont peu de PP. Une victoire rapporte des éclats ◆ et de l'expérience à ton équipe (un niveau tous les ${XP_PER_LEVEL} XP). Tu peux gagner ${DAILY_CASES} cases par jour ; une défaite ne coûte rien, tu peux réessayer.`;

/* ---------- Route ---------- */

function typeBadge(type) {
  const t = TYPES[type];
  return h("span", { class: `ex-type ex-t-${type}`, title: t.label }, t.icon);
}

function teamSlot(card) {
  if (!card) return h("div", { class: "ex-slot ex-slot-empty" }, h("span", {}, "+"), "Libre");
  const xp = cardXp(card.id);
  const lvl = cardLevel(card);
  const toNext = XP_PER_LEVEL - (xp % XP_PER_LEVEL);
  return h("div", { class: `ex-slot r-${card.rarity}` },
    picture(card.img, imageStatus(card), { cls: "ex-slot-pic", moderated: card.adult }),
    h("div", { class: "ex-slot-text" },
      h("b", {}, card.name),
      h("span", { class: "mono" }, `Niv. ${lvl}`, h("span", { class: "muted" }, ` · ${toNext} XP avant le suivant`))));
}

export function renderExpedition() {
  const view = $("#view-expedition");
  if (!view) return;
  const info = expeditionInfo();
  const title = chapterData?.title || info.chapter.name;

  const route = h("div", { class: "ex-route" }, Array.from({ length: CASES_PER_CHAPTER }, (_, i) => {
    const done = i < info.step;
    const here = i === info.step;
    const boss = isBossCase(i);
    return h("div", { class: `ex-case${done ? " is-done" : ""}${here ? " is-here" : ""}${boss ? " is-boss" : ""}`, style: `--i:${i}` },
      here && h("span", { class: "ex-here" }, "TU ES ICI"),
      h("span", { class: "ex-num mono" }, String(i + 1)),
      h("span", { class: "ex-case-ico" }, done ? "✔" : boss ? "👑" : here ? "⚔" : "?"),
      h("span", { class: "ex-case-label" }, done ? "Gagnée" : boss ? (i === 9 ? "Boss final" : "Boss") : here ? "3 vagues" : "Encore inconnu"),
      h("span", { class: "ex-case-reward mono" }, `+${rewardFor(info.chapterIndex, i)} ◆`));
  }));

  const team = Array.from({ length: TEAM_SIZE }, (_, i) => teamSlot(info.team[i]));
  const refusal = cannotPlay();

  view.replaceChildren(
    h("div", { class: "ex-top" },
      h("h1", { class: "view-title" }, "L'Expédition"),
      h("div", { class: "ex-top-actions" },
        h("button", { class: "btn", type: "button", onclick: () => modal({ title: "Règles", body: h("p", { class: "ex-rules" }, RULES) }) }, "📜 Règles"))),
    h("div", { class: "ex-stats" },
      h("div", {}, h("span", {}, `Case ${info.step + 1} / ${CASES_PER_CHAPTER}`), h("b", { class: "ex-chapter-name" }, title)),
      h("div", {}, h("span", {}, "Éclats gagnés"), h("b", { class: "mono" }, `+ ${fmt.format(info.earned)} `, h("span", { class: "money" }, "◆"))),
      h("div", {}, h("span", {}, "Cases du jour"), h("b", { class: "mono" }, `${info.today} / ${DAILY_CASES}`))),
    h("section", { class: "ex-chapter", style: chapterData?.banner ? `--banner:url("${chapterData.banner}")` : "" },
      h("p", { class: "locked-kicker" }, "La route"),
      h("h2", { class: "ex-h2" }, `Chapitre ${info.chapterIndex + 1} · ${title}`),
      info.loop > 0 && h("p", { class: "muted small" }, `Tour ${info.loop + 1} de la route : les ennemis sont plus forts.`),
      route),
    h("section", { class: "ex-team" },
      h("div", { class: "ex-team-head" },
        h("h2", { class: "ex-h2" }, "Ton équipe", h("span", { class: "ex-budget mono" }, ` ${teamCost(info.team)} / ${TEAM_BUDGET} pts`)),
        h("button", { class: "btn", type: "button", onclick: chooseTeam }, "Choisir l'équipe")),
      h("div", { class: "ex-slots" }, team),
      h("div", { class: "ex-launch" },
        h("button", { class: "btn pp-open ex-go", type: "button", disabled: !!refusal, onclick: launch },
          info.left <= 0 ? "Plus de cases aujourd'hui" : isBossCase(info.step) ? "⚔ Affronter le boss" : "⚔ Lancer la case"),
        refusal && h("p", { class: "muted small" }, refusal))));

  if (!chapterData && !chapterLoading) {
    chapterLoading = loadChapter(info.chapterIndex)
      .then((d) => { chapterData = d; renderExpedition(); })
      .catch(() => {})
      .finally(() => { chapterLoading = null; });
  }
}

/* ---------- Choix de l'équipe (façon Kyara : 5 cartes, budget de 20 points) ---------- */

const PAGE = 120;

function chooseTeam() {
  const chosen = expeditionInfo().team.map((c) => c.id);
  const ui = { q: "", rarity: "all", limit: PAGE };
  const cards = visibleCards().filter((c) => c.img).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  const preview = new Map(cards.map((c) => [c.id, makeFighter(c, cardLevel(c))]));
  const byId = (id) => game.state.cards[id];
  const cost = (c) => TEAM_COST[c.rarity] || 1;
  const used = () => teamCost(chosen.map(byId).filter(Boolean));

  const top = h("div", { class: "tp-team" });
  const budget = h("div", { class: "tp-budget" });
  const grid = h("div", { class: "tp-grid" });
  const more = h("button", { class: "btn", type: "button", onclick: () => { ui.limit += PAGE; draw(); } }, "Afficher plus");
  const footer = h("span", { class: "muted small" });
  const search = h("input", { class: "tp-search", type: "search", placeholder: "Chercher un perso ou une série…" });
  search.addEventListener("input", () => { ui.q = search.value.trim().toLowerCase(); ui.limit = PAGE; draw(); });
  const chips = h("div", { class: "tp-chips" },
    h("button", { type: "button", "data-r": "all", onclick: () => { ui.rarity = "all"; draw(); } }, "Toutes"),
    [...RARITIES].reverse().map((r) => h("button", { type: "button", "data-r": r.key, class: `r-${r.key}`, onclick: () => { ui.rarity = r.key; draw(); } },
      h("b", {}, r.letter), h("span", {}, `${TEAM_COST[r.key]} pt`))));

  const toggle = (c) => {
    const i = chosen.indexOf(c.id);
    if (i >= 0) chosen.splice(i, 1);
    else if (chosen.length >= TEAM_SIZE) return toast(`${TEAM_SIZE} cartes au maximum.`);
    else if (used() + cost(c) > TEAM_BUDGET) return toast(`Budget dépassé : il te reste ${TEAM_BUDGET - used()} point(s).`);
    else chosen.push(c.id);
    draw();
  };

  const tile = (c, small = false) => {
    const f = preview.get(c.id) || makeFighter(c, cardLevel(c));
    const picked = chosen.includes(c.id);
    const affordable = picked || (chosen.length < TEAM_SIZE && used() + cost(c) <= TEAM_BUDGET);
    const el = cardEl(c, { onClick: () => toggle(c) });
    el.append(h("span", { class: "tp-type" }, TYPES[f.type].icon), h("span", { class: "tp-cost mono" }, `${cost(c)} pt`));
    return h("div", { class: `tp-tile${picked ? " is-picked" : ""}${affordable ? "" : " is-off"}${small ? " is-small" : ""}` },
      el,
      !small && h("div", { class: "tp-stats mono", title: `Niveau ${f.level} · ${TYPES[f.type].label} · Vitesse ${f.spd}` },
        h("span", { class: "tp-pt" }, `${cost(c)} pt`),
        h("span", { title: "Attaque" }, `⚔${f.atk}`),
        h("span", { class: "tp-hp", title: "Points de vie" }, `♥${f.maxHp}`)));
  };

  function draw() {
    const team = chosen.map(byId).filter(Boolean);
    top.replaceChildren(...team.map((c) => tile(c, true)),
      ...Array.from({ length: TEAM_SIZE - team.length }, () => h("div", { class: "tp-empty" }, "+")));
    const u = used();
    budget.replaceChildren(
      h("p", { class: "pp-caption" }, "Budget d'équipe"),
      h("p", { class: "tp-budget-num" }, h("b", {}, String(u)), h("span", {}, ` / ${TEAM_BUDGET}`)),
      h("span", { class: "tp-bar" }, h("span", { style: `width:${Math.min(100, (u / TEAM_BUDGET) * 100)}%` })),
      h("p", { class: "muted small" }, "Le niveau (rareté + expérience) reste d'une case à l'autre."));
    chips.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.r === ui.rarity)));
    const list = cards.filter((c) => (ui.rarity === "all" || c.rarity === ui.rarity) &&
      (!ui.q || c.name.toLowerCase().includes(ui.q) || c.series.toLowerCase().includes(ui.q)));
    grid.replaceChildren(...list.slice(0, ui.limit).map((c) => tile(c)));
    if (!list.length) grid.replaceChildren(h("p", { class: "empty" }, cards.length ? "Aucune carte ne correspond." : "Ouvre des packs pour avoir des cartes à envoyer en expédition."));
    more.hidden = list.length <= ui.limit;
    footer.textContent = `Choisis ${TEAM_SIZE} cartes · ${team.length} / ${TEAM_SIZE}`;
  }

  draw();
  modal({
    title: "Ton équipe",
    wide: true,
    className: "modal-team",
    body: h("div", { class: "tp" },
      h("div", { class: "tp-head" }, top, budget),
      h("div", { class: "tp-filters" }, search, chips),
      h("div", { class: "tp-scroll" }, grid, h("p", { class: "more-row" }, more)),
      h("p", { class: "tp-footer" }, footer)),
    actions: [
      { label: "Annuler" },
      { label: "Valider l'équipe", kind: "primary tp-validate", onClick: () => {
        const err = setTeam(chosen);
        if (err) { toast(err, "error"); return false; }
        toast("Équipe enregistrée.");
      } }
    ]
  });
  search.focus();
}

async function launch() {
  let battle;
  try {
    battle = await startCase();
  } catch (err) {
    return toast(err.message, "error");
  }
  showBattle(battle);
}

/* ---------- Combat ---------- */

// PV affichés : pendant l'animation d'un tour, on montre l'état au fil des événements (pas le résultat final).
const shownHp = new Map();
const hpOf = (f) => (shownHp.has(f) ? shownHp.get(f) : f.hp);

function hpBar(f) {
  const hp = hpOf(f);
  const pct = Math.round((hp / f.maxHp) * 100);
  return h("div", { class: "bt-hp" },
    h("span", { class: `bt-hp-fill${pct <= 20 ? " is-low" : pct <= 50 ? " is-mid" : ""}`, style: `width:${pct}%` }),
    h("span", { class: "bt-hp-text mono" }, `${hp} / ${f.maxHp} PV`));
}

function fighterBox(f, side) {
  const buffs = [f.buffs.atk > 0 && "ATQ ↑", f.buffs.def > 0 && "DÉF ↑"].filter(Boolean);
  return h("div", { class: `bt-fighter bt-${side}${hpOf(f) > 0 ? "" : " is-ko"}${f.boss ? " is-boss" : ""}` },
    h("div", { class: `bt-card r-${f.rarity || "commune"}` },
      picture(f.img, f.adult && side === "player" ? imageStatus(game.state.cards[f.id] || f) : "ok", { cls: "bt-pic", lazy: false, moderated: f.adult })),
    h("div", { class: "bt-info" },
      h("div", { class: "bt-name-row" }, typeBadge(f.type), h("b", {}, f.name), f.boss && h("span", { class: "bt-boss" }, "BOSS"), h("span", { class: "mono bt-lvl" }, `Niv. ${f.level}`)),
      hpBar(f),
      buffs.length > 0 && h("span", { class: "bt-buffs mono" }, buffs.join(" · "))));
}

function showBattle(battle) {
  const info = expeditionInfo();
  const previous = document.activeElement;
  let busy = false;

  const arena = h("div", { class: "bt-arena" });
  const log = h("p", { class: "bt-log", "aria-live": "polite" });
  const commands = h("div", { class: "bt-commands" });
  const wave = h("span", { class: "bt-wave mono" });
  const muteBtn = h("button", { class: "icon-btn rv-icon", type: "button", title: "Son" }, isMuted() ? "🔇" : "🔊");
  const root = h("div", { class: "bt", role: "dialog", "aria-modal": "true", "aria-label": "Combat" },
    h("header", { class: "rv-top" },
      h("div", { class: "rv-progress" },
        h("b", {}, `Chapitre ${info.chapterIndex + 1} · Case ${info.step + 1}`), wave),
      h("div", { class: "rv-actions" }, muteBtn,
        h("button", { class: "btn", type: "button", onclick: () => modal({ title: "Règles", body: h("p", { class: "ex-rules" }, RULES) }) }, "Règles"),
        h("button", { class: "btn", type: "button", title: "Abandonner la case", onclick: () => { if (!busy) close(true); } }, "Fuir"))),
    arena,
    h("footer", { class: "bt-foot" }, log, commands));
  muteBtn.addEventListener("click", () => { muteBtn.textContent = toggleMute() ? "🔇" : "🔊"; });

  let shownFoe = battle.foe;
  let shownActive = battle.active;
  let animating = false;

  function draw() {
    const foe = animating ? battle.foes[shownFoe] : activeFoe(battle);
    const me = animating ? battle.team[shownActive] : activeFighter(battle);
    wave.textContent = battle.foes.length > 1 ? ` · Ennemi ${battle.foe + 1} / ${battle.foes.length}` : " · Boss";
    arena.replaceChildren(fighterBox(foe, "foe"), fighterBox(me, "player"));
    if (battle.over || animating) { if (animating) commands.querySelectorAll("button").forEach((b) => { b.disabled = true; }); return; }
    if (battle.mustSwitch) {
      commands.replaceChildren(h("p", { class: "bt-prompt" }, "Choisis ton prochain personnage :"), switchButtons(true));
      return;
    }
    const moves = me.moves.map((m, i) => {
      const eff = m.kind === "hit" ? effectiveness(m.type, foe.type) : 1;
      return h("button", {
        class: `bt-move${m.type ? ` ex-t-${m.type}` : ""}`, type: "button", disabled: busy || m.pp <= 0,
        title: m.desc || (eff > 1 ? "Super efficace contre cet ennemi" : eff < 1 ? "Peu efficace contre cet ennemi" : ""),
        onclick: () => act({ type: "move", index: i })
      },
        h("b", {}, m.type ? `${TYPES[m.type].icon} ` : "", m.name),
        h("span", { class: "mono" },
          m.kind === "hit" ? `Puiss. ${m.power} · Préc. ${m.acc} %` : m.desc,
          m.pp === Infinity ? "" : ` · PP ${m.pp}/${m.maxPp}`),
        eff !== 1 && h("span", { class: `bt-eff ${eff > 1 ? "is-good" : "is-bad"}` }, eff > 1 ? "×1,5" : "×0,67"));
    });
    commands.replaceChildren(h("div", { class: "bt-moves" }, moves), switchButtons(false));
  }

  function switchButtons(forced) {
    return h("div", { class: "bt-switch" },
      !forced && h("span", { class: "muted small" }, "Changer :"),
      battle.team.map((f, i) => h("button", {
        class: `bt-bench r-${f.rarity}`, type: "button",
        disabled: busy || i === battle.active || !alive(f),
        onclick: () => act({ type: "switch", to: i })
      }, typeBadge(f.type), h("span", {}, f.name), h("span", { class: "mono" }, alive(f) ? `${f.hp}/${f.maxHp}` : "K.O."))));
  }

  async function act(action) {
    if (busy) return;
    busy = true;
    playClick();
    for (const f of [...battle.team, ...battle.foes]) shownHp.set(f, f.hp);
    shownFoe = battle.foe;
    shownActive = battle.active;
    const events = playTurn(battle, action);
    animating = true;
    draw();
    for (const ev of events) {
      if ("hpAfter" in ev) shownHp.set(ev.who, ev.hpAfter);
      if (ev.kind === "foeIn") shownFoe = ev.index;
      if (ev.kind === "switch") shownActive = ev.index;
      draw();
      if (ev.text) log.textContent = ev.text;
      if (ev.kind === "hit") {
        playHit(ev.eff > 1 || ev.crit);
        arena.querySelector(ev.target === "foe" ? ".bt-foe" : ".bt-player")?.classList.add("is-hit");
        log.textContent = ev.crit ? `Coup critique ! −${ev.dmg} PV` : `−${ev.dmg} PV`;
      }
      if (ev.kind === "heal") playHeal();
      if (ev.kind === "faint") playFaint();
      await sleep(ev.kind === "info" || ev.kind === "use" ? 700 : 550);
    }
    shownHp.clear();
    animating = false;
    busy = false;
    if (battle.over) return end();
    log.textContent = battle.mustSwitch ? "Choisis ton prochain personnage." : `Que doit faire ${activeFighter(battle).name} ?`;
    draw();
  }

  function end() {
    const result = finishCase(battle);
    if (result.chapterDone) chapterData = null; // chapitre suivant à charger
    if (result.win) playWin();
    commands.replaceChildren(h("div", { class: "bt-result" },
      h("h2", {}, result.win ? "Victoire !" : "Défaite…"),
      result.win
        ? h("p", {}, "+", h("b", {}, fmt.format(result.shards)), " ", h("span", { class: "money" }, "◆"), result.chapterDone ? " · Chapitre terminé, bonus compris !" : "")
        : h("p", { class: "muted" }, "Ton équipe a gagné un peu d'expérience. La case n'est pas perdue : tu peux réessayer."),
      h("ul", { class: "bt-xp" }, result.xp.map((x) => h("li", {}, `${x.card.name} : +${x.gained} XP`, x.levelUp ? h("b", { class: "bt-up" }, ` · niveau ${cardLevel(x.card)} !`) : ""))),
      h("button", { class: "btn pp-open", type: "button", onclick: () => close(false) }, "Continuer")));
    log.textContent = result.win ? "Case remportée !" : "Toute ton équipe est K.O.";
    commands.querySelector("button")?.focus();
  }

  function onKey(e) {
    if (document.querySelector(".overlay")) return;
    if (e.key === "Escape" && battle.over) close(false);
    const n = Number(e.key);
    if (!battle.over && !battle.mustSwitch && n >= 1 && n <= 4) act({ type: "move", index: n - 1 });
  }

  function close(fled) {
    document.removeEventListener("keydown", onKey, true);
    root.remove();
    previous?.focus?.();
    if (fled) toast("Tu as fui : la case reste à refaire.");
    renderExpedition();
  }

  document.addEventListener("keydown", onKey, true);
  document.body.append(root);
  log.textContent = battle.foes.length > 1 ? `${activeFoe(battle).name} vous barre la route !` : `Le boss ${activeFoe(battle).name} apparaît !`;
  draw();
}

/** Debug : oublie le chapitre en mémoire (après avoir changé de chapitre). */
export function resetExpeditionView() { chapterData = null; }
