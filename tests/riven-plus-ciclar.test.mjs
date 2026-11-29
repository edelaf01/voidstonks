import test from "node:test";
import assert from "node:assert/strict";
import { plusPorCiclar } from "../deploy/js/services/rivens/riven_appraisal.service.js";

test("n suficiente devuelve rango", () => {
  const wfmArma = {
    sin_tirar: [30, 10, 20, 30],
    tirado: [25, 40, 50, 70]
  };
  assert.deepEqual(plusPorCiclar(wfmArma), {
    min: 20,
    max: 50,
    nSin: 30,
    nTirado: 25
  });
});

test("n insuficiente devuelve null", () => {
  const wfmArma = {
    sin_tirar: [30, 10, 20, 30],
    tirado: [5, 40, 50, 70]
  };
  assert.equal(plusPorCiclar(wfmArma), null);
});

test("sin plus positivo devuelve null", () => {
  const wfmArma = {
    sin_tirar: [30, 10, 50, 60],
    tirado: [25, 40, 60, 80]
  };
  assert.equal(plusPorCiclar(wfmArma), null);
});

test("datos ausentes devuelve null", () => {
  assert.equal(plusPorCiclar(undefined), null);
  assert.equal(plusPorCiclar({ sin_tirar: [30, 10, 20, 30] }), null);
});
