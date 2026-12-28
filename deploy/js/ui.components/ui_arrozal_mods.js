import { state } from "../state.js";
import { ARROZAL_MODS_TEXTS } from "../assets/arrozal_mods_texts.js";
import {
  auraCapacityBonus,
  dissolveDuplicateMods,
  equipMod,
  installReactor,
  MOD_CATALOG,
  MOD_LIMITS,
  MOD_ORDER,
  MOD_POLARITIES,
  modCapacity,
  modUpgradeCost,
  polarizeModSlot,
  previewModDelta,
  slotModCost,
  spareModCopies,
  switchModConfig,
  transmuteMods,
  upgradeMod,
} from "../utils/arrozal/mods.js";
import { fmtNumero } from "../utils/formato.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { barra, boton, escribe, llena, rehaz } from "./ui_arrozal_tienda.js";
import { creaNodo, creaVentana } from "./ui_ventana.js";

const SVG_NS = "http://www.w3.org/2000/svg";

const SVG_PATHS = {
  hex: "M12 2l8.5 5v10L12 22l-8.5-5V7L12 2zm0 4.2L7 9.1v5.8l5 2.9 5-2.9V9.1l-5-2.9z",
};

const tm = () => ARROZAL_MODS_TEXTS[state.currentLang] ?? ARROZAL_MODS_TEXTS.es;

function buildSvg(name, className = "arz-mod-svg") {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", SVG_PATHS[name] || SVG_PATHS.hex);
  path.setAttribute("fill", "currentColor");
  path.setAttribute("fill-rule", "evenodd");
  svg.append(path);
  return svg;
}

function createImg(src, className, size) {
  const img = creaNodo("img", className);
  img.src = src;
  img.alt = "";
  img.setAttribute("aria-hidden", "true");
  img.width = size;
  img.height = size;
  img.loading = "lazy";
  img.decoding = "async";
  return img;
}

function createRankPips(rank, maxRank) {
  const wrap = creaNodo("span", "arz-mod-pips");
  wrap.setAttribute("aria-hidden", "true");
  for (let i = 0; i < maxRank; i++) {
    const active = i < rank;
    wrap.append(
      createImg(
        active ? "assets/mod_frame/rank_slot_active.webp" : "assets/mod_frame/rank_slot_empty.webp",
        `arz-mod-pip${active ? " arz-mod-pip-active" : ""}`,
        10,
      ),
    );
  }
  return wrap;
}

function polarityIcon(polarity, alt = "") {
  const img = creaNodo("img", "arz-mod-polarity-img");
  img.src = `assets/mod_frame/polarity_${polarity}.webp`;
  img.alt = alt;
  img.width = 16;
  img.height = 16;
  img.decoding = "async";
  return img;
}

function formatPct(value) {
  const pct = Math.round(value * 100);
  return `${pct < 0 ? "−" : "+"}${fmtNumero(Math.abs(pct))} %`;
}

function formatDeltaSummary(t, delta) {
  const parts = [];
  for (const [key, val] of Object.entries(delta)) {
    if (Math.abs(val) < 1e-6) continue;
    parts.push(`${formatPct(val)} ${t.effects[key] ?? key}`);
  }
  if (!parts.length) return t.deltaNone;
  return `${t.deltaPrefix} ${parts.join(", ")}`;
}

function formatModEffects(t, modId, rank) {
  const mod = MOD_CATALOG[modId];
  if (!mod) return "";
  const scale = rank + 1;
  return Object.entries(mod.effects)
    .map(([key, val]) => `${formatPct(val * scale)} ${t.effects[key] ?? key}`)
    .join(" · ");
}

function polarityMatchState(slotPolarity, modId) {
  if (!slotPolarity || !modId || !MOD_CATALOG[modId]) return "neutral";
  return slotPolarity === MOD_CATALOG[modId].polarity ? "match" : "mismatch";
}

function renderCapacity(t, cap) {
  const wrap = creaNodo("div", "arz-mod-cap");
  wrap.dataset.stat = "modCapacity";
  wrap.tabIndex = 0;
  const label = creaNodo(
    "span",
    "arz-mod-cap-text",
    plantilla(t.capacity, { u: fmtNumero(cap.used), m: fmtNumero(cap.max) }),
  );
  const meter = barra();
  meter.classList.add("arz-mod-cap-bar");
  llena(meter, cap.max > 0 ? cap.used / cap.max : 0);
  if (cap.used > cap.max) wrap.classList.add("arz-mod-cap-over");
  wrap.append(label, meter);
  return wrap;
}

export function createModsUI({ lee, di, alCambiar }) {
  let modalView = null;
  let selectedSlot = 0;
  let lastBtnKey = "";

  const nodo = boton("arz-chip arz-mod-btn", "mods-open", openModal);
  const labelNode = creaNodo("span", "arz-mod-btn-label");
  const capBadge = creaNodo("span", "arz-mod-btn-badge");
  nodo.append(buildSvg("hex"), labelNode, capBadge);

  function notifyAndRefresh(msg) {
    if (msg) di(msg);
    alCambiar();
    actualiza();
  }

  function openModal() {
    const e = lee();
    if (!e) return;
    modalView?.close();
    const t = tm();
    const box = creaNodo("div", "arz-mod-modal");
    const win = creaVentana(t.title, t.close, "arz-ventana", () => {
      if (modalView?.box === box) modalView = null;
    });
    win.caja.append(box);
    modalView = { box, close: win.cerrar, key: "" };
    win.mostrar();
    renderModal(e);
  }

  function onSwitchConfig(idx) {
    const e = lee();
    if (!e || !switchModConfig(e, idx)) return;
    notifyAndRefresh(null);
  }

  function onInstallReactor() {
    const e = lee();
    if (!e || !installReactor(e)) return;
    notifyAndRefresh(tm().reactorToast);
  }

  function onPolarize(slotIdx, polarity) {
    const e = lee();
    if (!e || !polarizeModSlot(e, slotIdx, polarity)) return;
    notifyAndRefresh(plantilla(tm().polarizeDone, { p: tm().polarities[polarity] ?? polarity }));
  }

  function onEquip(slotIdx, modId) {
    const e = lee();
    if (!e || !equipMod(e, slotIdx, modId)) return;
    const t = tm();
    notifyAndRefresh(modId ? plantilla(t.equippedToast, { n: t.mods[modId]?.name ?? modId }) : null);
  }

  function onUpgrade(modId) {
    const e = lee();
    if (!e || !upgradeMod(e, modId)) return;
    const t = tm();
    notifyAndRefresh(plantilla(t.upgradedToast, { n: t.mods[modId]?.name ?? modId, r: e.mods.ranks[modId] ?? 0 }));
  }

  function onDissolveAll() {
    const e = lee();
    if (!e) return;
    const res = dissolveDuplicateMods(e);
    if (!res.dissolved) return;
    notifyAndRefresh(plantilla(tm().dissolvedToast, { n: fmtNumero(res.dissolved), e: fmtNumero(res.endo) }));
  }

  function onTransmute() {
    const e = lee();
    if (!e) return;
    const res = transmuteMods(e);
    if (!res) return;
    const t = tm();
    const name = t.mods[res.modId]?.name ?? res.modId;
    const msg = res.isNew
      ? plantilla(t.transmuteNewToast, { n: name })
      : plantilla(t.transmuteDupToast, { n: name, e: fmtNumero(res.bonusEndo) });
    notifyAndRefresh(msg);
  }

  function buildSlotCard(t, e, slotIdx, cfg) {
    const m = e.mods;
    const isAura = slotIdx === -1;
    const modId = isAura ? cfg.aura : cfg.slots[slotIdx];
    const slotPolarity = isAura ? m.auraPolarity : m.polarities[slotIdx];
    const match = polarityMatchState(slotPolarity, modId);
    const selected = selectedSlot === slotIdx;
    const classes = `arz-mod-slot${isAura ? " arz-mod-slot-aura" : ""}${selected ? " arz-mod-slot-selected" : ""}${modId && MOD_CATALOG[modId]?.corrupted ? " arz-mod-corrupted" : ""}`;
    const btn = boton(classes, isAura ? "mod-slot-aura" : `mod-slot-${slotIdx}`, () => {
      selectedSlot = slotIdx;
      const cur = lee();
      if (cur) renderModal(cur);
    });
    btn.dataset.match = match;
    btn.setAttribute("aria-pressed", String(selected));

    const head = creaNodo("div", "arz-mod-slot-head");
    const slotTag = creaNodo("span", "arz-mod-slot-tag", isAura ? t.auraLabel : plantilla(t.slotLabel, { n: slotIdx + 1 }));
    head.append(slotTag);
    if (slotPolarity) {
      head.append(polarityIcon(slotPolarity, t.polarities[slotPolarity] ?? slotPolarity));
    }

    if (modId && MOD_CATALOG[modId]) {
      const rank = m.ranks[modId] ?? 0;
      const mod = MOD_CATALOG[modId];
      btn.dataset.rarity = mod.rarity;
      const costText = isAura
        ? plantilla(t.auraBonusLabel, { n: fmtNumero(auraCapacityBonus(modId, rank, slotPolarity)) })
        : plantilla(t.drainLabel, { n: fmtNumero(slotModCost(modId, rank, slotPolarity)) });
      const drain = creaNodo("span", "arz-mod-drain", costText);
      drain.dataset.match = match;
      head.append(drain);

      const name = creaNodo("strong", "arz-mod-slot-name", t.mods[modId]?.name ?? modId);
      const foot = creaNodo("div", "arz-mod-slot-foot");
      foot.append(
        polarityIcon(mod.polarity, t.polarities[mod.polarity] ?? mod.polarity),
        createRankPips(rank, mod.maxRank),
        creaNodo("span", "arz-mod-rank", plantilla(t.rankLabel, { r: rank, m: mod.maxRank })),
      );
      if (mod.corrupted) foot.append(creaNodo("span", "arz-mod-corrupted-badge", t.corruptedBadge));
      btn.append(head, name, foot);
    } else {
      btn.append(head, creaNodo("span", "arz-mod-empty", t.emptySlot));
    }
    return btn;
  }

  function buildPolarizeRow(t, e, slotIdx) {
    const m = e.mods;
    const current = slotIdx === -1 ? m.auraPolarity : m.polarities[slotIdx];
    const row = creaNodo("div", "arz-mod-polarize-row");
    const polLabel = creaNodo("span", "arz-mod-polarize-label");
    polLabel.append(createImg("assets/relic_contents/forma.webp", "arz-mod-ico", 15), creaNodo("span", "", t.polarize));
    row.append(polLabel);
    const btns = creaNodo("div", "arz-mod-polarize-btns");
    for (const pol of MOD_POLARITIES) {
      const b = boton(`arz-chip arz-mod-pol-btn${current === pol ? " arz-mod-pol-active" : ""}`, `mod-pol-${slotIdx}-${pol}`, () => onPolarize(slotIdx, pol));
      b.append(polarityIcon(pol, t.polarities[pol] ?? pol), creaNodo("span", "", t.polarities[pol] ?? pol));
      b.disabled = current === pol || (e.puntos ?? 0) < MOD_LIMITS.polarizeFormaCost;
      btns.append(b);
    }
    row.append(btns);
    return row;
  }

  function buildPicker(t, e, cfg) {
    const m = e.mods;
    const isAura = selectedSlot === -1;
    const currentId = isAura ? cfg.aura : cfg.slots[selectedSlot];
    const slotPolarity = isAura ? m.auraPolarity : m.polarities[selectedSlot];
    const panel = creaNodo("div", "arz-mod-picker");

    const header = creaNodo("div", "arz-mod-picker-head");
    header.append(creaNodo("strong", "", isAura ? t.pickerTitleAura : plantilla(t.pickerTitleSlot, { n: selectedSlot + 1 })));
    if (currentId) {
      const unequipPreview = previewModDelta(e, selectedSlot, null);
      const rmBtn = boton("arz-chip arz-mod-unequip", `mod-unequip-${selectedSlot}`, () => onEquip(selectedSlot, null), t.unequip);
      rmBtn.disabled = isAura && !unequipPreview.fits;
      header.append(rmBtn);
    }
    panel.append(header);

    if ((e.puntos ?? 0) >= MOD_LIMITS.polarizeFormaCost) {
      panel.append(buildPolarizeRow(t, e, selectedSlot));
    }

    const candidates = MOD_ORDER.filter((id) => (m.owned[id] ?? 0) > 0 && MOD_CATALOG[id].isAura === isAura);
    if (!candidates.length) {
      panel.append(creaNodo("span", "arz-ritmo", t.pickerEmpty));
      return panel;
    }

    const list = creaNodo("div", "arz-mod-picker-list");
    for (const id of candidates) {
      const mod = MOD_CATALOG[id];
      const rank = m.ranks[id] ?? 0;
      const copies = m.owned[id] ?? 0;
      const isHere = currentId === id;
      const isElsewhere = !isAura && !isHere && cfg.slots.includes(id);
      const match = polarityMatchState(slotPolarity, id);
      const preview = previewModDelta(e, selectedSlot, id);

      const row = creaNodo("div", `arz-mod-row${isHere ? " arz-mod-row-equipped" : ""}${mod.corrupted ? " arz-mod-corrupted" : ""}`);
      row.dataset.match = match;
      row.dataset.rarity = mod.rarity;

      const info = creaNodo("div", "arz-mod-row-info");
      const titleLine = creaNodo("div", "arz-mod-row-title");
      titleLine.append(
        polarityIcon(mod.polarity, t.polarities[mod.polarity] ?? mod.polarity),
        creaNodo("strong", "", t.mods[id]?.name ?? id),
        createRankPips(rank, mod.maxRank),
        creaNodo("span", "arz-mod-rank", plantilla(t.rankLabel, { r: rank, m: mod.maxRank })),
        creaNodo("span", "arz-mod-copies", plantilla(t.copiesLabel, { n: fmtNumero(copies) })),
      );
      if (mod.corrupted) titleLine.append(creaNodo("span", "arz-mod-corrupted-badge", t.corruptedBadge));

      const costText = isAura
        ? plantilla(t.auraBonusLabel, { n: fmtNumero(auraCapacityBonus(id, rank, slotPolarity)) })
        : plantilla(t.drainLabel, { n: fmtNumero(slotModCost(id, rank, slotPolarity)) });
      const drainNode = creaNodo("span", "arz-mod-drain", costText);
      drainNode.dataset.match = match;
      titleLine.append(drainNode);

      const effectsNode = creaNodo("span", "arz-mod-row-effects", formatModEffects(t, id, rank));
      const firstFx = Object.keys(mod.effects)[0];
      if (firstFx) {
        effectsNode.dataset.stat = firstFx === "fissureBonus" ? "fissurePower" : firstFx;
        effectsNode.tabIndex = 0;
      }
      const deltaNode = creaNodo(
        "span",
        `arz-mod-row-delta${!isHere && !preview.fits ? " arz-mod-row-warn" : ""}`,
        !isHere && !preview.fits && !isElsewhere ? t.noCapacity : formatDeltaSummary(t, preview.delta),
      );
      info.append(titleLine, effectsNode, deltaNode);

      const actions = creaNodo("div", "arz-mod-row-actions");
      const upgCost = modUpgradeCost(id, rank);
      const upgBtn = boton("arz-chip arz-mod-action", `mod-upg-${id}`, () => onUpgrade(id));
      if (upgCost) {
        upgBtn.append(
          createImg("assets/items/endo.webp", "arz-mod-ico", 15),
          creaNodo("span", "", plantilla(t.upgrade, { n: fmtNumero(upgCost) })),
        );
      } else {
        upgBtn.textContent = t.maxRank;
      }
      if (!upgCost || m.endo < upgCost) {
        upgBtn.disabled = true;
      } else {
        const candidate = { ...e, mods: { ...m, ranks: { ...m.ranks, [id]: rank + 1 } } };
        for (let i = 0; i < MOD_LIMITS.configs; i++) {
          const nextCap = modCapacity(candidate, i);
          if (nextCap.used > nextCap.max) {
            upgBtn.disabled = true;
            break;
          }
        }
      }

      const eqBtn = boton(
        isHere ? "arz-chip arz-mod-action" : "arz-boton arz-mod-action",
        `mod-eq-${id}`,
        () => onEquip(selectedSlot, isHere ? null : id),
        isHere ? t.unequip : t.equip,
      );
      eqBtn.disabled = isHere ? (isAura && !previewModDelta(e, selectedSlot, null).fits) : isElsewhere || !preview.fits;

      actions.append(upgBtn, eqBtn);
      row.append(info, actions);
      list.append(row);
    }

    panel.append(list);
    return panel;
  }

  function renderModal(e) {
    if (!modalView) return;
    if (!modalView.box.isConnected) {
      modalView = null;
      return;
    }
    const m = e.mods;
    if (!m) return;
    const cfg = m.configs[m.active] ?? { aura: null, slots: Array(MOD_LIMITS.slots).fill(null) };
    const cap = modCapacity(e, m.active);
    const spare = spareModCopies(e);
    const key = [
      state.currentLang,
      selectedSlot,
      m.active,
      m.endo,
      m.reactor ? 1 : 0,
      e.puntos ?? 0,
      Object.keys(e.terrenos || { casa: 4 }).length,
      m.auraPolarity ?? "-",
      m.polarities.map((p) => p ?? "-").join(","),
      cfg.aura ?? "-",
      cfg.slots.map((s) => s ?? "-").join(","),
      MOD_ORDER.map((id) => `${m.owned[id] ?? 0}:${m.ranks[id] ?? 0}`).join(","),
    ].join("|");
    if (key === modalView.key) return;
    modalView.key = key;

    const prevFocus = modalView.box.contains(document.activeElement)
      ? document.activeElement?.dataset?.foco ?? null
      : null;

    const t = tm();
    const top = creaNodo("div", "arz-mod-top");
    const tabs = creaNodo("div", "arz-mod-tabs");
    for (let i = 0; i < MOD_LIMITS.configs; i++) {
      const tab = boton(`arz-chip arz-mod-tab${m.active === i ? " arz-mod-tab-active" : ""}`, `mod-cfg-${i}`, () => onSwitchConfig(i), t.configs[i] ?? String(i + 1));
      tab.setAttribute("aria-pressed", String(m.active === i));
      tabs.append(tab);
    }
    const endoPill = creaNodo("span", "arz-vacio-pill arz-mod-pill");
    endoPill.dataset.stat = "endo";
    endoPill.tabIndex = 0;
    endoPill.append(createImg("assets/items/endo.webp", "arz-mod-ico", 15), creaNodo("span", "", plantilla(t.endo, { n: fmtNumero(m.endo) })));
    const formaPill = creaNodo("span", "arz-vacio-pill arz-mod-pill");
    formaPill.dataset.stat = "formaPoints";
    formaPill.tabIndex = 0;
    formaPill.append(createImg("assets/relic_contents/forma.webp", "arz-mod-ico", 15), creaNodo("span", "", plantilla(t.formaPoints, { n: fmtNumero(e.puntos ?? 0) })));
    top.append(
      tabs,
      renderCapacity(t, cap),
      endoPill,
      formaPill,
    );

    const utils = creaNodo("div", "arz-mod-utils");
    const reactorBtn = boton("arz-chip arz-mod-util-btn", "mod-reactor", onInstallReactor);
    reactorBtn.append(createImg("assets/items/orokin_reactor.webp", "arz-mod-ico", 16), creaNodo("span", "", m.reactor ? t.reactorInstalled : t.reactorBtn));
    reactorBtn.disabled = m.reactor || (e.puntos ?? 0) < MOD_LIMITS.reactorFormaCost;

    const dissolveBtn = boton("arz-chip arz-mod-util-btn", "mod-dissolve", onDissolveAll);
    dissolveBtn.append(createImg("assets/items/endo.webp", "arz-mod-ico", 15), creaNodo("span", "", plantilla(t.dissolveAll, { n: fmtNumero(spare) })));
    dissolveBtn.disabled = spare <= 0;

    const transmuteBtn = boton("arz-chip arz-mod-util-btn", "mod-transmute", onTransmute);
    transmuteBtn.append(createImg("assets/items/riven_transmuter.webp", "arz-mod-ico", 16), creaNodo("span", "", plantilla(t.transmute, { n: fmtNumero(spare) })));
    transmuteBtn.disabled = spare < MOD_LIMITS.transmuteCount;

    utils.append(reactorBtn, dissolveBtn, transmuteBtn);

    const intro = creaNodo("p", "arz-pacto-intro", t.intro);

    const grid = creaNodo("div", "arz-mod-grid");
    grid.append(buildSlotCard(t, e, -1, cfg));
    for (let i = 0; i < MOD_LIMITS.slots; i++) {
      grid.append(buildSlotCard(t, e, i, cfg));
    }

    const picker = buildPicker(t, e, cfg);

    rehaz(modalView.box, top, utils, intro, grid, picker);

    if (prevFocus && (!modalView.box.contains(document.activeElement) || document.activeElement.disabled)) {
      const escaped = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(prevFocus) : prevFocus;
      const target = modalView.box.querySelector(`[data-foco="${escaped}"]:not([disabled])`);
      (target ?? modalView.box.querySelector("button:not([disabled])") ?? modalView.box.closest(".orders-modal"))?.focus?.({ preventScroll: true });
    }
  }

  function actualiza() {
    const e = lee();
    if (!e) return;
    const cap = modCapacity(e);
    const ownedCount = Object.keys(e.mods?.owned ?? {}).length;
    const spare = spareModCopies(e);
    const btnKey = `${state.currentLang}|${ownedCount}|${cap.used}|${cap.max}|${spare}`;
    if (btnKey !== lastBtnKey) {
      lastBtnKey = btnKey;
      const t = tm();
      escribe(labelNode, t.button);
      escribe(capBadge, `${fmtNumero(cap.used)}/${fmtNumero(cap.max)}`);
      capBadge.classList.toggle("arz-mod-hidden", ownedCount === 0 && cap.used === 0);
      nodo.classList.toggle("arz-mod-ready", spare >= MOD_LIMITS.transmuteCount);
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
