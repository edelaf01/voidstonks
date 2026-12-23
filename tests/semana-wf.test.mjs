import { test } from "node:test";
import assert from "node:assert/strict";
import { finSemana, indiceCiclo, inicioSemana, semanasDesde } from "../deploy/js/utils/semana_wf.js";

const LUNES = Date.UTC(2026, 11, 21);
const SEMANA = 7 * 86400000;

test("la semana va de lunes a lunes a las 00:00 UTC", () => {
  for (const ms of [LUNES, LUNES + SEMANA - 1]) {
    assert.equal(inicioSemana(ms), LUNES);
    assert.equal(finSemana(ms), LUNES + SEMANA);
  }
  assert.equal(inicioSemana(LUNES - 1), LUNES - SEMANA);
});

test("cuenta semanas completas desde un lunes", () => {
  assert.equal(semanasDesde("2026-12-21", LUNES + SEMANA - 1), 0);
  assert.equal(semanasDesde("2026-12-21", LUNES + SEMANA), 1);
});

test("el ciclo da la vuelta hacia delante y hacia atrás", () => {
  assert.equal(indiceCiclo("2026-12-21", 2, 3, LUNES), 2);
  assert.equal(indiceCiclo("2026-12-21", 2, 3, LUNES + SEMANA), 0);
  assert.equal(indiceCiclo("2026-12-21", 0, 3, LUNES - SEMANA), 2);
});
