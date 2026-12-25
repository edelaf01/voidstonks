import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const TIENDA = { vendors: [{ key: "glast", end: Date.now() + 86400000, weapons: [{ name: "Tenet Exec", bonus: { element: "heat", percent: 43.2 } }] }] };
let hayRed = true;
const INVASIONES = [{ node: "Pallas (Ceres)", attackerItems: [{ name: "Snipetron Vandal Receiver" }], defenderItems: [{ name: "Sheev Blueprint" }] }];
let pedidas = 0;
globalThis.fetch = async (url) => {
  const deInvasiones = /type=invasions/.test(String(url));
  if (deInvasiones) pedidas++;
  const ok = hayRed && (deInvasiones || /lich/i.test(String(url)));
  return { ok, status: ok ? 200 : 404, headers: new Headers(), json: async () => (ok ? (deInvasiones ? INVASIONES : TIENDA) : null), text: async () => "" };
};

const { state } = await import("../deploy/js/state.js");
const { ADVERSARIOS_TEXTS } = await import("../deploy/js/assets/adversarios_texts.js");
const { ORIGENES, PROGENITORES, RELACIONADOS } = await import("../deploy/js/utils/preguntas/adversarios_datos.js");
const { fetchInvasions } = await import("../deploy/js/services/farms/fissures.service.js");
const { respondeFamilia, respondeOrigen, respondeTema, temasDe, tieneOrigen, vaATienda } = await import("../deploy/js/services/adversarios.service.js");
const { normales } = JSON.parse(fs.readFileSync(new URL("../deploy/assets/json/fuentes_objetos.json", import.meta.url)));

state.currentLang = "es";
const arma = (n) => ({ n, k: "arma" });

test("cada arma y warframe citados existen, y cada fuente y tema tiene texto en los dos idiomas", () => {
  for (const n of Object.keys(ORIGENES)) assert.equal(normales[n]?.k, "arma", n);
  for (const n of Object.values(PROGENITORES).flat()) assert.equal(normales[n]?.k, "warframe", n);
  for (const t of Object.values(ADVERSARIOS_TEXTS)) {
    for (const [f] of Object.values(ORIGENES).flat()) assert.ok(t.fuentes[f], f);
    for (const id of Object.keys(RELACIONADOS)) assert.ok(t.temas[id].titulo && t.temas[id].lineas.length, id);
  }
});

test("un arma de Lich dice su origen y enlaza con sus temas, y una desconocida no se inventa", async () => {
  const r = await respondeOrigen(arma("Kuva Bramma"), "es", null);
  assert.match(r.bloques[0].filas[0].n, /Lich de Kuva/);
  assert.deepEqual(temasDe(arma("Kuva Bramma")), ["lich", "progenitor", "valencia"]);
  assert.equal(tieneOrigen(arma("Kuva Inventada")), false);
  assert.deepEqual([vaATienda(arma("Kuva Bramma")), vaATienda(arma("Tenet Exec"))], [false, true]);
});

test("Baro da el precio y avisa solo si la trae en esta visita", async () => {
  const baro = { inventory: [{ item: "Prisma Gorgon" }] };
  const r = await respondeOrigen(arma("Prisma Gorgon"), "es", baro);
  assert.match(r.bloques[0].filas[0].v, /600 ducados/);
  assert.equal(r.lineas.length, 1);
  assert.equal((await respondeOrigen(arma("Prisma Skana"), "es", baro)).lineas.length, 0);
});

test("las familias separan lo que se farmea siempre de lo que depende del momento", () => {
  const [siempre, aRatos] = respondeFamilia("wraith", "es", null).bloques;
  assert.ok(siempre.filas.some((f) => /^Furax: .*Cetus/.test(f.n)));
  assert.ok(aRatos.filas.some((f) => /^Furax: .*Dog Days/.test(f.n)) && aRatos.filas.some((f) => /^Ignis: .*Star Days/.test(f.n)));
  const conBaro = respondeFamilia("vandal", "es", { inventory: [{ item: "Prova Vandal" }] });
  assert.deepEqual(conBaro.bloques[0].filas, [{ n: "Prova Vandal" }]);
});

test("avisa de la invasión con la pieza solo si la app ya la tiene cargada, sin pedirla", async () => {
  assert.equal((await respondeOrigen(arma("Snipetron Vandal"), "es", null)).bloques.length, 1);
  assert.equal(respondeFamilia("invasiones", "es", null).bloques.length, 1);
  assert.equal(pedidas, 0);
  await fetchInvasions();
  const esperado = [{ n: "Pallas (Ceres)", v: "Snipetron Vandal Receiver" }];
  assert.deepEqual((await respondeOrigen(arma("Snipetron Vandal"), "es", null)).bloques[0].filas, esperado);
  for (const tema of ["vandal", "invasiones"]) assert.deepEqual(respondeFamilia(tema, "es", null).bloques[0].filas, esperado);
  assert.ok(respondeFamilia("wraith", "es", null).bloques.every((b) => b.titulo !== ADVERSARIOS_TEXTS.es.enInvasion));
  assert.equal(pedidas, 1);
});

test("la tienda dice el bonus de ahora, y sin red queda solo el origen", async () => {
  const ahora = (await respondeOrigen(arma("Tenet Exec"), "es", null)).bloques[1];
  assert.equal(ahora.filas[0].v, "Calor 43,2 %");
  assert.match((await respondeOrigen(arma("Tenet Livia"), "es", null)).bloques[1].filas[0].n, /no está a la venta/);
  hayRed = false;
  assert.equal((await respondeOrigen(arma("Coda Hema"), "es", null)).bloques.length, 1);
});

test("los progenitores salen por elemento", () => {
  const { bloques } = respondeTema("progenitor", "en");
  assert.match(bloques[0].filas.find((f) => f.v === "Toxin").n, /Saryn/);
});
