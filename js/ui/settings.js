// Écran « Paramètres » : filtres de contenu, sauvegarde.
import { GAME } from "../core/config.js";
import { sanitize } from "../core/store.js";
import { game, commit, replaceState } from "../core/state.js";
import { $, h, toast, confirmBox } from "./dom.js";

export function syncSettings() {
  const s = game.state.settings;
  $("#set-spoilers").checked = s.hideSpoilers;
  $("#set-ecchi").checked = s.hideEcchi;
  $("#set-adult").checked = s.hideAdult;
}

export function bindSettings() {
  const spoil = $("#set-spoilers");
  const ecchi = $("#set-ecchi");
  const adult = $("#set-adult");
  syncSettings();
  spoil.addEventListener("change", () => { game.state.settings.hideSpoilers = spoil.checked; commit(); });
  ecchi.addEventListener("change", () => { game.state.settings.hideEcchi = ecchi.checked; commit(); });
  adult.addEventListener("change", async () => {
    if (adult.checked) { game.state.settings.hideAdult = true; commit(); return; }
    adult.checked = true; // reste coché tant que le joueur n'a pas confirmé
    const ok = await confirmBox({
      title: "Êtes-vous sûr ?",
      text: "Les personnages issus d'œuvres classées « adulte » sur AniList pourront apparaître dans tes packs. Leurs images et les affiches de leurs œuvres sont analysées automatiquement avant d'être affichées ; en cas de doute, elles restent floutées.",
      checkbox: "Je confirme avoir 18 ans ou plus.",
      confirm: "Désactiver le filtre",
      danger: true
    });
    if (!ok) return;
    game.state.settings.hideAdult = false;
    adult.checked = false;
    commit();
  });

  $("#export").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(game.state, null, 1)], { type: "application/json" });
    const a = h("a", { href: URL.createObjectURL(blob), download: `${GAME.name.toLowerCase()}-sauvegarde.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
  $("#import").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const data = sanitize(JSON.parse(await file.text()));
      const ok = await confirmBox({
        title: "Importer une sauvegarde",
        text: `Ce fichier contient ${Object.keys(data.cards).length} carte(s). Il remplacera ta collection actuelle.`,
        confirm: "Importer",
        danger: true
      });
      if (!ok) return;
      replaceState(data);
      syncSettings();
      toast("Sauvegarde importée.");
    } catch {
      toast("Ce fichier n'est pas une sauvegarde valide.", "error");
    }
  });
  $("#reset").addEventListener("click", async () => {
    const ok = await confirmBox({
      title: "Tout effacer ?",
      text: "Ta collection, tes éclats et tes réglages seront supprimés de ce navigateur. C'est définitif.",
      confirm: "Tout effacer",
      danger: true
    });
    if (!ok) return;
    replaceState(null);
    syncSettings();
    toast("Collection remise à zéro.");
  });
}
