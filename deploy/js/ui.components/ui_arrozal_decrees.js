import { state } from "../state.js";
import { ARROZAL_DECREES_TEXTS } from "../assets/arrozal_decrees_texts.js";
import {
  DECREE_CATALOG,
  DECREE_LIMITS,
  ensureDecreeOffer,
  nextDecreeMilestone,
  pickDecree,
  rerollDecreeOffer,
} from "../utils/arrozal/decrees.js";
import { fmtNumero } from "../utils/formato.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { boton, escribe, rehaz } from "./ui_arrozal_tienda.js";
import { creaNodo, creaVentana } from "./ui_ventana.js";

const SVG_NS = "http://www.w3.org/2000/svg";

const SVG_PATHS = {
  spiral: "M12 2a10 10 0 1 0 10 10h-2a8 8 0 1 1-8-8V2zm0 4a6 6 0 0 0-6 6c0 3.3 2.7 6 6 6a4.5 4.5 0 0 0 4.5-4.5A3.2 3.2 0 0 0 13.3 10.3a2 2 0 0 0-2 2h1.6a.6.6 0 0 1 .6.6 1.5 1.5 0 0 1-1.5 1.5 4 4 0 0 1-4-4 4 4 0 0 1 4-4V6z",
  idle: "M12 3a9 9 0 1 0 8.5 11.9A7 7 0 0 1 11.1 3.1 9.1 9.1 0 0 0 12 3z",
  board: "M4 4h7v7H4V4zm9 0h7v7h-7V4zM4 13h7v7H4v-7zm9 0h7v7h-7v-7z",
  active: "M13 2L4.5 13.5h6L9.5 22 19.5 10.5h-6L13 2z",
  reroll: "M17.6 6.4A8 8 0 1 0 20 12h-2a6 6 0 1 1-1.8-4.2L14 10h6V4l-2.4 2.4z",
};

const td = () => ARROZAL_DECREES_TEXTS[state.currentLang] ?? ARROZAL_DECREES_TEXTS.es;

function buildSvg(name, className = "arz-decree-svg") {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", SVG_PATHS[name] || SVG_PATHS.spiral);
  path.setAttribute("fill", "currentColor");
  svg.append(path);
  return svg;
}

function formatMilestoneHint(t, milestone) {
  if (!milestone) return plantilla(t.maxReached, { m: fmtNumero(DECREE_LIMITS.maxPerRun) });
  const n = fmtNumero(milestone.target);
  if (milestone.kind === "buildings") return plantilla(t.nextBuildings, { n });
  if (milestone.kind === "orders") return plantilla(t.nextOrders, { n });
  return plantilla(t.nextPlots, { n });
}

export function createDecreesUI({ lee, di, alCambiar }) {
  let modalView = null;
  let lastBtnKey = "";

  const nodo = boton("arz-chip arz-decree-btn", "decrees-open", openModal);
  const labelNode = creaNodo("span", "arz-decree-label");
  const badgeNode = creaNodo("span", "arz-decree-badge arz-decree-hidden");
  nodo.append(buildSvg("spiral"), labelNode, badgeNode);

  function openModal() {
    const e = lee();
    if (!e) return;
    modalView?.close();
    if (e.decrees?.pending > 0 && !e.decrees.offer.length) {
      ensureDecreeOffer(e);
      alCambiar();
    }
    const t = td();
    const box = creaNodo("div", "arz-decree-modal");
    const win = creaVentana(t.title, t.close, "arz-ventana", () => {
      if (modalView?.box === box) modalView = null;
    });
    win.caja.append(box);
    modalView = { box, close: win.cerrar, key: "" };
    win.mostrar();
    renderModal(e);
  }

  function onPick(id) {
    const e = lee();
    if (!e || !pickDecree(e, id)) return;
    const t = td();
    const info = t.decrees[id];
    if (info) di(plantilla(t.pickedToast, { n: info.name }));
    alCambiar();
    actualiza();
  }

  function onReroll() {
    const e = lee();
    if (!e || !rerollDecreeOffer(e)) return;
    alCambiar();
    actualiza();
  }

  function renderModal(e) {
    if (!modalView) return;
    if (!modalView.box.isConnected) {
      modalView = null;
      return;
    }
    const d = e.decrees;
    if (d && d.pending > 0 && d.offer.length === 0) {
      ensureDecreeOffer(e);
      alCambiar();
    }
    const picked = d?.picked ?? [];
    const pending = d?.pending ?? 0;
    const offer = d?.offer ?? [];
    const rerolls = d?.rerolls ?? 0;
    const next = nextDecreeMilestone(e);
    const key = [
      state.currentLang,
      picked.join(","),
      pending,
      offer.join(","),
      rerolls,
      next?.id ?? "cap",
    ].join("|");
    if (key === modalView.key) return;
    modalView.key = key;

    const t = td();
    const top = creaNodo("div", "arz-decree-top");
    top.append(
      creaNodo("span", "arz-vacio-pill", plantilla(t.activeCount, { n: fmtNumero(picked.length), m: fmtNumero(DECREE_LIMITS.maxPerRun) })),
      creaNodo("span", "arz-ritmo", formatMilestoneHint(t, next)),
    );
    if (pending > 0) {
      top.append(creaNodo("span", "arz-vacio-pill arz-decree-pill-pending", plantilla(t.pendingCount, { n: fmtNumero(pending) })));
      const rerollBtn = boton("arz-chip arz-decree-reroll", "decree-reroll", onReroll);
      rerollBtn.append(buildSvg("reroll"), creaNodo("span", "", plantilla(t.reroll, { n: fmtNumero(rerolls) })));
      rerollBtn.disabled = rerolls <= 0;
      top.append(rerollBtn);
    }

    const intro = creaNodo("p", "arz-pacto-intro", t.intro);
    const children = [top, intro];

    if (pending > 0 && offer.length > 0) {
      const grid = creaNodo("div", "arz-decree-grid");
      for (const id of offer) {
        const entry = DECREE_CATALOG[id];
        const info = t.decrees[id];
        if (!entry || !info) continue;
        const card = boton("arz-decree-card arz-decree-card-enter", `decree-pick-${id}`, () => onPick(id));
        card.dataset.kind = entry.kind;
        const head = creaNodo("div", "arz-decree-card-head");
        const pill = creaNodo("span", "arz-decree-kind");
        pill.append(buildSvg(entry.kind, "arz-decree-kind-svg"), creaNodo("span", "", t.kinds[entry.kind]));
        head.append(pill);
        const descNode = creaNodo("span", "arz-decree-desc", info.desc);
        const fxKey = Object.keys(entry.effects)[0];
        if (fxKey) {
          descNode.dataset.stat = fxKey === "fissureBonus" ? "fissurePower" : fxKey;
          descNode.tabIndex = 0;
        }
        card.append(
          head,
          creaNodo("strong", "arz-decree-name", info.name),
          descNode,
          creaNodo("span", "arz-decree-pick", t.pick),
        );
        grid.append(card);
      }
      children.push(grid);
    }

    const activeBox = creaNodo("div", "arz-decree-active");
    activeBox.append(creaNodo("strong", "arz-decree-sub", t.activeSection));
    if (!picked.length) {
      activeBox.append(creaNodo("span", "arz-ritmo", t.emptyActive));
    } else {
      const list = creaNodo("div", "arz-decree-list");
      for (const id of picked) {
        const entry = DECREE_CATALOG[id];
        const info = t.decrees[id];
        if (!entry || !info) continue;
        const row = creaNodo("div", "arz-decree-item");
        row.dataset.kind = entry.kind;
        const pill = creaNodo("span", "arz-decree-kind");
        pill.append(buildSvg(entry.kind, "arz-decree-kind-svg"), creaNodo("span", "", t.kinds[entry.kind]));
        const meta = creaNodo("div", "arz-decree-item-info");
        const descNode = creaNodo("span", "arz-decree-desc", info.desc);
        const fxKey = Object.keys(entry.effects)[0];
        if (fxKey) {
          descNode.dataset.stat = fxKey === "fissureBonus" ? "fissurePower" : fxKey;
          descNode.tabIndex = 0;
        }
        meta.append(creaNodo("strong", "", info.name), descNode);
        row.append(pill, meta);
        list.append(row);
      }
      activeBox.append(list);
    }
    children.push(activeBox);

    const hadFocus = modalView.box.contains(document.activeElement);
    rehaz(modalView.box, ...children);
    if (hadFocus) {
      (modalView.box.querySelector("button:not([disabled])") ?? modalView.box.closest(".orders-modal"))?.focus?.();
    }
  }

  function actualiza() {
    const e = lee();
    if (!e) return;
    const pickedCount = e.decrees?.picked?.length ?? 0;
    const pending = e.decrees?.pending ?? 0;
    const btnKey = `${state.currentLang}|${pickedCount}|${pending}`;
    if (btnKey !== lastBtnKey) {
      lastBtnKey = btnKey;
      const t = td();
      escribe(
        labelNode,
        pickedCount > 0
          ? plantilla(t.buttonCount, { n: fmtNumero(pickedCount), m: fmtNumero(DECREE_LIMITS.maxPerRun) })
          : t.button,
      );
      nodo.classList.toggle("arz-decree-ready", pending > 0);
      badgeNode.classList.toggle("arz-decree-hidden", pending <= 0);
      escribe(badgeNode, pending > 0 ? plantilla(t.pendingBadge, { n: fmtNumero(pending) }) : "");
    }
    if (modalView) renderModal(e);
  }

  function traduce() {
    lastBtnKey = "";
    if (modalView) modalView.key = "";
    actualiza();
  }

  return {
    nodo,
    actualiza,
    traduce,
    desmonta() {
      modalView?.close();
      modalView = null;
    },
  };
}
