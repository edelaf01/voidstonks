import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { splitFusedWord, splitFusedWords, catalogVocab } from "../deploy/js/utils/vision/word_split.js";

const VOCAB = new Set(["BOLTOR", "CEDO", "PRIME", "STOCK", "BARREL", "BLUEPRINT", "NEUROPTICS", "LEX", "PRIMED"]);
const caja = (texto, x0, x1) => ({ text: texto, bbox: { x0, y0: 0, x1, y1: 10 } });

describe("palabras pegadas por el OCR", () => {
    test("parte un rótulo sin espacios en las palabras del catálogo", () => {
        assert.deepEqual(splitFusedWord("BOLTORPRIMESTOCK", VOCAB), ["BOLTOR", "PRIME", "STOCK"]);
        assert.deepEqual(splitFusedWord("CEDOPRIMEBARREL", VOCAB), ["CEDO", "PRIME", "BARREL"]);
    });

    test("lo que no casa entero vuelve como token aparte, no se tira", () => {
        assert.deepEqual(splitFusedWord("BOLTORXXQZSTOCK", VOCAB), ["BOLTOR", "XXQZSTOCK"]);
        assert.deepEqual(splitFusedWord("PRIMEBIUEPRINT", VOCAB), ["PRIME", "BIUEPRINT"]);
        assert.equal(splitFusedWord("", VOCAB), null);
    });

    test("si la mal leída va delante, el sufijo del catálogo la separa igual", () => {
        assert.deepEqual(splitFusedWord("PFIMECHASSIS", new Set([...VOCAB, "CHASSIS"])), ["PFIME", "CHASSIS"]);
        assert.equal(splitFusedWord("XXQZSTOCKZZZ", VOCAB), null);
    });

    test("sin un prefijo del catálogo de al menos 4 letras no se parte", () => {
        assert.equal(splitFusedWord("XXQZSTOCKZZZ", VOCAB), null);
    });

    test("una palabra que ya está en el vocabulario no se trocea", () => {
        assert.equal(splitFusedWord("PRIMED", VOCAB), null);
    });

    test("prefiere la partición con MENOS palabras", () => {
        const v = new Set(["LEX", "PRIME", "BARREL", "LEXPRIME"]);
        assert.deepEqual(splitFusedWord("LEXPRIMEBARREL", v), ["LEXPRIME", "BARREL"]);
    });

    test("la caja se reparte a prorrata de las letras", () => {
        const [a, b, c] = splitFusedWords([caja("BoltorPrimeStock", 0, 160)], VOCAB);
        assert.deepEqual([a.text, b.text, c.text], ["Boltor", "Prime", "Stock"]);
        assert.equal(a.bbox.x0, 0);
        assert.equal(a.bbox.x1, 60);
        assert.equal(b.bbox.x0, 60);
        assert.equal(c.bbox.x1, 160);
    });

    test("una palabra corta o ya conocida pasa intacta", () => {
        const original = caja("STOCK", 0, 50);
        assert.deepEqual(splitFusedWords([original], VOCAB), [original]);
    });

    test("el vocabulario sale del catálogo, no de una lista escrita a mano", () => {
        const v = catalogVocab([{ originalName: "Boltor Prime Stock" }, { originalName: "Lex Prime Barrel" }]);
        assert.deepEqual([...v].sort(), ["BARREL", "BOLTOR", "LEX", "PRIME", "STOCK"]);
    });

    test("catalogVocab y splitFusedWords normalizan acentos y ligaduras manteniendo las cajas alineadas", () => {
        const v = catalogVocab([
            { originalName: "Chasís Prime" },
            { originalName: "Pièce Épée" },
            { originalName: "Größe Prime" },
            { originalName: "Boltor Prime Stock" },
        ]);
        assert.ok(v.has("CHASIS") && v.has("PIECE") && v.has("EPEE") && v.has("GROSSE") && v.has("BOLTOR"));

        const [es1, es2] = splitFusedWords([caja("CHASÍSPRIME", 0, 110)], v);
        assert.deepEqual([es1.text, es2.text], ["CHASIS", "PRIME"]);
        assert.equal(es1.bbox.x0, 0);
        assert.equal(es1.bbox.x1, es2.bbox.x0);
        assert.equal(es2.bbox.x1, 110);
        assert.ok(Math.abs(es1.bbox.x1 - 60) < 1e-9);

        const [de1, de2] = splitFusedWords([caja("GRÖẞEPRIME", 0, 110)], v);
        assert.deepEqual([de1.text, de2.text], ["GROSSE", "PRIME"]);
        assert.equal(de1.bbox.x0, 0);
        assert.equal(de1.bbox.x1, de2.bbox.x0);
        assert.equal(de2.bbox.x1, 110);
        assert.ok(Math.abs(de1.bbox.x1 - 60) < 1e-9);

        const [de3, de4] = splitFusedWords([caja("GRÖßEPRIME", 0, 110)], v);
        assert.deepEqual([de3.text, de4.text], ["GROSSE", "PRIME"]);
        assert.equal(de3.bbox.x0, 0);
        assert.equal(de3.bbox.x1, de4.bbox.x0);
        assert.equal(de4.bbox.x1, 110);
        assert.ok(Math.abs(de3.bbox.x1 - 60) < 1e-9);

        const en = splitFusedWords([caja("BoltorPrimeStock", 0, 160)], v);
        assert.deepEqual(en.map((w) => w.text), ["Boltor", "Prime", "Stock"]);
        assert.deepEqual(en.map((w) => [w.bbox.x0, w.bbox.x1]), [[0, 60], [60, 110], [110, 160]]);
    });
});

describe("corte por cambio de caja", () => {
    test("separa lo que la red pegó, aunque los trozos vengan mal leídos", () => {
        const v = new Set(["LAVOS", "PRIME", "CHASSIS", "RECEIVER", "BLUEPRINT"]);
        const [a, b, c] = splitFusedWords([caja("Lavos/RrimeChassis", 0, 180)], v);
        assert.deepEqual([a.text, b.text, c.text], ["Lavos/", "Rrime", "Chassis"]);
    });

    test("una palabra del catálogo con una mayúscula por error NO se parte", () => {
        // measured: "Lex Prime ReceIver" ended up as "Rece Iver" and the item disappeared
        const v = new Set(["LEX", "PRIME", "RECEIVER"]);
        assert.deepEqual(splitFusedWords([caja("ReceIver", 0, 80)], v).map((w) => w.text), ["ReceIver"]);
    });

    test("separa palabras pegadas con tildes o ligaduras y respeta las del catálogo con mayúscula errónea", () => {
        const v = new Set(["CHASIS", "PRIME", "PIECE", "EPEE", "GROSSE"]);
        const [es1, es2] = splitFusedWords([caja("ChasísPrime", 0, 110)], v);
        assert.deepEqual([es1.text, es2.text], ["Chasís", "Prime"]);
        assert.equal(es1.bbox.x0, 0);
        assert.equal(es1.bbox.x1, es2.bbox.x0);
        assert.equal(es2.bbox.x1, 110);
        assert.ok(Math.abs(es1.bbox.x1 - 60) < 1e-9);

        const [fr1, fr2] = splitFusedWords([caja("PièceÉpée", 0, 90)], v);
        assert.deepEqual([fr1.text, fr2.text], ["Pièce", "Épée"]);
        assert.equal(fr1.bbox.x0, 0);
        assert.equal(fr1.bbox.x1, fr2.bbox.x0);
        assert.equal(fr2.bbox.x1, 90);
        assert.ok(Math.abs(fr1.bbox.x1 - 50) < 1e-9);

        const [de1, de2] = splitFusedWords([caja("GrößePrime", 0, 100)], v);
        assert.deepEqual([de1.text, de2.text], ["Größe", "Prime"]);
        assert.deepEqual([de1.bbox.x0, de1.bbox.x1, de2.bbox.x0, de2.bbox.x1], [0, 50, 50, 100]);

        assert.deepEqual(splitFusedWords([caja("ChasÍs", 0, 60)], v).map((w) => w.text), ["ChasÍs"]);
    });
});
