import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeDocument } from "./_helpers/fake-canvas.mjs";

globalThis.location = { hostname: "voidstonks.localhost" };
const enviados = [];
let alAccion = null;
globalThis.voidstonksNativo = {
  paneles: async (d) => { enviados.push(d); return true; },
  alAccion: (fn) => { alAccion = fn; return () => {}; },
};

installFakeDocument();
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const { avisa, escucha, pistasDelLog } = await import("../deploy/js/utils/ganchos.js");
const svc = await import("../deploy/js/services/desktop.service.js");
const { duermePorLog, armaRivenPorLog, enMisionPorLog, paraVigiaDelJuego } = await import("../deploy/js/services/scanner/log_gate.service.js");
const { EELogLive } = await import("../deploy/js/services/scanner/eelog_live.service.js");
const { conectaEscaner } = await import("../deploy/js/ui.components/ui_desktop_escaner.js");
const { ScannerHUD } = await import("../deploy/js/ui.components/ui_scanner_hud.js");
const { ScannerModal } = await import("../deploy/js/ui.components/ui_scanner_modal.js");
const { TEXTS } = await import("../deploy/js/config.js");
const { state } = await import("../deploy/js/state.js");

const esperaCola = () => new Promise((r) => setTimeout(r, 0));

test("al conectar el escritorio, las pistas del log salen del EE.log", () => {
  conectaEscaner();
  conectaEscaner();
  assert.equal(pistasDelLog.duerme, duermePorLog);
  assert.equal(pistasDelLog.armaRiven, armaRivenPorLog);
  assert.equal(pistasDelLog.reliquiaPorGastar(), EELogLive.reliquiaPorGastar());
  assert.equal(pistasDelLog.enMision, enMisionPorLog);
});

test("lo que avisa el escáner acaba en el overlay, y se quita cuando toca", async () => {
  svc.activaOverlay(true);
  avisa("kiosko", { items: [{ name: "Paris Prime String", qty: 2, plat: 4, ducats: 25 }], rotulo: "A la venta" });
  await esperaCola();
  avisa("kiosko", { items: [], rotulo: "A la venta" });
  await esperaCola();
  avisa("riven", { tipo: "tirada", datos: { arma: "Torid", stats: [], rotulos: {} } });
  await esperaCola();
  avisa("escaner-parado");
  await esperaCola();
  assert.deepEqual(enviados.map((d) => [d.grupo, d.paneles.length]), [["kiosko", 1], ["kiosko", 0], ["riven", 1], ["riven", 0]]);
  svc.activaOverlay(false);
});

test("los clics del overlay y las reliquias del log vuelven al escáner como avisos", () => {
  const recibidos = [];
  escucha("overlay-reliquias", (a) => recibidos.push(["overlay", a]));
  escucha("reliquia-abierta", (n) => recibidos.push(["abierta", n]));
  alAccion?.("reliquias", "refino:Rad");
  alAccion?.("kiosko", "vendido:1");
  EELogLive.onReliquiaAbierta("Meso K9");
  assert.deepEqual(recibidos, [["overlay", "refino:Rad"], ["abierta", "Meso K9"]]);
});

test("ajustaPanelesAlContexto respeta reliquias en RELICS y kiosko en INVENTORY", async () => {
  svc.activaOverlay(true);
  enviados.length = 0;
  avisa("reliquias", { picks: [], era: "Meso", opciones: {} });
  await esperaCola();
  avisa("contexto", "RELICS");
  await esperaCola();
  assert.equal(enviados.filter(d => d.grupo === "reliquias" && d.paneles.length === 0).length, 0);

  avisa("kiosko", { items: [{ name: "Braton", qty: 1 }], rotulo: "Prueba" });
  await esperaCola();
  avisa("contexto", "INVENTORY");
  await esperaCola();
  assert.equal(enviados.filter(d => d.grupo === "reliquias" && d.paneles.length === 0).length, 1);
  assert.equal(enviados.filter(d => d.grupo === "kiosko" && d.paneles.length === 0).length, 0);
  svc.activaOverlay(false);
});

test("ScannerHUD en inventario borra el panel de ducados", async () => {
  svc.activaOverlay(true);
  conectaEscaner();
  enviados.length = 0;
  ScannerHUD.updateContext("UNKNOWN");
  const panel = globalThis.document.createElement("div");
  panel.id = "kiosk-sale-panel";
  globalThis.document.body.appendChild(panel);
  globalThis.document._registrar("kiosk-sale-panel", panel);
  
  ScannerHUD.updateKioskSale([{ name: "Paris Prime String", qty: 2, plat: 4, ducats: 50, ratio: 12.5 }], "PARA ECHAR");
  ScannerHUD.updateContext("INVENTORY");
  ScannerHUD.updateDetectedItems(new Map(), new Map());
  await esperaCola();
  assert.equal(enviados.filter(d => d.grupo === "kiosko" && d.paneles.length === 0).length, 1);
  
  ScannerHUD.updateContext("DUCAT_KIOSK");
  enviados.length = 0;
  ScannerHUD.updateKioskSale([{ name: "Paris Prime String", qty: 2, plat: 4, ducats: 50, ratio: 12.5 }], "PARA ECHAR");
  await esperaCola();
  assert.equal(enviados.filter(d => d.grupo === "kiosko" && d.paneles.length === 0).length, 0);
  assert.equal(enviados.filter(d => d.grupo === "kiosko" && d.paneles.length === 1).length, 1);
  
  ScannerHUD.updateContext("UNKNOWN");
  await esperaCola();
  svc.activaOverlay(false);
});

test("ScannerHUD actualiza el panel de venta del kiosko", () => {
  const panel = globalThis.document.createElement("div");
  globalThis.document._registrar("kiosk-sale-panel", panel);
  ScannerHUD.updateKioskSale([
    { name: "Venato Prime Handle", qty: 2, plat: 3, ducats: 30, ratio: 5 },
    { name: "Braton Prime Stock", qty: 1, ducats: 15 },
  ], "PARA ECHAR");
  assert.equal(panel.children.length, 2);
  assert.equal(panel.children[1].className, "kiosk-grid");
  const rejilla = panel.children[1];
  assert.equal(rejilla.children.length, 2);
  assert.deepEqual(rejilla.children[0].children.map((n) => n.className), ["kiosk-name", "kiosk-plat", "kiosk-ratio", "kiosk-ducats"]);
  assert.deepEqual(rejilla.children[1].children.map((n) => n.className), ["kiosk-name", "kiosk-plat", "kiosk-ratio", "kiosk-ducats"]);
  assert.deepEqual(rejilla.children[0].children.map((n) => n.textContent), ["2× Venato Prime Handle", "3", "5.0 d/pl", "30"]);
  assert.equal(rejilla.children[0].children[0].title, "2× Venato Prime Handle");
  assert.equal(rejilla.children[0].children[1].children[0].className, "plat-icon-inline");
  assert.equal(rejilla.children[0].children[3].children[0].className, "ducat-icon-inline");
  assert.equal(rejilla.children[1].children[1].textContent, "");
  assert.equal(rejilla.children[1].children[1].children.length, 0);
  assert.equal(rejilla.children[1].children[2].textContent, "");
});

test("ScannerHUD actualiza el panel de intercambio", () => {
  const panel = globalThis.document.createElement("div");
  globalThis.document._registrar("trade-panel", panel);
  ScannerHUD.updateTrade({
    confirmada: false,
    doy: [{ tipo: "pieza", name: "Venato Prime Handle", qty: 2, plat: 3 }],
    recibo: [{ tipo: "platino", name: "Platinum", qty: 6, plat: 0 }],
  });
  assert.equal(panel.children[1].className, "trade-line");
  assert.equal(panel.children[1].children[1].className, "trade-plat");
  assert.equal(panel.children[1].children[1].textContent, "6");
  assert.equal(panel.children[1].children[1].children[0].className, "plat-icon-inline");
  assert.equal(panel.children[4].children.length, 1);
});

test("ScannerHUD actualiza el panel de arcanos", async () => {
  const panel = globalThis.document.createElement("div");
  panel.id = "arcane-panel";
  globalThis.document.body.appendChild(panel);
  globalThis.document._registrar("arcane-panel", panel);

  ScannerHUD.updateArcanos([]);
  assert.equal(panel.style.display, "none");
  assert.equal(panel.children.length, 0);

  const filaMock = { name: "Arcane Nullifier", qty: 21, maxRank: 5, rangosMax: 1, accion: "sell_max", r: 0, c: 1, precioR0: 4, precioMax: 120 };
  ScannerHUD.updateArcanos([{ ...filaMock, c: 0, name: "Arcane Grace", accion: "dissolve" }, filaMock]);

  assert.equal(panel.style.display, "");
  assert.equal(panel.children.length, 2);
  assert.equal(panel.children[0].className, "kiosk-title");

  const rejilla = panel.children[1];
  assert.equal(rejilla.className, "arcane-grid");
  assert.equal(rejilla.style.gridTemplateColumns, "repeat(2, minmax(0, 1fr))");
  assert.equal(rejilla.children.length, 2);
  assert.equal(rejilla.children[0].className, "arcane-cell arcane-acento-cian");
  const celda = rejilla.children[1];
  assert.equal(celda.className, "arcane-cell arcane-acento-verde");
  assert.deepEqual(celda.children.map((n) => n.textContent), ["Nullifier", "SELL R5", "21 · 1×R5", "R0 4 pl", "R5 120 pl"]);
  assert.equal(celda.children[0].className, "arcane-name");
  assert.equal(celda.children[1].className, "arcane-line arcane-verde");
  assert.equal(celda.children[3].className, "arcane-line arcane-oro");
});

test("en la pestaña de arcanos el HUD web se enseña con su rótulo, y fuera se esconde", () => {
  const hud = globalThis.document.createElement("div");
  hud.style.display = "none";
  globalThis.document._registrar("inv-hud", hud);
  const badge = globalThis.document.createElement("div");
  globalThis.document._registrar("hud-context-badge", badge);
  try {
    ScannerHUD.updateContext("INVENTORY_ARCANES");
    assert.equal(hud.style.display, "block");
    assert.equal(badge.textContent, TEXTS[state.currentLang].scannerHUD.statusInventoryArcanes);
    ScannerHUD.updateContext("ARCANES_CONSOLE");
    assert.equal(hud.style.display, "block");
    assert.equal(badge.textContent, TEXTS[state.currentLang].scannerHUD.statusArcanesConsole);
    ScannerHUD.updateContext("ARCANE_DISSOLUTION");
    assert.equal(hud.style.display, "block");
    assert.equal(badge.textContent, TEXTS[state.currentLang].scannerHUD.statusArcanes);
    ScannerHUD.updateContext("UNKNOWN");
    assert.equal(hud.style.display, "none");
  } finally {
    globalThis.document._registrar("inv-hud", null);
    globalThis.document._registrar("hud-context-badge", null);
  }
});

test("ScannerHUD panel de inventario y acciones", async () => {
  svc.activaOverlay(true);
  conectaEscaner();
  enviados.length = 0;
  
  ScannerHUD.updateContext("INVENTORY");
  await esperaCola();
  const envi = enviados.filter(d => d.grupo === "inventario" && d.paneles.length === 1);
  assert.equal(envi.length, 1);
  assert.ok(envi[0].paneles[0].bloques.find((b) => b.tipo === "botones"));
  
  ScannerHUD.updateContext("DUCAT_KIOSK");
  await esperaCola();
  assert.ok(enviados.some(d => d.grupo === "inventario" && d.paneles.length === 0));
  
  ScannerHUD.updateContext("INVENTORY");
  await esperaCola();
  enviados.length = 0;
  ScannerHUD.updateContext("UNKNOWN");
  await esperaCola();
  assert.ok(enviados.some(d => d.grupo === "inventario" && d.paneles.length === 0));
  
  let accionRecibida = null;
  escucha("overlay-inventario", (accion) => { accionRecibida = accion; });
  alAccion?.("inventario", "inv:auto");
  assert.equal(accionRecibida, "inv:auto");

  svc.activaOverlay(false);
});

test("tras parar y volver a arrancar en el inventario, el panel de escaneo vuelve", async () => {
  svc.activaOverlay(true);
  conectaEscaner();
  ScannerHUD.updateContext("UNKNOWN");
  ScannerHUD.updateContext("INVENTORY");
  await esperaCola();
  avisa("escaner-parado");
  await esperaCola();
  enviados.length = 0;
  ScannerHUD.updateContext("INVENTORY");
  ScannerHUD.updateScrollStatus("done", 0);
  await esperaCola();
  assert.equal(enviados.filter((d) => d.grupo === "inventario" && d.paneles.length === 1).length, 1);
  svc.activaOverlay(false);
});

test("ScannerHUD.updateScrollStatus('captured') manda autoScanCaptured, y 'done' vuelve a detectados", async () => {
  svc.activaOverlay(true);
  conectaEscaner();
  ScannerHUD.updateContext("UNKNOWN");
  ScannerHUD.updateContext("INVENTORY");
  enviados.length = 0;
  ScannerHUD.updateScrollStatus("captured", 0);
  await esperaCola();
  let envi = enviados.filter((d) => d.grupo === "inventario" && d.paneles.length === 1).at(-1);
  assert.equal(envi.paneles[0].bloques.find(b => b.tipo === "estado").texto, "✓ PAGE CAPTURED");
  assert.equal(envi.paneles[0].bloques.find(b => b.tipo === "estado").tono, "verde");

  enviados.length = 0;
  ScannerHUD.updateScrollStatus("done", 3);
  await esperaCola();
  envi = enviados.filter((d) => d.grupo === "inventario" && d.paneles.length === 1).at(-1);
  assert.equal(envi.paneles[0].bloques.find(b => b.tipo === "estado").texto, "DETECTED ITEMS: 0");
  
  svc.activaOverlay(false);
});

test("avisa arcanos manda y quita panel, ajustaPaneles quita en INVENTORY", async () => {
  svc.activaOverlay(true);
  conectaEscaner();
  
  enviados.length = 0;
  avisa("arcanos", { filas: [{ name: "Arcane Nullifier", qty: 21, maxRank: 5, rangosMax: 1, accion: "sell_max" }] });
  await esperaCola();
  let envi = enviados.filter((d) => d.grupo === "arcanos").at(-1);
  assert.ok(envi.paneles.length > 0);
  
  enviados.length = 0;
  avisa("arcanos", null);
  await esperaCola();
  envi = enviados.filter((d) => d.grupo === "arcanos").at(-1);
  assert.equal(envi.paneles.length, 0);
  
  avisa("arcanos", { filas: [{ name: "Arcane Nullifier", qty: 21, maxRank: 5, rangosMax: 1, accion: "sell_max" }] });
  await esperaCola();
  svc.ajustaPanelesAlContexto("INVENTORY");
  await esperaCola();
  envi = enviados.filter((d) => d.grupo === "arcanos").at(-1);
  assert.equal(envi.paneles.length, 0);
});

test("cada botón de panel sale una sola vez, junto a su panel y nunca en la barra lateral", async () => {
  const { colocaBotonesDePaneles } = await import("../deploy/js/ui.components/ui_desktop_shell.js");
  const nodo = (id, clases = []) => {
    const el = { id, hijos: [], parentElement: null, clases: new Set(clases) };
    el.classList = { toggle: (c, si) => (si ? el.clases.add(c) : el.clases.delete(c)) };
    const mete = (donde) => (hijo) => {
      if (hijo.parentElement) hijo.parentElement.hijos = hijo.parentElement.hijos.filter((h) => h !== hijo);
      hijo.parentElement = el;
      el.hijos[donde](hijo);
    };
    el.append = mete("push");
    el.prepend = mete("unshift");
    return el;
  };
  const pares = [["inventory-container", "inv-toggle-btn"], ["best-missions-container", "mission-toggle-btn"], ["goals-panel-container", "goals-toggle-btn"]];
  const porId = {};
  for (const [panel, boton] of pares) {
    porId[panel] = nodo(panel);
    porId[boton] = nodo(boton, ["mission-toggle-btn", "vs-plain"]);
    porId[panel].append(porId[boton]);
  }
  const rieles = { inv: nodo("inv"), fis: nodo("fis") };
  const ids = (el) => el.hijos.map((h) => h.id);
  const { matchMedia, document } = globalThis;
  const { getElementById, documentElement } = document;
  let ancha = true;
  document.getElementById = (id) => porId[id];
  document.documentElement = { dataset: { shell: "desktop" } };
  globalThis.matchMedia = () => ({ matches: ancha });
  try {
    colocaBotonesDePaneles(rieles);
    colocaBotonesDePaneles(rieles);
    assert.deepEqual([ids(rieles.inv), ids(rieles.fis)], [["inv-toggle-btn"], ["mission-toggle-btn", "goals-toggle-btn"]]);
    for (const [panel, boton] of pares) {
      assert.deepEqual(ids(porId[panel]), []);
      assert.ok(!porId[boton].clases.has("tab-btn"));
    }
    ancha = false;
    colocaBotonesDePaneles(rieles);
    assert.deepEqual([ids(rieles.inv), ids(rieles.fis)], [[], []]);
    for (const [panel, boton] of pares) {
      assert.deepEqual(ids(porId[panel]), [boton]);
      assert.ok(porId[boton].clases.has("mission-toggle-btn"));
    }
  } finally {
    document.getElementById = getElementById;
    document.documentElement = documentElement;
    globalThis.matchMedia = matchMedia;
  }
});

test("con la ventana sin foco se pausan las animaciones, y vuelven al recuperarlo", async () => {
  const { pausaAnimacionesSinFoco } = await import("../deploy/js/ui.components/ui_desktop_shell.js");
  let foco = false;
  const clases = new Set();
  const doc = {
    hasFocus: () => foco,
    documentElement: { classList: { toggle: (c, si) => (si ? clases.add(c) : clases.delete(c)) } },
  };
  const oyentes = {};
  const win = { addEventListener: (ev, fn) => { oyentes[ev] = fn; } };
  pausaAnimacionesSinFoco(doc, win);
  assert.ok(clases.has("ds-sin-foco"), "arranca detrás del juego");
  foco = true;
  oyentes.focus();
  assert.ok(!clases.has("ds-sin-foco"));
  foco = false;
  oyentes.blur();
  assert.ok(clases.has("ds-sin-foco"));
});

test("al parar el escáner se deja de vigilar la ventana del juego", () => {
  conectaEscaner();
  paraVigiaDelJuego();
  let cortes = 0;
  globalThis.voidstonksNativo.seguirJuego = () => () => { cortes++; };
  try {
    duermePorLog({ isScanning: true, latchedContext: "UNKNOWN", releaseFrames() {}, rescataRecompensaParcial() {}, loop() {} });
    avisa("escaner-parado");
    assert.equal(cortes, 1);
  } finally {
    delete globalThis.voidstonksNativo.seguirJuego;
    paraVigiaDelJuego();
  }
});

test("en el splice de rivens el panel se aparta de la rejilla y de las cartas", async () => {
  svc.activaOverlay(true);
  enviados.length = 0;
  avisa("contexto", "RIVEN_SPLICING");
  await esperaCola();
  avisa("riven", { tipo: "tirada", datos: { arma: "Opticor", stats: [], rotulos: {} } });
  await esperaCola();
  avisa("contexto", "UNKNOWN");
  avisa("riven", { tipo: "tirada", datos: { arma: "Opticor", stats: [], rotulos: {} } });
  await esperaCola();
  avisa("contexto", "INVENTORY_MODS");
  avisa("riven", { tipo: "tirada", datos: { arma: "Opticor", stats: [], rotulos: {} } });
  await esperaCola();
  const xs = enviados.filter((d) => d.grupo === "riven" && d.paneles.length).map((d) => d.paneles[0].x);
  assert.deepEqual(xs, [0.45, 0.45, 0.015]);
  avisa("escaner-parado");
  await esperaCola();
  svc.activaOverlay(false);
});

async function montarDesktopShell() {
  const { initDesktopShell } = await import("../deploy/js/ui.components/ui_desktop_shell.js");

  const origCreateElement = globalThis.document.createElement;
  const origQuerySelector = globalThis.document.querySelector;
  const origHasFocus = globalThis.document.hasFocus;
  const origDocumentElement = globalThis.document.documentElement;
  const origMutationObserver = globalThis.MutationObserver;
  const prevCapacidades = globalThis.voidstonksNativo.capacidades;
  const prevOnPaneles = ScannerModal.onPaneles;
  const bodyLen = globalThis.document.body?.children?.length ?? 0;

  globalThis.MutationObserver = class {
    observe() {}
    disconnect() {}
  };
  globalThis.document.hasFocus = () => true;
  globalThis.document.documentElement = { dataset: { shell: "desktop" }, classList: { toggle() {} } };

  const origCreate = origCreateElement.bind(globalThis.document);
  globalThis.document.createElement = (tag) => {
    const el = origCreate(tag);
    el.dataset ??= {};
    el.style ??= {};
    el.classList ??= { toggle() {}, contains() { return false; }, add() {}, delete() {} };
    el.querySelector = () => ({ addEventListener() {}, classList: { toggle() {} } });
    el.addEventListener ??= () => {};
    el.prepend ??= () => {};
    el.remove ??= () => {};
    return el;
  };
  globalThis.document.querySelector = (sel) => {
    if (sel === "#main-card .card-top-bar") {
      return globalThis.document.createElement("div");
    }
    return { after() {}, addEventListener() {}, classList: { toggle() {} } };
  };
  globalThis.voidstonksNativo.capacidades = async () => ({ permisos: { overlay: true } });

  initDesktopShell();
  await esperaCola();

  return () => {
    globalThis.document.createElement = origCreateElement;
    if (origQuerySelector) globalThis.document.querySelector = origQuerySelector;
    else delete globalThis.document.querySelector;
    if (origHasFocus) globalThis.document.hasFocus = origHasFocus;
    else delete globalThis.document.hasFocus;
    if (origDocumentElement) globalThis.document.documentElement = origDocumentElement;
    else delete globalThis.document.documentElement;
    if (origMutationObserver) globalThis.MutationObserver = origMutationObserver;
    else delete globalThis.MutationObserver;
    if (prevCapacidades) globalThis.voidstonksNativo.capacidades = prevCapacidades;
    else delete globalThis.voidstonksNativo.capacidades;
    ScannerModal.onPaneles = prevOnPaneles;
    if (globalThis.document.body?.children && globalThis.document.body.children.length > bodyLen) {
      globalThis.document.body.children.length = bodyLen;
    }
    svc.quitarTodosAlSalir();
    svc.activaOverlay(false);
    EELogLive._oyentes.clear();
    EELogLive.cambiaEstado("reinicio");
    EELogLive.estado = "parado";
    enviados.length = 0;
  };
}

test("en fase abiertas los eventos sueltos no vacian el grupo recompensas", async () => {
  const desmontar = await montarDesktopShell();
  try {
    EELogLive.leer(["10.0 Created /Lotus/Interface/ProjectionRewardChoice.swf"]);
    ScannerModal.onPaneles([{ id: "test" }]);
    await esperaCola();
    assert.ok(enviados.some((d) => d.grupo === "recompensas" && d.paneles.length));
    enviados.length = 0;
    EELogLive.leer(["10.1 ProjectionRewardChoice.lua: Missing icon data!"]);
    await esperaCola();
    assert.equal(enviados.filter((d) => d.grupo === "recompensas" && d.paneles.length === 0).length, 0);

    EELogLive.leer(["10.2 VoidProjections: Player gets reward /Lotus/StoreItems/Types/Items/MiscItems/PrimePart"]);
    await esperaCola();
    assert.equal(enviados.filter((d) => d.grupo === "recompensas" && d.paneles.length === 0).length, 0);

    EELogLive.leer(["10.3 SomeMenu.lua: DBG: HudVis 1"]);
    await esperaCola();
    assert.equal(enviados.filter((d) => d.grupo === "recompensas" && d.paneles.length === 0).length, 0);
  } finally {
    desmontar();
  }
});

test("en fase llenas tras Got rewards los eventos sueltos no vacian el grupo recompensas", async () => {
  const desmontar = await montarDesktopShell();
  try {
    EELogLive.leer(["10.0 Created /Lotus/Interface/ProjectionRewardChoice.swf"]);
    EELogLive.leer(["11.0 ProjectionRewardChoice.lua: Got rewards"]);
    ScannerModal.onPaneles([{ id: "test" }]);
    await esperaCola();
    assert.ok(enviados.some((d) => d.grupo === "recompensas" && d.paneles.length));
    enviados.length = 0;
    EELogLive.leer(["11.1 ProjectionRewardChoice.lua: Missing icon data!"]);
    await esperaCola();
    assert.equal(enviados.filter((d) => d.grupo === "recompensas" && d.paneles.length === 0).length, 0);

    EELogLive.leer(["11.2 VoidProjections: Player gets reward /Lotus/StoreItems/Types/Items/MiscItems/PrimePart"]);
    await esperaCola();
    assert.equal(enviados.filter((d) => d.grupo === "recompensas" && d.paneles.length === 0).length, 0);
  } finally {
    desmontar();
  }
});

test("el cierre de pantalla de reliquias vacia el grupo recompensas", async () => {
  const desmontar = await montarDesktopShell();
  try {
    EELogLive.leer(["10.0 Created /Lotus/Interface/ProjectionRewardChoice.swf"]);
    ScannerModal.onPaneles([{ id: "test" }]);
    await esperaCola();
    assert.ok(enviados.some((d) => d.grupo === "recompensas" && d.paneles.length));
    enviados.length = 0;
    EELogLive.leer(["12.0 ProjectionRewardChoice.lua: Relic reward screen shut down"]);
    await esperaCola();
    assert.equal(enviados.filter((d) => d.grupo === "recompensas" && d.paneles.length === 0).length, 1);

    EELogLive.leer(["10.0 Created /Lotus/Interface/ProjectionRewardChoice.swf"]);
    EELogLive.leer(["11.0 ProjectionRewardChoice.lua: Got rewards"]);
    ScannerModal.onPaneles([{ id: "test" }]);
    await esperaCola();
    assert.ok(enviados.some((d) => d.grupo === "recompensas" && d.paneles.length));
    enviados.length = 0;
    EELogLive.leer(["12.0 ProjectionRewardChoice.lua: Relic reward screen shut down"]);
    await esperaCola();
    assert.equal(enviados.filter((d) => d.grupo === "recompensas" && d.paneles.length === 0).length, 1);
  } finally {
    desmontar();
  }
});

test("desde fase abiertas el fin de mision o la vuelta al hub vacian el grupo recompensas", async () => {
  const desmontar = await montarDesktopShell();
  try {
    EELogLive.leer(["10.0 Created /Lotus/Interface/ProjectionRewardChoice.swf"]);
    ScannerModal.onPaneles([{ id: "test" }]);
    await esperaCola();
    assert.ok(enviados.some((d) => d.grupo === "recompensas" && d.paneles.length));
    enviados.length = 0;
    EELogLive.leer(["13.0 EndOfMatch.lua: Skip ReturnedToShip"]);
    await esperaCola();
    assert.equal(enviados.filter((d) => d.grupo === "recompensas" && d.paneles.length === 0).length, 1);

    EELogLive.leer(["10.0 Created /Lotus/Interface/ProjectionRewardChoice.swf"]);
    ScannerModal.onPaneles([{ id: "test" }]);
    await esperaCola();
    assert.ok(enviados.some((d) => d.grupo === "recompensas" && d.paneles.length));
    enviados.length = 0;
    EELogLive.leer(["13.1 Created /Lotus/Interface/Hub.swf"]);
    await esperaCola();
    assert.equal(enviados.filter((d) => d.grupo === "recompensas" && d.paneles.length === 0).length, 1);

    EELogLive.leer(["10.0 Created /Lotus/Interface/ProjectionRewardChoice.swf"]);
    ScannerModal.onPaneles([{ id: "test" }]);
    await esperaCola();
    assert.ok(enviados.some((d) => d.grupo === "recompensas" && d.paneles.length));
    enviados.length = 0;
    EELogLive.leer(["13.2 GameRulesImpl - changing state from SS_INVALID to SS_WAITING"]);
    await esperaCola();
    assert.equal(enviados.filter((d) => d.grupo === "recompensas" && d.paneles.length === 0).length, 1);
  } finally {
    desmontar();
  }
});

test("sin recompensas en el estado cualquier evento vacia el grupo recompensas", async () => {
  const desmontar = await montarDesktopShell();
  try {
    EELogLive.cambiaEstado("reinicio");
    ScannerModal.onPaneles([{ id: "test" }]);
    await esperaCola();
    assert.ok(enviados.some((d) => d.grupo === "recompensas" && d.paneles.length));
    enviados.length = 0;
    EELogLive.leer(["14.0 SomeMenu.lua: DBG: HudVis 1"]);
    await esperaCola();
    assert.equal(enviados.filter((d) => d.grupo === "recompensas" && d.paneles.length === 0).length, 1);
  } finally {
    desmontar();
  }
});

test("el inspector de EE.log muestra un evento sin texto sin fallar", async () => {
  const { alternarInspectorEELog, cerrarInspectorEELog } = await import("../deploy/js/ui.components/ui_eelog_inspector.js");
  const origDoc = globalThis.document;
  const stubs = new Map();
  const crearElemento = () => {
    const clases = new Set();
    return {
      id: "",
      innerHTML: "",
      textContent: "",
      dataset: {},
      classList: {
        add: (...c) => c.forEach((x) => clases.add(x)),
        remove: (...c) => c.forEach((x) => clases.delete(x)),
        contains: (c) => clases.has(c),
        toggle: (c, force) => {
          const poner = force !== undefined ? !!force : !clases.has(c);
          if (poner) clases.add(c); else clases.delete(c);
          return poner;
        },
      },
      addEventListener() {},
      removeEventListener() {},
      querySelector(sel) {
        if (!stubs.has(sel)) stubs.set(sel, crearElemento());
        return stubs.get(sel);
      },
    };
  };
  const fakeDoc = {
    createElement() {
      return crearElemento();
    },
    querySelector(sel) {
      if (!stubs.has(sel)) stubs.set(sel, crearElemento());
      return stubs.get(sel);
    },
    body: {
      appendChild() {},
    },
  };
  globalThis.document = fakeDoc;

  const origCortar = EELogLive._cortar;
  const origEventos = EELogLive.eventos;
  const origEstado = EELogLive.estado;
  const origPantalla = EELogLive.pantalla;
  const origLang = state.currentLang;
  const oyentesSnapshot = new Set(EELogLive._oyentes);

  EELogLive._cortar = () => {};
  EELogLive.eventos = [
    { tipo: "ventaKiosco", piezas: 2, ducados: 90, t: 64 },
    { tipo: "ventaHecha", ok: true, t: 65 },
    { tipo: "ventaHecha", ok: false, t: 66 },
    { tipo: "otroEvento", t: 67 },
  ];
  EELogLive.estado = "leyendo";
  EELogLive.pantalla = null;
  state.currentLang = "es";

  try {
    const abierto = alternarInspectorEELog();
    assert.equal(abierto, true);
    let htmlEventos = stubs.get(".ds-eelog-eventos")?.innerHTML || "";
    assert.ok(htmlEventos.includes("Venta en el kiosko: 2 piezas por 90 ducados"));
    assert.ok(htmlEventos.includes("Venta hecha"));
    assert.ok(htmlEventos.includes("Venta fallida"));
    assert.ok(htmlEventos.includes("<span>otroEvento</span>"));
    assert.ok(htmlEventos.includes("1:05"));
    assert.ok(!htmlEventos.includes("<span>ventaHecha</span>"));
    cerrarInspectorEELog();

    state.currentLang = "en";
    alternarInspectorEELog();
    htmlEventos = stubs.get(".ds-eelog-eventos")?.innerHTML || "";
    assert.ok(htmlEventos.includes("Kiosk sale: 2 items for 90 ducats"));
    assert.ok(htmlEventos.includes("Sale done"));
    assert.ok(htmlEventos.includes("Sale failed"));
    cerrarInspectorEELog();
  } finally {
    globalThis.document = origDoc;
    EELogLive._cortar = origCortar;
    EELogLive.eventos = origEventos;
    EELogLive.estado = origEstado;
    EELogLive.pantalla = origPantalla;
    state.currentLang = origLang;
    for (const fn of EELogLive._oyentes) {
      if (!oyentesSnapshot.has(fn)) EELogLive._oyentes.delete(fn);
    }
  }
});

test("el escritorio pasa la venta del log al kiosko y dice si el log está leyendo", () => {
  conectaEscaner();
  const recibidas = [];
  const quita = escucha("vendido", (v) => recibidas.push(v));
  const origEstado = EELogLive.estado;
  try {
    EELogLive.onVendido({ piezas: 2, ducados: 90, t: 5 });
    assert.deepEqual(recibidas, [{ piezas: 2, ducados: 90, t: 5 }]);
    EELogLive.estado = "leyendo";
    assert.equal(pistasDelLog.logLeyendo(), true);
    EELogLive.estado = "parado";
    assert.equal(pistasDelLog.logLeyendo(), false);
  } finally {
    quita();
    EELogLive.estado = origEstado;
  }
});
