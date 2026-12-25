import { test } from "node:test";
import assert from "node:assert/strict";
import { agrupaFuentes, esCompra, lugarDeFuente, lugarDeTexto, repetidorVisible } from "../deploy/js/utils/preguntas/lugares.js";
import { PREGUNTAS_TEXTS } from "../deploy/js/assets/preguntas_texts.js";

const { es, en } = PREGUNTAS_TEXTS;

test("los textos de preguntas tienen las mismas claves en los dos idiomas", () => {
  const claves = (o, base = "") => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? claves(v, `${base}${k}.`) : [`${base}${k}`])).sort();
  assert.deepEqual(claves(es), claves(en));
});

test("agrupaFuentes junta las rotaciones del mismo sitio y ordena por probabilidad", () => {
  const base = { type: "mission", location: "Hepit (Void)", mission: "Capture", chance: 5 };
  const grupos = agrupaFuentes([{ ...base, rotation: "A" }, { ...base, rotation: "B" }, { ...base, location: "Ukko (Void)", chance: 9 }]);
  assert.deepEqual(grupos.map((g) => [g.location, g.rotaciones]), [["Ukko (Void)", []], ["Hepit (Void)", ["A", "B"]]]);
  assert.match(lugarDeFuente(grupos[1], en, "en"), /^Hepit \(Void\), Capture, rotations A and B$/);
});

test("lugarDeTexto separa nodo, planeta, modo y rotación", () => {
  assert.equal(lugarDeTexto("Venus/Fossa (Assassination)", en, "en"), "Fossa (Venus), Assassination");
  assert.match(lugarDeTexto("Venus/Tessera (Defense), Rotation C", es, "es"), /^Tessera \(Venus\), .+, rotación C$/);
});

test("esCompra distingue un vendedor de una misión", () => {
  assert.equal(esCompra("Cephalon Simaris, Neutral", 100), true);
  assert.equal(esCompra("Venus/Fossa (Assassination)", 100), false);
  assert.equal(esCompra("Cephalon Simaris, Neutral", 5), false);
});

test("repetidorVisible traduce el repetidor", () => {
  assert.match(repetidorVisible("Larunda Relay (Mercury)", es, "es"), /^Repetidor Larunda \(Mercurio\)$/);
});
