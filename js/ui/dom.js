// Outils d'affichage communs : création d'éléments, notifications, fenêtres.

export const $ = (sel, root = document) => root.querySelector(sel);
export const fmt = new Intl.NumberFormat("fr-FR");
export const pct = (x) => `${(x * 100).toLocaleString("fr-FR", { maximumFractionDigits: x < 0.01 ? 2 : 1 })} %`;

/** h("div", { class: "x", onclick: fn }, enfants…) : crée un élément. Les enfants false/null sont ignorés. */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const child of children.flat(Infinity)) {
    if (child === false || child == null) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

export function toast(message, kind = "info") {
  const box = $("#toasts");
  // Même message déjà affiché : inutile d'empiler les copies (elles couvrent les boutons).
  if ([...box.children].some((t) => t.dataset.msg === message && !t.classList.contains("out"))) return;
  const el = h("div", { class: `toast toast-${kind}`, role: kind === "error" ? "alert" : "status" }, message);
  el.dataset.msg = message;
  box.append(el);
  setTimeout(() => el.classList.add("out"), 4200);
  setTimeout(() => el.remove(), 4800);
}

/* ---------- Fenêtres ---------- */

const openModals = []; // seule la fenêtre du dessus réagit à Échap

export function modal({ title, body, actions = [], wide = false, className = "", onClose }) {
  const previous = document.activeElement;
  const dialog = h("div", { class: `modal${wide ? " modal-wide" : ""} ${className}`, role: "dialog", "aria-modal": "true", "aria-label": title });
  const close = () => {
    overlay.remove();
    openModals.splice(openModals.indexOf(dialog), 1);
    document.removeEventListener("keydown", onKey, true);
    previous?.focus?.();
    onClose?.();
  };
  const onKey = (e) => { if (e.key === "Escape" && openModals.at(-1) === dialog) { e.stopPropagation(); close(); } };
  const overlay = h("div", { class: "overlay", onclick: (e) => { if (e.target === overlay) close(); } }, dialog);
  dialog.append(...[
    h("button", { class: "modal-x", type: "button", "aria-label": "Fermer", onclick: close }, "✕"),
    title && h("h2", { class: "modal-title" }, title),
    body,
    actions.length > 0 && h("div", { class: "modal-actions" }, actions.map((a) => {
      const b = h("button", { class: `btn ${a.kind || ""}`, type: "button" }, a.label);
      b.addEventListener("click", () => { if (a.onClick?.(b) !== false) close(); });
      if (a.disabled) b.disabled = true;
      if (a.ref) a.ref(b);
      return b;
    }))
  ].filter(Boolean));
  document.body.append(overlay);
  openModals.push(dialog);
  document.addEventListener("keydown", onKey, true);
  (dialog.querySelector(".modal-actions .btn:not([disabled])") || dialog.querySelector(".modal-x")).focus();
  return close;
}

export function confirmBox({ title, text, confirm = "Confirmer", danger = false, checkbox }) {
  return new Promise((resolve) => {
    let ok = false;
    let confirmBtn;
    const body = h("div", { class: "modal-body" }, h("p", {}, text));
    if (checkbox) {
      const input = h("input", { type: "checkbox", id: "confirm-check" });
      input.addEventListener("change", () => { confirmBtn.disabled = !input.checked; });
      body.append(h("label", { class: "check", for: "confirm-check" }, input, h("span", {}, checkbox)));
    }
    modal({
      title,
      body,
      onClose: () => resolve(ok),
      actions: [
        { label: "Annuler" },
        { label: confirm, kind: danger ? "danger" : "primary", disabled: !!checkbox, ref: (b) => { confirmBtn = b; }, onClick: () => { ok = true; } }
      ]
    });
  });
}
