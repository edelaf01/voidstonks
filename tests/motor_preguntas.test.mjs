import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { squadTag } from "../deploy/js/utils/chat_link.js";
import { leeSoloH } from "../deploy/js/utils/preguntas/lfg_jerga.js";
import { creaMotorPreguntas } from "../deploy/js/utils/preguntas/motor_preguntas.js";
import { limpiaPregunta } from "../deploy/js/utils/preguntas/palabras.js";

const lee = (nombre) => JSON.parse(fs.readFileSync(new URL(`../deploy/assets/json/${nombre}`, import.meta.url)));
const { primes, normales, recursos } = lee("fuentes_objetos.json");
const motor = creaMotorPreguntas({
  reliquias: ["Axi A24", "Axi A2", "Lith G1", "Meso K9", "Neo H3", "Requiem II", "Requiem ETERNA"],
  sets: {
    "Rhino Prime": ["Rhino Prime Blueprint", "Rhino Prime Chassis Blueprint"],
    "Nyx Prime": ["Nyx Prime Blueprint", "Nyx Prime Systems Blueprint"],
    "Braton Prime": ["Braton Prime Blueprint", "Braton Prime Barrel"],
  },
  primes,
  normales,
  recursos,
  vendedores: lee("vendedores_semanales.json").vendedores,
});
const nombres = (r) => r.objs.map((o) => o.n);

test("limpiaPregunta quita acentos, signos y mayúsculas", () => {
  assert.equal(limpiaPregunta("¿Dónde sale la AXI-A24?"), "donde sale la axi a24");
});

test("entiende la misma pregunta en español y en inglés", () => {
  for (const frase of ["¿dónde sale la axi a24?", "where does axi a24 drop?"]) {
    const r = motor.entiende(frase);
    assert.equal(r.estado, "ok", frase);
    assert.deepEqual(nombres(r), ["Axi A24"], frase);
  }
});

test("pregunta entre normal y Prime cuando no se dice cuál", () => {
  const r = motor.entiende("cómo consigo rhino");
  assert.equal(r.estado, "duda");
  assert.deepEqual(nombres(r).sort(), ["Rhino", "Rhino Prime"]);
  assert.deepEqual(nombres(motor.entiende("cómo consigo rhino prime")), ["Rhino Prime"]);
});

test("una errata dudosa se pregunta en vez de darse por buena", () => {
  const r = motor.entiende("nyx prme");
  assert.equal(r.estado, "duda");
  assert.deepEqual(nombres(r), ["Nyx Prime"]);
});

test("se calla si no entiende una palabra o la reliquia no existe", () => {
  assert.equal(motor.entiende("cómo consigo rhino zanahoria").estado, "nose");
  assert.equal(motor.entiende("dónde sale la axi z99").estado, "nose");
});

test("distingue los recursos para fabricar algo de cómo conseguirlo", () => {
  for (const frase of ["qué necesito para rhino prime", "quiero conseguir los recursos para rhino prime", "cuánto cuesta fabricar rhino prime", "what do i need to build rhino prime"]) {
    const r = motor.entiende(frase);
    assert.deepEqual([r.estado, r.tipo, ...nombres(r)], ["ok", "recursos", "Rhino Prime"], frase);
  }
  assert.equal(motor.entiende("qué necesito para conseguir rhino prime").tipo, "donde");
  assert.equal(motor.entiende("best build for rhino prime").estado, "nose");
});

test("entiende con qué o en qué planeta se farmea un recurso", () => {
  for (const frase of ["qué warframe uso para farmear neurodos", "best planet to farm neurodes"]) {
    const r = motor.entiende(frase);
    assert.deepEqual([r.estado, r.tipo, ...nombres(r)], ["ok", "donde", "Neurodes"], frase);
  }
});

test("distingue lo que tienes, los ducados y las fisuras", () => {
  const tipo = (texto) => motor.entiende(texto).tipo;
  assert.equal(tipo("que tengo de rhino prime"), "tengo");
  assert.equal(tipo("cuantos ducados da rhino prime chassis"), "ducados");
  assert.equal(tipo("que fisuras hay ahora"), "fisuras");
  assert.notEqual(tipo("what is a fissure"), "fisuras");
});

test("reconoce los temas de adversarios y no los confunde con armas, precios ni opiniones", () => {
  const casos = { "como consigo un lich": "lich", "where do i find a sister of parvos": "hermana", "como se el orden de los requiem": "orden", "que warframe uso para lich de toxina": "progenitor", "como subo murmulos rapido": "murmullos", "donde farmeo las wraith": "wraith", "where can i farm wraith weapons": "wraith", "que wraith dan las invasiones": "invasiones", "which wraith do invasions give": "invasiones", "que vandal puedo sacar ahora": "vandal", "which vandal can i get now": "vandal" };
  for (const [frase, n] of Object.entries(casos)) {
    const r = motor.entiende(frase);
    assert.deepEqual([r.estado, r.tipo, r.pregunta, ...nombres(r)], ["ok", "tema", true, n], frase);
  }
  assert.deepEqual(nombres(motor.entiende("donde sale coda hema")), ["Coda Hema"]);
  for (const frase of ["cuanto vale un lich", "que arma kuva es la mejor", "cual es la mejor wraith"]) assert.equal(motor.entiende(frase).estado, "nose", frase);
});

test("entiende la jerga de reclutamiento", () => {
  const casos = {
    "h axi a24": "radshare:Axi A24 3/4 Rad",
    "h axi a24 rad 2/4": "radshare:Axi A24 2/4 Rad",
    "lf2m meso k9 rad": "radshare:Meso K9 2/4 Rad",
    "lf 2 axi a24 flawless": "radshare:Axi A24 2/4 Flawless",
    "lf3 eidolon": "eidolon 1/4",
    "lf eidolon 2/4": "eidolon 2/4",
    "eso": "eso 3/4",
    "netracells": "netra 3/4",
  };
  for (const [frase, esperado] of Object.entries(casos)) {
    const r = motor.entiende(frase);
    assert.deepEqual([r.estado, r.tipo, r.objs.length], ["ok", "lfg", 1], frase);
    const { count, selects } = r.objs[0].lfg;
    assert.equal([r.objs[0].n, squadTag(count), selects["lfg-radshare-ref"]].filter(Boolean).join(" "), esperado, frase);
  }
});

test("pide la reliquia cuando falta, y recuerda la era", () => {
  for (const [frase, era] of [["h relic", undefined], ["radshare", undefined], ["h axi", "axi"]]) {
    const r = motor.entiende(frase);
    assert.deepEqual([r.tipo, r.motivo, r.era], ["lfg", "falta_reliquia", era], frase);
  }
  assert.ok(leeSoloH("H").sola);
  assert.equal(leeSoloH("h3"), null);
});

test("ofrece las dos lecturas cuando puede ser grupo u objeto", () => {
  const tipos = (frase) => motor.entiende(frase).objs.map((o) => o.k);
  assert.deepEqual(tipos("necesito 2 axi a24"), ["lfg", "reliquia"]);
  assert.deepEqual(tipos("necesito 2 kuva"), ["lfg", "recurso"]);
  assert.deepEqual(tipos("necesito kuva"), ["recurso"]);
});

test("buscar hueco no es ser anfitrión y steel path pide la actividad", () => {
  assert.equal(motor.entiende("busco grupo arbi").objs[0].lfg.hueco, true);
  assert.equal(motor.entiende("h arbi").objs[0].lfg.hueco, undefined);
  const { estado, objs } = motor.entiende("steel path");
  assert.equal(estado, "duda");
  assert.deepEqual(objs.map((o) => o.n), ["circuit", "cascade", "spdisruption", "isleweaver", "railjack"]);
});

test("comprar, vender o preguntar dónde sale no es reclutar", () => {
  const casos = { "wts axi a24": "precio Axi A24", "lf wtb axi a24": "precio Axi A24", "dónde sale la axi a24": "donde Axi A24", "h3": "donde Neo H3" };
  for (const [frase, esperado] of Object.entries(casos)) {
    const r = motor.entiende(frase);
    assert.equal([r.tipo, ...nombres(r)].join(" "), esperado, frase);
  }
});

test("completa ofrece objetos con lo que se lleva escrito", () => {
  const { objs } = motor.completa("¿Dónde sale axi a", 4);
  assert.deepEqual(objs.map((o) => o.n).sort(), ["Axi A2", "Axi A24"]);
});
