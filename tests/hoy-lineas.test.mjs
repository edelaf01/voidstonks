import { test } from "node:test";
import assert from "node:assert/strict";
import { DISMISS_PREFIX, recorta, limpiaDescartesAntiguos } from "../deploy/js/utils/hoy_lineas.js";
import { state } from "../deploy/js/state.js";
import { hoyBodyHtml } from "../deploy/js/ui.components/ui_hoy.js";

test("recorta ordena las líneas por prioridad descendente", () => {
  const lineas = [
    { id: "baja", prioridad: 20 },
    { id: "alta", prioridad: 90 },
    { id: "media", prioridad: 50 },
  ];
  assert.deepEqual(recorta(lineas).map((l) => l.id), ["alta", "media", "baja"]);
});

test("recorta deja como mucho tres líneas", () => {
  const lineas = [
    { id: "a", prioridad: 10 },
    { id: "b", prioridad: 40 },
    { id: "c", prioridad: 30 },
    { id: "d", prioridad: 20 },
  ];
  assert.deepEqual(recorta(lineas).map((l) => l.id), ["b", "c", "d"]);
});

test("recorta quita los descartados y deja entrar la siguiente línea", () => {
  const lineas = [
    { id: "a", prioridad: 90 },
    { id: "b", prioridad: 80 },
    { id: "c", prioridad: 70 },
    { id: "d", prioridad: 60 },
  ];
  const ocultos = new Set(["b"]);
  assert.deepEqual(recorta(lineas, ocultos).map((l) => l.id), ["a", "c", "d"]);
});

test("limpiaDescartesAntiguos borra claves de días anteriores y conserva la de hoy y las ajenas", () => {
  const datos = {
    [`${DISMISS_PREFIX}2026-04-10`]: '["a"]',
    [`${DISMISS_PREFIX}2026-04-11`]: '["b"]',
    [`${DISMISS_PREFIX}2026-04-12`]: '["c"]',
    otra_clave: "1",
  };
  const storage = {
    get length() { return Object.keys(datos).length; },
    key: (i) => Object.keys(datos)[i] ?? null,
    removeItem: (k) => { delete datos[k]; },
  };

  const borradas = limpiaDescartesAntiguos(storage, `${DISMISS_PREFIX}2026-04-12`);
  assert.equal(borradas, 2);
  assert.deepEqual(Object.keys(datos).sort(), ["otra_clave", `${DISMISS_PREFIX}2026-04-12`]);
});

const enMin = (m) => new Date(Date.now() + m * 60000).toISOString();

test("sin inventario muestra secciones sin datos propios y un único aviso de importar", () => {
  state.currentLang = "es";
  state.primeInventory = {};
  const { html } = hoyBodyHtml({
    sets: [
      { nombre: "Wisp Prime", slug: "wisp_prime_set", estado: "vender", propio: true, precio: 95, p7: 80, confianza: "alta" },
      { nombre: "Gara Prime", slug: "gara_prime_set", estado: "comprar", propio: false, precio: 55, pct: 24, confianza: "alta" },
    ],
    urgentes: [{ name: "Wisp Prime Set", motivo: "resurgenciaProxima", precio: 95, p7: 80 }],
    cercanos: [{ set: "Octavia Prime", p: { tengo: 3, total: 4, sets: 0, piezas: [] }, faltan: 1, precio: 70, reliquia: "" }],
    arby: { node: "Xini <Eris>", type: "Interception", tier: "S", expiry: enMin(40) },
    fisuras: [{ tier: "Lith", type: "Capture", node: "Hepit (Void)", expiry: enMin(25), isSP: false, isStorm: false }],
    traders: { baro: { activo: true, fin: enMin(120) }, varzia: { activo: false, fin: null } },
    vault: [{ slug: "mesa_prime_set", nombre: "Mesa Prime Set", tipo: "resurgence_proxima", d: enMin(1440), precio: 110, propio: false }],
    alarmas: [],
    tieneReglas: false,
    loaded: true,
  });

  assert.ok(html.includes("hoy-block--market"));
  assert.ok(html.includes("hoy-block--farm"));
  assert.ok(html.includes("hoy-block--limited"));
  assert.ok(html.includes("Comprar Gara Prime"));
  assert.ok(html.includes("Arbitración: Intercepción"));
  assert.ok(html.includes("Xini &lt;Eris&gt;"));
  assert.ok(!html.includes("Xini <Eris>"));
  assert.ok(html.includes("Lith Captura"));
  assert.ok(html.includes("Baro Ki&#39;Teer"));
  assert.ok(html.includes("Mesa Prime"));
  assert.ok(!html.includes("Vender Wisp Prime"));
  assert.ok(!html.includes("Octavia Prime"));
  assert.ok(!html.includes("Vende antes de que vuelva"));
  assert.equal((html.match(/hoy-inv-hint/g) || []).length, 1);
  assert.equal((html.match(/data-act="import"/g) || []).length, 1);
});

test("sin inventario y sin señales de compra no queda sección de mercado vacía", () => {
  state.currentLang = "es";
  state.primeInventory = {};
  const { html } = hoyBodyHtml({
    sets: [],
    urgentes: [],
    cercanos: [],
    arby: { node: "Sechura (Pluto)", type: "Defense", tier: "B", expiry: enMin(30) },
    fisuras: [{ tier: "Meso", type: "Extermination", node: "Oxomoco (Void)", expiry: enMin(20), isSP: false, isStorm: false }],
    traders: { baro: { activo: false, fin: null }, varzia: { activo: true, fin: enMin(240) } },
    vault: [],
    alarmas: [],
    tieneReglas: false,
    loaded: true,
  });

  assert.ok(!html.includes("hoy-block--market"));
  assert.ok(html.includes("hoy-block--farm"));
  assert.ok(html.includes("hoy-block--limited"));
  assert.equal((html.match(/hoy-inv-hint/g) || []).length, 1);
});

test("con inventario no sale el aviso de importar y mantiene las acciones propias", () => {
  state.currentLang = "es";
  state.primeInventory = { "Wisp Prime Blueprint": 1 };
  const { html } = hoyBodyHtml({
    sets: [{ nombre: "Wisp Prime", slug: "wisp_prime_set", estado: "vender", propio: true, precio: 95, p7: 80, confianza: "alta" }],
    urgentes: [],
    cercanos: [{ set: "Octavia Prime", p: { tengo: 3, total: 4, sets: 0, piezas: [] }, faltan: 1, precio: 70, reliquia: "" }],
    arby: { node: "Xini (Eris)", type: "Interception", tier: "S", expiry: enMin(40) },
    fisuras: [{ tier: "Lith", type: "Capture", node: "Hepit (Void)", expiry: enMin(25), isSP: false, isStorm: false }],
    traders: null,
    vault: [{ slug: "mesa_prime_set", nombre: "Mesa Prime Set", tipo: "resurgence_proxima", d: enMin(1440), precio: 110, propio: true }],
    alarmas: [],
    tieneReglas: false,
    loaded: true,
  });

  assert.ok(!html.includes("hoy-inv-hint"));
  assert.ok(!html.includes('data-act="import"'));
  assert.ok(html.includes("Vender Wisp Prime"));
  assert.ok(html.includes("Octavia Prime"));
  assert.ok(html.includes("Vende antes de que vuelva"));
  assert.ok(!html.includes("hoy-row--arby"));
  assert.ok(!html.includes("hoy-row--fissure"));
  state.primeInventory = {};
});
