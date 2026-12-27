import { test } from "node:test";
import assert from "node:assert/strict";
import { celdaVaciaPorBorde, creaCacheCeldas, huellaBandaNombre, mismaBandaNombre, paddleConfiable } from "../deploy/js/utils/vision/celda_rapida.js";

function creaImg(width, height, pinta) {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const [r, g, b, a = 255] = pinta(x, y);
            const i = (y * width + x) * 4;
            data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = a;
        }
    }
    return { width, height, data };
}

test("celdaVaciaPorBorde distingue celda lisa opaca, ocupada y lienzo sin alfa", () => {
    const lisa = creaImg(120, 120, () => [18, 18, 18, 255]);
    assert.equal(celdaVaciaPorBorde(lisa, 0, 0, 120, 120), true);

    const sinAlfa = creaImg(120, 120, () => [0, 0, 0, 0]);
    assert.equal(celdaVaciaPorBorde(sinAlfa, 0, 0, 120, 120), false);

    const conIcono = creaImg(120, 120, (x, y) => (x > 45 && x < 75 && y > 25 && y < 60 ? [220, 190, 110, 255] : [18, 18, 18, 255]));
    assert.equal(celdaVaciaPorBorde(conIcono, 0, 0, 120, 120), false);
});

test("paddleConfiable exige líneas seguras, texto legible y palabra de al menos 3 letras", () => {
    assert.equal(paddleConfiable([{ confidence: 0.94 }], ["ACCELTRA", "PRIME", "BARREL"]), true);
    assert.equal(paddleConfiable([{ confidence: 0.94 }, { confidence: 0.80 }], ["ACCELTRA", "PRIME", "BARREL"]), false);
    assert.equal(paddleConfiable([{ confidence: 0.95 }], ["A", "B", "C", "D"]), false);
    assert.equal(paddleConfiable([], ["FORMA"]), false);
});

test("creaCacheCeldas acepta ruido leve y rechaza un cambio local de un carácter", () => {
    const imgBase = creaImg(128, 128, (x, y) => (y >= 88 && y <= 112 && x >= 20 && x <= 108 ? [200, 180, 120, 255] : [16, 16, 16, 255]));
    const imgRuido = creaImg(128, 128, (x, y) => (y >= 88 && y <= 112 && x >= 20 && x <= 108 ? [196, 177, 118, 255] : [19, 19, 19, 255]));
    const imgDistinta = creaImg(128, 128, (x, y) => {
        if (y >= 92 && y <= 110 && x >= 88 && x <= 98) return [16, 16, 16, 255];
        return y >= 88 && y <= 112 && x >= 20 && x <= 108 ? [200, 180, 120, 255] : [16, 16, 16, 255];
    });

    const hBase = huellaBandaNombre(imgBase, 0, 0, 128, 128);
    const hRuido = huellaBandaNombre(imgRuido, 0, 0, 128, 128);
    const hDistinta = huellaBandaNombre(imgDistinta, 0, 0, 128, 128);

    assert.equal(mismaBandaNombre(hBase, hRuido), true);
    assert.equal(mismaBandaNombre(hBase, hDistinta), false);

    const cache = creaCacheCeldas({ max: 2 });
    cache.guarda("inv", hBase, { words: ["AXI", "B5", "RELIC"], relicMatch: "Axi B5" });
    assert.deepEqual(cache.busca("inv", hRuido), { words: ["AXI", "B5", "RELIC"], relicMatch: "Axi B5" });
    assert.equal(cache.busca("inv", hDistinta), null);
    assert.equal(cache.busca("otro", hRuido), null);
});
