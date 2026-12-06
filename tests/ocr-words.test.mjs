import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { normalizeOCRWords, confirmaPrime, palabrasDeSuTarjeta, contradicePieza } from "../deploy/js/utils/inventory/ocr_words.js";
import { OCRService } from "../deploy/js/services/scanner/ocr.service.js";

const ctx = {
    knownParts: new Set(["BOLTOR", "PRIME", "STOCK", "LAVOS", "CHASSIS", "BLUEPRINT"]),
    cachedDbItems: [{ originalName: "Boltor Prime Stock" }, { originalName: "Lavos Prime Chassis Blueprint" }],
    similarityOCR: (a, b) => {
        if (a === b) return 1;
        if (a.length !== b.length) return 0;
        let d = 0;
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
        return d === 1 ? 0.83 : 0;
    },
    editDistance: (a, b) => {
        if (a.length !== b.length) return Math.abs(a.length - b.length) || 9;
        let d = 0;
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
        return d;
    },
};
const caja = (t, x) => ({ text: t, confidence: 90, bbox: { x0: x, y0: 0, x1: x + 60, y1: 20 } });

describe("normalizar las palabras del OCR", () => {
    test("las palabras pegadas se separan y conservan su posición", () => {
        const r = normalizeOCRWords({ words: [caja("BoltorPrimeStock", 0)], imageW: 600 }, ctx);
        assert.deepEqual(r.map((w) => w.text), ["BOLTOR", "PRIME", "STOCK"]);
        assert.ok(r[0].x < r[1].x && r[1].x < r[2].x, "las X tienen que quedar en orden");
    });

    test("un token que no se parece a nada del catálogo se descarta", () => {
        assert.deepEqual(normalizeOCRWords({ words: [caja("ZZQX", 10)], imageW: 600 }, ctx), []);
    });

    test("los badges y los números pasan tal cual, sin buscarles parecido", () => {
        const r = normalizeOCRWords({ words: [caja("OWNED", 10), caja("14", 80)], imageW: 600 }, ctx);
        assert.deepEqual(r.map((w) => w.text), ["OWNED", "14"]);
    });

    test("dentro de una tarjeta se corrige un glifo en 5 letras; fuera no", () => {
        const cols = [{ x0: 0, x1: 0.5 }];
        const dentro = normalizeOCRWords({ words: [caja("LAVQS", 60)], imageW: 600, columnas: cols }, ctx);
        assert.deepEqual(dentro.map((w) => w.text), ["LAVOS"]);
        const fuera = normalizeOCRWords({ words: [caja("LAVQS", 500)], imageW: 600, columnas: cols }, ctx);
        assert.deepEqual(fuera.map((w) => w.text), []);
    });

    test("palabras con tildes y diacríticos en español, francés y alemán no pierden letras y el inglés no cambia", () => {
        const multi = {
            ...ctx,
            _vocabCache: null,
            knownParts: new Set([...ctx.knownParts, "CHASIS", "PIECE", "GROSSE"]),
            cachedDbItems: [
                ...ctx.cachedDbItems,
                { originalName: "Chasís Prime" },
                { originalName: "Pièce Prime" },
                { originalName: "Größe Prime" },
            ],
        };
        const r = normalizeOCRWords({
            words: [caja("Chasís", 0), caja("Pièce", 80), caja("Größe", 160), caja("Chassis", 240)],
            imageW: 600,
        }, multi);
        assert.deepEqual(r.map((w) => w.text), ["CHASIS", "PIECE", "GROSSE", "CHASSIS"]);
    });
});

describe("confirmar que el rótulo dice PRIME", () => {
    const UMBRAL = 0.6;

    test("PRIME entero, o con una confusión de glifo, se confirma", () => {
        assert.equal(confirmaPrime(["BOLTOR", "PRIME", "STOCK"], OCRService, UMBRAL), true);
        assert.equal(confirmaPrime(["BOLTOR", "FRIME", "STOCK"], OCRService, UMBRAL), true);
    });

    test("partido en dos tokens se confirma uniéndolo al siguiente", () => {
        assert.equal(confirmaPrime(["AKSTILETTO", "PR", "ME", "LINK"], OCRService, UMBRAL), true);
        assert.equal(confirmaPrime(["AKBRON", "OPR", "ME", "LINK"], OCRService, UMBRAL), true);
    });

    test("una palabra ajena parecida NO lo confirma", () => {
        // "POINT" (0.52) is the real case behind the threshold: without it false primes were logged
        assert.equal(confirmaPrime(["POINT"], OCRService, UMBRAL), false);
        assert.equal(confirmaPrime(["BOLTOR", "STOCK"], OCRService, UMBRAL), false);
    });

    test("sin tokens no confirma nada", () => {
        assert.equal(confirmaPrime([], OCRService, UMBRAL), false);
    });

    test("PRIME con tilde también se confirma sin cambiar el caso inglés", () => {
        assert.equal(confirmaPrime(["BOLTOR", "PRÍME", "STOCK"], OCRService, UMBRAL), true);
        assert.equal(confirmaPrime(["BOLTOR", "PRIME", "STOCK"], OCRService, UMBRAL), true);
    });
});

describe("etiquetas de la tarjeta", () => {
    test("la cifra pegada a la etiqueta se separa, también con la O leída como cero", () => {
        const palabras = normalizeOCRWords({ words: [caja("5Owned", 0), caja("40wned", 300), caja("120WNED", 600)], imageW: 900 }, ctx);
        assert.deepEqual(palabras.map((w) => w.text), ["5", "OWNED", "4", "0WNED", "12", "0WNED"]);
    });

    test("cada etiqueta va a la tarjeta cuyo nombre tiene más cerca", () => {
        const zephyr = { text: "ZEPHYR", x: 360 }, forma = { text: "FORMA", x: 647 };
        const ventana = [{ text: "4", x: 361 }, { text: "OWNED", x: 424 }, { text: "4", x: 578 }, { text: "CRAFTED", x: 646 }];
        assert.deepEqual(palabrasDeSuTarjeta(ventana, zephyr, [zephyr, forma]).map((w) => w.text), ["4", "OWNED"]);
        assert.deepEqual(palabrasDeSuTarjeta(ventana, zephyr, []).length, 4);
    });
});

test("contradicePieza normaliza diacríticos antes de comparar piezas", () => {
    const piezas = new Set(["CHASIS", "PIECE", "GROSSE", "CHASSIS"]);
    const sim = (a, b) => (a === b ? 1 : 0);
    assert.equal(contradicePieza(["BOLTOR", "Chasís"], new Set([0]), ["BOLTOR", "STOCK"], piezas, sim, 0.8), true);
    assert.equal(contradicePieza(["BOLTOR", "Pièce"], new Set([0]), ["BOLTOR", "STOCK"], piezas, sim, 0.8), true);
    assert.equal(contradicePieza(["BOLTOR", "Größe"], new Set([0]), ["BOLTOR", "STOCK"], piezas, sim, 0.8), true);
    assert.equal(contradicePieza(["BOLTOR", "CHASSIS"], new Set([0]), ["BOLTOR", "STOCK"], piezas, sim, 0.8), true);
    assert.equal(contradicePieza(["BOLTOR", "STOCK"], new Set([0]), ["BOLTOR", "STOCK"], piezas, sim, 0.8), false);
});
