import { test, beforeEach, after } from "node:test";
import assert from "node:assert/strict";

globalThis.document ??= { createElement: () => ({ getContext: () => null }) };
const { state } = await import("../deploy/js/state.js");
const { OCRService } = await import("../deploy/js/services/scanner/ocr.service.js");
const { hasComponentSiblings } = await import("../deploy/js/utils/inventory/component_siblings.js");

const MAPA = {
    "Plano de Nidus Prime": ["Nidus Prime Blueprint", "NIDUS"],
    "Plano de Chasis de Nidus Prime": ["Nidus Prime Chassis Blueprint", "NIDUS"],
    "Plano de Neurópticas de Nidus Prime": ["Nidus Prime Neuroptics Blueprint", "NIDUS"],
    "Plano de Sistemas de Nidus Prime": ["Nidus Prime Systems Blueprint", "NIDUS"],
    "Cañón de Braton Prime": ["Braton Prime Barrel", "BRATON"],
    "Plano de Braton Prime": ["Braton Prime Blueprint", "BRATON"],
    "Culata de Braton Prime": ["Braton Prime Stock", "BRATON"],
    "Plano de Forma": ["Forma Blueprint", "FORMA"]
};
const idiomaPrevio = state.visionSettings.ocrLang;

beforeEach(() => {
    OCRService._nombresOCR.es = MAPA;
    state.visionSettings.ocrLang = "spa";
    OCRService.initMatcherData();
});

after(() => {
    state.visionSettings.ocrLang = idiomaPrevio;
});

const nombre = (texto) => OCRService.getValidItemMatch(texto)?.originalName ?? null;

test("componente de warframe devuelve su clave EN", () => {
    assert.equal(nombre("PLANO DE CHASIS DE NIDUS PRIME"), "Nidus Prime Chassis Blueprint");
});

test("plano principal no se confunde con un componente", () => {
    assert.equal(nombre("PLANO DE NIDUS PRIME"), "Nidus Prime Blueprint");
});

test("pieza de arma con la ancla a mitad del nombre", () => {
    assert.equal(nombre("CANON DE BRATON PRIME"), "Braton Prime Barrel");
});

test("neuropticas sin tilde casa con su pieza", () => {
    assert.equal(nombre("PLANO DE NEUROPTICAS DE NIDUS PRIME"), "Nidus Prime Neuroptics Blueprint");
});

test("solo PLANO no casa con nada", () => {
    assert.equal(nombre("PLANO"), null);
});

test("al volver a ingles se reconstruye el catalogo EN", () => {
    state.itemsDatabase = { "Nidus Prime Blueprint": [{ ducats: 45 }] };
    state.visionSettings.ocrLang = "eng";
    assert.equal(nombre("NIDUS PRIME BLUEPRINT"), "Nidus Prime Blueprint");
    assert.equal(OCRService.cachedDbItems.every((i) => !i.ancla), true);
});

test("hermanos de componente por ancla en ES", () => {
    OCRService.getValidItemMatch("PLANO DE NIDUS PRIME");
    assert.equal(hasComponentSiblings(OCRService.cachedDbItems, "Nidus Prime Blueprint"), true);
    assert.equal(hasComponentSiblings(OCRService.cachedDbItems, "Nidus Prime Chassis Blueprint"), false);
    assert.equal(hasComponentSiblings(OCRService.cachedDbItems, "Forma Blueprint"), false);
});
