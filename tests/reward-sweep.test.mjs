import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { installFakeDocument } from "./_helpers/fake-canvas.mjs";
import { makeRewardFrameEnEncuadre } from "./_helpers/reward-frame.mjs";
import { comoItemsDatabase } from "./_helpers/prime-catalog.mjs";

installFakeDocument();
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const { ScannerService: S } = await import("../deploy/js/services/scanner/scanner.service.js");
const { FirmasTitulo } = await import("../deploy/js/services/scanner/title_signatures.service.js");

beforeEach(() => { FirmasTitulo._clave = null; FirmasTitulo._catalogo = null; });
const { ScannerModal } = await import("../deploy/js/ui.components/ui_scanner_modal.js");
const { OCRService } = await import("../deploy/js/services/scanner/ocr.service.js");
const { aplicaMotor, MOTOR_CLASICO, MOTOR_PRECISO } = await import("../deploy/js/services/scanner/ocr_engine.service.js");
const { state } = await import("../deploy/js/state.js");
const { VisionService } = await import("../deploy/js/services/scanner/vision.service.js");
const { OCRRepository } = await import("../deploy/js/repositories/ocr.repository.js");
const { PaddleRepository } = await import("../deploy/js/repositories/paddle.repository.js");

state.itemsDatabase = comoItemsDatabase(["Braton Prime Barrel", "Forma Blueprint", "Bronco Prime Blueprint"]);
OCRService.cachedDbItems = [];
OCRService.knownParts = new Set();
OCRService._vocabCache = null;
OCRService.initMatcherData();

const W = 1280, H = 720;
const video = { ...makeRewardFrameEnEncuadre({ width: W, height: H }), videoWidth: W, videoHeight: H };

test("con el motor clásico cada recorte se pasa por Tesseract una sola vez aunque no lea nada", async () => {
  aplicaMotor(MOTOR_CLASICO);
  const orig = { open: ScannerModal.open, recognize: OCRRepository.recognize, prepare: VisionService.prepareRewardOCRCanvas };
  ScannerModal.open = () => {};
  OCRRepository.recognize = async () => ({ data: { text: "", words: [] } });
  const recortes = [];
  VisionService.prepareRewardOCRCanvas = (...args) => {
    recortes.push(JSON.stringify(args[5]));
    return orig.prepare.apply(VisionService, args);
  };
  try {
    Object.assign(S, { detectionLocked: false, lastHeaderText: "VOID FISSURE/REWARDS", _cabeceraVigente: true, lastRewardNoResult: { hash: null, time: 0 }, _recompensaParcial: null });
    await S.processRewards(video, { width: W, height: H, scale: 1.5 });
    assert.ok(recortes.length > 0, "debe haber probado recortes");
    assert.equal(new Set(recortes).size, recortes.length, "un recorte se binarizó dos veces");
  } finally {
    ScannerModal.open = orig.open;
    OCRRepository.recognize = orig.recognize;
    VisionService.prepareRewardOCRCanvas = orig.prepare;
  }
});

test("con la red cargada y nada leído, el primer tick no paga Tesseract y el siguiente sí", async () => {
  const orig = { open: ScannerModal.open, recognize: OCRRepository.recognize, prepare: VisionService.prepareRewardOCRCanvas, recognizeWordsWithBoxes: PaddleRepository.recognizeWordsWithBoxes, warmUp: PaddleRepository.warmUp };
  PaddleRepository.warmUp = async () => {};
  ScannerModal.open = () => {};
  OCRRepository.recognize = async () => ({ data: { text: "", words: [] } });
  let red = 0, tesseract = 0;
  PaddleRepository.recognizeWordsWithBoxes = async () => { red++; return []; };
  VisionService.prepareRewardOCRCanvas = (...args) => { if (args[4] === "STANDARD") tesseract++; return orig.prepare.apply(VisionService, args); };
  aplicaMotor(MOTOR_PRECISO);
  PaddleRepository._service = {};
  const tick = () => { Object.assign(S, { detectionLocked: false, lastHeaderText: "VOID FISSURE/REWARDS", _cabeceraVigente: true, _recompensaParcial: null }); return S.processRewards(video, { width: W, height: H, scale: 1.5 }); };
  try {
    Object.assign(S, { lastRewardNoResult: { hash: null, time: 0 }, _redVacia: false });
    await tick();
    assert.ok(red > 0);
    assert.equal(tesseract, 0, "la red no leyó nada y se pagó Tesseract en el mismo tick");
    assert.equal(S.lastRewardNoResult.hash, null, "no debe dar la pantalla por vacía");
    await tick();
    assert.ok(tesseract > 0, "en el segundo tick vacío tiene que entrar Tesseract");
    assert.notEqual(S.lastRewardNoResult.hash, null);
  } finally {
    ScannerModal.open = orig.open;
    OCRRepository.recognize = orig.recognize;
    VisionService.prepareRewardOCRCanvas = orig.prepare;
    PaddleRepository.recognizeWordsWithBoxes = orig.recognizeWordsWithBoxes;
    PaddleRepository.warmUp = orig.warmUp;
    aplicaMotor(MOTOR_CLASICO);
    PaddleRepository._service = null;
    S._redVacia = false;
    S.detectionLocked = false;
  }
});

test("con la red sin cargar Tesseract entra en el primer tick", async () => {
  const orig = { open: ScannerModal.open, recognize: OCRRepository.recognize, prepare: VisionService.prepareRewardOCRCanvas, recognizeWordsWithBoxes: PaddleRepository.recognizeWordsWithBoxes, warmUp: PaddleRepository.warmUp };
  PaddleRepository.warmUp = async () => {};
  ScannerModal.open = () => {};
  OCRRepository.recognize = async () => ({ data: { text: "", words: [] } });
  let red = 0, tesseract = 0;
  PaddleRepository.recognizeWordsWithBoxes = async () => { red++; return []; };
  VisionService.prepareRewardOCRCanvas = (...args) => { if (args[4] === "STANDARD") tesseract++; return orig.prepare.apply(VisionService, args); };
  aplicaMotor(MOTOR_PRECISO);
  PaddleRepository._service = null;
  const tick = () => { Object.assign(S, { detectionLocked: false, lastHeaderText: "VOID FISSURE/REWARDS", _cabeceraVigente: true, _recompensaParcial: null }); return S.processRewards(video, { width: W, height: H, scale: 1.5 }); };
  try {
    Object.assign(S, { lastRewardNoResult: { hash: null, time: 0 }, _redVacia: false });
    await tick();
    assert.ok(tesseract > 0);
    assert.equal(red, 0);
  } finally {
    ScannerModal.open = orig.open;
    OCRRepository.recognize = orig.recognize;
    VisionService.prepareRewardOCRCanvas = orig.prepare;
    PaddleRepository.recognizeWordsWithBoxes = orig.recognizeWordsWithBoxes;
    PaddleRepository.warmUp = orig.warmUp;
    aplicaMotor(MOTOR_CLASICO);
    PaddleRepository._service = null;
    S._redVacia = false;
    S.detectionLocked = false;
  }
});

test("si un candidato toca el borde superior sigue probando y elige la mejor lectura", async () => {
  const video2 = { ...makeRewardFrameEnEncuadre({ width: W, height: H, cards: 2 }), videoWidth: W, videoHeight: H };
  const slots = [0.12, 0.32, 0.60];
  const palabras = (cvs, items, y0) => items.flatMap((nombre, idx) => {
    const baseX = cvs.width * slots[idx];
    return nombre.split(" ").map((text, j) => ({
      text, confidence: 90,
      bbox: { x0: baseX + j * 40, x1: baseX + j * 40 + 35, y0, y1: y0 + 14 },
    }));
  });
  const orig = {
    abre: S.abreRecompensas,
    recognizeWordsWithBoxes: PaddleRepository.recognizeWordsWithBoxes,
    warmUp: PaddleRepository.warmUp,
  };
  PaddleRepository.warmUp = async () => {};
  aplicaMotor(MOTOR_PRECISO);
  PaddleRepository._service = {};
  let lectura = null;
  S.abreRecompensas = (_frame, _dims, l) => { lectura = l; };
  const reset = () => Object.assign(S, {
    detectionLocked: false, lastHeaderText: "VOID FISSURE/REWARDS", _cabeceraVigente: true,
    lastRewardNoResult: { hash: null, time: 0 }, _recompensaParcial: null, _redVacia: false,
  });
  try {
    let llamadas = 0;
    PaddleRepository.recognizeWordsWithBoxes = async (cvs) => {
      llamadas++;
      return llamadas === 1
        ? palabras(cvs, ["Braton Prime Barrel", "Forma Blueprint"], 1)
        : palabras(cvs, ["Braton Prime Barrel", "Forma Blueprint", "Bronco Prime Blueprint"], 40);
    };
    reset();
    await S.processRewards(video2, { width: W, height: H, scale: 1.5 });
    assert.equal(llamadas, 2);
    assert.equal(lectura.result.foundItems.length, 3);
    assert.equal(lectura.usado.nombre, "fijo");

    llamadas = 0;
    lectura = null;
    PaddleRepository.recognizeWordsWithBoxes = async (cvs) => {
      llamadas++;
      return llamadas === 1
        ? palabras(cvs, ["Braton Prime Barrel", "Forma Blueprint"], 1)
        : palabras(cvs, ["Braton Prime Barrel", "Forma Blueprint"], 40);
    };
    reset();
    await S.processRewards(video2, { width: W, height: H, scale: 1.5 });
    assert.equal(llamadas, 2);
    assert.equal(lectura.result.foundItems.length, 2);
    assert.equal(lectura.result.tocaBorde, false);
    assert.equal(lectura.usado.nombre, "fijo");
  } finally {
    S.abreRecompensas = orig.abre;
    PaddleRepository.recognizeWordsWithBoxes = orig.recognizeWordsWithBoxes;
    PaddleRepository.warmUp = orig.warmUp;
    aplicaMotor(MOTOR_CLASICO);
    PaddleRepository._service = null;
    S._redVacia = false;
    S.detectionLocked = false;
  }
});
