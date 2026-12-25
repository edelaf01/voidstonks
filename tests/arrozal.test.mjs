import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { CULTIVOS, HORA_ARROZAL, MEJORAS, MINUTO_ARROZAL, ORDEN_MEJORAS, PASIVAS, POSICIONES, RANGO_MAXIMO } from "../deploy/js/utils/arrozal/reglas.js";
import { asoma, EFECTOS, hitos, nivelDe, oferta, siguienteHito, siguienteOculta, topeAusencia } from "../deploy/js/utils/arrozal/mejoras.js";
import { avanza, compra, eligePedido, golpeaVisita, mapaDe, mezcla, mideCampo, miraCampo, partidaNueva, plantaEn, ponForma, previa, repara, toca } from "../deploy/js/utils/arrozal/motor.js";
import { abrePartida } from "../deploy/js/utils/arrozal/partida.js";
import { cambiosDePaleta, fotogramasDe, leeFacciones } from "../deploy/js/utils/arrozal/piezas.js";
import { creaPulso } from "../deploy/js/utils/arrozal/pulso.js";
import { cargaArrozal, CLAVE_ARROZAL, guardaArrozal } from "../deploy/js/services/arrozal.service.js";
import { ARROZAL_TEXTS } from "../deploy/js/assets/arrozal_texts.js";

const T0 = 1_800_000_000_000;
const ARTE = new URL("../deploy/assets/arrozal/facciones/", import.meta.url);
const jsonArte = JSON.parse(readFileSync(new URL("facciones.json", ARTE), "utf8"));

function avanzada(vida = CULTIVOS.O.vida) {
  const e = partidaNueva(T0);
  Object.assign(e, { vida, grano: vida, mejoras: { resiembra: 1, voidy: 5, abono: 10 } });
  return e;
}

test("tocar planta, acelera y cosecha; luego se replanta y Voidy sigue solo", () => {
  const e = partidaNueva(T0);
  assert.equal(avanza(e, T0 + MINUTO_ARROZAL).grano, 0);
  toca(e, 0);
  const { lista } = e.parcelas[0];
  toca(e, 0);
  assert.ok(e.parcelas[0].viva && e.parcelas[0].lista < lista);
  avanza(e, lista);
  const { dara } = miraCampo(e)[0];
  assert.ok(Math.abs(toca(e, 0).grano - dara) < 1e-9 && dara > 0);
  assert.equal(e.parcelas[0].viva, false);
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
  assert.ok(avanza(e, e.t + MINUTO_ARROZAL).grano > 0);
});

test("mirar a cada rato da casi lo mismo que volver al final", () => {
  const [a, b] = [avanzada(), avanzada()];
  for (const e of [a, b]) plantaEn(e, mezcla(e));
  for (let s = 1; s <= 2400; s++) avanza(a, T0 + s * 1000);
  avanza(b, T0 + 2400 * 1000);
  assert.ok(Math.abs(a.vida - b.vida) < 0.02 * (b.vida - CULTIVOS.O.vida));
});

test("la ausencia tiene tope y un reloj atrasado no da ni quita", () => {
  const e = avanzada();
  const tope = topeAusencia(e);
  const res = avanza(e, T0 + 3 * tope);
  assert.deepEqual([res.ms, res.topado], [tope, true]);
  const { grano } = e;
  assert.equal(avanza(e, T0).grano, 0);
  assert.equal(e.grano, grano);
  assert.ok(avanza(e, T0 + 10 * MINUTO_ARROZAL).grano > 0);
});

function sembrado(filas, mejoras = {}) {
  const e = avanzada(CULTIVOS.L.vida);
  Object.assign(e.mejoras, mejoras);
  const letras = filas.split("/");
  const total = letras.join("").length;
  const base = e.parcelas[0];
  e.parcelas = POSICIONES.slice(0, total).map(([x, y]) => ({ ...base, c: letras[y][x], viva: true }));
  const mira = miraCampo(e);
  const prima = (x, y) => Math.round(1000 * mira[POSICIONES.findIndex(([a, b]) => a === x && b === y)].prima) / 1000;
  return { e, mira, prima };
}

const PASAN = {
  "Grineer acelera a las vecinas de otra facción": ["CGG/CCC/CCC", { "0,0": 0.15 + 0.18 / 1.1, "1,0": 0, "2,2": 0 }],
  "Corpus cobra más junto a quien más paga": ["CL/CC", { "0,0": 0.18 * (2 / 1.1) - 0.1, "1,1": 0.18 * (2 / 1.1) - 0.1, "0,1": 0 }],
  "Infestados rinden por cada infestado pegado": ["III/III/III", { "0,0": 0.3, "1,0": 0.45, "1,1": 0.6 }],
  "Corrupto copia la mejor ayuda de al lado": ["OI/II", { "0,0": 0.15, "1,0": 0.15, "1,1": 0.3 }],
  "Sentient cuenta facciones, no parcelas": ["ISI/SSO/IIO", { "1,0": 0.2, "1,1": 0.4 }],
  "Narmer ayuda solo si está rodeado de iguales": ["SNSG/SSSN/SSSS", { "0,0": 0.45, "3,2": 0.2, "0,2": 0 }],
  "Murmur ayuda en diagonal": ["CCC/CMC/CCC", { "0,0": 0.25, "2,2": 0.25, "1,1": 0 }],
  "Techrot ayuda a toda su fila": ["RCCC/CCCC/CCCC", { "3,0": 0.15, "3,1": 0, "0,0": 0 }],
  "Scaldra gana lo que quema a las vecinas": ["LR/RR", { "0,0": 0.3 + 0.15, "1,0": -0.1, "1,1": 0 }],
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
  const rinde = (filas, mejoras) => mideCampo(sembrado(filas, { voidy: 9, ...mejoras }).e);
  const iguales = Object.keys(CULTIVOS).map((c) => rinde(Array(4).fill(c.repeat(4)).join("/")));
  const { e } = sembrado("RRRR/RRRR/RRRR/RRRR", { voidy: 9 });
  plantaEn(e, mezcla(e));
  const alterna = mideCampo(e);
  assert.ok(alterna > Math.max(...iguales));
  assert.ok(rinde("OLOR/MGMR/OLOR/MOMR") > alterna);
  const { prima } = sembrado("GR/RR", { lindes: 2, vecindad: 1 });
  assert.equal(prima(1, 0), Math.round(1000 * PASIVAS.G * EFECTOS.lindes(2) * EFECTOS.vecindad(1)) / 1000);
});

test("la previa dice a quién toca y cuánto cambia, sin plantar", () => {
  const { e } = sembrado("RRR/RRR/RRR");
  const copia = structuredClone(e);
  const antes = mideCampo(e);
  const { cambio, parcelas, ayudas } = previa(e, 3, "G");
  assert.deepEqual(e, copia);
  assert.deepEqual(parcelas.flatMap(({ toca: si }, i) => (si ? [i] : [])), [1, 2, 5, 7]);
  assert.ok(ayudas[1].some(({ de, c }) => de === 3 && c === "G"));
  plantaEn(e, [[3, "G"]]);
  assert.ok(Math.abs(mideCampo(e) - antes - cambio) < 1e-6 * antes);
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

test("cambiar de cultivo cobra antes lo que ya estaba maduro", () => {
  const e = avanzada();
  avanza(e, T0 + 1);
  e.t = e.parcelas[0].lista;
  assert.ok(plantaEn(e, [[0, "C"], [1, "S"]]).grano > 0);
  assert.deepEqual([e.parcelas[0].c, e.parcelas[1].c, e.mano], ["C", "G", "C"]);
});

test("los precios suben, el máximo gasta lo que hay y nada baja al subir de nivel", () => {
  const e = avanzada();
  assert.ok(oferta(e, "toque", 10).coste > 10 * oferta(e, "toque", 1).coste);
  const { veces, coste } = oferta(e, "abono", Infinity);
  assert.ok(veces > 1 && coste <= e.grano && oferta(e, "abono", veces + 1).coste > e.grano);
  assert.equal(compra(e, "abono", Infinity), veces);
  assert.equal(nivelDe(e, "abono"), 10 + veces);
  const bajan = new Set(["voidy", "oro", "ahorro"]);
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
  e.vida = CULTIVOS.S.vida;
  for (let k = 1; k <= 2; k++) avanza(e, e.t + HORA_ARROZAL, { visitan: ["S"], azar });
  assert.equal(e.visita.c, "S");
  const { golpes, paleta } = e.visita;
  for (let k = 1; k < golpes; k++) assert.equal(golpeaVisita(e).vencida, false);
  assert.ok(golpeaVisita(e).grano > 0);
  assert.equal(e.album.S[paleta], 1);
});

test("la Forma pide el rango máximo y conserva semillas y mejoras", () => {
  const e = avanzada();
  assert.equal(ponForma(e, 0), false);
  e.grano = 1e12;
  assert.equal(compra(e, "rango", RANGO_MAXIMO), RANGO_MAXIMO);
  const { vida } = e;
  assert.ok(ponForma(e, 0));
  assert.deepEqual([e.rango, e.grano, e.formas, e.puntos, e.vida, e.parcelas[0].polo, e.mejoras.abono], [0, 0, 1, 1, vida, true, 10]);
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
  const datos = new Map([[CLAVE_ARROZAL, "{roto"]]);
  globalThis.localStorage = { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, String(v)), removeItem: (k) => datos.delete(k) };
  const { partida, rota } = cargaArrozal(T0);
  assert.ok(rota);
  assert.equal(datos.get("vs_arrozal_rota"), "{roto");
  assert.ok(guardaArrozal(partida));
  assert.deepEqual(cargaArrozal(T0), { partida, rota: false, futura: null });
});

test("una partida de una versión más nueva ni se pisa ni se aparta", () => {
  const texto = JSON.stringify({ version: 4, t: T0, edificios: { granja: 3 } });
  const datos = new Map([[CLAVE_ARROZAL, texto]]);
  globalThis.localStorage = { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, String(v)), removeItem: (k) => datos.delete(k) };
  const { rota, futura } = cargaArrozal(T0);
  assert.deepEqual([rota, futura], [false, texto]);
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
  assert.deepEqual([e.version, e.grano, e.rango, e.parcelas.length, e.sellos, e.album.G[0], e.mejoras.campana], [3, 1234, 10, 6, 7, 3, 1]);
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
  const { resiembra: _, ...mejoras } = avanzada().mejoras;
  const parcela = (plan, polo) => ({ plan, paso: 1, c: "G", ini: T0, lista: T0, perdido: 0, dado: 0, hist: [], polo });
  const vieja = { ...avanzada(), version: 2, mano: "*", formas: 1, mejoras: { ...mejoras, alternar: 1, racha: 2, constancia: 1, cuaderno: 1 }, parcelas: [parcela(["C", "I"], "C"), parcela(null, null), parcela(null, null), parcela(["C"], null)] };
  const e = abrePartida(JSON.stringify(vieja));
  assert.deepEqual([e.grano - vieja.grano, e.mejoras.resiembra, e.mejoras.lindes, e.mejoras.vecindad, e.mejoras.mezcla, e.mejoras.abono], [220, 1, 2, 1, 1, 10]);
  assert.deepEqual([e.parcelas[0].c, e.parcelas[0].polo, e.parcelas[1].polo, e.parcelas[3].c], ["C", true, false, "C"]);
  assert.ok(avanza(e, T0 + MINUTO_ARROZAL).grano > 0);
});

test("la partida anterior a las pasivas carga entera", () => {
  const { e } = sembrado("LRLR/RLRL/LRLR/RLRL", { lindes: 4, vecindad: 1, mezcla: 1, pactoMR: 1 });
  Object.assign(e, { rango: 12, formas: 2, puntos: 1, sellos: 3, pistas: ["semilla", "lindes"] });
  e.pedido = null;
  avanza(e, T0 + MINUTO_ARROZAL);
  const leida = abrePartida(JSON.stringify(e));
  assert.deepEqual(leida, e);
  assert.ok(avanza(leida, T0 + HORA_ARROZAL).grano > 0);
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

test("los textos tienen las mismas claves en los dos idiomas", () => {
  const claves = (o, ruta = "") => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? claves(v, `${ruta}${k}.`) : [ruta + k]));
  assert.deepEqual(claves(ARROZAL_TEXTS.es), claves(ARROZAL_TEXTS.en));
  for (const id of ORDEN_MEJORAS) assert.ok(ARROZAL_TEXTS.es.mejoras[id], id);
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
