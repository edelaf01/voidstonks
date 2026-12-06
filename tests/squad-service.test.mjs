import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { installFakeDocument, FakeCanvas } from "./_helpers/fake-canvas.mjs";

// vision.service.js creates canvases on import: the fake document must come first
installFakeDocument();
const { SquadService } = await import("../deploy/js/services/scanner/squad.service.js");
const { collectWords } = await import("../deploy/js/utils/vision/ocr_words.js");
const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
const { state } = await import("../deploy/js/state.js");

const MENU_OK = "RESUME\nCHALLENGES\nABILITIES\nABORT MISSION";
const MENU_NO = "PROFILE\nOPTIONS\nEXIT";

const RELIC_WORDS = ["Neo", "N12", "Relic", "(Radiant)"].map((text, i) => ({
  text, bbox: { x0: 100 + i * 70, x1: 100 + i * 70 + 52, y0: 200, y1: 225 },
}));

function fakeVideo(tint = 40, { menu = true } = {}) {
  const W = 320, H = 180;
  const cvs = new FakeCanvas(W, H);
  for (let i = 0; i < cvs.data.length; i += 4) {
    cvs.data[i] = tint; cvs.data[i + 1] = tint; cvs.data[i + 2] = tint; cvs.data[i + 3] = 255;
  }
  if (menu) pintaMenuPausa(cvs, W, H);
  cvs.videoWidth = W;
  cvs.videoHeight = H;
  return cvs;
}
function pintaMenuPausa(cvs, W, H) {
  const pinta = (x0, x1, y0, y1, rgb) => {
    for (let y = Math.floor(y0); y < Math.floor(y1); y++) for (let x = Math.floor(x0); x < Math.floor(x1); x++) {
      const i = (y * W + x) * 4; cvs.data[i] = rgb[0]; cvs.data[i + 1] = rgb[1]; cvs.data[i + 2] = rgb[2];
    }
  };
  pinta(0.10 * W, 0.45 * W, 0.25 * H, 0.85 * H, [10, 10, 10]);
  for (let k = 0; k < 9; k++) pinta(0.13 * W, 0.30 * W, (0.31 + k * 0.0546) * H, (0.31 + k * 0.0546 + 0.03) * H, [255, 120, 0]);
}

let calls;
function scriptOCR(menuText, words = RELIC_WORDS) {
  calls = [];
  OCRRepository.workers = [{ id: "fake" }];
  OCRRepository.recognize = async (_worker, _canvas, _opts, output) => {
    calls.push(output?.blocks ? "strip" : "menu");
    return output?.blocks ? { data: { words } } : { data: { text: menuText } };
  };
}

beforeEach(() => {
  state.allRelicNames = ["Neo N12", "Neo V11"];
  state.relicsDatabase = {
    "Neo N12": [
      { name: "Forma Blueprint", chance: 25.33, ducats: 0 },
      { name: "Braton Prime Stock", chance: 25.33, ducats: 15 },
      { name: "Braton Prime Receiver", chance: 25.33, ducats: 15 },
      { name: "Ash Prime Systems", chance: 11, ducats: 45 },
      { name: "Ash Prime Chassis", chance: 11, ducats: 45 },
      { name: "Nautilus Prime Carapace", chance: 2, ducats: 100 },
    ],
  };
  state.setsDatabase = { "Ash Prime": ["Ash Prime Systems", "Ash Prime Chassis"] };
  state.primeInventory = {};
  state.squadRun = null;

  SquadService.lastProbeTime = 0;
  SquadService.lastProbeOcrTime = 0;
  SquadService._pistaPrevia = null;
  SquadService.lastStripHash = null;
  SquadService.lastVerdict = false;
  SquadService.onUpdate = null;
  SquadService.withPrices = async () => {};
});

describe("sondeo", () => {
  test("una pantalla que no es la pausa se descarta con UN solo OCR", async () => {
    scriptOCR(MENU_NO);
    assert.equal(await SquadService.probe(fakeVideo()), false);
    assert.deepEqual(calls, ["menu"]);
    assert.equal(state.squadRun, null);
  });

  test("la pausa publica el run y avisa a la UI", async () => {
    scriptOCR(MENU_OK);
    const avisos = [];
    SquadService.onUpdate = (run) => avisos.push(run);

    assert.equal(await SquadService.probe(fakeVideo()), true);
    assert.deepEqual(calls, ["menu", "strip"]);
    assert.deepEqual(state.squadRun.relics.map((r) => r.name), ["Neo N12"]);
    assert.equal(state.squadRun.relics[0].refinement, "radiant");
    assert.equal(avisos.length, 1);
    assert.equal(avisos[0], state.squadRun);
  });

  test("el run trae lo que puede caer, ordenado", async () => {
    scriptOCR(MENU_OK);
    await SquadService.probe(fakeVideo());
    assert.equal(state.squadRun.drops.length, 6);
    assert.equal(state.squadRun.drops[0].name, "Nautilus Prime Carapace");
  });

  test("el ritmo mínimo corta el sondeo sin gastar OCR", async () => {
    scriptOCR(MENU_NO);
    await SquadService.probe(fakeVideo());
    assert.equal(await SquadService.probe(fakeVideo()), false);
    assert.deepEqual(calls, ["menu"], "el segundo sondeo no debería llegar al OCR");
  });

  test("dentro del ritmo mínimo la pausa SIGUE siendo pausa", async () => {
    scriptOCR(MENU_OK);
    assert.equal(await SquadService.probe(fakeVideo()), true);
    assert.equal(await SquadService.probe(fakeVideo()), true);
    assert.deepEqual(calls, ["menu", "strip"]);
  });

  test("una pausa QUIETA no repite el OCR de la franja", async () => {
    scriptOCR(MENU_OK);
    const video = fakeVideo();
    await SquadService.probe(video);
    SquadService.lastProbeTime = 0;
    assert.equal(await SquadService.probe(video), true);
    assert.deepEqual(calls, ["menu", "strip", "menu"]);
  });

  test("si la franja CAMBIA se vuelve a leer: alguien ha cambiado de reliquia", async () => {
    scriptOCR(MENU_OK);
    await SquadService.probe(fakeVideo(40));
    SquadService.lastProbeTime = 0;
    await SquadService.probe(fakeVideo(200));
    assert.deepEqual(calls, ["menu", "strip", "menu", "strip"]);
  });

  test("una pausa sin reliquias (misión normal) se reconoce pero no publica run", async () => {
    scriptOCR(MENU_OK, [{ text: "Volt", bbox: { x0: 10, x1: 60, y0: 20, y1: 45 } }]);
    assert.equal(await SquadService.probe(fakeVideo()), true);
    assert.equal(state.squadRun, null);
  });

  test("un frame sin la columna del menú se descarta sin gastar OCR", async () => {
    scriptOCR(MENU_OK);
    SquadService.lastProbeOcrTime = Date.now();
    assert.equal(await SquadService.probe(fakeVideo(40, { menu: false })), false);
    assert.deepEqual(calls, []);
  });

  test("sin pista, el OCR de rescate corre como mucho cada 10 s", async () => {
    scriptOCR(MENU_NO);
    assert.equal(await SquadService.probe(fakeVideo(40, { menu: false })), false);
    assert.deepEqual(calls, ["menu"], "la primera vez se paga por si el corpus no cubre este tema");
    SquadService.lastProbeTime = 0;
    await SquadService.probe(fakeVideo(40, { menu: false }));
    assert.deepEqual(calls, ["menu"], "dentro de los 10 s, nada");
    SquadService.lastProbeTime = 0;
    SquadService.lastProbeOcrTime = Date.now() - 10001;
    await SquadService.probe(fakeVideo(40, { menu: false }));
    assert.deepEqual(calls, ["menu", "menu"]);
  });

  test("sin OCR a ciegas, sin pista no se lee nada; con pista, sí", async () => {
    scriptOCR(MENU_OK);
    SquadService.lastProbeOcrTime = 0;
    assert.equal(await SquadService.probe(fakeVideo(40, { menu: false }), { aCiegas: false }), false);
    assert.deepEqual(calls, []);
    SquadService.lastProbeTime = 0;
    assert.equal(await SquadService.probe(fakeVideo(40), { aCiegas: false }), true);
    assert.equal(calls[0], "menu");
  });

  test("tu reliquia de la pausa pasa a ser la elegida", async () => {
    const { RelicScreenService } = await import("../deploy/js/services/scanner/relic_screen.service.js");
    RelicScreenService.reset();
    RelicScreenService.reliquiaElegida = "AXI A21";
    scriptOCR(MENU_OK);
    await SquadService.probe(fakeVideo());
    assert.equal(RelicScreenService.reliquiaElegida, "NEO N12");
    RelicScreenService.reset();
  });

  test("cada pausa nueva relee la franja aunque se parezca a la anterior", async () => {
    scriptOCR(MENU_OK);
    await SquadService.probe(fakeVideo(40));
    scriptOCR(MENU_NO);
    SquadService.lastProbeTime = 0;
    await SquadService.probe(fakeVideo(40));
    scriptOCR(MENU_OK);
    SquadService.lastProbeTime = 0;
    await SquadService.probe(fakeVideo(40));
    assert.deepEqual(calls, ["menu", "strip"]);
  });

  test("tras reanudar, el veredicto cacheado cae en el siguiente sondeo", async () => {
    scriptOCR(MENU_OK);
    assert.equal(await SquadService.probe(fakeVideo()), true);
    SquadService.lastProbeTime = 0;
    SquadService.lastProbeOcrTime = Date.now();
    assert.equal(await SquadService.probe(fakeVideo(40, { menu: false })), false);
  });

  test("sin workers de OCR no revienta", async () => {
    scriptOCR(MENU_OK);
    OCRRepository.workers = [];
    assert.equal(await SquadService.probe(fakeVideo()), false);
  });
});

describe("clear", () => {
  test("borra el run y avisa una sola vez", async () => {
    scriptOCR(MENU_OK);
    await SquadService.probe(fakeVideo());
    const avisos = [];
    SquadService.onUpdate = (run) => avisos.push(run);

    SquadService.clear();
    assert.equal(state.squadRun, null);
    assert.deepEqual(avisos, [null]);

    SquadService.clear();
    assert.equal(avisos.length, 1, "sin run que borrar no hay que repintar");
  });

  test("reset y clear limpian lastVerdict y releaseFrames lo reinicia al parar o cambiar de contexto", async () => {
    globalThis.window ??= globalThis;
    globalThis.addEventListener ??= () => {};
    globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
    const { ScannerService } = await import("../deploy/js/services/scanner/scanner.service.js");
    const { ScannerHUD } = await import("../deploy/js/ui.components/ui_scanner_hud.js");
    const { pistasDelLog } = await import("../deploy/js/utils/ganchos.js");
    const origState = globalThis.state;
    const origEnMision = pistasDelLog.enMision;
    const origWorkers = OCRRepository.workers;
    const origUpdateContext = ScannerHUD.updateContext;
    ScannerHUD.updateContext = () => {};
    try {
      scriptOCR(MENU_OK);
      assert.equal(await SquadService.probe(fakeVideo()), true);
      assert.equal(SquadService.lastVerdict, true);

      ScannerService.releaseFrames();
      assert.equal(SquadService.lastVerdict, false);
      assert.equal(SquadService.lastProbeTime, 0);
      assert.notEqual(state.squadRun, null);

      scriptOCR(MENU_NO);
      assert.equal(await SquadService.probe(fakeVideo()), false);

      scriptOCR(MENU_OK);
      SquadService.lastProbeTime = 0;
      assert.equal(await SquadService.probe(fakeVideo()), true);
      OCRRepository.workers = [];
      ScannerService.stop();
      assert.equal(SquadService.lastVerdict, false);
      assert.equal(SquadService.lastProbeTime, 0);

      scriptOCR(MENU_OK);
      assert.equal(await SquadService.probe(fakeVideo()), true);
      globalThis.state = { ...globalThis.state, scannerModsMode: false };
      pistasDelLog.enMision = () => false;
      await ScannerService.routeFrameAction("UNKNOWN", fakeVideo(40, { menu: false }), { width: 320, height: 180, scale: 1 });
      assert.equal(SquadService.lastVerdict, false);

      scriptOCR(MENU_OK);
      assert.equal(await SquadService.probe(fakeVideo()), true);
      SquadService.clear();
      assert.equal(SquadService.lastVerdict, false);
      assert.equal(SquadService.lastProbeTime, 0);
    } finally {
      ScannerHUD.updateContext = origUpdateContext;
      globalThis.state = origState;
      pistasDelLog.enMision = origEnMision;
      OCRRepository.workers = origWorkers;
    }
  });
});

describe("collectWords", () => {
  const w = (text) => ({ text, bbox: { x0: 1, x1: 2, y0: 3, y1: 4 } });
  const esperado = [{ text: "a", x0: 1, x1: 2, y0: 3, y1: 4 }];

  test("saca las palabras estén donde estén en el resultado", () => {
    assert.deepEqual(collectWords({ words: [w("a")] }), esperado);
    assert.deepEqual(collectWords({ lines: [{ words: [w("a")] }] }), esperado);
    assert.deepEqual(collectWords({ paragraphs: [{ lines: [{ words: [w("a")] }] }] }), esperado);
    assert.deepEqual(
      collectWords({ blocks: [{ paragraphs: [{ lines: [{ words: [w("a")] }] }] }] }), esperado);
  });

  test("acepta la caja en la propia palabra y descarta lo que no la trae", () => {
    assert.deepEqual(collectWords({ words: [{ text: "a", x0: 1, x1: 2, y0: 3, y1: 4 }] }), esperado);
    assert.deepEqual(collectWords({ words: [{ text: "a" }] }), []);
    assert.deepEqual(collectWords(null), []);
    assert.deepEqual(collectWords({}), []);
  });
});
