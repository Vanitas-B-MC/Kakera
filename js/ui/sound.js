// Petits sons d'interface, synthétisés avec Web Audio (aucun fichier à télécharger).
// Coupés si le joueur a activé la sourdine (bouton haut-parleur de l'en-tête).
import { game, commit } from "../core/state.js";

let ctx = null;
let master = null;

function audio() {
  if (game.state.settings.mute) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.35;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function tone(freq, start, len, { type = "sine", vol = 0.3, slide = 0 } = {}) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + start;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(freq * slide, t + len);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
  osc.connect(gain).connect(master);
  osc.start(t);
  osc.stop(t + len + 0.05);
}

function swish(start = 0, len = 0.12, vol = 0.25) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + start;
  const buf = a.createBuffer(1, Math.floor(a.sampleRate * len), a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = a.createBufferSource();
  src.buffer = buf;
  const filter = a.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(900, t);
  filter.frequency.exponentialRampToValueAtTime(3200, t + len);
  const gain = a.createGain();
  gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(master);
  src.start(t);
}

const NOTES = { C5: 523.25, E5: 659.25, G5: 783.99, B5: 987.77, C6: 1046.5, E6: 1318.5, G6: 1568 };

/** Son d'une carte qui se retourne, selon sa rareté. */
export function playFlip(rarity) {
  swish();
  if (rarity === "rare") tone(NOTES.G5, 0.05, 0.18, { vol: 0.12 });
  if (rarity === "epique") [NOTES.C5, NOTES.E5, NOTES.G5].forEach((f, i) => tone(f, 0.05 + i * 0.07, 0.3, { type: "triangle", vol: 0.16 }));
  if (rarity === "legendaire") [NOTES.C5, NOTES.E5, NOTES.G5, NOTES.C6].forEach((f, i) => tone(f, 0.05 + i * 0.08, 0.5, { type: "triangle", vol: 0.2 }));
  if (rarity === "mythique") {
    [NOTES.C5, NOTES.E5, NOTES.G5, NOTES.B5, NOTES.E6, NOTES.G6].forEach((f, i) => tone(f, 0.05 + i * 0.07, 0.8, { type: "triangle", vol: 0.2 }));
    tone(130.8, 0.05, 1.2, { type: "sawtooth", vol: 0.06, slide: 2 });
  }
}

/** Ouverture d'un pack. */
export function playOpen() {
  swish(0, 0.35, 0.3);
  tone(220, 0, 0.35, { type: "triangle", vol: 0.1, slide: 3 });
}

export function playClick() { tone(880, 0, 0.05, { type: "square", vol: 0.04 }); }

export const isMuted = () => game.state.settings.mute;
export function toggleMute() {
  game.state.settings.mute = !game.state.settings.mute;
  commit();
  return game.state.settings.mute;
}

/** Coup porté (plus fort si super efficace ou critique), soin, K.O., victoire. */
export function playHit(strong = false) {
  swish(0, 0.08, 0.35);
  tone(strong ? 110 : 160, 0, 0.18, { type: "square", vol: strong ? 0.12 : 0.07, slide: 0.5 });
}
export function playHeal() { [NOTES.E5, NOTES.G5, NOTES.C6].forEach((f, i) => tone(f, i * 0.06, 0.25, { vol: 0.1 })); }
export function playFaint() { tone(300, 0, 0.6, { type: "sawtooth", vol: 0.08, slide: 0.3 }); }
export function playWin() { [NOTES.C5, NOTES.E5, NOTES.G5, NOTES.C6, NOTES.E6].forEach((f, i) => tone(f, i * 0.09, 0.4, { type: "triangle", vol: 0.16 })); }
