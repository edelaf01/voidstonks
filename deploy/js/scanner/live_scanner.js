import { loadVosforData, requestAllPacks, requestPackStats, bestBalancedPackRate, arcaneVerdict, onArcaneStats, coleccionesConInventario } from "../services/vosfor.service.js";
import { filaArcano, esContextoArcanos, fusionaPaginaArcanos, mismaListaArcanos } from "../utils/inventory/arcanos_disolucion.js";
import { mezclaArcanosInventario, sumaArcanosRecompensa } from "../utils/inventory/arcanos_inventario.js";
import { DEBUG_ACTIVO } from "../utils/debug_log.js";
import { state, saveAppState } from "../state.js";
import { applyRewardCommit, undoRewardCommit, aplicaTradeo } from "../utils/inventory/reward_commit.js";
import { preparaDeshacer } from "../utils/inventory/cambios_inventario.js";
import { pendingManualAdds, ultimaEleccion } from "./reward_sync.js";
import { showToast } from "../ui.components/ui_components.js";
import { TEXTS, DROP_CHANCES } from "../config.js";
import { warmupPrices } from "../services/inventory/inventory.service.js";
import { ScannerService } from "../services/scanner/scanner.service.js";
import { VisionService } from "../services/scanner/vision.service.js";
import { OCRService } from "../services/scanner/ocr.service.js";
import { ScannerModal } from "../ui.components/ui_scanner_modal.js";
import "../ui.components/ui_squad_run.js";
import { ScannerHUD, renderOcrEngine, pintaMotorAlTerminar } from "../ui.components/ui_scanner_hud.js";
import { restauraMotor } from "../services/scanner/ocr_engine.service.js";
import { showHowToPanel } from "../ui.components/ui_howto_panel.js";
import { oneTimeNoticeSeen, markOneTimeNoticeSeen } from "../repositories/storage.repository.js";
import { OCRRepository } from "../repositories/ocr.repository.js";
import { WF_THEMES_VOTABLES } from "../utils/vision/wf_themes.js";
import { mergeRelicCounts, relicKey } from "../utils/inventory/relic_counts.js";
import { sumaReliquias, restaReliquia, applyRelicCounts } from "../utils/inventory/relic_votes.js";
import { RelicScreenService } from "../services/scanner/relic_screen.service.js";
import { DucatKioskService } from "../services/scanner/ducat_kiosk.service.js";
import { TradeService } from "../services/scanner/trade.service.js";
import { BusquedaInventarioService } from "../services/scanner/busqueda_inventario.service.js";
import { applyDucatSale, vuelcaSesion } from "../utils/inventory/ducat_kiosk.js";
import { aplicaConstruccion } from "../utils/inventory/fundicion.js";
import { exposeGlobals } from "../utils/global_registry.js";
import { piezasParaBaro, copiasQueSobran } from "../utils/inventory/baro_picks.js";
import { ducadosDePieza } from "../utils/inventory/catalog_parts.js";
import { ducatsBeatSale } from "../utils/inventory/reward_value.js";
import { getSetName, getRequiredCount, isRelicVaulted } from "../utils/ui_utils.js";
import { getPriceValue, MEMORY_CACHE, ensurePriceSnapshot } from "../services/market/prices.service.js";
import { fetchTendencias } from "../repositories/api.repository.js";
import { getSlug } from "../utils/slugs.utils.js";
import { eligeReliquias, resumenPorEra, OBJETIVOS, siguienteReliquia } from "../utils/inventory/relic_objetivos.js";
import { tierOfRelic } from "../utils/inventory/relic_picks.js";
import { ORDEN_ERAS } from "../utils/overlay_paneles.js";
import { getRelicCounts } from "../utils/inventory/relic_counts.js";
import { getPlayerOdds } from "../utils/inventory/relic_drop_odds.utils.js";
import { fetchAllFissures } from "../services/farms/fissures.service.js";
import { eraDeLaMision } from "../utils/inventory/relic_route.js";
import { planDesdePrefs } from "../services/farms/plan_reliquias.service.js";
import { getRelicPicksPrefs } from "../services/inventory/farm_routes.service.js";
import { avisa, escucha, pistasDelLog } from "../utils/ganchos.js";
import { esEscritorio } from "../utils/shell.js";
import { enciendeGrabadora } from "./scanner_debug.js";

const HOWTO_KEY = "vs_live_howto_seen";

globalThis._OCRService = OCRService;
globalThis._ScannerModal = ScannerModal;
globalThis._OCRRepository = OCRRepository;
globalThis._WF_THEMES = WF_THEMES_VOTABLES;

const st = () => TEXTS[state.currentLang]?.scanner || {};

let liveStream = null;
let isStartingSession = false;
let intento = 0;

let avisoLector = null;

async function enciendeLector(stream) {
  const label = document.querySelector("#scanner-toggle .label");
  if (label) label.innerText = st().starting;
  const haySesion = ScannerService.sessionInventory.size + ScannerService.sessionRelics.size > 0;
  const recuperaSesion = fotoSesion();
  const arranque = ScannerService.start().catch((e) => {
    console.error("Scanner reader failed:", e);
    if (liveStream === stream) ScannerService.stop();
    return false;
  });
  ScannerHUD.updateDetectedItems(ScannerService.sessionInventory, ScannerService.sessionRelics);
  if (haySesion) {
    const sh = TEXTS[state.currentLang].scannerHUD;
    avisaConDeshacer(sh.cleared, "sesion-escaner", recuperaSesion, sh.clearUndone);
  }
  const listo = await arranque;
  if (liveStream !== stream) return;
  if (!listo) {
    if (label) label.innerText = st().readerError;
    showToast(st().toastReaderError, {
      type: "error",
      tag: "scanner-reader",
      duration: 0,
      action: {
        label: TEXTS[state.currentLang].btnRetry,
        onClick: () => (liveStream === stream ? enciendeLector(stream) : startLiveSession()),
      },
    });
    avisoLector = document.getElementById("toast-container")?.lastElementChild;
    return;
  }
  showToast(st().toastActive, { tag: "scanner-reader" });
  if (label) label.innerText = st().active;
}

export async function startLiveSession() {
  if (isStartingSession || liveStream?.active) return;
  isStartingSession = true;
  const turno = ++intento;

  restauraMotor();
  renderOcrEngine();
  pintaMotorAlTerminar();

  const toggleBtn = document.getElementById("scanner-toggle");
  const t = TEXTS[state.currentLang].scanner;

  if (toggleBtn) {
    toggleBtn.classList.add("active");
    toggleBtn.querySelector(".label").innerText = t.starting;
  }

  liveStream = null;
  try {

    const nativa = (() => { try { return localStorage.getItem("vs_capture_native") === "1"; } catch { return false; } })();
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { cursor: "never", displaySurface: "window", frameRate: { ideal: 5, max: 5 }, ...(nativa ? {} : { height: { ideal: 1080 } }) },
      audio: false,
    });
    if (turno !== intento) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    liveStream = stream;
    avisa("escaner-activo");

    const video = document.getElementById("live-video");
    video.srcObject = liveStream;
    await video.play();
    if (turno !== intento) return;

    const drawer = document.getElementById("scanner-drawer");
    if (drawer) {
      drawer.classList.remove("closed");
      drawer.classList.add("open");
    }

    globalThis.syncScannerModeUI();

    if (!oneTimeNoticeSeen(HOWTO_KEY)) {
      showHowToPanel({
        title: t.howToTitle, steps: t.howToSteps || [], gotIt: t.howToGot,
        onDismiss: () => markOneTimeNoticeSeen(HOWTO_KEY),
      });
    }

    RelicScreenService.reset();
    DucatKioskService.reset();
    reiniciaMision();
    precargaMercado();

    enciendeGrabadora(DEBUG_ACTIVO);

    pendingManualAdds.length = 0;
    const pista = liveStream.getVideoTracks()[0];
    if (pista) pista.onended = () => stopLiveSession();
  } catch (e) {
    if (turno !== intento) return;
    console.error("Scanner startup failed:", e);

    if (esEscritorio() && !liveStream) {
      showToast(st().toastNoGameWindow || "Warframe window not found. Open the game and press again.");
    } else {
      showToast(e.name === "NotAllowedError"
        ? (st().toastShareDenied || "No window was shared.")
        : (st().toastError || "The scanner could not start. Try again."));
    }
    stopLiveSession();
  } finally {
    if (turno === intento) isStartingSession = false;
  }
  if (liveStream) await enciendeLector(liveStream);
}

export function stopLiveSession() {
  intento++;
  isStartingSession = false;
  avisa("escaner-parado");
  avisoLector?.remove();
  avisoLector = null;
  reiniciaMision();
  if (liveStream) {
    liveStream.getTracks().forEach((track) => track.stop());
    liveStream = null;
  }
  const v = document.getElementById("live-video");
  if (v) {
    v.pause();
    v.srcObject = null;
  }
  ScannerService.stop();
  DucatKioskService.vendiendo = null;
  DucatKioskService.enMesa.clear();
  const toggleBtn = document.getElementById("scanner-toggle");
  if (toggleBtn) {
    toggleBtn.classList.remove("active");
    const label = toggleBtn.querySelector(".label");

    if (label) label.innerText = TEXTS[state.currentLang].scanner.idle;
  }
  const drawer = document.getElementById("scanner-drawer");
  if (drawer) {
    drawer.classList.remove("open");
    drawer.classList.add("closed");
  }
  if (globalThis.RivenScannerHUD) {
    globalThis.RivenScannerHUD.dismiss();
  }
}

globalThis.showRivenAppraisal = async (parsedL, parsedR, captura) => {
  const { RivenScannerHUD } = await import("../ui.components/rivens/ui_riven_scanner_hud.js");
  RivenScannerHUD.show(parsedL, parsedR, captura);
};

let eraElegida = null;
let eraMision = null;
let trasRonda = false;
let enMisionActual = false;
let cualquierRefino = false;
let objetivoElegido = "valor";
let eligiendoReliquia = false;

const normalizaEra = (era) => {
  const up = String(era || "").toUpperCase();
  return ORDEN_ERAS.find((e) => e.toUpperCase() === up) || null;
};

function precargaMercado() {
  fetchTendencias().catch(() => null);
  ensurePriceSnapshot().catch(() => null);
}

function reiniciaMision() {
  eraMision = null;
  trasRonda = false;
  enMisionActual = false;
}

function primeraApertura(plan, modo) {
  const paso = plan?.pasos?.[0];
  const r = paso?.reliquias?.[0];
  if (!r) return null;
  const n = Math.max(1, paso.reliquias.reduce((s, x) => s + (x.n || 0), 0));
  return { id: r.id, refino: r.refino, nodo: paso.fisura.node, tipo: paso.fisura.type, valor: Math.round(paso.valor / n), min: paso.min, modo, porQue: r.porQue ?? paso.porQue };
}

async function pintaReliquias(era = eraElegida) {
  eraElegida = era;
  precargaMercado();
  const fissures = await fetchAllFissures().catch(() => []);
  const relicCounts = getRelicCounts();
  const { squadSize } = getPlayerOdds();
  const refinoBase = DROP_CHANCES[state.refinement] ? state.refinement : "Rad";
  const refino = cualquierRefino ? null : refinoBase;
  const precio = (n) => Number.parseInt(MEMORY_CACHE.get(getSlug(n)) || 0, 10) || 0;
  const picks = eligeReliquias({
    setsDatabase: state.setsDatabase, primeInventory: state.primeInventory, getSetName, getRequiredCount, squadSize,
    relicCounts, relicsDatabase: state.relicsDatabase, fissures, tablas: DROP_CHANCES,
    getPrice: precio,
    getDucats: ducadosDePieza,
  }, { objetivo: objetivoElegido, refino, era }).map((p) => ({ ...p, vaulted: isRelicVaulted(p.relic) }));
  const resumenEras = era ? null : resumenPorEra({ relicCounts, relicsDatabase: state.relicsDatabase, squadSize, getPrice: precio }, refino || refinoBase);
  let ahora = null;
  if (trasRonda && era) {
    ahora = siguienteReliquia(picks, objetivoElegido);
  } else {
    try {
      ahora = primeraApertura(planDesdePrefs({
        fisuras: fissures,
        era,
        precios: { valor: precio, set: (s) => precio(`${s} Set`), ducados: ducadosDePieza },
      }), getRelicPicksPrefs().modo);
      if (ahora) ahora.vaulted = isRelicVaulted(ahora.id);
    } catch { ahora = null; }
  }
  avisa("reliquias", {
    picks, era, opciones: { reliquiasEnApp: Object.keys(relicCounts).length, refino, escuadra: squadSize, objetivo: objetivoElegido, ahora, resumenEras },
  });
}

RelicScreenService.onEra = (era) => {
  if (!era && trasRonda && eraMision) return;
  if (era && enMisionActual) eraMision = era;
  pintaReliquias(era);
};

function alAccionReliquias(accion) {
  const [clave, valor] = accion.split(":");
  if (clave === "refino" && (valor === "Any" || DROP_CHANCES[valor])) {
    cualquierRefino = valor === "Any";
    if (!cualquierRefino) globalThis.setRefinement?.(valor);
    //TODO maybe switch case here
  } else if (clave === "objetivo" && OBJETIVOS.includes(valor)) objetivoElegido = valor;
  else if (clave === "escuadra") globalThis.setSquadSize?.(valor);
  else if (clave === "era") {
    eraElegida = valor === "ALL" ? null : valor;
    if (trasRonda) eraMision = eraElegida;
  } else return;
  pintaReliquias();
}

async function alElegirReliquia(ahora, mision, enMision, recompensas) {
  if (enMision === false) reiniciaMision();
  if (enMision) {
    enMisionActual = true;
    if (recompensas) trasRonda = true;
    if (!eraMision && eraElegida) eraMision = eraElegida;
  }
  if (ahora || enMision) precargaMercado();
  const abre = ahora && !eligiendoReliquia;
  eligiendoReliquia = ahora;
  if (!abre) return;
  if (enMision && trasRonda) {
    const era = eraMision || eraElegida || eraDeLaMision(mision, await fetchAllFissures().catch(() => []));
    if (era) {
      eraElegida = era;
      eraMision = era;
    }
    pintaReliquias(eraElegida);
    return;
  }
  eraElegida = null;
  RelicScreenService.olvidaEra();
  const era = eraDeLaMision(mision, await fetchAllFissures().catch(() => []));
  if (era) {
    eraElegida = era;
    if (enMision) eraMision = era;
  }
  pintaReliquias();
}

escucha("overlay-reliquias", alAccionReliquias);
escucha("reliquia-abierta", (nombre) => gastaReliquiaAbierta(nombre, true));
escucha("eligiendo-reliquia", ({ ahora, mision, enMision, recompensas }) => alElegirReliquia(ahora, mision, enMision, recompensas));
let paginaArcanosActiva = null, ctxArcanos = null;

escucha("contexto", async (ctx) => {
  if (ctx === "REWARD") {
    trasRonda = true;
    if (!eraMision && eraElegida) eraMision = eraElegida;
  } else if (ctx === "MISSION_COMPLETE") {
    reiniciaMision();
    if (!ScannerService.tablaArcanos) loadVosforData().then((d) => { ScannerService.tablaArcanos = d.tradables; }).catch(console.warn);
  }
  if (ctx === "RELICS") pintaReliquias(trasRonda && eraMision ? eraMision : eraElegida);
  if (esContextoArcanos(ctx)) {
    if (ctx !== ctxArcanos) { paginaArcanosActiva = null; ctxArcanos = ctx; }
    const data = await loadVosforData();
    ScannerService.tablaArcanos = data.tradables;
    requestAllPacks().catch(console.warn);
  } else { avisa("arcanos", null); paginaArcanosActiva = null; ctxArcanos = null; }
  if (ctx === "LOID_COLLECTIONS") {
    emiteColecciones().catch(console.warn);
    requestAllPacks().catch(console.warn);
  } else avisa("colecciones-loid", null);
});

async function emiteColecciones() {
  const data = await loadVosforData();
  if (ScannerService.latchedContext === "LOID_COLLECTIONS") avisa("colecciones-loid", { colecciones: coleccionesConInventario(data, state.arcaneInventory) });
}

async function procesaPaginaArcanos(lista, forzar = false, contexto = ScannerService.latchedContext) {
  if (!esContextoArcanos(ScannerService.latchedContext)) return;
  const combinada = forzar ? lista : fusionaPaginaArcanos(paginaArcanosActiva, lista);
  if (!combinada?.length) return;
  if (!forzar && mismaListaArcanos(paginaArcanosActiva, combinada)) return;
  paginaArcanosActiva = combinada;
  if (!forzar && contexto === "ARCANE_DISSOLUTION") {
    const { inventario, cambio } = mezclaArcanosInventario(state.arcaneInventory, combinada);
    if (cambio) {
      state.arcaneInventory = inventario; saveAppState(); globalThis.inventarioCambiado?.();
      showToast((TEXTS[state.currentLang].scannerHUD.arcanesSaved || "Auto-saving · {n}").replace("{n}", String(Object.keys(inventario).length)), { type: "info", tag: "arcanes-saved" });
    }
  }
  const slugs = combinada.map((i) => i.slug);
  await requestPackStats({ id: "disolucion", items: slugs }, true).catch(console.warn);
  const data = await loadVosforData();
  if (paginaArcanosActiva !== combinada || !esContextoArcanos(ScannerService.latchedContext)) return;
  const spend = bestBalancedPackRate(data);
  const filas = combinada.map((item) => {
    const meta = data.arcanes[item.slug];
    const veredicto = arcaneVerdict(item.slug, data.arcanes, spend);
    return filaArcano(item, meta, veredicto);
  });
  avisa("arcanos", { filas, guardados: contexto === "ARCANE_DISSOLUTION" ? Object.keys(state.arcaneInventory || {}).length : 0, contexto });
}

ScannerService.onPaginaArcanos = (lista, ctx) => { procesaPaginaArcanos(lista, false, ctx).catch(console.warn); };
onArcaneStats(() => {
  if (paginaArcanosActiva && esContextoArcanos(ScannerService.latchedContext)) procesaPaginaArcanos(paginaArcanosActiva, true, ScannerService.latchedContext).catch(console.warn);
  if (ScannerService.latchedContext === "LOID_COLLECTIONS") emiteColecciones().catch(console.warn);
});

escucha("overlay-inventario", (accion) => {
  if (accion === "inv:escanear") globalThis.manualPrecisionScan()?.catch(console.warn);
  else if (accion === "inv:auto") globalThis.toggleAutoScrollScan();
  else if (accion === "inv:guardar") globalThis.saveLiveInventory()?.catch(console.warn);
});

RelicScreenService.onApplied = (changed) => {
  const t = TEXTS[state.currentLang].scanner;
  showToast((t.relicCountsApplied || "{n} relic counts updated").replace("{n}", String(changed.length)));
  saveAppState();
  globalThis.inventarioCambiado?.();
  if (eligiendoReliquia || ScannerService.latchedContext === "RELICS") pintaReliquias(eraElegida);
};

TradeService.onUpdate = (mesa) => ScannerHUD.updateTrade(mesa);
TradeService.onTrade = (mesa) => {
  if (!state.autoAddMissionRewards) return;
  const { inventario, previo, movidas } = aplicaTradeo(state.primeInventory, mesa);
  if (!movidas.length) return;
  state.primeInventory = inventario;
  saveAppState();
  globalThis.inventarioCambiado?.();
  avisaConDeshacer(`${TEXTS[state.currentLang].scanner.tradeDone}: ${movidas.join(", ")}`, "tradeo", () => {
    state.primeInventory = undoRewardCommit(state.primeInventory, previo);
  });
};

ScannerService.onPaginaKiosco = () => {
  state.primeInventory = vuelcaSesion(state.primeInventory, ScannerService.sessionInventory);
  saveAppState();
  globalThis.inventarioCambiado?.();
  recomiendaParaBaro().catch(console.warn);
};

const TOPE_PARA_BARO = 8;
let pidiendoPrecios = false;
async function recomiendaParaBaro() {
  const inv = vuelcaSesion(state.primeInventory, ScannerService.sessionInventory);
  const deps = {
    primeInventory: inv, setsDatabase: state.setsDatabase, getSetName, getRequiredCount,
    ducadosDe: ducadosDePieza, rentaFundir: ducatsBeatSale,
    precioDe: (n) => { const r = MEMORY_CACHE.get(getSlug(n)); return r === undefined ? null : (Number.parseInt(r, 10) || 0); },
  };
  const pinta = () => ScannerHUD.updateKioskSale(piezasParaBaro(deps).slice(0, TOPE_PARA_BARO)
    .map((p) => ({ name: p.name, qty: p.qty, ducats: p.ducats * p.qty, plat: p.plat, ratio: p.ratio })),
  TEXTS[state.currentLang].scannerHUD.kioskSuggest);
  pinta();
  const sinPrecio = Object.keys(inv).filter((n) => ducadosDePieza(n) && deps.precioDe(n) === null
    && copiasQueSobran(n, deps).sobran > 0);
  if (!sinPrecio.length || pidiendoPrecios) return;
  pidiendoPrecios = true;
  try {
    await Promise.all(sinPrecio.map((n) => getPriceValue(n, getSlug(n)).catch(() => null)));
  } finally {
    pidiendoPrecios = false;
  }
  pinta();
}
DucatKioskService.onPanel = () => recomiendaParaBaro().catch(console.warn);

DucatKioskService.onSale = (venta) => {
  const t = TEXTS[state.currentLang].scanner;
  const { inventario, restadas, ausentes } = applyDucatSale(state.primeInventory, venta);
  console.log(`[KIOSKO] venta descontada: ${restadas.map((r) => `${r.qty}× ${r.name} (quedan ${r.quedan})`).join(", ") || "nada"}${ausentes.length ? ` · sin stock registrado: ${ausentes.join(", ")}` : ""}`);
  const revierte = preparaDeshacer(state.primeInventory, inventario);
  const recuperaSesion = fotoSesion();
  state.primeInventory = inventario;
  for (const { name } of venta) {
    ScannerService.sessionInventory.delete(name);
    ScannerService.qtyVotes.delete(name);
  }
  saveAppState();
  globalThis.inventarioCambiado?.();
  ScannerHUD.updateDetectedItems(ScannerService.sessionInventory, ScannerService.sessionRelics);
  recomiendaParaBaro().catch(console.warn);
  const lista = restadas.map((r) => `${r.qty}× ${r.name}`).join(", ") || "-";
  const faltan = ausentes.length ? (t.ducatSoldMissing || "").replace("{missing}", ausentes.join(", ")) : "";
  const texto = (t.ducatSold || "Sold: {items}").replace("{items}", lista) + faltan;
  if (!restadas.length) { showToast(texto, { duration: 8000 }); return; }
  avisaConDeshacer(texto, "venta-ducados", () => {
    state.primeInventory = revierte(state.primeInventory);
    recuperaSesion();
  }, t.ducatUndone);
};

BusquedaInventarioService.onCero = (tipo, nombres, consulta) => {
  const t = TEXTS[state.currentLang].scanner;
  let lista, deshacer;
  if (tipo === "reliquias") {
    const previas = mergeRelicCounts(state.inventory, ScannerService.sessionRelics).filter((e) => nombres.includes(relicKey(e.name)));
    lista = previas.map((e) => e.name);
    const revierte = preparaDeshacer(previas, []);
    state.inventory = mergeRelicCounts(state.inventory, new Map(nombres.map((k) => [k, 0])));
    for (const k of [...ScannerService.sessionRelics.keys()]) {
      if (nombres.includes(relicKey(k))) {
        ScannerService.sessionRelics.delete(k);
        ScannerService.relicQtyVotes.delete(k);
      }
    }
    deshacer = () => { state.inventory = revierte(state.inventory); };
  } else {
    const antes = vuelcaSesion(state.primeInventory, ScannerService.sessionInventory);
    const tocadas = Object.fromEntries(nombres.filter((n) => Object.hasOwn(antes, n)).map((n) => [n, antes[n]]));
    const ceros = Object.fromEntries(nombres.map((n) => [n, 0]));
    const revierte = preparaDeshacer(tocadas, ceros);
    lista = nombres;
    state.primeInventory = { ...state.primeInventory, ...ceros };
    for (const n of nombres) {
      ScannerService.sessionInventory.delete(n);
      ScannerService.qtyVotes.delete(n);
    }
    deshacer = () => { state.primeInventory = revierte(state.primeInventory); };
  }
  saveAppState();
  globalThis.inventarioCambiado?.();
  ScannerHUD.updateDetectedItems(ScannerService.sessionInventory, ScannerService.sessionRelics);
  avisaConDeshacer(t.searchZeroed.replace("{query}", consulta).replace("{items}", lista.join(", ")), "busqueda-cero", deshacer);
};

DucatKioskService.onSalida = (piezas) => {
  for (const name of piezas) {
    ScannerService.sessionInventory.delete(name);
    ScannerService.qtyVotes.delete(name);
  }
};

let ultimaConstruccion = { nombre: null, t: 0 };

escucha("construido", (nombre) => {
  const ahora = Date.now();
  if (ultimaConstruccion.nombre === nombre && ahora - ultimaConstruccion.t < 2000) return;
  ultimaConstruccion = { nombre, t: ahora };
  const { inventario, restadas, ausentes, previo, piezas } = aplicaConstruccion(
    state.primeInventory, nombre, state.setsDatabase, getRequiredCount);
  if (!piezas.length) return;
  const revierte = preparaDeshacer(previo, inventario);
  const t = TEXTS[state.currentLang].scanner;
  const sessionInventory = ScannerService.sessionInventory, qtyVotes = ScannerService.qtyVotes;
  const sesion = piezas.map(({ name }) => ({
    name,
    inv: sessionInventory.has(name) ? { v: sessionInventory.get(name) } : null,
    votos: qtyVotes.has(name) ? { v: qtyVotes.get(name) } : null,
  }));
  state.primeInventory = inventario;
  for (const { name } of piezas) {
    sessionInventory.delete(name);
    qtyVotes.delete(name);
  }
  saveAppState();
  globalThis.inventarioCambiado?.();
  ScannerHUD.updateDetectedItems(sessionInventory, ScannerService.sessionRelics);
  const lista = restadas.map((r) => `${r.qty}× ${r.name}`).join(", ") || "-";
  const faltan = ausentes.length ? (t.ducatSoldMissing || "").replace("{missing}", ausentes.join(", ")) : "";
  avisaConDeshacer((t.foundryBuilt || "Foundry: used {items}").replace("{items}", lista) + faltan, "fundicion", () => {
    state.primeInventory = revierte(state.primeInventory);
    for (const { name, inv, votos } of sesion) {
      if (inv) ScannerService.sessionInventory.set(name, inv.v);
      if (votos) ScannerService.qtyVotes.set(name, votos.v);
    }
    ScannerHUD.updateDetectedItems(ScannerService.sessionInventory, ScannerService.sessionRelics);
  });
});
escucha("vendido", (venta) => DucatKioskService.confirmaPorLog(venta));

function trackRelic(relicName) {
  const input = document.getElementById("relicInput");
  if (!input) return;
  globalThis.switchTab?.("relic");
  input.value = relicName;
  globalThis.manualRelicUpdate?.();
}

exposeGlobals({ trackRelic }, "scanner/live_scanner.js");

globalThis.showTrackConfirm = (relicName) => {
  const t = TEXTS[state.currentLang].scanner;
  showToast(`${t.relicDetected}: ${relicName}`, {
    duration: 20000,
    action: {
      text: t.track,
      callback: () => {
        if (globalThis.trackRelic) globalThis.trackRelic(relicName);
        showToast(t.trackingToast.replace("{relic}", relicName));
      }
    }
  });
};

function commitMissionCompleteRewards(items, gastada = null) {
  ultimaEleccion.guarda(null);
  avisa("recompensas-confirmadas", { items, gastada });
  if (!state.autoAddMissionRewards) { pendingManualAdds.length = 0; return; }
  if (gastada && !pistasDelLog.escaneoGasta(gastada)) gastada = null;
  const reliquias = (items || []).filter((i) => i.reliquia);
  const arcanos = (items || []).filter((i) => i.arcano && i.slug);
  const piezas = (items || []).filter((i) => !i.reliquia && !i.arcano);
  if (!piezas.length && !reliquias.length && !arcanos.length && !gastada) return;
  const t = TEXTS[state.currentLang].scanner;
  const { inventario, previo, anadidas: añadidas } = applyRewardCommit(state.primeInventory, piezas, pendingManualAdds);
  state.primeInventory = inventario; pendingManualAdds.length = 0;
  const arcRes = arcanos.length ? sumaArcanosRecompensa(state.arcaneInventory, arcanos) : null;
  const revierteArcanos = arcRes ? preparaDeshacer(state.arcaneInventory, arcRes.inventario) : null;
  if (arcRes) state.arcaneInventory = arcRes.inventario;
  const relicPrevio = (state.inventory || []).map((i) => (typeof i === "string" ? i : { ...i }));
  if (reliquias.length) state.inventory = sumaReliquias(state.inventory, reliquias);
  if (gastada) state.inventory = restaReliquia(state.inventory, gastada);
  const revierteReliquias = preparaDeshacer(relicPrevio, state.inventory);
  const movidas = [...añadidas, ...reliquias.map((r) => (r.qty > 1 ? `${r.name} ×${r.qty}` : r.name)), ...(arcRes?.añadidas || [])];
  if (gastada) movidas.push(`−1 ${gastada}`);
  if (!movidas.length) return;
  saveAppState(); globalThis.inventarioCambiado?.();
  if (eligiendoReliquia) pintaReliquias();
  avisaConDeshacer(`${t.mcAdded}: ${movidas.join(", ")}`, "mc-rewards", () => {
    state.primeInventory = undoRewardCommit(state.primeInventory, previo);
    state.inventory = revierteReliquias(state.inventory);
    if (revierteArcanos) state.arcaneInventory = revierteArcanos(state.arcaneInventory);
  });
}

const unidades = (inventario) => applyRelicCounts(inventario, []).reduce((n, i) => n + Number(i.count), 0);

function gastaReliquiaAbierta(nombre, delLog = false) {
  const era = normalizaEra(tierOfRelic(nombre));
  if (era) eraMision = era;
  trasRonda = true;
  if (!state.autoAddMissionRewards || (!delLog && !pistasDelLog.escaneoGasta(nombre))) return;
  const previo = (state.inventory || []).map((i) => (typeof i === "string" ? i : { ...i }));
  const nuevo = restaReliquia(state.inventory, nombre);
  if (unidades(nuevo) === unidades(previo)) return;
  const revierte = preparaDeshacer(previo, nuevo);
  state.inventory = nuevo;
  saveAppState();
  globalThis.inventarioCambiado?.();
  if (eligiendoReliquia) pintaReliquias();
  const t = TEXTS[state.currentLang].scanner;
  avisaConDeshacer(`${t.relicSpent}: ${nombre}`, "reliquia-gastada", () => { state.inventory = revierte(state.inventory); });
}

function fotoSesion() {
  const mapas = ["sessionInventory", "sessionRelics", "qtyVotes", "relicQtyVotes"].map((k) => [k, new Map(ScannerService[k])]);
  const escaneado = ScannerService.inventoryHasScanned;
  return () => {
    const nuevas = new Set([...ScannerService.sessionInventory.keys(), ...ScannerService.sessionRelics.keys()]);
    for (const [k, copia] of mapas) {
      for (const [nombre, valor] of copia) if (!nuevas.has(nombre)) ScannerService[k].set(nombre, valor);
    }
    ScannerService.inventoryHasScanned ||= escaneado;
    ScannerHUD.updateDetectedItems(ScannerService.sessionInventory, ScannerService.sessionRelics);
  };
}

function avisaConDeshacer(texto, tag, deshacer, hecho = TEXTS[state.currentLang].scanner.mcUndone) {
  const t = TEXTS[state.currentLang].scanner;
  showToast(texto, {
    type: "success",
    tag,
    action: {
      label: t.mcUndo,
      onClick: () => {
        deshacer();
        saveAppState();
        globalThis.inventarioCambiado?.();
        showToast(hecho, { tag });
      },
    },
  });
}

exposeGlobals({ commitMissionCompleteRewards, gastaReliquiaAbierta }, "scanner/live_scanner.js");

globalThis.saveLiveInventory = () => {
  const sh = TEXTS[state.currentLang].scannerHUD;
  const haySesion = ScannerService.sessionInventory.size + ScannerService.sessionRelics.size > 0;
  const recuperaSesion = fotoSesion();
  const nuevasPiezas = vuelcaSesion(state.primeInventory, ScannerService.sessionInventory);
  const reviertePiezas = preparaDeshacer(state.primeInventory, nuevasPiezas);
  state.primeInventory = nuevasPiezas;
  ScannerService.sessionInventory.clear();

  const nuevasReliquias = mergeRelicCounts(state.inventory, ScannerService.sessionRelics);
  const revierteReliquias = preparaDeshacer(state.inventory, nuevasReliquias);
  state.inventory = nuevasReliquias;
  ScannerService.sessionRelics.clear();
  ScannerService.relicQtyVotes.clear();

  if (haySesion) {
    avisaConDeshacer(sh.saved, "sesion-escaner", () => {
      state.primeInventory = reviertePiezas(state.primeInventory);
      state.inventory = revierteReliquias(state.inventory);
      recuperaSesion();
    }, sh.saveUndone);
  } else showToast(sh.saved);
  saveAppState();

  if (typeof warmupPrices === "function") {
    warmupPrices().catch(console.error);
  }

  globalThis.inventarioCambiado?.();
};

globalThis.clearLiveSessionInventory = () => {
  const sh = TEXTS[state.currentLang].scannerHUD;
  const haySesion = ScannerService.sessionInventory.size + ScannerService.sessionRelics.size > 0;
  const recuperaSesion = fotoSesion();
  ScannerService.sessionInventory.clear();
  ScannerService.sessionRelics.clear();
  ScannerService.qtyVotes.clear();
  ScannerService.relicQtyVotes.clear();
  ScannerService.inventoryHasScanned = false;

  ScannerHUD.updateDetectedItems(ScannerService.sessionInventory, ScannerService.sessionRelics);
  if (haySesion) avisaConDeshacer(sh.cleared, "sesion-escaner", recuperaSesion, sh.clearUndone);
  else showToast(sh.cleared);
};

//TODO not in use, remove?
globalThis.resetGrid = () => {
  ScannerService._autoCalibCache = null;
  ScannerService._nameColorCache = null;
  ScannerService._frameZoneCache = null;
  VisionService._memoriasRejilla.clear();
  ScannerService.fotosSinScroll = 0;
  ScannerService._invQueue?.clear();
  ScannerService.detectionLocked = false;
  ScannerService.inventoryHasScanned = false;
  globalThis.LiveCalibration?.clearCalibration?.();
  console.log("[INV] Grid reseteado — se re-autodetectará en el próximo escaneo.");
  showToast(st().toastGridReset);
};

globalThis.manualPrecisionScan = async () => {
  if (!liveStream?.active) return showToast(st().toastStartFirst);
  avisa("escaneo-manual");
  ScannerHUD._ultimaVenta = null;
  state.isPrecisionScanActive = true;
  const sh = TEXTS[state.currentLang].scannerHUD;
  showToast(sh.autoScanScanning);

  const video = document.getElementById("live-video");
  const snapshot = document.createElement("canvas");
  snapshot.width = video.videoWidth; snapshot.height = video.videoHeight;
  snapshot.getContext("2d").drawImage(video, 0, 0);

  await ScannerService.processInventoryGrid(snapshot, video.videoWidth, video.videoHeight, video.videoHeight / 1080);
  state.isPrecisionScanActive = false;
};

globalThis.toggleAutoScrollScan = () => {
  state.autoScanEnabled = !state.autoScanEnabled;
  ScannerHUD._avisaInventario();
  const btn = document.getElementById("btn-auto-scan");
  if (btn) {
    btn.dataset.active = state.autoScanEnabled ? "1" : "0";
    btn.setAttribute("aria-pressed", state.autoScanEnabled ? "true" : "false");
  }
  const sh2 = TEXTS[state.currentLang].scannerHUD;
  showToast(state.autoScanEnabled ? sh2.autoScanOn : sh2.autoScanOff);
};

globalThis.startLiveSession = startLiveSession;
globalThis.stopLiveSession = stopLiveSession;
globalThis.toggleScanner = () => {
  if (liveStream?.active) stopLiveSession();
  else startLiveSession();
};

globalThis.setScannerMode = (mode) => {
  state.scannerModsMode = (mode === "mods");
  saveAppState();
  globalThis.syncScannerModeUI();
  showToast(state.currentLang === "es" 
    ? (mode === "prime" ? "Modo Prime activado" : "Modo Riven activado")
    : (mode === "prime" ? "Prime mode active" : "Riven mode active")
  );
};

globalThis.syncScannerModeUI = () => {
  const mode = state.scannerModsMode ? "mods" : "prime";
  const primeBtn = document.getElementById("btn-mode-prime");
  const modsBtn = document.getElementById("btn-mode-mods");
  if (primeBtn && modsBtn) {
    if (mode === "prime") {
      primeBtn.style.background = "rgba(0, 229, 255, 0.2)";
      primeBtn.style.color = "#00e5ff";
      modsBtn.style.background = "none";
      modsBtn.style.color = "#9aa";
    } else {
      modsBtn.style.background = "rgba(208, 96, 255, 0.2)";
      modsBtn.style.color = "#d060ff";
      primeBtn.style.background = "none";
      primeBtn.style.color = "#9aa";
    }
  }
};