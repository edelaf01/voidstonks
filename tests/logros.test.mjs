import test from "node:test";
import assert from "node:assert/strict";
import { cumple, daLogros, MEDIDAS, tramoDeLuz } from "../deploy/js/utils/arrozal/logros.js";
import { luzDelLoto } from "../deploy/js/utils/arrozal/mejoras.js";
import { avanza, compra, partidaNueva, plantaEn, produccion } from "../deploy/js/utils/arrozal/motor.js";
import { abrePartida } from "../deploy/js/utils/arrozal/partida.js";
import { LOGROS, LUZ, MINUTO_ARROZAL } from "../deploy/js/utils/arrozal/reglas.js";
import { ARROZAL_LOGROS_TEXTS } from "../deploy/js/assets/arrozal_logros_texts.js";

const T0 = 1_800_000_000_000;

function plantada() {
  const e = partidaNueva(T0);
  Object.assign(e, { vida: 1e4, grano: 500, mejoras: { ...e.mejoras, resiembra: 1, voidy: 2 } });
  compra(e, "G", 1);
  compra(e, "C", 1);
  plantaEn(e, [[0, "G"], [1, "C"], [2, "G"], [3, "G"]]);
  avanza(e, T0 + MINUTO_ARROZAL);
  return e;
}

test("un logro llega al cumplir su meta, una sola vez", () => {
  const e = partidaNueva(T0);
  assert.deepEqual(daLogros(e), []);
  e.vida = LOGROS.grano1.meta;
  assert.ok(daLogros(e).includes("grano1"));
  assert.deepEqual(daLogros(e), []);
  assert.ok(cumple(e, {}));
  assert.ok(!cumple(e, { vida: 1, formas: 1 }));
});

test("la Luz del Loto sube la producción por logro y por casilla del álbum", () => {
  const e = plantada();
  const antes = produccion(e);
  e.logros = ["grano1", "hoz1"];
  e.album.G = [3, 0, 1, 0];
  assert.ok(Math.abs(luzDelLoto(e) - (2 * LUZ.logro + 2 * LUZ.casilla)) < 1e-12);
  assert.ok(Math.abs(produccion(e) / antes - 1 - luzDelLoto(e)) < 1e-9);
  assert.equal(tramoDeLuz(e), 0);
  e.logros = Object.keys(LOGROS);
  assert.equal(tramoDeLuz(e), 3);
});

test("una partida sin logros abre sin perder nada y los guardados vuelven sin repetidos", () => {
  const { logros, ...vieja } = plantada();
  assert.deepEqual(logros, []);
  const abierta = abrePartida(JSON.stringify(vieja));
  assert.deepEqual(abierta, { ...vieja, logros: [] });
  const produce = produccion(abierta);
  daLogros(abierta);
  assert.ok(produccion(abierta) > produce);
  const conBasura = { ...abierta, logros: [...abierta.logros, ...abierta.logros, "inventado"] };
  assert.deepEqual(abrePartida(JSON.stringify(conBasura)).logros, abierta.logros);
});

test("la facción que ocupa un tercio del campo atrae el doble de visitas", () => {
  const visitaCon = (tirada) => {
    const e = plantada();
    e.proximaVisita = e.t;
    avanza(e, e.t + MINUTO_ARROZAL, { azar: () => tirada, visitan: ["G", "C"] });
    return e.visita?.c;
  };
  assert.equal(visitaCon(0.6), "G");
  assert.equal(visitaCon(0.7), "C");
});

test("cada logro tiene medida y textos en los dos idiomas", () => {
  for (const t of Object.values(ARROZAL_LOGROS_TEXTS)) {
    assert.deepEqual(Object.keys(t.nombres), Object.keys(LOGROS));
    for (const { mide } of Object.values(LOGROS)) assert.ok(MEDIDAS[mide] && t.medidas[mide], mide);
  }
});
