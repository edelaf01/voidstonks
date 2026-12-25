import test from "node:test";
import assert from "node:assert/strict";
import { abreReliquia, cierraFisura, esperaFisura, hayFisuras, pasaFisura, produccionAhora, siega, sorteaEfecto, ventajasFisura } from "../deploy/js/utils/arrozal/fisuras.js";
import { avanza, compra, mideFaccion, partidaNueva, plantaEn, ponForma, produccion, repara } from "../deploy/js/utils/arrozal/motor.js";
import { NUMEROS } from "../deploy/js/utils/arrozal/numeros.js";
import { abrePartida } from "../deploy/js/utils/arrozal/partida.js";
import { EFECTOS_FISURA, FISURA, HORA_ARROZAL, MEJORAS_FISURA, MINUTO_ARROZAL, RANGO_MAXIMO } from "../deploy/js/utils/arrozal/reglas.js";
import { ARROZAL_FISURA_TEXTS } from "../deploy/js/assets/arrozal_fisura_texts.js";

const T0 = 1_800_000_000_000;
const casi = (a, b) => assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${a} no es ${b}`);
const tirando = (...tiradas) => () => tiradas.shift() ?? 0.5;

function campo() {
  const e = partidaNueva(T0);
  Object.assign(e, { vida: 1e9, grano: 1e9, abonos: 10, mejoras: { resiembra: 1, voidy: 5 } });
  compra(e, "G", 2);
  compra(e, "C", 2);
  plantaEn(e, [[0, "G"], [1, "C"], [2, "C"], [3, "G"]]);
  avanza(e, T0 + MINUTO_ARROZAL);
  return e;
}

function pasaRato(e, ms, opciones) {
  let grano = 0;
  for (let queda = ms; queda > 0; queda -= 100) grano += pasaFisura(e, Math.min(100, queda), opciones).grano;
  return grano;
}

const tiradaDe = (id) => {
  const pesos = Object.entries(EFECTOS_FISURA);
  const total = pesos.reduce((s, [, { peso }]) => s + peso, 0);
  let antes = 0;
  for (const [otro, { peso }] of pesos) {
    if (otro === id) return (antes + peso / 2) / total;
    antes += peso;
  }
};

const normal = (queda) => ({ id: null, oleada: 0, quedan: 1, queda });

function conEfecto(e, id, ...resto) {
  Object.assign(e.fisura, { cerradas: Math.max(1, e.fisura.cerradas), ultima: null, abierta: normal(5000) });
  return cierraFisura(e, tirando(tiradaDe(id), 0.5, ...resto));
}

test("la primera fisura sale a los 45 segundos, espera y da Sobrecarga", () => {
  const e = campo();
  e.vida = 0;
  assert.equal(hayFisuras(e), false);
  pasaRato(e, MINUTO_ARROZAL);
  assert.equal(e.fisura.falta, FISURA.primeraMs);
  e.vida = FISURA.desde;
  pasaRato(e, FISURA.primeraMs);
  assert.ok(e.fisura.abierta);
  pasaRato(e, MINUTO_ARROZAL);
  assert.ok(e.fisura.abierta);
  assert.equal(cierraFisura(e, () => 0).fisura.id, "sobrecarga");
  assert.deepEqual([e.fisura.cerradas, e.fisura.abierta], [1, null]);
  assert.equal(cierraFisura(e), null);
});

test("las siguientes tardan unos siete minutos y medio y se pierden en silencio", () => {
  let suma = 0;
  const e = campo();
  for (let k = 0; k < 2000; k++) suma += esperaFisura(e, () => (k + 0.5) / 2000);
  assert.ok(Math.abs(suma / 2000 / MINUTO_ARROZAL - 7.45) < 0.1);
  Object.assign(e.fisura, { cerradas: 1, falta: 100 });
  pasaRato(e, 100);
  assert.equal(e.fisura.abierta.queda, FISURA.duraMs);
  assert.equal(pasaRato(e, FISURA.duraMs, { azar: () => 0 }), 0);
  assert.deepEqual([e.fisura.abierta, e.fisura.cerradas, e.fisura.falta], [null, 1, FISURA.esperaMinima * MINUTO_ARROZAL]);
  e.fisura.falta = 1;
  pasaRato(e, FISURA.sinPrisaMs - 100, { sinPrisa: true });
  assert.ok(e.fisura.abierta);
  pasaRato(e, 300, { sinPrisa: true });
  assert.equal(e.fisura.abierta, null);
});

test("el efecto anterior sale cinco veces menos y uno que no cabe es Sobrecarga", () => {
  const e = campo();
  const cuenta = (id) => Array.from({ length: 1000 }, (_, k) => sorteaEfecto(e, () => (k + 0.5) / 1000)).filter((x) => x === id).length;
  const antes = cuenta("botin");
  e.fisura.ultima = "botin";
  assert.ok(cuenta("botin") < antes / 3);
  e.edificios.C = 0;
  assert.equal(cuenta("estirpe"), 0);
});

test("Estirpe solo elige facciones con edificios productivos y no se da con una sola", () => {
  const e = partidaNueva(T0);
  Object.assign(e, { vida: 1e9, grano: 1e9, mejoras: { resiembra: 1, voidy: 5 } });
  compra(e, "G", 1);
  compra(e, "C", 1);
  e.maximos.I = 1;
  plantaEn(e, [[0, "G"], [1, "C"], [2, "I"], [3, "I"]]);
  const elegidas = [];
  for (let k = 0; k < 200; k++) {
    e.fisura.efectos = [];
    elegidas.push(conEfecto(e, "estirpe", (k + 0.5) / 200).fisura.c);
  }
  assert.ok(elegidas.every((c) => c === "G" || c === "C"));
  const { G, C } = NUMEROS.edificios.base;
  const pesoG = G.porMinuto / (G.porMinuto + C.porMinuto);
  assert.ok(Math.abs(elegidas.filter((c) => c === "G").length / 200 - pesoG) < 0.01);
  e.edificios.C = 0;
  assert.equal(conEfecto(e, "estirpe", 0).fisura.id, "sobrecarga");
});

test("el Botín da ocho minutos o el 15 % de lo guardado, lo que sea menos", () => {
  const e = campo();
  const porMinuto = produccion(e);
  casi(conEfecto(e, "botin").grano, porMinuto * 8);
  e.grano = 10;
  casi(conEfecto(e, "botin").grano, 1.5);
});

test("Sobrecarga y Estirpe pagan de continuo y se multiplican entre sí", () => {
  const e = campo();
  const porMinuto = produccion(e);
  conEfecto(e, "sobrecarga");
  casi(pasaRato(e, 10000), (porMinuto * 6) / 6);
  casi(pasaRato(e, 2 * MINUTO_ARROZAL), (porMinuto * 6 * 67) / 60);
  assert.deepEqual(e.fisura.efectos, []);
  const { fisura } = conEfecto(e, "estirpe", 0);
  const suya = mideFaccion(e, fisura.c);
  casi(produccionAhora(e), porMinuto + 9 * suya);
  conEfecto(e, "sobrecarga");
  casi(produccionAhora(e), 7 * (porMinuto + 9 * suya));
  e.grano = 1e12;
  casi(conEfecto(e, "botin").grano, 8 * 7 * (porMinuto + 9 * suya));
});

test("repetir un efecto suma tiempo hasta el doble y ninguna fisura paga más de cuatro horas", () => {
  const e = campo();
  for (let k = 0; k < 4; k++) conEfecto(e, "sobrecarga");
  assert.deepEqual(e.fisura.efectos.map(({ queda }) => queda), [2 * EFECTOS_FISURA.sobrecarga.dura]);
  const porMinuto = produccion(e);
  e.fisura.efectos = [{ id: "sobrecarga", c: null, queda: 1000 }, { id: "sobrecarga", c: null, queda: 1000 }];
  casi(conEfecto(e, "botin").grano, porMinuto * FISURA.topeMinutos);
});

test("la Siega paga seis toques por segundo como mucho", () => {
  const e = campo();
  const porMinuto = produccion(e);
  assert.equal(siega(e), null);
  conEfecto(e, "siega");
  let pagados = 0;
  for (let k = 0; k < 100; k++) {
    pasaFisura(e, 50);
    for (let j = 0; j < 3; j++) pagados += siega(e) ? 1 : 0;
  }
  assert.ok(Math.abs(pagados - 5 * FISURA.toquesSegundo) <= FISURA.toquesSeguidos, String(pagados));
  casi(e.fisura.pagado, pagados * EFECTOS_FISURA.siega.minutosToque);
  pasaRato(e, 200);
  casi(siega(e).grano, porMinuto * EFECTOS_FISURA.siega.minutosToque);
  pasaRato(e, 5000);
  assert.equal(siega(e), null);
});

test("la Cadena paga más en cada grieta y se corta si una se escapa", () => {
  const e = campo();
  const porMinuto = produccion(e);
  const cita = conEfecto(e, "cadena") && e.fisura.falta;
  const pagos = EFECTOS_FISURA.cadena.oleadas.map(() => cierraFisura(e).grano / porMinuto);
  pagos.forEach((n, i) => casi(n, EFECTOS_FISURA.cadena.oleadas[i]));
  assert.deepEqual([e.fisura.abierta, e.fisura.cerradas, e.fisura.falta], [null, 2, cita]);
  conEfecto(e, "cadena");
  cierraFisura(e);
  pasaRato(e, EFECTOS_FISURA.cadena.grietaMs);
  assert.equal(cierraFisura(e), null);
});

test("la Tormenta da medio minuto por cada una de sus veinte grietas", () => {
  const e = campo();
  const porMinuto = produccion(e);
  conEfecto(e, "tormenta");
  let grano = 0;
  for (let res = cierraFisura(e); res; res = cierraFisura(e)) grano += res.grano;
  casi(grano, 10 * porMinuto);
});

test("las reliquias se guardan de dos en dos y se abren sin tocar la siguiente fisura", () => {
  const e = campo();
  const tirada = tiradaDe("reliquia");
  for (let k = 1; k <= FISURA.bolsillo; k++) {
    conEfecto(e, "reliquia");
    assert.equal(e.fisura.reliquias, k);
  }
  assert.equal(conEfecto(e, "reliquia").fisura.id, "sobrecarga");
  e.fisura.abierta = normal(5000);
  assert.equal(abreReliquia(e), null);
  e.fisura.abierta = null;
  const { falta, cerradas } = e.fisura;
  assert.notEqual(abreReliquia(e, () => tirada).fisura.id, "reliquia");
  assert.deepEqual([e.fisura.reliquias, e.fisura.falta, e.fisura.cerradas], [FISURA.bolsillo - 1, falta, cerradas]);
});

test("las mejoras llegan a las 7, 27 y 77 cerradas", () => {
  const e = campo();
  for (const [id, { cerradas }] of Object.entries(MEJORAS_FISURA)) {
    e.fisura.cerradas = cerradas - 1;
    assert.equal(conEfecto(e, "botin").fisura.mejora, id);
    assert.equal(conEfecto(e, "botin").fisura.mejora, null);
  }
  const { esperaMinima } = FISURA;
  casi(esperaFisura(e, () => 0), esperaMinima * MINUTO_ARROZAL * 0.75 ** 2);
  assert.deepEqual(ventajasFisura(77), { prisa: 0.75 ** 2, duraMs: 26000, alarga: 1.5 });
  conEfecto(e, "sobrecarga");
  assert.equal(e.fisura.efectos[0].queda, EFECTOS_FISURA.sobrecarga.dura * 1.5);
});

test("al volver, lo que estaba en pantalla sigue igual y no se paga el rato fuera", () => {
  const e = campo();
  conEfecto(e, "sobrecarga");
  Object.assign(e.fisura, { falta: 5 * MINUTO_ARROZAL, abierta: normal(900) });
  const antes = structuredClone(e.fisura);
  const { grano } = pasaFisura(e, HORA_ARROZAL);
  assert.equal(grano, 0);
  assert.deepEqual(e.fisura, { ...antes, abierta: normal(FISURA.vuelveMs) });
  e.fisura.abierta = null;
  pasaFisura(e, FISURA.ausenciaMs, { azar: () => 0.5 });
  assert.equal(e.fisura.falta, 40000);
});

test("la fisura va y vuelve en la partida guardada; Forma y reparación apagan los efectos", () => {
  const e = campo();
  e.grano = e.vida;
  conEfecto(e, "estirpe", 0);
  for (const abierta of [normal(4000), { id: "tormenta", oleada: 0, quedan: 12, queda: 3000 }]) {
    Object.assign(e.fisura, { cerradas: 9, reliquias: 2, abierta });
    assert.deepEqual(abrePartida(JSON.stringify(e)).fisura, e.fisura);
  }
  const { fisura, ...sinFisura } = e;
  assert.deepEqual(abrePartida(JSON.stringify(sinFisura)), { ...sinFisura, fisura: partidaNueva(T0).fisura });
  const mala = { falta: -1, cerradas: "x", ultima: "nada", efectos: [{ id: "toString", queda: 1 }, { id: "estirpe", c: "Z", queda: 1 }], abierta: 7, pagado: null };
  assert.deepEqual(abrePartida(JSON.stringify({ ...e, fisura: mala })).fisura, partidaNueva(T0).fisura);
  repara(e, e.t);
  assert.deepEqual([e.fisura.efectos, e.fisura.abierta, e.fisura.cerradas], [[], null, fisura.cerradas]);
  conEfecto(e, "sobrecarga");
  e.grano = 1e15;
  compra(e, "rango", RANGO_MAXIMO);
  assert.ok(ponForma(e, 0));
  assert.deepEqual([e.fisura.efectos, e.fisura.cerradas], [[], 10]);
});

test("cada efecto tiene sus textos en los dos idiomas", () => {
  for (const { efectos, mejoras } of Object.values(ARROZAL_FISURA_TEXTS)) {
    assert.deepEqual(Object.keys(efectos), Object.keys(EFECTOS_FISURA));
    assert.deepEqual(Object.keys(mejoras), Object.keys(MEJORAS_FISURA));
  }
  assert.deepEqual(Object.keys(ARROZAL_FISURA_TEXTS.es), Object.keys(ARROZAL_FISURA_TEXTS.en));
});
