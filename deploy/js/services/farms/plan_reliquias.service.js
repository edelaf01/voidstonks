import { state } from "../../state.js";
import { getRelicCounts } from "../../utils/inventory/relic_counts.js";
import { getPlayerOdds } from "../../utils/inventory/relic_drop_odds.utils.js";
import { getSetName, getRequiredCount } from "../../utils/ui_utils.js";
import { getSlug } from "../../utils/slugs.utils.js";
import { ducadosDePieza } from "../../utils/inventory/catalog_parts.js";
import { planRuns } from "../../utils/inventory/relic_run_planner.js";
import { getGoals } from "./goals.service.js";
import { getRelicPicksPrefs } from "../inventory/farm_routes.service.js";

function precioEnCache(nombre) {
  const raw = globalThis.MEMORY_CACHE?.get(getSlug(nombre));
  return raw ? (Number.parseInt(raw, 10) || 0) : 0;
}

function preciosPorDefecto() {
  return {
    valor: precioEnCache,
    set: (s) => precioEnCache(`${s} Set`),
    ducados: ducadosDePieza,
  };
}

export function planDesdePrefs({ fisuras = [], era, ahora, precios } = {}) {
  const p = getRelicPicksPrefs();
  const eraEfectiva = era === undefined ? (p.eraRuta || null) : (era || null);
  return planRuns({
    inventario: {
      piezas: state.primeInventory || {},
      reliquias: getRelicCounts(),
      sets: state.setsDatabase || {},
      setDe: getSetName,
      requeridas: getRequiredCount,
    },
    reliquias: state.relicsDatabase || {},
    fisuras,
    prefs: {
      modo: p.modo,
      escuadra: p.escuadra ?? getPlayerOdds().squadSize,
      tipos: p.tipos,
      eras: eraEfectiva ? [eraEfectiva] : null,
      sp: p.sp,
      storm: p.storm,
      limiteMin: p.limiteMin,
      pesoMetas: p.pesoMetas,
    },
    metas: getGoals(),
    precios: precios ? { ...preciosPorDefecto(), ...precios } : preciosPorDefecto(),
    ahora: ahora ?? (Date.now() - (globalThis._serverTimeOffset || 0)),
  });
}
