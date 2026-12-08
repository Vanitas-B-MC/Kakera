// Moteur de combat de l'Expédition, au tour par tour façon Pokémon. Aucun accès à la page.
// Chaque personnage a un type, des statistiques (selon sa rareté, son niveau et son identifiant)
// et 4 attaques avec des PP. On choisit une attaque ou on change de personnage ; le plus rapide agit en premier.

export const TYPES = {
  feu: { label: "Feu", icon: "🔥", strong: ["plante"] },
  eau: { label: "Eau", icon: "💧", strong: ["feu"] },
  plante: { label: "Plante", icon: "🌿", strong: ["eau"] },
  foudre: { label: "Foudre", icon: "⚡", strong: ["eau"] },
  ombre: { label: "Ombre", icon: "🌑", strong: ["lumiere"] },
  lumiere: { label: "Lumière", icon: "✨", strong: ["ombre"] }
};
const TYPE_KEYS = Object.keys(TYPES);

const MOVE_NAMES = {
  feu: ["Flammèche", "Brasier"],
  eau: ["Vague", "Torrent"],
  plante: ["Fouet liane", "Tempête florale"],
  foudre: ["Étincelle", "Fulgurance"],
  ombre: ["Griffe d'ombre", "Éclipse"],
  lumiere: ["Rayon", "Jugement"]
};
const UTILITIES = [
  { name: "Concentration", kind: "atkUp", desc: "Attaque ×1,5 pendant 3 tours" },
  { name: "Garde", kind: "defUp", desc: "Défense ×1,5 pendant 3 tours" },
  { name: "Soin", kind: "heal", desc: "Rend 35 % des PV" }
];

export const RARITY_LEVEL = { commune: 1, rare: 3, epique: 6, legendaire: 9, mythique: 12 };
export const XP_PER_LEVEL = 100;
export const MAX_BONUS_LEVEL = 20;

/** Multiplicateur de type d'une attaque contre un défenseur. */
export function effectiveness(moveType, targetType) {
  if (!moveType || !TYPES[moveType]) return 1;
  if (TYPES[moveType].strong.includes(targetType)) return 1.5;
  if (TYPES[targetType]?.strong.includes(moveType)) return 0.67;
  return 1;
}

/** Petit générateur pseudo-aléatoire déterministe (mêmes stats pour un même personnage). */
function hash(n) {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

/**
 * Crée un combattant à partir d'une carte (ou d'un personnage ennemi).
 * level : niveau final (rareté + expérience pour le joueur, chapitre + case pour l'ennemi).
 */
export function makeFighter(c, level, { boss = false } = {}) {
  const seed = hash(c.id);
  const type = TYPE_KEYS[seed % TYPE_KEYS.length];
  const [mid, big] = MOVE_NAMES[type];
  const util = UTILITIES[(seed >>> 8) % UTILITIES.length];
  const mult = boss ? 1.15 : 1;
  const maxHp = Math.round((50 + level * 9 + (seed >>> 4) % 15) * (boss ? 1.6 : 1));
  return {
    id: c.id,
    name: c.name,
    img: c.img,
    adult: !!c.adult,
    rarity: c.rarity,
    series: c.series,
    type,
    level,
    boss,
    maxHp,
    hp: maxHp,
    atk: Math.round((14 + level * 3 + (seed >>> 10) % 6) * mult),
    def: Math.round((12 + level * 2.5 + (seed >>> 14) % 6) * mult),
    spd: Math.round(10 + level * 1.5 + (seed >>> 18) % 12),
    buffs: { atk: 0, def: 0 },
    moves: [
      { name: "Frappe", type: null, power: 40, acc: 100, pp: Infinity, maxPp: Infinity, kind: "hit" },
      { name: mid, type, power: 60, acc: 95, pp: 10, maxPp: 10, kind: "hit" },
      { name: big, type, power: 90, acc: 80, pp: 3, maxPp: 3, kind: "hit" },
      { ...util, type: null, power: 0, acc: 100, pp: 2, maxPp: 2 }
    ]
  };
}

/** Niveau d'une carte du joueur : rareté + expérience. */
export function playerLevel(card, xp = 0) {
  return (RARITY_LEVEL[card.rarity] || 1) + Math.min(MAX_BONUS_LEVEL, Math.floor(xp / XP_PER_LEVEL));
}

/* ---------- Combat ---------- */

/**
 * Nouveau combat. team : combattants du joueur (1 à 3), waves : ennemis à battre l'un après l'autre.
 */
export function newBattle(team, waves) {
  return { team, active: 0, foes: waves, foe: 0, turn: 1, mustSwitch: false, over: null };
}

export const alive = (f) => f && f.hp > 0;
export const activeFighter = (b) => b.team[b.active];
export const activeFoe = (b) => b.foes[b.foe];

function damage(user, target, move, rand) {
  const atk = user.atk * (user.buffs.atk > 0 ? 1.5 : 1);
  const def = target.def * (target.buffs.def > 0 ? 1.5 : 1);
  const eff = effectiveness(move.type, target.type);
  const crit = rand() < 0.0625;
  const roll = 0.85 + rand() * 0.15;
  const dmg = Math.max(1, Math.round((move.power * (atk / def) * 0.45 + 2) * eff * roll * (crit ? 1.5 : 1)));
  return { dmg, eff, crit };
}

/** Applique une attaque ; renvoie les événements pour l'affichage. */
function useMove(user, target, move, side, rand) {
  const events = [];
  if (move.pp !== Infinity) move.pp--;
  events.push({ kind: "use", side, text: `${user.name} utilise ${move.name} !` });
  if (move.kind === "heal") {
    const before = user.hp;
    user.hp = Math.min(user.maxHp, user.hp + Math.round(user.maxHp * 0.35));
    events.push({ kind: "heal", side, who: user, hpAfter: user.hp, amount: user.hp - before, text: `${user.name} récupère ${user.hp - before} PV.` });
    return events;
  }
  if (move.kind === "atkUp" || move.kind === "defUp") {
    const stat = move.kind === "atkUp" ? "atk" : "def";
    user.buffs[stat] = 3;
    events.push({ kind: "buff", side, text: `${stat === "atk" ? "L'attaque" : "La défense"} de ${user.name} augmente !` });
    return events;
  }
  if (rand() * 100 >= move.acc) {
    events.push({ kind: "miss", side, text: `${user.name} rate son attaque !` });
    return events;
  }
  const { dmg, eff, crit } = damage(user, target, move, rand);
  target.hp = Math.max(0, target.hp - dmg);
  events.push({ kind: "hit", side, target: side === "player" ? "foe" : "player", who: target, hpAfter: target.hp, dmg, eff, crit,
    text: crit ? "Coup critique !" : "" });
  if (eff > 1) events.push({ kind: "info", text: "C'est super efficace !" });
  if (eff < 1) events.push({ kind: "info", text: "Ce n'est pas très efficace…" });
  if (target.hp === 0) events.push({ kind: "faint", side: side === "player" ? "foe" : "player", text: `${target.name} est K.O. !` });
  return events;
}

/** Choix de l'ennemi : se soigne s'il est bas, sinon l'attaque la plus forte (avec un peu de hasard). */
export function foeChoice(foe, target, rand = Math.random) {
  const usable = foe.moves.map((m, i) => ({ m, i })).filter(({ m }) => m.pp > 0);
  const heal = usable.find(({ m }) => m.kind === "heal");
  if (heal && foe.hp < foe.maxHp * 0.35 && rand() < 0.7) return heal.i;
  const buff = usable.find(({ m }) => m.kind === "atkUp" || m.kind === "defUp");
  if (buff && foe.buffs.atk === 0 && foe.buffs.def === 0 && foe.hp > foe.maxHp * 0.7 && rand() < 0.25) return buff.i;
  const hits = usable.filter(({ m }) => m.kind === "hit");
  hits.sort((a, b) => b.m.power * effectiveness(b.m.type, target.type) * b.m.acc - a.m.power * effectiveness(a.m.type, target.type) * a.m.acc);
  return (rand() < 0.75 ? hits[0] : hits[Math.floor(rand() * hits.length)]).i;
}

function tickBuffs(f) {
  if (f.buffs.atk > 0) f.buffs.atk--;
  if (f.buffs.def > 0) f.buffs.def--;
}

/** Passe à l'ennemi suivant s'il y en a un. */
function nextFoe(b, events) {
  if (b.foe + 1 < b.foes.length) {
    b.foe++;
    events.push({ kind: "foeIn", index: b.foe, text: `${activeFoe(b).name} entre en scène !` });
  } else {
    b.over = "win";
    events.push({ kind: "win", text: "Case remportée !" });
  }
}

/**
 * Joue un tour. action = { type: "move", index } ou { type: "switch", to }.
 * Renvoie la liste d'événements, dans l'ordre, pour l'affichage.
 */
export function playTurn(b, action, rand = Math.random) {
  const events = [];
  if (b.over) return events;

  // Changement forcé après un K.O. : ne coûte pas de tour.
  if (b.mustSwitch) {
    if (action.type !== "switch" || !alive(b.team[action.to])) return events;
    b.active = action.to;
    b.mustSwitch = false;
    events.push({ kind: "switch", side: "player", index: b.active, text: `À toi, ${activeFighter(b).name} !` });
    return events;
  }

  const me = activeFighter(b);
  const foe = activeFoe(b);
  const foeMove = foe.moves[foeChoice(foe, me, rand)];

  const playerAct = () => {
    if (action.type === "switch") {
      if (!alive(b.team[action.to]) || action.to === b.active) return;
      b.active = action.to;
      events.push({ kind: "switch", side: "player", index: b.active, text: `Reviens, ${me.name} ! À toi, ${activeFighter(b).name} !` });
      return;
    }
    const move = me.moves[action.index];
    if (!move || move.pp <= 0) return;
    events.push(...useMove(me, foe, move, "player", rand));
  };
  const foeAct = () => {
    if (!alive(foe)) return;
    const target = activeFighter(b);
    if (!alive(target)) return;
    events.push(...useMove(foe, target, foeMove, "foe", rand));
  };

  const playerFirst = action.type === "switch" || me.spd > foe.spd || (me.spd === foe.spd && rand() < 0.5);
  if (playerFirst) { playerAct(); if (alive(activeFighter(b))) foeAct(); }
  else { foeAct(); if (alive(me)) playerAct(); }

  tickBuffs(activeFighter(b));
  tickBuffs(foe);
  b.turn++;

  if (!alive(foe)) nextFoe(b, events);
  if (!b.over && !alive(activeFighter(b))) {
    if (b.team.some(alive)) {
      b.mustSwitch = true;
      events.push({ kind: "mustSwitch", text: "Choisis ton prochain personnage." });
    } else {
      b.over = "lose";
      events.push({ kind: "lose", text: "Toute ton équipe est K.O. …" });
    }
  }
  return events;
}
