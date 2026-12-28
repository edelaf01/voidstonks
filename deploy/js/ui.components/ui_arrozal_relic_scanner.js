import { ARROZAL_RELICS_TEXTS } from "../assets/arrozal_relics_texts.js";
import { state } from "../state.js";
import { applyScannerRelicReward, classifyScannedPrimeReward } from "../utils/arrozal/relic_market.js";
import { fmtNumero } from "../utils/formato.js";
import { escucha } from "../utils/ganchos.js";
import { ducadosDePieza } from "../utils/inventory/catalog_parts.js";
import { plantilla } from "../utils/inventory/reward_labels.js";

const TOAST_BY_RARITY = {
  common: "scannerToastCommon",
  uncommon: "scannerToastUncommon",
  rare: "scannerToastRare",
};

export function bindRelicScannerSync({ lee, di, alCambiar }) {
  const off = escucha("recompensas-confirmadas", (payload) => {
    const e = lee();
    if (!e) return;
    const hit = classifyScannedPrimeReward(payload?.items, payload?.gastada, ducadosDePieza);
    if (!hit) return;
    const res = applyScannerRelicReward(e, { rarity: hit.rarity, tier: hit.tier, nowMs: Date.now() });
    if (!res.ok) return;
    const t = ARROZAL_RELICS_TEXTS[state.currentLang] ?? ARROZAL_RELICS_TEXTS.es;
    let msg = plantilla(t[TOAST_BY_RARITY[res.rarity]], {
      p: hit.partName,
      v: fmtNumero(res.tracesAdded),
      d: fmtNumero(res.ducatsAdded),
      t: res.relicDrop ? (t.tiers[res.relicDrop.tier] ?? res.relicDrop.tier) : "",
    });
    if (res.freeRadiantAdded > 0) {
      msg = `${msg} · ${plantilla(t.freeRadiantBadge, { n: fmtNumero(res.freeRadiant) })}`;
    }
    di(msg);
    alCambiar();
  });
  return {
    desmonta() {
      off();
    },
  };
}
