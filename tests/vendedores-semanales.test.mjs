import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { optionalSource } from "./_helpers/optional-source.mjs";
import { iconoItem } from "../deploy/js/utils/iconos_items.js";
import { mergeWeeklyVendorsData, normalizeWorkerVendorItem } from "../deploy/js/utils/farms/weekly_vendors_merge.js";
import { parseNatahgasaWiki } from "../scripts/vendedores_semanales.mjs";

const { src: workerCodeSrc, missing: sinWorker, test: workerTest } = optionalSource(
  new URL("../workers/api/worker.js", import.meta.url),
);

function workerWeeklyInternals() {
  const head = workerCodeSrc.slice(0, workerCodeSrc.search(/^export default\b/m));
  assert.ok(!/^export /m.test(head), "el worker no puede tener exports con nombre: no arranca");
  return new Function(`${head}\nreturn { WeeklyVendorsSubidos };`)();
}

const { WeeklyVendorsSubidos } = sinWorker ? {} : workerWeeklyInternals();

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
  let peticionesStatic = 0;
  globalThis.fetch = async (url) => {
    if (String(url).includes("vendedores_semanales.json")) return respuestas[peticionesStatic++];
    return { ok: false };
  };
  assert.equal(await cargaVendedores(), null);
  const datos = await cargaVendedores();
  assert.deepEqual(datos, { vendedores: [] });
  assert.equal(await cargaVendedores(), datos);
  assert.equal(peticionesStatic, 2);
});

test("el objeto exacto avanza cada semana por el ciclo", () => {
  assert.deepEqual(stockDeLaSemana(vendedor, LUNES), {
    exacto: ["a"],
    fijos: ["fijo"],
    posible: ["quiza"],
    sinConfirmar: false,
    confirmado: false,
    pendienteSemana: false,
  });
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
  assert.deepEqual(stockDeLaSemana(null, LUNES), {
    exacto: [],
    fijos: [],
    posible: [],
    sinConfirmar: false,
    confirmado: false,
    pendienteSemana: false,
  });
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

test("mergeWeeklyVendorsData y normalizeWorkerVendorItem aplican rotación confirmada o marcan pendiente", () => {
  const staticData = {
    vendedores: [
      {
        id: "natahgasa",
        provisional: true,
        fijos: [{ uniqueName: "/Lotus/Types/Items/MiscItems/Kuva", nombre: { en: "Kuva", es: "Kuva" } }],
        posible: [{ uniqueName: "/Lotus/Types/Items/MiscItems/FormaAura", nombre: { en: "Omni Forma", es: "Forma Omni" } }],
      },
      {
        id: "acrithis",
        fijos: [],
        posible: [{ uniqueName: "/Lotus/Types/Items/MiscItems/Kuva", nombre: { en: "Kuva", es: "Kuva" } }],
      },
    ],
  };

  assert.equal(mergeWeeklyVendorsData(staticData, null), staticData);

  const catalog = new Map([["/Lotus/Types/Items/MiscItems/FormaAura", staticData.vendedores[0].posible[0]]]);
  const normalized = normalizeWorkerVendorItem(
    {
      uniqueName: "/Lotus/Types/Items/MiscItems/FormaAura",
      name: { en: "Omni Forma" },
      limit: 1,
      costs: [
        { resource: { en: "Chips", es: "Fichas" }, amount: 10 },
        { resource: { en: "Amniotika", es: "Amniotika" }, amount: 5 },
      ],
    },
    catalog,
  );
  assert.equal(normalized.nombre.es, "Forma Omni");
  assert.equal(normalized.limiteSemanal, 1);
  assert.equal(normalized.costs.length, 2);

  const merged = mergeWeeklyVendorsData(staticData, {
    vendors: {
      natahgasa: {
        weekStartUtc: "2026-12-28",
        capturedAtUtc: "2026-12-28T01:00:00.000Z",
        stale: false,
        items: [{ uniqueName: "/Lotus/Types/Items/MiscItems/FormaAura", name: { en: "Omni Forma" }, limit: 1 }],
      },
      acrithis: {
        weekStartUtc: "2026-12-21",
        stale: true,
        items: [],
      },
    },
  });

  const nata = merged.vendedores[0];
  assert.equal(nata.provisional, false);
  assert.equal(nata.confirmado, true);
  assert.deepEqual(stockDeLaSemana(nata, Date.UTC(2026, 11, 28, 12)), {
    exacto: nata.rotacionConfirmada,
    fijos: nata.fijos,
    posible: [],
    sinConfirmar: false,
    confirmado: true,
    pendienteSemana: false,
  });
  assert.equal(stockDeLaSemana(nata, Date.UTC(2027, 0, 4, 0)).confirmado, false);
  assert.equal(stockDeLaSemana(merged.vendedores[1], Date.UTC(2026, 11, 28, 12)).pendienteSemana, true);
});

workerTest("WeeklyVendorsSubidos ancla al lunes UTC, valida costes multimaterial y marca stale al cambiar de semana", () => {
  const mon = Date.UTC(2026, 11, 28, 0, 0, 0);
  const win = WeeklyVendorsSubidos.weekWindow(Date.UTC(2026, 11, 30, 15, 22, 0));
  assert.equal(win.weekStartUtc, "2026-12-28");
  assert.equal(win.expiresAtUtc, "2027-01-04T00:00:00.000Z");
  assert.equal(WeeklyVendorsSubidos.isMondayIso("2026-12-28"), true);
  assert.equal(WeeklyVendorsSubidos.isMondayIso("2026-12-29"), false);

  assert.equal(WeeklyVendorsSubidos.sanitizePayload({ vendor: "baro", items: [] }, mon).ok, false);
  assert.equal(WeeklyVendorsSubidos.sanitizePayload({ vendor: "natahgasa", weekStartUtc: "2026-12-29", items: [{ uniqueName: "x", name: "X" }] }, mon).ok, false);
  assert.equal(WeeklyVendorsSubidos.sanitizePayload({ vendor: "natahgasa", items: [] }, mon).ok, false);

  const ok = WeeklyVendorsSubidos.sanitizePayload({
    vendor: "natahgasa",
    weekStartUtc: "2026-12-28",
    source: "ocr",
    items: [
      {
        uniqueName: "/Lotus/Types/Items/MiscItems/FormaAura",
        name: { en: "Omni Forma", es: "Forma Omni" },
        limit: 1,
        costs: [
          { resource: { en: "Chips" }, amount: 10 },
          { resource: "Amniotika", amount: 5 },
        ],
      },
    ],
  }, mon);
  assert.equal(ok.ok, true);
  assert.equal(ok.value.items[0].costs.length, 2);

  const latest = { natahgasa: { weekStartUtc: "2026-12-28", capturedAtUtc: "2026-12-28T01:00:00.000Z", source: "ocr", items: ok.value.items } };
  const fresh = WeeklyVendorsSubidos.formatResponse(latest, Date.UTC(2026, 11, 29, 10));
  assert.equal(fresh.vendors.natahgasa.stale, false);
  assert.equal(fresh.vendors.natahgasa.items.length, 1);
  assert.equal(fresh.vendors.acrithis.stale, true);

  const rolled = WeeklyVendorsSubidos.formatResponse(latest, Date.UTC(2027, 0, 4, 0, 10));
  assert.equal(rolled.vendors.natahgasa.stale, true);
  assert.deepEqual(rolled.vendors.natahgasa.items, []);
});
