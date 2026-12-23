import { test } from "node:test";
import assert from "node:assert/strict";
import { state } from "../deploy/js/state.js";
import { fmtNumero, fmtFecha, fmtRestante } from "../deploy/js/utils/formato.js";

const S = 1000, M = 60 * S, H = 60 * M, D = 24 * H;

test("fmtNumero y fmtFecha siguen el idioma de la web", () => {
  const antes = state.currentLang;
  try {
    state.currentLang = "es";
    assert.equal(fmtNumero(1234567.5), "1.234.567,5");
    assert.equal(fmtFecha(0, { day: "numeric", month: "short", timeZone: "UTC" }), "1 ene");
    state.currentLang = "en";
    assert.equal(fmtNumero(1234567.5), "1,234,567.5");
    assert.equal(fmtFecha(0, { day: "numeric", month: "short", timeZone: "UTC" }), "Jan 1");
  } finally {
    state.currentLang = antes;
  }
});

test("el idioma pasado como argumento manda", () => {
  assert.equal(fmtNumero(1234, { useGrouping: "always" }, "es"), "1.234");
  assert.equal(fmtNumero(1234, undefined, "en"), "1,234");
});

test("fmtRestante recorta por la unidad más grande", () => {
  assert.equal(fmtRestante(2 * D + 3 * H + 4 * M + 5 * S), "2d 3h 4m");
  assert.equal(fmtRestante(3 * H + 4 * M + 5 * S), "3h 4m 5s");
  assert.equal(fmtRestante(5 * S), "0m 5s");
  assert.equal(fmtRestante(-5 * S), "0m 0s");
});

test("fmtRestante: opciones", () => {
  assert.equal(fmtRestante(26 * H + 5 * M, { dias: false, desde: "h" }), "26h 5m 0s");
  assert.equal(fmtRestante(5 * S, { desde: "h" }), "0h 0m 5s");
  assert.equal(fmtRestante(5 * S, { dias: false, desde: "s" }), "5s");
  assert.equal(fmtRestante(H + 4 * M + 40 * S, { dias: false, segundos: false }), "1h 5m");
  assert.equal(fmtRestante(H + 4 * M, { dias: false, segundos: false, relleno: true }), "1h 04m");
  assert.equal(fmtRestante(4 * M, { dias: false, segundos: false, relleno: true }), "4m");
});
