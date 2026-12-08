// Panneau de debug : chargé seulement en local (localhost / 127.0.0.1), quand on tape « debug » sur la page.
// Rien ici n'existe sur le site publié.
import { RARITIES, RARITY_BY_KEY, BOOSTER } from "../core/config.js";
import { PACKS } from "../core/catalog.js";

let panel = null;

export function toggle(api) {
  if (panel) { panel.remove(); panel = null; return; }
  panel = build(api);
  document.body.append(panel);
}

function build(api) {
  const { h, toast } = api;
  const fmt = new Intl.NumberFormat("fr-FR");
  const pct = (x) => `${(x * 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %`;
  const raritySelect = (withRandom) => h("select", { class: "dbg-input" },
    withRandom && h("option", { value: "" }, "Rareté aléatoire"),
    RARITIES.map((r) => h("option", { value: r.key }, r.label)));
  const section = (title, ...content) => h("details", { class: "dbg-sec", open: true }, h("summary", {}, title), ...content);
  const btn = (label, onclick, kind = "") => h("button", { class: `btn dbg-btn ${kind}`, type: "button", onclick }, label);
  const done = () => { api.save(); refreshInfo(); };

  /* Infos */
  const info = h("dl", { class: "dbg-info" });
  function refreshInfo() {
    const s = api.state;
    const rate = api.rateInfo();
    const th = s.thresholds;
    const rows = [
      ["Cartes", `${fmt.format(Object.keys(s.cards).length)} différentes`],
      ["Éclats", fmt.format(s.shards)],
      ["Packs gratuits", `${s.charges} / ${BOOSTER.maxCharges}`],
      ["Requêtes AniList", `${rate.used} / ${rate.limit} sur la dernière minute${rate.blockedFor ? ` · bloqué ${Math.ceil(rate.blockedFor / 1000)} s` : ""}`],
      ["Seuils (favoris)", th ? `100e : ${fmt.format(th.t100)} · 500e : ${fmt.format(th.t500)} · 5 000e : ${fmt.format(th.t5000)}` : "pas encore lus"],
      ["Plus grand ID", fmt.format(s.maxCharId)],
      ["Modération", moderationText()]
    ];
    info.replaceChildren(...rows.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]));
  }
  function moderationText() {
    const m = api.moderationInfo();
    const parts = [m.modelLoaded ? "modèle chargé" : "modèle pas chargé"];
    if (m.imageRoute) parts.push(m.imageRoute === "direct" ? "images lues sur AniList" : "images lues via le proxy");
    if (m.queued) parts.push(`${m.queued} en attente`);
    if (m.retryIn) parts.push(`nouvel essai dans ${Math.ceil(m.retryIn / 1000)} s`);
    if (m.lastError) parts.push(`dernière erreur : ${m.lastError.message}`);
    return parts.join(" · ");
  }
  refreshInfo();
  const timer = setInterval(() => { if (!panel?.isConnected) clearInterval(timer); else refreshInfo(); }, 1000);

  /* Ressources */
  const resources = section("Ressources",
    h("div", { class: "dbg-row" },
      btn("+1 000 éclats", () => { api.state.shards += 1000; done(); }),
      btn("+10 000 éclats", () => { api.state.shards += 10000; done(); })),
    h("div", { class: "dbg-row" },
      btn("Remplir les packs", () => { api.state.charges = BOOSTER.maxCharges; api.state.chargeAt = 0; done(); }),
      btn("Vider les packs", () => { api.state.charges = 0; api.state.chargeAt = Date.now() + BOOSTER.cooldownMs; done(); }),
      btn("Rendre les cases d'Expédition du jour", () => { api.resetDailyCases(); refreshInfo(); toast("Cases du jour remises à zéro."); }),
      btn("Pack dans 10 s", () => { if (api.state.charges >= BOOSTER.maxCharges) api.state.charges--; api.state.chargeAt = Date.now() + 10000; done(); })));

  /* Packs */
  const packRarity = raritySelect(true);
  const packType = h("select", { class: "dbg-input", "aria-label": "Type de pack" }, PACKS.map((p) => h("option", { value: p.id }, p.name)));
  const batchCount = h("input", { class: "dbg-input dbg-num", type: "number", min: "1", max: "100", value: "30", "aria-label": "Nombre de packs" });
  const packs = section("Packs (gratuits, sans toucher à la réserve)",
    h("div", { class: "dbg-row" }, packType, packRarity),
    h("div", { class: "dbg-row" },
      btn("Ouvrir ×1", () => api.openPack(packRarity.value || null, 1, packType.value)),
      btn(`Ouvrir ×${BOOSTER.multi}`, () => api.openPack(packRarity.value || null, BOOSTER.multi, packType.value))),
    h("div", { class: "dbg-row" }, batchCount, btn("packs sans animation", async (e) => {
      const n = Math.min(100, Math.max(1, Number(batchCount.value) || 1));
      const label = e.target.textContent;
      e.target.disabled = true;
      const tally = Object.fromEntries(RARITIES.map((r) => [r.key, 0]));
      let news = 0;
      let cards = 0;
      try {
        // 10 packs par requête : 100 packs = 10 requêtes seulement.
        for (let done10 = 0; done10 < n; done10 += BOOSTER.multi) {
          const count = Math.min(BOOSTER.multi, n - done10);
          e.target.textContent = `Packs ${done10 + 1}-${done10 + count} / ${n}…`;
          const picked = await api.drawPacks(packRarity.value || null, count, packType.value);
          for (const { c, rarity } of picked) {
            if (api.blockedBySettings(c)) continue;
            if (api.grant(c, rarity).isNew) news++;
            tally[rarity]++;
            cards++;
          }
          api.state.stats.boosters += count;
          done();
        }
        const perPack = (k) => (tally[k] / n).toLocaleString("fr-FR", { maximumFractionDigits: 2 });
        toast(`${n} packs, ${cards} cartes : ${RARITIES.map((r) => `${tally[r.key]} ${r.label} (${perPack(r.key)}/pack)`).join(", ")} · ${news} nouvelle(s).`);
      } catch (err) {
        toast(err.message, "error");
      } finally {
        e.target.disabled = false;
        e.target.textContent = label;
      }
    })),
    h("p", { class: "muted small" }, "Les tirages sans animation donnent le vrai nombre de Rares par pack avec les données d'AniList : environ 2,2 attendues."));

  /* Donner un personnage */
  const query = h("input", { class: "dbg-input grow", type: "search", placeholder: "Nom ou ID AniList (ex. Frieren, 176754)" });
  const results = h("div", { class: "dbg-results" });
  async function runSearch() {
    const q = query.value.trim();
    if (!q) return;
    results.replaceChildren(h("p", { class: "muted small" }, "Recherche…"));
    try {
      if (!api.state.thresholds) api.setThresholds(await api.fetchThresholds());
      const ids = q.split(/[\s,;]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0);
      const list = ids.length && ids.length === q.split(/[\s,;]+/).length ? await api.byId(ids) : await api.search(q);
      if (!list.length) { results.replaceChildren(h("p", { class: "muted small" }, "Aucun résultat.")); return; }
      results.replaceChildren(...list.map((c) => {
        const sel = raritySelect(false);
        sel.value = api.rarityOf(c);
        const owned = api.state.cards[c.id];
        return h("div", { class: "dbg-result" },
          c.img ? h("img", { src: c.img, alt: "", referrerpolicy: "no-referrer", loading: "lazy" }) : h("span", { class: "dbg-noimg" }, "?"),
          h("div", { class: "dbg-result-text" },
            h("b", {}, c.name),
            h("span", { class: "muted small" }, `${c.series || "?"} · ${fmt.format(c.favs)} favoris · ID ${c.id}${c.adult ? " · adulte" : ""}${c.ecchi ? " · ecchi" : ""}${owned ? ` · possédé ×${owned.count}` : ""}`)),
          sel,
          (() => {
            const refusal = api.blockedBySettings(c);
            const b = btn("Donner", () => {
              try {
                const { card } = api.grant(c, sel.value);
                done();
                toast(`${card.name} ajouté (${RARITY_BY_KEY[card.rarity].label}, ×${card.count}).`);
              } catch (err) { toast(err.message, "error"); }
            }, "primary");
            if (refusal) { b.disabled = true; b.title = refusal; }
            return b;
          })());
      }));
    } catch (err) {
      results.replaceChildren(h("p", { class: "muted small" }, err.message));
    }
  }
  query.addEventListener("keydown", (e) => { if (e.key === "Enter") runSearch(); });
  const give = section("Donner un personnage",
    h("div", { class: "dbg-row" }, query, btn("Chercher", runSearch)),
    h("p", { class: "muted small" }, "La rareté proposée suit les règles du jeu ; tu peux la changer avant de donner la carte. Plusieurs ID séparés par des virgules marchent aussi."),
    results);

  /* Taux */
  const simOut = h("div", {});
  const rates = section("Vérifier les taux",
    h("div", { class: "dbg-row" }, btn("Simuler 100 000 packs", () => {
      const N = 100000;
      const hit = Object.fromEntries(RARITIES.map((r) => [r.key, 0]));
      const cards = { ...hit };
      for (let i = 0; i < N; i++) {
        const seen = new Set();
        for (let j = 0; j < BOOSTER.size; j++) { const k = api.rollRarity().key; cards[k]++; seen.add(k); }
        for (const k of seen) hit[k]++;
      }
      simOut.replaceChildren(h("table", { class: "dbg-table" },
        h("thead", {}, h("tr", {}, h("th", {}, "Rareté"), h("th", {}, "Pack (prévu)"), h("th", {}, "Pack (simulé)"), h("th", {}, "Par carte"))),
        h("tbody", {}, RARITIES.map((r) => h("tr", { class: `r-${r.key}` },
          h("th", {}, r.label), h("td", {}, pct(r.packChance)), h("td", {}, pct(hit[r.key] / N)), h("td", {}, pct(cards[r.key] / (N * BOOSTER.size))))))));
    })),
    h("p", { class: "muted small" }, "Tirage des raretés seul, sans requête AniList."),
    simOut);

  /* Remise à zéro */
  const diag = h("div", { class: "dbg-diag" });
  const danger = section("Modération et remise à zéro",
    h("div", { class: "dbg-row" },
      btn("Vider la collection", () => {
        if (!confirm("Vider la collection ? (réglages et éclats conservés)")) return;
        api.state.cards = {};
        api.state.seriesTotals = {};
        done();
      }, "danger"),
      btn("Oublier les analyses d'images", () => { api.forgetVerdicts(); refreshInfo(); toast("Les images adultes seront réanalysées."); }),
      btn(api.imageTest ? "Mode TEST des images : activé" : "Mode TEST des images : désactivé", (e) => {
        api.setImageTest(!api.imageTest);
        e.target.textContent = api.imageTest ? "Mode TEST des images : activé" : "Mode TEST des images : désactivé";
        toast(api.imageTest ? "Les images d'œuvres adultes portent maintenant une étiquette TEST." : "Étiquettes TEST retirées.");
      }),
      btn("Tester la modération", async (e) => {
        const card = Object.values(api.state.cards).find((c) => c.adult && c.img) || Object.values(api.state.cards).find((c) => c.img);
        if (!card) return toast("Il faut au moins une carte pour tester.");
        e.target.disabled = true;
        diag.replaceChildren(h("p", { class: "muted small" }, `Test sur ${card.name}…`));
        const steps = await api.diagnose(card.img);
        diag.replaceChildren(h("p", { class: "small" }, `Test sur ${card.name} :`), h("ul", { class: "dbg-steps" }, steps.map((t) => h("li", {}, t))));
        e.target.disabled = false;
        refreshInfo();
      }),
      btn("Relire les seuils", async () => {
        try { api.setThresholds(await api.fetchThresholds()); done(); toast("Seuils mis à jour."); } catch (err) { toast(err.message, "error"); }
      })),
    diag);

  /* Seuils de modération */
  const table = h("div", { class: "dbg-analyses" });
  const sliders = ["hentai", "porn", "sexy"].map((k) => {
    const out = h("output", { class: "mono" }, `${Math.round(api.modThresholds[k] * 100)} %`);
    const input = h("input", { type: "range", min: "0.05", max: "1", step: "0.05", value: String(api.modThresholds[k]), "aria-label": `Seuil ${k}` });
    input.addEventListener("input", () => {
      out.textContent = `${Math.round(Number(input.value) * 100)} %`;
      api.setModThresholds({ [k]: Number(input.value) });
      renderAnalyses();
    });
    return h("label", { class: "dbg-slider" }, h("span", {}, `Bloquer si ${k[0].toUpperCase() + k.slice(1)} ≥`), input, out);
  });
  function renderAnalyses() {
    const list = api.analyses();
    if (!list.length) { table.replaceChildren(h("p", { class: "muted small" }, "Aucune image adulte analysée pour l'instant.")); return; }
    const nameOf = (key) => {
      const [kind, id] = key.split(":");
      if (kind === "card") return api.state.cards[id]?.name || `Carte ${id}`;
      return `Affiche · ${Object.values(api.state.cards).find((c) => String(c.seriesId) === id)?.series || id}`;
    };
    const shown = list.filter((a) => !a.allowed || a.manual).length;
    table.replaceChildren(
      h("p", { class: "small" }, `${list.length} image(s) analysée(s) · ${list.length - shown} affichée(s) · ${shown} floutée(s)`),
      h("div", { class: "dbg-scroll" }, h("table", { class: "dbg-table" },
        h("thead", {}, h("tr", {}, h("th", {}, "Image"), ...api.CLASSES.map((c) => h("th", {}, c.slice(0, 4))), h("th", {}, ""))),
        h("tbody", {}, list.map((a) => h("tr", { class: a.allowed && !a.manual ? "" : "dbg-blocked" },
          h("th", { title: a.key }, nameOf(a.key)),
          ...a.scores.map((v) => h("td", {}, Math.round(v * 100))),
          h("td", {}, a.manual ? "masquée" : a.allowed ? "✔" : "✘")))))));
  }
  renderAnalyses();
  const moderation = section("Seuils de modération (images adultes)",
    h("p", { class: "muted small" }, "Scores NSFWJS en %. Changer un seuil s'applique tout de suite, sans nouvelle analyse, jusqu'au rechargement de la page. Pour le garder, reporte la valeur dans MODERATION (js/core/config.js)."),
    ...sliders,
    table);

  return h("aside", { class: "dbg", "aria-label": "Panneau de debug" },
    h("header", { class: "dbg-head" },
      h("b", {}, "Debug"),
      h("span", { class: "muted small" }, "local uniquement · retape « debug » pour fermer"),
      h("button", { class: "modal-x dbg-x", type: "button", "aria-label": "Fermer", onclick: () => toggle(api) }, "✕")),
    info, resources, packs, give, rates, moderation, danger);
}
