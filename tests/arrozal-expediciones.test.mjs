import test from "node:test";
import assert from "node:assert/strict";
import { ARROZAL_EXTRAS_TEXTS } from "../deploy/js/assets/arrozal_extras_texts.js";
import {
  cambiosPlantilla,
  despliegaExtractor,
  EXTRACTORES,
  extractoresListos,
  guardaPlantilla,
  MAX_EXTRACTORES,
  recogeExtractores,
  repiteExtractores,
  slotsExtractores,
} from "../deploy/js/utils/arrozal/expediciones.js";
import {
  abreTerreno,
  avanza,
  cobraExtractores,
  golpeaVisita,
  partidaNueva,
  premioVisita,
  produccion,
  repara,
} from "../deploy/js/utils/arrozal/motor.js";
import { abrePartida } from "../deploy/js/utils/arrozal/partida.js";
import { HORA_ARROZAL, MINUTO_ARROZAL } from "../deploy/js/utils/arrozal/reglas.js";
import { VACIO } from "../deploy/js/utils/arrozal/vacio.js";

const T0 = 1_800_000_000_000;

function partidaLista(ahora = T0) {
  const e = partidaNueva(ahora);
  e.vida = 1e15;
  e.grano = 1e15;
  e.formas = 8;
  e.pedidos = 3;
  e.mejoras = { resiembra: 1, voidy: 3 };
  e.edificios.G = 10;
  e.edificios.C = 5;
  e.maximos.G = 10;
  e.maximos.C = 5;
  e.parcelas.forEach((p) => { p.viva = true; p.lista = ahora + 1000; });
  return e;
}

test("extractores: plazas por terrenos, sin duplicado, Zenurik 35 %, nunca caducan y repetir en 1 clic", () => {
  const e = partidaLista(T0);
  assert.equal(slotsExtractores(e), 1);
  assert.equal(despliegaExtractor(e, "titan", "lua", T0), false);
  assert.equal(despliegaExtractor(e, "inventado", "casa", T0), false);
  assert.equal(despliegaExtractor(e, "titan", "casa", T0), true);
  assert.equal(despliegaExtractor(e, "titan", "casa", T0), false);
  assert.equal(e.extractores[0].fin, T0 + EXTRACTORES.titan.duraMs);

  assert.equal(abreTerreno(e, "lua"), true);
  assert.equal(abreTerreno(e, "orbe"), true);
  assert.equal(abreTerreno(e, "deimos"), true);
  assert.equal(slotsExtractores(e), MAX_EXTRACTORES);

  e.vacio.zen = VACIO.zenurikDuraMs;
  assert.equal(despliegaExtractor(e, "destilador", "lua", T0), true);
  const duraZen = EXTRACTORES.destilador.duraMs / VACIO.zenurikRecarga;
  assert.ok(Math.abs(e.extractores[1].fin - (T0 + duraZen)) < 1e-6);

  assert.equal(extractoresListos(e, T0 + 2 * HORA_ARROZAL).length, 0);
  assert.equal(extractoresListos(e, T0 + 5 * HORA_ARROZAL).length, 1);

  const muyTarde = T0 + 240 * HORA_ARROZAL;
  assert.equal(extractoresListos(e, muyTarde).length, 2);

  const prod = produccion(e);
  const sellosAntes = e.sellos;
  const cobro = cobraExtractores(e, muyTarde, { azar: () => 0.01 });
  assert.equal(cobro.extractores.recogidos, 2);
  const granoEsperado = prod * 60 * (EXTRACTORES.titan.horasGrano + EXTRACTORES.destilador.horasGrano);
  assert.ok(Math.abs(cobro.grano - granoEsperado) < 1e-6);
  assert.equal(cobro.extractores.sellos, 2);
  assert.equal(e.sellos, sellosAntes + 2);
  assert.equal(cobro.extractores.album.length, 2);
  assert.equal(e.extractores.length, 0);
  assert.equal(recogeExtractores(e, muyTarde, { prod }), null);

  assert.equal(repiteExtractores(e, muyTarde + 1000), 2);
  assert.equal(e.extractores.length, 2);
  assert.deepEqual(
    e.extractores.map((x) => [x.tipo, x.terreno]),
    [["titan", "casa"], ["destilador", "lua"]],
  );
});

test("plantillas 4x4: guarda, filtra cultivos bloqueados y sobrevive al guardado JSON", () => {
  const e = partidaLista(T0);
  e.parcelas[0].c = "G";
  e.parcelas[1].c = "C";
  e.parcelas[2].c = "I";
  e.parcelas[3].c = "G";
  assert.equal(guardaPlantilla(e, -1), false);
  assert.equal(guardaPlantilla(e, 2), false);
  assert.equal(guardaPlantilla(e, 0), true);

  assert.deepEqual(cambiosPlantilla(e, 0, ["G", "C"]), [[0, "G"], [1, "C"], [3, "G"]]);
  assert.deepEqual(cambiosPlantilla(e, 1, ["G", "C"]), []);

  const recargada = abrePartida(JSON.stringify(e));
  assert.deepEqual(recargada.plantillas[0], ["G", "C", "I", "G"]);
  assert.equal(recargada.plantillas[1], null);
});

test("maxSeenMs: retroceder 5 h no da grano, volver a avanzar dentro del tramo tampoco y superar maxT reanuda", () => {
  const e = partidaLista(T0);
  const t1 = T0 + 5 * HORA_ARROZAL;
  const r1 = avanza(e, t1);
  assert.ok(r1.grano > 0);
  assert.equal(e.maxT, t1);

  const granoTras = e.grano;
  const rBack = avanza(e, T0);
  assert.equal(rBack.ms, 0);
  assert.equal(rBack.grano, 0);
  assert.equal(e.grano, granoTras);
  assert.equal(e.maxT, t1);

  const rDentro = avanza(e, T0 + 3 * HORA_ARROZAL);
  assert.equal(rDentro.ms, 0);
  assert.equal(rDentro.grano, 0);
  assert.equal(e.grano, granoTras);
  assert.equal(e.maxT, t1);

  const rDespues = avanza(e, t1 + 10 * MINUTO_ARROZAL);
  assert.equal(rDespues.ms, 10 * MINUTO_ARROZAL);
  assert.ok(rDespues.grano > 0);
  assert.equal(e.maxT, t1 + 10 * MINUTO_ARROZAL);
});

test("golpeaVisita con punto débil resta 2 golpes y da +15 % de premio al derrotar", () => {
  const base = partidaLista(T0);
  base.visita = { c: "G", paleta: 2, especial: false, semilla: 42, golpes: 4 };
  const normal = structuredClone(base);
  const esperado = premioVisita(base);

  const r1 = golpeaVisita(base, { critico: true });
  assert.equal(r1.vencida, false);
  assert.equal(r1.critico, true);
  assert.equal(base.visita.golpes, 2);

  const r2 = golpeaVisita(base, { critico: true });
  assert.equal(r2.vencida, true);
  assert.equal(r2.critico, true);
  assert.ok(Math.abs(r2.grano - esperado * 1.15) < 1e-6);

  for (let i = 0; i < 3; i++) assert.equal(golpeaVisita(normal).vencida, false);
  const rNorm = golpeaVisita(normal);
  assert.equal(rNorm.vencida, true);
  assert.equal(rNorm.critico, false);
  assert.ok(Math.abs(rNorm.grano - esperado) < 1e-6);
});

test("compatibilidad v4 sin maxT/extractores/plantillas, saneo de datos corruptos y paridad ES/EN", () => {
  const legado = partidaLista(T0);
  delete legado.maxT;
  delete legado.extractores;
  delete legado.ultimoExtractor;
  delete legado.plantillas;
  const leida = abrePartida(JSON.stringify(legado));
  assert.equal(leida.maxT, T0);
  assert.deepEqual(leida.extractores, []);
  assert.deepEqual(leida.ultimoExtractor, []);
  assert.deepEqual(leida.plantillas, [null, null]);

  const rota = structuredClone(leida);
  rota.maxT = T0 - 99999;
  rota.extractores = [
    { tipo: "titan", terreno: "casa", ini: T0, fin: T0 + 100 * HORA_ARROZAL },
    { tipo: "titan", terreno: "casa", ini: T0, fin: T0 + 1000 },
    { tipo: "malo", terreno: "lua", ini: T0, fin: T0 + 1000 },
  ];
  rota.ultimoExtractor = [{ tipo: "destilador", terreno: "lua" }, { tipo: "x", terreno: "casa" }];
  rota.plantillas = [["G", "C"], ["G", "C", "I", "O"]];
  const sana = abrePartida(JSON.stringify(rota));
  assert.equal(sana.maxT, T0);
  assert.equal(sana.extractores.length, 1);
  assert.equal(sana.extractores[0].fin, T0 + EXTRACTORES.titan.duraMs);
  assert.deepEqual(sana.ultimoExtractor, [{ tipo: "destilador", terreno: "lua" }]);
  assert.deepEqual(sana.plantillas, [null, ["G", "C", "I", "O"]]);

  repara(sana, T0 + 5000);
  assert.equal(sana.maxT, T0 + 5000);

  assert.deepEqual(Object.keys(ARROZAL_EXTRAS_TEXTS.es).sort(), Object.keys(ARROZAL_EXTRAS_TEXTS.en).sort());
});

test("retroceder el reloj y re-avanzar hasta maxT no recarga Vacío ni cargas de Sindicato", () => {
  const e = partidaLista(T0);
  const t1 = T0 + 5 * HORA_ARROZAL;
  avanza(e, t1);
  e.vacio.e = 10;
  e.vacio.t = t1;
  e.vacio.sobre = 60_000;
  e.sindicato.id = "loka";
  e.sindicato.cargas = 0;
  e.sindicato.t = t1;

  avanza(e, T0);
  assert.equal(e.vacio.e, 10);
  assert.equal(e.vacio.t, t1);
  assert.equal(e.vacio.sobre, 60_000);
  assert.equal(e.sindicato.cargas, 0);
  assert.equal(e.sindicato.t, t1);

  avanza(e, T0 + 4 * HORA_ARROZAL);
  assert.equal(e.vacio.e, 10);
  assert.equal(e.vacio.t, t1);
  assert.equal(e.vacio.sobre, 60_000);
  assert.equal(e.sindicato.cargas, 0);
  assert.equal(e.sindicato.t, t1);

  avanza(e, t1 + 20 * MINUTO_ARROZAL);
  assert.ok(e.vacio.e > 10);
  assert.equal(e.vacio.sobre, 0);
});

test("despliegaExtractor ancla ini y fin a maxT cuando el reloj está retrocedido", () => {
  const e = partidaLista(T0);
  e.maxT = T0 + 5 * HORA_ARROZAL;
  assert.equal(despliegaExtractor(e, "titan", "casa", T0), true);
  assert.equal(e.extractores[0].ini, e.maxT);
  assert.equal(e.extractores[0].fin, e.maxT + EXTRACTORES.titan.duraMs);
});

test("abrePartida descarta extractores en terrenos cerrados y recorta a slotsExtractores", () => {
  const e = partidaLista(T0);
  e.extractores = [
    { tipo: "titan", terreno: "lua", ini: T0, fin: T0 + 1000 },
    { tipo: "destilador", terreno: "orbe", ini: T0, fin: T0 + 1000 },
    { tipo: "titan", terreno: "casa", ini: T0, fin: T0 + 1000 },
  ];
  const limpia = abrePartida(JSON.stringify(e));
  assert.deepEqual(limpia.extractores.map((x) => x.terreno), ["casa"]);

  assert.equal(abreTerreno(e, "lua"), true);
  assert.equal(abreTerreno(e, "orbe"), true);
  assert.equal(abreTerreno(e, "deimos"), true);
  e.extractores = [
    { tipo: "titan", terreno: "casa", ini: T0, fin: T0 + 1000 },
    { tipo: "titan", terreno: "lua", ini: T0, fin: T0 + 1000 },
    { tipo: "titan", terreno: "orbe", ini: T0, fin: T0 + 1000 },
    { tipo: "titan", terreno: "deimos", ini: T0, fin: T0 + 1000 },
  ];
  const recortada = abrePartida(JSON.stringify(e));
  assert.equal(recortada.extractores.length, slotsExtractores(recortada));
  assert.deepEqual(recortada.extractores.map((x) => x.terreno), ["casa", "lua", "orbe"]);
});
