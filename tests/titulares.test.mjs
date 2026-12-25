import test from "node:test";
import assert from "node:assert/strict";
import { cobraTitular, premioTitular, sorteaTitular } from "../deploy/js/utils/arrozal/titulares.js";
import { MEDIDAS } from "../deploy/js/utils/arrozal/logros.js";
import { compra, partidaNueva, plantaEn, produccion } from "../deploy/js/utils/arrozal/motor.js";
import { TITULAR } from "../deploy/js/utils/arrozal/reglas.js";
import { ARROZAL_TITULARES } from "../deploy/js/assets/arrozal_titulares_texts.js";

const T0 = 1_800_000_000_000;
const tirando = (...tiradas) => () => tiradas.shift();

test("solo salen titulares que tocan, sin repetir el anterior", () => {
  const e = partidaNueva(T0);
  const [libre, otra, forma] = [{ pide: {} }, { pide: {} }, { pide: { formas: 1 } }];
  const filas = [libre, otra, forma];
  assert.equal(sorteaTitular(e, filas, null, tirando(0.99, 0.5)).fila, otra);
  assert.equal(sorteaTitular(e, filas, otra, tirando(0.99, 0.5)).fila, libre);
  e.formas = 1;
  assert.equal(sorteaTitular(e, filas, null, tirando(0.99, 0.5)).fila, forma);
});

test("uno de cada cincuenta lleva premio y paga dos minutos de campo", () => {
  const e = partidaNueva(T0);
  Object.assign(e, { vida: 100, grano: 100, mejoras: { ...e.mejoras, resiembra: 1, voidy: 2 } });
  compra(e, "G", 1);
  plantaEn(e, [[0, "G"]]);
  assert.ok(sorteaTitular(e, ARROZAL_TITULARES, null, tirando(0, TITULAR.premiado / 2)).premiado);
  assert.ok(!sorteaTitular(e, ARROZAL_TITULARES, null, tirando(0, TITULAR.premiado)).premiado);
  const { grano } = e;
  const premio = produccion(e) * TITULAR.minutos;
  assert.ok(premio > 0);
  assert.ok(Math.abs(cobraTitular(e).grano - premio) < 1e-9);
  assert.ok(Math.abs(e.grano - grano - premio) < 1e-9);
});

test("los titulares son cortos, están en dos idiomas y piden medidas que existen", () => {
  for (const { es, en, pide } of ARROZAL_TITULARES) {
    for (const frase of [es, en]) assert.ok(frase && frase.split(" ").length <= 10, frase);
    for (const mide of Object.keys(pide)) assert.ok(MEDIDAS[mide], mide);
  }
});

test("lo que anuncia premioTitular coincide con lo que paga cobraTitular", () => {
  const e = partidaNueva(T0);
  Object.assign(e, { vida: 1000, grano: 1000, abonos: 4, mejoras: { ...e.mejoras, resiembra: 1, voidy: 3 } });
  compra(e, "G", 2);
  compra(e, "C", 1);
  plantaEn(e, [[0, "G"], [1, "C"]]);
  const anunciado = premioTitular(e);
  const antes = e.grano;
  const { grano } = cobraTitular(e);
  assert.ok(anunciado > 0);
  assert.equal(grano, anunciado);
  assert.ok(Math.abs(e.grano - antes - anunciado) < 1e-9);
});
