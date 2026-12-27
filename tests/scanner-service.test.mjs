import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { installFakeDocument } from "./_helpers/fake-canvas.mjs";

installFakeDocument();
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const { ScannerService: S } = await import("../deploy/js/services/scanner/scanner.service.js");
const { FirmasTitulo } = await import("../deploy/js/services/scanner/title_signatures.service.js");

// the title catalog learns from tests: without clearing it, later tests skip the OCR being measured
beforeEach(() => { FirmasTitulo._clave = null; FirmasTitulo._catalogo = null; });

const riven = (o = {}) => ({
  weaponName: "Braton", rolls: 3,
  stats: [
    { name: "Crit Damage", value: 120, isPositive: true },
    { name: "Multishot", value: 80, isPositive: true },
    { name: "Zoom", value: 40, isPositive: false },
  ],
  ...o,
});

test("la cantidad de consenso es la más votada, no la última leída", () => {
  const votos = new Map(), destino = new Map();
  for (const q of [9, 9, 8, 9, 91]) {
    S.recordQtyVote("Braton Prime Blueprint", { qty: q, raw: String(q) }, votos, destino);
  }
  assert.equal(destino.get("Braton Prime Blueprint"), 9);
});

test("con empate gana la cantidad mayor", () => {
  const votos = new Map(), destino = new Map();
  S.recordQtyVote("X", { qty: 3, raw: "3" }, votos, destino);
  S.recordQtyVote("X", { qty: 31, raw: "31" }, votos, destino);
  assert.equal(destino.get("X"), 31);
});

test("una lectura sin dígitos no vota y sin votos la cantidad es desconocida, nunca 1", () => {
  const votos = new Map(), destino = new Map();
  S.recordQtyVote("X", { qty: 1, raw: "" }, votos, destino);
  assert.equal(destino.get("X"), null, "sin votos válidos no se inventa un 1");
  assert.ok(destino.has("X"), "pero la pieza queda vista");

  S.recordQtyVote("X", { qty: 7, raw: "7" }, votos, destino);
  S.recordQtyVote("X", { qty: 99, raw: "" }, votos, destino);
  assert.equal(destino.get("X"), 7, "el voto válido manda sobre la lectura sin dígitos");
});

test("una ristra implausible (más de tres cifras) no vota", () => {
  const votos = new Map(), destino = new Map();
  S.recordQtyVote("Neo W2", { qty: 1, raw: "85603" }, votos, destino);
  assert.equal(destino.get("Neo W2"), null);
});

test("cada ítem lleva su propia votación", () => {
  const votos = new Map(), destino = new Map();
  S.recordQtyVote("A", { qty: 2, raw: "2" }, votos, destino);
  S.recordQtyVote("B", { qty: 5, raw: "5" }, votos, destino);
  assert.equal(destino.get("A"), 2);
  assert.equal(destino.get("B"), 5);
});

test("sin votos, modeQty devuelve null en vez de un cero engañoso", () => {
  assert.equal(S.modeQty(new Map()), null);
});

test("dos lecturas idénticas son la misma carta", () => {
  assert.equal(S._isSameRiven(riven(), riven()), true);
  assert.equal(S._isSameRiven(null, null), true);
  assert.equal(S._isSameRiven(riven(), null), false);
});

test("una diferencia de valor no convierte la carta en otra", () => {
  const a = riven();
  const b = riven({ stats: a.stats.map((s) => ({ ...s, value: s.value + 0.3 })) });
  assert.equal(S._isSameRiven(a, b), true);
});

test("otro arma, otros ciclos u otro stat sí son otra carta", () => {
  assert.equal(S._isSameRiven(riven(), riven({ weaponName: "Ignis" })), false);
  assert.equal(S._isSameRiven(riven(), riven({ rolls: 4 })), false);
  assert.equal(S._isSameRiven(riven(), riven({ stats: riven().stats.slice(0, 2) })), false);
});

test("perder un stat no rompe la identidad laxa: permite fusionar la lectura", () => {
  const completa = riven();
  const sinCurse = riven({ stats: completa.stats.slice(0, 2) });
  assert.equal(S._isSameRiven(completa, sinCurse), false, "la estricta sí las distingue");
  assert.equal(S._isSameRivenIdentity(completa, sinCurse), true);
});

test("un contador de ciclos ausente no rompe la identidad laxa", () => {
  assert.equal(S._isSameRivenIdentity(riven(), riven({ rolls: null })), true);
  assert.equal(S._isSameRivenIdentity(riven(), riven({ rolls: 9 })), false,
    "pero dos contadores distintos sí");
});

test("un roll nuevo con el mismo arma y contador no se fusiona con el viejo", () => {
  const viejo = riven();
  const nuevo = riven({
    stats: [
      { name: "Fire Rate / Attack Speed", value: 50, isPositive: true },
      { name: "Ammo Maximum", value: 60, isPositive: true },
      { name: "Recoil", value: 30, isPositive: false },
    ],
  });
  assert.equal(S._isSameRivenIdentity(viejo, nuevo), false);
});

test("una lectura sin arma no pisa a una que sí la tiene", () => {
  assert.equal(S._isBetterOrEqualRead(riven({ weaponName: null }), riven()), false);
  assert.equal(S._isBetterOrEqualRead(riven(), riven({ weaponName: null })), true);
});

test("perder el contador de ciclos tampoco justifica sustituir la lectura", () => {
  assert.equal(S._isBetterOrEqualRead(riven({ rolls: null }), riven()), false);
});

test("sin lectura previa, cualquiera vale; sin lectura nueva, no se sustituye", () => {
  assert.equal(S._isBetterOrEqualRead(riven(), null), true);
  assert.equal(S._isBetterOrEqualRead(null, riven()), false);
});

test("los fragmentos de una letra delatan el ruido del arte", () => {
  assert.equal(S._isGarbledCellText(["BRATON", "PRIME"]), false);
  assert.equal(S._isGarbledCellText(["AL", "4", "BRATON"]), false, "un solo fragmento se tolera");
  assert.equal(S._isGarbledCellText(["A", "L", "4", "X"]), true);
});

test("demasiadas palabras en una celda también son ruido", () => {
  assert.equal(S._isGarbledCellText("uno dos tres cuatro cinco seis siete ocho nueve".split(" ")), true);
});

test("una celda vacía no se marca como ruido", () => {
  assert.equal(S._isGarbledCellText([]), false);
  assert.equal(S._isGarbledCellText(null), false);
});

test("una celda de riven se reconoce por su nombre o por su categoría", () => {
  assert.equal(S._isRivenCellText(["RIVEN", "MOD"]), true);
  assert.equal(S._isRivenCellText(["RIFLE", "MOD"]), true);
  assert.equal(S._isRivenCellText(["MELEE", "MOD"]), true);
  assert.equal(S._isRivenCellText(["BRATON", "PRIME", "BLUEPRINT"]), false);
  assert.equal(S._isRivenCellText(["MOD"]), false, "'MOD' a secas no basta");
});

const SRC = readFileSync(new URL("../deploy/js/services/scanner/scanner.service.js", import.meta.url), "utf8");

// browsers decode each <img> even with display:none: rebuilding 10 thumbnails per page cost 1.9 GB
test("la imagen del historial de debug no se genera con el panel cerrado", () => {
  const i = SRC.indexOf("this.debugHistory.unshift(");
  assert.notEqual(i, -1, "falta el historial de debug");
  const bloque = SRC.slice(i - 800, i + 400);

  assert.match(bloque, /img:\s*ScannerHUD\.isDebugOpen\(\) \?/,
    "el toDataURL solo puede hacerse con el panel abierto");
});

test("con el panel cerrado tampoco se repintan las miniaturas", () => {
  const i = SRC.indexOf("this.debugHistory.unshift(");
  const cola = SRC.slice(i, i + 900);
  assert.match(cola, /if \(ScannerHUD\.isDebugOpen\(\) && ScannerHUD\.updateDebugHistory\)/,
    "reconstruir las 10 <img> es justo lo que costaba la RAM");
});

test("una página que no casa nada invalida también la zona de recorte", () => {
  const i = SRC.indexOf("revision.reDetectar");
  assert.notEqual(i, -1, "falta la revisión de la rejilla cacheada");
  const bloque = SRC.slice(i, i + 600);
  assert.match(bloque, /this\._frameZoneCache = null/, "sin esto se vuelve a detectar dentro del mismo recorte malo");
  assert.match(bloque, /this\._autoCalibCache = null/);
});

test("el log del escaneo se sigue guardando aunque el panel esté cerrado", () => {
  const i = SRC.indexOf("this.debugHistory.unshift(");
  const bloque = SRC.slice(i, i + 400);
  assert.match(bloque, /log:\s*\[\.\.\.this\.lastRawOcrLog\]/);
  assert.ok(!/log:\s*debugVisible/.test(bloque), "el log no puede depender del panel");
});

test("processFrame llama a rescataRecompensaParcial antes de releaseFrames", () => {
  const iRescata = SRC.indexOf("this.rescataRecompensaParcial()");
  const iRelease = SRC.indexOf("this.releaseFrames()", iRescata > 0 ? iRescata - 200 : 0);
  assert.notEqual(iRescata, -1, "falta la llamada a rescataRecompensaParcial");
  assert.notEqual(iRelease, -1, "falta releaseFrames");
  assert.ok(iRescata < iRelease, "rescataRecompensaParcial debe ir antes de releaseFrames");
  const bloque = SRC.slice(iRescata - 100, iRelease + 100);
  assert.match(bloque, /if\s*\(this\.latchedContext === "REWARD" && this\.ctxLatch\.latched !== "REWARD"\)\s*this\.rescataRecompensaParcial\(\);/);
});

test("el recorte de página arranca bajo la cabecera y llega al borde inferior", async () => {
  const { makeInventoryFrame } = await import("./_helpers/inventory-frame.mjs");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
  const { VisionService } = await import("../deploy/js/services/scanner/vision.service.js");

  const W = 2560, H = 1440;
  const frame = makeInventoryFrame({
    width: W, height: H, gridX: 92, gridY: 500, cellW: 277, cellH: 296, cols: 6, rows: 3, badges: true,
  });
  const snapshot = new FakeCanvas(W, H);
  snapshot.getContext("2d").drawImage(frame, 0, 0);
  const calib = VisionService.detectGridAutoCalib(snapshot, W, H);
  assert.ok(calib, "el fixture debe dar rejilla: sin ella no se prueba nada");

  let recorte = null;
  S._frameZoneCache = null;
  S._invQueue = { isFull: false, enqueue: (src, sx, sy, sw, sh) => { recorte = { sx, sy, sw, sh }; return true; } };
  assert.equal(S.enqueueInventoryPage(snapshot, { width: W, height: H, scale: 1 }), true);
  S._invQueue = null;

  assert.equal(recorte.sy, Math.floor(H * 0.17), "la cabecera acaba a 0,17 del alto");
  assert.equal(recorte.sy + recorte.sh, H);
  assert.equal(recorte.sx, calib.gridZone.x);
  assert.equal(recorte.sw, calib.gridZone.w);
});

test("una rejilla anclada por color recorta su página a todo el ancho y no se queda cacheada", async () => {
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
  const { VisionService } = await import("../deploy/js/services/scanner/vision.service.js");
  const W = 1920, H = 1080; const snapshot = new FakeCanvas(W, H); const dims = { width: W, height: H, scale: 1 };
  const base = { gridZone: { x: 600, y: 300, w: 621, h: 666 }, cellW: 207, cellH: 222, cols: 3, rows: 3 };
  const detectAntes = VisionService.detectGridAutoCalib; const cabeceraAntes = S.lastHeaderText;
  S.lastHeaderText = "INVENTORY/SELL";
  const pasa = (calib) => { let llamadas = 0; const recortes = []; VisionService.detectGridAutoCalib = () => { llamadas++; return calib; }; S._frameZoneCache = null; S._invQueue = { isFull: false, enqueue: (src, sx, sy, sw, sh) => { recortes.push({ sx, sw }); return true; } }; S.enqueueInventoryPage(snapshot, dims); S.enqueueInventoryPage(snapshot, dims); return { llamadas, recortes }; };
  try {
    const color = pasa({ ...base, colorAnchored: true });
    assert.equal(color.llamadas, 2, "la zona anclada por color no se cachea: cada página vuelve a detectar");
    assert.equal(color.recortes[0].sx, 0); assert.equal(color.recortes[0].sw, W);
    const bordes = pasa({ ...base });
    assert.equal(bordes.llamadas, 1); assert.equal(bordes.recortes[1].sx, 600); assert.equal(bordes.recortes[1].sw, 621);
  } finally {
    VisionService.detectGridAutoCalib = detectAntes; S.lastHeaderText = cabeceraAntes; S._frameZoneCache = null; S._invQueue = null;
  }
});

test("el auto-scan mira solo la zona de recorte, y ahí le basta con que cambie el texto", async () => {
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
  const W = 800, H = 600;
  const zona = { x: 0, y: 0, w: 400, h: H };

  const frame = ({ texto = 40, fuera = 0 } = {}) => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        let v = x < zona.w ? (y % 37) * 6 : fuera;
        if (x < zona.w && y >= 200 && y < 240 && x >= texto && x < texto + 160) v = 230;
        data[i] = data[i + 1] = data[i + 2] = v;
        data[i + 3] = 255;
      }
    }
    return { videoWidth: W, videoHeight: H, width: W, height: H, data };
  };
  const muestraDe = (f) => {
    const ctx = new FakeCanvas(48, 108).getContext("2d");
    ctx.drawImage(f, zona.x, zona.y, zona.w, zona.h, 0, 0, 48, 108);
    const px = ctx.getImageData(0, 0, 48, 108).data;
    const m = new Uint8Array(48 * 108);
    for (let i = 0; i < m.length; i++) m[i] = px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114;
    return m;
  };

  const dims = { width: W, height: H, scale: 1 };
  const base = frame();
  const corre = async (f) => {
    globalThis.state = { ...globalThis.state, autoScanEnabled: true, scannerModsMode: false };
    S._frameZoneCache = { key: `${W}x${H}`, zone: zona };
    S._sampleRect = null;
    S.lastRowLums = null;
    S.sawScrollSinceScan = false;
    S.autoScrollStableTimer = null;
    await S.routeFrameAction("INVENTORY", base, dims);
    S.autoScrollMuestra = { rejilla: null, datos: muestraDe(base) };
    await S.routeFrameAction("INVENTORY", f, dims);
    const t = S.autoScrollStableTimer;
    S.autoScrollStableTimer = null;
    clearTimeout(t);
    return { programado: t !== null, movimiento: S.sawScrollSinceScan };
  };

  const fuera = await corre(frame({ fuera: 255 }));
  assert.equal(fuera.movimiento, false, "un cambio fuera del recorte no es movimiento de la página");
  assert.equal(fuera.programado, false, "y tampoco programa un escaneo nuevo");

  const reliquias = await corre(frame({ texto: 220 }));
  assert.equal(reliquias.programado, true, "cambiar solo el texto dentro de la zona SÍ es otra página");
});
test("la rejilla detectada en este frame no la tumba el filtro de fase", async () => {
  const { VisionService } = await import("../deploy/js/services/scanner/vision.service.js");
  const detect = VisionService.detectGridAutoCalib, build = VisionService.buildAutoGrid;
  const rejilla = { gridZone: { x: 0, y: 236, w: 1662, h: 888 }, cellW: 277, cellH: 296, cols: 6, rows: 3, auto: true };
  VisionService.detectGridAutoCalib = () => rejilla;
  VisionService.buildAutoGrid = () => ({ cellRects: [], cellW: 277, cellH: 296, cols: 6, rows: 3 });
  VisionService.ultimasBandas = [{ y0: 900, y1: 950, mass: 900 }];

  S._autoCalibCache = null;
  S.detectionLocked = false;
  await S.processInventoryGrid({ width: 1662, height: 1440, getContext: () => null }, 1662, 1440, 1);

  VisionService.detectGridAutoCalib = detect;
  VisionService.buildAutoGrid = build;
  assert.notEqual(S._autoCalibCache, null, "no debe saltarse la página: la rejilla es de este frame");
});

test("la rejilla heredada que no cae sobre los nombres sí se descarta", async () => {
  const { VisionService } = await import("../deploy/js/services/scanner/vision.service.js");
  const detect = VisionService.detectGridAutoCalib;
  VisionService.detectGridAutoCalib = () => null;
  VisionService.ultimasBandas = [{ y0: 460, y1: 508, mass: 9000 }, { y0: 756, y1: 804, mass: 9000 }];

  S._autoCalibCache = { key: "1662x1440", calib: { gridZone: { x: 0, y: 700, w: 1662, h: 888 }, cellW: 277, cellH: 296, cols: 6, rows: 3 } };
  S._frameZoneCache = { key: "1662x1440", zone: { x: 0, y: 0, w: 1662, h: 1440 } };
  S.detectionLocked = false;
  await S.processInventoryGrid({ width: 1662, height: 1440, getContext: () => null }, 1662, 1440, 1);

  VisionService.detectGridAutoCalib = detect;
  assert.equal(S._autoCalibCache, null, "la rejilla de otra página no vale para esta");
  assert.equal(S._frameZoneCache, null, "y el recorte que la produjo tampoco");
});

test("en el kiosko se captura la página con el auto-scan apagado", async () => {
  const W = 640, H = 360;
  const frame = (v) => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < data.length; i += 4) { data[i] = data[i + 1] = data[i + 2] = (i / 4 / W | 0) % 29 * 8 + v; data[i + 3] = 255; }
    return { videoWidth: W, videoHeight: H, width: W, height: H, data };
  };
  const video = frame(0);
  globalThis.document._registrar("live-video", video);
  globalThis.state = { ...globalThis.state, autoScanEnabled: false, scannerModsMode: false };
  let capturas = 0;
  S._invQueue = { isFull: false, enqueue: () => { capturas++; return true; } };
  S._frameZoneCache = { key: `${W}x${H}`, zone: { x: 0, y: 0, w: W, h: H } };
  S._sampleRect = null; S.lastRowLums = null; S.autoScrollMuestra = null; S.sawScrollSinceScan = false;
  S.autoScrollStableTimer = null; S.detectionLocked = false; S.isScanning = true;
  S.lastHeaderText = "CB INVENTORY/DUCAT KIOSK";

  const dims = { width: W, height: H, scale: 1 };
  await S.routeFrameAction("INVENTORY", video, dims);
  await S.routeFrameAction("INVENTORY", video, dims);
  assert.notEqual(S.autoScrollStableTimer, null, "la captura debe quedar programada");
  await new Promise((r) => setTimeout(r, 900));
  S._invQueue = null;
  assert.equal(capturas, 1, "y ejecutarse aunque el auto-scan esté apagado");

  S.lastHeaderText = "CB INVENTORY/SELL";
  S.autoScrollMuestra = null;
  S.fotosSinScroll = 3;
  await S.routeFrameAction("INVENTORY", video, dims);
  assert.equal(S.autoScrollStableTimer, null);
  assert.equal(S.fotosSinScroll, 0, "apagar el auto-scan devuelve los intentos");
  S.fotosSinScroll = 0;
});

test("sin contexto, las pasadas de rescate de cabecera se gastan como mucho cada 3 s", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
  const W = 640, H = 360;
  const frame = (v) => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < data.length; i += 4) { data[i] = (i / 4 % W * 3 + v) % 256; data[i + 1] = 40; data[i + 2] = 60; data[i + 3] = 255; }
    return { videoWidth: W, videoHeight: H, width: W, height: H, data };
  };
  let lecturas = 0;
  const workers = OCRRepository.workers, probe = SquadService.probe;
  OCRRepository.workers = [{ recognize: async () => { lecturas++; return { data: { text: "" } }; } }];
  SquadService.probe = async () => false;
  globalThis.state = { ...globalThis.state, autoScanEnabled: false, scannerModsMode: false };
  Object.assign(S, { isScanning: true, detectionLocked: false, lastHeaderText: null, lastHeaderOcrTime: 0, _ultimoRescate: 0, latchedContext: "UNKNOWN" });
  const lienzo = new FakeCanvas(16, 9);

  await S.processFrame(frame(0), lienzo);
  const primera = lecturas;
  assert.ok(primera >= 2, `la primera lectura sin contexto gasta los rescates (${primera})`);

  lecturas = 0; S.lastHeaderOcrTime = 0;
  await S.processFrame(frame(50), lienzo);
  assert.equal(lecturas, 1, "hasta que pasen 3 s solo se lee la cabecera una vez");

  lecturas = 0; S.lastHeaderOcrTime = 0; S._ultimoRescate = Date.now() - 3001;
  await S.processFrame(frame(100), lienzo);
  assert.equal(lecturas, primera, "pasados 3 s vuelven los rescates");

  OCRRepository.workers = workers; SquadService.probe = probe; S.isScanning = false;
});

test("con la cola de inventario leyendo el bucle sigue mirando la pantalla; sin cola, manda el candado", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
  const W = 640, H = 360;
  const video = { videoWidth: W, videoHeight: H, width: W, height: H, data: new Uint8ClampedArray(W * H * 4).fill(255) };
  const lienzo = new FakeCanvas(16, 9);
  const workers = OCRRepository.workers, ruta = S.routeFrameAction;
  let cabecera = "", rutas = 0;
  OCRRepository.workers = [{ recognize: async () => ({ data: { text: cabecera } }) }];
  S.routeFrameAction = async () => { rutas++; };

  const llega = async ({ latched, header, locked = true, cola = false }) => {
    cabecera = header; rutas = 0;
    Object.assign(S, {
      isScanning: true, detectionLocked: locked, latchedContext: latched, lastRivenContextTime: 0,
      lastHeaderText: null, lastHeaderOcrTime: 0, _ultimoRescate: Date.now(),
      ctxLatch: { latched, unknownCount: 0, pending: null, pendingCount: 0 },
      _invQueue: cola ? { isBusy: true, size: 1, release() {} } : null,
    });
    await S.processFrame(video, lienzo);
    return rutas === 1;
  };

  assert.equal(await llega({ latched: "REWARD", header: "VOID FISSURE/REWARDS", locked: false }), true, "control: sin candado el frame se enruta");
  assert.equal(await llega({ latched: "INVENTORY", header: "INVENTORY/SELL", cola: true }), true, "inventario con la cola leyendo: manda la cola, no el candado");
  assert.equal(await llega({ latched: "INVENTORY", header: "INVENTORY/SELL" }), false, "inventario sin cola: se lee en directo y el candado corta");
  assert.equal(await llega({ latched: "REWARD", header: "VOID FISSURE/REWARDS", cola: true }), true, "fuera del inventario, con la cola vaciándose, se sigue mirando la pantalla");
  assert.equal(await llega({ latched: "REWARD", header: "VOID FISSURE/REWARDS" }), false, "recompensas: el candado corta");
  assert.equal(await llega({ latched: "INVENTORY_MODS", header: "INVENTORY/MODS" }), false, "rivens: el candado corta");

  OCRRepository.workers = workers; S.routeFrameAction = ruta;
  Object.assign(S, { isScanning: false, detectionLocked: false, latchedContext: "UNKNOWN", _frameZoneCache: null, _invQueue: null });
});

test("la pantalla de reliquias sabe si es el menú de refinamiento o la de la fisura", async () => {
  const { RelicScreenService } = await import("../deploy/js/services/scanner/relic_screen.service.js");
  const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");
  const orig = { process: RelicScreenService.process, probe: SquadService.probe, cabecera: S.lastHeaderText };
  const menus = [];
  RelicScreenService.process = async (_v, _d, opts) => { menus.push(opts.menu); };
  SquadService.probe = async () => false;
  try {
    for (const cabecera of ["VOID RELICS/REFINEMENT", "VOID FISSURE/SELECT RELIC"]) {
      S.lastHeaderText = cabecera;
      await S.routeFrameAction("RELICS", {}, { width: 64, height: 36, scale: 1 });
    }
    assert.deepEqual(menus, [true, false]);
  } finally { RelicScreenService.process = orig.process; SquadService.probe = orig.probe; S.lastHeaderText = orig.cabecera; }
});

test("la pausa se sondea en cualquier contexto, y a ciegas solo en UNKNOWN y RELICS", async () => {
  const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");
  const orig = { probe: SquadService.probe, riven: S.processRivenCard };
  const sondeos = [];
  let rivens = 0;
  SquadService.probe = async (_v, opts) => { sondeos.push(opts.aCiegas); return true; };
  S.processRivenCard = async () => { rivens++; };
  try {
    S.lastRivenContextTime = Date.now();
    for (const ctx of ["INVENTORY_MODS", "UNKNOWN", "RELICS", "REWARD"]) await S.routeFrameAction(ctx, {}, { width: 64, height: 36, scale: 1 });
    assert.deepEqual(sondeos, [false, true, true, false]);
    assert.equal(rivens, 0, "con la pausa detectada no se leen cartas de riven");
    assert.equal(S.lastRivenContextTime, 0, "la pausa leída como MODS no deja abierta la gracia de rivens");
  } finally { SquadService.probe = orig.probe; S.processRivenCard = orig.riven; }
});

test("en el Trading Post se lee la mesa, y al salir se vacía el panel", async () => {
  const { TradeService } = await import("../deploy/js/services/scanner/trade.service.js");
  const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");
  const orig = { process: TradeService.process, onUpdate: TradeService.onUpdate, probe: SquadService.probe };
  const lecturas = [], avisos = [];
  TradeService.process = async (v) => { lecturas.push(v); };
  TradeService.onUpdate = (m) => avisos.push(m);
  SquadService.probe = async () => false;
  try {
    const video = { videoWidth: 64 };
    await S.routeFrameAction("TRADE", video, { width: 64, height: 36, scale: 1 });
    assert.deepEqual(lecturas, [video]);
    S.releaseFrames();
    assert.deepEqual(avisos, [null], "cambiar de pantalla vacía el panel del tradeo");
  } finally { Object.assign(TradeService, { process: orig.process, onUpdate: orig.onUpdate }); SquadService.probe = orig.probe; }
});

test("con el tour abierto (pausado) no se enruta nada", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
  const W = 64, H = 36;
  const video = { videoWidth: W, videoHeight: H, width: W, height: H, data: new Uint8ClampedArray(W * H * 4).fill(40) };
  const orig = { workers: OCRRepository.workers, ruta: S.routeFrameAction };
  let rutas = 0, lecturas = 0;
  OCRRepository.workers = [{ recognize: async () => { lecturas++; return { data: { text: "VOID FISSURE/REWARDS" } }; } }];
  S.routeFrameAction = async () => { rutas++; };
  try {
    Object.assign(S, { isScanning: true, pausado: true, detectionLocked: false, lastHeaderText: null, lastHeaderOcrTime: 0 });
    await S.processFrame(video, new FakeCanvas(16, 9));
    assert.equal(rutas + lecturas, 0);
  } finally {
    OCRRepository.workers = orig.workers; S.routeFrameAction = orig.ruta;
    Object.assign(S, { isScanning: false, pausado: false });
  }
});

test("con una página de inventario en OCR, pasar a reliquias no arranca la rejilla ni suelta el candado", async () => {
  const { RivenScannerHUD } = await import("../deploy/js/ui.components/rivens/ui_riven_scanner_hud.js");
  const { RelicScreenService } = await import("../deploy/js/services/scanner/relic_screen.service.js");
  const orig = { hud: globalThis.RivenScannerHUD, process: RelicScreenService.process };
  let lecturas = 0;
  globalThis.RivenScannerHUD = RivenScannerHUD;
  RelicScreenService.process = async () => { lecturas++; };
  try {
    S.detectionLocked = true;
    await S.routeFrameAction("RELICS", {}, { width: 64, height: 36, scale: 1 });
    assert.equal(lecturas, 0);
    assert.equal(S.detectionLocked, true);
  } finally {
    globalThis.RivenScannerHUD = orig.hud;
    RelicScreenService.process = orig.process;
    S.detectionLocked = false;
  }
});

test("con una página en OCR: ni kiosko, ni 'done' en el HUD, ni rejilla de reliquias", async () => {
  const { DucatKioskService } = await import("../deploy/js/services/scanner/ducat_kiosk.service.js");
  const { RelicScreenService } = await import("../deploy/js/services/scanner/relic_screen.service.js");
  const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");
  const { ScannerHUD } = await import("../deploy/js/ui.components/ui_scanner_hud.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
  const W = 640, H = 360;
  const data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < data.length; i += 4) { data[i] = data[i + 1] = data[i + 2] = (i / 4 / W | 0) % 29 * 8; data[i + 3] = 255; }
  const video = { videoWidth: W, videoHeight: H, width: W, height: H, data };
  const dims = { width: W, height: H, scale: 1 };
  const orig = { kiosko: DucatKioskService.process, reliquias: RelicScreenService.process, probe: SquadService.probe, hud: ScannerHUD.updateScrollStatus };
  const n = { kiosko: 0, reliquias: 0, estados: [] };
  DucatKioskService.process = async () => { n.kiosko++; };
  RelicScreenService.process = async () => { n.reliquias++; };
  SquadService.probe = async () => false;
  ScannerHUD.updateScrollStatus = (estado) => { n.estados.push(estado); };
  globalThis.state = { ...globalThis.state, autoScanEnabled: true, scannerModsMode: false };

  const inventario = async (locked) => {
    n.kiosko = 0; n.estados = [];
    Object.assign(S, {
      detectionLocked: locked, lastHeaderText: "CB INVENTORY/DUCAT KIOSK", _invQueue: { isFull: false },
      _frameZoneCache: { key: `${W}x${H}`, zone: { x: 0, y: 0, w: W, h: H } }, _sampleRect: null, lastRowLums: null, autoScrollStableTimer: null,
    });
    await S.routeFrameAction("INVENTORY", video, dims);
    const sCtx = new FakeCanvas(48, 108).getContext("2d");
    sCtx.drawImage(video, 0, 0, W, H, 0, 0, 48, 108);
    const px = sCtx.getImageData(0, 0, 48, 108).data;
    const vista = new Uint8Array(48 * 108);
    for (let i = 0; i < vista.length; i++) vista[i] = px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114;
    Object.assign(S, { autoScrollMuestra: { rejilla: null, datos: vista }, sawScrollSinceScan: false, fotosSinScroll: 0 });
    await S.routeFrameAction("INVENTORY", video, dims);
    await S.routeFrameAction("INVENTORY", video, dims);
    return { kiosko: n.kiosko, dones: n.estados.filter((e) => e === "done").length, scanning: n.estados.filter((e) => e === "scanning").length, captured: n.estados.filter((e) => e === "captured").length };
  };
  assert.deepEqual(await inventario(false), { kiosko: 3, dones: 2, scanning: 0, captured: 0 }, "control: sin candado se lee el kiosko y el HUD vuelve a 'done'");
  assert.deepEqual(await inventario(true), { kiosko: 0, dones: 0, scanning: 0, captured: 2 }, "con candado: ni kiosko ni 'done'; el HUD dice que está capturada");

  S.detectionLocked = false;
  await S.routeFrameAction("RELICS", video, dims);
  S.detectionLocked = true;
  await S.routeFrameAction("RELICS", video, dims);
  assert.equal(n.reliquias, 1, "reliquias solo se lee sin candado");

  Object.assign(DucatKioskService, { process: orig.kiosko });
  Object.assign(RelicScreenService, { process: orig.reliquias });
  Object.assign(SquadService, { probe: orig.probe });
  Object.assign(ScannerHUD, { updateScrollStatus: orig.hud });
  Object.assign(S, { detectionLocked: false, _invQueue: null, _frameZoneCache: null, autoScrollMuestra: null, sawScrollSinceScan: false, fotosSinScroll: 0, scrollDirectionAccumulator: 0 });
});

async function escaneaPagina({ motor, lote = {}, paddleListo = true, cambiaTrasLaPrimera = false, contexto = "INVENTORY", calib = {}, cols = 2, tabla = null, cacheAntes = null, tinta = false, detecta = true }) {
  const { VisionService } = await import("../deploy/js/services/scanner/vision.service.js");
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { PaddleRepository } = await import("../deploy/js/repositories/paddle.repository.js");
  const { ScannerHUD } = await import("../deploy/js/ui.components/ui_scanner_hud.js");
  const M = await import("../deploy/js/services/scanner/ocr_engine.service.js");
  const { state } = await import("../deploy/js/state.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");

  const orig = {
    detect: VisionService.detectGridAutoCalib, build: VisionService.buildAutoGrid, cands: VisionService.pageNameColorCandidates, crop: VisionService.cropThemeBinarized,
    workers: OCRRepository.workers, ensure: OCRRepository.ensureWorkers,
    warm: PaddleRepository.warmUp, service: PaddleRepository._service, fallo: PaddleRepository.ultimoFallo, lote: PaddleRepository.recognizeStripWords,
    scroll: ScannerHUD.updateScrollStatus, items: ScannerHUD.updateDetectedItems, open: ScannerHUD.isDebugOpen,
    relics: state.allRelicNames, tabla: S.tablaArcanos, onPaginaArcanos: S.onPaginaArcanos, recogWords: PaddleRepository.recognizeWords
  };
  const cellW = 277, cellH = 296;
  const W = Math.max(600, cols * cellW + 46), H = 400;
  VisionService.detectGridAutoCalib = () => detecta ? ({ gridZone: { x: 0, y: 0, w: W, h: H }, cellW, cellH, cols, rows: 1, auto: true, ...calib }) : null;
  VisionService.buildAutoGrid = () => ({ cellRects: Array.from({ length: cols }, (_, c) => ({ r: 0, c, sx: c * cellW, sy: 0 })), cellW, cellH, cols, rows: 1 });
  VisionService.pageNameColorCandidates = () => [[255, 255, 255]];
  state.allRelicNames = ["Lith C1", "Meso K3"];
  const worker = { llamadas: 0, recognize: async () => { worker.llamadas++; return { data: { words: [
    { text: "LITH", bbox: { x0: 0, x1: 30, y0: 0, y1: 20 }, confidence: 90 }, { text: "C1", bbox: { x0: 34, x1: 50, y0: 0, y1: 20 }, confidence: 90 }] } }; } };
  const pedidos = [];
  OCRRepository.workers = [worker];
  OCRRepository.ensureWorkers = async (n) => { pedidos.push(n); };
  PaddleRepository.warmUp = async () => ({});
  PaddleRepository._service = paddleListo ? {} : null;
  PaddleRepository.ultimoFallo = null;
  let lecturasAlLote = null;
  PaddleRepository.recognizeStripWords = async () => { lecturasAlLote = worker.llamadas; return new Map(Object.entries(lote)); };
  let porCelda = 0;
  PaddleRepository.recognizeWords = async () => { porCelda++; return null; };
  let mascaras = 0;
  if (tinta) VisionService.cropThemeBinarized = () => { mascaras++; return new FakeCanvas(40, 10); };
  ScannerHUD.updateScrollStatus = () => {}; ScannerHUD.updateDetectedItems = () => {}; ScannerHUD.isDebugOpen = () => false;
  M.aplicaMotor(motor);
  let arcanos = null;
  Object.assign(S, { _temaCache: { key: `${W}x${H}`, theme: { name: "Default", r: 227, g: 128, b: 20, actualR: 227, actualG: 128, actualB: 20 } },
    _nameColorCache: null, _gridReintentado: true, _autoCalibCache: cacheAntes, detectionLocked: false, lastHeaderText: "INVENTORY/SELL", latchedContext: contexto,
    tablaArcanos: tabla, onPaginaArcanos: (lista) => { arcanos = lista; } });
  const log = console.log;
  if (cambiaTrasLaPrimera) console.log = (m, ...r) => { if (String(m).startsWith("[INV] celda 1/")) S.latchedContext = "REWARD"; log(m, ...r); };
  try {
    const snapshot = new FakeCanvas(W, H);
    await S.processInventoryGrid(snapshot, W, H, 1);
    return { lecturas: worker.llamadas, lecturasAlLote, pedidos, color: S._nameColorCache?.color ?? null, log: [...S.lastRawOcrLog], porCelda, arcanos, cacheTras: S._autoCalibCache, mascaras };
  } finally {
    Object.assign(VisionService, { detectGridAutoCalib: orig.detect, buildAutoGrid: orig.build, pageNameColorCandidates: orig.cands, cropThemeBinarized: orig.crop });
    Object.assign(OCRRepository, { workers: orig.workers, ensureWorkers: orig.ensure });
    Object.assign(PaddleRepository, { warmUp: orig.warm, _service: orig.service, ultimoFallo: orig.fallo, recognizeStripWords: orig.lote, recognizeWords: orig.recogWords });
    Object.assign(ScannerHUD, { updateScrollStatus: orig.scroll, updateDetectedItems: orig.items, isDebugOpen: orig.open });
    Object.assign(S, { tablaArcanos: orig.tabla, onPaginaArcanos: orig.onPaginaArcanos });
    state.allRelicNames = orig.relics;
    M.aplicaMotor(M.MOTOR_CLASICO);
    S.detectionLocked = false;
    console.log = log;
  }
}

test("si cambia la pantalla a mitad de página, la página que se está leyendo se termina entera", async () => {
  const M = await import("../deploy/js/services/scanner/ocr_engine.service.js");
  const celdas = (r) => r.log.filter((l) => /^\[r0c\d\]/.test(l)).length;
  const lote = { r0c0: ["LITH", "C1"], r0c1: ["MESO", "K3"] };
  assert.equal(celdas(await escaneaPagina({ motor: M.MOTOR_PRECISO, lote })), 2, "control: la página entera");
  assert.equal(celdas(await escaneaPagina({ motor: M.MOTOR_PRECISO, lote, cambiaTrasLaPrimera: true })), 2);
});

test("con el lote del preciso leyendo todas las celdas no se gasta Tesseract en elegir el color", async () => {
  const M = await import("../deploy/js/services/scanner/ocr_engine.service.js");
  const r = await escaneaPagina({ motor: M.MOTOR_PRECISO, lote: { r0c0: ["LITH", "C1"], r0c1: ["MESO", "K3"] } });
  assert.equal(r.lecturas, 0, "ninguna lectura de Tesseract");
  assert.equal(r.color, null);
  assert.ok(!r.log.some((l) => l.startsWith("[NAME-COLOR]")), "sin color no hay línea [NAME-COLOR]");
});
test("la fase corregida por las ✓ se queda en la rejilla cacheada, que es la que firma la página", async () => {
  const M = await import("../deploy/js/services/scanner/ocr_engine.service.js");
  const { VisionService } = await import("../deploy/js/services/scanner/vision.service.js");
  const orig = VisionService.anclaPorChecks;
  VisionService.anclaPorChecks = () => ({ gridX: 0, gridY: 61, n: 6, marcas: 6 });
  try {
    const r = await escaneaPagina({ motor: M.MOTOR_PRECISO, lote: { r0c0: ["LITH", "C1"], r0c1: ["MESO", "K3"] } });
    assert.equal(r.cacheTras.calib.gridY, 61);
    assert.equal(r.cacheTras.calib.gridX, 0);
  } finally {
    VisionService.anclaPorChecks = orig;
    S._autoCalibCache = null;
  }
});

test("la fase de las ✓ sobre una rejilla heredada no se escribe en la rejilla de la página anterior", async () => {
  const M = await import("../deploy/js/services/scanner/ocr_engine.service.js");
  const { VisionService } = await import("../deploy/js/services/scanner/vision.service.js");
  const orig = { ancla: VisionService.anclaPorChecks, bandas: VisionService.ultimasBandas };
  VisionService.anclaPorChecks = () => ({ gridX: 0, gridY: 61, n: 6, marcas: 6 });
  VisionService.ultimasBandas = null;
  const heredada = { gridZone: { x: 0, y: 0, w: 600, h: 400 }, gridX: 0, gridY: 0, cellW: 277, cellH: 296, cols: 2, rows: 1, auto: true };
  try {
    const r = await escaneaPagina({ motor: M.MOTOR_PRECISO, lote: { r0c0: ["LITH", "C1"], r0c1: ["MESO", "K3"] }, detecta: false, cacheAntes: { key: "600x400", calib: heredada } });
    assert.equal(r.cacheTras.calib === heredada, true);
    assert.equal(heredada.gridY, 0);
    assert.equal(r.log.filter((l) => /^\[r0c\d\]/.test(l)).length, 2, "la página se lee con la fase corregida");
  } finally {
    VisionService.anclaPorChecks = orig.ancla;
    VisionService.ultimasBandas = orig.bandas;
    S._autoCalibCache = null;
  }
});


test("el primer respaldo elige el color, y nunca antes del lote", async () => {
  const M = await import("../deploy/js/services/scanner/ocr_engine.service.js");
  const r = await escaneaPagina({ motor: M.MOTOR_PRECISO, lote: { r0c0: ["LITH", "C1"], r0c1: ["ZZZZ", "QQQQ"] } });
  assert.equal(r.lecturasAlLote, 0, "el lote sale antes de gastar Tesseract");
  assert.deepEqual(r.color, [255, 255, 255]);
  assert.ok(r.log.includes("[NAME-COLOR] rgb(255,255,255)"));
});

test("con el clásico el color se elige antes de la primera celda: la máscara lo necesita", async () => {
  const M = await import("../deploy/js/services/scanner/ocr_engine.service.js");
  const r = await escaneaPagina({ motor: M.MOTOR_CLASICO });
  const color = r.log.findIndex((l) => l === "[NAME-COLOR] rgb(255,255,255)");
  const celda = r.log.findIndex((l) => /^\[r0c\d\]/.test(l));
  assert.ok(color >= 0, "se eligió");
  assert.ok(celda < 0 || color < celda, "antes de cualquier celda");
});

test("la página que espera al preciso no crea el pool de Tesseract; con el clásico sí", async () => {
  const M = await import("../deploy/js/services/scanner/ocr_engine.service.js");
  const esperando = await escaneaPagina({ motor: M.MOTOR_PRECISO, paddleListo: false, lote: { r0c0: ["LITH", "C1"], r0c1: ["MESO", "K3"] } });
  assert.deepEqual(esperando.pedidos, []);
  const clasico = await escaneaPagina({ motor: M.MOTOR_CLASICO });
  assert.deepEqual(clasico.pedidos, [2]);
});

test("en modo preciso el pool de Tesseract solo se crea si el preciso está caído", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { PaddleRepository } = await import("../deploy/js/repositories/paddle.repository.js");
  const { DucatKioskService } = await import("../deploy/js/services/scanner/ducat_kiosk.service.js");
  const M = await import("../deploy/js/services/scanner/ocr_engine.service.js");
  const W = 640, H = 360;
  const data = new Uint8ClampedArray(W * H * 4).fill(40);
  const video = { videoWidth: W, videoHeight: H, width: W, height: H, data };
  const orig = { ensure: OCRRepository.ensureWorkers, service: PaddleRepository._service, fallo: PaddleRepository.ultimoFallo, kiosko: DucatKioskService.process, warm: PaddleRepository.warmUp };
  const pedidos = [];
  OCRRepository.ensureWorkers = async (n) => { pedidos.push(n); };
  PaddleRepository.warmUp = async () => ({});
  DucatKioskService.process = async () => {};
  globalThis.state = { ...globalThis.state, autoScanEnabled: true, scannerModsMode: false };
  Object.assign(S, { lastHeaderText: "INVENTORY/SELL", _frameZoneCache: null, lastRowLums: null, autoScrollMuestra: null, detectionLocked: false, autoScrollStableTimer: null });
  const dims = { width: W, height: H, scale: 1 };
  try {
    M.aplicaMotor(M.MOTOR_PRECISO);
    PaddleRepository._service = null; PaddleRepository.ultimoFallo = null;
    await S.routeFrameAction("INVENTORY", video, dims);
    assert.deepEqual(pedidos, [], "cargando: la página va a esperarlo");
    PaddleRepository._service = {};
    await S.routeFrameAction("INVENTORY", video, dims);
    assert.deepEqual(pedidos, [], "listo");
    PaddleRepository.ultimoFallo = new Error("CDN");
    await S.routeFrameAction("INVENTORY", video, dims);
    assert.deepEqual(pedidos, [2], "caído: lee Tesseract");
    M.aplicaMotor(M.MOTOR_CLASICO); PaddleRepository.ultimoFallo = null;
    await S.routeFrameAction("INVENTORY", video, dims);
    assert.deepEqual(pedidos, [2, 2]);
  } finally {
    if (S.autoScrollStableTimer) { clearTimeout(S.autoScrollStableTimer); S.autoScrollStableTimer = null; }
    Object.assign(OCRRepository, { ensureWorkers: orig.ensure });
    Object.assign(PaddleRepository, { _service: orig.service, ultimoFallo: orig.fallo, warmUp: orig.warm });
    DucatKioskService.process = orig.kiosko;
    M.aplicaMotor(M.MOTOR_CLASICO);
  }
});

test("el timeout de foto usa this.ESPERA_FOTO_MS de 350ms y tiene rama 'captured'", () => {
  assert.equal(S.ESPERA_FOTO_MS, 350);
  assert.match(SRC, /ScannerHUD\.updateScrollStatus\(!hasPageChanged \? "captured" : "scanning"\)/);
});

async function cabeceraConRotulo({ invertido = false, filaCambiada = false } = {}) {
  const W = 640, H = 360;
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    let v = 30;
    if (x >= 60 && x < 288 && y >= 13 && y < 31) v = ((x >> 3) & 1) ^ (invertido ? 1 : 0) ? 220 : 30;
    if (filaCambiada && y >= 35 && y < 43) v = 200;
    data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
  }
  return { videoWidth: W, videoHeight: H, width: W, height: H, data };
}

async function lecturasDeCabecera({ haceMs, frame2, ctxLatch }) {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { regionLuma } = await import("../deploy/js/utils/vision/frame_hash.js");
  const { FRANJA_TITULO_VIDEO, INITIAL_LATCH } = await import("../deploy/js/utils/vision/context_latch.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
  let lecturas = 0;
  const orig = { workers: OCRRepository.workers, ruta: S.routeFrameAction };
  const { VisionService } = await import("../deploy/js/services/scanner/vision.service.js");
  OCRRepository.workers = [{ recognize: async (img) => { if (img !== VisionService.lienzo("categoria")) lecturas++; return { data: { text: "INVENTORY/SELL" } }; } }];
  S.routeFrameAction = async () => {};
  const lienzo = new FakeCanvas(16, 9);
  const base = await cabeceraConRotulo();
  Object.assign(S, { isScanning: true, detectionLocked: false, lastHeaderText: "INVENTORY/SELL", lastHeaderOcrTime: Date.now() - haceMs,
    lastHeaderHash: regionLuma(base, FRANJA_TITULO_VIDEO), _headerEstable: 0, _headerCtxPrevio: "INVENTORY", latchedContext: "INVENTORY",
    ctxLatch: ctxLatch || { ...INITIAL_LATCH, latched: "INVENTORY" } });
  try {
    await S.processFrame(frame2, lienzo);
    return lecturas;
  } finally {
    OCRRepository.workers = orig.workers; S.routeFrameAction = orig.ruta; S.isScanning = false;
  }
}

test("con el rótulo quieto la cabecera vale 10 s aunque el resto del recorte cambie", async () => {
  const lecturas = await lecturasDeCabecera({ haceMs: 5000, frame2: await cabeceraConRotulo({ filaCambiada: true }) });
  assert.equal(lecturas, 0);
});

test("con ctxLatch pendiente o soltando no se usa la caché de cabecera; estable sí", async () => {
  const { INITIAL_LATCH } = await import("../deploy/js/utils/vision/context_latch.js");
  const quieto = await cabeceraConRotulo({ filaCambiada: true });
  assert.equal(await lecturasDeCabecera({ haceMs: 5000, frame2: quieto, ctxLatch: { ...INITIAL_LATCH, latched: "INVENTORY" } }), 0);
  FirmasTitulo._clave = null;
  FirmasTitulo._catalogo = null;
  assert.equal(await lecturasDeCabecera({ haceMs: 5000, frame2: quieto, ctxLatch: { ...INITIAL_LATCH, latched: "INVENTORY", pending: "REWARD", pendingCount: 1 } }), 1);
  FirmasTitulo._clave = null;
  FirmasTitulo._catalogo = null;
  assert.equal(await lecturasDeCabecera({ haceMs: 5000, frame2: quieto, ctxLatch: { ...INITIAL_LATCH, latched: "INVENTORY", unknownCount: 1 } }), 1);
});

test("si cambia el rótulo se relee aunque no hayan pasado 2,5 s", async () => {
  const lecturas = await lecturasDeCabecera({ haceMs: 1500, frame2: await cabeceraConRotulo({ invertido: true }) });
  assert.equal(lecturas, 1);
});

test("la franja del rótulo del tick sale de createImageBitmap, igual que la muestra del sensor", async (t) => {
  const fuentes = [];
  globalThis.createImageBitmap = async (fuente, ...resto) => {
    fuentes.push(fuente);
    const { resizeWidth: width, resizeHeight: height } = resto.at(-1);
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    return { width, height, data, close() {} };
  };
  t.after(() => { delete globalThis.createImageBitmap; });
  const frame2 = await cabeceraConRotulo({ invertido: true });
  const lecturas = await lecturasDeCabecera({ haceMs: 1500, frame2 });
  assert.equal(lecturas, 1);
  assert.ok(fuentes.includes(frame2));
  assert.equal(S.lastHeaderHash.length, 64 * 8);
  assert.ok(S.lastHeaderHash.every((l) => l === 255), "la base guardada es la del mapa de bits");
});

test("una página nueva se escanea aunque el scroll parezca hacia arriba, y el HUD no se queda en 'estabilizando'", async () => {
  const { DucatKioskService } = await import("../deploy/js/services/scanner/ducat_kiosk.service.js");
  const { ScannerHUD } = await import("../deploy/js/ui.components/ui_scanner_hud.js");
  const W = 640, H = 360;
  const frame = (fase) => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; const v = ((y + fase) % 40) < 8 ? 200 : 30; data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255; }
    return { videoWidth: W, videoHeight: H, width: W, height: H, data };
  };
  const estados = [];
  const orig = { hud: ScannerHUD.updateScrollStatus, kiosko: DucatKioskService.process };
  ScannerHUD.updateScrollStatus = (e) => estados.push(e);
  DucatKioskService.process = async () => {};
  globalThis.state = { ...globalThis.state, autoScanEnabled: true, scannerModsMode: false };
  let capturas = 0;
  S._invQueue = { isFull: false, enqueue: () => { capturas++; return true; } };
  S._frameZoneCache = { key: `${W}x${H}`, zone: { x: 0, y: 0, w: W, h: H } };
  Object.assign(S, { _sampleRect: null, lastRowLums: null, autoScrollMuestra: null, sawScrollSinceScan: false, fotosSinScroll: 0, autoScrollStableTimer: null, detectionLocked: true, isScanning: true, lastHeaderText: "INVENTORY/SELL" });
  const dims = { width: W, height: H, scale: 1 };
  try {
    globalThis.document._registrar("live-video", frame(20));
    await S.routeFrameAction("INVENTORY", frame(0), dims);
    await S.routeFrameAction("INVENTORY", frame(0), dims);
    await new Promise((r) => setTimeout(r, 900));
    assert.equal(capturas, 1);
    // 20 px shift: in the 108-row sample the periodic pattern aliases to negative dy
    await S.routeFrameAction("INVENTORY", frame(20), dims);
    await S.routeFrameAction("INVENTORY", frame(20), dims);
    await new Promise((r) => setTimeout(r, 900));
    assert.equal(capturas, 2, "la página nueva se captura");
    await S.routeFrameAction("INVENTORY", frame(20), dims);
    assert.equal(estados.at(-1), "captured", "con una página en OCR y esta encolada, el HUD dice que está capturada");
  } finally {
    if (S.autoScrollStableTimer) { clearTimeout(S.autoScrollStableTimer); S.autoScrollStableTimer = null; }
    S._invQueue = null; S.detectionLocked = false; S.isScanning = false;
    ScannerHUD.updateScrollStatus = orig.hud; DucatKioskService.process = orig.kiosko;
  }
});

test("una página quieta cuya firma nunca casa se recaptura como mucho tres veces hasta el siguiente scroll", async () => {
  const { DucatKioskService } = await import("../deploy/js/services/scanner/ducat_kiosk.service.js");
  const { ScannerHUD } = await import("../deploy/js/ui.components/ui_scanner_hud.js");
  const W = 640, H = 360;
  const frame = (fase, parche) => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; const v = parche && x < 40 && y >= 120 && y < 240 ? 255 : ((y + fase) % 40) < 8 ? 200 : 30; data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255; }
    return { videoWidth: W, videoHeight: H, width: W, height: H, data };
  };
  const orig = { hud: ScannerHUD.updateScrollStatus, kiosko: DucatKioskService.process };
  ScannerHUD.updateScrollStatus = () => {};
  DucatKioskService.process = async () => {};
  globalThis.state = { ...globalThis.state, autoScanEnabled: true, scannerModsMode: false };
  let capturas = 0;
  S._invQueue = { isFull: false, enqueue: () => { capturas++; return true; } };
  S._frameZoneCache = { key: `${W}x${H}`, zone: { x: 0, y: 0, w: W, h: H } };
  Object.assign(S, { _sampleRect: null, lastRowLums: null, autoScrollMuestra: null, sawScrollSinceScan: false, fotosSinScroll: 0, autoScrollStableTimer: null, detectionLocked: false, isScanning: true, lastHeaderText: "INVENTORY/SELL" });
  const dims = { width: W, height: H, scale: 1 };
  try {
    globalThis.document._registrar("live-video", frame(0, false));
    await S.routeFrameAction("INVENTORY", frame(0, false), dims);
    for (let i = 0; i < 6; i++) {
      await S.routeFrameAction("INVENTORY", frame(0, i % 2 === 0), dims);
      await new Promise((r) => setTimeout(r, 450));
    }
    assert.equal(capturas, 3, "sin scroll, la página quieta deja de recapturarse");
    globalThis.document._registrar("live-video", frame(20, false));
    await S.routeFrameAction("INVENTORY", frame(20, false), dims);
    await S.routeFrameAction("INVENTORY", frame(20, false), dims);
    await new Promise((r) => setTimeout(r, 450));
    assert.equal(capturas, 4, "tras un scroll de verdad se vuelve a capturar");
  } finally {
    if (S.autoScrollStableTimer) { clearTimeout(S.autoScrollStableTimer); S.autoScrollStableTimer = null; }
    S._invQueue = null; S.detectionLocked = false; S.isScanning = false;
    ScannerHUD.updateScrollStatus = orig.hud; DucatKioskService.process = orig.kiosko;
    S.fotosSinScroll = 0; S.autoScrollMuestra = null; S._frameZoneCache = null;
  }
});

test("una foto que no cabe en la cola no gasta ninguno de los tres intentos", async () => {
  const { DucatKioskService } = await import("../deploy/js/services/scanner/ducat_kiosk.service.js");
  const { ScannerHUD } = await import("../deploy/js/ui.components/ui_scanner_hud.js");
  const W = 640, H = 360;
  const frame = (fase, parche) => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; const v = parche && x < 40 && y >= 120 && y < 240 ? 255 : ((y + fase) % 40) < 8 ? 200 : 30; data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255; }
    return { videoWidth: W, videoHeight: H, width: W, height: H, data };
  };
  const orig = { hud: ScannerHUD.updateScrollStatus, kiosko: DucatKioskService.process };
  ScannerHUD.updateScrollStatus = () => {};
  DucatKioskService.process = async () => {};
  globalThis.state = { ...globalThis.state, autoScanEnabled: true, scannerModsMode: false };
  let capturas = 0, rechazos = 3;
  S._invQueue = { isFull: false, enqueue: () => { if (rechazos > 0) { rechazos--; return false; } capturas++; return true; } };
  S._frameZoneCache = { key: `${W}x${H}`, zone: { x: 0, y: 0, w: W, h: H } };
  Object.assign(S, { _sampleRect: null, lastRowLums: null, autoScrollMuestra: null, sawScrollSinceScan: false, fotosSinScroll: 0, autoScrollStableTimer: null, detectionLocked: false, isScanning: true, lastHeaderText: "INVENTORY/SELL" });
  const dims = { width: W, height: H, scale: 1 };
  try {
    globalThis.document._registrar("live-video", frame(0, false));
    await S.routeFrameAction("INVENTORY", frame(0, false), dims);
    for (let i = 0; i < 7; i++) {
      await S.routeFrameAction("INVENTORY", frame(0, i % 2 === 0), dims);
      await new Promise((r) => setTimeout(r, 450));
    }
    assert.equal(rechazos, 0);
    assert.equal(capturas, 3, "los rechazos de la cola no cuentan, y el tope sigue en tres");
  } finally {
    if (S.autoScrollStableTimer) { clearTimeout(S.autoScrollStableTimer); S.autoScrollStableTimer = null; }
    S._invQueue = null; S.detectionLocked = false; S.isScanning = false;
    ScannerHUD.updateScrollStatus = orig.hud; DucatKioskService.process = orig.kiosko;
    S.fotosSinScroll = 0; S.autoScrollMuestra = null; S._frameZoneCache = null;
  }
});


test("en arcanos, la página ya capturada no se vuelve a encolar aunque la foto saliera de un frame aún asentándose", async () => {
  const { DucatKioskService } = await import("../deploy/js/services/scanner/ducat_kiosk.service.js");
  const { ScannerHUD } = await import("../deploy/js/ui.components/ui_scanner_hud.js");
  const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");
  const { decodePng } = await import("./_helpers/png.mjs");
  const img = decodePng(readFileSync(new URL("./_fixtures/inventory_arcanes_1920x1080.png", import.meta.url)));
  const W = img.width, H = img.height;
  const lienzo = (cambia) => {
    const data = new Uint8ClampedArray(img.data);
    cambia?.(data);
    return { videoWidth: W, videoHeight: H, width: W, height: H, data };
  };
  const quieta = lienzo();
  const asentando = lienzo((d) => { for (let y = 340; y < 366; y++) for (let x = 300; x < 360; x++) { const i = (y * W + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; } });
  const origHUD = ScannerHUD.updateScrollStatus;
  const origKiosk = DucatKioskService.process;
  const origProbe = SquadService.probe;
  ScannerHUD.updateScrollStatus = () => {};
  DucatKioskService.process = async () => {};
  SquadService.probe = async () => false;
  globalThis.state = { ...globalThis.state, autoScanEnabled: true, scannerModsMode: false };
  let capturas = 0; S._invQueue = { isFull: false, enqueue: () => { capturas++; return true; } };
  S._frameZoneCache = { key: `${W}x${H}`, zone: { x: 0, y: 0, w: W, h: H } };
  S._autoCalibCache = { key: "arcanos-test", calib: { gridX: 70, gridY: 182, cellW: 207, cellH: 222, cols: 6, rows: 4 } };
  Object.assign(S, { _sampleRect: null, lastRowLums: null, autoScrollMuestra: null, sawScrollSinceScan: true, fotosSinScroll: 0, autoScrollStableTimer: null, detectionLocked: true, isScanning: true, lastHeaderText: "INVENTORY/SELL" });
  const dims = { width: W, height: H, scale: 1 };
  try {
    globalThis.document._registrar("live-video", quieta);
    await S.routeFrameAction("INVENTORY_ARCANES", asentando, dims);
    await S.routeFrameAction("INVENTORY_ARCANES", asentando, dims);
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(capturas, 1);
    await S.routeFrameAction("INVENTORY_ARCANES", quieta, dims);
    await S.routeFrameAction("INVENTORY_ARCANES", quieta, dims);
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(capturas, 1, "la foto encolada ya es la página quieta: no se relee");
    const otra = lienzo((d) => d.copyWithin(0, 60 * W * 4));
    globalThis.document._registrar("live-video", otra);
    S.sawScrollSinceScan = false;
    await S.routeFrameAction("INVENTORY_ARCANES", otra, dims);
    await S.routeFrameAction("INVENTORY_ARCANES", otra, dims);
    await S.routeFrameAction("INVENTORY_ARCANES", otra, dims);
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(capturas, 2, "otra página sí se captura");
  } finally {
    if (S.autoScrollStableTimer) { clearTimeout(S.autoScrollStableTimer); S.autoScrollStableTimer = null; }
    ScannerHUD.updateScrollStatus = origHUD; DucatKioskService.process = origKiosk; SquadService.probe = origProbe;
    S._invQueue = null; S._autoCalibCache = null; S._frameZoneCache = null; S.autoScrollMuestra = null; S.detectionLocked = false; S.isScanning = false; S.sawScrollSinceScan = false;
  }
});

test("en arcanos, si un aviso tapa celdas hasta agotar tres intentos y luego se va, se vuelve a capturar al asentarse", async () => {
  const { DucatKioskService } = await import("../deploy/js/services/scanner/ducat_kiosk.service.js");
  const { ScannerHUD } = await import("../deploy/js/ui.components/ui_scanner_hud.js");
  const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");
  const { decodePng } = await import("./_helpers/png.mjs");
  const img = decodePng(readFileSync(new URL("./_fixtures/inventory_arcanes_1920x1080.png", import.meta.url)));
  const W = img.width, H = img.height;
  const lienzo = (cambia) => {
    const data = new Uint8ClampedArray(img.data);
    cambia?.(data);
    return { videoWidth: W, videoHeight: H, width: W, height: H, data };
  };
  const patch = (k) => lienzo((d) => {
    for (let y = 840; y < 1040; y++) {
      for (let x = 690; x < 1310; x++) {
        const i = (y * W + x) * 4;
        const v = Math.floor((x - 690) / 100) === k ? 120 : 10;
        d[i] = d[i + 1] = d[i + 2] = v;
      }
    }
  });
  const quieta = lienzo();
  const origHUD = ScannerHUD.updateScrollStatus;
  const origKiosk = DucatKioskService.process;
  const origProbe = SquadService.probe;
  ScannerHUD.updateScrollStatus = () => {};
  DucatKioskService.process = async () => {};
  SquadService.probe = async () => false;
  globalThis.state = { ...globalThis.state, autoScanEnabled: true, scannerModsMode: false };
  let capturas = 0; S._invQueue = { isFull: false, enqueue: () => { capturas++; return true; } };
  S._frameZoneCache = { key: `${W}x${H}`, zone: { x: 0, y: 0, w: W, h: H } };
  S._autoCalibCache = { key: "arcanos-loid", calib: { gridX: 70, gridY: 182, cellW: 207, cellH: 222, cols: 6, rows: 4 } };
  Object.assign(S, { _sampleRect: null, lastRowLums: null, autoScrollMuestra: null, _firmaTope: null, _pendienteTope: null, sawScrollSinceScan: true, fotosSinScroll: 0, autoScrollStableTimer: null, detectionLocked: true, isScanning: true, lastHeaderText: "ARCANE DISSOLUTION", latchedContext: "ARCANE_DISSOLUTION", _arcanoT: 0 });
  const dims = { width: W, height: H, scale: 1 };
  try {
    const f0 = patch(0);
    globalThis.document._registrar("live-video", f0);
    await S.routeFrameAction("ARCANE_DISSOLUTION", f0, dims);
    for (let k = 1; k <= 3; k++) {
      const f = patch(k);
      globalThis.document._registrar("live-video", f);
      await S.routeFrameAction("ARCANE_DISSOLUTION", f, dims);
      await new Promise((r) => setTimeout(r, 500));
    }
    assert.equal(capturas, 3);
    assert.equal(S.fotosSinScroll, 3);
    const f4 = patch(4);
    globalThis.document._registrar("live-video", f4);
    await S.routeFrameAction("ARCANE_DISSOLUTION", f4, dims);
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(capturas, 3);
    globalThis.document._registrar("live-video", quieta);
    await S.routeFrameAction("ARCANE_DISSOLUTION", quieta, dims);
    await S.routeFrameAction("ARCANE_DISSOLUTION", quieta, dims);
    assert.equal(S.sawScrollSinceScan, false);
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(capturas, 4);
    await S.routeFrameAction("ARCANE_DISSOLUTION", quieta, dims);
    await S.routeFrameAction("ARCANE_DISSOLUTION", quieta, dims);
    assert.equal(S.sawScrollSinceScan, false);
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(capturas, 4);
  } finally {
    if (S.autoScrollStableTimer) { clearTimeout(S.autoScrollStableTimer); S.autoScrollStableTimer = null; }
    ScannerHUD.updateScrollStatus = origHUD; DucatKioskService.process = origKiosk; SquadService.probe = origProbe;
    S._invQueue = null; S._autoCalibCache = null; S._frameZoneCache = null; S.autoScrollMuestra = null;
    S._firmaTope = null; S._pendienteTope = null; S.fotosSinScroll = 0; S.detectionLocked = false; S.isScanning = false; S.sawScrollSinceScan = false;
  }
});

test("con la pantalla parada y sin contexto, los rescates de cabecera no esperan a los 3 s", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
  const W = 640, H = 360;
  const data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < data.length; i += 4) { data[i] = (i / 4 % W * 3) % 256; data[i + 1] = 40; data[i + 2] = 60; data[i + 3] = 255; }
  const quieta = { videoWidth: W, videoHeight: H, width: W, height: H, data };
  let lecturas = 0;
  const orig = { workers: OCRRepository.workers, probe: SquadService.probe };
  OCRRepository.workers = [{ recognize: async () => { lecturas++; return { data: { text: "" } }; } }];
  SquadService.probe = async () => false;
  globalThis.state = { ...globalThis.state, autoScanEnabled: false, scannerModsMode: false };
  Object.assign(S, { isScanning: true, detectionLocked: false, lastHeaderText: null, lastHeaderOcrTime: 0, _ultimoRescate: Date.now(), latchedContext: "UNKNOWN", _franjaTickAnterior: null });
  const lienzo = new FakeCanvas(16, 9);
  try {
    await S.processFrame(quieta, lienzo);
    lecturas = 0; S.lastHeaderOcrTime = 0; S._ultimoRescate = Date.now();
    await S.processFrame(quieta, lienzo);
    assert.ok(lecturas >= 2, `con la pantalla parada se rescata aunque el último rescate fuera hace 0 s (${lecturas})`);
  } finally { OCRRepository.workers = orig.workers; SquadService.probe = orig.probe; S.isScanning = false; }
});

test("un UNKNOWN cacheado caduca a los 3 s, no a los 10", async () => {
  const lecturas = await (async () => {
    const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
    const { regionLuma } = await import("../deploy/js/utils/vision/frame_hash.js");
    const { FRANJA_TITULO_VIDEO } = await import("../deploy/js/utils/vision/context_latch.js");
    const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
    let n = 0;
    const orig = { workers: OCRRepository.workers, ruta: S.routeFrameAction };
    OCRRepository.workers = [{ recognize: async () => { n++; return { data: { text: "" } }; } }];
    S.routeFrameAction = async () => {};
    const lienzo = new FakeCanvas(16, 9);
    const frame = await cabeceraConRotulo(), base = frame;
    Object.assign(S, { isScanning: true, detectionLocked: false, lastHeaderText: "", lastHeaderOcrTime: Date.now() - 5000,
      lastHeaderHash: regionLuma(base, FRANJA_TITULO_VIDEO), _headerEstable: 0, _headerCtxPrevio: "UNKNOWN", latchedContext: "UNKNOWN", _ultimoRescate: Date.now() });
    try { await S.processFrame(frame, lienzo); return n; } finally { OCRRepository.workers = orig.workers; S.routeFrameAction = orig.ruta; S.isScanning = false; }
  })();
  assert.ok(lecturas >= 1, "a los 5 s sin contexto se relee");
});

test("el fin de misión se lee aunque el fondo se mueva: solo cuenta el panel de recompensas", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const W = 640, H = 360;
  const frame = (semilla) => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const v = x < W * 0.45 ? ((x * 3 + y * 5 + semilla * 37) % 251) : ((x + y) % 40 < 20 ? 220 : 30);
      data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
    }
    return { videoWidth: W, videoHeight: H, width: W, height: H, data };
  };
  const orig = { workers: OCRRepository.workers };
  OCRRepository.workers = [{ recognize: async () => ({ data: { text: "" } }) }];
  const dims = { width: W, height: H, scale: 1 };
  Object.assign(S, { _mcStableHash: null, _mcGrid: null, _mcFrameCvs: null });
  try {
    const logs = [];
    const log = console.log; console.log = (...a) => { logs.push(a.join(" ")); };
    try {
      await S.processMissionComplete(frame(1), dims);
      await S.processMissionComplete(frame(2), dims);
      await S.processMissionComplete(frame(3), dims);
    } finally { console.log = log; }
    assert.ok(logs.some((l) => l.startsWith("[MC]")), `con el panel quieto se pasa a detectar la rejilla (logs: ${logs.length})`);
  } finally { OCRRepository.workers = orig.workers; }
});

test("con la pantalla de fin de misión ya leída no se congela el frame entero", async () => {
  const { canvasRegionHash } = await import("../deploy/js/utils/vision/frame_hash.js");
  const W = 64, H = 36;
  const video = { videoWidth: W, videoHeight: H, width: W, height: H, data: new Uint8ClampedArray(W * H * 4).fill(40) };
  const hash = canvasRegionHash(video, { x: Math.floor(W * 0.45), y: Math.floor(H * 0.18), w: Math.floor(W * 0.53), h: Math.floor(H * 0.74) });
  const orig = { cvs: S._mcFrameCvs, dor: S._mcDormido, sta: S._mcStableHash, gri: S._mcGrid, led: S.mcLedger };
  S._mcDormido = hash;
  S._mcFrameCvs = { width: W, height: H, getContext: () => ({ drawImage() { throw new Error("congelado"); } }) };
  try {
    await S.processMissionComplete(video, { width: W, height: H, scale: 1 });
    assert.equal(S._mcDormido, hash);
  } finally {
    S._mcFrameCvs = orig.cvs; S._mcDormido = orig.dor; S._mcStableHash = orig.sta; S._mcGrid = orig.gri; S.mcLedger = orig.led;
  }
});

test("mientras el panel de fin de misión se mueve no se congela el frame", async () => {
  const W = 64, H = 36;
  const video = { videoWidth: W, videoHeight: H, width: W, height: H, data: new Uint8ClampedArray(W * H * 4).fill(40) };
  const orig = { cvs: S._mcFrameCvs, dor: S._mcDormido, sta: S._mcStableHash, gri: S._mcGrid, led: S.mcLedger };
  S._mcDormido = null;
  S._mcStableHash = null;
  S._mcFrameCvs = { width: W, height: H, getContext: () => ({ drawImage() { throw new Error("congelado"); } }) };
  try {
    await S.processMissionComplete(video, { width: W, height: H, scale: 1 });
    assert.notEqual(S._mcStableHash, null);
  } finally {
    S._mcFrameCvs = orig.cvs; S._mcDormido = orig.dor; S._mcStableHash = orig.sta; S._mcGrid = orig.gri; S.mcLedger = orig.led;
  }
});

test("las recompensas solo se leen con la cabecera diciendo REWARDS", async () => {
  const W = 64, H = 36;
  const video = { videoWidth: W, videoHeight: H, width: W, height: H, data: new Uint8ClampedArray(W * H * 4).fill(40) };
  const congela = { width: W, height: H, getContext: () => ({ drawImage() { throw new Error("congelado"); } }) };
  const orig = { cvs: S._rewardFrameCvs, cab: S.lastHeaderText, sin: S.lastRewardNoResult };
  try {
    for (const cabecera of ["VOID FISSURE/SELECT RELIC", "C8 ~ VOID FISS", null]) {
      Object.assign(S, { _rewardFrameCvs: congela, lastHeaderText: cabecera, lastRewardNoResult: { hash: null, time: 0 } });
      await S.processRewards(video, { width: W, height: H, scale: 1 });
    }
    Object.assign(S, { lastHeaderText: "VOID FISSURE/REWARDS" });
    await assert.rejects(S.processRewards(video, { width: W, height: H, scale: 1 }), /congelado/);
  } finally { Object.assign(S, { _rewardFrameCvs: orig.cvs, lastHeaderText: orig.cab, lastRewardNoResult: orig.sin }); }
});

test("la cabecera cacheada se marca como no vigente cuando el rótulo cambió y el reloj no deja releer", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { regionLuma } = await import("../deploy/js/utils/vision/frame_hash.js");
  const { FRANJA_TITULO_VIDEO } = await import("../deploy/js/utils/vision/context_latch.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
  const orig = { workers: OCRRepository.workers, ruta: S.routeFrameAction };
  OCRRepository.workers = [{ recognize: async () => ({ data: { text: "VOID FISSURE/REWARDS" } }) }];
  S.routeFrameAction = async () => {};
  const lienzo = new FakeCanvas(16, 9);
  const base = await cabeceraConRotulo();
  try {
    Object.assign(S, { isScanning: true, detectionLocked: false, lastHeaderText: "VOID FISSURE/REWARDS", lastHeaderOcrTime: Date.now() - 100,
      lastHeaderHash: regionLuma(base, FRANJA_TITULO_VIDEO), _headerEstable: 3, _headerCtxPrevio: "REWARD", latchedContext: "REWARD" });
    await S.processFrame(await cabeceraConRotulo({ invertido: true }), lienzo);
    assert.equal(S._cabeceraVigente, false, "el texto es de la pantalla anterior");
    await S.processFrame(await cabeceraConRotulo(), lienzo);
    assert.equal(S._cabeceraVigente, true);
  } finally { OCRRepository.workers = orig.workers; S.routeFrameAction = orig.ruta; S.isScanning = false; }
});

test("en fin de misión las casillas de recursos se descartan sin OCR", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { PaddleRepository } = await import("../deploy/js/repositories/paddle.repository.js");
  const W = 640, H = 360;
  const data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < data.length; i += 4) { data[i] = data[i + 1] = data[i + 2] = 40; data[i + 3] = 255; }
  const frame = { videoWidth: W, videoHeight: H, width: W, height: H, data };
  const leidas = [];
  const orig = { workers: OCRRepository.workers, listo: PaddleRepository.listo };
  OCRRepository.workers = [{ recognize: async (cvs) => { leidas.push(cvs); return { data: { text: "", blocks: [] } }; } }];
  PaddleRepository.listo = () => false;
  const celda = (row, col, badge) => ({ x: 300 + col * 60, y: 60 + row * 60, w: 50, h: 50, row, col, named: true, badge, qty: 1 });
  const grid = { cells: [celda(0, 0, "8126"), celda(0, 1, ""), celda(0, 2, "2"), celda(0, 3, "45"), { ...celda(0, 4, ""), named: false }], accent: [190, 169, 102], pitch: 60, occluded: false, cut: false };
  Object.assign(S, { _mcStableHash: null, _mcGrid: null, _mcFrameCvs: null, mcLedger: S.mcLedger });
  S._mcCache.clear();
  try {
    await S.processMissionComplete(frame, { width: W, height: H, scale: 1 });
    S._mcGrid = { hash: S._mcStableHash, grid };
    await S.processMissionComplete(frame, { width: W, height: H, scale: 1 });
    assert.equal(leidas.length, 2, "solo la casilla sin badge y la ×2; créditos, endo y el mod, fuera");
  } finally { OCRRepository.workers = orig.workers; PaddleRepository.listo = orig.listo; S._mcGrid = null; S._mcStableHash = null; }
});

test("una pantalla nueva parada se lee aunque el reloj de la cabecera aún no haya vencido", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { regionLuma } = await import("../deploy/js/utils/vision/frame_hash.js");
  const { FRANJA_TITULO_VIDEO } = await import("../deploy/js/utils/vision/context_latch.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
  let lecturas = 0;
  const orig = { workers: OCRRepository.workers, ruta: S.routeFrameAction };
  const { VisionService } = await import("../deploy/js/services/scanner/vision.service.js");
  OCRRepository.workers = [{ recognize: async (img) => { if (img !== VisionService.lienzo("categoria")) lecturas++; return { data: { text: "INVENTORY/SELL" } }; } }];
  S.routeFrameAction = async () => {};
  const lienzo = new FakeCanvas(16, 9);
  const base = await cabeceraConRotulo();
  const nueva = await cabeceraConRotulo({ invertido: true });
  try {
    Object.assign(S, { isScanning: true, detectionLocked: false, lastHeaderText: "INVENTORY/SELL", lastHeaderOcrTime: Date.now() - 100,
      lastHeaderHash: regionLuma(base, FRANJA_TITULO_VIDEO), _headerEstable: 3, _headerCtxPrevio: "INVENTORY", latchedContext: "INVENTORY", _franjaTickAnterior: null });
    await S.processFrame(nueva, lienzo);
    assert.equal(lecturas, 0, "en movimiento manda el reloj");
    await S.processFrame(nueva, lienzo);
    assert.equal(lecturas, 1);
  } finally { OCRRepository.workers = orig.workers; S.routeFrameAction = orig.ruta; S.isScanning = false; }
});

test("en UNKNOWN el tick es de 1 s con el auto-scan apagado, y con un cambio de contexto pendiente baja a 300 ms", async () => {
  const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { INITIAL_LATCH } = await import("../deploy/js/utils/vision/context_latch.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
  const orig = { probe: SquadService.probe, workers: OCRRepository.workers };
  SquadService.probe = async () => false;
  globalThis.state = { ...globalThis.state, autoScanEnabled: false, scannerModsMode: false };
  const W = 640, H = 360, data = new Uint8ClampedArray(W * H * 4).fill(40);
  const video = { videoWidth: W, videoHeight: H, width: W, height: H, data };
  try {
    await S.routeFrameAction("UNKNOWN", video, { width: W, height: H, scale: 1 });
    assert.equal(S.currentRate, 1000);
    OCRRepository.workers = [{ recognize: async () => ({ data: { text: "MISSION COMPLETE" } }) }];
    const ruta = S.routeFrameAction;
    S.routeFrameAction = async () => { S.currentRate = 1000; };
    Object.assign(S, { isScanning: true, detectionLocked: false, lastHeaderText: null, lastHeaderOcrTime: 0, latchedContext: "RELICS", ctxLatch: { ...INITIAL_LATCH, latched: "RELICS" } });
    try {
      await S.processFrame(video, new FakeCanvas(16, 9));
      assert.equal(S.ctxLatch.pending, "MISSION_COMPLETE");
      assert.equal(S.currentRate, 300);
    } finally { S.routeFrameAction = ruta; }
  } finally { SquadService.probe = orig.probe; OCRRepository.workers = orig.workers; S.isScanning = false; }
});

test("en fin de misión, la basura del recorte izquierdo va directa al título centrado", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
  const W = 640, H = 360;
  const frame = (v) => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < data.length; i += 4) { data[i] = (i / 4 % W * 3 + v) % 256; data[i + 1] = 40; data[i + 2] = 60; data[i + 3] = 255; }
    return { videoWidth: W, videoHeight: H, width: W, height: H, data };
  };
  const textos = [];
  const orig = { workers: OCRRepository.workers, probe: SquadService.probe, mc: S.processMissionComplete };
  OCRRepository.workers = [{ recognize: async () => { textos.push(1); return { data: { text: textos.length % 2 === 0 ? "MISSION COMPLETE" : "BB MIS" } }; } }];
  SquadService.probe = async () => false;
  S.processMissionComplete = async () => {};
  globalThis.state = { ...globalThis.state, autoScanEnabled: false, scannerModsMode: false };
  Object.assign(S, { isScanning: true, detectionLocked: false, lastHeaderText: "MISSION COMPLETE", lastHeaderOcrTime: 0, _ultimoRescate: Date.now(), latchedContext: "MISSION_COMPLETE", _franjaTickAnterior: null });
  S.ctxLatch = { latched: "MISSION_COMPLETE", candidate: null, count: 0 };
  S.mcLedger = { consensus: { items: { "Sevagoth Prime Blueprint": { score: 1, confirmed: false } } }, committed: null };
  const lienzo = new FakeCanvas(16, 9);
  try {
    await S.processFrame(frame(0), lienzo);
    assert.equal(textos.length, 2, "basura + título centrado, sin la pasada de tema y sin esperar 3 s");
    assert.equal(S.latchedContext, "MISSION_COMPLETE");
    assert.equal(S.mcLedger.consensus.items["Sevagoth Prime Blueprint"].score, 1, "el consenso en curso sigue vivo");
  } finally { Object.assign(OCRRepository, { workers: orig.workers }); SquadService.probe = orig.probe; S.processMissionComplete = orig.mc; S.isScanning = false; }
});

test("fin de misión leído entero se duerme hasta otro fin de misión", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { PaddleRepository } = await import("../deploy/js/repositories/paddle.repository.js");
  const W = 640, H = 360;
  const cuadro = (v) => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < data.length; i += 4) { data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255; }
    return { videoWidth: W, videoHeight: H, width: W, height: H, data };
  };
  let ocr = 0;
  const { state } = await import("../deploy/js/state.js");
  const orig = { workers: OCRRepository.workers, listo: PaddleRepository.listo, commit: globalThis.commitMissionCompleteRewards, relics: state.allRelicNames };
  state.allRelicNames = ["Lith C1"];
  OCRRepository.workers = [{ recognize: async () => { ocr++; return { data: { text: "LITH C1 RELIC", blocks: [] } }; } }];
  PaddleRepository.listo = () => false;
  const commits = [], gastadas = [];
  globalThis.commitMissionCompleteRewards = (items, gastada) => { commits.push(items.map((i) => i.name)); gastadas.push(gastada); };
  const grid = { cells: [{ x: 300, y: 60, w: 50, h: 50, row: 0, col: 0, named: true, badge: "", qty: 1 }], accent: [190, 169, 102], pitch: 60, occluded: false, cut: false };
  const { RelicScreenService } = await import("../deploy/js/services/scanner/relic_screen.service.js");
  RelicScreenService.reset();
  RelicScreenService.reliquiaElegida = "Axi A5";
  Object.assign(S, { _mcStableHash: null, _mcGrid: null, _mcFrameCvs: null, _mcDormido: null, mcLedger: { consensus: { items: {} }, committed: null }, latchedContext: "MISSION_COMPLETE" });
  S._mcCache.clear();
  const dims = { width: W, height: H, scale: 1 };
  try {
    await S.processMissionComplete(cuadro(40), dims);
    S._mcGrid = { hash: S._mcStableHash, grid };
    await S.processMissionComplete(cuadro(40), dims);
    await S.processMissionComplete(cuadro(40), dims);
    assert.equal(ocr, 1);
    assert.deepEqual(commits, [["Lith C1"]]);
    assert.deepEqual(gastadas, [null], "sin recompensas prime no se descuenta la reliquia");
    assert.equal(RelicScreenService.reliquiaElegida, "Axi A5", "se guarda para la fisura");
    assert.ok(S._mcDormido, "leída entera: dormida");

    const antes = S._mcCache.size;
    S._mcCache.clear();
    await S.processMissionComplete(cuadro(44), dims);
    assert.equal(ocr, 1, "sin OCR");
    assert.equal(S._mcCache.size, 0, "ni sellos: no se llega a las casillas");
    assert.ok(antes >= 1);

    await S.processMissionComplete(cuadro(200), dims);
    assert.equal(S._mcDormido, null);

  } finally { OCRRepository.workers = orig.workers; PaddleRepository.listo = orig.listo; globalThis.commitMissionCompleteRewards = orig.commit; state.allRelicNames = orig.relics; S._mcGrid = null; S._mcStableHash = null; S._mcDormido = null; S._mcCache.clear(); RelicScreenService.reset(); }
});

test("con un diálogo sobre el Trading Post se sigue en TRADE sin OCR de cabecera, pero no para siempre", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { TradeService } = await import("../deploy/js/services/scanner/trade.service.js");
  const { INITIAL_LATCH } = await import("../deploy/js/utils/vision/context_latch.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
  const orig = { workers: OCRRepository.workers, ruta: S.routeFrameAction };
  let lecturas = 0;
  const rutas = [];
  OCRRepository.workers = [{ recognize: async () => { lecturas++; return { data: { text: "" } }; } }];
  S.routeFrameAction = async (ctx) => { rutas.push(ctx); };
  const oscuro = { videoWidth: 640, videoHeight: 360, width: 640, height: 360, data: new Uint8ClampedArray(640 * 360 * 4).fill(30) };
  try {
    TradeService._mesaT = Date.now();
    Object.assign(S, { isScanning: true, detectionLocked: false, lastHeaderText: "TRADING POST", lastHeaderOcrTime: 0, _ultimoRescate: Date.now(),
      latchedContext: "TRADE", ctxLatch: { ...INITIAL_LATCH, latched: "TRADE" } });
    for (let i = 0; i < 5; i++) await S.processFrame(oscuro, new FakeCanvas(16, 9));
    assert.equal(lecturas, 0, "sin OCR de cabecera");
    assert.deepEqual(rutas, Array(5).fill("TRADE"));
    TradeService._mesaT = Date.now() - 121000;
    await S.processFrame(oscuro, new FakeCanvas(16, 9));
    assert.ok(lecturas > 0, "pasado el plazo vuelve a leer la cabecera");
  } finally { OCRRepository.workers = orig.workers; S.routeFrameAction = orig.ruta; S.isScanning = false; TradeService._mesaT = 0; }
});

test("un rótulo ya aprendido se reconoce sin OCR y cambia de contexto en ese mismo tick", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { INITIAL_LATCH } = await import("../deploy/js/utils/vision/context_latch.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
  const { conRotulo } = await import("./_helpers/rotulo.mjs");
  const orig = { workers: OCRRepository.workers, ruta: S.routeFrameAction };
  let lecturas = 0;
  const rutas = [];
  OCRRepository.workers = [{ recognize: async () => { lecturas++; return { data: { text: "" } }; } }];
  S.routeFrameAction = async (ctx) => { rutas.push(ctx); };
  try {
    FirmasTitulo.aprende(conRotulo(3), "VOID FISSURE/REWARDS", "REWARD");
    Object.assign(S, { isScanning: true, detectionLocked: false, lastHeaderText: null, lastHeaderOcrTime: 0, _ultimoRescate: Date.now(),
      latchedContext: "RELICS", ctxLatch: { ...INITIAL_LATCH, latched: "RELICS" } });
    await S.processFrame(conRotulo(3), new FakeCanvas(16, 9));
    assert.equal(lecturas, 0, "sin OCR de cabecera");
    assert.deepEqual(rutas, ["REWARD"], "de RELICS a REWARD en un solo tick");
  } finally { OCRRepository.workers = orig.workers; S.routeFrameAction = orig.ruta; S.isScanning = false; }
});

test("se aprende de una lectura OCR confirmada con la franja quieta, y no en la pausa", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");
  const { INITIAL_LATCH, FRANJA_TITULO_VIDEO } = await import("../deploy/js/utils/vision/context_latch.js");
  const { regionLuma } = await import("../deploy/js/utils/vision/frame_hash.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
  const { conRotulo } = await import("./_helpers/rotulo.mjs");
  const orig = { workers: OCRRepository.workers, ruta: S.routeFrameAction, pausa: SquadService.lastVerdict };
  OCRRepository.workers = [{ recognize: async () => ({ data: { text: "VOID FISSURE/REWARDS" } }) }];
  S.routeFrameAction = async () => {};
  const tick = async (video, { pausa = false } = {}) => {
    SquadService.lastVerdict = pausa;
    Object.assign(S, { isScanning: true, detectionLocked: false, lastHeaderText: null, lastHeaderOcrTime: 0, _ultimoRescate: Date.now(),
      latchedContext: "REWARD", ctxLatch: { ...INITIAL_LATCH, latched: "REWARD" }, _franjaTickAnterior: regionLuma(video, FRANJA_TITULO_VIDEO) });
    await S.processFrame(video, new FakeCanvas(16, 9));
  };
  try {
    await tick(conRotulo(5), { pausa: true });
    assert.equal(FirmasTitulo.reconoce(conRotulo(5)), null, "en la pausa no se aprende");
    await tick(conRotulo(3));
    assert.equal(FirmasTitulo.reconoce(conRotulo(3))?.contexto, "REWARD");
  } finally { OCRRepository.workers = orig.workers; S.routeFrameAction = orig.ruta; SquadService.lastVerdict = orig.pausa; S.isScanning = false; }
});

test("el sensor se arma con tick largo en cualquier contexto, y nunca con tick corto", async () => {
  const W = 640, H = 360;
  globalThis.document._registrar("live-video", { videoWidth: W, videoHeight: H, width: W, height: H, data: new Uint8ClampedArray(W * H * 4), paused: false, ended: false });
  const orig = { proc: S.processFrame, sensor: S._sensor, si: globalThis.setInterval, ci: globalThis.clearInterval };
  const vivos = new Set();
  globalThis.setInterval = () => { const id = Symbol("sensor"); vivos.add(id); return id; };
  globalThis.clearInterval = (id) => { vivos.delete(id); };
  S._sensor = null;
  try {
    for (const [ctx, rate, armado] of [["INVENTORY", 3000, true], ["INVENTORY_MODS", 1000, true], ["UNKNOWN", 1000, true], ["REWARD", 400, false]]) {
      S.processFrame = async () => { S.latchedContext = ctx; S.currentRate = rate; };
      S.isScanning = true;
      await S.loop();
      assert.equal(vivos.size > 0, armado, `${ctx} con tick de ${rate} ms`);
      clearTimeout(S.scanInterval); S._sensor?.para();
    }
  } finally {
    S.processFrame = orig.proc; S.isScanning = false; clearTimeout(S.scanInterval); S._sensor?.para(); S._sensor = orig.sensor;
    Object.assign(globalThis, { setInterval: orig.si, clearInterval: orig.ci });
  }
});

test("despertado por el sensor, el rótulo nuevo se lee en ese mismo tick", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { regionLuma } = await import("../deploy/js/utils/vision/frame_hash.js");
  const { FRANJA_TITULO_VIDEO, INITIAL_LATCH } = await import("../deploy/js/utils/vision/context_latch.js");
  const { sensorDelEscaner } = await import("../deploy/js/utils/vision/wake_sensor.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
  let lecturas = 0, vuelta = null;
  const orig = { workers: OCRRepository.workers, ruta: S.routeFrameAction, loop: S.loop, cvs: S.virtualCanvas, sensor: S._sensor };
  OCRRepository.workers = [{ recognize: async () => { lecturas++; return { data: { text: "INVENTORY/MODS" } }; } }];
  S.routeFrameAction = async () => { S.currentRate = 3000; };
  S.loop = function () { vuelta = orig.loop.call(this); return vuelta; };
  const video = globalThis.document._registrar("live-video", { ...(await cabeceraConRotulo()), paused: false, ended: false });
  const reloj = { fn: null, setInterval(fn) { this.fn = fn; return 1; }, clearInterval() { this.fn = null; } };
  Object.assign(S, { isScanning: true, detectionLocked: false, virtualCanvas: new FakeCanvas(16, 9), _sensor: null,
    lastHeaderText: "INVENTORY/SELL", lastHeaderOcrTime: Date.now() - 100, lastHeaderHash: regionLuma(video, FRANJA_TITULO_VIDEO),
    _headerEstable: 3, _headerCtxPrevio: "INVENTORY", latchedContext: "INVENTORY", ctxLatch: { ...INITIAL_LATCH, latched: "INVENTORY" }, _franjaTickAnterior: null });
  try {
    sensorDelEscaner(S, video, { reloj }).arma();
    video.data = (await cabeceraConRotulo({ invertido: true })).data;
    await reloj.fn(); await reloj.fn();
    assert.ok(vuelta, "el sensor despertó al bucle");
    await vuelta;
    assert.equal(lecturas, 1);
    assert.equal(S.ctxLatch.pending, "INVENTORY_MODS", "y el cambio de pestaña ya está en camino");
    assert.ok(S.scanInterval, "y el bucle despertado se vuelve a armar");
  } finally {
    Object.assign(OCRRepository, { workers: orig.workers });
    Object.assign(S, { routeFrameAction: orig.ruta, loop: orig.loop, virtualCanvas: orig.cvs, isScanning: false });
    clearTimeout(S.scanInterval); S._sensor?.para(); S._sensor = orig.sensor;
  }
});

test("un tick con la cabecera en caché no dibuja el recorte de cabecera; uno que la lee, sí", async () => {
  const { VisionService } = await import("../deploy/js/services/scanner/vision.service.js");
  const prep = VisionService.prepareVirtualCanvas;
  let dibujos = 0;
  VisionService.prepareVirtualCanvas = function (...a) { dibujos++; return prep.apply(this, a); };
  try {
    assert.equal(await lecturasDeCabecera({ haceMs: 5000, frame2: await cabeceraConRotulo({ filaCambiada: true }) }), 0);
    assert.equal(dibujos, 0);
    assert.equal(await lecturasDeCabecera({ haceMs: 1500, frame2: await cabeceraConRotulo({ invertido: true }) }), 1);
    assert.equal(dibujos, 1);
  } finally { VisionService.prepareVirtualCanvas = prep; }
});

test("con una carta de riven ya leída y quieta, el tick deja su región vigilada para el sensor", async () => {
  const { VisionService } = await import("../deploy/js/services/scanner/vision.service.js");
  const { firmaTexto } = await import("../deploy/js/utils/vision/frame_hash.js");
  const W = 640, H = 360, data = new Uint8ClampedArray(W * H * 4).fill(90);
  const video = { videoWidth: W, videoHeight: H, width: W, height: H, data };
  const orig = { l: S.lastParsedL, h: S.lastHashL };
  try {
    Object.assign(S, { lastParsedL: riven(), lastHashL: firmaTexto(video, VisionService.RIVEN_CARD_CROP), _cartaVigilada: null, _zonasCartas: null });
    await S.processRivenCard(video, { width: W, height: H, scale: 3 }, "INVENTORY_MODS");
    assert.deepEqual(S._cartaVigilada, [VisionService.RIVEN_CARD_CROP], "sin cartas localizadas aún, la zona entera");
    assert.equal(S.currentRate, S.RIVEN_RATE_IDLE);
  } finally { Object.assign(S, { lastParsedL: orig.l, lastHashL: orig.h, _cartaVigilada: null }); }
});

test("una carta de riven se lee con la lista de caracteres de rivens y abre el desplegable", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { ESTADO_INICIAL } = await import("../deploy/js/utils/vision/no_result_skip.js");
  const { state } = await import("../deploy/js/state.js");
  const W = 640, H = 360, data = new Uint8ClampedArray(W * H * 4).fill(20);
  const video = { videoWidth: W, videoHeight: H, width: W, height: H, data };
  const orig = { leer: OCRRepository.recognizeWithChars, workers: OCRRepository.workers, show: globalThis.showRivenAppraisal,
    S: { lastParsedL: S.lastParsedL, lastParsedR: S.lastParsedR, lastHashL: S.lastHashL, lastNoResult: S.lastNoResult, rivenConsensusBuffer: S.rivenConsensusBuffer },
    names: state.allRivenNames, map: state.weaponMap };
  let lista = null, mostrado = null;
  OCRRepository.workers = [{}];
  OCRRepository.recognizeWithChars = async (_w, _img, chars) => {
    lista = chars;
    return { data: { text: "Dread Acricron\n+187.6% Critical Chance\n+150.9% Critical Damage\nMR 10" } };
  };
  globalThis.showRivenAppraisal = (l) => { mostrado = l; };
  Object.assign(state, { allRivenNames: ["Dread"], weaponMap: { Dread: { d: 1.25, t: "Bow" } } });
  Object.assign(S, { lastParsedL: null, lastParsedR: null, lastHashL: null, lastNoResult: ESTADO_INICIAL, rivenConsensusBuffer: [] });
  try {
    await S.processRivenCard(video, { width: W, height: H, scale: 3 }, "INVENTORY_MODS");
    await S.processRivenCard(video, { width: W, height: H, scale: 3 }, "INVENTORY_MODS");
    assert.equal(lista, OCRRepository.RIVEN_CHARS);
    assert.equal(mostrado?.weaponName, "Dread");
    assert.deepEqual(mostrado.stats.map((s) => s.value), [187.6, 150.9]);
  } finally {
    Object.assign(OCRRepository, { recognizeWithChars: orig.leer, workers: orig.workers });
    globalThis.showRivenAppraisal = orig.show;
    Object.assign(S, orig.S);
    Object.assign(state, { allRivenNames: orig.names, weaponMap: orig.map });
  }
});

function pantallaCiclo(xs, { linea = false, fondo = false } = {}) {
  const W = 640, H = 360, data = new Uint8ClampedArray(W * H * 4).fill(20);
  const pinta = (x0, x1, y0, y1, v = 190) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * 4; data[i] = data[i + 1] = data[i + 2] = v; }
  };
  for (const x0 of xs) pinta(x0, x0 + 90, 200, 300);
  if (linea) pinta(xs[0] + 10, xs[0] + 80, 250, 256, 60);
  if (fondo) pinta(95, 140, 190, 310, 230);
  const cartas = xs.map((x0) => ({ x: x0 / W, y: 200 / H, w: 90 / W, h: 100 / H }));
  return { videoWidth: W, videoHeight: H, width: W, height: H, data, cartas };
}
const CARTA_A = "Dread Acricron\n+187.6% Critical Chance\n+150.9% Critical Damage\nMR 10";
const CARTA_B = "Dread Satiacri\n+139.2% Multishot\n+185.0% Critical Damage\n-37.3% Zoom\nMR 10";
const CARTA_C = "Dread Satiterra\n+111.4% Multishot\n+74.6% Fire Rate\nMR 10";

async function enPantallaDeCiclo(fn) {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { VisionService } = await import("../deploy/js/services/scanner/vision.service.js");
  const { ESTADO_INICIAL } = await import("../deploy/js/utils/vision/no_result_skip.js");
  const { state } = await import("../deploy/js/state.js");
  const campos = ["lastParsedL", "lastParsedR", "lastHashL", "lastNoResult", "rivenConsensusBuffer", "oneCardStreak",
    "newCardStreak", "weaponSwitchCandidate", "weaponSwitchStreak", "lastTwoCardHash", "currentRate", "_zonasCartas"];
  const orig = { S: Object.fromEntries(campos.map((k) => [k, S[k]])), leer: OCRRepository.recognizeWithChars,
    workers: OCRRepository.workers, segundo: OCRRepository.ensureSecondWorker, prep: VisionService.prepareRivenCardCanvases,
    show: globalThis.showRivenAppraisal, names: state.allRivenNames, map: state.weaponMap };
  const vistos = [], lecturas = { n: 0 };
  let textos = [];
  OCRRepository.workers = [{}];
  OCRRepository.ensureSecondWorker = async () => {};
  OCRRepository.recognizeWithChars = async (_w, img) => { lecturas.n++; return { data: { text: img.texto } }; };
  VisionService.prepareRivenCardCanvases = (video) => textos.map((texto, i) => ({ width: 400, height: 300, texto, zonaVideo: video.cartas?.[i] }));
  globalThis.showRivenAppraisal = (l, r) => vistos.push([l?.stats.map((s) => s.name).join("+") ?? null, r ? r.stats.map((s) => s.name).join("+") : null]);
  Object.assign(state, { allRivenNames: ["Dread"], weaponMap: { Dread: { d: 1.25, t: "Bow" } } });
  Object.assign(S, { lastParsedL: null, lastParsedR: null, lastHashL: null, lastNoResult: ESTADO_INICIAL, rivenConsensusBuffer: [],
    oneCardStreak: 0, newCardStreak: 0, weaponSwitchCandidate: null, weaponSwitchStreak: 0, lastTwoCardHash: null, _zonasCartas: null });
  const lee = async (video, ...t) => {
    textos = t;
    S.currentRate = S.RIVEN_RATE_ACTIVE;
    await S.processRivenCard(video, { width: 640, height: 360, scale: 3 }, "INVENTORY_MODS");
  };
  const muestra = async (video, ...t) => { await lee(video, ...t); await lee(video, ...t); };
  try {
    await fn({ lee, muestra, vistos, lecturas });
  } finally {
    Object.assign(S, orig.S);
    Object.assign(OCRRepository, { recognizeWithChars: orig.leer, workers: orig.workers, ensureSecondWorker: orig.segundo });
    VisionService.prepareRivenCardCanvases = orig.prep;
    globalThis.showRivenAppraisal = orig.show;
    Object.assign(state, { allRivenNames: orig.names, weaponMap: orig.map });
  }
}

test("una línea de texto distinta en la carta se relee; la misma pantalla no", async () => {
  await enPantallaDeCiclo(async ({ lee, muestra, lecturas }) => {
    await muestra(pantallaCiclo([300]), CARTA_A);
    const n = lecturas.n;
    await lee(pantallaCiclo([300]), CARTA_A);
    assert.equal(lecturas.n, n, "pantalla quieta ya leída: sin OCR");
    await lee(pantallaCiclo([300], { linea: true }), CARTA_C);
    assert.equal(lecturas.n, n + 1);
  });
});

test("una tirada nueva pendiente de confirmar se relee enseguida, no al ritmo normal", async () => {
  await enPantallaDeCiclo(async ({ lee, muestra, vistos }) => {
    await muestra(pantallaCiclo([300]), CARTA_A);
    await lee(pantallaCiclo([250]), CARTA_C);
    assert.deepEqual(vistos.at(-1), ["Crit Chance+Crit Damage", null], "una lectura sola no cambia lo mostrado");
    assert.equal(S.currentRate, S.RIVEN_RATE_CONFIRM);
    await lee(pantallaCiclo([250]), CARTA_C);
    assert.deepEqual(vistos.at(-1), ["Multishot+Fire Rate / Attack Speed", null]);
  });
});

test("al elegir una carta tras ciclar, la otra se quita a la segunda lectura", async () => {
  await enPantallaDeCiclo(async ({ lee, muestra, vistos }) => {
    const dos = pantallaCiclo([150, 400]), una = pantallaCiclo([150]);
    await muestra(dos, CARTA_A, CARTA_B);
    assert.deepEqual(vistos.at(-1), ["Crit Chance+Crit Damage", "Multishot+Crit Damage+Zoom"]);
    await lee(una, CARTA_A);
    assert.ok(S.lastParsedR, "con una sola lectura todavía no");
    assert.equal(S.currentRate, S.RIVEN_RATE_CONFIRM);
    await lee(una, CARTA_A);
    assert.equal(S.lastParsedR, null);
    assert.deepEqual(vistos.at(-1), ["Crit Chance+Crit Damage", null]);
  });
});

test("con los efectos del riven moviendo la carta, leer una sola no quita la otra hasta la cuarta vez", async () => {
  await enPantallaDeCiclo(async ({ lee, muestra }) => {
    await muestra(pantallaCiclo([150, 400]), CARTA_A, CARTA_B);
    const variantes = [pantallaCiclo([150]), pantallaCiclo([150], { linea: true })];
    for (let i = 0; i < 3; i++) {
      await lee(variantes[i % 2], CARTA_A);
      assert.ok(S.lastParsedR, `lectura ${i + 1}`);
    }
    await lee(variantes[1], CARTA_A);
    assert.equal(S.lastParsedR, null);
  });
});

test("al elegir la carta que se había leído a medias, se queda la lectura completa y la otra se quita", async () => {
  await enPantallaDeCiclo(async ({ lee, muestra, vistos }) => {
    // no stats in common with CARTA_A: loose identity tolerates one differing stat and would confuse them
    const entera = "Dread Satiterra\n+139.2% Multishot\n+93.3% Fire Rate\n-37.3% Zoom\nMR 10";
    const sinNegativo = "Dread Satiterra\n+139.2% Multishot\n+93.3% Fire Rate\nMR 10";
    await muestra(pantallaCiclo([150, 400]), CARTA_A, sinNegativo);
    const una = pantallaCiclo([400]);
    await lee(una, entera);
    assert.deepEqual(vistos.at(-1), ["Crit Chance+Crit Damage", "Multishot+Fire Rate / Attack Speed"], "una lectura sola no cambia nada");
    await lee(una, entera);
    assert.deepEqual(vistos.at(-1), [null, "Multishot+Fire Rate / Attack Speed+Zoom"]);
  });
});

test("lo que se mueve fuera de las cartas no hace releer; un cambio dentro de una carta sí", async () => {
  await enPantallaDeCiclo(async ({ lee, muestra, lecturas }) => {
    await muestra(pantallaCiclo([300]), CARTA_A);
    const n = lecturas.n;
    await lee(pantallaCiclo([300], { fondo: true }), CARTA_A);
    assert.equal(lecturas.n, n, "el fondo animado no cuenta");
    assert.deepEqual(S._cartaVigilada, [pantallaCiclo([300]).cartas[0]], "el sensor vigila la carta, no la zona entera");
    await lee(pantallaCiclo([300], { fondo: true, linea: true }), CARTA_C);
    assert.equal(lecturas.n, n + 1);
  });
});

test("cada recorte de carta dice dónde está esa carta en el vídeo", async () => {
  const { VisionService } = await import("../deploy/js/services/scanner/vision.service.js");
  globalThis.ImageData ??= class { constructor(data, width, height) { Object.assign(this, { data, width, height }); } };
  const W = 1280, H = 720, data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) data.set([20, 15, 30, 255], i * 4);
  for (let y = 450; y < 560; y += 16) for (let x = 600; x < 700; x += 5) {
    for (let dy = 0; dy < 9; dy++) for (let dx = 0; dx < 2; dx++) data.set([205, 185, 235], ((y + dy) * W + x + dx) * 4);
  }
  const [carta] = VisionService.prepareRivenCardCanvases({ videoWidth: W, videoHeight: H, width: W, height: H, data }, 1080 / H, VisionService.RIVEN_CARD_CROP);
  const z = carta.zonaVideo;
  const px = [z.x * W, z.y * H, (z.x + z.w) * W, (z.y + z.h) * H].map(Math.round);
  for (const [real, esperado] of px.map((v, i) => [v, [600, 450, 697, 555][i]])) {
    assert.ok(Math.abs(real - esperado) <= 6, `zona ${px} frente a 600,450,697,555`);
  }
});

test("si el OCR alterna entre dos lecturas no se enseña ninguna hasta que dos seguidas coinciden", async () => {
  await enPantallaDeCiclo(async ({ lee, vistos }) => {
    const pantalla = pantallaCiclo([300]);
    for (const carta of [CARTA_A, CARTA_C, CARTA_A, CARTA_C]) await lee(pantalla, carta);
    assert.deepEqual(vistos, [], "nada confirmado, nada que parpadee");
    await lee(pantalla, CARTA_C);
    assert.deepEqual(vistos, [["Multishot+Fire Rate / Attack Speed", null]]);
  });
});

test("dos cartas que comparten el stat bloqueado no se toman por el mismo riven", () => {
  const st = (name, value, isPositive = true) => ({ name, value, isPositive });
  const nueva = { weaponName: "Verglas", rolls: null, stats: [st("Multishot", 119.9), st("Status Chance", 108.8), st("Crit Chance", 170.9), st("Damage to Corpus", 48, false)] };
  const vieja = { weaponName: "Verglas", rolls: null, stats: [st("Reload Speed", 59.1), st("Fire Rate / Attack Speed", 70.4), st("Crit Chance", 170.9), st("Damage to Corpus", 47, false)] };
  assert.equal(S._isSameRivenIdentity(nueva, vieja), false);
  assert.equal(S._isSameRivenIdentity({ ...vieja, stats: vieja.stats.slice(1) }, nueva), false, "tampoco leyendo la vieja a medias");
  assert.equal(S._isSameRivenIdentity({ ...nueva, stats: nueva.stats.slice(0, 3) }, nueva), true, "la misma carta sin el negativo");
  assert.equal(S._isSameRivenIdentity({ ...nueva, stats: [st("Multishot", 19.9), ...nueva.stats.slice(1)] }, nueva), true, "un valor mal leído");
});

test("sin dimensiones de vídeo el tick no procesa y vuelve a mirar en un segundo", async () => {
  globalThis.document._registrar("live-video", { videoWidth: 0, videoHeight: 0, paused: false, ended: false });
  const orig = S.processFrame;
  let procesados = 0;
  S.processFrame = async () => { procesados++; };
  S.isScanning = true;
  try {
    await S.loop();
    assert.equal(procesados, 0);
    assert.ok(S.scanInterval, "reintenta");
  } finally {
    S.processFrame = orig; S.isScanning = false; clearTimeout(S.scanInterval);
  }
});

function relojFalso() {
  const timers = new Map(), frames = [];
  const orig = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, processFrame: S.processFrame, currentRate: S.currentRate };
  let nextId = 1;
  globalThis.setTimeout = (fn, ms) => {
    const id = nextId++;
    timers.set(id, { fn, ms });
    return id;
  };
  globalThis.clearTimeout = (id) => {
    if (id != null) timers.delete(id);
  };
  S.processFrame = () => new Promise((r) => {
    frames.push(r);
    S.currentRate = 432;
  });
  globalThis.document._registrar("live-video", { videoWidth: 640, videoHeight: 360, paused: false, ended: false });
  return {
    timers, frames,
    bucles: () => [...timers.values()].filter((t) => t.ms === 432).length,
    restaura() {
      Object.assign(globalThis, { setTimeout: orig.setTimeout, clearTimeout: orig.clearTimeout });
      Object.assign(S, { processFrame: orig.processFrame, currentRate: orig.currentRate, isScanning: false, scanInterval: null });
      S._sensor?.para();
    },
  };
}

test("un frame colgado que acaba tras stop() y start() no deja un segundo bucle vivo", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const origWorkers = OCRRepository.workers;
  let reloj;
  try {
    reloj = relojFalso();
    const { timers, frames, bucles } = reloj;
    for (const orden of ["antes", "durante", "después"]) {
      timers.clear();
      frames.length = 0;
      S.isScanning = true;
      const vieja = S.loop();
      OCRRepository.workers = [];
      S.stop();
      S.isScanning = true;
      if (orden === "antes") {
        frames[0]();
        await vieja;
        assert.equal(bucles(), 0, "antes: el frame viejo no rearma durante el warmUp");
        const nueva = S.loop();
        frames[1]();
        await nueva;
      } else if (orden === "durante") {
        const nueva = S.loop();
        frames[0]();
        await vieja;
        frames[1]();
        await nueva;
      } else {
        const nueva = S.loop();
        frames[1]();
        await nueva;
        frames[0]();
        await vieja;
      }
      assert.equal(bucles(), 1, `${orden}: queda un solo bucle`);
      const [id, entry] = [...timers.entries()].find(([, t]) => t.ms === 432);
      timers.delete(id);
      const n = frames.length;
      const p = entry.fn();
      frames[n]();
      await p;
      assert.equal(frames.length, n + 1, `${orden}: la vuelta siguiente procesa un solo frame`);
      assert.equal(bucles(), 1, `${orden}: y se vuelve a armar una sola vez`);
    }
  } finally {
    reloj?.restaura();
    OCRRepository.workers = origWorkers;
  }
});

test("un loop() nuevo sin stop() borra el temporizador que dejó armado el anterior", async () => {
  let reloj;
  try {
    reloj = relojFalso();
    const { frames, bucles } = reloj;
    S.isScanning = true;
    const a = S.loop();
    frames[0]();
    await a;
    const b = S.loop();
    frames[1]();
    await b;
    assert.equal(bucles(), 1);
  } finally {
    reloj?.restaura();
  }
});

test("despertado por el log tras dormir, el bucle vuelve a armarse una sola vez", async () => {
  const { EELogLive } = await import("../deploy/js/services/scanner/eelog_live.service.js");
  const { duermePorLog, paraVigiaDelJuego, TICK_DORMIDO_MS } = await import("../deploy/js/services/scanner/log_gate.service.js");
  const { pistasDelLog } = await import("../deploy/js/utils/ganchos.js");
  const origDuerme = pistasDelLog.duerme;
  const MISION = "64.824 Script [Info]: MissionIntro.lua: MissionName: TUVUL COMMONS";
  const LLENAS = "306.127 Script [Info]: ProjectionRewardChoice.lua: Got rewards";
  let reloj;
  try {
    pistasDelLog.duerme = duermePorLog;
    reloj = relojFalso();
    const { timers, frames, bucles } = reloj;
    EELogLive.cambiaEstado("ruta", "/x/EE.log");
    EELogLive.leer([MISION]);
    S.isScanning = true;
    await S.loop();
    assert.equal(frames.length, 0);
    assert.equal(S._dormidoPorLog, true);
    assert.equal(timers.size, 1);
    assert.equal([...timers.values()][0].ms, TICK_DORMIDO_MS);
    EELogLive.leer([LLENAS]);
    assert.equal(frames.length, 1);
    frames[0]();
    await new Promise((r) => setImmediate(r));
    assert.equal(timers.size, 1);
    assert.equal(bucles(), 1);
  } finally {
    reloj?.restaura();
    EELogLive.parar();
    paraVigiaDelJuego();
    pistasDelLog.duerme = origDuerme;
    S._dormidoPorLog = false;
    S.latchedContext = "UNKNOWN";
  }
});

test("ARCANE_DISSOLUTION salta DucatKioskService.process y no necesita autoScanEnabled", async () => {
  const { DucatKioskService } = await import("../deploy/js/services/scanner/ducat_kiosk.service.js");
  const W = 640, H = 360;
  const data = new Uint8ClampedArray(W * H * 4).fill(40);
  const video = { videoWidth: W, videoHeight: H, width: W, height: H, data };
  const dims = { width: W, height: H, scale: 1 };
  const orig = { kiosko: DucatKioskService.process };
  let kioskoCalls = 0;
  DucatKioskService.process = async () => { kioskoCalls++; };
  globalThis.state = { ...globalThis.state, autoScanEnabled: false, scannerModsMode: false };
  S.lastHeaderText = "ARCANE DISSOLUTION";
  S.detectionLocked = false;
  
  await S.routeFrameAction("ARCANE_DISSOLUTION", video, dims);
  
  assert.equal(kioskoCalls, 0);
  assert.equal(S.currentRate, 300, "Si entra en la captura sin autoScanEnabled, el rate es rápido (300) y no 3000");

  DucatKioskService.process = orig.kiosko;
});

test("la sonda del squad solo corre dentro de misión según el EE.log", async () => {
  const { pistasDelLog } = await import("../deploy/js/utils/ganchos.js");
  const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");
  const origProbe = SquadService.probe;
  const origEnMision = pistasDelLog.enMision;
  let llamadas = 0;
  SquadService.probe = async () => { llamadas++; return false; };
  const video = { videoWidth: 64, videoHeight: 36, width: 64, height: 36, data: new Uint8ClampedArray(64 * 36 * 4).fill(40) };
  const dims = { width: 64, height: 36, scale: 1 };
  const origState = globalThis.state;
  globalThis.state = { ...globalThis.state, scannerModsMode: false };
  try {
    pistasDelLog.enMision = () => false;
    await S.routeFrameAction("UNKNOWN", video, dims);
    assert.equal(llamadas, 0, "fuera de misión no se paga el OCR del menú de pausa");

    pistasDelLog.enMision = () => true;
    await S.routeFrameAction("UNKNOWN", video, dims);
    assert.equal(llamadas, 1);

    pistasDelLog.enMision = () => null;
    await S.routeFrameAction("UNKNOWN", video, dims);
    assert.equal(llamadas, 2, "sin log se sondea como siempre");
  } finally {
    SquadService.probe = origProbe;
    pistasDelLog.enMision = origEnMision;
    globalThis.state = origState;
  }
});

test("con las recompensas abiertas en el log la cabecera de UNKNOWN se relee aunque la caché no haya vencido", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { regionLuma } = await import("../deploy/js/utils/vision/frame_hash.js");
  const { FRANJA_TITULO_VIDEO, INITIAL_LATCH } = await import("../deploy/js/utils/vision/context_latch.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
  const { VisionService } = await import("../deploy/js/services/scanner/vision.service.js");
  const { pistasDelLog } = await import("../deploy/js/utils/ganchos.js");

  let lecturas = 0;
  const orig = { workers: OCRRepository.workers, ruta: S.routeFrameAction, abiertas: pistasDelLog.recompensasAbiertas };
  OCRRepository.workers = [{
    recognize: async (img) => {
      if (img !== VisionService.lienzo("categoria")) lecturas++;
      return { data: { text: "VOID FISSURE/REWARDS" } };
    }
  }];
  S.routeFrameAction = async () => {};

  const lienzo = new FakeCanvas(16, 9);
  const base = await cabeceraConRotulo();
  const prepara = (latchedContext) => Object.assign(S, {
    isScanning: true, detectionLocked: false, lastHeaderText: "CE TOED ARN",
    lastHeaderOcrTime: Date.now() - 100, lastHeaderHash: regionLuma(base, FRANJA_TITULO_VIDEO),
    _headerEstable: 3, _headerCtxPrevio: latchedContext, latchedContext,
    ctxLatch: { ...INITIAL_LATCH, latched: latchedContext },
    _franjaTickAnterior: regionLuma(base, FRANJA_TITULO_VIDEO)
  });

  try {
    prepara("UNKNOWN");
    await S.processFrame(base, lienzo);
    assert.equal(lecturas, 0, "sin pista del log manda la caché");

    pistasDelLog.recompensasAbiertas = () => true;
    prepara("UNKNOWN");
    await S.processFrame(base, lienzo);
    assert.equal(lecturas, 1, "con las recompensas abiertas se relee");

    lecturas = 0;
    prepara("REWARD");
    await S.processFrame(base, lienzo);
    assert.equal(lecturas, 0, "ya en REWARD la caché vale");
  } finally {
    OCRRepository.workers = orig.workers;
    S.routeFrameAction = orig.ruta;
    pistasDelLog.recompensasAbiertas = orig.abiertas;
    S.isScanning = false;
  }
});

test("en arcanos, con el lote del preciso, la celda que no casa no gasta Tesseract ni Paddle celda a celda", async () => {
  const M = await import("../deploy/js/services/scanner/ocr_engine.service.js");
  const tabla = { arcane_grace: ["Arcane Grace"], arcane_energize: ["Arcane Energize"] };
  const r = await escaneaPagina({ motor: M.MOTOR_PRECISO, contexto: "INVENTORY_ARCANES", tabla, lote: { r0c0: ["ARCANE", "GRACE"], r0c1: ["ZZZZ", "QQQQ"] } });
  assert.equal(r.lecturas, 0);
  assert.equal(r.porCelda, 0);
  assert.equal(r.arcanos.length, 1);
  assert.equal(r.arcanos[0].slug, "arcane_grace");
});

test("en arcanos, la página de basura con rejilla anclada por color se tira sin apuntarse ni invalidar la rejilla anterior", async () => {
  S._arcanosDescartada = false;
  const M = await import("../deploy/js/services/scanner/ocr_engine.service.js");
  const tabla = { arcane_grace: ["Arcane Grace"], arcane_energize: ["Arcane Energize"] };
  const cacheAntes = { key: "600x400", calib: { cols: 2 } };
  const r = await escaneaPagina({ motor: M.MOTOR_PRECISO, contexto: "INVENTORY_ARCANES", tabla, cols: 4, calib: { colorAnchored: true }, cacheAntes, lote: { r0c0: ["ARCANE", "GRACE"], r0c1: ["ZZ"], r0c2: ["QQ"], r0c3: ["XX"] } });
  assert.equal(r.arcanos, null);
  assert.ok(r.cacheTras === cacheAntes);
  assert.equal(r.lecturas, 0);
});

test("la misma página sin anclar por color sí se apunta", async () => {
  S._arcanosDescartada = false;
  const M = await import("../deploy/js/services/scanner/ocr_engine.service.js");
  const tabla = { arcane_grace: ["Arcane Grace"], arcane_energize: ["Arcane Energize"] };
  const cacheAntes = { key: "600x400", calib: { cols: 2 } };
  const r = await escaneaPagina({ motor: M.MOTOR_PRECISO, contexto: "INVENTORY_ARCANES", tabla, cols: 4, calib: {}, cacheAntes, lote: { r0c0: ["ARCANE", "GRACE"], r0c1: ["ZZ"], r0c2: ["QQ"], r0c3: ["XX"] } });
  assert.ok(Array.isArray(r.arcanos));
  assert.equal(r.arcanos.length, 1);
});

test("en arcanos, la celda con tinta que el lote del preciso da por vacía no se enmascara ni se relee celda a celda; fuera de arcanos sí", async () => {
  const M = await import("../deploy/js/services/scanner/ocr_engine.service.js");
  const tabla = { arcane_grace: ["Arcane Grace"], arcane_energize: ["Arcane Energize"] };
  const arc = await escaneaPagina({ motor: M.MOTOR_PRECISO, contexto: "INVENTORY_ARCANES", tabla, tinta: true, lote: { r0c0: ["ARCANE", "GRACE"], r0c1: null } });
  assert.equal(arc.mascaras, 0);
  assert.equal(arc.porCelda, 0);
  assert.equal(arc.arcanos.length, 1);
  const inv = await escaneaPagina({ motor: M.MOTOR_PRECISO, tinta: true, lote: { r0c0: ["LITH", "C1"], r0c1: null } });
  assert.ok(inv.mascaras > 0);
  assert.equal(inv.porCelda, 1);
});

test("en arcanos, la página de basura solo se tira una vez seguida y queda por releer", async () => {
  const M = await import("../deploy/js/services/scanner/ocr_engine.service.js");
  const tabla = { arcane_grace: ["Arcane Grace"], arcane_energize: ["Arcane Energize"] };
  const args = { motor: M.MOTOR_PRECISO, contexto: "INVENTORY_ARCANES", tabla, cols: 4, calib: { colorAnchored: true }, cacheAntes: { key: "1154x400", calib: { cols: 2 } }, lote: { r0c0: ["ARCANE", "GRACE"], r0c1: ["ZZ"], r0c2: ["QQ"], r0c3: ["XX"] } };
  Object.assign(S, { _arcanosDescartada: false, autoScrollMuestra: { rejilla: null }, fotosSinScroll: 3 });
  try {
    assert.equal((await escaneaPagina(args)).arcanos, null);
    assert.equal(S.autoScrollMuestra, null);
    assert.equal(S.fotosSinScroll, 2, "queda un intento para releerla aunque se hubieran gastado los tres");
    assert.ok(Array.isArray((await escaneaPagina(args)).arcanos));
    assert.equal((await escaneaPagina(args)).arcanos, null);
  } finally {
    Object.assign(S, { _arcanosDescartada: false, autoScrollMuestra: null, _autoCalibCache: null, fotosSinScroll: 0 });
  }
});

test("dos cartas de riven lado a lado en un recorte se separan por palabras y ambas se muestran", async () => {
  await enPantallaDeCiclo(async ({ muestra, vistos }) => {
    const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
    const palabrasA = [
      { text: "Dread", confidence: 95, bbox: { x0: 20, y0: 20, x1: 70, y1: 35 } },
      { text: "Acricron", confidence: 95, bbox: { x0: 75, y0: 20, x1: 140, y1: 35 } },
      { text: "+187.6%", confidence: 90, bbox: { x0: 20, y0: 50, x1: 70, y1: 65 } },
      { text: "Critical", confidence: 92, bbox: { x0: 75, y0: 50, x1: 110, y1: 65 } },
      { text: "Chance", confidence: 92, bbox: { x0: 115, y0: 50, x1: 150, y1: 65 } },
      { text: "+150.9%", confidence: 90, bbox: { x0: 20, y0: 80, x1: 70, y1: 95 } },
      { text: "Critical", confidence: 92, bbox: { x0: 75, y0: 80, x1: 110, y1: 95 } },
      { text: "Damage", confidence: 92, bbox: { x0: 115, y0: 80, x1: 150, y1: 95 } },
      { text: "MR10", confidence: 85, bbox: { x0: 20, y0: 110, x1: 60, y1: 125 } },
    ];
    const palabrasB = [
      { text: "Dread", confidence: 95, bbox: { x0: 230, y0: 20, x1: 280, y1: 35 } },
      { text: "Satiacri", confidence: 95, bbox: { x0: 285, y0: 20, x1: 350, y1: 35 } },
      { text: "+139.2%", confidence: 90, bbox: { x0: 230, y0: 50, x1: 280, y1: 65 } },
      { text: "Multishot", confidence: 92, bbox: { x0: 285, y0: 50, x1: 345, y1: 65 } },
      { text: "+185.0%", confidence: 90, bbox: { x0: 230, y0: 80, x1: 280, y1: 95 } },
      { text: "Critical", confidence: 92, bbox: { x0: 285, y0: 80, x1: 325, y1: 95 } },
      { text: "Damage", confidence: 92, bbox: { x0: 330, y0: 80, x1: 370, y1: 95 } },
      { text: "-37.3%", confidence: 90, bbox: { x0: 230, y0: 110, x1: 275, y1: 125 } },
      { text: "Zoom", confidence: 92, bbox: { x0: 280, y0: 110, x1: 320, y1: 125 } },
      { text: "MR10", confidence: 85, bbox: { x0: 230, y0: 140, x1: 270, y1: 155 } },
    ];
    OCRRepository.recognizeWithChars = async () => ({
      data: {
        words: [...palabrasA, ...palabrasB],
        text: "texto lateral no usado",
      },
    });
    await muestra(pantallaCiclo([300]), "dummy");
    assert.deepEqual(vistos.at(-1), ["Crit Chance+Crit Damage", "Multishot+Crit Damage+Zoom"]);
    assert.equal(S.lastParsedL?.weaponName, "Dread");
    assert.equal(S.lastParsedR?.weaponName, "Dread");
  });
});

test("un solo grupo de palabras en el recorte recurre al texto completo como una única carta", async () => {
  await enPantallaDeCiclo(async ({ muestra, vistos }) => {
    const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
    const palabras = [
      { text: "Dread", confidence: 95, bbox: { x0: 20, y0: 20, x1: 70, y1: 35 } },
      { text: "Acricron", confidence: 95, bbox: { x0: 75, y0: 20, x1: 140, y1: 35 } },
      { text: "+187.6%", confidence: 90, bbox: { x0: 20, y0: 50, x1: 70, y1: 65 } },
      { text: "Critical", confidence: 92, bbox: { x0: 75, y0: 50, x1: 110, y1: 65 } },
      { text: "Chance", confidence: 92, bbox: { x0: 115, y0: 50, x1: 150, y1: 65 } },
    ];
    OCRRepository.recognizeWithChars = async () => ({
      data: {
        words: palabras,
        text: CARTA_A,
      },
    });
    await muestra(pantallaCiclo([300]), "dummy");
    assert.deepEqual(vistos.at(-1), ["Crit Chance+Crit Damage", null]);
    assert.equal(S.lastParsedL?.weaponName, "Dread");
    assert.equal(S.lastParsedR, null);
  });
});

test("processFrame con el log abierto y cabecera de fisura fija REWARD y llama a routeFrameAction", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { INITIAL_LATCH, FRANJA_TITULO_VIDEO } = await import("../deploy/js/utils/vision/context_latch.js");
  const { regionLuma } = await import("../deploy/js/utils/vision/frame_hash.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
  const { pistasDelLog } = await import("../deploy/js/utils/ganchos.js");

  const orig = {
    workers: OCRRepository.workers,
    ruta: S.routeFrameAction,
    aprende: FirmasTitulo.aprende,
    abiertas: pistasDelLog.recompensasAbiertas,
    scanning: S.isScanning,
    locked: S.detectionLocked,
    recompensaLeida: S._recompensaLeida,
    lastHeaderText: S.lastHeaderText,
    lastHeaderOcrTime: S.lastHeaderOcrTime,
    lastHeaderHash: S.lastHeaderHash,
    headerEstable: S._headerEstable,
    headerCtxPrevio: S._headerCtxPrevio,
    cabeceraVigente: S._cabeceraVigente,
    latchedContext: S.latchedContext,
    ctxLatch: S.ctxLatch,
    franjaTickAnterior: S._franjaTickAnterior,
  };

  const rutas = [];
  const aprendidas = [];
  FirmasTitulo.aprende = (...args) => { aprendidas.push(args); };
  OCRRepository.workers = [{
    recognize: async () => ({ data: { text: "Pi 2 VOID FISSURES R a Up" } })
  }];
  S.routeFrameAction = async (ctx) => { rutas.push(ctx); };
  pistasDelLog.recompensasAbiertas = () => true;

  const lienzo = new FakeCanvas(16, 9);
  const video = await cabeceraConRotulo();

  Object.assign(S, {
    isScanning: true,
    detectionLocked: false,
    _recompensaLeida: false,
    lastHeaderText: null,
    lastHeaderOcrTime: 0,
    lastHeaderHash: null,
    _headerEstable: 0,
    _headerCtxPrevio: null,
    _cabeceraVigente: false,
    latchedContext: "UNKNOWN",
    ctxLatch: { ...INITIAL_LATCH, latched: "UNKNOWN" },
    _franjaTickAnterior: regionLuma(video, FRANJA_TITULO_VIDEO),
  });

  try {
    await S.processFrame(video, lienzo);
    assert.equal(S.latchedContext, "REWARD");
    assert.deepEqual(rutas, ["REWARD"]);
    assert.equal(aprendidas.length, 0);
  } finally {
    OCRRepository.workers = orig.workers;
    S.routeFrameAction = orig.ruta;
    FirmasTitulo.aprende = orig.aprende;
    pistasDelLog.recompensasAbiertas = orig.abiertas;
    Object.assign(S, {
      isScanning: orig.scanning,
      detectionLocked: orig.locked,
      _recompensaLeida: orig.recompensaLeida,
      lastHeaderText: orig.lastHeaderText,
      lastHeaderOcrTime: orig.lastHeaderOcrTime,
      lastHeaderHash: orig.lastHeaderHash,
      _headerEstable: orig.headerEstable,
      _headerCtxPrevio: orig.headerCtxPrevio,
      _cabeceraVigente: orig.cabeceraVigente,
      latchedContext: orig.latchedContext,
      ctxLatch: orig.ctxLatch,
      _franjaTickAnterior: orig.franjaTickAnterior,
    });
  }
});

test("processFrame con cabecera REWARD real y franja quieta sí aprende la firma", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { INITIAL_LATCH, FRANJA_TITULO_VIDEO } = await import("../deploy/js/utils/vision/context_latch.js");
  const { regionLuma } = await import("../deploy/js/utils/vision/frame_hash.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
  const { pistasDelLog } = await import("../deploy/js/utils/ganchos.js");

  const orig = {
    workers: OCRRepository.workers,
    ruta: S.routeFrameAction,
    aprende: FirmasTitulo.aprende,
    abiertas: pistasDelLog.recompensasAbiertas,
    scanning: S.isScanning,
    locked: S.detectionLocked,
    recompensaLeida: S._recompensaLeida,
    lastHeaderText: S.lastHeaderText,
    lastHeaderOcrTime: S.lastHeaderOcrTime,
    lastHeaderHash: S.lastHeaderHash,
    headerEstable: S._headerEstable,
    headerCtxPrevio: S._headerCtxPrevio,
    cabeceraVigente: S._cabeceraVigente,
    latchedContext: S.latchedContext,
    ctxLatch: S.ctxLatch,
    franjaTickAnterior: S._franjaTickAnterior,
  };

  const aprendidas = [];
  FirmasTitulo.aprende = (...args) => { aprendidas.push(args); };
  OCRRepository.workers = [{
    recognize: async () => ({ data: { text: "VOID FISSURE/REWARDS" } })
  }];
  S.routeFrameAction = async () => {};
  pistasDelLog.recompensasAbiertas = () => true;

  const lienzo = new FakeCanvas(16, 9);
  const video = await cabeceraConRotulo();

  Object.assign(S, {
    isScanning: true,
    detectionLocked: false,
    _recompensaLeida: false,
    lastHeaderText: null,
    lastHeaderOcrTime: 0,
    lastHeaderHash: null,
    _headerEstable: 0,
    _headerCtxPrevio: null,
    _cabeceraVigente: false,
    latchedContext: "UNKNOWN",
    ctxLatch: { ...INITIAL_LATCH, latched: "UNKNOWN" },
    _franjaTickAnterior: regionLuma(video, FRANJA_TITULO_VIDEO),
  });

  try {
    await S.processFrame(video, lienzo);
    assert.equal(S.latchedContext, "REWARD");
    assert.equal(aprendidas.length, 1);
    assert.equal(aprendidas[0][1], "VOID FISSURE/REWARDS");
    assert.equal(aprendidas[0][2], "REWARD");
  } finally {
    OCRRepository.workers = orig.workers;
    S.routeFrameAction = orig.ruta;
    FirmasTitulo.aprende = orig.aprende;
    pistasDelLog.recompensasAbiertas = orig.abiertas;
    Object.assign(S, {
      isScanning: orig.scanning,
      detectionLocked: orig.locked,
      _recompensaLeida: orig.recompensaLeida,
      lastHeaderText: orig.lastHeaderText,
      lastHeaderOcrTime: orig.lastHeaderOcrTime,
      lastHeaderHash: orig.lastHeaderHash,
      _headerEstable: orig.headerEstable,
      _headerCtxPrevio: orig.headerCtxPrevio,
      _cabeceraVigente: orig.cabeceraVigente,
      latchedContext: orig.latchedContext,
      ctxLatch: orig.ctxLatch,
      _franjaTickAnterior: orig.franjaTickAnterior,
    });
  }
});

test("con el diálogo de venta encima, el HUD y el kiosko siguen con la última cabecera con contexto", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { DucatKioskService } = await import("../deploy/js/services/scanner/ducat_kiosk.service.js");
  const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");
  const { ScannerHUD } = await import("../deploy/js/ui.components/ui_scanner_hud.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");

  const W = 640, H = 360;
  const video = { videoWidth: W, videoHeight: H, width: W, height: H, data: new Uint8ClampedArray(W * H * 4).fill(255) };
  const lienzo = new FakeCanvas(16, 9);

  let cabecera = "CB INVENTORY/DUCAT KIOSK";
  const llamadasKiosko = [];
  const contextos = [];

  const origWorkers = OCRRepository.workers;
  const origEnsureWorkers = OCRRepository.ensureWorkers;
  const origKioskProcess = DucatKioskService.process;
  const origSquadProbe = SquadService.probe;
  const origUpdateContext = ScannerHUD.updateContext;
  const origState = globalThis.state;

  OCRRepository.workers = [{ recognize: async () => ({ data: { text: cabecera } }) }];
  OCRRepository.ensureWorkers = async () => {};
  DucatKioskService.process = async (_v, h, k) => { llamadasKiosko.push([h, k]); };
  SquadService.probe = async () => false;
  ScannerHUD.updateContext = (c) => { contextos.push(c); };

  globalThis.state = { ...globalThis.state, autoScanEnabled: false, scannerModsMode: false };

  Object.assign(S, {
    isScanning: true,
    pausado: false,
    detectionLocked: false,
    latchedContext: "UNKNOWN",
    ctxLatch: { latched: "UNKNOWN", unknownCount: 0, pending: null, pendingCount: 0 },
    lastRivenContextTime: 0,
    lastHeaderText: null,
    lastHeaderOcrTime: 0,
    _ultimoRescate: Date.now(),
    _cabeceraConContexto: null,
    autoScrollStableTimer: null,
    _invQueue: { isFull: true, isBusy: false, size: 0, release() {}, clear() {} },
  });

  try {
    await S.processFrame(video, lienzo);
    assert.deepEqual(llamadasKiosko[0], ["CB INVENTORY/DUCAT KIOSK", true]);

    cabecera = "";
    S.lastHeaderOcrTime = 0;
    FirmasTitulo._clave = null;
    FirmasTitulo._catalogo = null;
    await S.processFrame(video, lienzo);

    assert.equal(S.lastHeaderText, "");
    assert.equal(S.latchedContext, "INVENTORY");
    assert.equal(contextos.at(-1), "DUCAT_KIOSK");
    assert.deepEqual(llamadasKiosko.at(-1), ["", true]);

    cabecera = "CB INVENTORY/SELL";
    S.lastHeaderOcrTime = 0;
    FirmasTitulo._clave = null;
    FirmasTitulo._catalogo = null;
    await S.processFrame(video, lienzo);

    assert.equal(contextos.at(-1), "INVENTORY");
    assert.deepEqual(llamadasKiosko.at(-1), ["CB INVENTORY/SELL", false]);
    assert.equal(DucatKioskService.enKiosco, true);

    S.lastHeaderOcrTime = 0;
    FirmasTitulo._clave = null;
    FirmasTitulo._catalogo = null;
    await S.processFrame(video, lienzo);

    assert.equal(contextos.at(-1), "INVENTORY");
    assert.deepEqual(llamadasKiosko.at(-1), ["CB INVENTORY/SELL", false]);
    assert.equal(DucatKioskService.enKiosco, false);
  } finally {
    OCRRepository.workers = origWorkers;
    OCRRepository.ensureWorkers = origEnsureWorkers;
    DucatKioskService.process = origKioskProcess;
    SquadService.probe = origSquadProbe;
    ScannerHUD.updateContext = origUpdateContext;
    globalThis.state = origState;
    if (S.autoScrollStableTimer) clearTimeout(S.autoScrollStableTimer);
    DucatKioskService.reset();
    Object.assign(S, {
      isScanning: false,
      detectionLocked: false,
      latchedContext: "UNKNOWN",
      ctxLatch: { latched: "UNKNOWN", unknownCount: 0, pending: null, pendingCount: 0 },
      autoScrollStableTimer: null,
      _invQueue: null,
      _frameZoneCache: null,
      lastHeaderText: null,
      lastHeaderOcrTime: 0,
      _cabeceraConContexto: null,
    });
  }
});

test("salir del kiosko por cabeceras vacias suelta a la tercera y olvida la lista", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { DucatKioskService } = await import("../deploy/js/services/scanner/ducat_kiosk.service.js");
  const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");
  const { ScannerHUD } = await import("../deploy/js/ui.components/ui_scanner_hud.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");

  const W = 640, H = 360;
  const video = { videoWidth: W, videoHeight: H, width: W, height: H, data: new Uint8ClampedArray(W * H * 4).fill(255) };
  const lienzo = new FakeCanvas(16, 9);

  let cabecera = "CB INVENTORY/DUCAT KIOSK";
  const llamadasKiosko = [];

  const origWorkers = OCRRepository.workers;
  const origEnsureWorkers = OCRRepository.ensureWorkers;
  const origKioskProcess = DucatKioskService.process;
  const origSquadProbe = SquadService.probe;
  const origUpdateContext = ScannerHUD.updateContext;
  const origState = globalThis.state;

  OCRRepository.workers = [{ recognize: async () => ({ data: { text: cabecera } }) }];
  OCRRepository.ensureWorkers = async () => {};
  DucatKioskService.process = async (_v, h, k) => { llamadasKiosko.push([h, k]); };
  SquadService.probe = async () => false;
  ScannerHUD.updateContext = () => {};

  globalThis.state = { ...globalThis.state, autoScanEnabled: false, scannerModsMode: false };

  Object.assign(S, {
    isScanning: true,
    pausado: false,
    detectionLocked: false,
    latchedContext: "UNKNOWN",
    ctxLatch: { latched: "UNKNOWN", unknownCount: 0, pending: null, pendingCount: 0 },
    lastRivenContextTime: 0,
    lastHeaderText: null,
    lastHeaderOcrTime: 0,
    _ultimoRescate: Date.now(),
    _cabeceraConContexto: null,
    autoScrollStableTimer: null,
    _invQueue: { isFull: true, isBusy: false, size: 0, release() {}, clear() {} },
  });

  const origOnSale = DucatKioskService.onSale;
  let ventas = 0;
  DucatKioskService.onSale = () => { ventas++; };

  try {
    await S.processFrame(video, lienzo);

    DucatKioskService.estado = { ...DucatKioskService.estado, lista: [{ name: "Vadarya Prime Receiver", qty: 2, ducats: 90 }] };
    cabecera = "";

    S.lastHeaderOcrTime = 0;
    FirmasTitulo._clave = null;
    FirmasTitulo._catalogo = null;
    await S.processFrame(video, lienzo);
    assert.deepEqual(llamadasKiosko.at(-1), ["", true]);
    assert.equal(S.latchedContext, "INVENTORY");
    assert.equal(DucatKioskService.estado.lista.length, 1);

    S.lastHeaderOcrTime = 0;
    FirmasTitulo._clave = null;
    FirmasTitulo._catalogo = null;
    await S.processFrame(video, lienzo);
    assert.deepEqual(llamadasKiosko.at(-1), ["", true]);
    assert.equal(S.latchedContext, "INVENTORY");
    assert.equal(DucatKioskService.estado.lista.length, 1);

    const lenAntes = llamadasKiosko.length;
    S.lastHeaderOcrTime = 0;
    FirmasTitulo._clave = null;
    FirmasTitulo._catalogo = null;
    await S.processFrame(video, lienzo);
    assert.equal(S.latchedContext, "UNKNOWN");
    assert.equal(llamadasKiosko.length, lenAntes);
    assert.equal(DucatKioskService.enKiosco, false);
    assert.equal(DucatKioskService.estado.lista.length, 0);

    DucatKioskService.confirmaPorLog({ piezas: 2, ducados: 90 });
    assert.equal(ventas, 0);
  } finally {
    OCRRepository.workers = origWorkers;
    OCRRepository.ensureWorkers = origEnsureWorkers;
    DucatKioskService.process = origKioskProcess;
    SquadService.probe = origSquadProbe;
    ScannerHUD.updateContext = origUpdateContext;
    globalThis.state = origState;
    DucatKioskService.onSale = origOnSale;
    DucatKioskService.reset();
    if (S.autoScrollStableTimer) clearTimeout(S.autoScrollStableTimer);
    Object.assign(S, {
      isScanning: false,
      detectionLocked: false,
      latchedContext: "UNKNOWN",
      ctxLatch: { latched: "UNKNOWN", unknownCount: 0, pending: null, pendingCount: 0 },
      autoScrollStableTimer: null,
      _invQueue: null,
      _frameZoneCache: null,
      lastHeaderText: null,
      lastHeaderOcrTime: 0,
      _cabeceraConContexto: null,
    });
  }
});

test("mientras se ve el dialogo de venta una cabecera vacia no suelta el inventario", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { DucatKioskService } = await import("../deploy/js/services/scanner/ducat_kiosk.service.js");
  const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");
  const { ScannerHUD } = await import("../deploy/js/ui.components/ui_scanner_hud.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");

  const W = 640, H = 360;
  const video = { videoWidth: W, videoHeight: H, width: W, height: H, data: new Uint8ClampedArray(W * H * 4).fill(255) };
  const lienzo = new FakeCanvas(16, 9);

  let cabecera = "CB INVENTORY/DUCAT KIOSK";
  let dialogo = false;
  const llamadasKiosko = [];
  const contextos = [];

  const origWorkers = OCRRepository.workers;
  const origEnsureWorkers = OCRRepository.ensureWorkers;
  const origKioskProcess = DucatKioskService.process;
  const origSquadProbe = SquadService.probe;
  const origUpdateContext = ScannerHUD.updateContext;
  const origState = globalThis.state;

  OCRRepository.workers = [{ recognize: async () => ({ data: { text: cabecera } }) }];
  OCRRepository.ensureWorkers = async () => {};
  DucatKioskService.process = async (_v, h, k) => {
    llamadasKiosko.push([h, k]);
    DucatKioskService.conDialogo = dialogo;
  };
  SquadService.probe = async () => false;
  ScannerHUD.updateContext = (c) => { contextos.push(c); };

  globalThis.state = { ...globalThis.state, autoScanEnabled: false, scannerModsMode: false };

  Object.assign(S, {
    isScanning: true,
    pausado: false,
    detectionLocked: false,
    latchedContext: "UNKNOWN",
    ctxLatch: { latched: "UNKNOWN", unknownCount: 0, pending: null, pendingCount: 0 },
    lastRivenContextTime: 0,
    lastHeaderText: null,
    lastHeaderOcrTime: 0,
    _ultimoRescate: Date.now(),
    _cabeceraConContexto: null,
    autoScrollStableTimer: null,
    _invQueue: { isFull: true, isBusy: false, size: 0, release() {}, clear() {} },
  });

  try {
    await S.processFrame(video, lienzo);

    dialogo = true;
    cabecera = "";
    for (let i = 0; i < 5; i++) {
      S.lastHeaderOcrTime = 0;
      FirmasTitulo._clave = null;
      FirmasTitulo._catalogo = null;
      await S.processFrame(video, lienzo);
      assert.equal(S.latchedContext, "INVENTORY");
      assert.equal(contextos.at(-1), "DUCAT_KIOSK");
      assert.deepEqual(llamadasKiosko.at(-1), ["", true]);
    }

    dialogo = false;
    const traza = [];
    for (let i = 0; i < 4; i++) {
      S.lastHeaderOcrTime = 0;
      FirmasTitulo._clave = null;
      FirmasTitulo._catalogo = null;
      await S.processFrame(video, lienzo);
      traza.push({ latched: S.latchedContext, unknownCount: S.ctxLatch.unknownCount });
    }
    assert.deepEqual(traza, [
      { latched: "INVENTORY", unknownCount: 0 },
      { latched: "INVENTORY", unknownCount: 1 },
      { latched: "INVENTORY", unknownCount: 2 },
      { latched: "UNKNOWN", unknownCount: 3 },
    ]);
  } finally {
    OCRRepository.workers = origWorkers;
    OCRRepository.ensureWorkers = origEnsureWorkers;
    DucatKioskService.process = origKioskProcess;
    SquadService.probe = origSquadProbe;
    ScannerHUD.updateContext = origUpdateContext;
    globalThis.state = origState;
    DucatKioskService.reset();
    if (S.autoScrollStableTimer) clearTimeout(S.autoScrollStableTimer);
    Object.assign(S, {
      isScanning: false,
      detectionLocked: false,
      latchedContext: "UNKNOWN",
      ctxLatch: { latched: "UNKNOWN", unknownCount: 0, pending: null, pendingCount: 0 },
      autoScrollStableTimer: null,
      _invQueue: null,
      _frameZoneCache: null,
      lastHeaderText: null,
      lastHeaderOcrTime: 0,
      _cabeceraConContexto: null,
    });
  }
});

test("releaseFrames olvida el estado del kiosko", async () => {
  const { DucatKioskService } = await import("../deploy/js/services/scanner/ducat_kiosk.service.js");
  try {
    DucatKioskService.enKiosco = true;
    DucatKioskService.conDialogo = true;
    DucatKioskService.lastHash = new Uint8Array([1, 2, 3]);
    DucatKioskService.estado = { ...DucatKioskService.estado, lista: [{ name: "Vadarya Prime Receiver", qty: 2, ducats: 90 }] };
    S.releaseFrames();
    assert.equal(DucatKioskService.enKiosco, false);
    assert.equal(DucatKioskService.conDialogo, false);
    assert.equal(DucatKioskService.lastHash, null);
    assert.equal(DucatKioskService.estado.lista.length, 0);
  } finally {
    DucatKioskService.reset();
  }
});

test("con el escáner parado un frame en vuelo no activa el kiosko", async () => {
  const { DucatKioskService } = await import("../deploy/js/services/scanner/ducat_kiosk.service.js");
  const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");
  const { ScannerHUD } = await import("../deploy/js/ui.components/ui_scanner_hud.js");

  const W = 640, H = 360;
  const video = { videoWidth: W, videoHeight: H, width: W, height: H, data: new Uint8ClampedArray(W * H * 4).fill(40) };
  const dims = { width: W, height: H, scale: 1 };
  const origKioskProcess = DucatKioskService.process;
  const origSquadProbe = SquadService.probe;
  const origUpdateContext = ScannerHUD.updateContext;
  const origIsScanning = S.isScanning;
  const origCabecera = S._cabeceraConContexto;
  const origState = globalThis.state;
  const contextos = [];
  let kRecibido = null;

  globalThis.state = { ...globalThis.state, autoScanEnabled: false, scannerModsMode: false };
  DucatKioskService.process = async (_v, _h, k) => { kRecibido = k; };
  SquadService.probe = async () => false;
  ScannerHUD.updateContext = (c) => { contextos.push(c); };

  try {
    S.isScanning = false;
    S._cabeceraConContexto = "CB INVENTORY/DUCAT KIOSK";
    DucatKioskService.reset();
    await S.routeFrameAction("INVENTORY", video, dims);
    assert.equal(kRecibido, false);
    assert.equal(DucatKioskService.enKiosco, false);
    assert.equal(contextos.at(-1), "INVENTORY");
  } finally {
    DucatKioskService.process = origKioskProcess;
    SquadService.probe = origSquadProbe;
    ScannerHUD.updateContext = origUpdateContext;
    S.isScanning = origIsScanning;
    S._cabeceraConContexto = origCabecera;
    globalThis.state = origState;
    DucatKioskService.reset();
  }
});

test("con el diálogo abierto y la página en OCR, los frames sin cabecera no sueltan el kiosko ni la lista", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { DucatKioskService } = await import("../deploy/js/services/scanner/ducat_kiosk.service.js");
  const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");
  const { ScannerHUD } = await import("../deploy/js/ui.components/ui_scanner_hud.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");

  const W = 640, H = 360;
  const video = { videoWidth: W, videoHeight: H, width: W, height: H, data: new Uint8ClampedArray(W * H * 4).fill(255) };
  const lienzo = new FakeCanvas(16, 9);

  let cabecera = "CB INVENTORY/DUCAT KIOSK";
  const llamadasKiosko = [];

  const origWorkers = OCRRepository.workers;
  const origEnsureWorkers = OCRRepository.ensureWorkers;
  const origKioskProcess = DucatKioskService.process;
  const origSquadProbe = SquadService.probe;
  const origUpdateContext = ScannerHUD.updateContext;
  const origState = globalThis.state;

  OCRRepository.workers = [{ recognize: async () => ({ data: { text: cabecera } }) }];
  OCRRepository.ensureWorkers = async () => {};
  DucatKioskService.process = async (_v, h, k) => {
    llamadasKiosko.push([h, k]);
    DucatKioskService.conDialogo = true;
  };
  SquadService.probe = async () => false;
  ScannerHUD.updateContext = () => {};

  globalThis.state = { ...globalThis.state, autoScanEnabled: false, scannerModsMode: false };

  Object.assign(S, {
    isScanning: true,
    pausado: false,
    detectionLocked: false,
    latchedContext: "UNKNOWN",
    ctxLatch: { latched: "UNKNOWN", unknownCount: 0, pending: null, pendingCount: 0 },
    lastRivenContextTime: 0,
    lastHeaderText: null,
    lastHeaderOcrTime: 0,
    _ultimoRescate: Date.now(),
    _cabeceraConContexto: null,
    autoScrollStableTimer: null,
    _invQueue: { isFull: true, isBusy: false, size: 0, release() {}, clear() {} },
  });

  try {
    await S.processFrame(video, lienzo);

    DucatKioskService.estado = { ...DucatKioskService.estado, lista: [{ name: "Vadarya Prime Receiver", qty: 2, ducats: 90 }], enDialogo: true };
    S.detectionLocked = true;
    S._invQueue = { isFull: true, isBusy: true, size: 1, release() {}, clear() {} };
    cabecera = "";

    for (let i = 0; i < 5; i++) {
      S.lastHeaderOcrTime = 0;
      FirmasTitulo._clave = null;
      FirmasTitulo._catalogo = null;
      await S.processFrame(video, lienzo);
      assert.equal(S.latchedContext, "INVENTORY");
    }

    assert.equal(llamadasKiosko.length, 1);
    assert.equal(DucatKioskService.conDialogo, true);
    assert.equal(DucatKioskService.enKiosco, true);
    assert.equal(DucatKioskService.estado.lista.length, 1);
  } finally {
    OCRRepository.workers = origWorkers;
    OCRRepository.ensureWorkers = origEnsureWorkers;
    DucatKioskService.process = origKioskProcess;
    SquadService.probe = origSquadProbe;
    ScannerHUD.updateContext = origUpdateContext;
    globalThis.state = origState;
    DucatKioskService.reset();
    if (S.autoScrollStableTimer) clearTimeout(S.autoScrollStableTimer);
    Object.assign(S, {
      isScanning: false,
      detectionLocked: false,
      latchedContext: "UNKNOWN",
      ctxLatch: { latched: "UNKNOWN", unknownCount: 0, pending: null, pendingCount: 0 },
      autoScrollStableTimer: null,
      _invQueue: null,
      _frameZoneCache: null,
      lastHeaderText: null,
      lastHeaderOcrTime: 0,
      _cabeceraConContexto: null,
    });
  }
});

test("con la cabecera ilegible y el kiosko decidido no se pone el ritmo de 3000 y la página se captura", async () => {
  const { DucatKioskService } = await import("../deploy/js/services/scanner/ducat_kiosk.service.js");
  const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");

  const W = 640, H = 360;
  const frame = (v) => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < data.length; i += 4) { data[i] = data[i + 1] = data[i + 2] = (i / 4 / W | 0) % 29 * 8 + v; data[i + 3] = 255; }
    return { videoWidth: W, videoHeight: H, width: W, height: H, data };
  };
  const video = frame(0);
  globalThis.document._registrar("live-video", video);
  const origState = globalThis.state;
  globalThis.state = { ...globalThis.state, autoScanEnabled: false, scannerModsMode: false };
  const origKioskProcess = DucatKioskService.process;
  const origSquadProbe = SquadService.probe;
  DucatKioskService.process = async () => {};
  SquadService.probe = async () => false;

  let capturas = 0;
  S._invQueue = { isFull: false, enqueue: () => { capturas++; return true; } };
  S._frameZoneCache = { key: `${W}x${H}`, zone: { x: 0, y: 0, w: W, h: H } };
  S._sampleRect = null;
  S.lastRowLums = null;
  S.autoScrollMuestra = null;
  S.sawScrollSinceScan = false;
  S.autoScrollStableTimer = null;
  S.detectionLocked = false;
  S.isScanning = true;
  S._cabeceraConContexto = "CB INVENTORY/DUCAT KIOSK";
  S.lastHeaderText = "";

  const dims = { width: W, height: H, scale: 1 };
  try {
    await S.routeFrameAction("INVENTORY", video, dims);
    await S.routeFrameAction("INVENTORY", video, dims);
    assert.equal(S.currentRate, 300);
    assert.notEqual(S.autoScrollStableTimer, null);
    await new Promise((r) => setTimeout(r, 900));
    assert.equal(capturas, 1);
  } finally {
    if (S.autoScrollStableTimer) clearTimeout(S.autoScrollStableTimer);
    S._invQueue = null;
    S._frameZoneCache = null;
    S._cabeceraConContexto = null;
    S.lastHeaderText = null;
    S.isScanning = false;
    S.autoScrollStableTimer = null;
    S.fotosSinScroll = 0;
    DucatKioskService.process = origKioskProcess;
    SquadService.probe = origSquadProbe;
    DucatKioskService.reset();
    globalThis.state = origState;
  }
});

test("si la cabecera se vuelve ilegible antes de la foto del kiosko, la foto se hace igual", async () => {
  const { DucatKioskService } = await import("../deploy/js/services/scanner/ducat_kiosk.service.js");
  const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");

  const W = 640, H = 360;
  const frame = (v) => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < data.length; i += 4) { data[i] = data[i + 1] = data[i + 2] = (i / 4 / W | 0) % 29 * 8 + v; data[i + 3] = 255; }
    return { videoWidth: W, videoHeight: H, width: W, height: H, data };
  };
  const video = frame(0);
  globalThis.document._registrar("live-video", video);
  const origState = globalThis.state;
  globalThis.state = { ...globalThis.state, autoScanEnabled: false, scannerModsMode: false };
  const origKioskProcess = DucatKioskService.process;
  const origSquadProbe = SquadService.probe;
  DucatKioskService.process = async () => {};
  SquadService.probe = async () => false;

  let capturas = 0;
  S._invQueue = { isFull: false, enqueue: () => { capturas++; return true; } };
  S._frameZoneCache = { key: `${W}x${H}`, zone: { x: 0, y: 0, w: W, h: H } };
  S._sampleRect = null;
  S.lastRowLums = null;
  S.autoScrollMuestra = null;
  S.sawScrollSinceScan = false;
  S.autoScrollStableTimer = null;
  S.detectionLocked = false;
  S.isScanning = true;
  S._cabeceraConContexto = "CB INVENTORY/DUCAT KIOSK";
  S.lastHeaderText = "CB INVENTORY/DUCAT KIOSK";

  const dims = { width: W, height: H, scale: 1 };
  try {
    await S.routeFrameAction("INVENTORY", video, dims);
    await S.routeFrameAction("INVENTORY", video, dims);
    assert.notEqual(S.autoScrollStableTimer, null);
    S.lastHeaderText = "";
    await new Promise((r) => setTimeout(r, 900));
    assert.equal(capturas, 1);
  } finally {
    if (S.autoScrollStableTimer) clearTimeout(S.autoScrollStableTimer);
    S._invQueue = null;
    S._frameZoneCache = null;
    S._cabeceraConContexto = null;
    S.lastHeaderText = null;
    S.isScanning = false;
    S.autoScrollStableTimer = null;
    S.fotosSinScroll = 0;
    DucatKioskService.process = origKioskProcess;
    SquadService.probe = origSquadProbe;
    DucatKioskService.reset();
    globalThis.state = origState;
  }
});

test("con el escáner parado, una cabecera de kiosko no evita el ritmo de 3000", async () => {
  const { DucatKioskService } = await import("../deploy/js/services/scanner/ducat_kiosk.service.js");
  const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");

  const W = 640, H = 360;
  const frame = (v) => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < data.length; i += 4) { data[i] = data[i + 1] = data[i + 2] = (i / 4 / W | 0) % 29 * 8 + v; data[i + 3] = 255; }
    return { videoWidth: W, videoHeight: H, width: W, height: H, data };
  };
  const video = frame(0);
  globalThis.document._registrar("live-video", video);
  const origState = globalThis.state;
  globalThis.state = { ...globalThis.state, autoScanEnabled: false, scannerModsMode: false };
  const origKioskProcess = DucatKioskService.process;
  const origSquadProbe = SquadService.probe;
  DucatKioskService.process = async () => {};
  SquadService.probe = async () => false;

  let capturas = 0;
  S._invQueue = { isFull: false, enqueue: () => { capturas++; return true; } };
  S._frameZoneCache = { key: `${W}x${H}`, zone: { x: 0, y: 0, w: W, h: H } };
  S._sampleRect = null;
  S.lastRowLums = null;
  S.autoScrollMuestra = null;
  S.sawScrollSinceScan = false;
  S.autoScrollStableTimer = null;
  S.detectionLocked = false;
  S.isScanning = false;
  S._cabeceraConContexto = "CB INVENTORY/DUCAT KIOSK";
  S.lastHeaderText = "CB INVENTORY/DUCAT KIOSK";

  const dims = { width: W, height: H, scale: 1 };
  try {
    await S.routeFrameAction("INVENTORY", video, dims);
    await S.routeFrameAction("INVENTORY", video, dims);
    assert.equal(S.currentRate, 3000);
    assert.equal(S.autoScrollStableTimer, null);
    await new Promise((r) => setTimeout(r, 900));
    assert.equal(capturas, 0);
  } finally {
    if (S.autoScrollStableTimer) clearTimeout(S.autoScrollStableTimer);
    S._invQueue = null;
    S._frameZoneCache = null;
    S._cabeceraConContexto = null;
    S.lastHeaderText = null;
    S.isScanning = false;
    S.autoScrollStableTimer = null;
    S.fotosSinScroll = 0;
    DucatKioskService.process = origKioskProcess;
    SquadService.probe = origSquadProbe;
    DucatKioskService.reset();
    globalThis.state = origState;
  }
});

async function paginaDelKiosko(lote, qty) {
  const M = await import("../deploy/js/services/scanner/ocr_engine.service.js");
  const { OCRService: Ocr } = await import("../deploy/js/services/scanner/ocr.service.js");
  const { VisionService } = await import("../deploy/js/services/scanner/vision.service.js");
  const origRelicMatch = Ocr.getRelicMatch;
  const origItemMatch = Ocr.getValidItemMatch;
  const origExtractCellQuantity = Ocr.extractCellQuantity;
  const origExtractBadgeByColor = VisionService.extractBadgeByColor;
  const origExtractBadgeBright = VisionService.extractBadgeBright;
  Ocr.getRelicMatch = () => null;
  Ocr.getValidItemMatch = (ws) => {
    const t = ws.join(" ");
    return t.includes("VADARYA") ? { originalName: "Vadarya Prime Receiver" } : t.includes("NIKANA") ? { originalName: "Nikana Prime Blade" } : null;
  };
  Ocr.extractCellQuantity = async () => ({ qty, raw: String(qty) });
  VisionService.extractBadgeByColor = () => null;
  VisionService.extractBadgeBright = () => null;
  try {
    return await escaneaPagina({ motor: M.MOTOR_PRECISO, lote, cols: Object.keys(lote).length });
  } finally {
    Ocr.getRelicMatch = origRelicMatch;
    Ocr.getValidItemMatch = origItemMatch;
    Ocr.extractCellQuantity = origExtractCellQuantity;
    VisionService.extractBadgeByColor = origExtractBadgeByColor;
    VisionService.extractBadgeBright = origExtractBadgeBright;
  }
}

async function enElKiosko(fn) {
  const { DucatKioskService: K } = await import("../deploy/js/services/scanner/ducat_kiosk.service.js");
  const { state } = await import("../deploy/js/state.js");
  await import("../deploy/js/scanner/live_scanner.js");
  const origPrimeInventory = state.primeInventory;
  const origSessionInventory = S.sessionInventory;
  const origQtyVotes = S.qtyVotes;
  S.sessionInventory = new Map();
  S.qtyVotes = new Map();
  K.reset();
  K.enMesa.clear();
  K.enContexto(true);
  try {
    await fn({ K, state });
  } finally {
    state.primeInventory = origPrimeInventory;
    S.sessionInventory = origSessionInventory;
    S.qtyVotes = origQtyVotes;
    K.enMesa.clear();
    K.reset();
  }
}

test("en el kiosko, una página que lee la pieza de la mesa ya bajada no toca el inventario y la venta del log la deja en 3, no en 1", async () => {
  await enElKiosko(async ({ K, state }) => {
    state.primeInventory = { "Vadarya Prime Receiver": 5 };
    K.enMesa.add("Vadarya Prime Receiver");
    const r = await paginaDelKiosko({ r0c0: ["VADARYA", "PRIME", "RECEIVER"] }, 3);
    assert.ok(r.log.some((l) => l.startsWith("[r0c0]") && l.includes("BDG: 3")), "la celda se leyó con 3");
    assert.equal(state.primeInventory["Vadarya Prime Receiver"], 5);
    assert.ok(!S.sessionInventory.has("Vadarya Prime Receiver"));
    assert.ok(!S.qtyVotes.has("Vadarya Prime Receiver"));
    K.onSale([{ name: "Vadarya Prime Receiver", qty: 2, ducats: 90 }]);
    assert.equal(state.primeInventory["Vadarya Prime Receiver"], 3);
  });
});

test("una página vieja que se termina de leer tras la venta del log no deshace el descuento", async () => {
  await enElKiosko(async ({ K, state }) => {
    state.primeInventory = { "Vadarya Prime Receiver": 5 };
    K.enMesa.add("Vadarya Prime Receiver");
    K.onSale([{ name: "Vadarya Prime Receiver", qty: 2, ducats: 90 }]);
    assert.equal(state.primeInventory["Vadarya Prime Receiver"], 3);
    const r = await paginaDelKiosko({ r0c0: ["VADARYA", "PRIME", "RECEIVER"] }, 5);
    assert.ok(r.log.some((l) => l.startsWith("[r0c0]") && l.includes("BDG: 5")));
    assert.equal(state.primeInventory["Vadarya Prime Receiver"], 3);
    assert.ok(!S.sessionInventory.has("Vadarya Prime Receiver"));
  });
});

test("una pieza que no está en la mesa sigue votando y se escribe en el inventario", async () => {
  await enElKiosko(async ({ K, state }) => {
    state.primeInventory = { "Vadarya Prime Receiver": 5, "Nikana Prime Blade": 1 };
    K.enMesa.add("Vadarya Prime Receiver");
    await paginaDelKiosko({ r0c0: ["VADARYA", "PRIME", "RECEIVER"], r0c1: ["NIKANA", "PRIME", "BLADE"] }, 3);
    assert.equal(S.sessionInventory.get("Nikana Prime Blade"), 3);
    assert.equal(S.qtyVotes.get("Nikana Prime Blade").get(3), 1);
    assert.equal(state.primeInventory["Nikana Prime Blade"], 3);
    assert.equal(state.primeInventory["Vadarya Prime Receiver"], 5);
    assert.ok(!S.sessionInventory.has("Vadarya Prime Receiver"));
  });
});

test("en el kiosko, con la mesa vaciada y una venta vista pendiente del log, la página no vota la pieza y el log la deja en 3, no en 1", async () => {
  await enElKiosko(async ({ K, state }) => {
    const origItems = state.itemsDatabase;
    const origDucats = state.ducatsDatabase;
    state.itemsDatabase = {};
    state.ducatsDatabase = {};
    try {
      state.primeInventory = { "Vadarya Prime Receiver": 5 };
      assert.equal(K.enMesa.size, 0);
      K.vendiendo = { lista: [{ name: "Vadarya Prime Receiver", qty: 2, ducats: 90 }], t: Date.now(), vista: true };
      const r = await paginaDelKiosko({ r0c0: ["VADARYA", "PRIME", "RECEIVER"] }, 3);
      assert.ok(r.log.some((l) => l.startsWith("[r0c0]") && l.includes("BDG: 3")));
      assert.equal(state.primeInventory["Vadarya Prime Receiver"], 5);
      assert.ok(!S.sessionInventory.has("Vadarya Prime Receiver"));
      assert.ok(!S.qtyVotes.has("Vadarya Prime Receiver"));
      K.confirmaPorLog({ piezas: 2, ducados: 90 });
      assert.equal(state.primeInventory["Vadarya Prime Receiver"], 3);
      assert.equal(K.vendiendo, null);
    } finally {
      state.itemsDatabase = origItems;
      state.ducatsDatabase = origDucats;
      K.vendiendo = null;
    }
  });
});

async function capturaConBusqueda(lee, fn) {
  const { BusquedaInventarioService } = await import("../deploy/js/services/scanner/busqueda_inventario.service.js");
  const { ScannerHUD } = await import("../deploy/js/ui.components/ui_scanner_hud.js");
  const { DucatKioskService } = await import("../deploy/js/services/scanner/ducat_kiosk.service.js");
  const W = 640, H = 360;
  const data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < data.length; i += 4) { data[i] = data[i + 1] = data[i + 2] = (i / 4 / W | 0) % 29 * 8; data[i + 3] = 255; }
  const video = { videoWidth: W, videoHeight: H, width: W, height: H, data };
  const orig = { lee: BusquedaInventarioService.lee, hud: ScannerHUD.updateScrollStatus, kiosko: DucatKioskService.process, state: globalThis.state };
  globalThis.document._registrar("live-video", video);
  BusquedaInventarioService.lee = lee;
  ScannerHUD.updateScrollStatus = () => {};
  DucatKioskService.process = async () => {};
  globalThis.state = { ...globalThis.state, autoScanEnabled: true, scannerModsMode: false };
  const encoladas = [];
  S._invQueue = { isFull: false, clear() {}, release() {}, enqueue: (_c, _x, _y, _w, _h, meta) => { encoladas.push(meta); return true; } };
  S._frameZoneCache = { key: `${W}x${H}`, zone: { x: 0, y: 0, w: W, h: H } };
  Object.assign(S, { _sampleRect: null, lastRowLums: null, autoScrollMuestra: null, sawScrollSinceScan: false, fotosSinScroll: 0, autoScrollStableTimer: null, detectionLocked: false, isScanning: true, lastHeaderText: "CB INVENTORY/DUCAT KIOSK" });
  const dims = { width: W, height: H, scale: 1 };
  try {
    await S.routeFrameAction("INVENTORY", video, dims);
    await S.routeFrameAction("INVENTORY", video, dims);
    await new Promise((r) => setTimeout(r, 900));
    await fn(encoladas);
  } finally {
    if (typeof S.autoScrollStableTimer !== "string") clearTimeout(S.autoScrollStableTimer);
    Object.assign(S, { autoScrollStableTimer: null, _invQueue: null, _frameZoneCache: null, autoScrollMuestra: null, fotosSinScroll: 0, detectionLocked: false, isScanning: false });
    BusquedaInventarioService.lee = orig.lee;
    ScannerHUD.updateScrollStatus = orig.hud;
    DucatKioskService.process = orig.kiosko;
    globalThis.state = orig.state;
  }
}

const BRONCO = Object.freeze({ tipo: "piezas", texto: "bronco" });

test("la búsqueda leída viaja con la página a la cola", async () => {
  await capturaConBusqueda(async () => BRONCO, (encoladas) => {
    assert.equal(encoladas.length, 1);
    assert.deepEqual(encoladas[0].busqueda, { ...BRONCO, aspecto: 16 / 9 });
  });
});

test("si el escáner se para mientras se lee la búsqueda no se encola nada y la captura no queda colgada", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const origWorkers = OCRRepository.workers;
  let suelta;
  try {
    await capturaConBusqueda(() => new Promise((r) => { suelta = r; }), async (encoladas) => {
      assert.ok(suelta, "la búsqueda se está leyendo");
      assert.equal(encoladas.length, 0);
      OCRRepository.workers = [];
      S.stop();
      suelta(BRONCO);
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(encoladas.length, 0);
      assert.equal(S.autoScrollStableTimer, null);
    });
  } finally {
    OCRRepository.workers = origWorkers;
  }
});

test("un tick del bucle mientras se lee la búsqueda no tira la captura", async () => {
  let suelta;
  await capturaConBusqueda(() => new Promise((r) => { suelta = r; }), async (encoladas) => {
    assert.ok(suelta, "la búsqueda se está leyendo");
    S._gen++;
    suelta(BRONCO);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(encoladas.length, 1);
    assert.deepEqual(encoladas[0].busqueda, { ...BRONCO, aspecto: 16 / 9 });
    assert.equal(S.autoScrollStableTimer, null);
  });
});

test("si un scroll cambia la captura mientras se lee la búsqueda, se respeta la nueva", async () => {
  let suelta;
  await capturaConBusqueda(() => new Promise((r) => { suelta = r; }), async (encoladas) => {
    assert.ok(suelta, "la búsqueda se está leyendo");
    S.autoScrollStableTimer = "otra";
    suelta(BRONCO);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(encoladas.length, 0);
    assert.equal(S.autoScrollStableTimer, "otra");
  });
});

test("abreRecompensas sale pronto con token prohibido sin marcar recompensa prime ni grabar ni mutar ítems", async () => {
  const { RelicScreenService } = await import("../deploy/js/services/scanner/relic_screen.service.js");
  const { DebugRecorder } = await import("../deploy/js/services/scanner/debug_recorder.service.js");
  const { ScannerModal } = await import("../deploy/js/ui.components/ui_scanner_modal.js");
  const orig = {
    record: DebugRecorder.record,
    open: ScannerModal.open,
    locked: S.detectionLocked,
    leida: S._recompensaLeida,
    enMision: S._recompensasEnMision,
    sinResultado: S.lastRewardNoResult,
  };
  let grabados = 0, abiertos = 0;
  DebugRecorder.record = () => { grabados++; };
  ScannerModal.open = () => { abiertos++; };
  RelicScreenService.reset();
  S.detectionLocked = false;
  S._recompensaLeida = false;
  S._recompensasEnMision = false;
  const item = { name: "Braton Prime Barrel", owned: 1, crafted: false, xPos: 100 };
  const frame = { toDataURL: () => "data:image/jpeg;base64," };
  const dims = { width: 1280, height: 720, scale: 1 };
  try {
    S.abreRecompensas(frame, dims, {
      result: { rawOcr: "MISSION COMPLETE Braton Prime Barrel", namesRaw: "", foundItems: [item], ocrCanvas: { width: 200 }, namesCanvas: null },
      usado: null,
      bandHash: "h1",
      primerRecorte: "fijo",
      cabecera: "VOID FISSURE/REWARDS",
    });
    assert.equal(RelicScreenService.huboRecompensaPrime, false);
    assert.equal(grabados, 0);
    assert.equal(abiertos, 0);
    assert.equal(item.xPos, 100);
    assert.equal(S.detectionLocked, false);

    S.abreRecompensas(frame, dims, {
      result: { rawOcr: "Braton Prime Barrel", namesRaw: "", foundItems: [item], ocrCanvas: { width: 200 }, namesCanvas: null },
      usado: null,
      bandHash: "h1",
      primerRecorte: "fijo",
      cabecera: "VOID FISSURE/REWARDS",
    });
    assert.equal(grabados, 1);
    assert.equal(abiertos, 1);
    assert.equal(S.detectionLocked, true);
    assert.notEqual(item.xPos, 100);
  } finally {
    DebugRecorder.record = orig.record;
    ScannerModal.open = orig.open;
    S.detectionLocked = orig.locked;
    S._recompensaLeida = orig.leida;
    S._recompensasEnMision = orig.enMision;
    S.lastRewardNoResult = orig.sinResultado;
    RelicScreenService.reset();
  }
});

test("releaseFrames cancela autoScrollStableTimer y lo deja a null", async () => {
  let disparo = false;
  S.autoScrollStableTimer = setTimeout(() => { disparo = true; }, 20);
  try {
    S.releaseFrames();
    assert.equal(S.autoScrollStableTimer, null);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(disparo, false);
  } finally {
    if (S.autoScrollStableTimer) clearTimeout(S.autoScrollStableTimer);
    S.autoScrollStableTimer = null;
  }
});

test("ARCANE_DISSOLUTION mantiene el contexto con modal oscuro+centro brillante y lo suelta sin modal", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");
  const { ScannerHUD } = await import("../deploy/js/ui.components/ui_scanner_hud.js");
  const orig = {
    workers: OCRRepository.workers,
    ensure: OCRRepository.ensureWorkers,
    probe: SquadService.probe,
    update: ScannerHUD.updateContext,
    isScanning: S.isScanning,
    pausado: S.pausado,
    locked: S.detectionLocked,
    lastRiven: S.lastRivenContextTime,
    latched: S.latchedContext,
    ctxLatch: S.ctxLatch,
    arcanoT: S._arcanoT,
    lastHeaderText: S.lastHeaderText,
    lastHeaderHash: S.lastHeaderHash,
    lastHeaderOcrTime: S.lastHeaderOcrTime,
    ultimoRescate: S._ultimoRescate,
    state: globalThis.state,
  };
  const W = 640, H = 360;
  const creaFrame = (brilloTitulo, brilloCentro) => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const esTitulo = y < H * 0.12 && x < W * 0.45;
        const esCentro = y >= H * 0.28 && y <= H * 0.72 && x >= W * 0.30 && x <= W * 0.70;
        const v = esTitulo ? brilloTitulo : (esCentro ? brilloCentro : 20);
        data[i] = data[i + 1] = data[i + 2] = v;
        data[i + 3] = 255;
      }
    }
    return { videoWidth: W, videoHeight: H, width: W, height: H, data };
  };
  const lienzo = { width: 100, height: 30, getContext: () => ({ drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(100 * 30 * 4) }), putImageData() {} }) };
  let headerOcr = "RANDOM SCREEN";
  OCRRepository.workers = [{ recognize: async () => ({ data: { text: headerOcr } }) }];
  OCRRepository.ensureWorkers = async () => {};
  SquadService.probe = async () => false;
  ScannerHUD.updateContext = () => {};
  globalThis.state = { ...globalThis.state, autoScanEnabled: false, scannerModsMode: false };

  try {
    Object.assign(S, {
      isScanning: true,
      pausado: false,
      detectionLocked: false,
      lastRivenContextTime: 0,
      _ultimoRescate: Date.now(),
      latchedContext: "ARCANE_DISSOLUTION",
      ctxLatch: { latched: "ARCANE_DISSOLUTION", unknownCount: 0, pending: null, pendingCount: 0 },
      _arcanoT: Date.now(),
      lastHeaderText: "ARCANE DISSOLUTION",
      lastHeaderHash: null,
      lastHeaderOcrTime: 0,
    });
    const frameModal = creaFrame(30, 180);
    for (let i = 0; i < 4; i++) {
      S.lastHeaderOcrTime = 0;
      await S.processFrame(frameModal, lienzo);
    }
    assert.equal(S.latchedContext, "ARCANE_DISSOLUTION");

    S.autoScrollStableTimer = null;
    await S.routeFrameAction("ARCANE_DISSOLUTION", frameModal, { width: W, height: H, scale: 1 });
    assert.equal(S.autoScrollStableTimer, null);

    const frameOscuro = creaFrame(30, 30);
    for (let i = 0; i < 4; i++) {
      S.lastHeaderOcrTime = 0;
      await S.processFrame(frameOscuro, lienzo);
    }
    assert.equal(S.latchedContext, "UNKNOWN");

    Object.assign(S, {
      isScanning: true,
      pausado: false,
      detectionLocked: false,
      lastRivenContextTime: 0,
      _ultimoRescate: Date.now(),
      latchedContext: "ARCANE_DISSOLUTION",
      ctxLatch: { latched: "ARCANE_DISSOLUTION", unknownCount: 0, pending: null, pendingCount: 0 },
      _arcanoT: Date.now(),
      lastHeaderText: "ARCANE DISSOLUTION",
      lastHeaderHash: null,
      lastHeaderOcrTime: 0,
    });
    const frameOtra = creaFrame(180, 180);
    for (let i = 0; i < 4; i++) {
      S.lastHeaderOcrTime = 0;
      await S.processFrame(frameOtra, lienzo);
    }
    assert.equal(S.latchedContext, "UNKNOWN");
  } finally {
    OCRRepository.workers = orig.workers;
    OCRRepository.ensureWorkers = orig.ensure;
    SquadService.probe = orig.probe;
    ScannerHUD.updateContext = orig.update;
    Object.assign(S, {
      isScanning: orig.isScanning,
      pausado: orig.pausado,
      detectionLocked: orig.locked,
      lastRivenContextTime: orig.lastRiven,
      _ultimoRescate: orig.ultimoRescate,
      latchedContext: orig.latched,
      ctxLatch: orig.ctxLatch,
      _arcanoT: orig.arcanoT,
      lastHeaderText: orig.lastHeaderText,
      lastHeaderHash: orig.lastHeaderHash,
      lastHeaderOcrTime: orig.lastHeaderOcrTime,
      autoScrollStableTimer: null,
    });
    globalThis.state = orig.state;
  }
});

test("anchoRejilla recorta la lista lateral y el overlay en contextos de arcanos", () => {
  const orig = { latched: S.latchedContext, header: S.lastHeaderText };
  try {
    S.lastHeaderText = "ARCANE DISSOLUTION";
    S.latchedContext = "ARCANE_DISSOLUTION";
    assert.equal(S.anchoRejilla(2000), 1430);
    S.lastHeaderText = "INVENTORY";
    S.latchedContext = "INVENTORY_ARCANES";
    assert.equal(S.anchoRejilla(2000), 1430);
    S.latchedContext = "INVENTORY";
    assert.equal(S.anchoRejilla(2000), 2000);
  } finally {
    S.latchedContext = orig.latched;
    S.lastHeaderText = orig.header;
  }
});

test("en arcanos, si una celda sin leer cambia y se asienta, se recaptura aunque vista sea true y fotosSinScroll esté al tope", async () => {
  const { DucatKioskService } = await import("../deploy/js/services/scanner/ducat_kiosk.service.js");
  const { ScannerHUD } = await import("../deploy/js/ui.components/ui_scanner_hud.js");
  const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");
  const { firmaTexto } = await import("../deploy/js/utils/vision/frame_hash.js");
  const { firmaDePagina } = await import("../deploy/js/utils/vision/firma_pagina.js");
  const { decodePng } = await import("./_helpers/png.mjs");
  const img = decodePng(readFileSync(new URL("./_fixtures/inventory_arcanes_1920x1080.png", import.meta.url)));
  const W = img.width, H = img.height;
  const lienzo = (cambia) => {
    const data = new Uint8ClampedArray(img.data);
    cambia?.(data);
    return { videoWidth: W, videoHeight: H, width: W, height: H, data };
  };
  const calib = { gridX: 70, gridY: 182, cellW: 207, cellH: 222, cols: 6, rows: 4 };
  const zona = { x: 0, y: 0, w: W, h: H };
  const tira = { x: (70 + 3 * 207) / W, y: (182 + 3 * 222 + 0.58 * 222) / H, w: 207 / W, h: (0.26 * 222) / H };
  const tapada = lienzo((d) => {
    for (let y = 975; y < 1030; y++) {
      for (let x = 691; x < 898; x++) {
        const i = (y * W + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = 15;
      }
    }
  });
  const limpia = lienzo();
  const orig = {
    hud: ScannerHUD.updateScrollStatus,
    kiosk: DucatKioskService.process,
    probe: SquadService.probe,
    queue: S._invQueue,
    zone: S._frameZoneCache,
    calib: S._autoCalibCache,
    state: globalThis.state,
  };
  ScannerHUD.updateScrollStatus = () => {};
  DucatKioskService.process = async () => {};
  SquadService.probe = async () => false;
  globalThis.state = { ...globalThis.state, autoScanEnabled: true, scannerModsMode: false };
  let capturas = 0;
  S._invQueue = { isFull: false, enqueue: () => { capturas++; return true; } };
  S._frameZoneCache = { key: `${W}x${H}`, zone: zona };
  S._autoCalibCache = { key: "arcanos-faltan", calib };
  const muestraTapada = firmaDePagina(tapada, null, calib, zona, W, H);
  Object.assign(S, {
    _sampleRect: null,
    lastRowLums: null,
    autoScrollMuestra: muestraTapada,
    _firmaTope: muestraTapada,
    _pendienteTope: null,
    _celdasSinLeer: { tiras: [tira], firma: firmaTexto(tapada, [tira]) },
    _pendienteFaltan: null,
    sawScrollSinceScan: false,
    fotosSinScroll: 3,
    autoScrollStableTimer: null,
    detectionLocked: true,
    isScanning: true,
    lastHeaderText: "ARCANE DISSOLUTION",
    latchedContext: "ARCANE_DISSOLUTION",
    _arcanoT: 0,
  });
  const dims = { width: W, height: H, scale: 1 };
  try {
    globalThis.document._registrar("live-video", tapada);
    await S.routeFrameAction("ARCANE_DISSOLUTION", tapada, dims);
    await S.routeFrameAction("ARCANE_DISSOLUTION", tapada, dims);
    assert.equal(capturas, 0);
    globalThis.document._registrar("live-video", limpia);
    await S.routeFrameAction("ARCANE_DISSOLUTION", limpia, dims);
    assert.equal(capturas, 0);
    await S.routeFrameAction("ARCANE_DISSOLUTION", limpia, dims);
    assert.equal(S.sawScrollSinceScan, false);
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(capturas, 1);
  } finally {
    if (S.autoScrollStableTimer) { clearTimeout(S.autoScrollStableTimer); S.autoScrollStableTimer = null; }
    ScannerHUD.updateScrollStatus = orig.hud;
    DucatKioskService.process = orig.kiosk;
    SquadService.probe = orig.probe;
    S._invQueue = orig.queue;
    S._frameZoneCache = orig.zone;
    S._autoCalibCache = orig.calib;
    globalThis.state = orig.state;
    Object.assign(S, {
      autoScrollMuestra: null,
      _firmaTope: null,
      _pendienteTope: null,
      _celdasSinLeer: null,
      _pendienteFaltan: null,
      fotosSinScroll: 0,
      detectionLocked: false,
      isScanning: false,
      sawScrollSinceScan: false,
    });
  }
});

test("processFrame distingue LOID_COLLECTIONS de ARCANE_DISSOLUTION por la categoría cuando se pierde LOID/", async () => {
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
  const W = 640, H = 360;
  const frame = { videoWidth: W, videoHeight: H, width: W, height: H, data: new Uint8ClampedArray(W * H * 4).fill(30) };
  const orig = {
    fetch: globalThis.fetch,
    workers: OCRRepository.workers,
    ruta: S.routeFrameAction,
    isScanning: S.isScanning,
    detectionLocked: S.detectionLocked,
    pausado: S.pausado,
    latched: S.latchedContext,
    ctxLatch: S.ctxLatch,
    lastHeaderText: S.lastHeaderText,
    lastHeaderHash: S.lastHeaderHash,
    lastHeaderOcrTime: S.lastHeaderOcrTime,
    franjaTick: S._franjaTickAnterior,
    catHash: S._categoriaHash,
    catTexto: S._categoriaTexto,
    arcanoT: S._arcanoT,
    rivenTime: S.lastRivenContextTime,
  };
  globalThis.fetch = async (url, ...rest) => (
    String(url).includes("arcanes_vosfor.json")
      ? { ok: true, json: async () => ({ arcanes: {}, tradables: {}, packs: [] }) }
      : orig.fetch(url, ...rest)
  );
  let categoria = "ALL";
  const vc = new FakeCanvas(16, 9);
  OCRRepository.workers = [{
    recognize: async (img) => ({
      data: { text: img === vc ? "es ARCANE DISSOLUTION" : categoria },
    }),
  }];
  S.routeFrameAction = async () => {};
  const corre = async (cat) => {
    categoria = cat;
    Object.assign(S, {
      isScanning: true,
      detectionLocked: false,
      pausado: false,
      latchedContext: "UNKNOWN",
      ctxLatch: { latched: "UNKNOWN", unknownCount: 0, pending: null, pendingCount: 0 },
      lastHeaderText: null,
      lastHeaderHash: null,
      lastHeaderOcrTime: 0,
      _franjaTickAnterior: null,
      _categoriaHash: null,
      _categoriaTexto: "",
      _arcanoT: 0,
      lastRivenContextTime: 0,
    });
    await S.processFrame(frame, vc);
    return S.latchedContext;
  };
  try {
    assert.equal(await corre("ALL"), "LOID_COLLECTIONS");
    assert.equal(await corre("TODO"), "LOID_COLLECTIONS");
    assert.equal(await corre("ARCANES"), "ARCANE_DISSOLUTION");
    await new Promise((r) => setTimeout(r, 0));
  } finally {
    globalThis.fetch = orig.fetch;
    OCRRepository.workers = orig.workers;
    S.routeFrameAction = orig.ruta;
    Object.assign(S, {
      isScanning: orig.isScanning,
      detectionLocked: orig.detectionLocked,
      pausado: orig.pausado,
      latchedContext: orig.latched,
      ctxLatch: orig.ctxLatch,
      lastHeaderText: orig.lastHeaderText,
      lastHeaderHash: orig.lastHeaderHash,
      lastHeaderOcrTime: orig.lastHeaderOcrTime,
      _franjaTickAnterior: orig.franjaTick,
      _categoriaHash: orig.catHash,
      _categoriaTexto: orig.catTexto,
      _arcanoT: orig.arcanoT,
      lastRivenContextTime: orig.rivenTime,
    });
  }
});

test("INVENTORY_ARCANES does not skip row 0 when badges(0) === 0 and sy < 0 with hud unknown, and reads rank even when qty >= 2", async () => {
  const { VisionService } = await import("../deploy/js/services/scanner/vision.service.js");
  const { OCRService } = await import("../deploy/js/services/scanner/ocr.service.js");
  const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
  const { PaddleRepository } = await import("../deploy/js/repositories/paddle.repository.js");
  const { ScannerHUD } = await import("../deploy/js/ui.components/ui_scanner_hud.js");
  const M = await import("../deploy/js/services/scanner/ocr_engine.service.js");
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");

  const orig = {
    detect: VisionService.detectGridAutoCalib,
    build: VisionService.buildAutoGrid,
    cands: VisionService.pageNameColorCandidates,
    qty: OCRService.extractCellQuantity,
    workers: OCRRepository.workers,
    ensure: OCRRepository.ensureWorkers,
    warm: PaddleRepository.warmUp,
    service: PaddleRepository._service,
    fallo: PaddleRepository.ultimoFallo,
    lote: PaddleRepository.recognizeStripWords,
    scroll: ScannerHUD.updateScrollStatus,
    items: ScannerHUD.updateDetectedItems,
    open: ScannerHUD.isDebugOpen,
    tabla: S.tablaArcanos,
    onPaginaArcanos: S.onPaginaArcanos,
    zone: S._frameZoneCache,
    calib: S._autoCalibCache,
    tema: S._temaCache,
    nameColor: S._nameColorCache,
    reintentado: S._gridReintentado,
    locked: S.detectionLocked,
    header: S.lastHeaderText,
    latched: S.latchedContext,
    descartada: S._arcanosDescartada,
  };
  const cellW = 207, cellH = 222, cols = 2, rows = 2, W = 500, H = 500;
  VisionService.detectGridAutoCalib = () => ({ gridZone: { x: 0, y: 0, w: W, h: H }, cellW, cellH, cols, rows, auto: true });
  VisionService.buildAutoGrid = () => ({
    cellRects: [
      { r: 0, c: 0, sx: 0, sy: -20 },
      { r: 0, c: 1, sx: cellW, sy: -20 },
      { r: 1, c: 0, sx: 0, sy: cellH - 20 },
      { r: 1, c: 1, sx: cellW, sy: cellH - 20 },
    ],
    cellW, cellH, cols, rows,
  });
  VisionService.pageNameColorCandidates = () => [[255, 255, 255]];
  OCRService.extractCellQuantity = async () => ({ qty: 2, raw: "2" });
  OCRRepository.workers = [{ recognize: async () => ({ data: { words: [] } }) }];
  OCRRepository.ensureWorkers = async () => {};
  PaddleRepository.warmUp = async () => ({});
  PaddleRepository._service = {};
  PaddleRepository.ultimoFallo = null;
  PaddleRepository.recognizeStripWords = async () => new Map([
    ["r0c0", ["ARCANE", "GRACE"]],
    ["r0c1", ["ARCANE", "ENERGIZE"]],
    ["r1c0", null],
    ["r1c1", null],
  ]);
  ScannerHUD.updateScrollStatus = () => {};
  ScannerHUD.updateDetectedItems = () => {};
  ScannerHUD.isDebugOpen = () => false;
  M.aplicaMotor(M.MOTOR_PRECISO);
  const cvs = new FakeCanvas(W, H);
  const ctx = cvs.getContext("2d");
  const imgData = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) };
  for (let i = 0; i < imgData.data.length; i += 4) {
    imgData.data[i] = 20;
    imgData.data[i + 1] = 20;
    imgData.data[i + 2] = 24;
    imgData.data[i + 3] = 255;
  }
  const cx = cellW * 0.5;
  const baseY = Math.round(-20 + cellH * 0.875);
  const dx = cellW * 0.0975;
  const startX = cx - 2 * dx;
  const radius = Math.max(5, Math.round(cellW * 0.036));
  for (let k = 0; k < 5; k++) {
    const px = Math.round(startX + k * dx);
    for (let oy = -radius; oy <= radius; oy++) {
      for (let ox = -radius; ox <= radius; ox++) {
        if (Math.abs(ox) + Math.abs(oy) > radius) continue;
        const idx = ((baseY + oy) * W + (px + ox)) * 4;
        imgData.data[idx] = 245;
        imgData.data[idx + 1] = 227;
        imgData.data[idx + 2] = 173;
      }
    }
  }
  for (let y = 40; y < 80; y++) {
    for (let x = cellW + 60; x < cellW + 120; x++) {
      const idx = (y * W + x) * 4;
      imgData.data[idx] = 180;
      imgData.data[idx + 1] = 180;
      imgData.data[idx + 2] = 190;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  let arcanos = null;
  Object.assign(S, {
    _frameZoneCache: null,
    _autoCalibCache: null,
    _temaCache: { key: `${W}x${H}`, theme: { name: "Default", r: 227, g: 128, b: 20, actualR: 227, actualG: 128, actualB: 20 } },
    _nameColorCache: null,
    _gridReintentado: true,
    _arcanosDescartada: false,
    detectionLocked: false,
    lastHeaderText: "INVENTORY/SELL",
    latchedContext: "INVENTORY_ARCANES",
    tablaArcanos: { arcane_grace: ["Arcane Grace", "Gracia Arcana", 5], arcane_energize: ["Arcane Energize", "Energización Arcana", 5] },
    onPaginaArcanos: (lista) => { arcanos = lista; },
  });
  try {
    await S.processInventoryGrid(cvs, W, H, 1);
    assert.ok(Array.isArray(arcanos));
    assert.equal(arcanos.length, 2);
    assert.equal(arcanos[0].r, 0);
    assert.equal(arcanos[0].qty, 2);
    assert.equal(arcanos[0].rank, 5);
    assert.equal(arcanos[1].r, 0);
    assert.equal(arcanos[1].qty, 2);
    assert.equal(arcanos[1].rank, null);

    arcanos = null;
    Object.assign(S, {
      lastHeaderText: "+ ARCANES",
      latchedContext: "ARCANES_CONSOLE",
      _autoCalibCache: null,
      _arcanosDescartada: false,
      detectionLocked: false,
    });
    assert.equal(S.anchoRejilla(1920), Math.round(1920 * 0.595));
    await S.processInventoryGrid(cvs, W, H, 1);
    assert.ok(Array.isArray(arcanos));
    assert.equal(arcanos.length, 2);
    assert.equal(arcanos[0].r, 0);
    assert.equal(arcanos[0].rank, 5);
    assert.equal(arcanos[1].r, 0);
    assert.equal(arcanos[1].rank, null);
  } finally {
    Object.assign(VisionService, { detectGridAutoCalib: orig.detect, buildAutoGrid: orig.build, pageNameColorCandidates: orig.cands });
    Object.assign(OCRService, { extractCellQuantity: orig.qty });
    Object.assign(OCRRepository, { workers: orig.workers, ensureWorkers: orig.ensure });
    Object.assign(PaddleRepository, { warmUp: orig.warm, _service: orig.service, ultimoFallo: orig.fallo, recognizeStripWords: orig.lote });
    Object.assign(ScannerHUD, { updateScrollStatus: orig.scroll, updateDetectedItems: orig.items, isDebugOpen: orig.open });
    Object.assign(S, {
      tablaArcanos: orig.tabla,
      onPaginaArcanos: orig.onPaginaArcanos,
      _frameZoneCache: orig.zone,
      _autoCalibCache: orig.calib,
      _temaCache: orig.tema,
      _nameColorCache: orig.nameColor,
      _gridReintentado: orig.reintentado,
      detectionLocked: orig.locked,
      lastHeaderText: orig.header,
      latchedContext: orig.latched,
      _arcanosDescartada: orig.descartada,
    });
    M.aplicaMotor(M.MOTOR_CLASICO);
  }
});

test("cambiar de ARCANES_CONSOLE a INVENTORY invalida _frameZoneCache y _autoCalibCache en releaseFrames y enqueueInventoryPage", async () => {
  const { FakeCanvas } = await import("./_helpers/fake-canvas.mjs");
  const { VisionService } = await import("../deploy/js/services/scanner/vision.service.js");
  const W = 1920, H = 1080;
  const snapshot = new FakeCanvas(W, H);
  const dims = { width: W, height: H, scale: 1 };
  const orig = {
    detect: VisionService.detectGridAutoCalib,
    latched: S.latchedContext,
    header: S.lastHeaderText,
    zone: S._frameZoneCache,
    lista: S._zonaDeLista,
    calib: S._autoCalibCache,
    queue: S._invQueue,
    catHash: S._categoriaHash,
    catText: S._categoriaTexto,
  };
  const widthsSeen = [];
  VisionService.detectGridAutoCalib = (_s, _w, _h, maxW) => {
    widthsSeen.push(maxW);
    return { gridZone: { x: 40, y: 240, w: maxW - 80, h: 660 }, cellW: 207, cellH: 222, cols: 4, rows: 3 };
  };
  S._invQueue = { isFull: false, enqueue: () => true, release() {} };
  try {
    S.latchedContext = "ARCANES_CONSOLE";
    S.lastHeaderText = "+ ARCANES";
    S._frameZoneCache = null;
    S._zonaDeLista = null;
    S._autoCalibCache = { key: `${W}x${H}`, calib: { cellW: 207 } };
    S._categoriaHash = new Uint8Array(4);
    S._categoriaTexto = "ARCANES";

    S.enqueueInventoryPage(snapshot, dims);
    assert.equal(S._frameZoneCache.ancho, Math.round(W * 0.595));

    S.latchedContext = "INVENTORY";
    S.lastHeaderText = "INVENTORY/SELL";
    S.enqueueInventoryPage(snapshot, dims);
    assert.deepEqual(widthsSeen, [Math.round(W * 0.595), W]);
    assert.equal(S._frameZoneCache.ancho, W);

    S.releaseFrames();
    assert.equal(S._frameZoneCache, null);
    assert.equal(S._zonaDeLista, null);
    assert.equal(S._autoCalibCache, null);
    assert.equal(S._categoriaHash, null);
    assert.equal(S._categoriaTexto, null);
  } finally {
    VisionService.detectGridAutoCalib = orig.detect;
    S.latchedContext = orig.latched;
    S.lastHeaderText = orig.header;
    S._frameZoneCache = orig.zone;
    S._zonaDeLista = orig.lista;
    S._autoCalibCache = orig.calib;
    S._invQueue = orig.queue;
    S._categoriaHash = orig.catHash;
    S._categoriaTexto = orig.catText;
  }
});
