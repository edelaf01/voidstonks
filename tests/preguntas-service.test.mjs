import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

globalThis.fetch = async (url) => {
  const ruta = String(url);
  if (!ruta.startsWith("assets/")) return { ok: false, status: 404, json: async () => null, text: async () => "" };
  const texto = fs.readFileSync(new URL(`../deploy/${ruta.split("?")[0]}`, import.meta.url), "utf8");
  return { ok: true, status: 200, json: async () => JSON.parse(texto), text: async () => texto };
};

const { state } = await import("../deploy/js/state.js");
const { imagenDe, preguntasDe, preparaPreguntas, respondePregunta } = await import("../deploy/js/services/preguntas.service.js");

state.currentLang = "es";

test("sin reliquias cargadas no hay motor", async () => {
  state.allRelicNames = [];
  assert.equal(await preparaPreguntas(), null);
});

test("respondePregunta dice dónde sale una reliquia y a qué pestaña ir", async () => {
  state.allRelicNames = ["Axi A24"];
  state.relicsDatabase = { "Axi A24": [] };
  state.relicStatusDB = { "Axi A24": "active" };
  state.relicSourcesDatabase = { "Axi A24": [{ type: "mission", location: "Hepit (Void)", mission: "Capture", rotation: "A", chance: 7.5 }] };
  const motor = await preparaPreguntas();
  const { tipo, objs } = motor.entiende("dónde sale la axi a24");
  const r = await respondePregunta(tipo, objs[0]);
  assert.match(r.titulo, /Axi A24/);
  assert.match(r.bloques[0].filas[0].n, /^Hepit/);
  assert.deepEqual(r.destino, { tab: "relic", ctx: "Axi A24" });
  assert.ok(preguntasDe(objs[0]).length > 0);
});

test("imagenDe da la imagen del objeto principal y nada cuando no la hay", async () => {
  await preparaPreguntas();
  assert.equal(imagenDe({ k: "pieza", n: "Boar Prime Receiver", de: "Boar Prime" }), "assets/relic_contents/boar_prime.webp");
  assert.equal(imagenDe({ k: "reliquia", n: "Axi A24" }), "assets/relic_tiers/axi.webp");
  assert.equal(imagenDe({ k: "recurso", n: "Orokin Cell" }), "assets/relic_contents/orokin_cell.webp");
  assert.equal(imagenDe({ k: "recurso", n: "Stock" }), "assets/items/kahl_stock.webp");
  assert.equal(imagenDe({ k: "vendedor", id: "baro", n: "Baro Ki'Teer" }), "");
});

test("el contenido de una reliquia lleva en cada fila la imagen del objeto principal", async () => {
  state.relicsDatabase = { "Axi A24": [{ name: "Boar Prime Receiver", chance: 11 }, { name: "2X Forma Blueprint", chance: 25.33 }] };
  const r = await respondePregunta("contenido", { k: "reliquia", n: "Axi A24" });
  assert.deepEqual(r.bloques[0].filas.map((f) => f.img).sort(), ["assets/relic_contents/boar_prime.webp", "assets/relic_contents/forma.webp"]);
});

test("un recurso trae nodos y ayudas, y no ofrece saqueo si no sale de enemigos", async () => {
  await preparaPreguntas();
  const filas = async (n) => (await respondePregunta("donde", { k: "recurso", n })).bloques.flatMap((b) => b.filas.map((f) => f.n)).join("\n");
  const celula = await filas("Orokin Cell");
  assert.match(celula, /Gabii \(Ceres\), Supervivencia, Infestados, nivel \d/);
  assert.match(celula, /Chesa/);
  const argon = await filas("Argon Crystal");
  assert.match(argon, /\(Vac/);
  assert.doesNotMatch(argon, /Nekros|Khora/);
});

test("los recursos para algo suman los de sus piezas", async () => {
  state.setsDatabase = { "Rhino Prime": ["Rhino Prime Blueprint", "Rhino Prime Chassis Blueprint"] };
  await preparaPreguntas();
  const r = await respondePregunta("recursos", { k: "set", n: "Rhino Prime" });
  const celula = r.bloques[0].filas.find((f) => f.img === "assets/relic_contents/orokin_cell.webp");
  assert.equal(celula.v, "3");
  assert.equal((await respondePregunta("recursos", { k: "arma", n: "Kuva Bramma" })).sinDato, true);
});

test("un tema enlaza con los suyos y sigue el idioma de la app", async () => {
  const o = { k: "tema", n: "lich" };
  assert.deepEqual(preguntasDe(o), ["lich", "progenitor", "murmullos", "requiem", "final"]);
  assert.match(JSON.stringify(await respondePregunta("lich", o)), /Cassini \(Saturno\)/);
  state.currentLang = "en";
  assert.match(JSON.stringify(await respondePregunta("lich", o)), /Cassini \(Saturn\)/);
  state.currentLang = "es";
});

test("respondePregunta reconoce que no tiene el dato", async () => {
  const motor = await preparaPreguntas();
  const { tipo, objs } = motor.entiende("cómo consigo mausolon");
  const r = await respondePregunta(tipo, objs[0]);
  assert.equal(r.sinDato, true);
  assert.deepEqual(r.bloques.flatMap((b) => b.filas), []);
});
