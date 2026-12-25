import { test } from "node:test";
import assert from "node:assert/strict";

function nodo() {
  const fijo = { pintados: 0, childElementCount: 1, value: "", style: {}, dataset: {}, scrollTop: 0 };
  return new Proxy(fijo, {
    get(o, clave) {
      if (clave in o) return o[clave];
      if (clave === "querySelectorAll") return () => [];
      if (clave === "classList") return { add() {}, remove() {}, toggle() {}, contains: () => false };
      if (clave === "querySelector") return () => nodo();
      if (typeof clave === "symbol" || clave === "then") return undefined;
      return () => undefined;
    },
    set(o, clave, valor) {
      if (clave === "innerHTML") o.pintados += 1;
      o[clave] = valor;
      return true;
    },
  });
}

const guardado = new Map();
globalThis.localStorage = {
  getItem: (k) => guardado.get(k) ?? null,
  setItem: (k, v) => guardado.set(k, String(v)),
  removeItem: (k) => guardado.delete(k),
};
const panel = nodo();
const porId = { setResults: nodo(), setItemInput: nodo() };
porId.setItemInput.parentElement = nodo();
globalThis.document = {
  getElementById: (id) => porId[id] || null,
  querySelector: () => null,
  querySelectorAll: (s) => (s === ".farm-routes" ? [panel] : []),
  createElement: nodo,
  createTextNode: nodo,
  createDocumentFragment: nodo,
  addEventListener() {},
  dispatchEvent() {},
  documentElement: nodo(),
  body: nodo(),
};
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.history = { replaceState() {} };
globalThis.location = { hash: "", pathname: "/", search: "", hostname: "localhost" };
globalThis.requestAnimationFrame = () => 0;
let fisuras = [];
globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => fisuras, text: async () => JSON.stringify(fisuras) });

const { state } = await import("../deploy/js/state.js");
state.currentLang = "es";
state.setsDatabase = { "Boar Prime": ["Boar Prime Receiver"] };
state.itemsDatabase = { "Boar Prime Receiver": [] };
state.relicsDatabase = {};
state.relicSourcesDatabase = {};
state.primeInventory = {};
state.inventory = [];
globalThis.MEMORY_CACHE = new Map();

const { huellaDatos, mismaHuella } = await import("../deploy/js/utils/inventory/huella_datos.js");
const { renderFarmRoutes } = await import("../deploy/js/ui.components/farms/ui_farm_routes.js");
const { searchSet } = await import("../deploy/js/ui.components/inventory/ui_sets.js");
const { saveFarmRoutesPrefs, saveSetsBridgePrefs } = await import("../deploy/js/services/inventory/farm_routes.service.js");
const { addGoal, removeGoal } = await import("../deploy/js/services/farms/goals.service.js");

const comunes = {
  inventario: () => { state.inventory.push({ name: "Axi A1 Relic", count: 1 }); },
  piezas: () => { state.primeInventory["Boar Prime Receiver"] = 2; },
  precios: () => { globalThis.MEMORY_CACHE.set("boar_prime_receiver", "12"); },
  objetivos: () => { addGoal("Boar Prime"); },
  idioma: () => { state.currentLang = "en"; },
  refinamiento: () => { state.refinement = "Int"; },
  escuadra: () => { state.squadSize = 2; },
  bases: () => { state.itemsDatabase = { ...state.itemsDatabase }; },
};

async function repinta(nodoPintado, entra, cambia, que) {
  await entra();
  const antes = nodoPintado.pintados;
  await entra();
  assert.equal(nodoPintado.pintados, antes, `${que}: sin cambios no repinta`);
  await cambia();
  await entra();
  assert.equal(nodoPintado.pintados, antes + 1, `${que}: al cambiar repinta`);
}

test("la huella compara dato a dato e incluye lo que se le añade", () => {
  assert.ok(mismaHuella(huellaDatos("a"), huellaDatos("a")));
  assert.ok(!mismaHuella(huellaDatos("a"), huellaDatos("b")));
  assert.ok(!mismaHuella(null, huellaDatos()));
});

test("Reliquia solo se recalcula si cambia algo de lo que enseña", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setInterval", "setTimeout"], now: 1_800_000_000_000 });
  const cambios = {
    ...comunes,
    vista: () => saveFarmRoutesPrefs({ view: "routes" }),
    filtros: () => guardado.set("vs_farm_routes_filters_v2", JSON.stringify({ era: "Neo" })),
    minuto: () => t.mock.timers.setTime(Date.now() + 60_000),
    fisuras: async () => {
      const { fetchAllFissures } = await import("../deploy/js/services/farms/fissures.service.js");
      await fetchAllFissures(true);
    },
  };
  saveFarmRoutesPrefs({ view: "picks" });
  for (const [que, cambia] of Object.entries(cambios)) await repinta(panel, renderFarmRoutes, cambia, que);
});

test("Set no repite la búsqueda al entrar salvo que cambie algo", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setInterval", "setTimeout"], now: 1_800_000_000_000 });
  state.currentLang = "es";
  state.primeInventory = {};
  removeGoal("Boar Prime");
  globalThis.MEMORY_CACHE.clear();
  state.refinement = "Rad";
  state.squadSize = 4;
  const cambios = {
    ...comunes,
    consulta: () => { porId.setItemInput.value = "zzzz"; },
    filtros: () => saveSetsBridgePrefs({ expanded: true }),
    antiguedad: () => t.mock.timers.setTime(Date.now() + 120_000),
  };
  const entra = () => searchSet({ alEntrar: true });
  for (const [que, cambia] of Object.entries(cambios)) await repinta(porId.setResults, entra, cambia, que);
  const antes = porId.setResults.pintados;
  searchSet();
  assert.equal(porId.setResults.pintados, antes + 1);
});
