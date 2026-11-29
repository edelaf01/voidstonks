import { test } from "node:test";
import assert from "node:assert/strict";
import { edadMs, formatDataAge } from "../deploy/js/utils/edad_datos.js";

const t = { dataFreshMin: "{n} min", dataFreshHour: "{n} h", dataFreshDay: "{n} d" };

test("formatDataAge formatea minutos con mínimo 1 min", () => {
  assert.equal(formatDataAge(5 * 60000, t), "5 min");
  assert.equal(formatDataAge(10000, t), "1 min");
});

test("formatDataAge formatea horas y días", () => {
  assert.equal(formatDataAge(3 * 3600000, t), "3 h");
  assert.equal(formatDataAge(2 * 86400000, t), "2 d");
});

test("formatDataAge y edadMs devuelven null con entradas inválidas", () => {
  assert.equal(formatDataAge(null, t), null);
  assert.equal(edadMs(null), null);
  assert.equal(edadMs("basura"), null);
});

test("edadMs calcula edad desde ISO y acota a 0 si es futura", () => {
  assert.equal(edadMs("2026-11-29T10:00:00Z", Date.parse("2026-11-29T10:30:00Z")), 1800000);
  assert.equal(edadMs(1000, 500), 0);
});
