import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { CULTIVOS, HORA_ARROZAL, MEJORAS, MINUTO_ARROZAL, ORDEN_MEJORAS, ORDEN_TERRENOS, PASIVAS, POSICIONES, RANGO_MAXIMO, REGLAS } from "../deploy/js/utils/arrozal/reglas.js";
import { NUMEROS } from "../deploy/js/utils/arrozal/numeros.js";
import { syncDecreeMilestones } from "../deploy/js/utils/arrozal/decrees.js";
import { ofertaEdificio, porEdificio, unicas } from "../deploy/js/utils/arrozal/edificios.js";
import { asoma, EFECTOS, hitos, nivelDe, oferta, siguienteHito, siguienteOculta, topeAusencia } from "../deploy/js/utils/arrozal/mejoras.js";
import { MEDIDAS } from "../deploy/js/utils/arrozal/logros.js";
import { abreTerreno, avanza, compra, eligePedido, golpeaVisita, mapaDe, mezcla, miraCampo, partidaNueva, plantaEn, ponForma, porEdificios, previa, produccion, repara, sumaria, terrenosDe, toca, VERSION_PARTIDA, viajaA } from "../deploy/js/utils/arrozal/motor.js";
import { produccionV3 } from "../deploy/js/utils/arrozal/mudanza_v3.js";
import { abrePartida } from "../deploy/js/utils/arrozal/partida.js";
import { cambiosDePaleta, fotogramasDe, leeFacciones } from "../deploy/js/utils/arrozal/piezas.js";
import { creaPulso } from "../deploy/js/utils/arrozal/pulso.js";
import { cargaArrozal, CLAVE_ARROZAL, guardaArrozal } from "../deploy/js/services/arrozal.service.js";
import { ARROZAL_TEXTS } from "../deploy/js/assets/arrozal_texts.js";
import { creaCompra } from "../deploy/js/ui.components/ui_arrozal_compra.js";

const T0 = 1_800_000_000_000;
const ARTE = new URL("../deploy/assets/arrozal/facciones/", import.meta.url);
const jsonArte = JSON.parse(readFileSync(new URL("facciones.json", ARTE), "utf8"));

function avanzada(hasta = "O") {
  const e = partidaNueva(T0);
  const abiertas = NUMEROS.orden.slice(0, NUMEROS.orden.indexOf(hasta) + 1);
  const vida = Math.max(REGLAS.pedidosDesde, NUMEROS.edificios.base[hasta].coste * 5);
  Object.assign(e, { vida, grano: vida, mejoras: { resiembra: 1, voidy: 5 } });
  for (const c of abiertas) {
    e.edificios[c] = 5;
    e.maximos[c] = 5;
  }
  syncDecreeMilestones(e);
  return e;
}

function memoria(inicial = [], { falla = false } = {}) {
  const datos = new Map(inicial);
  globalThis.localStorage = {
    getItem: (k) => datos.get(k) ?? null,
    setItem: (k, v) => {
      if (falla) throw new Error("sin espacio");
      datos.set(k, String(v));
    },
    removeItem: (k) => datos.delete(k),
  };
  return datos;
}

function partidaV3() {
  const parcelas = POSICIONES.slice(0, 9).map(([x, y], i) => ({
    c: (x + y) % 2 ? "C" : "G",
    viva: true,
    ini: T0,
    lista: T0 + 1000,
    gota: 0,
    polo: i < 2,
    oro: false,
  }));
  return {
    version: 3,
    t: T0,
    libre: T0,
    molino: T0,
    grano: 50000,
    vida: 200000,
    rango: 12,
    formas: 2,
    puntos: 1,
    sellos: 3,
    mejoras: { resiembra: 1, voidy: 5, abono: 10, molino: 10, lineaG: 10, pactoGC: 1, lindes: 2, vecindad: 1, aspas: 2, alianza: 1, ahorro: 1 },
    mano: "C",
    parcelas,
    siembras: 50,
    cosechas: { G: 40, C: 10 },
    pedido: null,
    pedidos: 2,
    visita: null,
    proximaVisita: null,
    album: { G: [1, 0, 0, 0] },
    pistas: ["semilla"],
    logros: ["grano1"],
  };
}

test("tocar planta, acelera y cosecha; luego se replanta y Voidy sigue solo", () => {
  const e = partidaNueva(T0);
  assert.equal(avanza(e, T0 + MINUTO_ARROZAL).grano, 0);
  assert.equal(toca(e, 0).grano, 1);
  const { lista } = e.parcelas[0];
  toca(e, 0);
  assert.ok(e.parcelas[0].viva && e.parcelas[0].lista < lista);
  avanza(e, lista);
  assert.equal(toca(e, 0).grano, 1);
  assert.deepEqual([e.parcelas[0].viva, e.cosechas.G], [false, 1]);
  const junta = (coste) => {
    for (let vuelta = 0; e.grano < coste; vuelta++) {
      assert.ok(vuelta < 200);
      avanza(e, e.t + 2000);
      toca(e, vuelta % 4);
    }
  };
  junta(MEJORAS.resiembra.coste);
  assert.equal(compra(e, "voidy"), 0);
  assert.equal(compra(e, "resiembra"), 1);
  avanza(e, e.t + 1);
  assert.ok(e.parcelas.every((p) => p.viva));
  junta(MEJORAS.voidy.coste);
  assert.equal(compra(e, "voidy"), 1);
  const cosechas = e.cosechas.G ?? 0;
  avanza(e, e.t + MINUTO_ARROZAL);
  assert.ok(e.cosechas.G > cosechas);
  junta(NUMEROS.edificios.base.G.coste);
  assert.equal(compra(e, "G"), 1);
  assert.ok(avanza(e, e.t + MINUTO_ARROZAL).grano > 0);
});

test("precio creciente y compra en lote de un edificio", () => {
  const e = partidaNueva(T0);
  const { coste: base, porMinuto } = NUMEROS.edificios.base.G;
  const { sube } = NUMEROS.edificios;
  e.grano = 1000;
  e.vida = 1000;
  assert.equal(ofertaEdificio(e, "G", 1).coste, base);
  assert.equal(compra(e, "G", 1), 1);
  const p1 = base * sube;
  assert.ok(Math.abs(ofertaEdificio(e, "G", 1).coste - p1) < 1e-9);
  const coste5 = p1 * ((sube ** 5 - 1) / (sube - 1));
  assert.ok(Math.abs(ofertaEdificio(e, "G", 5).coste - coste5) < 1e-9);
  assert.ok(ofertaEdificio(e, "G", 5).coste > 5 * p1);
  const antes = porEdificios(e);
  const delta = sumaria(e, "G", 5);
  assert.equal(compra(e, "G", 5), 5);
  assert.equal(e.edificios.G, 6);
  assert.ok(Math.abs(porEdificios(e) - antes - delta) < 1e-9);
  const lote = ofertaEdificio(e, "G", 3);
  e.grano = lote.coste + 1;
  const max = ofertaEdificio(e, "G", Infinity);
  assert.equal(max.veces, 3);
  assert.equal(compra(e, "G", Infinity), 3);
  assert.equal(e.edificios.G, 9);
  assert.ok(e.grano < ofertaEdificio(e, "G", 1).coste);
  assert.ok(Math.abs(porEdificio(e).G - 9 * porMinuto) < 1e-9);
  assert.equal(produccion(e), porEdificios(e));
});

test("una mejora única aparece al cumplir su requisito y al comprarla sube la producción", () => {
  const e = partidaNueva(T0);
  e.grano = 1000;
  e.vida = 1000;
  assert.equal(unicas(e).some(({ id }) => id === "nivel_G_0"), false);
  assert.equal(compra(e, "G", NUMEROS.niveles.pide[0]), NUMEROS.niveles.pide[0]);
  const mejora = unicas(e).find(({ id }) => id === "nivel_G_0");
  assert.ok(mejora);
  assert.equal(mejora.coste, NUMEROS.edificios.base.G.coste * NUMEROS.niveles.precio[0]);
  const antes = produccion(e);
  const granoAntes = e.grano;
  assert.equal(compra(e, "nivel_G_0"), 1);
  assert.equal(e.grano, granoAntes - mejora.coste);
  assert.equal(unicas(e).some(({ id }) => id === "nivel_G_0"), false);
  assert.ok(Math.abs(produccion(e) - antes * NUMEROS.niveles.mult) < 1e-9);
});

test("avanzar una hora de golpe o en 60 pasos da casi lo mismo", () => {
  const [a, b] = [avanzada(), avanzada()];
  const inicio = a.vida;
  for (const e of [a, b]) {
    e.mejoras.oro = 1;
    plantaEn(e, mezcla(e));
  }
  for (let m = 1; m <= 60; m++) avanza(a, T0 + m * MINUTO_ARROZAL);
  avanza(b, T0 + HORA_ARROZAL);
  const ganado = b.vida - inicio;
  assert.ok(ganado > 0);
  assert.ok(Math.abs(a.vida - b.vida) < 0.01 * ganado);
  assert.ok(Math.abs(a.grano - b.grano) < 0.01 * ganado);
});

test("la ausencia tiene tope y un reloj atrasado no da ni quita", () => {
  const e = avanzada();
  const tope = topeAusencia(e);
  const res = avanza(e, T0 + 3 * tope);
  assert.deepEqual([res.ms, res.topado], [tope, true]);
  const { grano } = e;
  assert.equal(avanza(e, T0).grano, 0);
  assert.equal(e.grano, grano);
  assert.equal(avanza(e, T0 + 10 * MINUTO_ARROZAL).grano, 0);
  assert.ok(avanza(e, T0 + 3 * tope + 10 * MINUTO_ARROZAL).grano > 0);
});

function sembrado(filas, mejoras = {}) {
  const e = avanzada("L");
  Object.assign(e.mejoras, mejoras);
  const letras = filas.split("/");
  const total = letras.join("").length;
  const base = e.parcelas[0];
  e.parcelas = POSICIONES.slice(0, total).map(([x, y]) => ({ ...base, c: letras[y][x], viva: true }));
  e.terrenos.casa = total;
  const mira = miraCampo(e);
  const prima = (x, y) => Math.round(1000 * mira[POSICIONES.findIndex(([a, b]) => a === x && b === y)].prima) / 1000;
  return { e, mira, prima };
}

const PASAN = {
  "Grineer acelera a las vecinas de otra facción": ["CGG/CCC/CCC", { "0,0": PASIVAS.G + PASIVAS.C, "1,0": 0, "2,2": 0 }],
  "Corpus gana comisión de cada vecina distinta": ["CL/CC", { "0,0": PASIVAS.C - REGLAS.quema, "1,1": PASIVAS.C - REGLAS.quema, "0,1": 0 }],
  "Infestados rinden por cada infestado pegado": ["III/III/III", { "0,0": 2 * PASIVAS.I, "1,0": 3 * PASIVAS.I, "1,1": 4 * PASIVAS.I }],
  "Corrupto copia la mejor ayuda de al lado": ["OI/II", { "0,0": PASIVAS.I, "1,0": PASIVAS.I, "1,1": 2 * PASIVAS.I }],
  "Sentient cuenta facciones, no parcelas": ["ISI/SSO/IIO", { "1,0": PASIVAS.S, "1,1": 2 * PASIVAS.S }],
  "Narmer ayuda solo si está rodeado de iguales": ["SNSG/SSSN/SSSS", { "0,0": PASIVAS.N + PASIVAS.S, "3,2": PASIVAS.S, "0,2": 0 }],
  "Murmur ayuda en diagonal": ["CCC/CMC/CCC", { "0,0": PASIVAS.M, "2,2": PASIVAS.M, "1,1": 0 }],
  "Techrot ayuda a toda su fila": ["RCCC/CCCC/CCCC", { "3,0": PASIVAS.R, "3,1": 0, "0,0": 0 }],
  "Scaldra gana lo que quema a las vecinas": ["LR/RR", { "0,0": 2 * PASIVAS.L + PASIVAS.R, "1,0": -REGLAS.quema, "1,1": 0 }],
};
for (const [nombre, [filas, primas]] of Object.entries(PASAN)) {
  test(`pasiva: ${nombre}`, () => {
    const { prima } = sembrado(filas);
    for (const [sitio, valor] of Object.entries(primas)) assert.equal(prima(...sitio.split(",").map(Number)), Math.round(1000 * valor) / 1000, sitio);
  });
}

test("los bordes no dan la vuelta y las parcelas vacías no ayudan", () => {
  const { lado, esquina, fila } = mapaDe(16);
  const cuantas = (mapa) => mapa.map((v) => v.length).sort((a, b) => a - b);
  assert.deepEqual([cuantas(lado)[0], cuantas(lado).at(-1), cuantas(esquina)[0], cuantas(esquina).at(-1)], [2, 4, 1, 4]);
  assert.ok(fila.every((v) => v.length === 3));
  assert.deepEqual(mapaDe(5).lado[4], [1]);
  const { e } = sembrado("GC/CC");
  e.parcelas[0].viva = false;
  assert.equal(miraCampo(e)[1].prima, 0);
});

test("pensar el campo gana a alternar, alternar a repetir, y las mejoras suben las pasivas", () => {
  const rinde = (filas, mejoras) => porEdificios(sembrado(filas, mejoras).e);
  const iguales = Object.keys(CULTIVOS).map((c) => rinde(Array(4).fill(c.repeat(4)).join("/")));
  const { e } = sembrado("RRRR/RRRR/RRRR/RRRR");
  plantaEn(e, mezcla(e));
  const alterna = porEdificios(e);
  assert.ok(alterna > Math.max(...iguales));
  assert.ok(rinde("OLOR/MGMR/OLOR/MOMR") > alterna);
  const { prima } = sembrado("GR/RR", { lindes: 2, vecindad: 1 });
  assert.equal(prima(1, 0), Math.round(1000 * PASIVAS.G * EFECTOS.lindes(2) * EFECTOS.vecindad(1)) / 1000);
});

test("la previa dice a quién toca y cuánto cambia, sin plantar", () => {
  const { e } = sembrado("RRR/RRR/RRR");
  const copia = structuredClone(e);
  const antes = porEdificios(e);
  const { cambio, parcelas, ayudas } = previa(e, 3, "G");
  assert.deepEqual(e, copia);
  assert.deepEqual(parcelas.flatMap(({ toca: si }, i) => (si ? [i] : [])), [1, 2, 5, 7]);
  assert.ok(ayudas[1].some(({ de, c }) => de === 3 && c === "G"));
  plantaEn(e, [[3, "G"]]);
  assert.ok(Math.abs(porEdificios(e) - antes - cambio) < 1e-6 * antes);
});

test("al cambiar una vecina, lo que ya crecía conserva su avance", () => {
  const { e } = sembrado("SS/SS");
  avanza(e, T0);
  for (const p of e.parcelas) Object.assign(p, { ini: T0, lista: T0 + 15 * MINUTO_ARROZAL });
  avanza(e, T0 + 5 * MINUTO_ARROZAL);
  const { lista } = e.parcelas[1];
  plantaEn(e, [[0, "G"]]);
  const p = e.parcelas[1];
  assert.ok(p.lista < lista && Math.abs((e.t - p.ini) / (p.lista - p.ini) - 1 / 3) < 1e-9);
  assert.equal(e.parcelas[3].lista, lista);
});

test("cambiar de cultivo cosecha antes lo que ya estaba maduro", () => {
  const e = avanzada();
  avanza(e, T0 + 1);
  e.t = e.parcelas[0].lista;
  const res = plantaEn(e, [[0, "C"], [1, "S"]]);
  assert.deepEqual([res.cortes.length, e.cosechas.G], [1, 1]);
  assert.deepEqual([e.parcelas[0].c, e.parcelas[1].c, e.mano], ["C", "G", "C"]);
});

test("los precios suben, el máximo gasta lo que hay y nada baja al subir de nivel", () => {
  const e = avanzada();
  assert.ok(oferta(e, "toque", 10).coste > 10 * oferta(e, "toque", 1).coste);
  const { veces, coste } = oferta(e, "riego", Infinity);
  assert.ok(veces > 1 && coste <= e.grano && oferta(e, "riego", veces + 1).coste > e.grano);
  assert.equal(compra(e, "riego", Infinity), veces);
  assert.equal(nivelDe(e, "riego"), veces);
  const bajan = new Set(["voidy", "oro"]);
  for (const id of ORDEN_MEJORAS.filter((m) => EFECTOS[m] && !bajan.has(m))) {
    for (let n = 1; n <= MEJORAS[id].tope; n++) assert.ok(EFECTOS[id](n) > EFECTOS[id](n - 1), `${id} ${n}`);
  }
  assert.deepEqual([hitos(9), hitos(10), hitos(100), siguienteHito(10), siguienteHito(100)], [0, 1, 4, 25, 200]);
});

test("la tienda empieza corta y enseña lo siguiente en silueta", () => {
  const e = partidaNueva(T0);
  assert.equal(ORDEN_MEJORAS.filter((id) => asoma(e, id)).length, 0);
  assert.equal(siguienteOculta(e, "campo"), "resiembra");
  e.vida = 5;
  assert.deepEqual(ORDEN_MEJORAS.filter((id) => asoma(e, id)), ["resiembra", "toque"]);
});

test("un pedido entregado paga y da un sello que se puede gastar", () => {
  const e = avanzada();
  avanza(e, T0 + MINUTO_ARROZAL);
  const [bando] = e.pedido.lados;
  assert.ok(eligePedido(e, bando));
  assert.equal(eligePedido(e, bando), false);
  assert.ok(avanza(e, e.t + 12 * HORA_ARROZAL).pedidos.length > 0);
  assert.ok(e.sellos > 0);
  assert.equal(compra(e, "campana"), 1);
});

test("solo visitan las facciones abiertas y se van a golpes", () => {
  const e = avanzada();
  const azar = () => 0.8;
  avanza(e, T0 + 1000, { visitan: ["S"], azar });
  avanza(e, T0 + HORA_ARROZAL, { visitan: ["S"], azar });
  assert.equal(e.visita, null);
  e.vida = NUMEROS.edificios.base.S.coste;
  e.grano = e.vida;
  assert.equal(compra(e, "S"), 1);
  for (let k = 1; k <= 2; k++) avanza(e, e.t + HORA_ARROZAL, { visitan: ["S"], azar });
  assert.equal(e.visita.c, "S");
  const { golpes, paleta } = e.visita;
  for (let k = 1; k < golpes; k++) assert.equal(golpeaVisita(e).vencida, false);
  assert.ok(golpeaVisita(e).grano > 0);
  assert.equal(e.album.S[paleta], 1);
});

test("la Forma pide el rango máximo y conserva grano y edificios", () => {
  const e = avanzada();
  assert.equal(ponForma(e, 0), false);
  e.grano = 1e12;
  assert.equal(compra(e, "rango", RANGO_MAXIMO), RANGO_MAXIMO);
  const { grano, vida } = e;
  const edificios = structuredClone(e.edificios);
  const mejoras = structuredClone(e.mejoras);
  assert.ok(ponForma(e, 0));
  assert.deepEqual([e.rango, e.grano, e.formas, e.puntos, e.vida, e.parcelas[0].polo], [0, grano, 1, 1, vida, true]);
  assert.deepEqual(e.edificios, edificios);
  assert.deepEqual(e.mejoras, mejoras);
});

test("una segunda Forma en la misma parcela se rechaza sin gastar nada", () => {
  const e = avanzada();
  Object.assign(e, { rango: RANGO_MAXIMO, formas: 3, puntos: 3 });
  e.parcelas[0].polo = true;
  const antes = structuredClone(e);
  assert.equal(ponForma(e, 0), false);
  assert.deepEqual(e, antes);
  const { formas, puntos, parcelas } = abrePartida(JSON.stringify(e));
  assert.deepEqual([formas, puntos, parcelas], [3, 3, antes.parcelas]);
  assert.ok(ponForma(e, 1));
});

test("con Forma en todas las parcelas se puede seguir reiniciando", () => {
  const e = avanzada();
  e.rango = RANGO_MAXIMO;
  for (const p of e.parcelas) p.polo = true;
  const { formas } = e;
  assert.ok(ponForma(e, 0));
  assert.deepEqual([e.rango, e.formas], [0, formas + 1]);
});

test("una partida guardada vuelve igual y una dañada se aparta", () => {
  const e = avanzada();
  plantaEn(e, [[0, "C"]]);
  avanza(e, T0 + HORA_ARROZAL);
  assert.deepEqual(abrePartida(JSON.stringify(e)), e);
  for (const mala of ["{", "null", "[]", JSON.stringify({ ...e, version: 99 }), JSON.stringify({ ...e, vida: "x" }), JSON.stringify({ ...e, parcelas: [] })]) {
    assert.equal(abrePartida(mala), null);
  }
  const datos = memoria([[CLAVE_ARROZAL, "{roto"]]);
  const { partida, rota } = cargaArrozal(T0);
  assert.ok(rota);
  assert.equal(datos.get("vs_arrozal_rota"), "{roto");
  assert.ok(guardaArrozal(partida));
  assert.deepEqual(cargaArrozal(T0), { partida, rota: false, futura: null, sinCopia: false });
});

test("una partida de una versión más nueva ni se pisa ni se aparta", () => {
  const texto = JSON.stringify({ version: VERSION_PARTIDA + 1, t: T0, edificios: { granja: 3 } });
  const datos = memoria([[CLAVE_ARROZAL, texto]]);
  const { rota, futura, sinCopia } = cargaArrozal(T0);
  assert.deepEqual([rota, futura, sinCopia], [false, texto, false]);
  assert.deepEqual([...datos], [[CLAVE_ARROZAL, texto]]);
});

test("conversión v3 a v4 conserva grano, formas y producción con ida y vuelta idéntica", () => {
  const vieja = partidaV3();
  const antes = produccionV3(vieja);
  const minimoMolino = 10 * 1.5 * 2 * (1 + 0.08 * 10) * 1.5 * 1.08 ** vieja.rango * 1.25 ** vieja.formas;
  const e = abrePartida(JSON.stringify(vieja));
  assert.ok(e && antes > minimoMolino);
  assert.deepEqual([e.version, e.grano, e.vida, e.formas, e.rango, e.puntos], [VERSION_PARTIDA, vieja.grano, vieja.vida, vieja.formas, vieja.rango, vieja.puntos + 6]);
  assert.ok(produccion(e) >= antes);
  assert.equal(e.mejoras.abono, undefined);
  assert.equal(e.mejoras.molino, undefined);
  assert.equal(e.mejoras.pactoGC, undefined);
  assert.equal(e.mejoras.aspas, undefined);
  assert.equal(e.mejoras.alianza, undefined);
  assert.equal(e.mejoras.ahorro, undefined);
  assert.deepEqual(abrePartida(JSON.stringify(e)), e);
  assert.ok(avanza(structuredClone(e), T0 + MINUTO_ARROZAL).grano >= antes - 1e-9);
});

test("al cargar una partida v3 se crea copia en vs_arrozal_v3 y nunca se pisa", () => {
  const texto = JSON.stringify(partidaV3());
  const datos = memoria([[CLAVE_ARROZAL, texto]]);
  const res = cargaArrozal(T0);
  assert.deepEqual([res.rota, res.futura, res.sinCopia, res.partida.version], [false, null, false, VERSION_PARTIDA]);
  assert.equal(datos.get("vs_arrozal_v3"), texto);
  const otra = JSON.stringify({ ...partidaV3(), grano: 1234 });
  datos.set(CLAVE_ARROZAL, otra);
  const res2 = cargaArrozal(T0);
  assert.equal(res2.partida.grano, 1234);
  assert.equal(datos.get("vs_arrozal_v3"), texto);
});

test("sin espacio no se convierte la partida v3 ni se pisa el original", () => {
  const texto = JSON.stringify(partidaV3());
  const datos = memoria([[CLAVE_ARROZAL, texto]], { falla: true });
  const { partida, rota, futura, sinCopia } = cargaArrozal(T0);
  assert.deepEqual([rota, futura, sinCopia], [false, texto, true]);
  assert.deepEqual([partida.grano, partida.vida], [0, 0]);
  assert.deepEqual([...datos], [[CLAVE_ARROZAL, texto]]);
});

test("la partida antigua de rango 10 y seis parcelas carga y arranca sola", () => {
  const parcela = (plan) => ({ plan, paso: 0, c: "C", ini: T0, lista: T0 + 30 * MINUTO_ARROZAL, perdido: 0, hist: ["G"], mult: 1, brote: false, polo: null });
  const vieja = {
    version: 1, t: T0, manos: 3, grano: 1234, vida: 20000, rango: 10, formas: 0, sellos: 1,
    utiles: { riego: 2, abono: 0, campana: 1 }, parcelas: Array.from({ length: 6 }, () => parcela(["G", "C"])),
    vistas: [], brotes: 0, fragmentos: 0, fragmentados: 0, pedido: null, pedidos: 4, visita: null, proximaVisita: null, album: { G: [3, 0, 0, 0] },
  };
  const e = abrePartida(JSON.stringify(vieja));
  assert.deepEqual([e.version, e.grano, e.rango, e.parcelas.length, e.sellos, e.album.G[0], e.mejoras.campana], [VERSION_PARTIDA, 1234, 10, 6, 7, 3, 1]);
  assert.ok(e.vida >= vieja.vida);
  let quieto = 0;
  let peor = 0;
  for (let s = 1; s <= 3600; s++) {
    quieto = avanza(e, T0 + s * 1000).grano > 0 ? 0 : quieto + 1;
    peor = Math.max(peor, quieto);
  }
  assert.ok(peor <= 10, `${peor} s sin grano`);
});

test("la partida del plan de cuatro cultivos conserva lo ganado", () => {
  const parcela = (plan, polo) => ({ plan, paso: 1, c: "G", ini: T0, lista: T0, perdido: 0, dado: 0, hist: [], polo });
  const vieja = {
    ...partidaNueva(T0),
    version: 2,
    vida: 60000,
    grano: 60000,
    mano: "*",
    formas: 1,
    mejoras: { voidy: 5, abono: 10, alternar: 1, racha: 2, constancia: 1, cuaderno: 1 },
    parcelas: [parcela(["C", "I"], "C"), parcela(null, null), parcela(null, null), parcela(["C"], null)],
  };
  const e = abrePartida(JSON.stringify(vieja));
  assert.deepEqual([e.grano - vieja.grano, e.mejoras.resiembra, e.mejoras.lindes, e.mejoras.vecindad, e.mejoras.mezcla], [220, 1, 2, 1, 1]);
  assert.deepEqual([e.parcelas[0].c, e.parcelas[0].polo, e.parcelas[1].polo, e.parcelas[3].c], ["C", true, false, "C"]);
  assert.ok(avanza(e, T0 + MINUTO_ARROZAL).grano > 0);
});

test("un fallo no para el latido y al volver recupera el tiempo", () => {
  let ahora = T0;
  let latido = null;
  let rompe = false;
  const e = avanzada();
  const avisos = [];
  const simula = () => {
    if (rompe) throw new Error("roto");
    avanza(e, ahora);
  };
  let pintados = 0;
  const pulso = creaPulso([simula, () => pintados++], 80, {
    alFallar: (error) => {
      avisos.push(error.message);
      repara(e, ahora);
    },
    pon: (f) => (latido = f),
    quita: () => (latido = null),
  });
  pulso.arranca();
  rompe = true;
  latido();
  rompe = false;
  assert.deepEqual([avisos, pintados], [["roto"], 2]);
  const { vida } = e;
  ahora += MINUTO_ARROZAL;
  latido();
  assert.ok(e.vida > vida);
  assert.ok(pulso.para());
  assert.equal(latido, null);
  const antes = e.vida;
  ahora += HORA_ARROZAL;
  pulso.arranca();
  assert.ok(e.vida > antes);
});

function tiendaDePrueba(t) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 10_000 });
  const host = new EventTarget();
  const ventana = new EventTarget();
  const boton = Object.assign(new EventTarget(), { dataset: { foco: "edificio-G" }, getClientRects: () => [1] });
  const cuenta = { compras: 0, acabados: 0 };
  const mano = creaCompra(host, { alAcabar: () => cuenta.acabados++, ventana });
  const hacer = () => ++cuenta.compras > 0;
  const pulsaEn = (x) => ({ detail: 1, clientX: x, clientY: 0 });
  mano.mantiene(boton, hacer);
  const baja = () => {
    host.dispatchEvent(new Event("pointerdown"));
    boton.dispatchEvent(Object.assign(new Event("pointerdown"), { button: 0, isPrimary: true, pointerId: 1, clientX: 0, clientY: 0 }));
  };
  return { mano, ventana, cuenta, hacer, pulsaEn, baja };
}

test("mantener pulsado repite la compra y soltar no añade otra", (t) => {
  const { mano, ventana, cuenta, hacer, pulsaEn, baja } = tiendaDePrueba(t);
  baja();
  t.mock.timers.tick(399);
  assert.equal(cuenta.compras, 0);
  for (let i = 0; i < 100; i++) t.mock.timers.tick(10);
  const compras = cuenta.compras;
  assert.ok(compras > 4);
  ventana.dispatchEvent(new Event("pointerup"));
  mano.pulsa(pulsaEn(0), "edificio-G", hacer);
  t.mock.timers.tick(5000);
  assert.deepEqual(cuenta, { compras, acabados: 1 });
});

test("un clic corto compra una vez", (t) => {
  const { mano, ventana, cuenta, hacer, pulsaEn, baja } = tiendaDePrueba(t);
  baja();
  t.mock.timers.tick(100);
  ventana.dispatchEvent(new Event("pointerup"));
  mano.pulsa(pulsaEn(0), "edificio-G", hacer);
  t.mock.timers.tick(5000);
  assert.deepEqual(cuenta, { compras: 1, acabados: 0 });
});

test("un segundo clic rápido en el mismo sitio no compra la vecina", (t) => {
  const { mano, cuenta, hacer, pulsaEn } = tiendaDePrueba(t);
  mano.pulsa(pulsaEn(0), "unica-a", hacer);
  t.mock.timers.tick(200);
  mano.pulsa(pulsaEn(0), "unica-b", hacer);
  assert.equal(cuenta.compras, 1);
  mano.pulsa(pulsaEn(50), "unica-c", hacer);
  assert.equal(cuenta.compras, 2);
  t.mock.timers.tick(600);
  mano.pulsa(pulsaEn(50), "unica-b", hacer);
  assert.equal(cuenta.compras, 3);
});

test("los textos tienen las mismas claves en los dos idiomas", () => {
  const claves = (o, ruta = "") => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? claves(v, `${ruta}${k}.`) : [ruta + k]));
  assert.deepEqual(claves(ARROZAL_TEXTS.es), claves(ARROZAL_TEXTS.en));
  for (const id of ORDEN_MEJORAS) assert.ok(ARROZAL_TEXTS.es.mejoras[id], id);
  for (const id of ORDEN_TERRENOS) assert.ok(ARROZAL_TEXTS.es.terrenos[id], id);
  for (const { pasivas } of Object.values(ARROZAL_TEXTS)) {
    assert.deepEqual(Object.keys(pasivas), Object.keys(CULTIVOS));
    for (const frase of Object.values(pasivas)) assert.ok(frase.split(" ").length <= 8, frase);
  }
});

test("el JSON de los visitantes cuadra con las hojas publicadas", () => {
  const { celda, facciones } = leeFacciones(jsonArte);
  assert.deepEqual(Object.keys(facciones).sort(), Object.keys(CULTIVOS).sort());
  const tamano = (hoja) => {
    const png = readFileSync(new URL(hoja, ARTE));
    return [png.readUInt32BE(16) / celda, png.readUInt32BE(20) / celda];
  };
  const publicadas = readdirSync(ARTE, { recursive: true }).filter((f) => f.endsWith(".png")).sort();
  const usadas = Object.values(facciones).flatMap(({ capas, especial, muerte }) => [...capas, especial, muerte].map(({ hoja }) => hoja)).sort();
  assert.deepEqual(publicadas, usadas);
  for (const faccion of Object.values(facciones)) {
    for (const especial of [false, true]) {
      const anims = fotogramasDe(faccion, { especial, semilla: 0 });
      for (const nombre of ["idle", "walk", "attack", "hit", "muerte"]) {
        for (const p of anims[nombre].cuadros.flat()) {
          const [columnas, filas] = tamano(p.hoja);
          assert.ok(p.columna < columnas && p.fila < filas, `${p.hoja} ${nombre}`);
          assert.ok(Math.abs(p.x) <= 4 && Math.abs(p.y) <= 4, `${p.hoja} ${nombre}`);
        }
      }
    }
    assert.equal(cambiosDePaleta(faccion, 0).size, 0);
    for (const paleta of [1, 2, 3]) {
      const cambios = [...cambiosDePaleta(faccion, paleta).values()];
      assert.ok(cambios.length > 0 && cambios.every(Number.isInteger));
    }
  }
});

test("abrir un terreno pide Formas, grano y terreno anterior sin llevar a él ni gastar Formas", () => {
  const e = avanzada("L");
  const { lua, orbe } = NUMEROS.terrenos;
  assert.deepEqual(terrenosDe(e), { abiertos: ["casa"], donde: "casa", siguiente: { id: "lua", coste: lua.coste, formas: lua.formas, puede: false } });
  e.formas = lua.formas - 1;
  e.grano = 1e15;
  e.vida = 1e15;
  assert.equal(abreTerreno(e, "lua"), false);
  assert.equal(e.grano, 1e15);
  e.formas = orbe.formas;
  e.grano = lua.coste - 1;
  assert.equal(abreTerreno(e, "lua"), false);
  e.grano = 1e15;
  assert.equal(abreTerreno(e, "orbe"), false);
  assert.equal(terrenosDe(e).siguiente.puede, true);
  assert.equal(abreTerreno(e, "lua"), true);
  assert.deepEqual([e.donde, e.formas, e.grano, e.terrenos.lua, e.guardados.lua.length], ["casa", orbe.formas, 1e15 - lua.coste, NUMEROS.campo.parcelas, NUMEROS.campo.parcelas]);
  assert.equal(abreTerreno(e, "lua"), false);
  assert.deepEqual(terrenosDe(e), { abiertos: ["casa", "lua"], donde: "casa", siguiente: { id: "orbe", coste: orbe.coste, formas: orbe.formas, puede: true } });
});

test("viajar y volver conserva plantas, tiempo restante, pedido, logros y relojes", () => {
  const e = avanzada("L");
  Object.assign(e, { formas: 2, grano: 1e15, vida: 1e15 });
  compra(e, "parcela", 5);
  plantaEn(e, [[0, "S"], [1, "C"], [2, "I"], [3, "O"]]);
  e.parcelas[0].polo = true;
  avanza(e, T0 + 3 * MINUTO_ARROZAL);
  assert.ok(e.pedido);
  const metaAntes = e.pedido.meta;
  e.pedido.lleva = metaAntes * 0.4;
  const falta = e.parcelas[0].lista - e.t;
  assert.ok(falta > MINUTO_ARROZAL);
  assert.ok(abreTerreno(e, "lua"));
  const medidasAntes = [MEDIDAS.parcelas(e), MEDIDAS.polos(e), MEDIDAS.variado(e)];
  assert.equal(viajaA(e, "orbe"), false);
  assert.equal(viajaA(e, "casa"), false);
  assert.equal(viajaA(e, "lua"), true);
  assert.deepEqual([e.donde, e.parcelas.length], ["lua", 4]);
  assert.ok(e.pedido.meta < metaAntes && Math.abs(e.pedido.lleva / e.pedido.meta - 0.4) < 1e-9);
  assert.deepEqual([MEDIDAS.parcelas(e), MEDIDAS.polos(e), MEDIDAS.variado(e)], medidasAntes);
  avanza(e, e.t + 10 * MINUTO_ARROZAL);
  avanza(e, e.t + 3 * topeAusencia(e));
  avanza(e, e.t - 5000);
  assert.equal(viajaA(e, "casa"), true);
  assert.deepEqual([e.parcelas[0].c, e.parcelas[0].viva, e.parcelas[0].polo], ["S", true, true]);
  assert.ok(Math.abs(e.parcelas[0].lista - e.t - falta) < 1e-6);
  repara(e, e.t + 1000);
  assert.ok(e.guardados.lua.every((p) => p.ini === e.t && p.lista === e.t));
});

test("comprar una parcela usa el precio y tope del terreno visto", () => {
  const e = avanzada("L");
  Object.assign(e, { formas: 2, grano: 1e18, vida: 1e18 });
  const { casa, lua } = NUMEROS.terrenos;
  assert.equal(oferta(e, "parcela", 1).coste, casa.parcela);
  assert.equal(compra(e, "parcela", Infinity), NUMEROS.campo.tope - NUMEROS.campo.parcelas);
  assert.deepEqual([e.parcelas.length, e.terrenos.casa, compra(e, "parcela", 1)], [NUMEROS.campo.tope, NUMEROS.campo.tope, 0]);
  assert.ok(abreTerreno(e, "lua"));
  assert.ok(viajaA(e, "lua"));
  assert.deepEqual([nivelDe(e, "parcela"), oferta(e, "parcela", 1).coste], [0, lua.parcela]);
  const antes = e.grano;
  assert.equal(compra(e, "parcela", 1), 1);
  assert.deepEqual([e.parcelas.length, e.terrenos.lua, e.terrenos.casa, antes - e.grano], [5, 5, NUMEROS.campo.tope, lua.parcela]);
  assert.equal(oferta(e, "parcela", 1).coste, Math.ceil(lua.parcela * lua.sube));
  assert.equal(compra(e, "parcela", Infinity), NUMEROS.campo.tope - 5);
  assert.deepEqual([e.terrenos.lua, compra(e, "parcela", 1)], [NUMEROS.campo.tope, 0]);
});

test("el bono de producción y sumaria suman los terrenos que no se ven y Forma los conserva", () => {
  const e = avanzada("L");
  Object.assign(e, { formas: 2, rango: RANGO_MAXIMO, grano: 1e18, vida: 1e18 });
  plantaEn(e, mezcla(e));
  const soloCasa = porEdificios(e);
  assert.ok(abreTerreno(e, "lua"));
  const conLuaVacia = porEdificios(e);
  assert.ok(conLuaVacia > soloCasa);
  assert.ok(viajaA(e, "lua"));
  const cambiosLua = mezcla(e);
  assert.equal(cambiosLua.length, 4);
  plantaEn(e, cambiosLua);
  const conLuaPlantada = porEdificios(e);
  assert.ok(conLuaPlantada > conLuaVacia);
  assert.ok(viajaA(e, "casa"));
  assert.ok(Math.abs(porEdificios(e) - conLuaPlantada) < 1e-9);
  const delta = sumaria(e, "G", 3);
  const antes = porEdificios(e);
  assert.equal(compra(e, "G", 3), 3);
  assert.ok(Math.abs(porEdificios(e) - antes - delta) < 1e-9);
  assert.ok(ponForma(e, 0));
  assert.deepEqual([e.terrenos, e.guardados.lua.length, e.parcelas[0].polo], [{ casa: 4, lua: 4 }, 4, true]);
});

test("la producción memorizada coincide con la de una partida recién copiada tras cada cambio", () => {
  const e = avanzada("L");
  Object.assign(e, { formas: 2, grano: 1e18, vida: 1e18 });
  assert.ok(abreTerreno(e, "lua"));
  const coincide = () => {
    const copia = structuredClone(e);
    assert.equal(porEdificios(e), porEdificios(copia));
    assert.equal(sumaria(e, "G", 3), sumaria(copia, "G", 3));
  };
  coincide();
  const antes = porEdificios(e);
  plantaEn(e, [[0, "S"], [1, "C"]]);
  assert.notEqual(porEdificios(e), antes);
  coincide();
  assert.equal(compra(e, "parcela", 2), 2);
  coincide();
  e.parcelas[0].viva = false;
  coincide();
  e.rango = RANGO_MAXIMO;
  coincide();
  e.mejoras.lindes = 2;
  coincide();
  e.mejoras.vecindad = 1;
  coincide();
  assert.ok(viajaA(e, "lua"));
  coincide();
});

test("avanza reutilizando la producción da exactamente los mismos valores con azar fijo", () => {
  const azar = () => 0.4;
  const saca = (e, res) => ({
    e: { t: e.t, libre: e.libre, grano: e.grano, vida: e.vida, siembras: e.siembras, cosechas: e.cosechas, pedidos: e.pedidos, sellos: e.sellos, pedido: e.pedido, visita: e.visita, proximaVisita: e.proximaVisita, parcelas: e.parcelas },
    res,
  });
  const monta = (conPedido, conVisita, vacias, max) => {
    const e = avanzada("L");
    e.mejoras = max ? { resiembra: 1, voidy: 10, manos: 1, silo: 2, oro: 3 } : { resiembra: 1, voidy: 5 };
    plantaEn(e, vacias ? [[1, "C"], [3, "G"]] : [[0, "G"], [1, "C"], [2, "G"], [3, "C"]]);
    if (conPedido) e.pedido = { lados: ["G", "C"], elegido: "G", lleva: 0, meta: 100 };
    if (conVisita) e.proximaVisita = T0 + 30 * MINUTO_ARROZAL;
    return e;
  };
  const corteG = { i: 0, c: "G", valor: 0, ayuda: false, oro: false };
  const casos = [
    [80, false, false, true, false, {
      e: { t: 1800000000080, libre: 1800000000000, grano: 4250000011247573.5, vida: 4250000011247573.5, siembras: 0, cosechas: {}, pedidos: 0, sellos: 0, pedido: { lados: ["G", "C"], elegido: null, lleva: 0, meta: 15 }, visita: null, proximaVisita: null, parcelas: [{ c: "G", viva: true, ini: 1800000000000, lista: 1800000006000, polo: false, oro: false }, { c: "C", viva: true, ini: 1800000000000, lista: 1800000023076.923, polo: false, oro: false }, { c: "G", viva: true, ini: 1800000000000, lista: 1800000006000, polo: false, oro: false }, { c: "G", viva: true, ini: 1800000000000, lista: 1800000006000, polo: false, oro: false }] },
      res: { ms: 80, grano: 11247573.338605441, pedidos: [], cortes: [], ropa: [], topado: false },
    }],
    [60 * MINUTO_ARROZAL, true, true, true, false, {
      e: { t: 1800003600000, libre: 1800003601521.022, grano: 4250507458875237.5, vida: 4250507458875237.5, siembras: 0, cosechas: { G: 1689, C: 153 }, pedidos: 1, sellos: 1, pedido: { lados: ["O", "I"], elegido: null, lleva: 0, meta: 60 }, visita: { c: "G", paleta: 0, especial: false, semilla: 858993459, golpes: 1 }, proximaVisita: null, parcelas: [{ c: "G", viva: true, ini: 1800003595521.022, lista: 1800003601521.022, polo: false, oro: false }, { c: "C", viva: true, ini: 1800003584095.5608, lista: 1800003607172.484, polo: false, oro: false }, { c: "G", viva: true, ini: 1800003597904.0479, lista: 1800003603904.0479, polo: false, oro: false }, { c: "G", viva: true, ini: 1800003599712.535, lista: 1800003605712.535, polo: false, oro: false }] },
      res: { ms: 3600000, grano: 507458875237.8627, pedidos: [{ c: "G", premio: 1318075000.617825 }], cortes: [[2, "G", false], [3, "G", false], [0, "G", false], [1, "C", true], [2, "G", false], [3, "G", false], [0, "G", false], [2, "G", false], [3, "G", false], [0, "G", false], [2, "G", false], [3, "G", false]].map(([i, c, ayuda]) => ({ i, c, valor: 0, ayuda, oro: false })), ropa: ["cabeza_grineer"], topado: false },
    }],
    [72 * HORA_ARROZAL, true, true, false, true, {
      e: { t: 1800259200000, libre: 1800259199747.629, grano: 4288662044744774, vida: 4288662044744774, siembras: 105985, cosechas: { G: 86111, C: 19870 }, pedidos: 1, sellos: 1, pedido: { lados: ["O", "I"], elegido: null, lleva: 0, meta: 60 }, visita: { c: "G", paleta: 0, especial: false, semilla: 858993459, golpes: 1 }, proximaVisita: null, parcelas: [{ c: "G", viva: true, ini: 1800259199328.58, lista: 1800259205328.58, polo: false, oro: false }, { c: "C", viva: true, ini: 1800259174071.4336, lista: 1800259200158.3901, polo: false, oro: false }, { c: "G", viva: true, ini: 1800259194316.5693, lista: 1800259200316.5693, polo: false, oro: false }, { c: "C", viva: true, ini: 1800259174909.5312, lista: 1800259200996.4878, polo: false, oro: false }] },
      res: { ms: 259200000, grano: 38662044747183.82, pedidos: [{ c: "G", premio: 1317536165.4835923 }], cortes: [[2, "G", false], [1, "C", true], [3, "C", true], [0, "G", false], [2, "G", false], [0, "G", false], [2, "G", false], [0, "G", false], [2, "G", false], [0, "G", false], [2, "G", false], [0, "G", false]].map(([i, c, ayuda], k) => (k === 8 ? { i, c, valor: 105402893.2386874, ayuda, oro: true } : { ...corteG, i, c, ayuda })), ropa: ["cabeza_grineer", "cabeza_corpus"], topado: false },
    }],
    [72 * HORA_ARROZAL, false, false, true, true, {
      e: { t: 1800259200000, libre: 1800259200249.0903, grano: 4288196653611081.5, vida: 4288196653611081.5, siembras: 140801, cosechas: { G: 129597, C: 11200 }, pedidos: 0, sellos: 0, pedido: { lados: ["G", "C"], elegido: null, lleva: 0, meta: 15 }, visita: null, proximaVisita: null, parcelas: [{ c: "G", viva: true, ini: 1800259194334.0696, lista: 1800259200334.0696, polo: false, oro: false }, { c: "C", viva: true, ini: 1800259199830.0415, lista: 1800259222906.9646, polo: false, oro: false }, { c: "G", viva: true, ini: 1800259195172.1672, lista: 1800259201172.1672, polo: false, oro: false }, { c: "G", viva: true, ini: 1800259196010.265, lista: 1800259202010.265, polo: false, oro: true }] },
      res: { ms: 259200000, grano: 38196653611903.55, pedidos: [], cortes: [[2, "G", false], [3, "G", false], [0, "G", false], [2, "G", false], [3, "G", false], [0, "G", false], [2, "G", false], [3, "G", false], [0, "G", false], [2, "G", false], [3, "G", false], [1, "C", true]].map(([i, c, ayuda], k) => (k === 3 ? { i, c, valor: 105446000.04942602, ayuda, oro: true } : { ...corteG, i, c, ayuda })), ropa: ["cabeza_grineer", "cabeza_corpus"], topado: false },
    }],
  ];
  for (const [ms, ped, vis, vac, max, esperado] of casos) {
    const e = monta(ped, vis, vac, max);
    const res = avanza(e, T0 + ms, { azar, visitan: vis ? ["G", "C"] : [] });
    assert.deepEqual(saca(e, res), esperado);
  }
  const sinResiembra = avanzada("L");
  sinResiembra.mejoras = {};
  plantaEn(sinResiembra, [[0, "G"], [1, "C"], [2, "G"], [3, "C"]]);
  sinResiembra.t = T0 + 10 * MINUTO_ARROZAL;
  sinResiembra.pedido = { lados: ["G", "C"], elegido: "G", lleva: 0.1, meta: 0.2 };
  const rt = toca(sinResiembra, 0);
  assert.deepEqual(rt.pedidos, [{ c: "G", premio: 1303995438.12889 }]);
});

test("guardar y abrir conserva varios terrenos y una v4 sin campos nuevos abre igual en casa", () => {
  const e = avanzada("L");
  Object.assign(e, { formas: 2, grano: 1e18, vida: 1e18 });
  plantaEn(e, [[0, "C"], [1, "G"]]);
  avanza(e, T0 + MINUTO_ARROZAL);
  const { donde, guardados, ...v4Vieja } = structuredClone(e);
  assert.deepEqual([donde, guardados], ["casa", {}]);
  const abiertaVieja = abrePartida(JSON.stringify(v4Vieja));
  assert.deepEqual(abiertaVieja, e);
  assert.equal(produccion(abiertaVieja), produccion(e));
  assert.ok(abreTerreno(e, "lua"));
  assert.ok(viajaA(e, "lua"));
  compra(e, "parcela", 2);
  plantaEn(e, [[0, "S"], [1, "N"]]);
  assert.deepEqual(abrePartida(JSON.stringify(e)), e);
});

test("un terreno guardado roto o desconocido se descarta sin perder la partida", () => {
  const e = avanzada("L");
  Object.assign(e, { formas: 6, grano: 1e18, vida: 1e18 });
  compra(e, "parcela", 2);
  assert.ok(abreTerreno(e, "lua"));
  assert.ok(abreTerreno(e, "orbe"));
  const conRoto = {
    ...structuredClone(e),
    terrenos: { casa: 16, lua: 16, hollvania: 16 },
    guardados: { lua: [], orbe: structuredClone(e.guardados.orbe), marte: structuredClone(e.parcelas) },
  };
  const limpia = abrePartida(JSON.stringify(conRoto));
  assert.ok(limpia);
  assert.deepEqual([limpia.donde, limpia.terrenos, Object.keys(limpia.guardados)], ["casa", { casa: 6, orbe: 4 }, ["orbe"]]);
  const vistoRoto = { ...structuredClone(e), donde: "lua", parcelas: "mal", guardados: { casa: structuredClone(e.parcelas) } };
  const rescatada = abrePartida(JSON.stringify(vistoRoto));
  assert.deepEqual([rescatada.donde, rescatada.terrenos, rescatada.guardados], ["casa", { casa: 6 }, {}]);
  const casaRota = { ...structuredClone(e), donde: "lua", parcelas: structuredClone(e.guardados.lua), guardados: { casa: [] } };
  const conCasaNueva = abrePartida(JSON.stringify(casaRota));
  assert.deepEqual([conCasaNueva.donde, conCasaNueva.terrenos], ["lua", { casa: 4, lua: 4 }]);
});
