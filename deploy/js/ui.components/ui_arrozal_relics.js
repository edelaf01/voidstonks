import { state } from "../state.js";
import { ARROZAL_RELICS_TEXTS } from "../assets/arrozal_relics_texts.js";
import { ARROZAL_TEXTS } from "../assets/arrozal_texts.js";
import { fetchOrbitalWorldState } from "../services/arrozal_climate.service.js";
import { hitWeeklyInvasion } from "../utils/arrozal/motor.js";
import { HORA_ARROZAL } from "../utils/arrozal/reglas.js";
import {
  abandonWeeklyInvasion,
  BARO_CATALOG,
  BARO_ORDER,
  buyBaroItem,
  chooseSquadRelicReward,
  getBaroSchedule,
  getWeeklyInvasion,
  openSquadRelic,
  RELIC_MARKET_LIMITS,
  RELIC_REFINEMENTS,
  RELIC_REWARD_ORDER,
  RELIC_REWARDS,
  RELIC_TIERS,
  relicMarketBonuses,
  scannerResonanceStatus,
  startWeeklyInvasion,
  traceCapFor,
} from "../utils/arrozal/relic_market.js";
import { fmtNumero, fmtRestante } from "../utils/formato.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { barra, boton, escribe, grano, llena, planta, rehaz } from "./ui_arrozal_tienda.js";
import { getLastScannerResonance } from "./ui_arrozal_relic_scanner.js";
import { creaNodo, creaVentana } from "./ui_ventana.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const REFINEMENT_ORDER = ["intact", "exceptional", "flawless", "radiant"];
const TABS = ["relics", "baro", "invasion"];

const SVG_PATHS = {
  relic: "M12 2 5 6.2v11.6L12 22l7-4.2V6.2L12 2zm0 2.6 4.7 2.8v8.9L12 19.1l-4.7-2.8V7.4L12 4.6zm0 2.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4z",
  baro: "M12 2l3 6.5L22 12l-7 3.5L12 22l-3-6.5L2 12l7-3.5L12 2zm0 5.5L9.5 12 12 16.5 14.5 12 12 7.5z",
  sword: "M19.5 3.5l1 1-9.6 9.6 2.1 2.1-1.4 1.4-2.1-2.1-3.8 3.8-2.2.8.8-2.2 3.8-3.8-2.1-2.1 1.4-1.4 2.1 2.1 9.6-9.6z",
};

const BARO_ART = {
  prisma_skana: { src: "assets/relic_contents/prisma_skana.webp" },
  prisma_grakata: { src: "assets/relic_contents/prisma_grakata.webp" },
  prisma_shade: { src: "assets/relic_contents/prisma_shade.webp" },
  prisma_arrows: { src: "assets/relic_contents/paris_prime.webp" },
  baro_energize: { src: "assets/relic_contents/arcane_energize.webp" },
  baro_grace: { src: "assets/relic_contents/arcane_grace.webp" },
  baro_avenger: { src: "assets/relic_contents/arcane_avenger.webp" },
  baro_aegis: { src: "assets/relic_contents/arcane_aegis.webp" },
  primed_continuity: { primed: "madurai" },
  primed_flow: { primed: "naramon" },
  primed_reach: { primed: "madurai" },
  primed_pressure: { primed: "madurai" },
};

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

function createBaroArt(itemId) {
  const art = BARO_ART[itemId];
  if (art?.primed) {
    const badge = creaNodo("span", "arz-relic-primed-art");
    badge.append(
      createImg("assets/mod_frame/legendary_background.webp", "arz-relic-primed-bg", 40),
      createImg(`assets/mod_frame/polarity_${art.primed}.webp`, "arz-relic-primed-pol", 20),
    );
    return badge;
  }
  const thumb = creaNodo("span", "arz-relic-baro-thumb");
  thumb.append(createImg(art?.src ?? "assets/items/relic_pack.webp", "arz-relic-img", 36));
  return thumb;
}

const tr = () => ARROZAL_RELICS_TEXTS[state.currentLang] ?? ARROZAL_RELICS_TEXTS.es;
const ta = () => ARROZAL_TEXTS[state.currentLang] ?? ARROZAL_TEXTS.es;
const formatTime = (ms) => fmtRestante(Math.max(0, ms), { desde: "s", segundos: ms < HORA_ARROZAL });
const factionName = (code) => ta().cultivos?.[code] ?? code;
const safeNow = (e, now = Date.now()) => Math.max(now, Number.isFinite(e?.maxT) ? e.maxT : 0);

function buildSvg(name, className = "arz-relic-svg") {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", SVG_PATHS[name] || SVG_PATHS.relic);
  path.setAttribute("fill", "currentColor");
  path.setAttribute("fill-rule", "evenodd");
  svg.append(path);
  return svg;
}

function formatPct(value) {
  const pct = Math.round(value * 100);
  return `${pct < 0 ? "−" : "+"}${fmtNumero(Math.abs(pct))} %`;
}

function formatEffects(t, effects) {
  return Object.entries(effects)
    .map(([key, val]) => `${formatPct(val)} ${t.effects[key] ?? key}`)
    .join(" · ");
}

function totalRelics(m) {
  if (!m?.relics) return 0;
  return RELIC_TIERS.reduce((sum, tier) => sum + (m.relics[tier] ?? 0), 0);
}

const formatBaroBannerText = (t, schedule) => {
  const base = plantilla(schedule.isVisiting ? t.baroVisiting : t.baroAway, { t: formatTime(schedule.remainingMs) });
  return schedule.isVisiting && schedule.location ? `${base} · ${schedule.location}` : base;
};

export function createRelicMarketUI({ lee, di, alCambiar, isWeakPoint = () => false }) {
  let modalView = null;
  let activeTab = "relics";
  let selectedRefinement = "intact";
  let lastBtnKey = "";
  let lastModalSecond = -1;
  let lastWeakPoint = null;
  let lastFlashKey = "";
  let lastReward = null;
  let disposed = false;

  const nodo = boton("arz-chip arz-relic-btn", "relics-open", openModal);
  const labelNode = creaNodo("span", "arz-relic-btn-label");
  const badgeNode = creaNodo("span", "arz-relic-badge arz-relic-hidden");
  nodo.append(buildSvg("relic"), labelNode, badgeNode);

  function syncLiveBaro() {
    fetchOrbitalWorldState().then(() => {
      if (!disposed && modalView?.box?.isConnected && lee()) {
        actualiza();
      }
    });
  }

  function notifyAndRefresh(msg, res = undefined) {
    if (msg) di(msg);
    alCambiar(res);
    actualiza();
  }

  function openModal() {
    const e = lee();
    if (!e) return;
    modalView?.close();
    if (e.relicMarket?.pending) activeTab = "relics";
    const t = tr();
    const box = creaNodo("div", "arz-relic-modal");
    const win = creaVentana(t.title, t.close, "arz-ventana", () => {
      if (modalView?.box === box) modalView = null;
    });
    win.caja.append(box);
    modalView = {
      box,
      close: win.cerrar,
      key: "",
      countdownNode: null,
      countdownMode: null,
      strikeBtn: null,
      strikeLabel: null,
    };
    lastModalSecond = -1;
    lastWeakPoint = null;
    lastReward = null;
    win.mostrar();
    renderModal(e, safeNow(e));
    syncLiveBaro();
  }

  function onOpenRelic(tier) {
    const e = lee();
    if (!e) return;
    const res = openSquadRelic(e, tier, selectedRefinement);
    if (!res.ok) return;
    lastReward = null;
    notifyAndRefresh(null);
    modalView?.box?.closest(".orders-modal")?.scrollTo?.({ top: 0, behavior: "smooth" });
  }

  function onChooseReward(idx) {
    const e = lee();
    if (!e) return;
    const res = chooseSquadRelicReward(e, idx);
    if (!res.ok) return;
    const t = tr();
    const name = t.relicRewards[res.rewardId] ?? res.rewardId;
    const fx = RELIC_REWARDS[res.rewardId] ? formatEffects(t, RELIC_REWARDS[res.rewardId].effects) : "";
    lastReward = { rewardId: res.rewardId, rarity: res.rarity, unlocked: res.unlocked, ducatsAdded: res.ducatsAdded };
    if (modalView) modalView.key = "";
    const msg = res.unlocked
      ? plantilla(t.rewardNewToast, { n: name, fx })
      : plantilla(t.rewardDupToast, { n: name, d: fmtNumero(res.ducatsAdded) });
    notifyAndRefresh(msg);
    modalView?.box?.closest(".orders-modal")?.scrollTo?.({ top: 0, behavior: "smooth" });
  }

  function onBuyBaro(itemId) {
    const e = lee();
    if (!e) return;
    const res = buyBaroItem(e, itemId, safeNow(e));
    if (!res.ok) return;
    const t = tr();
    notifyAndRefresh(plantilla(t.baroBoughtToast, { n: t.baroItems[itemId] ?? itemId }));
  }

  function onStartInvasion(side) {
    const e = lee();
    if (!e) return;
    const res = startWeeklyInvasion(e, side, safeNow(e));
    if (!res.ok) return;
    notifyAndRefresh(null);
  }

  function onAbandonInvasion() {
    const e = lee();
    if (!e) return;
    abandonWeeklyInvasion(e, safeNow(e));
    notifyAndRefresh(null);
  }

  function onStrikeInvasion() {
    const e = lee();
    if (!e) return;
    const now = Date.now();
    const critical = Boolean(isWeakPoint(now));
    const prevRound = e.relicMarket?.invasion?.round ?? 1;
    const res = hitWeeklyInvasion(e, safeNow(e, now), { critical });
    if (!res.ok) return;
    const t = tr();
    if (res.completed) {
      lastFlashKey = "";
      notifyAndRefresh(
        plantilla(t.invasionDoneToast, { v: fmtNumero(res.tracesAdded), g: grano(res.grano) }),
        res,
      );
      return;
    }
    const nextInv = e.relicMarket?.invasion;
    lastFlashKey = nextInv ? `${nextInv.week}:${nextInv.round}:${nextInv.hitsLeft}` : "";
    notifyAndRefresh(res.roundCleared ? plantilla(t.invasionRoundToast, { n: prevRound }) : null);
  }

  function buildResourcesBar(t, e) {
    const m = e.relicMarket ?? { traces: 0, ducats: 0, owned: [], baro: [] };
    const cap = traceCapFor(e);
    const barWrap = creaNodo("div", "arz-relic-resources");

    const traceCard = creaNodo("div", "arz-relic-trace-box");
    traceCard.dataset.stat = "voidTraces";
    traceCard.tabIndex = 0;
    const traceHead = creaNodo("span", "arz-relic-inline");
    traceHead.append(
      createImg("assets/relic_contents/void_traces.webp", "arz-relic-img", 16),
      creaNodo("span", "arz-relic-pill-text", plantilla(t.tracesPill, { n: fmtNumero(m.traces), m: fmtNumero(cap) })),
    );
    traceCard.append(traceHead);
    const meter = barra();
    meter.classList.add("arz-relic-trace-bar");
    llena(meter, cap > 0 ? m.traces / cap : 0);
    traceCard.append(meter);

    const ducatsPill = creaNodo("span", "arz-vacio-pill arz-relic-ducat-pill arz-relic-inline");
    ducatsPill.dataset.stat = "ducats";
    ducatsPill.tabIndex = 0;
    ducatsPill.append(
      createImg("assets/Ducats.webp", "arz-relic-img", 15),
      creaNodo("span", "", plantilla(t.ducatsPill, { n: fmtNumero(m.ducats) })),
    );
    const colOwned = (m.owned?.length ?? 0) + (m.baro?.length ?? 0);
    const colMax = RELIC_REWARD_ORDER.length + BARO_ORDER.length;
    const colPill = creaNodo("span", "arz-vacio-pill arz-relic-inline");
    colPill.append(
      createImg("assets/items/relic_pack.webp", "arz-relic-img", 16),
      creaNodo("span", "", plantilla(t.collectionPill, { n: fmtNumero(colOwned), m: fmtNumero(colMax) })),
    );

    barWrap.append(traceCard, ducatsPill, colPill);
    const freeRad = m.freeRadiant ?? 0;
    if (freeRad > 0) {
      barWrap.append(creaNodo("span", "arz-vacio-pill arz-relic-free-pill", plantilla(t.freeRadiantBadge, { n: fmtNumero(freeRad) })));
    }
    if (colOwned > 0) {
      const colFx = formatEffects(t, relicMarketBonuses(e));
      if (colFx) {
        const sum = creaNodo("div", "arz-relic-collection-summary");
        sum.append(creaNodo("strong", "", t.activeCollection), creaNodo("span", "", ` ${colFx}`));
        barWrap.append(sum);
      }
    }
    return barWrap;
  }

  function buildTabs(t, hasPending) {
    const tabBar = creaNodo("div", "arz-relic-tabs");
    tabBar.setAttribute("role", "tablist");
    for (const id of TABS) {
      const selected = activeTab === id;
      const b = boton(`arz-chip arz-relic-tab${selected ? " arz-relic-tab-active" : ""}`, `relic-tab-${id}`, () => {
        activeTab = id;
        lastWeakPoint = null;
        const cur = lee();
        if (cur) renderModal(cur, safeNow(cur));
        if (id === "baro") syncLiveBaro();
      }, t.tabs[id]);
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(selected));
      if (id === "relics" && hasPending) b.classList.add("arz-relic-tab-alert");
      tabBar.append(b);
    }
    return tabBar;
  }

  function buildPendingPicker(t, pending) {
    const panel = creaNodo("div", "arz-relic-squad");
    panel.append(creaNodo("strong", "arz-relic-squad-title", t.squadPrompt));
    const grid = creaNodo("div", "arz-relic-squad-grid");
    pending.choices.forEach((choice, idx) => {
      const reward = RELIC_REWARDS[choice.rewardId];
      const card = boton(`arz-relic-choice arz-rarity-${choice.rarity}`, `relic-pick-${idx}`, () => onChooseReward(idx));
      const head = creaNodo("div", "arz-relic-choice-head");
      const statusBadge = creaNodo("span", `arz-relic-status-badge arz-relic-inline${choice.isNew ? " arz-relic-new" : " arz-relic-dup"}`);
      if (choice.isNew) {
        statusBadge.textContent = t.badgeNew;
      } else {
        statusBadge.append(
          createImg("assets/Ducats.webp", "arz-relic-img", 14),
          creaNodo("span", "", plantilla(t.badgeDup, { d: fmtNumero(choice.ducats) })),
        );
      }
      head.append(
        creaNodo("span", `arz-relic-rarity-tag arz-rarity-${choice.rarity}`, t.rarities[choice.rarity]),
        statusBadge,
      );
      const art = creaNodo("span", "arz-relic-choice-art");
      art.dataset.rarity = choice.rarity;
      art.append(createImg(`assets/relic_contents/${choice.rewardId}.webp`, "arz-relic-choice-img", 56));
      const name = creaNodo("strong", "arz-relic-choice-name", t.relicRewards[choice.rewardId] ?? choice.rewardId);
      const fx = creaNodo("span", "arz-relic-effects", reward ? formatEffects(t, reward.effects) : "");
      card.append(head, art, name, fx);
      grid.append(card);
    });
    panel.append(grid);
    return panel;
  }

  function buildRelicsTab(t, e, scan) {
    const m = e.relicMarket;
    const frag = creaNodo("div", "arz-relic-section");

    if (m.pending) {
      frag.append(buildPendingPicker(t, m.pending));
    } else if (lastReward) {
      const rInfo = RELIC_REWARDS[lastReward.rewardId];
      const name = t.relicRewards[lastReward.rewardId] ?? lastReward.rewardId;
      const box = creaNodo("div", `arz-relic-result ${lastReward.unlocked ? "arz-relic-result-new" : "arz-relic-result-dup"}`);
      const art = creaNodo("span", "arz-relic-thumb");
      art.dataset.rarity = lastReward.rarity ?? rInfo?.rarity ?? "common";
      art.append(createImg(`assets/relic_contents/${lastReward.rewardId}.webp`, "arz-relic-img", 40));
      const info = creaNodo("div", "arz-relic-result-info");
      info.append(
        creaNodo("strong", "", plantilla(lastReward.unlocked ? t.lastRewardNew : t.lastRewardDup, { n: name, d: fmtNumero(lastReward.ducatsAdded) })),
      );
      if (lastReward.unlocked && rInfo) {
        info.append(creaNodo("span", "arz-relic-effects", plantilla(t.lastRewardBonus, { fx: formatEffects(t, rInfo.effects), c: fmtNumero(Math.round(RELIC_MARKET_LIMITS.collectionRelicProd * 100)) })));
      } else {
        const dupSub = creaNodo("span", "arz-relic-effects arz-relic-inline");
        dupSub.append(createImg("assets/Ducats.webp", "arz-relic-img", 14), creaNodo("span", "", `+${fmtNumero(lastReward.ducatsAdded)}`));
        info.append(dupSub);
      }
      box.append(art, info);
      frag.append(box);
    }

    const freeRad = m.freeRadiant ?? 0;
    const refBox = creaNodo("div", "arz-relic-ref-row");
    refBox.append(creaNodo("span", "arz-relic-sub", t.refinementLabel));
    const refBtns = creaNodo("div", "arz-relic-ref-btns");
    for (const ref of REFINEMENT_ORDER) {
      const cfg = RELIC_REFINEMENTS[ref];
      const selected = selectedRefinement === ref;
      const isFreeRad = ref === "radiant" && freeRad > 0;
      const b = boton(
        `arz-chip arz-relic-ref-btn${selected ? " arz-relic-ref-active" : ""}${isFreeRad ? " arz-relic-ref-free" : ""}`,
        `relic-ref-${ref}`,
        () => {
          selectedRefinement = ref;
          const cur = lee();
          if (cur) renderModal(cur, safeNow(cur));
        },
      );
      b.setAttribute("aria-pressed", String(selected));
      const hintText = isFreeRad
        ? t.freeRadiantHint
        : plantilla(t.refinementHint, { c: fmtNumero(cfg.cost), p: fmtNumero(Math.round(cfg.weights[2] * 100)) });
      b.append(
        creaNodo("strong", "", t.refinements[ref]),
        creaNodo("span", "arz-relic-ref-hint", hintText),
      );
      refBtns.append(b);
    }
    refBox.append(refBtns);

    const tierGrid = creaNodo("div", "arz-relic-tier-grid");
    const refCost = RELIC_REFINEMENTS[selectedRefinement].cost;
    const freeRadReady = selectedRefinement === "radiant" && freeRad > 0;
    for (const tier of RELIC_TIERS) {
      const count = m.relics[tier] ?? 0;
      const card = creaNodo("div", "arz-relic-tier-card");
      card.dataset.tier = tier;
      const head = creaNodo("div", "arz-relic-tier-head");
      const meta = creaNodo("div", "arz-relic-tier-meta");
      meta.append(
        creaNodo("strong", "arz-relic-tier-name", t.tiers[tier]),
        creaNodo("span", "arz-relic-tier-count", plantilla(t.relicOwned, { n: fmtNumero(count) })),
      );
      head.append(createImg(`assets/relic_tiers/${tier}.webp`, "arz-relic-tier-img", 38), meta);
      const rewardList = creaNodo("div", "arz-relic-drop-list");
      for (const id of RELIC_REWARD_ORDER) {
        const r = RELIC_REWARDS[id];
        if (r.tier !== tier) continue;
        const has = m.owned.includes(id);
        const item = creaNodo("span", `arz-relic-drop-item arz-rarity-${r.rarity}${has ? " arz-relic-drop-owned" : ""}`);
        const thumb = creaNodo("span", "arz-relic-thumb");
        thumb.dataset.rarity = r.rarity;
        thumb.append(createImg(`assets/relic_contents/${id}.webp`, "arz-relic-img", 28));
        const fx = formatEffects(t, r.effects);
        if (fx) item.title = fx;
        item.append(thumb, creaNodo("span", "arz-relic-drop-name", t.relicRewards[id] ?? id));
        if (fx) item.append(creaNodo("span", "arz-relic-drop-fx", fx));
        rewardList.append(item);
      }
      let btnLabel = t.openRelic;
      let disabled = false;
      if (m.pending) {
        btnLabel = t.openPending;
        disabled = true;
      } else if (count < 1) {
        btnLabel = t.openNoRelic;
        disabled = true;
      } else if (!freeRadReady && m.traces < refCost) {
        btnLabel = t.openNoTraces;
        disabled = true;
      }
      const openBtn = boton("arz-boton arz-relic-open-btn", `relic-open-${tier}`, () => onOpenRelic(tier), btnLabel);
      openBtn.disabled = disabled;
      card.append(head, rewardList, openBtn);
      tierGrid.append(card);
    }

    const scannerRow = creaNodo("div", "arz-relic-scanner-row");
    const scannerHead = creaNodo("div", "arz-relic-scanner-head");
    scannerHead.append(
      creaNodo("strong", "arz-relic-sub", t.scannerTitle),
      creaNodo("span", "arz-vacio-pill", plantilla(t.scannerCharges, { n: fmtNumero(scan.remaining), m: fmtNumero(scan.maxPerHour) })),
    );
    scannerRow.append(scannerHead, creaNodo("p", "arz-relic-hint", t.scannerHint));
    const lastScan = getLastScannerResonance();
    if (lastScan?.text) {
      scannerRow.append(creaNodo("span", "arz-relic-effects", lastScan.text));
    }

    const hint = creaNodo("p", "arz-relic-hint", t.squadAllyHint);
    frag.append(refBox, tierGrid, scannerRow, hint);
    return frag;
  }

  function buildBaroCard(t, m, itemId, canBuyWindow) {
    const item = BARO_CATALOG[itemId];
    const owned = m.baro.includes(itemId);
    const canAfford = m.ducats >= item.cost;
    const card = creaNodo("div", `arz-relic-baro-card${owned ? " arz-relic-baro-owned" : ""}`);
    const main = creaNodo("div", "arz-relic-baro-main");
    const info = creaNodo("div", "arz-relic-baro-info");
    info.append(
      creaNodo("strong", "arz-relic-baro-name", t.baroItems[itemId] ?? itemId),
      creaNodo("span", "arz-relic-effects", formatEffects(t, item.effects)),
    );
    main.append(createBaroArt(itemId), info);
    const showPrice = !owned && canAfford;
    const label = owned ? t.baroOwned : canAfford ? plantilla(t.baroBuy, { n: fmtNumero(item.cost) }) : t.baroNoDucats;
    const btn = boton(
      owned || !canAfford || !canBuyWindow ? "arz-chip arz-relic-buy-btn" : "arz-boton arz-relic-buy-btn",
      `baro-buy-${itemId}`,
      () => onBuyBaro(itemId),
    );
    if (showPrice) {
      btn.append(createImg("assets/Ducats.webp", "arz-relic-img", 14), creaNodo("span", "", label));
    } else {
      btn.textContent = label;
    }
    btn.disabled = owned || !canAfford || !canBuyWindow;
    card.append(main, btn);
    return card;
  }

  function buildBaroTab(t, e, now) {
    const m = e.relicMarket;
    const schedule = getBaroSchedule(now);
    const frag = creaNodo("div", "arz-relic-section");

    const status = creaNodo("div", `arz-relic-baro-banner${schedule.isVisiting ? " arz-relic-baro-here" : ""}`);
    const statusText = creaNodo("span", "arz-relic-countdown", formatBaroBannerText(t, schedule));
    const sourcePill = creaNodo("span", "arz-vacio-pill", schedule.source === "live" ? t.baroSourceLive : t.baroSourceUtc);
    status.append(buildSvg("baro"), statusText, sourcePill);
    modalView.countdownNode = statusText;
    modalView.countdownMode = "baro";

    const featWrap = creaNodo("div", "arz-relic-group");
    featWrap.append(creaNodo("strong", "arz-relic-sub", schedule.isVisiting ? t.baroFeatured : t.baroFeaturedClosed));
    const featGrid = creaNodo("div", "arz-relic-baro-grid");
    for (const id of schedule.featured) {
      featGrid.append(buildBaroCard(t, m, id, schedule.isVisiting));
    }
    featWrap.append(featGrid);

    const archWrap = creaNodo("div", "arz-relic-group");
    archWrap.append(creaNodo("strong", "arz-relic-sub", t.baroArchive));
    const archGrid = creaNodo("div", "arz-relic-baro-grid");
    for (const id of schedule.archive) {
      archGrid.append(buildBaroCard(t, m, id, true));
    }
    archWrap.append(archGrid);

    frag.append(status, featWrap, archWrap);
    return frag;
  }

  function buildInvasionTab(t, e, now) {
    const m = e.relicMarket;
    const weekly = getWeeklyInvasion(now);
    const inv = m.invasion?.week === weekly.weekIndex
      ? m.invasion
      : { week: weekly.weekIndex, claimed: false, side: null, round: 0, hitsLeft: 0 };
    const frag = creaNodo("div", "arz-relic-section");

    const banner = creaNodo("div", "arz-relic-invasion-banner");
    const timer = creaNodo("span", "arz-relic-countdown", plantilla(t.invasionEnds, { t: formatTime(weekly.remainingMs) }));
    banner.append(creaNodo("strong", "", `${factionName(weekly.sides[0])} vs ${factionName(weekly.sides[1])}`), timer);
    modalView.countdownNode = timer;
    modalView.countdownMode = "invasion";
    frag.append(banner);

    const rewardHint = creaNodo("p", "arz-relic-hint arz-relic-reward-row");
    rewardHint.append(
      createImg("assets/relic_contents/void_traces.webp", "arz-relic-img", 15),
      createImg("assets/items/relic_pack.webp", "arz-relic-img", 15),
      creaNodo(
        "span",
        "",
        plantilla(t.invasionRewardHint, { v: fmtNumero(RELIC_MARKET_LIMITS.invasionTraces), m: fmtNumero(RELIC_MARKET_LIMITS.invasionGrainMinutes) }),
      ),
    );
    frag.append(rewardHint);

    if (inv.claimed) {
      const done = creaNodo("div", "arz-relic-invasion-done");
      done.append(buildSvg("sword"), creaNodo("strong", "", t.invasionCompleted));
      frag.append(done);
      return frag;
    }

    if (inv.round <= 0) {
      const choose = creaNodo("div", "arz-relic-invasion-choose");
      choose.append(creaNodo("span", "arz-relic-sub", t.invasionChoose));
      const row = creaNodo("div", "arz-relic-side-row");
      for (const side of weekly.sides) {
        const b = boton("arz-boton arz-relic-side-btn", `inv-side-${side}`, () => onStartInvasion(side));
        b.append(planta(side), creaNodo("span", "", plantilla(t.invasionDefend, { f: factionName(side) })));
        row.append(b);
      }
      choose.append(row);
      frag.append(choose);
      return frag;
    }

    const maxHits = RELIC_MARKET_LIMITS.invasionHits[inv.round - 1] ?? 3;
    const invKey = `${inv.week}:${inv.round}:${inv.hitsLeft}`;
    const shouldFlash = lastFlashKey !== "" && lastFlashKey === invKey;
    if (shouldFlash) lastFlashKey = "";
    const fight = creaNodo("div", `arz-relic-invasion-fight${shouldFlash ? " arz-relic-hit-flash" : ""}`);
    const fightHead = creaNodo("div", "arz-relic-fight-head");
    const fightSide = creaNodo("span", "arz-relic-inline");
    fightSide.append(planta(inv.side), creaNodo("strong", "", plantilla(t.invasionFighting, { f: factionName(inv.side) })));
    fightHead.append(
      fightSide,
      creaNodo("span", "arz-vacio-pill", plantilla(t.invasionRound, { n: inv.round })),
    );

    const hpRow = creaNodo("div", "arz-relic-hp-row");
    hpRow.append(creaNodo("span", "arz-relic-hp-label", plantilla(t.invasionHp, { n: inv.hitsLeft, m: maxHits })));
    const pips = creaNodo("div", "arz-relic-hp-pips");
    for (let i = 0; i < maxHits; i++) {
      pips.append(creaNodo("span", `arz-relic-hp-pip${i < inv.hitsLeft ? " arz-relic-hp-full" : ""}`));
    }
    hpRow.append(pips);

    const actions = creaNodo("div", "arz-relic-fight-actions");
    const weak = Boolean(isWeakPoint(now));
    lastWeakPoint = weak;
    const strikeBtn = boton(`arz-boton arz-relic-strike-btn${weak ? " arz-relic-weak-point" : ""}`, "inv-strike", onStrikeInvasion);
    const strikeLabel = creaNodo("span", "", weak ? t.invasionWeakPoint : t.invasionStrike);
    strikeBtn.append(buildSvg("sword"), strikeLabel);
    modalView.strikeBtn = strikeBtn;
    modalView.strikeLabel = strikeLabel;

    const abandonBtn = boton("arz-chip arz-relic-abandon-btn", "inv-abandon", onAbandonInvasion, t.invasionAbandon);
    actions.append(strikeBtn, abandonBtn);
    fight.append(fightHead, hpRow, actions);
    frag.append(fight);
    return frag;
  }

  function renderModal(e, now) {
    if (!modalView) return;
    if (!modalView.box.isConnected) {
      modalView = null;
      return;
    }
    const m = e.relicMarket;
    if (!m) return;
    const effNow = safeNow(e, now);
    const schedule = getBaroSchedule(effNow);
    const weekly = getWeeklyInvasion(effNow);
    const scan = scannerResonanceStatus(e, effNow);
    const inv = m.invasion?.week === weekly.weekIndex ? m.invasion : { week: weekly.weekIndex, claimed: false, side: null, round: 0, hitsLeft: 0 };
    const key = [
      state.currentLang,
      activeTab,
      selectedRefinement,
      e.rango ?? 0,
      e.formas ?? 0,
      m.traces,
      m.ducats,
      m.freeRadiant ?? 0,
      scan.remaining,
      RELIC_TIERS.map((tier) => m.relics[tier] ?? 0).join(","),
      m.owned.join(","),
      m.baro.join(","),
      m.pending ? `${m.pending.tier}:${m.pending.refinement}:${m.pending.choices.map((c) => c.rewardId).join(",")}` : "none",
      lastReward ? `${lastReward.rewardId}:${lastReward.unlocked ? 1 : 0}:${lastReward.ducatsAdded}` : "",
      getLastScannerResonance()?.at ?? 0,
      schedule.weekIndex,
      schedule.isVisiting ? 1 : 0,
      schedule.source,
      schedule.location ?? "",
      inv.week,
      inv.claimed ? 1 : 0,
      inv.side ?? "-",
      inv.round,
      inv.hitsLeft,
    ].join("|");

    if (key !== modalView.key) {
      modalView.key = key;
      modalView.countdownNode = null;
      modalView.countdownMode = null;
      modalView.strikeBtn = null;
      modalView.strikeLabel = null;
      lastModalSecond = Math.floor(effNow / 1000);

      const prevFocus = modalView.box.contains(document.activeElement)
        ? document.activeElement?.dataset?.foco ?? null
        : null;

      const t = tr();
      const resources = buildResourcesBar(t, e);
      const tabs = buildTabs(t, Boolean(m.pending));
      const body = activeTab === "baro"
        ? buildBaroTab(t, e, effNow)
        : activeTab === "invasion"
          ? buildInvasionTab(t, e, effNow)
          : buildRelicsTab(t, e, scan);

      rehaz(modalView.box, resources, tabs, body);

      if (prevFocus && (!modalView.box.contains(document.activeElement) || document.activeElement.disabled)) {
        const escaped = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(prevFocus) : prevFocus;
        const target = modalView.box.querySelector(`[data-foco="${escaped}"]:not([disabled])`);
        (target ?? modalView.box.querySelector("button:not([disabled])") ?? modalView.box.closest(".orders-modal"))?.focus?.({ preventScroll: true });
      }
      return;
    }

    const sec = Math.floor(effNow / 1000);
    if (sec !== lastModalSecond && modalView.countdownNode) {
      lastModalSecond = sec;
      const t = tr();
      if (modalView.countdownMode === "baro") {
        escribe(modalView.countdownNode, formatBaroBannerText(t, schedule));
      } else if (modalView.countdownMode === "invasion") {
        escribe(modalView.countdownNode, plantilla(t.invasionEnds, { t: formatTime(weekly.remainingMs) }));
      }
    }

    if (activeTab === "invasion" && !inv.claimed && inv.round > 0 && modalView.strikeBtn) {
      const weak = Boolean(isWeakPoint(now));
      if (weak !== lastWeakPoint) {
        lastWeakPoint = weak;
        const t = tr();
        modalView.strikeBtn.classList.toggle("arz-relic-weak-point", weak);
        escribe(modalView.strikeLabel, weak ? t.invasionWeakPoint : t.invasionStrike);
      }
    }
  }

  function actualiza() {
    const e = lee();
    if (!e) return;
    const now = Date.now();
    const m = e.relicMarket;
    const relicsCount = totalRelics(m);
    const hasPending = Boolean(m?.pending);
    const schedule = getBaroSchedule(safeNow(e, now));
    const btnKey = `${state.currentLang}|${relicsCount}|${hasPending ? 1 : 0}|${schedule.isVisiting ? 1 : 0}`;
    if (btnKey !== lastBtnKey) {
      lastBtnKey = btnKey;
      const t = tr();
      escribe(labelNode, t.button);
      const badgeText = hasPending ? "!" : fmtNumero(relicsCount);
      escribe(badgeNode, badgeText);
      badgeNode.classList.toggle("arz-relic-hidden", !hasPending && relicsCount === 0);
      nodo.classList.toggle("arz-relic-pending", hasPending);
      nodo.classList.toggle("arz-relic-baro-live", schedule.isVisiting);
    }
    if (modalView) renderModal(e, now);
  }

  function traduce() {
    lastBtnKey = "";
    lastModalSecond = -1;
    lastWeakPoint = null;
    if (modalView) modalView.key = "";
    actualiza();
  }

  return {
    nodo,
    actualiza,
    traduce,
    desmonta() {
      disposed = true;
      lastReward = null;
      modalView?.close();
      modalView = null;
    },
  };
}
