import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const WORKER = fileURLToPath(new URL("../worker-code.js", import.meta.url));
const hayWorker = existsSync(WORKER);

const realSetTimeout = globalThis.setTimeout;
const realFetch = globalThis.fetch;
const realCaches = globalThis.caches;

let worker;
let ip = 0;
let consultas = 0;
let estado = 200;

before(async () => {
  if (!hayWorker) return;
  globalThis.setTimeout = (fn, ms, ...args) => realSetTimeout(fn, 0, ...args);
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  globalThis.fetch = async () => {
    consultas++;
    if (estado !== 200) return new Response("{}", { status: estado });
    const sell = [3, 4, 5, 6, 7].map((platinum) => ({ platinum, user: { status: "ingame" } }));
    return new Response(JSON.stringify({ data: { sell } }), { status: 200 });
  };
  worker = (await import(WORKER)).default;
});

after(() => {
  globalThis.setTimeout = realSetTimeout;
  globalThis.fetch = realFetch;
  globalThis.caches = realCaches;
});

const ctx = () => ({ waitUntil: (p) => p });
const slugs = (n) => Array.from({ length: n }, (_, i) => `item_${i}_prime_set`);

const lote = async (n, env = {}) => {
  consultas = 0;
  const url = `https://api.test/?type=prices_batch&q=${slugs(n).join(",")}`;
  const req = new Request(url, { headers: { "CF-Connecting-IP": `10.0.0.${++ip}` } });
  const res = await worker.fetch(req, env, ctx());
  return { res, cuerpo: await res.json() };
};

const turnos = {
  idFromName: () => "global",
  get: () => ({ fetch: async () => new Response(null, { status: 204 }) })
};

const kvDe = (inicial) => {
  const datos = new Map(inicial ? [["traders_v1", JSON.stringify(inicial)]] : []);
  const escrituras = [];
  const lecturas = [];
  return {
    escrituras,
    lecturas,
    async get(key, opts) { lecturas.push([key, opts]); return datos.get(key) ?? null; },
    async put(key, value, opts) { escrituras.push([key, JSON.parse(value), opts]); datos.set(key, value); }
  };
};

const subir = async (kv, cuerpo) => {
  const req = new Request("https://api.test/?type=traders_subir", {
    method: "POST",
    headers: { "X-Precios-Secret": "s3", "CF-Connecting-IP": `10.1.0.${++ip}` },
    body: JSON.stringify(cuerpo)
  });
  const res = await worker.fetch(req, { VOID_KV: kv, PRECIOS_SECRET: "s3" }, ctx());
  return res.json();
};

const vault = { expiry: "2027-01-01T00:00:00Z", inventory: [{ item: "a" }] };
const baro = { expiry: "2027-01-02T00:00:00Z", inventory: [] };
const HORA = 3600000;

test("prices_batch en frío sin turnos consulta 10 de 25 y no se cachea", { skip: !hayWorker && "worker-code.js no disponible" }, async () => {
  const { res, cuerpo } = await lote(25);
  assert.equal(consultas, 10);
  assert.equal(Object.keys(cuerpo).length, 10);
  assert.equal(res.headers.get("Cache-Control"), "no-store");
});

test("prices_batch con turnos baja el cupo a 6", { skip: !hayWorker && "worker-code.js no disponible" }, async () => {
  const { cuerpo } = await lote(25, { WFM_TURNOS: turnos });
  assert.equal(consultas, 6);
  assert.equal(Object.keys(cuerpo).length, 6);
});

test("prices_batch completo se cachea 12 h", { skip: !hayWorker && "worker-code.js no disponible" }, async () => {
  const { res, cuerpo } = await lote(5);
  assert.equal(consultas, 5);
  assert.equal(Object.keys(cuerpo).length, 5);
  assert.match(res.headers.get("Cache-Control"), /max-age=43200/);
});

test("traders_subir sin cambios y con menos de 24 h no escribe", { skip: !hayWorker && "worker-code.js no disponible" }, async () => {
  const kv = kvDe({ vault, baro, t: Date.now() - HORA });
  const r = await subir(kv, { vault, baro });
  assert.equal(kv.escrituras.length, 0);
  assert.equal(r.sinCambios, true);
  assert.equal(r.refrescado, undefined);
});

test("traders_subir usa r y no t para medir las 24 h", { skip: !hayWorker && "worker-code.js no disponible" }, async () => {
  const kv = kvDe({ vault, baro, t: Date.now() - 90 * HORA, r: Date.now() - HORA });
  const r = await subir(kv, { vault, baro });
  assert.equal(kv.escrituras.length, 0);
  assert.equal(r.sinCambios, true);
});

test("traders_subir sin cambios y con 24 h o más reescribe conservando t y añadiendo r", { skip: !hayWorker && "worker-code.js no disponible" }, async () => {
  const t = Date.now() - 30 * HORA;
  const kv = kvDe({ vault, baro, t });
  const antes = Date.now();
  const r = await subir(kv, { vault, baro });
  assert.equal(kv.escrituras.length, 1);
  const [, doc] = kv.escrituras[0];
  assert.equal(doc.t, t);
  assert.ok(doc.r >= antes);
  assert.deepEqual([doc.vault, doc.baro], [vault, baro]);
  assert.equal(r.sinCambios, true);
  assert.equal(r.refrescado, true);
});

test("traders_subir con cambios escribe con t nuevo y sin r", { skip: !hayWorker && "worker-code.js no disponible" }, async () => {
  const t = Date.now() - HORA;
  const kv = kvDe({ vault, baro, t });
  const nuevo = { ...vault, expiry: "2027-02-01T00:00:00Z" };
  const antes = Date.now();
  const r = await subir(kv, { vault: nuevo });
  assert.equal(kv.escrituras.length, 1);
  const [, doc] = kv.escrituras[0];
  assert.deepEqual(doc.vault, nuevo);
  assert.deepEqual(doc.baro, baro);
  assert.ok(doc.t >= antes);
  assert.equal(doc.r, undefined);
  assert.equal(r.sinCambios, undefined);
});

test("traders lee el KV con cacheTtl de 120 s", { skip: !hayWorker && "worker-code.js no disponible" }, async () => {
  const kv = kvDe({ vault, baro, t: 5 });
  const req = new Request("https://api.test/?type=traders", { headers: { "CF-Connecting-IP": `10.2.0.${++ip}` } });
  const res = await worker.fetch(req, { VOID_KV: kv }, ctx());
  assert.equal(res.status, 200);
  assert.deepEqual(kv.lecturas[0], ["traders_v1", { cacheTtl: 120 }]);
  assert.equal((await res.json()).t, 5);
});

test("prices_batch con rate limit devuelve lo parcial y no se cachea", { skip: !hayWorker && "worker-code.js no disponible" }, async () => {
  estado = 429;
  try {
    const { res, cuerpo } = await lote(5);
    assert.equal(consultas, 1);
    assert.deepEqual(cuerpo, {});
    assert.equal(res.headers.get("Cache-Control"), "no-store");
  } finally {
    estado = 200;
  }
});
