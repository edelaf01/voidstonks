import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RIVEN_TOOLTIPS, getRivenMetricName, rotuloBanda } from "../deploy/js/utils/rivens/riven_tooltips.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SRC = fs.readFileSync(
  path.resolve(__dirname, "../deploy/js/ui.components/rivens/ui_riven_meta_stats.js"), "utf8");

const entradas = Object.keys(RIVEN_TOOLTIPS);
const cadenas = entradas.flatMap((k) => [
  { lang: "es", texto: RIVEN_TOOLTIPS[k].es ?? "" },
  { lang: "en", texto: RIVEN_TOOLTIPS[k].en ?? "" },
].filter((c) => RIVEN_TOOLTIPS[k][c.lang] !== undefined));

test("cada métrica tiene texto en español y en inglés", () => {
  assert.ok(entradas.length >= 8, `se esperaban >=8 métricas; hay ${entradas.length}`);
  const es = cadenas.filter(c => c.lang === "es").length;
  const en = cadenas.filter(c => c.lang === "en").length;
  assert.equal(es, entradas.length, `faltan textos es: ${es} para ${entradas.length} métricas`);
  assert.equal(en, entradas.length, `faltan textos en: ${en} para ${entradas.length} métricas`);
});

test("ningún tooltip lleva etiquetas HTML (se pintan con innerText)", () => {
  const malos = cadenas.filter(c => /<\/?[a-z][^>]*>/i.test(c.texto))
    .map(c => `${c.lang}: ${c.texto.slice(0, 60)}`);
  assert.deepEqual(malos, [],
    `data-tooltip usa innerText: el HTML se vería literal. Ofensores: ${malos.join(" | ")}`);
});

test("ningún tooltip está vacío ni empieza por espacio", () => {
  const malos = cadenas.filter(c => !c.texto.trim() || c.texto !== c.texto.trim())
    .map(c => `${c.lang}: [${c.texto.slice(0, 40)}]`);
  assert.deepEqual(malos, [], `tooltips con espacios sobrantes o vacíos: ${malos.join(" | ")}`);
});

test("los tooltips explican, pero no son un ensayo", () => {
  const cortos = cadenas.filter(c => c.texto.length < 40).map(c => c.texto);
  assert.deepEqual(cortos, [], `demasiado cortos para explicar nada: ${cortos.join(" | ")}`);
  const largos = cadenas.filter(c => c.texto.length > 400).map(c => c.texto.slice(0, 50));
  assert.deepEqual(largos, [], `demasiado largos para un tooltip: ${largos.join(" | ")}`);
});

test("las etiquetas de las métricas de precio distinguen venta real de precio pedido", () => {
  // confusing what is asked with what is paid is costly (asks measure ~13x above DE sales)
  assert.match(SRC, /"Venta real · sin ciclar"/,
    "la fila de official_median debe decir que es VENTA REAL y SIN CICLAR");
  assert.match(SRC, /"Piden en WFM"/,
    "la fila de wfm_avg debe decir que es lo que PIDEN, no un precio de mercado");
  assert.ok(!/\$\{meta\.wfm_market_sample\} trades/.test(SRC),
    "wfm_market_sample son ofertas activas, no trades cerrados");
});

test("cada métrica tiene un solo nombre por idioma, y el suyo tiene explicación", () => {
  assert.equal(getRivenMetricName("liquidity", true), "Rapidez de venta");
  assert.equal(getRivenMetricName("liquidity", false), "Sale speed");
  assert.equal(getRivenMetricName("reroll", true), "Extra por rerollear");
  assert.equal(getRivenMetricName("potentialWeb", true), "Potencial en WFM");
  assert.equal(getRivenMetricName("nope", true), "");
  for (const clave of ["trend", "liquidity", "reroll", "potentialReal", "potentialWeb"]) {
    assert.ok(RIVEN_TOOLTIPS[clave], `la métrica ${clave} tiene nombre pero no tooltip`);
  }
});

test("rotuloBanda devuelve los rótulos correctos según fuente e idioma", () => {
  assert.deepEqual(rotuloBanda("de10", true), {
    corto: "DE 10 sem",
    largo: "Nivel de DE en 10 semanas, ajustado a lo que se pide en WFM"
  });
  assert.deepEqual(rotuloBanda("de10", false), {
    corto: "DE 10 wk",
    largo: "DE 10-week level, adjusted to WFM asking prices"
  });
  assert.deepEqual(rotuloBanda("curva", true), {
    corto: "Estimación",
    largo: "Estimación aproximada por la curva de DE del arma"
  });
  assert.deepEqual(rotuloBanda("curva", false), {
    corto: "Estimate",
    largo: "Rough estimate from the weapon's DE curve"
  });
  assert.deepEqual(rotuloBanda("modelo", true), {
    corto: "IA + DE",
    largo: "Según la IA, escalada a lo vendido en DE"
  });
  assert.deepEqual(rotuloBanda("modelo", false), {
    corto: "AI + DE",
    largo: "Per the AI, scaled to DE sales"
  });
  assert.deepEqual(rotuloBanda("ml", true), {
    corto: "Estimación",
    largo: "Estimación aproximada por la curva de DE del arma"
  });
  assert.deepEqual(rotuloBanda(null, false), {
    corto: "Estimate",
    largo: "Rough estimate from the weapon's DE curve"
  });
});
