import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { iconoItem } from "../deploy/js/utils/iconos_items.js";
import { parseNatahgasaWiki } from "../scripts/vendedores_semanales.mjs";

const guardado = new Map();
globalThis.localStorage = {
  getItem: (k) => guardado.get(k) ?? null,
  setItem: (k, v) => guardado.set(k, v),
  removeItem: (k) => guardado.delete(k),
};

const { cargaVendedores, leeVisitados, marcaVisitado, stockDeLaSemana } = await import("../deploy/js/services/farms/vendedores_semanales.service.js");

const LUNES = Date.UTC(2026, 11, 21);
const SEMANA = 7 * 86400000;
const vendedor = {
  id: "acrithis",
  fijos: ["fijo"],
  posible: ["quiza"],
  ciclo: ["a", "b"],
  ancla: { lunes: "2026-12-21", indice: 0, longitud: 2 },
};

beforeEach(() => guardado.clear());

test("la carga se reintenta si falla y se comparte cuando sale bien", async () => {
  const respuestas = [{ ok: false }, { ok: true, json: async () => ({ vendedores: [] }) }];
  let peticiones = 0;
  globalThis.fetch = async () => respuestas[peticiones++];
  assert.equal(await cargaVendedores(), null);
  const datos = await cargaVendedores();
  assert.deepEqual(datos, { vendedores: [] });
  assert.equal(await cargaVendedores(), datos);
  assert.equal(peticiones, 2);
});

test("el objeto exacto avanza cada semana por el ciclo", () => {
  assert.deepEqual(stockDeLaSemana(vendedor, LUNES), { exacto: ["a"], fijos: ["fijo"], posible: ["quiza"], sinConfirmar: false });
  assert.deepEqual(stockDeLaSemana(vendedor, LUNES + SEMANA).exacto, ["b"]);
});

test("con un aviso o un ciclo de otra longitud no se da nada por exacto", () => {
  const casos = [
    stockDeLaSemana(vendedor, LUNES, ["Acrithis: revisar"]),
    stockDeLaSemana({ ...vendedor, ciclo: ["a", "b", "c"] }, LUNES),
  ];
  for (const { exacto, sinConfirmar } of casos) {
    assert.deepEqual(exacto, []);
    assert.equal(sinConfirmar, true);
  }
});

test("sin vendedor el stock sale vacío", () => {
  assert.deepEqual(stockDeLaSemana(null, LUNES), { exacto: [], fijos: [], posible: [], sinConfirmar: false });
});

test("un visitado se marca, se desmarca y caduca al cambiar de semana", () => {
  marcaVisitado("acrithis", true, LUNES);
  marcaVisitado("natah", true, LUNES);
  marcaVisitado("natah", false, LUNES);
  assert.deepEqual(leeVisitados(LUNES + SEMANA - 1), { acrithis: true });
  assert.deepEqual(leeVisitados(LUNES + SEMANA), {});
});

test("un guardado ilegible se lee como vacío", () => {
  guardado.set("vs_farms_weekly_v1", "{");
  assert.deepEqual(leeVisitados(LUNES), {});
});

test("natahgasa tiene la semana 2026-12-28 con 7 objetos, nombres ES/EN e icono", () => {
  const data = JSON.parse(readFileSync(new URL("../deploy/assets/json/vendedores_semanales.json", import.meta.url), "utf8"));
  const natahgasa = data.vendedores.find((v) => v.id === "natahgasa");
  assert.ok(natahgasa);
  assert.equal(natahgasa.semanaVista, "2026-12-28");
  assert.equal(natahgasa.posible.length, 7);
  for (const item of natahgasa.posible) {
    assert.ok(item.uniqueName);
    assert.ok(item.nombre?.en);
    assert.ok(item.nombre?.es);
    assert.ok(iconoItem(item));
  }
  const creditBooster = natahgasa.posible.find((i) => i.uniqueName === "/Lotus/Types/Boosters/CreditBooster3DayStoreItem");
  assert.equal(creditBooster?.duracionDias, 3);
});

test("parseNatahgasaWiki distingue tauforjado de normal, deduplica y descarta entradas cortas o inválidas", () => {
  const extra = JSON.parse(readFileSync(new URL("../scripts/vendedores_semanales_extra.json", import.meta.url), "utf8"));
  const pool = extra.natahgasa.posible;
  const wikitext = [
    "{| class=\"wikitable\"",
    "|-",
    "| [[Veiled Riven Cipher]]",
    "| {{Item|Riven Splicer}}",
    "| Omni Forma",
    "| [[Tauforged Crimson Archon Shard]]",
    "| [[Tauforged Crimson Archon Shard|Crimson Tau]]",
    "| [[Crimson Archon Shard]]",
    "|}"
  ].join("\n");
  assert.deepEqual(parseNatahgasaWiki(wikitext, pool), [
    "/Lotus/Types/Items/MiscItems/RivenIdentifier",
    "/Lotus/Types/Items/MiscItems/RivenSplicer",
    "/Lotus/Types/Items/MiscItems/FormaAura",
    "/Lotus/Types/Gameplay/NarmerSorties/ArchonCrystalAmarMythic",
    "/Lotus/Types/Gameplay/NarmerSorties/ArchonCrystalAmar"
  ]);
  const soloTau = [
    "| [[Veiled Riven Cipher]]",
    "| {{Item|Riven Splicer}}",
    "| [[Omni Forma]]",
    "| [[Tauforged Crimson Archon Shard]]"
  ].join("\n");
  assert.deepEqual(parseNatahgasaWiki(soloTau, pool), [
    "/Lotus/Types/Items/MiscItems/RivenIdentifier",
    "/Lotus/Types/Items/MiscItems/RivenSplicer",
    "/Lotus/Types/Items/MiscItems/FormaAura",
    "/Lotus/Types/Gameplay/NarmerSorties/ArchonCrystalAmarMythic"
  ]);
  assert.equal(parseNatahgasaWiki("[[Veiled Riven Cipher]] [[Omni Forma]]", pool), null);
  assert.equal(parseNatahgasaWiki("", pool), null);
  assert.equal(parseNatahgasaWiki(null, pool), null);
  assert.equal(parseNatahgasaWiki(wikitext, null), null);
  assert.equal(parseNatahgasaWiki(wikitext, []), null);
});

test("parseNatahgasaWiki acepta alias sin duración, prioriza la sección actual y descarta tablas con todo el pool", () => {
  const extra = JSON.parse(readFileSync(new URL("../scripts/vendedores_semanales_extra.json", import.meta.url), "utf8"));
  const pool = extra.natahgasa.posible;
  const aliasWiki = [
    "| [[Veiled Riven Cipher]]",
    "| [[Credit Booster]]",
    "| [[Riven Splicer]]",
    "| [[Omni Forma]]"
  ].join("\n");
  assert.deepEqual(parseNatahgasaWiki(aliasWiki, pool), [
    "/Lotus/Types/Items/MiscItems/RivenIdentifier",
    "/Lotus/Types/Boosters/CreditBooster3DayStoreItem",
    "/Lotus/Types/Items/MiscItems/RivenSplicer",
    "/Lotus/Types/Items/MiscItems/FormaAura"
  ]);
  const fullPoolTable = [
    "{| class=\"wikitable\"",
    ...pool.map((item) => `| [[${item.nombre.en}]]`),
    "|}"
  ].join("\n");
  assert.equal(parseNatahgasaWiki(fullPoolTable, pool), null);
  const sectionedWiki = [
    "== Possible Offerings ==",
    fullPoolTable,
    "== Current Week ==",
    aliasWiki
  ].join("\n");
  assert.deepEqual(parseNatahgasaWiki(sectionedWiki, pool), [
    "/Lotus/Types/Items/MiscItems/RivenIdentifier",
    "/Lotus/Types/Boosters/CreditBooster3DayStoreItem",
    "/Lotus/Types/Items/MiscItems/RivenSplicer",
    "/Lotus/Types/Items/MiscItems/FormaAura"
  ]);
});
