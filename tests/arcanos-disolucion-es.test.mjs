import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.document ??= { createElement: () => ({ getContext: () => null }) };
const { OCRService } = await import("../deploy/js/services/scanner/ocr.service.js");
const { emparejaArcano } = await import("../deploy/js/utils/inventory/arcanos_disolucion.js");

const TRADABLES = {
    arcane_energize: ["Arcane Energize", "Energización Arcana", 21],
    arcane_grace: ["Arcane Grace", "Gracia Arcana", 21],
    molt_augmented: ["Molt Augmented", "Muda Aumentada", 21]
};
const similitud = (a, b) => OCRService.similarityOCR(a, b);
const nombre = (texto) => emparejaArcano(texto, TRADABLES, similitud, "spa")?.name ?? null;

test("nombre ES devuelve su nombre EN", () => {
    assert.equal(nombre("ENERGIZACIÓN ARCANA"), "Arcane Energize");
});

test("nombre ES truncado devuelve su nombre EN", () => {
    assert.equal(nombre("MUDA AUMENTA"), "Molt Augmented");
});

test("basura no casa", () => {
    assert.equal(nombre("XQZW KJ"), null);
});
