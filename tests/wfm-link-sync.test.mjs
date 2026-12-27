import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TEXTS, buscaClave } from "./_helpers/texts.mjs";
import { preparaVentaArcano } from "../deploy/js/ui.components/market/ui_orders_arcanos.js";

const sesion = new Map();
globalThis.sessionStorage = {
  getItem: (k) => (sesion.has(k) ? sesion.get(k) : null),
  setItem: (k, v) => sesion.set(k, String(v)),
  removeItem: (k) => sesion.delete(k),
};
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.atob ??= (s) => Buffer.from(s, "base64").toString("binary");

const llamadas = [];
let responder = async () => ({ ok: true, status: 200, json: async () => ({}) });
globalThis.fetch = async (url, init) => {
  llamadas.push({ url: String(url), init });
  return responder(String(url), init);
};

const { state } = await import("../deploy/js/state.js");
const link = await import("../deploy/js/services/market/wfm_link.service.js");

function jwtValido() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "HS256" })}.${b64({ exp: Math.floor((Date.now() + 3600_000) / 1000) })}.f`;
}

function conSesion() {
  sesion.clear();
  sesion.set("wfm_jwt", jwtValido());
  sesion.set("wfm_exp", String(Date.now() + 3600_000));
}

function inventario(sets) {
  state.setsDatabase = {};
  state.primeInventory = {};
  state.itemsDatabase = {};
  for (const [nombre, piezas] of Object.entries(sets)) {
    state.setsDatabase[nombre] = piezas.lista;
    for (const p of piezas.lista) state.primeInventory[p] = piezas.cantidad;
  }
}

const orden = (slug, extra = {}) => ({
  id: `o-${slug}`, type: "sell", itemSlug: slug, itemName: slug, ...extra,
});

test("lo vendible sale del inventario con su slug de warframe.market", () => {
  inventario({ "Mag Prime": { lista: ["Mag Prime Blueprint", "Mag Prime Chassis"], cantidad: 1 } });
  const vendible = link.collectSellable();
  assert.equal(vendible.length, 1);
  assert.equal(vendible[0].slug, "mag_prime_set");
  assert.equal(vendible[0].source, "primeSets");
});

test("un set incompleto no se ofrece para vender", () => {
  state.setsDatabase = { "Mag Prime": ["Mag Prime Blueprint", "Mag Prime Chassis"] };
  state.primeInventory = { "Mag Prime Blueprint": 1 };
  state.itemsDatabase = {};
  assert.deepEqual(link.collectSellable(), []);
});

test("el cruce separa lo que tienes sin publicar de lo que ya está en venta", async () => {
  conSesion();
  inventario({
    "Mag Prime": { lista: ["Mag Prime Blueprint"], cantidad: 1 },
    "Ash Prime": { lista: ["Ash Prime Blueprint"], cantidad: 1 },
  });

  const r = await link.syncInventory([orden("mag_prime_set")]);
  assert.equal(r.ok, true);
  assert.deepEqual(r.listed.map((i) => i.slug), ["mag_prime_set"]);
  assert.deepEqual(r.unlisted.map((i) => i.slug), ["ash_prime_set"]);
  assert.ok(r.listed[0].order, "lo publicado viene con su orden para poder editarla");
});

test("las órdenes de compra no cuentan como publicado", async () => {
  conSesion();
  inventario({ "Mag Prime": { lista: ["Mag Prime Blueprint"], cantidad: 1 } });

  const r = await link.syncInventory([orden("mag_prime_set", { type: "buy" })]);
  assert.deepEqual(r.unlisted.map((i) => i.slug), ["mag_prime_set"]);
  assert.deepEqual(r.listed, []);
});

// stale feeds order removal, so untracked categories (mods, arcanes) must never be marked stale
test("solo se marca obsoleto lo que alguna fuente reconoce como suyo", async () => {
  conSesion();
  inventario({
    "Mag Prime": { lista: ["Mag Prime Blueprint"], cantidad: 1 },
    "Ash Prime": { lista: ["Ash Prime Blueprint"], cantidad: 0 },
  });

  const r = await link.syncInventory([
    orden("mag_prime_set"),
    orden("ash_prime_set"),
    orden("serration"),
    orden("magus_elevate"),
  ]);

  assert.deepEqual(r.stale.map((s) => s.slug), ["ash_prime_set"],
    `marcó de más: ${r.stale.map((s) => s.slug).join()}`);
});

test("un set publicado con otra cantidad de la que tienes se ofrece ajustar, en los dos sentidos", async () => {
  conSesion();
  inventario({
    "Mag Prime": { lista: ["Mag Prime Blueprint"], cantidad: 3 },
    "Ash Prime": { lista: ["Ash Prime Blueprint"], cantidad: 1 },
    "Nova Prime": { lista: ["Nova Prime Blueprint"], cantidad: 2 },
  });

  const r = await link.syncInventory([
    orden("mag_prime_set", { quantity: 1 }),
    orden("ash_prime_set", { quantity: 4 }),
    orden("nova_prime_set", { quantity: 2 }),
  ]);
  assert.deepEqual(r.mismatched.map((i) => [i.slug, i.qty, i.order.quantity]), [["mag_prime_set", 3, 1], ["ash_prime_set", 1, 4]]);
  assert.deepEqual(r.stale, [], "tenerlo con otra cantidad no es obsoleto");
});

test("lo publicado que el inventario no cubre se cuenta para avisar", async () => {
  conSesion();
  inventario({
    "Mag Prime": { lista: ["Mag Prime Blueprint"], cantidad: 1 },
    "Nova Prime": { lista: ["Nova Prime Blueprint"], cantidad: 3 },
    "Ash Prime": { lista: ["Ash Prime Blueprint"], cantidad: 0 },
  });

  const r = await link.syncInventory([
    orden("mag_prime_set", { quantity: 2 }),
    orden("nova_prime_set", { quantity: 1 }),
    orden("ash_prime_set", { quantity: 1 }),
    orden("serration", { quantity: 1 }),
  ]);
  assert.equal(r.sinRegistrar, 2, "Mag (2 publicados, 1 tuyo) y Ash (no lo tienes); Nova sobra y un mod no se juzga");
});

test("registrar una orden sube cada pieza hasta cubrir sus sets, sin sumar a lo que ya había", async () => {
  conSesion();
  inventario({ "Mag Prime": { lista: ["Mag Prime Blueprint", "Mag Prime Chassis"], cantidad: 0 } });
  state.primeInventory["Mag Prime Blueprint"] = 2;

  assert.deepEqual(link.registraSets("mag_prime_set", 2), { ok: true });
  assert.deepEqual(state.primeInventory, { "Mag Prime Blueprint": 2, "Mag Prime Chassis": 2 });
  assert.equal(link.isListed("mag_prime_set"), true);

  const r = await link.syncInventory([orden("mag_prime_set", { quantity: 2 })]);
  assert.equal(r.sinRegistrar, 0);
  assert.deepEqual(link.registraSets("forma_set", 1), { ok: false }, "un set que no está en el catálogo no se inventa");
});

test("sin sesión ni órdenes pasadas, el cruce falla en vez de decir que no tienes nada", async () => {
  sesion.clear();
  inventario({ "Mag Prime": { lista: ["Mag Prime Blueprint"], cantidad: 1 } });
  const r = await link.syncInventory();
  assert.equal(r.ok, false);
  assert.equal(r.error, "no_token");
  assert.equal(r.stale, undefined, "un fallo no puede sugerir retirar nada");
});

test("si le pasan las órdenes, no las vuelve a pedir", async () => {
  conSesion();
  inventario({ "Mag Prime": { lista: ["Mag Prime Blueprint"], cantidad: 1 } });
  llamadas.length = 0;

  await link.syncInventory([orden("mag_prime_set")]);
  assert.equal(llamadas.length, 0, "no debe salir a la red");
});

test("el badge de 'ya en venta' queda disponible sin pedir nada más", async () => {
  conSesion();
  inventario({ "Mag Prime": { lista: ["Mag Prime Blueprint"], cantidad: 1 } });
  await link.syncInventory([orden("mag_prime_set")]);

  assert.equal(link.isListed("mag_prime_set"), true);
  assert.equal(link.isListed("ash_prime_set"), false);
  assert.equal(link.hasSyncData(), true);
});

test("publicar valida precio y sesión antes de tocar la red", async () => {
  llamadas.length = 0;
  sesion.clear();
  assert.deepEqual(await link.createSellOrder({ itemId: "abc", platinum: 10 }),
    { ok: false, error: "no_token" });

  conSesion();
  assert.deepEqual(await link.createSellOrder({ platinum: 10 }), { ok: false, error: "no_item" });

  // non-integer or sub-1 prices are rejected by WFM: avoided before sending requests
  for (const malo of [0, -5, 1.5, "diez", null, undefined]) {
    assert.deepEqual(await link.createSellOrder({ itemId: "abc", platinum: malo }),
      { ok: false, error: "bad_price" }, String(malo));
  }
  assert.equal(llamadas.length, 0, "ninguna validación debe generar tráfico");
});

test("publicar manda el token, el tipo sell y la plataforma de la sesión", async () => {
  conSesion();
  sesion.set("wfm_platform", "ps4");
  llamadas.length = 0;
  responder = async () => ({ ok: true, status: 200, json: async () => ({}) });

  const r = await link.createSellOrder({ itemId: "abc123", platinum: 25, quantity: 2, slug: "x_set" });
  assert.deepEqual(r, { ok: true });

  const p = llamadas.at(-1);
  assert.match(p.url, /type=wfm_order_create/);
  assert.equal(p.init.method, "POST");
  assert.ok(p.init.headers["X-WFM-Token"]);
  assert.deepEqual(JSON.parse(p.init.body), {
    itemId: "abc123", type: "sell", platinum: 25, quantity: 2, platform: "ps4",
  });
});

test("publicar refleja el badge al momento, sin esperar a otro cruce", async () => {
  conSesion();
  responder = async () => ({ ok: true, status: 200, json: async () => ({}) });

  assert.equal(link.isListed("nuevo_set"), false);
  await link.createSellOrder({ itemId: "abc", platinum: 10, slug: "nuevo_set" });
  assert.equal(link.isListed("nuevo_set"), true);
});

test("el rango solo viaja si es un entero: no todos los ítems lo tienen", async () => {
  conSesion();
  responder = async () => ({ ok: true, status: 200, json: async () => ({}) });

  await link.createSellOrder({ itemId: "abc", platinum: 10, rank: 0 });
  assert.equal(JSON.parse(llamadas.at(-1).init.body).rank, 0, "rango 0 es un rango válido");

  await link.createSellOrder({ itemId: "abc", platinum: 10 });
  assert.equal("rank" in JSON.parse(llamadas.at(-1).init.body), false);
});

test("publicar distingue no autorizado, error de servidor y caída de red", async () => {
  conSesion();
  for (const [status, error] of [[403, "unauthorized"], [401, "unauthorized"], [500, "server"]]) {
    responder = async () => ({ ok: false, status, json: async () => ({}) });
    assert.deepEqual(await link.createSellOrder({ itemId: "a", platinum: 1 }), { ok: false, error });
  }
  responder = async () => { throw new Error("sin red"); };
  assert.deepEqual(await link.createSellOrder({ itemId: "a", platinum: 1 }),
    { ok: false, error: "network" });
  responder = async () => ({ ok: true, status: 200, json: async () => ({}) });
});

test("los ids se resuelven en tandas de 25 y sin duplicados", async () => {
  llamadas.length = 0;
  responder = async (url) => {
    const slugs = new URL(url, "https://x").searchParams.get("slugs").split(",");
    return { ok: true, status: 200, json: async () => Object.fromEntries(slugs.map((s) => [s, { id: s }])) };
  };

  const slugs = Array.from({ length: 60 }, (_, i) => `s${String(i).padStart(3, "0")}_set`);
  const out = await link.resolveIds([...slugs, ...slugs, null, ""]);

  const tandas = llamadas.filter((p) => p.url.includes("wfm_ids"));
  assert.ok(tandas.length >= 3, `60 slugs necesitan >=3 tandas, hubo ${tandas.length}`);
  for (const p of tandas) {
    const n = new URL(p.url, "https://x").searchParams.get("slugs").split(",").length;
    assert.ok(n <= 25, `una tanda llevaba ${n}`);
  }
  assert.equal(Object.keys(out).length, 60, "sin duplicados ni vacíos");
});

test("una tanda que falla no se lleva por delante a las demás", async () => {
  llamadas.length = 0;
  let n = 0;
  responder = async (url) => {
    if (n++ === 0) return { ok: false, status: 500, json: async () => ({}) };
    const slugs = new URL(url, "https://x").searchParams.get("slugs").split(",");
    return { ok: true, status: 200, json: async () => Object.fromEntries(slugs.map((s) => [s, { id: s }])) };
  };

  const out = await link.resolveIds(Array.from({ length: 50 }, (_, i) => `s${i}_set`));
  assert.ok(Object.keys(out).length > 0, "las tandas buenas deben sobrevivir");
  assert.ok(Object.keys(out).length < 50, "y las de la tanda caída faltar");
});

test("sin slugs no se pide nada", async () => {
  llamadas.length = 0;
  assert.deepEqual(await link.resolveIds([]), {});
  assert.deepEqual(await link.resolveIds([null, ""]), {});
  assert.equal(llamadas.length, 0);
});

test("isOrderListed y yaPublicado distinguen rango R0 y R5 sin marcar arcanos obsoletos", async () => {
  conSesion();
  const r = await link.syncInventory([
    orden("arcane_energize", { itemId: "arc1", rank: 5, quantity: 1 }),
  ]);
  assert.deepEqual(r.stale, []);
  assert.equal(link.isOrderListed("arcane_energize", 5), true);
  assert.equal(link.isOrderListed("arcane_energize", 0), false);

  responder = async () => ({
    ok: true,
    status: 200,
    headers: new Headers({ "X-WFM-Scope": "full" }),
    json: async () => ({ data: [{ id: "o-1", type: "sell", itemId: "arc1", itemSlug: "arcane_energize", rank: 5 }] }),
  });
  assert.deepEqual(await link.yaPublicado({ itemId: "arc1", slug: "arcane_energize", rank: 5 }), { ok: true, publicado: true });
  assert.deepEqual(await link.yaPublicado({ itemId: "arc1", slug: "arcane_energize", rank: 0 }), { ok: true, publicado: false });

  responder = async () => ({ ok: true, status: 200, json: async () => ({}) });
  assert.deepEqual(await link.createSellOrder({ itemId: "arc1", slug: "arcane_energize", platinum: 10, quantity: 2, rank: 0 }), { ok: true });
  assert.equal(link.isOrderListed("arcane_energize", 0), true);
  assert.equal(link.isOrderListed("arcane_energize", 5), true);
});

test("venta de arcanos publica funciones globales, no acopla UI al servicio y tiene textos ES/EN", () => {
  const base = new URL("../deploy/", import.meta.url);
  const arcaneUi = readFileSync(new URL("js/ui.components/inventory/ui_arcane_inventory.js", base), "utf8");
  const ordersSrc = readFileSync(new URL("js/ui.components/market/ui_orders.js", base), "utf8");
  assert.ok(!/wfm_link\.service/.test(arcaneUi));
  assert.match(arcaneUi, /globalThis\.canPublishToWfm\?\.\(\)/);
  assert.match(arcaneUi, /globalThis\.isArcaneListed\?\.\(/);
  assert.match(ordersSrc, /exposeGlobals\(\s*\{[^}]*isArcaneListed/);
  assert.match(ordersSrc, /exposeGlobals\(\s*\{[^}]*sellArcaneFromInventory/);
  for (const key of ["sellArcaneTitle", "arcaneListedTitle"]) {
    for (const lang of ["es", "en"]) {
      assert.ok(buscaClave(TEXTS[lang], key), `${key} debe estar en ${lang}`);
    }
  }
});

test("preparaVentaArcano usa nombre, elige R5/R0 con precio en vivo o fallback y salta al otro rango si ya está publicado", async () => {
  const spec = {
    slug: "arcane_energize",
    nombre: "Arcane Energize",
    maxRank: 5,
    qty: 25,
    rangosMax: 1,
    accion: "sell_max",
    precioR0: 5,
    precioMax: 120,
  };
  const abiertos = [];
  const depsBase = {
    t: { rankUnranked: "R0", rankMax: "max", errPublish: "err", errExpired: "exp", sellNoSessionHint: "hint" },
    esCaducada: () => false,
    sesionCaducada: () => {},
    openSessionWarning: () => {},
    avisoPublicar: (n, e) => `${n}:${e}`,
    openSellModal: (item) => abiertos.push(item),
  };

  await preparaVentaArcano(spec, {
    ...depsBase,
    link: {
      resolveIds: async () => ({ arcane_energize: { id: "arc1", thumb: "t.png" } }),
      yaPublicado: async () => ({ ok: true, publicado: false }),
    },
    fetchMarketBatch: async () => ({ arcane_energize: { reciente: { 5: { mediana: 134.4 } } } }),
  });

  assert.equal(abiertos.length, 1);
  assert.equal(abiertos[0].name, "Arcane Energize");
  assert.equal(abiertos[0].rank, 5);
  assert.equal(abiertos[0].defaultQty, 1);
  assert.equal(abiertos[0].suggested, 134);
  assert.equal(abiertos[0].rankOptions[0].suggested, 5);

  await preparaVentaArcano(spec, {
    ...depsBase,
    link: {
      resolveIds: async () => ({ arcane_energize: { id: "arc1", thumb: "t.png" } }),
      yaPublicado: async ({ rank }) => ({ ok: true, publicado: rank === 5 }),
    },
    fetchMarketBatch: async () => ({}),
  });

  assert.equal(abiertos.length, 2);
  assert.equal(abiertos[1].rank, 0);
  assert.equal(abiertos[1].defaultQty, 25);
  assert.equal(abiertos[1].suggested, 5);
});
