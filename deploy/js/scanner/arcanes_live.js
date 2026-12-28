import {
  loadVosforData,
  requestAllPacks,
  requestPackStats,
  bestBalancedPackRate,
  arcaneVerdict,
  onArcaneStats,
  coleccionesConInventario,
} from "../services/vosfor.service.js";
import {
  filaArcano,
  esContextoArcanos,
  isRankedArcanesContext,
  fusionaPaginaArcanos,
  mismaListaArcanos,
} from "../utils/inventory/arcanos_disolucion.js";
import { mezclaArcanosInventario } from "../utils/inventory/arcanos_inventario.js";
import { mergeRankedArcanesPage, countRankedArcanes } from "../utils/inventory/ranked_arcanes.js";
import { state, saveAppState } from "../state.js";
import { TEXTS } from "../config.js";
import { avisa, escucha } from "../utils/ganchos.js";

export function initArcanesLiveScanner({ ScannerService, showToast }) {
  let activePage = null;
  let activeContext = null;

  async function emitCollections() {
    const data = await loadVosforData();
    if (ScannerService.latchedContext === "LOID_COLLECTIONS") {
      avisa("colecciones-loid", { colecciones: coleccionesConInventario(data, state.arcaneInventory) });
    }
  }

  async function processPage(list, force = false, contexto = ScannerService.latchedContext) {
    if (!esContextoArcanos(ScannerService.latchedContext)) return;
    const combined = force ? list : fusionaPaginaArcanos(activePage, list);
    if (!combined?.length) return;
    if (!force && mismaListaArcanos(activePage, combined)) return;
    activePage = combined;
    if (!force && contexto === "ARCANE_DISSOLUTION") {
      const { inventario, cambio } = mezclaArcanosInventario(state.arcaneInventory, combined);
      if (cambio) {
        state.arcaneInventory = inventario;
        saveAppState();
        globalThis.inventarioCambiado?.();
        showToast((TEXTS[state.currentLang].scannerHUD.arcanesSaved || "Auto-saving · {n}").replace("{n}", String(Object.keys(inventario).length)), { type: "info", tag: "arcanes-saved" });
      }
    } else if (!force && isRankedArcanesContext(contexto)) {
      const { ranked, changed } = mergeRankedArcanesPage(state.rankedArcanes, combined);
      if (changed) {
        state.rankedArcanes = ranked;
        saveAppState();
        globalThis.inventarioCambiado?.();
        showToast((TEXTS[state.currentLang].scannerHUD.rankedArcanesSaved || "Ranked arcanes saved · {n}").replace("{n}", String(countRankedArcanes(ranked))), { type: "info", tag: "ranked-arcanes-saved" });
      }
    }
    const slugs = combined.map((item) => item.slug);
    await requestPackStats({ id: "disolucion", items: slugs }, true).catch(console.warn);
    const data = await loadVosforData();
    if (activePage !== combined || !esContextoArcanos(ScannerService.latchedContext)) return;
    const spend = bestBalancedPackRate(data);
    const filas = combined.map((item) => {
      const meta = data.arcanes[item.slug];
      const verdict = arcaneVerdict(item.slug, data.arcanes, spend);
      return filaArcano(item, meta, verdict);
    });
    avisa("arcanos", { filas, guardados: contexto === "ARCANE_DISSOLUTION" ? Object.keys(state.arcaneInventory || {}).length : 0, contexto });
  }

  escucha("contexto", async (ctx) => {
    if (ctx === "MISSION_COMPLETE" && !ScannerService.tablaArcanos) {
      loadVosforData().then((d) => { ScannerService.tablaArcanos = d.tradables; }).catch(console.warn);
    }
    if (esContextoArcanos(ctx)) {
      if (ctx !== activeContext) {
        activePage = null;
        activeContext = ctx;
      }
      const data = await loadVosforData();
      ScannerService.tablaArcanos = data.tradables;
      requestAllPacks().catch(console.warn);
    } else {
      avisa("arcanos", null);
      activePage = null;
      activeContext = null;
    }
    if (ctx === "LOID_COLLECTIONS") {
      emitCollections().catch(console.warn);
      requestAllPacks().catch(console.warn);
    } else {
      avisa("colecciones-loid", null);
    }
  });

  ScannerService.onPaginaArcanos = (list, ctx) => {
    processPage(list, false, ctx).catch(console.warn);
  };

  onArcaneStats(() => {
    if (activePage && esContextoArcanos(ScannerService.latchedContext)) {
      processPage(activePage, true, ScannerService.latchedContext).catch(console.warn);
    }
    if (ScannerService.latchedContext === "LOID_COLLECTIONS") {
      emitCollections().catch(console.warn);
    }
  });
}
