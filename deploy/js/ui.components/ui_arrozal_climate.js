import { state } from "../state.js";
import { ARROZAL_CLIMATE_TEXTS } from "../assets/arrozal_climate_texts.js";
import { ARROZAL_TEXTS } from "../assets/arrozal_texts.js";
import { fetchOrbitalWorldState, getCachedOrbitalWorldState } from "../services/arrozal_climate.service.js";
import {
  CLIMATE_LIMITS,
  dominantBoardFaction,
  getDailyFissure,
  getTerrainClimate,
  missionEchoStatus,
  toggleClimateAttunement,
} from "../utils/arrozal/climate.js";
import { claimOrbitalEcho } from "../utils/arrozal/motor.js";
import { HORA_ARROZAL, ORDEN_TERRENOS, TERRENO_INICIO } from "../utils/arrozal/reglas.js";
import { hayVacio, VACIO } from "../utils/arrozal/vacio.js";
import { fmtNumero, fmtRestante } from "../utils/formato.js";
import { escucha } from "../utils/ganchos.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { boton, escribe, iconoTerreno, rehaz } from "./ui_arrozal_tienda.js";
import { creaNodo, creaVentana } from "./ui_ventana.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const WORLDSTATE_REFRESH_MS = 60_000;
const SCANNER_ECHO_DEDUP_MS = 90_000;

const ICON_PATHS = {
  sun: "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0-5v3m0 14v3M4.93 4.93l2.12 2.12m9.9 9.9 2.12 2.12M2 12h3m14 0h3M4.93 19.07l2.12-2.12m9.9-9.9 2.12-2.12",
  moon: "M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z",
  snow: "M12 2v20M4.9 6l14.2 12M19.1 6 4.9 18M2 12h20",
  flame: "M12 2c2.5 3.6 6 6.2 6 11a6 6 0 1 1-12 0c0-2.6 1.3-4.6 2.8-6.2-.2 1.8.8 3.2 2 3.2 1.4 0 1.2-4.6 1.2-8z",
  fass: "M12 2l3.5 6.5L22 12l-6.5 3.5L12 22l-3.5-6.5L2 12l6.5-3.5L12 2zm0 6a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
  vome: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4 4 5-4 5-4-5 4-5z",
  leaf: "M5 20c0-8 5-14 14-15-1 9-7 14-14 15zm0 0 6-6",
  amber: "M12 2 5 9l2 10 5 3 5-3 2-10-7-7zm0 6 3 4-3 5-3-5 3-4z",
};

const STROKE_ICONS = new Set(["sun", "snow", "leaf"]);

const tc = () => ARROZAL_CLIMATE_TEXTS[state.currentLang] ?? ARROZAL_CLIMATE_TEXTS.es;
const ta = () => ARROZAL_TEXTS[state.currentLang] ?? ARROZAL_TEXTS.es;
const formatTime = (ms) => fmtRestante(Math.max(0, ms), { desde: "s", segundos: ms < HORA_ARROZAL });
const formatBonusPct = (val) => `+${fmtNumero(Math.round(val * 100))} %`;

function buildSvg(name, className = "arz-climate-svg") {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", ICON_PATHS[name] || ICON_PATHS.sun);
  if (STROKE_ICONS.has(name)) {
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "2");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
  } else {
    path.setAttribute("fill", "currentColor");
    path.setAttribute("fill-rule", "evenodd");
  }
  svg.append(path);
  return svg;
}

function createPhaseVisual(icon, size, baseClass = "arz-climate-svg") {
  if (icon === "fass" || icon === "vome") {
    const img = creaNodo("img", "arz-climate-phase-img arz-climate-phase-icon");
    img.src = `assets/relic_contents/${icon}.webp`;
    img.alt = "";
    img.setAttribute("aria-hidden", "true");
    img.width = size;
    img.height = size;
    img.loading = "lazy";
    img.decoding = "async";
    return img;
  }
  return buildSvg(icon, `${baseClass} arz-climate-phase-icon`);
}

function createFissureIcon(size = 20) {
  const img = creaNodo("img", "arz-climate-fissure-img");
  img.src = "assets/fissureicon.webp";
  img.alt = "";
  img.setAttribute("aria-hidden", "true");
  img.width = size;
  img.height = size;
  img.loading = "lazy";
  img.decoding = "async";
  return img;
}

function echoStatusText(t, unlocked, status, energyFull = false) {
  if (!unlocked) return t.echoLocked;
  if (energyFull) return t.echoFull;
  if (status.remaining === 0) return plantilla(t.echoCap, { t: formatTime(status.nextSlotMs) });
  if (status.webCooldownMs > 0) return plantilla(t.echoCooldown, { t: formatTime(status.webCooldownMs) });
  return t.echoReady;
}

export function createClimateUI({ lee, di, alCambiar }) {
  let modalView = null;
  let lastBtnKey = "";
  let lastBtnIcon = "";
  let lastFetchAttemptMs = -Infinity;
  let lastScannerEchoAt = 0;
  let lastModalSecond = -1;
  let disposed = false;

  const nodo = boton("arz-chip arz-climate-btn", "climate-open", openModal);
  let iconNode = createPhaseVisual("sun", 15, "arz-climate-svg");
  const labelNode = creaNodo("span", "arz-climate-label");
  const badgeNode = creaNodo("span", "arz-climate-badge arz-climate-hidden");
  nodo.append(iconNode, labelNode, badgeNode);

  function triggerWorldStateFetch(nowMs) {
    if (disposed || nowMs - lastFetchAttemptMs < WORLDSTATE_REFRESH_MS) return;
    lastFetchAttemptMs = nowMs;
    fetchOrbitalWorldState({ nowMs }).then((data) => {
      if (disposed || !data) return;
      lastBtnKey = "";
      lastModalSecond = -1;
      if (modalView) modalView.key = "";
      actualiza();
    });
  }

  function onToggleAttune() {
    const e = lee();
    if (!e) return;
    const enabled = toggleClimateAttunement(e, !e.climate?.attuned);
    const t = tc();
    di(enabled ? t.attuneToastOn : t.attuneToastOff);
    lastModalSecond = -1;
    alCambiar();
    actualiza();
  }

  function onClaimWebEcho() {
    const e = lee();
    if (!e) return;
    const t = tc();
    const out = claimOrbitalEcho(e, Date.now(), { source: "web" });
    lastModalSecond = -1;
    if (!out.ok) {
      if (out.reason === "locked") di(t.echoFailLocked);
      else if (out.reason === "full") di(t.echoFull);
      else if (out.reason === "cap") di(t.echoFailCap);
      else di(t.echoFailCooldown);
      actualiza();
      return;
    }
    di(plantilla(t.echoToastWeb, { e: fmtNumero(Math.round(out.gained)), r: fmtNumero(out.remaining) }));
    alCambiar();
    actualiza();
  }

  function onScannerReward(payload) {
    if (disposed) return;
    if (Array.isArray(payload?.items) && payload.items.length === 0) return;
    const nowMs = Date.now();
    if (nowMs - lastScannerEchoAt < SCANNER_ECHO_DEDUP_MS) return;
    const e = lee();
    if (!e?.climate?.attuned) return;
    const out = claimOrbitalEcho(e, nowMs, { source: "scanner" });
    if (!out.ok) return;
    lastScannerEchoAt = nowMs;
    lastModalSecond = -1;
    const t = tc();
    di(plantilla(t.echoToastScanner, { e: fmtNumero(Math.round(out.gained)), r: fmtNumero(out.remaining) }));
    alCambiar();
    actualiza();
  }

  const unsubRewards = escucha("recompensas-confirmadas", onScannerReward);
  const unsubRelic = escucha("reliquia-abierta", onScannerReward);

  function openModal() {
    const e = lee();
    if (!e) return;
    modalView?.close();
    const t = tc();
    const box = creaNodo("div", "arz-climate-modal");
    const win = creaVentana(t.title, t.close, "arz-ventana", () => {
      if (modalView?.box === box) modalView = null;
    });
    win.caja.append(box);
    modalView = { box, close: win.cerrar, key: "", fastKey: "", dailyCdNode: null, echoCdNode: null, cycleCdNodes: [] };
    lastModalSecond = -1;
    win.mostrar();
    renderModal(e);
  }

  function patchCountdowns(e, nowMs, worldState) {
    if (!modalView) return;
    const t = tc();
    if (modalView.dailyCdNode) {
      const daily = getDailyFissure(nowMs, worldState);
      escribe(modalView.dailyCdNode, plantilla(t.dailyReset, { t: formatTime(daily.remainingMs) }));
    }
    if (modalView.echoCdNode) {
      const status = missionEchoStatus(e, nowMs);
      const energyFull = (e.vacio?.e ?? 0) >= VACIO.energiaMax;
      escribe(modalView.echoCdNode, echoStatusText(t, hayVacio(e), status, energyFull));
    }
    for (const item of modalView.cycleCdNodes) {
      const info = getTerrainClimate(item.terrain, nowMs, worldState);
      escribe(item.node, formatTime(info.remainingMs));
    }
  }

  function renderModal(e) {
    if (!modalView) return;
    if (!modalView.box.isConnected) {
      modalView = null;
      return;
    }
    const nowMs = Date.now();
    const second = Math.floor(nowMs / 1000);
    const worldState = getCachedOrbitalWorldState();
    const terrain = e.donde ?? TERRENO_INICIO;
    const attuned = Boolean(e.climate?.attuned);
    const unlocked = hayVacio(e);
    const energyFull = (e.vacio?.e ?? 0) >= VACIO.energiaMax;
    const echoCount = e.climate?.echoes?.length ?? 0;
    const fastKey = `${state.currentLang}|${terrain}|${attuned ? 1 : 0}|${unlocked ? 1 : 0}|${energyFull ? 1 : 0}|${echoCount}|${worldState ? 1 : 0}`;
    if (modalView.key && fastKey === modalView.fastKey && second === lastModalSecond) return;
    const currentClimate = getTerrainClimate(terrain, nowMs, worldState);
    const daily = getDailyFissure(nowMs, worldState);
    const echo = missionEchoStatus(e, nowMs);
    const dominant = dominantBoardFaction(e);
    const phasesKey = ORDEN_TERRENOS.map((id) => {
      const info = getTerrainClimate(id, nowMs, worldState);
      return `${id}:${info.phase}:${info.source}`;
    }).join(",");
    const key = [
      state.currentLang,
      terrain,
      attuned ? 1 : 0,
      unlocked ? 1 : 0,
      energyFull ? 1 : 0,
      daily.faction,
      echo.used,
      echo.webReady ? 1 : 0,
      dominant ? `${dominant.faction}:${dominant.count}:${dominant.total}` : "none",
      phasesKey,
    ].join("|");

    modalView.fastKey = fastKey;
    if (key === modalView.key) {
      lastModalSecond = second;
      patchCountdowns(e, nowMs, worldState);
      return;
    }
    modalView.key = key;
    lastModalSecond = second;

    const prevFocus = modalView.box.contains(document.activeElement)
      ? document.activeElement?.dataset?.foco ?? null
      : null;

    const t = tc();
    const at = ta();
    const isLive = currentClimate.source === "live";

    const topCard = creaNodo("div", "arz-climate-attune");
    const attuneRow = creaNodo("div", "arz-climate-attune-row");
    const toggleBtn = boton(
      `arz-chip arz-climate-toggle${attuned ? " arz-climate-toggle-on" : ""}`,
      "climate-attune-toggle",
      onToggleAttune,
      attuned ? t.attuneOn : t.attuneOff,
    );
    toggleBtn.setAttribute("aria-pressed", String(attuned));
    const sourcePill = creaNodo(
      "span",
      `arz-climate-source${isLive ? " arz-climate-source-live" : ""}`,
      isLive ? t.sourceLive : t.sourceUtc,
    );
    attuneRow.append(toggleBtn, sourcePill);
    const attuneHint = creaNodo("p", "arz-climate-hint", attuned ? t.attuneHintOn : t.attuneHintOff);

    const moodBox = creaNodo("div", "arz-climate-mood");
    const moodHead = creaNodo("div", "arz-climate-mood-head");
    moodHead.append(creaNodo("strong", "arz-climate-mood-title", t.companionTitle));
    if (dominant) {
      moodHead.append(
        creaNodo(
          "span",
          "arz-climate-mood-share",
          plantilla(t.companionShare, {
            f: at.cultivos[dominant.faction] ?? dominant.faction,
            n: fmtNumero(dominant.count),
            t: fmtNumero(dominant.total),
          }),
        ),
      );
    }
    const phaseName = t.phases[terrain]?.[currentClimate.phase] ?? currentClimate.phase;
    const moodText = dominant
      ? `${t.moods[dominant.faction] ?? t.moods.neutral} · ${at.terrenos[terrain] ?? terrain}: ${phaseName}`
      : `${t.moods.neutral} · ${at.terrenos[terrain] ?? terrain}: ${phaseName}`;
    moodBox.append(moodHead, creaNodo("p", "arz-climate-mood-line", moodText));
    topCard.append(attuneRow, attuneHint, moodBox);

    const dailyBanner = creaNodo("div", "arz-climate-daily");
    const dailyHead = creaNodo("div", "arz-climate-daily-head");
    const dailyTitle = creaNodo("span", "arz-climate-daily-title");
    dailyTitle.append(createFissureIcon(20), creaNodo("strong", "", t.dailyTitle));
    dailyHead.append(dailyTitle);
    const dailyCdNode = creaNodo("span", "arz-climate-countdown", plantilla(t.dailyReset, { t: formatTime(daily.remainingMs) }));
    dailyHead.append(dailyCdNode);
    const dailyBody = creaNodo(
      "div",
      "arz-climate-daily-body",
      plantilla(t.dailyBonus, {
        p: formatBonusPct(daily.bonus),
        f: at.cultivos[daily.faction] ?? daily.faction,
      }),
    );
    dailyBanner.append(dailyHead, dailyBody);

    const echoBox = creaNodo("div", "arz-climate-echo");
    const echoHead = creaNodo("div", "arz-climate-echo-head");
    echoHead.append(
      creaNodo("strong", "", t.echoTitle),
      creaNodo(
        "span",
        "arz-climate-echo-charges",
        plantilla(t.echoCharges, {
          n: fmtNumero(echo.remaining),
          m: fmtNumero(CLIMATE_LIMITS.echoMaxPerHour),
        }),
      ),
      creaNodo("span", "arz-climate-echo-energy", plantilla(t.echoEnergy, { e: fmtNumero(CLIMATE_LIMITS.echoEnergy) })),
    );
    const echoActions = creaNodo("div", "arz-climate-echo-actions");
    const echoCdNode = creaNodo("span", "arz-climate-countdown", echoStatusText(t, unlocked, echo, energyFull));
    const claimBtn = boton("arz-boton arz-climate-claim", "climate-echo-claim", onClaimWebEcho, t.echoClaim);
    claimBtn.disabled = !unlocked || energyFull || !echo.webReady;
    echoActions.append(echoCdNode, claimBtn);
    echoBox.append(echoHead, echoActions, creaNodo("p", "arz-climate-hint", t.echoHint));

    const cyclesWrap = creaNodo("div", "arz-climate-cycles");
    cyclesWrap.append(creaNodo("strong", "arz-climate-sub", t.cyclesTitle));
    const list = creaNodo("div", "arz-climate-list");
    const cycleCdNodes = [];

    for (const id of ORDEN_TERRENOS) {
      const info = getTerrainClimate(id, nowMs, worldState);
      const isCurrent = id === terrain;
      const row = creaNodo("div", `arz-climate-row${isCurrent ? " arz-climate-terrain-current" : ""}`);
      row.dataset.phase = info.phase;

      const rowHead = creaNodo("div", "arz-climate-row-head");
      const nameWrap = creaNodo("div", "arz-climate-row-name");
      nameWrap.append(iconoTerreno(id), creaNodo("strong", "", at.terrenos[id] ?? id));
      if (isCurrent) nameWrap.append(creaNodo("span", "arz-climate-current-tag", t.currentTerrain));

      const phaseWrap = creaNodo("span", "arz-climate-phase");
      phaseWrap.dataset.icon = info.icon;
      phaseWrap.append(createPhaseVisual(info.icon, 22, "arz-climate-phase-svg"), creaNodo("span", "", t.phases[id]?.[info.phase] ?? info.phase));

      const cdNode = creaNodo("span", "arz-climate-countdown", formatTime(info.remainingMs));
      cycleCdNodes.push({ terrain: id, node: cdNode });
      rowHead.append(nameWrap, phaseWrap, cdNode);

      const pills = creaNodo("div", "arz-climate-effects");
      for (const [statKey, val] of Object.entries(info.effects)) {
        const pill = creaNodo("span", "arz-climate-effect-pill", `${formatBonusPct(val)} ${t.stats[statKey] ?? statKey}`);
        pill.dataset.stat = statKey === "fissureBonus" ? "fissurePower" : statKey;
        pill.tabIndex = 0;
        pills.append(pill);
      }

      row.append(rowHead, pills);
      list.append(row);
    }
    cyclesWrap.append(list);

    modalView.dailyCdNode = dailyCdNode;
    modalView.echoCdNode = echoCdNode;
    modalView.cycleCdNodes = cycleCdNodes;

    rehaz(modalView.box, topCard, dailyBanner, echoBox, cyclesWrap);

    if (prevFocus && (!modalView.box.contains(document.activeElement) || document.activeElement.disabled)) {
      const escaped = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(prevFocus) : prevFocus;
      const target = modalView.box.querySelector(`[data-foco="${escaped}"]:not([disabled])`);
      (target ?? modalView.box.querySelector("button:not([disabled])") ?? modalView.box.closest(".orders-modal"))?.focus?.({ preventScroll: true });
    }
  }

  function actualiza() {
    if (disposed) return;
    const e = lee();
    if (!e) return;
    const nowMs = Date.now();
    triggerWorldStateFetch(nowMs);
    const worldState = getCachedOrbitalWorldState();
    const terrain = e.donde ?? TERRENO_INICIO;
    const info = getTerrainClimate(terrain, nowMs, worldState);
    const attuned = Boolean(e.climate?.attuned);
    const energyFull = (e.vacio?.e ?? 0) >= VACIO.energiaMax;
    const echoReady = hayVacio(e) && !energyFull && missionEchoStatus(e, nowMs).webReady;
    const secs = Math.floor(info.remainingMs / 1000);
    const btnKey = `${state.currentLang}|${terrain}|${info.phase}|${info.icon}|${secs}|${attuned ? 1 : 0}|${echoReady ? 1 : 0}`;
    if (btnKey !== lastBtnKey) {
      lastBtnKey = btnKey;
      const t = tc();
      if (info.icon !== lastBtnIcon) {
        lastBtnIcon = info.icon;
        const nextIcon = createPhaseVisual(info.icon, 15, "arz-climate-svg");
        iconNode.replaceWith(nextIcon);
        iconNode = nextIcon;
      }
      const phaseName = t.phases[terrain]?.[info.phase] ?? info.phase;
      escribe(labelNode, `${phaseName} · ${formatTime(info.remainingMs)}`);
      nodo.dataset.icon = info.icon;
      nodo.classList.toggle("arz-climate-attuned", attuned);
      nodo.classList.toggle("arz-climate-ready", echoReady);
      const showBadge = attuned || echoReady;
      badgeNode.classList.toggle("arz-climate-hidden", !showBadge);
      escribe(badgeNode, echoReady ? `+${fmtNumero(CLIMATE_LIMITS.echoEnergy)}` : attuned ? t.attunedBadge : "");
      nodo.title = `${t.title}: ${phaseName}`;
    }
    if (modalView) renderModal(e);
  }

  function traduce() {
    lastBtnKey = "";
    lastModalSecond = -1;
    if (modalView) modalView.key = "";
    actualiza();
  }

  triggerWorldStateFetch(Date.now());

  return {
    nodo,
    actualiza,
    traduce,
    desmonta() {
      disposed = true;
      unsubRewards();
      unsubRelic();
      modalView?.close();
      modalView = null;
    },
  };
}
