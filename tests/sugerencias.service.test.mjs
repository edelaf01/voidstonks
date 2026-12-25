import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

globalThis.fetch = async (url) => {
  const ruta = String(url).split("?")[0];
  if (!ruta.startsWith("assets/")) return { ok: false, status: 404, json: async () => null, text: async () => "" };
  const texto = fs.readFileSync(new URL(`../deploy/${ruta}`, import.meta.url), "utf8");
  return { ok: true, status: 200, json: async () => JSON.parse(texto), text: async () => texto };
};

const { state } = await import("../deploy/js/state.js");
const { preparaPreguntas, respondePregunta, tituloPregunta } = await import("../deploy/js/services/preguntas.service.js");
const { esTema } = await import("../deploy/js/services/adversarios.service.js");
const { sugiere } = await import("../deploy/js/services/sugerencias.service.js");

state.currentLang = "es";
state.allRelicNames = ["Axi A24"];
state.relicStatusDB = { "Axi A24": "active" };
state.relicsDatabase = { "Axi A24": [{ name: "Glaive Prime Blade", chance: 11 }, { name: "Glaive Prime Blueprint", chance: 25.33 }] };
state.itemsDatabase = { "Glaive Prime Blade": [{ relic: "Axi A24", chance: 11 }], "Glaive Prime Blueprint": [{ relic: "Axi A24", chance: 25.33 }] };
state.setsDatabase = { "Glaive Prime": ["Glaive Prime Blade", "Glaive Prime Blueprint"] };
state.relicSourcesDatabase = { "Axi A24": [{ type: "mission", location: "Hepit (Void)", mission: "Capture", rotation: "A", chance: 7.5 }] };
const motor = await preparaPreguntas();

const titulos = (texto) => sugiere(motor, texto).preguntas.map(({ q, o }) => tituloPregunta(q, o));

test("sugiere desde la segunda letra, como mucho seis y sin repetir", () => {
  assert.deepEqual(sugiere(motor, "g"), { preguntas: [], montadas: [] });
  for (const texto of ["gl", "glaive", "neuro", "quiero farmear plas"]) {
    const salen = titulos(texto);
    assert.ok(salen.length > 0 && salen.length <= 6, texto);
    assert.equal(new Set(salen).size, salen.length, texto);
  }
});

test("tolera tildes y erratas, y sigue el idioma de la app", () => {
  assert.ok(titulos("glaibe prime").some((x) => /Glaive Prime/.test(x)));
  assert.deepEqual(titulos("dónde sale glaive prime"), titulos("donde sale glaive prime"));
  state.currentLang = "en";
  assert.ok(titulos("glaive prime").every((x) => !/[¿áéíóú]/.test(x)));
  state.currentLang = "es";
});

test("una pregunta a medias ofrece cómo seguirla", () => {
  assert.ok(sugiere(motor, "quiero far").montadas.some((m) => m.texto === "Quiero farmear "));
  assert.ok(titulos("quiero farmear").length > 0);
});

test("toda pregunta sugerida tiene respuesta y se entiende al completarla", async () => {
  for (const texto of ["gl", "glaive", "axi a", "neuro", "plastid", "rhino", "fisuras", "quiero farmear", "baro", "saryn", "lich", "tenet", "murm", "kuva br", "wraith", "vandal", "invasiones"]) {
    for (const { q, o } of sugiere(motor, texto).preguntas) {
      const titulo = tituloPregunta(q, o);
      const r = await respondePregunta(q, o);
      assert.ok(!r.sinDato && (r.lineas.length || r.bloques.length), titulo);
      assert.ok(sugiere(motor, titulo).preguntas.some((x) => x.q === q && (esTema(q) || x.o.n === o.n)), titulo);
    }
  }
});
