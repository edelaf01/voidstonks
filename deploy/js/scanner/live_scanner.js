import { loadVosforData, requestAllPacks, requestPackStats, bestBalancedPackRate, arcaneVerdict, onArcaneStats } from "../services/vosfor.service.js";
import { filaArcano, esContextoArcanos } from "../utils/inventory/arcanos_disolucion.js";
import { DEBUG_ACTIVO } from "../utils/debug_log.js";
import { conDepuracion } from "../services/desktop.service.js";
import { state, saveAppState } from "../state.js";
import { applyRewardCommit, undoRewardCommit, aplicaTradeo } from "../utils/inventory/reward_commit.js";
import { pendingManualAdds, ultimaEleccion } from "./reward_sync.js";
import { showToast } from "../ui.components/ui_components.js";
import { TEXTS, DROP_CHANCES } from "../config.js";
import { warmupPrices } from "../services/inventory/inventory.service.js";
import { ScannerService } from "../services/scanner/scanner.service.js";
import { VisionService } from "../services/scanner/vision.service.js";
import { OCRService } from "../services/scanner/ocr.service.js";
import { ScannerModal } from "../ui.components/ui_scanner_modal.js";
import "../ui.components/ui_squad_run.js";
import { ScannerHUD, renderOcrEngine } from "../ui.components/ui_scanner_hud.js";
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
import { DebugRecorder } from "../services/scanner/debug_recorder.service.js";
import { motorElegido } from "../services/scanner/ocr_engine.service.js";
import { APP_VERSION } from "../config.js";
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

const HOWTO_KEY = "vs_live_howto_seen";

globalThis._OCRService = OCRService;
globalThis._ScannerModal = ScannerModal;
globalThis._OCRRepository = OCRRepository;
globalThis._WF_THEMES = WF_THEMES_VOTABLES;

let DEBUG_MODE = false;

globalThis.toggleScannerDebug = () => {
  if (!conDepuracion()) return;
  DEBUG_MODE = !DEBUG_MODE;
  globalThis._scannerDebug = DEBUG_MODE;
  const btn = document.getElementById("btn-debug-toggle");
  if (btn) btn.classList.toggle("active", DEBUG_MODE);
  const dbgPanel = document.getElementById("live-debug-snapshot");
  if (dbgPanel) dbgPanel.style.display = DEBUG_MODE ? "block" : "none";

  showToast(DEBUG_MODE ? (sh().toastDebugOn || "Debug mode ON") : (sh().toastDebugOff || "Debug mode OFF"));
};

const sh = () => TEXTS[state.currentLang]?.scannerHUD || {};

function pintaGrabadora() {
  for (const id of ["btn-debug-record", "btn-rec-drawer"]) {
    const rec = document.getElementById(id);
    if (rec) { rec.textContent = DebugRecorder.enabled ? sh().btnRecordOn : sh().btnRecord; rec.classList.toggle("is-recording", DebugRecorder.enabled); }
  }
  const exp = document.getElementById("btn-debug-export");
  const cuenta = DebugRecorder.size + (DebugRecorder.size ? ` · ${Math.round(DebugRecorder.mb)} MB${DebugRecorder.llena ? " · " + sh().recFull : ""}` : "");
  if (exp) exp.textContent = (sh().btnExport || "ZIP ({n})").replace("{n}", cuenta);
}

function enciendeGrabadora(on) {
  DebugRecorder.enabled = on;
  DebugRecorder.onChange = pintaGrabadora;
  if (on) {
    const v = document.getElementById("live-video");
    DebugRecorder.sesion = { version: APP_VERSION, motor: motorElegido(), frame: v?.videoWidth ? `${v.videoWidth}x${v.videoHeight}` : null, get workers() { return OCRRepository.workers.length; }, navegador: navigator.userAgent };
  }
  pintaGrabadora();
}

function toggleDebugRecorder() {
  enciendeGrabadora(!DebugRecorder.enabled);
  showToast(DebugRecorder.enabled ? sh().toastRecordOn : sh().toastRecordOff);
}

async function exportDebugRecorder() {
  if (!DebugRecorder.size) { showToast(sh().toastRecordEmpty); return; }
  const zip = await DebugRecorder.export();
  const url = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `voidstonks-debug-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  showToast((sh().toastRecordExported || "{n}").replace("{n}", DebugRecorder.size));
}

globalThis.copyScannerDebugLog = async () => {
  try {
    let logLines = ["=== VOIDSTONKS SCANNER DEBUG LOG ===", `Timestamp: ${new Date().toISOString()}`];

    const inv = globalThis.ScannerService?.sessionInventory;
    if (inv && inv.size > 0) {
      logLines.push(`\n[Inventory Scan Cache]`);
      for (const [name, qty] of inv) {
        logLines.push(`${name}: x${qty}`);
      }
    } else {
      logLines.push("\n[Inventory Scan Cache]: EMPTY");
    }

    const hist = ScannerService.debugHistory;
    const selected = hist && hist[ScannerHUD.debugSelectedIndex];
    if (selected) {
      logLines.push(`\n[Scan ${selected.time}] ${selected.summary}`, "[RAW OCR Per Cell]", [...selected.log].sort().join("\n"));
    } else {
      const rawOcr = globalThis.ScannerService?.lastRawOcrLog;
      if (rawOcr && rawOcr.length > 0) {
        logLines.push("\n[RAW OCR Per Cell]", rawOcr.sort().join("\n"));
      }
    }

    const logText = logLines.join("\n");
    await navigator.clipboard.writeText(logText);
  } catch (e) {
    showToast(st().toastLogCopyError);
    console.error(e);
  }
};

const st = () => TEXTS[state.currentLang]?.scanner || {};

let liveStream = null;
let isStartingSession = false;

export async function startLiveSession() {
  if (isStartingSession || liveStream?.active) return;
  isStartingSession = true;

  restauraMotor();
  renderOcrEngine();

  const toggleBtn = document.getElementById("scanner-toggle");
  const t = TEXTS[state.currentLang].scanner;

  if (toggleBtn) {
    toggleBtn.classList.add("active");
    toggleBtn.querySelector(".label").innerText = t.starting;
  }

  liveStream = null;
  try {

    const nativa = (() => { try { return localStorage.getItem("vs_capture_native") === "1"; } catch { return false; } })();
    liveStream = await navigator.mediaDevices.getDisplayMedia({
      video: { cursor: "never", displaySurface: "window", frameRate: { ideal: 5, max: 5 }, ...(nativa ? {} : { height: { ideal: 1080 } }) },
      audio: false,
    });

    const video = document.getElementById("live-video");
    video.srcObject = liveStream;
    await video.play();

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
    await ScannerService.start();
    showToast(t.toastActive);

    if (toggleBtn) toggleBtn.querySelector(".label").innerText = t.active;

    const pista = liveStream.getVideoTracks()[0];
    if (pista) pista.onended = () => stopLiveSession();
  } catch (e) {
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
    isStartingSession = false;
  }
}

export function stopLiveSession() {
  avisa("escaner-parado");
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
let paginaArcanosActiva = null;
let promesaPacksPuesta = false;

escucha("contexto", async (ctx) => {
  if (ctx === "REWARD") {
    trasRonda = true;
    if (!eraMision && eraElegida) eraMision = eraElegida;
  } else if (ctx === "MISSION_COMPLETE") {
    reiniciaMision();
  }
  if (ctx === "RELICS") pintaReliquias(trasRonda && eraMision ? eraMision : eraElegida);
  if (esContextoArcanos(ctx)) {
    const data = await loadVosforData();
    ScannerService.tablaArcanos = data.tradables;
    if (!promesaPacksPuesta) {
      promesaPacksPuesta = true;
      requestAllPacks().catch(console.warn);
    }
  } else {
    avisa("arcanos", null);
    paginaArcanosActiva = null;
  }
});

async function procesaPaginaArcanos(lista) {
  paginaArcanosActiva = lista;
  if (!esContextoArcanos(ScannerService.latchedContext)) return;
  const slugs = lista.map((i) => i.slug);
  await requestPackStats({ id: "disolucion", items: slugs }, true).catch(console.warn);
  const data = await loadVosforData();
  if (paginaArcanosActiva !== lista || !esContextoArcanos(ScannerService.latchedContext)) return;
  const spend = bestBalancedPackRate(data);
  const filas = lista.map((item) => {
    const meta = data.arcanes[item.slug];
    const veredicto = arcaneVerdict(item.slug, data.arcanes, spend);
    return filaArcano(item, meta, veredicto);
  });
  avisa("arcanos", { filas });
}

ScannerService.onPaginaArcanos = (lista) => { procesaPaginaArcanos(lista).catch(console.warn); };
onArcaneStats(() => {
  if (paginaArcanosActiva && esContextoArcanos(ScannerService.latchedContext)) {
    procesaPaginaArcanos(paginaArcanosActiva).catch(console.warn);
  }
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
  showToast((t.ducatSold || "Sold: {items}").replace("{items}", lista) + faltan, { duration: 8000 });
};

BusquedaInventarioService.onCero = (tipo, nombres, consulta) => {
  const t = TEXTS[state.currentLang].scanner;
  let lista, deshacer;
  if (tipo === "reliquias") {
    const previas = mergeRelicCounts(state.inventory, ScannerService.sessionRelics).filter((e) => nombres.includes(relicKey(e.name)));
    lista = previas.map((e) => e.name);
    state.inventory = mergeRelicCounts(state.inventory, new Map(nombres.map((k) => [k, 0])));
    for (const k of [...ScannerService.sessionRelics.keys()]) {
      if (nombres.includes(relicKey(k))) {
        ScannerService.sessionRelics.delete(k);
        ScannerService.relicQtyVotes.delete(k);
      }
    }
    deshacer = () => { state.inventory = mergeRelicCounts(state.inventory, new Map(previas.map((e) => [e.name, e.count]))); };
  } else {
    const antes = vuelcaSesion(state.primeInventory, ScannerService.sessionInventory);
    const previo = new Map(nombres.map((n) => [n, antes[n]]));
    lista = nombres;
    state.primeInventory = { ...state.primeInventory, ...Object.fromEntries(nombres.map((n) => [n, 0])) };
    for (const n of nombres) {
      ScannerService.sessionInventory.delete(n);
      ScannerService.qtyVotes.delete(n);
    }
    deshacer = () => { state.primeInventory = undoRewardCommit(state.primeInventory, previo); };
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
    state.primeInventory = previo;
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
  const reliquias = (items || []).filter((i) => i.reliquia);
  const piezas = (items || []).filter((i) => !i.reliquia);
  if (!piezas.length && !reliquias.length && !gastada) return;

  const t = TEXTS[state.currentLang].scanner;
  const { inventario, previo, anadidas: añadidas } = applyRewardCommit(
    state.primeInventory, piezas, pendingManualAdds);
  state.primeInventory = inventario;
  pendingManualAdds.length = 0;

 const relicPrevio = (state.inventory || []).map((i) => (typeof i === "string" ? i : { ...i }));
  if (reliquias.length) state.inventory = sumaReliquias(state.inventory, reliquias);
  if (gastada) state.inventory = restaReliquia(state.inventory, gastada);
  const movidas = [...añadidas, ...reliquias.map((r) => (r.qty > 1 ? `${r.name} ×${r.qty}` : r.name))];
  if (gastada) movidas.push(`−1 ${gastada}`);
  if (!movidas.length) return;

  saveAppState();
  globalThis.inventarioCambiado?.();
  if (eligiendoReliquia) pintaReliquias();
  avisaConDeshacer(`${t.mcAdded}: ${movidas.join(", ")}`, "mc-rewards", () => {
    state.primeInventory = undoRewardCommit(state.primeInventory, previo);
    state.inventory = relicPrevio;
  });
}

const unidades = (inventario) => applyRelicCounts(inventario, []).reduce((n, i) => n + Number(i.count), 0);

function gastaReliquiaAbierta(nombre, delLog = false) {
  const era = normalizaEra(tierOfRelic(nombre));
  if (era) eraMision = era;
  trasRonda = true;
  if (!state.autoAddMissionRewards || (!delLog && pistasDelLog.reliquiaPorGastar())) return;
  const previo = (state.inventory || []).map((i) => (typeof i === "string" ? i : { ...i }));
  const nuevo = restaReliquia(state.inventory, nombre);
  if (unidades(nuevo) === unidades(previo)) return;
  state.inventory = nuevo;
  saveAppState();
  globalThis.inventarioCambiado?.();
  if (eligiendoReliquia) pintaReliquias();
  const t = TEXTS[state.currentLang].scanner;
  avisaConDeshacer(`${t.relicSpent}: ${nombre}`, "reliquia-gastada", () => { state.inventory = previo; });
}

function avisaConDeshacer(texto, tag, deshacer) {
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
        showToast(t.mcUndone, { tag });
      },
    },
  });
}

exposeGlobals({ commitMissionCompleteRewards, gastaReliquiaAbierta, toggleDebugRecorder, exportDebugRecorder, refreshDebugRecorderLabels: pintaGrabadora }, "scanner/live_scanner.js");

globalThis.saveLiveInventory = () => {
  const sh = TEXTS[state.currentLang].scannerHUD;
  state.primeInventory = vuelcaSesion(state.primeInventory, ScannerService.sessionInventory);
  ScannerService.sessionInventory.clear();

  state.inventory = mergeRelicCounts(state.inventory, ScannerService.sessionRelics);
  ScannerService.sessionRelics.clear();
  ScannerService.relicQtyVotes.clear();

  showToast(sh.saved);
  saveAppState();

  if (typeof warmupPrices === "function") {
    warmupPrices().catch(console.error);
  }

  globalThis.inventarioCambiado?.();
};

globalThis.clearLiveSessionInventory = () => {
  const sh = TEXTS[state.currentLang].scannerHUD;
  ScannerService.sessionInventory.clear();
  ScannerService.sessionRelics.clear();
  ScannerService.qtyVotes.clear();
  ScannerService.relicQtyVotes.clear();
  ScannerService.inventoryHasScanned = false;

  ScannerHUD.updateDetectedItems(ScannerService.sessionInventory, ScannerService.sessionRelics);
  showToast(sh.cleared ?? "Sesión limpiada");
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

globalThis.dumpScanFrame = () => {
  const video = document.getElementById("live-video");
  if (!video || !video.videoWidth) { showToast(st().toastNotActive); return; }
  const c = document.createElement("canvas");
  c.width = video.videoWidth; c.height = video.videoHeight;
  c.getContext("2d").drawImage(video, 0, 0);
  const a = document.createElement("a");
  a.href = c.toDataURL("image/png");
  a.download = `scan-frame-${video.videoWidth}x${video.videoHeight}-${Date.now()}.png`;
  a.click();
  console.log(`[DEBUG] Frame volcado: ${video.videoWidth}x${video.videoHeight}`);
};

globalThis.manualPrecisionScan = async () => {
  if (!liveStream?.active) return showToast(st().toastStartFirst);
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