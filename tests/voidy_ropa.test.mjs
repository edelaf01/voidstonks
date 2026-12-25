import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { PIEZAS_ROPA, anclaDe, cuadroDePieza, normalizaRopa, piezasPuestas } from "../deploy/js/utils/voidy_ropa.js";

const ASSETS = new URL("../deploy/assets/voidy_ropa/", import.meta.url);

test("normalizaRopa descarta lo que no es un conjunto de ropa", () => {
  for (const malo of [null, undefined, "cabeza_paja", ["cabeza_paja"]]) assert.equal(normalizaRopa(malo), null);
});

test("normalizaRopa vacía los huecos con piezas desconocidas o de otro hueco", () => {
  assert.deepEqual(normalizaRopa({ cabeza: "cabeza_paja", cara: "espalda_orokin", espalda: "no_existe", otro: 1 }), {
    cabeza: "cabeza_paja",
    cara: null,
    espalda: null,
  });
});

test("piezasPuestas va de la espalda a la cabeza y salta los huecos vacíos", () => {
  const ids = (ropa) => piezasPuestas(ropa).map((p) => p.id);
  assert.deepEqual(ids({ cabeza: "cabeza_lotus", cara: "cara_visor", espalda: "espalda_orokin" }), ["espalda_orokin", "cara_visor", "cabeza_lotus"]);
  assert.deepEqual(ids({ cabeza: "cabeza_lotus", cara: null, espalda: null }), ["cabeza_lotus"]);
  assert.deepEqual(ids(null), []);
});

test("cuadroDePieza da la vuelta y se queda en el primero si no hay movimiento", () => {
  const pieza = PIEZAS_ROPA.cabeza_lotus;
  assert.equal(cuadroDePieza(pieza, 250), 1);
  assert.equal(cuadroDePieza(pieza, 1000), 0);
  assert.equal(cuadroDePieza(pieza, 250, true), 0);
  assert.equal(cuadroDePieza(PIEZAS_ROPA.cabeza_paja, 250), 0);
  assert.equal(cuadroDePieza(null, 250), 0);
});

test("anclaDe devuelve null fuera de la tabla", () => {
  const tabla = { 0: [[1, 2]] };
  assert.deepEqual(anclaDe(tabla, 0, 0), [1, 2]);
  assert.equal(anclaDe(tabla, 0, 1), null);
  assert.equal(anclaDe(tabla, 4, 0), null);
});

test("cada pieza tiene su dibujo y su icono", () => {
  for (const { archivo, icono } of Object.values(PIEZAS_ROPA)) {
    assert.ok(existsSync(new URL(archivo, ASSETS)), archivo);
    assert.ok(existsSync(new URL(icono, ASSETS)), icono);
  }
});
