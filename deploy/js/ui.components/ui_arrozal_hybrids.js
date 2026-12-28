import { state } from "../state.js";
import { ARROZAL_HYBRIDS_TEXTS } from "../assets/arrozal_hybrids_texts.js";
import { ARROZAL_TEXTS } from "../assets/arrozal_texts.js";
import {
  compatibleHybridRecipes,
  HYBRID_CATALOG,
  HYBRID_LIMITS,
  HYBRID_ORDER,
  hybridBonuses,
  hybridGrowthSpeed,
  hybridSlotsFor,
  readyHybrids,
  startHybridIncubation,
  toggleEquippedHybrid,
} from "../utils/arrozal/hybrids.js";
import { harvestHybridInGame } from "../utils/arrozal/motor.js";
import { HORA_ARROZAL } from "../utils/arrozal/reglas.js";
import { fmtNumero, fmtRestante } from "../utils/formato.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { barra, boton, escribe, grano, llena, planta, rehaz } from "./ui_arrozal_tienda.js";
import { creaNodo, creaVentana } from "./ui_ventana.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SPROUT_PATH = "M12 22V10M12 13c-4.4 0-7.5-3-7.5-7.5C9 5.5 12 8.6 12 13zm0-3c0-4.4 3-7.5 7.5-7.5C19.5 7 16.4 10 12 10z";

const th = () => ARROZAL_HYBRIDS_TEXTS[state.currentLang] ?? ARROZAL_HYBRIDS_TEXTS.es;
const ta = () => ARROZAL_TEXTS[state.currentLang] ?? ARROZAL_TEXTS.es;
const formatTime = (ms) => fmtRestante(Math.max(0, ms), { desde: "s", segundos: ms < HORA_ARROZAL });
const statKeyOf = (key) => (key === "fissureBonus" ? "fissurePower" : key);
const factionName = (code) => ta().cultivos?.[code] ?? code;
const safeNow = (e, now = Date.now()) => Math.max(now, Number.isFinite(e?.maxT) ? e.maxT : 0);

function buildSproutSvg(className = "arz-hyb-svg") {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", SPROUT_PATH);
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.9");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

function formatEffectsPills(t, effects, mult = 1) {
  const wrap = creaNodo("div", "arz-hyb-effects");
  for (const [key, val] of Object.entries(effects)) {
    if (!val) continue;
    const pct = Math.round(val * mult * 100);
    if (!pct) continue;
    const pill = creaNodo("span", "arz-hyb-fx-pill", `+${fmtNumero(pct)}% ${t.stats[key] ?? key}`);
    pill.dataset.stat = statKeyOf(key);
    pill.tabIndex = 0;
    wrap.append(pill);
  }
  return wrap;
}

function formatSummaryLine(t, bonuses) {
  const parts = [];
  for (const [key, val] of Object.entries(bonuses)) {
    const pct = Math.round(val * 100);
    if (!pct) continue;
    parts.push(`+${fmtNumero(pct)}% ${t.stats[key] ?? key}`);
  }
  return parts.join(" · ");
}

function pairBadges(a, b) {
  const wrap = creaNodo("span", "arz-hyb-pair");
  wrap.append(planta(a), creaNodo("span", "arz-hyb-plus", "+"), planta(b));
  return wrap;
}

function specimenPod(strain, { growing = false, ready = false, equipped = false } = {}) {
  const tier = strain.hours >= 6 ? "6h" : strain.hours >= 4 ? "4h" : "2h";
  const pod = creaNodo("span", `arz-hyb-pod arz-hyb-tier-${tier}${growing ? " arz-hyb-pod-growing" : ""}${ready ? " arz-hyb-pod-ready" : ""}${equipped ? " arz-hyb-pod-eq" : ""}`);
  const a = creaNodo("span", "arz-hyb-pod-a");
  a.append(planta(strain.pair[0]));
  const b = creaNodo("span", "arz-hyb-pod-b");
  b.append(planta(strain.pair[1]));
  pod.append(a, b);
  return pod;
}

export function createHybridsUI({ lee, di, alCambiar }) {
  let modalView = null;
  let activeTab = "lab";
  let lastBtnKey = "";
  let lastModalSecond = -1;

  const nodo = boton("arz-chip arz-hyb-btn", "hybrids-open", openModal);
  const labelNode = creaNodo("span", "arz-hyb-btn-label");
  const badgeNode = creaNodo("span", "arz-hyb-badge arz-hyb-hidden");
  nodo.append(buildSproutSvg(), labelNode, badgeNode);

  function notifyAndRefresh(msg, res = undefined) {
    if (msg) di(msg);
    alCambiar(res);
    actualiza();
  }

  function openModal() {
    const e = lee();
    if (!e) return;
    modalView?.close();
    const t = th();
    const box = creaNodo("div", "arz-hyb-modal");
    const win = creaVentana(t.title, t.close, "arz-ventana", () => {
      if (modalView?.box === box) modalView = null;
    });
    win.caja.append(box);
    modalView = { box, close: win.cerrar, key: "", countdowns: [] };
    lastModalSecond = -1;
    win.mostrar();
    renderModal(e, safeNow(e));
  }

  function onIncubate(id) {
    const e = lee();
    if (!e) return;
    const res = startHybridIncubation(e, id, safeNow(e));
    if (!res.ok) return;
    const t = th();
    notifyAndRefresh(plantilla(t.startedToast, { n: t.strains[id] ?? id, t: formatTime(res.durationMs) }));
  }

  function onHarvest(slotIndex) {
    const e = lee();
    if (!e) return;
    const res = harvestHybridInGame(e, slotIndex, safeNow(e));
    if (!res) return;
    const t = th();
    const name = t.strains[res.hybrid.id] ?? res.hybrid.id;
    const msg = plantilla(res.hybrid.isNew ? t.harvestNewToast : t.harvestRepeatToast, { n: name, g: grano(res.grano) });
    notifyAndRefresh(msg, res);
  }

  function onToggleEquip(id) {
    const e = lee();
    if (!e) return;
    const res = toggleEquippedHybrid(e, id);
    if (!res.ok) return;
    notifyAndRefresh(null);
  }

  function buildTopBar(t, e) {
    const h = e.hybrids ?? { codex: [], active: [], equipped: [] };
    const slots = hybridSlotsFor(e);
    const speed = hybridGrowthSpeed(e);
    const top = creaNodo("div", "arz-hyb-top");
    const codexPill = creaNodo("span", "arz-vacio-pill", plantilla(t.codexPill, { n: fmtNumero(h.codex.length), m: fmtNumero(HYBRID_ORDER.length) }));
    codexPill.dataset.stat = "hybridsCodex";
    codexPill.tabIndex = 0;
    top.append(
      creaNodo("span", "arz-vacio-pill", plantilla(t.slotsPill, { n: fmtNumero(h.active.length), m: fmtNumero(slots) })),
      codexPill,
    );
    if (speed > 1) {
      top.append(creaNodo("span", "arz-vacio-pill arz-hyb-suda-pill", plantilla(t.sudaSpeedPill, { p: fmtNumero(Math.round((speed - 1) * 100)) })));
    }
    const summary = formatSummaryLine(t, hybridBonuses(e));
    if (summary) {
      const line = creaNodo("div", "arz-hyb-summary");
      line.append(creaNodo("strong", "", t.activeBonuses), creaNodo("span", "", ` ${summary}`));
      top.append(line);
    }
    return top;
  }

  function buildTabs(t, hasReady) {
    const bar = creaNodo("div", "arz-hyb-tabs");
    bar.setAttribute("role", "tablist");
    for (const id of ["lab", "codex"]) {
      const selected = activeTab === id;
      const b = boton(`arz-chip arz-hyb-tab${selected ? " arz-hyb-tab-active" : ""}`, `hyb-tab-${id}`, () => {
        activeTab = id;
        const cur = lee();
        if (cur) renderModal(cur, safeNow(cur));
      }, t.tabs[id]);
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(selected));
      if (id === "lab" && hasReady) b.classList.add("arz-hyb-tab-ready");
      bar.append(b);
    }
    return bar;
  }

  function buildLabTab(t, e, now) {
    const h = e.hybrids ?? { codex: [], active: [], equipped: [] };
    const slots = hybridSlotsFor(e);
    const full = h.active.length >= slots;
    const speed = hybridGrowthSpeed(e);
    const compatible = compatibleHybridRecipes(e);
    const frag = creaNodo("div", "arz-hyb-section");

    frag.append(creaNodo("strong", "arz-hyb-sub", t.incubatingTitle));
    const incList = creaNodo("div", "arz-hyb-list");
    const countdowns = [];
    if (!h.active.length) {
      incList.append(creaNodo("p", "arz-ritmo", t.noActive));
    } else {
      h.active.forEach((entry, idx) => {
        const strain = HYBRID_CATALOG[entry.id];
        if (!strain) return;
        const done = entry.endAt <= now;
        const span = Math.max(1, entry.endAt - entry.startAt);
        const pct = Math.min(1, Math.max(0, (now - entry.startAt) / span));
        const row = creaNodo("div", `arz-hyb-card arz-hyb-inc-card${done ? " arz-hyb-card-ready" : ""}`);
        const info = creaNodo("div", "arz-hyb-card-info");
        const head = creaNodo("div", "arz-hyb-card-head");
        head.append(creaNodo("strong", "", t.strains[entry.id] ?? entry.id), pairBadges(strain.pair[0], strain.pair[1]));
        const meter = barra();
        meter.classList.add("arz-hyb-bar");
        llena(meter, done ? 1 : pct);
        const pctTxt = `${fmtNumero(Math.round((done ? 1 : pct) * 100))}%`;
        const cd = creaNodo("span", "arz-hyb-cd", done ? t.readyNow : `${pctTxt} · ${formatTime(entry.endAt - now)}`);
        if (!done) countdowns.push({ entry, cd, meter });
        info.append(head, meter, formatEffectsPills(t, strain.effects), cd);
        const btn = boton(done ? "arz-boton arz-hyb-action" : "arz-chip arz-hyb-action", `hyb-harvest-${idx}`, () => onHarvest(idx), done ? t.harvest : formatTime(entry.endAt - now));
        btn.disabled = !done;
        row.append(specimenPod(strain, { growing: !done, ready: done }), info, btn);
        incList.append(row);
      });
    }
    modalView.countdowns = countdowns;
    frag.append(incList);

    const compatSet = new Set(compatible);
    const compatIds = HYBRID_ORDER.filter((id) => compatSet.has(id));
    const otherIds = HYBRID_ORDER.filter((id) => !compatSet.has(id));

    if (compatIds.length) {
      frag.append(creaNodo("strong", "arz-hyb-sub", t.compatibleTitle));
      const grid = creaNodo("div", "arz-hyb-grid");
      for (const id of compatIds) {
        const strain = HYBRID_CATALOG[id];
        const discovered = h.codex.includes(id);
        const isRunning = h.active.some((x) => x.id === id);
        const hours = Math.round((strain.hours / speed) * 10) / 10;
        const card = creaNodo("div", `arz-hyb-card${discovered ? " arz-hyb-discovered" : ""}`);
        const info = creaNodo("div", "arz-hyb-card-info");
        const head = creaNodo("div", "arz-hyb-card-head");
        head.append(pairBadges(strain.pair[0], strain.pair[1]), creaNodo("strong", "", t.strains[id] ?? id));
        info.append(head, formatEffectsPills(t, strain.effects));
        const label = isRunning ? t.incubatingTag : full ? t.slotsFull : plantilla(t.incubate, { h: fmtNumero(hours) });
        const b = boton(isRunning || full ? "arz-chip arz-hyb-action" : "arz-boton arz-hyb-action", `hyb-start-${id}`, () => onIncubate(id), label);
        b.disabled = isRunning || full;
        card.append(specimenPod(strain, { growing: isRunning }), info, b);
        grid.append(card);
      }
      frag.append(grid);
    }

    if (otherIds.length) {
      frag.append(creaNodo("strong", "arz-hyb-sub", t.lockedTitle));
      const grid = creaNodo("div", "arz-hyb-grid");
      for (const id of otherIds) {
        const strain = HYBRID_CATALOG[id];
        const discovered = h.codex.includes(id);
        const card = creaNodo("div", `arz-hyb-card arz-hyb-locked${discovered ? " arz-hyb-discovered" : ""}`);
        const info = creaNodo("div", "arz-hyb-card-info");
        const head = creaNodo("div", "arz-hyb-card-head");
        head.append(pairBadges(strain.pair[0], strain.pair[1]), creaNodo("strong", "", t.strains[id] ?? id));
        info.append(
          head,
          formatEffectsPills(t, strain.effects),
          creaNodo("span", "arz-hyb-req", plantilla(t.needPair, { a: factionName(strain.pair[0]), b: factionName(strain.pair[1]) })),
        );
        card.append(specimenPod(strain), info);
        grid.append(card);
      }
      frag.append(grid);
    }

    return frag;
  }

  function buildCodexTab(t, e) {
    const h = e.hybrids ?? { codex: [], active: [], equipped: [] };
    const frag = creaNodo("div", "arz-hyb-section");
    frag.append(
      creaNodo("p", "arz-pacto-intro", plantilla(t.codexHint, { m: fmtNumero(HYBRID_LIMITS.maxEquipped) })),
      creaNodo("span", "arz-vacio-pill", plantilla(t.equippedLabel, { n: fmtNumero(h.equipped.length), m: fmtNumero(HYBRID_LIMITS.maxEquipped) })),
    );
    const showcase = creaNodo("div", "arz-hyb-showcase");
    for (let i = 0; i < HYBRID_LIMITS.maxEquipped; i++) {
      const eqId = h.equipped[i];
      const slot = creaNodo("div", `arz-hyb-slot-card${eqId ? " arz-hyb-equipped" : ""}`);
      if (eqId && HYBRID_CATALOG[eqId]) {
        const s = HYBRID_CATALOG[eqId];
        const info = creaNodo("div", "arz-hyb-card-info");
        info.append(creaNodo("strong", "", t.strains[eqId] ?? eqId), formatEffectsPills(t, s.effects, 1 + HYBRID_LIMITS.spotlightMultiplier));
        slot.append(specimenPod(s, { equipped: true }), info);
      } else {
        slot.append(creaNodo("span", "arz-hyb-pod arz-hyb-pod-empty", String(i + 1)), creaNodo("span", "arz-hyb-req", t.undiscovered));
      }
      showcase.append(slot);
    }
    frag.append(showcase);
    const grid = creaNodo("div", "arz-hyb-grid");
    for (const id of HYBRID_ORDER) {
      const strain = HYBRID_CATALOG[id];
      const discovered = h.codex.includes(id);
      const isEq = h.equipped.includes(id);
      const eqFull = h.equipped.length >= HYBRID_LIMITS.maxEquipped;
      const card = creaNodo("div", `arz-hyb-card${discovered ? " arz-hyb-discovered" : " arz-hyb-locked"}${isEq ? " arz-hyb-equipped" : ""}`);
      const info = creaNodo("div", "arz-hyb-card-info");
      const head = creaNodo("div", "arz-hyb-card-head");
      head.append(creaNodo("strong", "", t.strains[id] ?? id), pairBadges(strain.pair[0], strain.pair[1]));
      info.append(head, formatEffectsPills(t, strain.effects, isEq ? 1 + HYBRID_LIMITS.spotlightMultiplier : 1));
      if (!discovered) {
        info.append(creaNodo("span", "arz-hyb-req", `${t.undiscovered} · ${plantilla(t.needPair, { a: factionName(strain.pair[0]), b: factionName(strain.pair[1]) })}`));
        card.append(specimenPod(strain), info);
      } else {
        const b = boton(
          isEq ? "arz-boton arz-hyb-action" : "arz-chip arz-hyb-action",
          `hyb-eq-${id}`,
          () => onToggleEquip(id),
          isEq ? t.unequip : eqFull ? plantilla(t.equipFull, { m: fmtNumero(HYBRID_LIMITS.maxEquipped) }) : t.equip,
        );
        b.disabled = !isEq && eqFull;
        card.append(specimenPod(strain, { equipped: isEq }), info, b);
      }
      grid.append(card);
    }
    frag.append(grid);
    return frag;
  }

  function renderModal(e, now) {
    if (!modalView) return;
    if (!modalView.box.isConnected) {
      modalView = null;
      return;
    }
    const h = e.hybrids ?? { codex: [], active: [], equipped: [] };
    const ready = readyHybrids(e, now);
    const compat = compatibleHybridRecipes(e);
    const key = [
      state.currentLang,
      activeTab,
      hybridSlotsFor(e),
      e.sindicato?.id ?? "",
      h.codex.join(","),
      h.equipped.join(","),
      h.active.map((x) => `${x.id}:${x.endAt <= now ? 1 : 0}`).join(","),
      compat.join(","),
    ].join("|");

    if (key !== modalView.key) {
      modalView.key = key;
      lastModalSecond = Math.floor(now / 1000);
      const t = th();
      rehaz(
        modalView.box,
        buildTopBar(t, e),
        buildTabs(t, ready.length > 0),
        activeTab === "codex" ? buildCodexTab(t, e) : buildLabTab(t, e, now),
      );
      return;
    }

    const sec = Math.floor(now / 1000);
    if (sec !== lastModalSecond && modalView.countdowns.length) {
      lastModalSecond = sec;
      for (const { entry, cd, meter } of modalView.countdowns) {
        const left = Math.max(0, entry.endAt - now);
        const span = Math.max(1, entry.endAt - entry.startAt);
        const pct = Math.min(1, Math.max(0, (now - entry.startAt) / span));
        escribe(cd, left <= 0 ? th().readyNow : `${fmtNumero(Math.round(pct * 100))}% · ${formatTime(left)}`);
        llena(meter, pct);
      }
    }
  }

  function actualiza() {
    const e = lee();
    if (!e) return;
    const now = safeNow(e);
    const ready = readyHybrids(e, now);
    const activeCount = e.hybrids?.active?.length ?? 0;
    const btnKey = `${state.currentLang}|${ready.length}|${activeCount}`;
    if (btnKey !== lastBtnKey) {
      lastBtnKey = btnKey;
      escribe(labelNode, th().button);
      const show = ready.length > 0 || activeCount > 0;
      badgeNode.classList.toggle("arz-hyb-hidden", !show);
      escribe(badgeNode, ready.length > 0 ? `!${fmtNumero(ready.length)}` : `${fmtNumero(activeCount)}`);
      nodo.classList.toggle("arz-hyb-ready", ready.length > 0);
    }
    if (modalView) renderModal(e, now);
  }

  function traduce() {
    lastBtnKey = "";
    lastModalSecond = -1;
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
