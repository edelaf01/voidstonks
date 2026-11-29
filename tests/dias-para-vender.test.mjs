import { test } from "node:test";
import assert from "node:assert/strict";

const { diasParaVender, DIAS_PARA_VENDER } = await import(
  "../deploy/js/utils/inventory/dias_para_vender.js"
);

test("constante DIAS_PARA_VENDER", () => {
  assert.equal(DIAS_PARA_VENDER.TOPE, 60);
});

test("volumen o qty invalidos devuelven null", () => {
  assert.equal(diasParaVender(), null);
  assert.equal(diasParaVender({ volumen: 0, qty: 10 }), null);
  assert.equal(diasParaVender({ volumen: -1, qty: 10 }), null);
  assert.equal(diasParaVender({ volumen: Infinity, qty: 10 }), null);
  assert.equal(diasParaVender({ volumen: 10, qty: 0 }), null);
  assert.equal(diasParaVender({ volumen: 10, qty: -1 }), null);
  assert.equal(diasParaVender({ volumen: 10, qty: NaN }), null);
});

test("redondea hacia arriba y minimo 1", () => {
  assert.deepEqual(diasParaVender({ volumen: 4, qty: 10 }), { dias: 3, nivel: "rapido" });
  assert.deepEqual(diasParaVender({ volumen: 5, qty: 1 }), { dias: 1, nivel: "rapido" });
});

test("niveles rapido normal y lento en sus fronteras", () => {
  assert.deepEqual(diasParaVender({ volumen: 1, qty: 3 }), { dias: 3, nivel: "rapido" });
  assert.deepEqual(diasParaVender({ volumen: 1, qty: 14 }), { dias: 14, nivel: "normal" });
  assert.deepEqual(diasParaVender({ volumen: 1, qty: 15 }), { dias: 15, nivel: "lento" });
});
