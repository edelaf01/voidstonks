import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

globalThis.document ??= { createElement: () => ({ getContext: () => null }) };
const { state } = await import("../deploy/js/state.js");
const { OCRService } = await import("../deploy/js/services/scanner/ocr.service.js");
const { votaIdioma, nuevoEstadoIdioma } = await import("../deploy/js/utils/vision/idioma_juego.js");

test("votaIdioma fija es tras tres votos con margen", () => {
    const e = nuevoEstadoIdioma();
    votaIdioma(e, "RELIQUIA");
    votaIdioma(e, "Recompensas de la misión");
    assert.equal(e.detectado, null);
    votaIdioma(e, "INVENTARIO");
    assert.equal(e.detectado, "es");
});

test("votaIdioma no cuenta RELIC dentro de RELIQUIA", () => {
    const e = votaIdioma(nuevoEstadoIdioma(), "RELIQUIA LITH");
    assert.deepEqual([e.en, e.es], [0, 1]);
});

test("votaIdioma no decide sin margen y no cambia una vez fijado", () => {
    const e = nuevoEstadoIdioma();
    for (const t of ["TRADE", "INTERCAMBIO", "REWARDS", "PLANO"]) votaIdioma(e, t);
    assert.equal(e.detectado, null);
    const f = { en: 3, es: 0, detectado: "en" };
    votaIdioma(f, "RECOMPENSAS");
    assert.deepEqual(f, { en: 3, es: 0, detectado: "en" });
});

beforeEach(() => {
    state.visionSettings = { ocrLang: "eng", gameLang: "auto" };
    OCRService._idiomaJuego = nuevoEstadoIdioma();
});

test("idiomaMatcher respeta la elección manual", () => {
    state.visionSettings.gameLang = "es";
    assert.equal(OCRService.idiomaMatcher(), "spa");
    state.visionSettings.gameLang = "en";
    OCRService._idiomaJuego.detectado = "es";
    assert.equal(OCRService.idiomaMatcher(), "eng");
});

test("idiomaMatcher en auto usa eng hasta detectar y luego lo detectado", () => {
    assert.equal(OCRService.idiomaMatcher(), "eng");
    for (const t of ["RELIQUIA", "RECOMPENSAS", "INVENTARIO"]) OCRService.anotaIdioma(t);
    assert.equal(OCRService.idiomaMatcher(), "spa");
    assert.equal(state.visionSettings.ocrLang, "spa");
    assert.deepEqual(OCRService.estadoIdioma(), { elegido: "auto", detectado: "es" });
});

test("anotaIdioma no vota con elección manual", () => {
    state.visionSettings.gameLang = "en";
    for (const t of ["RELIQUIA", "RECOMPENSAS", "INVENTARIO"]) assert.equal(OCRService.anotaIdioma(t), t);
    assert.equal(OCRService._idiomaJuego.detectado, null);
});
