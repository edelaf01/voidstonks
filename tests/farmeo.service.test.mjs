import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const leeJson = (nombre) => JSON.parse(fs.readFileSync(new URL(`../deploy/assets/json/${nombre}`, import.meta.url), "utf8"));
const farmeo = leeJson("farmeo.json");
const { recursos } = leeJson("fuentes_objetos.json");
let hayRed = false;
globalThis.fetch = async () => (hayRed ? { ok: true, status: 200, json: async () => farmeo } : { ok: false, status: 503, json: async () => null });

const { farmeoDeRecurso, recursosPara } = await import("../deploy/js/services/farmeo.service.js");
const { AYUDAS, NODOS_DE } = await import("../deploy/js/utils/preguntas/farmeo_datos.js");
const { FARMEO_TEXTS } = await import("../deploy/js/assets/farmeo_texts.js");
const imagen = () => "";

test("si el fichero no carga lo dice, y al volver a pedirlo funciona", async () => {
  assert.deepEqual((await farmeoDeRecurso("Plastids", recursos, "es", imagen)).lineas, [FARMEO_TEXTS.es.sinNodos]);
  assert.equal((await recursosPara("Rhino", recursos, "es", imagen)).sinDato, true);
  hayRed = true;
  assert.ok((await farmeoDeRecurso("Plastids", recursos, "es", imagen)).bloques[0].filas.length > 0);
});

test("todo nodo citado existe y es de un planeta donde sale el recurso", () => {
  const planetaDe = new Map(Object.entries(farmeo.planetas).flatMap(([planeta, lista]) => lista.map(([n]) => [n, planeta])));
  for (const [recurso, nodos] of Object.entries(NODOS_DE)) {
    for (const nodo of nodos) assert.ok(recursos[recurso].en.includes(planetaDe.get(nodo)), `${recurso}: ${nodo}`);
  }
});

test("cada ayuda tiene su texto en los dos idiomas", () => {
  for (const [clave] of AYUDAS.flatMap((a) => a.filas)) {
    assert.ok(FARMEO_TEXTS.es.ayudas[clave] && FARMEO_TEXTS.en.ayudas[clave], clave);
  }
});

test("un objeto sin receta no se inventa los recursos", async () => {
  assert.deepEqual(await recursosPara("No Existe", recursos, "en", imagen), { lineas: [FARMEO_TEXTS.en.sinReceta], sinDato: true });
});
