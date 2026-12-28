import { ARROZAL_RELICS_TEXTS } from "../assets/arrozal_relics_texts.js";
import { cargaArrozal, guardaArrozal } from "../services/arrozal.service.js";
import { state } from "../state.js";
import {
  applyScannerRelicReward,
  classifyScannedPrimeReward,
  upgradeScannerRelicReward,
} from "../utils/arrozal/relic_market.js";
import { fmtNumero } from "../utils/formato.js";
import { escucha } from "../utils/ganchos.js";
import { ducadosDePieza } from "../utils/inventory/catalog_parts.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { showToast } from "./ui_components.js";

const TOAST_BY_RARITY = {
  common: "scannerToastCommon",
  uncommon: "scannerToastUncommon",
  rare: "scannerToastRare",
};
const UPGRADE_WINDOW_MS = 180_000;
const RELIC_TIER_RE = /^(lith|meso|neo|axi)\b/i;

let listenersBound = false;
let isBgEnabled = () => false;
let liveTarget = null;
let pendingUpgrade = null;
let lastScanMsg = null;

function formatResonanceToast(res, partName) {
  const t = ARROZAL_RELICS_TEXTS[state.currentLang] ?? ARROZAL_RELICS_TEXTS.es;
  let msg = plantilla(t[TOAST_BY_RARITY[res.rarity]], {
    p: partName,
    v: fmtNumero(res.tracesAdded),
    d: fmtNumero(res.ducatsAdded),
    t: res.relicDrop ? (t.tiers[res.relicDrop.tier] ?? res.relicDrop.tier) : "",
  });
  if (res.freeRadiantAdded > 0) {
    msg = `${msg} · ${plantilla(t.freeRadiantBadge, { n: fmtNumero(res.freeRadiant) })}`;
  }
  return msg;
}

function tierFromName(name) {
  const match = typeof name === "string" ? RELIC_TIER_RE.exec(name.trim()) : null;
  return match ? match[1].toLowerCase() : null;
}

function withTargetSave(applyFn) {
  const live = liveTarget?.lee?.();
  if (live) {
    const out = applyFn(live);
    if (!out?.res?.ok) return;
    const msg = formatResonanceToast(out.res, out.partName);
    lastScanMsg = { text: msg, at: Date.now() };
    liveTarget.di?.(msg);
    liveTarget.alCambiar?.();
    showToast(msg, "info");
    return;
  }
  if (!isBgEnabled()) return;
  const loaded = cargaArrozal(Date.now());
  if (!loaded || loaded.futura || loaded.rota) return;
  const out = applyFn(loaded.partida);
  if (!out?.res?.ok) return;
  guardaArrozal(loaded.partida);
  const msg = formatResonanceToast(out.res, out.partName);
  lastScanMsg = { text: msg, at: Date.now() };
  showToast(msg, "info");
}

function handleRelicOpened(relicName) {
  const tier = tierFromName(relicName);
  if (!tier) return;
  const nowMs = Date.now();
  const label = typeof relicName === "string" && relicName.trim() ? relicName.trim() : tier;
  withTargetSave((e) => {
    const res = applyScannerRelicReward(e, { rarity: "common", tier, nowMs });
    if (res.ok) pendingUpgrade = { at: nowMs, rarity: "common", tier };
    return { res, partName: label };
  });
}

function handleConfirmedRewards(payload) {
  const nowMs = Date.now();
  let hit = classifyScannedPrimeReward(payload?.items, payload?.gastada, ducadosDePieza);
  if (!hit) {
    const tier = tierFromName(payload?.gastada);
    if (!tier) return;
    hit = { rarity: "common", tier, partName: payload.gastada.trim() };
  }
  withTargetSave((e) => {
    if (pendingUpgrade && nowMs - pendingUpgrade.at <= UPGRADE_WINDOW_MS) {
      const up = upgradeScannerRelicReward(e, {
        fromRarity: pendingUpgrade.rarity,
        toRarity: hit.rarity,
        tier: hit.tier ?? pendingUpgrade.tier,
        nowMs,
      });
      if (up.ok) {
        pendingUpgrade = { at: pendingUpgrade.at, rarity: hit.rarity, tier: hit.tier ?? pendingUpgrade.tier };
        return { res: up, partName: hit.partName };
      }
      if (up.reason === "notHigher") return null;
      pendingUpgrade = null;
    }
    const res = applyScannerRelicReward(e, { rarity: hit.rarity, tier: hit.tier, nowMs });
    if (res.ok) pendingUpgrade = { at: nowMs, rarity: hit.rarity, tier: hit.tier };
    return { res, partName: hit.partName };
  });
}

function ensureListeners() {
  if (listenersBound) return;
  listenersBound = true;
  escucha("reliquia-abierta", handleRelicOpened);
  escucha("recompensas-confirmadas", handleConfirmedRewards);
}

export function initBackgroundRelicScanner({ isEnabled }) {
  isBgEnabled = typeof isEnabled === "function" ? isEnabled : () => false;
  ensureListeners();
}

export function getLastScannerResonance() {
  return lastScanMsg;
}

export function bindRelicScannerSync({ lee, di, alCambiar }) {
  ensureListeners();
  const target = { lee, di, alCambiar };
  liveTarget = target;
  return {
    desmonta() {
      if (liveTarget === target) liveTarget = null;
    },
  };
}
