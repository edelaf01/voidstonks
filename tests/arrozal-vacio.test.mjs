import test from "node:test";
import assert from "node:assert/strict";
import { ARROZAL_VACIO_TEXTS } from "../deploy/js/assets/arrozal_vacio_texts.js";
import { ofertaEdificio } from "../deploy/js/utils/arrozal/edificios.js";
import { produccionAhora } from "../deploy/js/utils/arrozal/fisuras.js";
import { avanza, compra, partidaNueva, produccion, usaHabilidad } from "../deploy/js/utils/arrozal/motor.js";
import { abrePartida } from "../deploy/js/utils/arrozal/partida.js";
import { HORA_ARROZAL, MINUTO_ARROZAL } from "../deploy/js/utils/arrozal/reglas.js";
import {
  bonosSindicato,
  descuentoEdificio,
  descuentoSindicato,
  eligeEscuela,
  eligeSindicato,
  pasaVacio,
  puedeLanzar,
  siguienteCargaPactoMs,
  VACIO,
  voidReapReward,
} from "../deploy/js/utils/arrozal/vacio.js";

const T0 = 1_800_000_000_000;

function partidaLista(ahora = T0) {
  const e = partidaNueva(ahora);
  e.vida = 50000;
  e.grano = 50000;
  e.mejoras = { resiembra: 1, voidy: 3 };
  e.edificios.G = 10;
  e.edificios.C = 5;
  e.maximos.G = 10;
  e.maximos.C = 5;
  e.pedido = { lados: ["G", "C"], elegido: "G", lleva: 10000, meta: 10000 };
  e.parcelas.forEach((p) => { p.viva = true; p.lista = ahora + 1000; });
  return e;
}

function claves(obj, prefijo = "") {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === "object" && !Array.isArray(v) ? claves(v, `${prefijo}${k}.`) : [`${prefijo}${k}`],
  ).sort();
}

test("energía del Vacío recarga por UTC con Zenurik, Suda, Sobrecarga y sin castigo si retrocede el reloj", () => {
  const e = partidaLista(T0);
  e.vacio.e = 0;
  pasaVacio(e, T0 + 20 * MINUTO_ARROZAL);
  assert.ok(Math.abs(e.vacio.e - 50) < 1e-6);

  pasaVacio(e, T0 + 5 * MINUTO_ARROZAL);
  assert.ok(Math.abs(e.vacio.e - 50) < 1e-6);

  e.vacio.e = 0;
  e.vacio.t = T0 + 20 * MINUTO_ARROZAL;
  e.vacio.sobre = 2 * MINUTO_ARROZAL;
  pasaVacio(e, T0 + 22 * MINUTO_ARROZAL);
  assert.ok(Math.abs(e.vacio.e - 2.5) < 1e-6);

  assert.equal(eligeSindicato(e, "suda", T0 + 22 * MINUTO_ARROZAL), true);
  e.vacio.e = 0;
  e.vacio.zen = 10 * MINUTO_ARROZAL;
  pasaVacio(e, T0 + 32 * MINUTO_ARROZAL);
  const esperado = 25 * 1.35 * 1.35;
  assert.ok(Math.abs(e.vacio.e - esperado) < 1e-6);
});

test("las cuatro habilidades y las cinco escuelas de enfoque funcionan con sobrecarga no destructiva", () => {
  const e = partidaLista(T0);
  const rDes = usaHabilidad(e, "desgarro", T0, { azar: () => 0.99 });
  assert.equal(rDes.vacio.fisuraAbierta, true);
  assert.ok(e.fisura.abierta);
  assert.equal(puedeLanzar(e, "desgarro", T0), false);

  e.vacio.e = 100;
  e.fisura.efectos = [{ id: "sobrecarga", c: null, queda: 40000 }];
  const rEst = usaHabilidad(e, "estasis", T0 + 1000, { azar: () => 0.99 });
  assert.equal(rEst.vacio.extendidoMs, 10000);
  assert.equal(e.fisura.efectos[0].queda, 50000);

  e.vacio.e = 100;
  e.vacio.ult = 0;
  e.grano = 1000;
  const rSie = usaHabilidad(e, "siega", T0 + 60000, { azar: () => 0.99 });
  assert.ok(rSie.vacio.grano >= produccion(e) * VACIO.siegaMinimo);
  assert.ok(rSie.vacio.grano <= Math.max(produccion(e) * VACIO.siegaMinimo, 1000 * VACIO.siegaParte));

  e.vacio.e = 100;
  e.vacio.ult = T0 + 60000;
  const rSobre = usaHabilidad(e, "pulso", T0 + 61000, { azar: () => 0.01 });
  assert.equal(rSobre.vacio.sobrecarga, true);
  assert.equal(e.vacio.mad, VACIO.maduraiDuraMs);
  assert.equal(e.edificios.G, 10);

  for (const [esc, comprueba] of [
    ["zenurik", () => assert.equal(e.vacio.zen, VACIO.zenurikDuraMs)],
    ["vazarin", () => assert.equal(e.vacio.vaz, true)],
    ["unairu", () => assert.equal(e.vacio.una, VACIO.unairuUsos)],
    ["naramon", () => assert.ok(e.cosechas.G > 0)],
  ]) {
    e.vacio.e = 100;
    e.vacio.ult = 0;
    assert.equal(eligeEscuela(e, esc), true);
    assert.ok(usaHabilidad(e, "pulso", T0 + 200000, { azar: () => 0.99 }));
    comprueba();
  }
});

test("produccionAhora respeta el techo duro de combo x45", () => {
  const e = partidaLista(T0);
  eligeSindicato(e, "velo", T0);
  e.vacio.mad = VACIO.maduraiDuraMs;
  e.fisura.efectos = [
    { id: "sobrecarga", c: null, queda: 50000 },
    { id: "estirpe", c: "G", queda: 30000 },
  ];
  const ratio = produccionAhora(e) / produccion(e);
  assert.ok(ratio <= VACIO.techoCombo + 1e-9);
  assert.equal(ratio, VACIO.techoCombo);
});

test("sindicatos aplican principal al 100 %, aliado al 50 %, 3 cargas offline 1h/4h/16h y tope de descuento", () => {
  const e = partidaLista(T0);
  assert.equal(eligeSindicato(e, "loka", T0), true);
  assert.equal(e.sindicato.cargas, 3);
  const bLoka = bonosSindicato(e);
  assert.equal(bLoka.offline, 0.35);
  assert.equal(bLoka.costeEdif, -0.06);

  const sinPacto = partidaLista(T0);
  const conLoka = partidaLista(T0);
  eligeSindicato(conLoka, "loka", T0);
  const r0 = avanza(sinPacto, T0 + 2 * HORA_ARROZAL);
  const r1 = avanza(conLoka, T0 + 2 * HORA_ARROZAL);
  assert.ok(r1.grano / r0.grano > 1.3);

  assert.equal(eligeSindicato(e, "perrin", T0), true);
  assert.equal(eligeSindicato(e, "velo", T0), true);
  assert.equal(eligeSindicato(e, "suda", T0), true);
  assert.equal(e.sindicato.cargas, 0);
  assert.equal(eligeSindicato(e, "loka", T0), false);
  assert.equal(siguienteCargaPactoMs(e, T0), 16 * HORA_ARROZAL);

  pasaVacio(e, T0 + 16 * HORA_ARROZAL);
  assert.equal(e.sindicato.cargas, 1);
  pasaVacio(e, T0 + 20 * HORA_ARROZAL);
  assert.equal(e.sindicato.cargas, 2);
  pasaVacio(e, T0 + 21 * HORA_ARROZAL);
  assert.equal(e.sindicato.cargas, 3);

  eligeSindicato(e, "perrin", T0 + 22 * HORA_ARROZAL);
  e.vacio.una = 5;
  assert.equal(descuentoEdificio(e), 0.78);
  const costeAntes = ofertaEdificio(e, "G", 1).coste;
  compra(e, "G", 1);
  assert.equal(e.vacio.una, 4);
  assert.ok(costeAntes < ofertaEdificio(partidaLista(T0), "G", 1).coste);
});

test("partidas v4 antiguas sin vacio/sindicato cargan limpias y campos inválidos se acotan", () => {
  const legado = partidaLista(T0);
  delete legado.vacio;
  delete legado.sindicato;
  const leida = abrePartida(JSON.stringify(legado));
  assert.equal(leida.vacio.e, VACIO.energiaMax);
  assert.equal(leida.sindicato.id, null);
  assert.equal(leida.sindicato.cargas, 3);

  const rota = structuredClone(leida);
  rota.vacio = { e: 999, t: -1, esc: "inventada", ult: NaN, sobre: 1e9, mad: -5, zen: Infinity, vaz: "si", una: 99 };
  rota.sindicato = { id: "no_existe", cargas: 99, t: NaN };
  const sana = abrePartida(JSON.stringify(rota));
  assert.equal(sana.vacio.e, VACIO.energiaMax);
  assert.equal(sana.vacio.esc, "madurai");
  assert.equal(sana.vacio.sobre, VACIO.sobrecargaMs);
  assert.equal(sana.vacio.una, VACIO.unairuUsos);
  assert.equal(sana.sindicato.id, null);
  assert.equal(sana.sindicato.cargas, 3);
});

test("textos ES y EN de Vacío y Sindicatos tienen exactamente las mismas claves", () => {
  assert.deepEqual(claves(ARROZAL_VACIO_TEXTS.es), claves(ARROZAL_VACIO_TEXTS.en));
  assert.deepEqual(Object.keys(ARROZAL_VACIO_TEXTS.es.efectos).sort(), Object.keys(bonosSindicato(partidaLista(T0))).sort());
});

test("Unairu solo descuenta las unidades restantes en compras en lote y en máximo", () => {
  const e = partidaLista(T0);
  e.vacio.una = 1;
  const sinUna = partidaLista(T0);
  const unoCon = ofertaEdificio(e, "G", 1).coste;
  const unoSin = ofertaEdificio(sinUna, "G", 1).coste;
  const cincoCon = ofertaEdificio(e, "G", 5).coste;
  const cincoSin = ofertaEdificio(sinUna, "G", 5).coste;
  assert.ok(Math.abs(cincoCon - (cincoSin - (unoSin - unoCon))) < 1e-6);
  assert.ok(Math.abs(descuentoSindicato(e) - 1) < 1e-9);

  e.grano = cincoCon + 1e-6;
  const max = ofertaEdificio(e, "G", Infinity);
  assert.equal(max.veces, 5);
  assert.ok(Math.abs(max.coste - cincoCon) < 1e-6);
});

test("Estasis acota por duración de cada efecto y desactiva la habilidad al alcanzar el tope", () => {
  const e = partidaLista(T0);
  e.vacio.e = 100;
  e.fisura.efectos = [{ id: "estirpe", c: "G", queda: 70000 }];
  const res = usaHabilidad(e, "estasis", T0, { azar: () => 0.99 });
  assert.ok(res);
  assert.equal(e.fisura.efectos[0].queda, 80000);
  assert.equal(res.vacio.extendidoMs, 10000);
  e.vacio.e = 100;
  assert.equal(puedeLanzar(e, "estasis", T0), false);
});

test("un salto atrás del reloj reancla v.t sin dar energía ni disparar sobrecarga en cadena", () => {
  const e = partidaLista(T0);
  e.vacio.e = 100;
  assert.ok(usaHabilidad(e, "siega", T0 + 60000, { azar: () => 0.99 }));
  const energiaTras = e.vacio.e;
  pasaVacio(e, T0 + 1000);
  assert.equal(e.vacio.t, T0 + 1000);
  assert.equal(e.vacio.e, energiaTras);

  e.vacio.e = 100;
  const res = usaHabilidad(e, "siega", T0 + 1000, { azar: () => 0 });
  assert.ok(res);
  assert.equal(res.vacio.sobrecarga, false);
});

test("Árbitros de Hexis mantiene producción monótonamente no decreciente de rango 0 a 30", () => {
  const e = partidaLista(T0);
  assert.equal(eligeSindicato(e, "arbitros", T0), true);
  let prev = 0;
  for (let r = 0; r <= 30; r++) {
    e.rango = r;
    const p = produccion(e);
    assert.ok(p >= prev, `rango ${r}: ${p} < ${prev}`);
    prev = p;
  }
});

test("voidReapReward calcula 0 sin producción, suelo 6 min, 25 % intermedio y tope 30 min", () => {
  assert.equal(voidReapReward({ grano: 1000 }, 0), 0);
  assert.equal(voidReapReward({ grano: 1000 }, Infinity), 0);
  assert.equal(voidReapReward({ grano: NaN }, 10), 60);
  assert.equal(voidReapReward({ grano: 0 }, 10), 60);
  assert.equal(voidReapReward({ grano: 500 }, 10), 125);
  assert.equal(voidReapReward({ grano: 10000 }, 10), 300);
});

test("siega exige edificios o producción previa y paga exactamente voidReapReward", () => {
  const e = partidaNueva(T0);
  e.vida = 50000;
  e.grano = 5000;
  e.mejoras = { resiembra: 1, voidy: 3 };
  assert.equal(puedeLanzar(e, "siega", T0), false);
  e.edificios.Z = 4;
  assert.equal(puedeLanzar(e, "siega", T0), false);
  e.edificios.G = 4;
  assert.equal(puedeLanzar(e, "siega", T0), true);
  const esperado = voidReapReward(e, produccion(e));
  const res = usaHabilidad(e, "siega", T0, { azar: () => 0.99 });
  assert.equal(res.vacio.grano, esperado);
});
