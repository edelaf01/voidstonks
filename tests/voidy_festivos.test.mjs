import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ANIMACIONES, disfrazDe, fiestaDe, pascua, ropaDe } from "../deploy/js/utils/voidy_festivos.js";

const en = (anio, mes, dia, idioma = "es", hora = 0) => fiestaDe(new Date(anio, mes - 1, dia, hora, 59), idioma);
const GESTOS = ["jump", "fall", "land", "sit", "sleep", "wave", "point", "curious"];
const FILAS = { halloween: [23, 75], navidad: [15, 31], anonuevo: [39, 40], reyes: [48, 49], valentin: [57, 58], semanasanta: [66, 67], arroz: [29, 83] };
const fila = (papel, disfraz) => ANIMACIONES[ropaDe(papel, disfraz, () => 0)].fila;

test("cada fiesta empieza y acaba en su día, ambos incluidos", () => {
  const limites = [
    ["halloween", [10, 26], [11, 2], [10, 25], [11, 3]],
    ["navidad", [12, 18], [12, 30], [12, 17], null],
    ["anonuevo", [12, 31], [1, 2], null, null],
    ["reyes", [1, 3], [1, 7], null, [1, 8]],
    ["valentin", [2, 12], [2, 15], [2, 11], [2, 16]],
  ];
  for (const [fiesta, primero, ultimo, antes, despues] of limites) {
    assert.equal(en(2027, ...primero), fiesta);
    assert.equal(en(2027, ...ultimo, "en", 23), fiesta);
    for (const fuera of [antes, despues]) if (fuera) assert.equal(en(2027, ...fuera, "es", 23), "");
  }
});

test("Semana Santa sigue a la Pascua de cada año y solo sale en español", () => {
  for (const [anio, mes, dia] of [[2027, 3, 28], [2028, 4, 16]]) {
    assert.deepEqual(pascua(anio), new Date(anio, mes - 1, dia));
    assert.equal(en(anio, mes, dia, "es", 23), "semanasanta");
    assert.equal(en(anio, mes, dia - 7), "semanasanta");
    assert.equal(en(anio, mes, dia - 8, "es", 23), "");
    assert.equal(en(anio, mes, dia + 1), "");
    assert.equal(en(anio, mes, dia, "en"), "");
  }
});

test("cada disfraz tiene su fila en cada movimiento y fuera de fiestas nada cambia", () => {
  for (const [disfraz, [anda, gestos]] of Object.entries(FILAS)) {
    assert.deepEqual([fila("idle", disfraz), fila("walk", disfraz)], [anda, anda]);
    assert.deepEqual(GESTOS.map((g) => fila(g, disfraz)), GESTOS.map((_, i) => gestos + i), disfraz);
    for (const p of ["work", "panic"]) assert.equal(fila(p, disfraz), fila("curious", disfraz));
  }
  for (const p of ["idle", "walk", "work", "panic", "tf2_hats", ...GESTOS]) assert.equal(ropaDe(p, ""), p);
  assert.deepEqual(["reposo", "celebra"].map((p) => ropaDe(p, "")), ["idle", "idle"]);
});

test("la fiesta manda sobre el sombrero de paja y el arrozal sale al hablar de farmeo", () => {
  assert.equal(disfrazDe(new Date(2026, 11, 24), "es", true), "navidad");
  assert.equal(disfrazDe(new Date(2027, 2, 24), "es", true), "semanasanta");
  assert.equal(disfrazDe(new Date(2027, 2, 24), "en", true), "arroz");
  assert.equal(disfrazDe(new Date(2027, 5, 1), "es", false), "");
  for (const disfraz of ["", "navidad"]) assert.deepEqual([0, 0.99].map((azar) => ANIMACIONES[ropaDe("farmeo", disfraz, () => azar)].fila), [27, 28]);
});

test("toda la ropa existe, cabe en la hoja y no usa las filas con logos", () => {
  const png = readFileSync(new URL("../deploy/assets/voidy.png", import.meta.url));
  const [ancho, alto] = [png.readUInt32BE(16) / 24, png.readUInt32BE(20) / 24];
  for (const { fila, cuadros } of Object.values(ANIMACIONES)) assert.ok(fila < alto && cuadros <= ancho && fila !== 26 && fila !== 30);
  for (const fiesta of Object.keys(FILAS)) for (const p of ["idle", "walk", "reposo", "tf2_hats", "celebra"]) for (const azar of [0, 0.99]) assert.ok(ANIMACIONES[ropaDe(p, fiesta, () => azar)], `${fiesta} ${p}`);
});
