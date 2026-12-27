import { test } from "node:test";
import assert from "node:assert/strict";

import { arcaneVerdict, computePackEV, sellSimVerdict, requestPackStats, onArcaneStats, ARC_STATS, FAILED_STATS } from "../deploy/js/services/vosfor.service.js";
import { dbHelper } from "../deploy/js/repositories/storage.repository.js";

const ARCANES = { raro: { vosfor: 24, maxRank: 5, rarity: "RARE" } };
ARC_STATS.set("raro", { pe: 6, v: 10, vm: 2, bb: 0, pem: 0, bbm: 0, rm: 0 });

const GANADOR_CRUDO = { rate: 0.5, packId: "a", pack: { es: "A", en: "A" } };
const GASTO_REAL = { rate: 0.3, packId: "b", pack: { es: "B", en: "B" } };

test("disolver usa la tasa del pack de gasto, sin descuento por apostar", () => {
  const v = arcaneVerdict("raro", ARCANES, GASTO_REAL);
  assert.equal(v.netDissolveAdj, 151.2);
  assert.equal(v.bestAction, "dissolve", "151 disolviendo contra 84 garantizados");
  assert.equal(v.bestPackEs, "B");
});

test("el veredicto usa la tasa del pack que recibe", () => {
  const v = arcaneVerdict("raro", ARCANES, GANADOR_CRUDO);
  assert.equal(v.netDissolveAdj, 252);
  assert.equal(v.bestAction, "dissolve");
});

test("el EV nominal por copia sale de la tasa cruda del pack de gasto, para el tooltip", () => {
  const v = arcaneVerdict("raro", ARCANES, GASTO_REAL);
  assert.equal(v.dissolvePlat, 7.2, "24 x 0,3, sin el 7.199999999999999 de coma flotante");
});

test("los platinos del veredicto van redondeados a un decimal", () => {
  ARC_STATS.set("barato", { pe: 2, v: 1.5, vm: 0, bb: 0, pem: 19, bbm: 0, rm: 5 });
  const v = arcaneVerdict("barato", { barato: { vosfor: 24, maxRank: 5 } }, GASTO_REAL);
  assert.equal(v.sell, 0.6);
  assert.equal(v.sell21R0, 12.6);
  for (const k of ["sellR5", "dissolvePlat", "dissolvePlat21", "netDissolveAdj", "guaranteedBest"]) {
    assert.match(String(v[k]), /^\d+(\.\d)?$/, `${k} = ${v[k]}`);
  }
});

test("sin pack todavía el veredicto queda pendiente", () => {
  const v = arcaneVerdict("raro", ARCANES, null);
  assert.equal(v.bestAction, "pending");
  assert.equal(v.netDissolveAdj, 0);
});

test("un Vosfor desconocido no cuenta como 0", () => {
  const sinDato = { vosfor: null, maxRank: 5, rarity: "RARE" };
  const arcanos = { ...ARCANES, nuevo: sinDato };
  ARC_STATS.set("nuevo", { pe: 40, v: 30, vm: 10, bb: 12, pem: 0, bbm: 0, rm: 0 });
  const v = arcaneVerdict("nuevo", arcanos, GASTO_REAL);
  assert.deepEqual([v.bestAction, v.dissolvePlat, v.dissolvePlat21, v.netDissolveAdj, v.sell], ["nodata", null, null, null, 40]);
  const r = sellSimVerdict(sinDato, ARC_STATS.get("nuevo"), { isMax: false, qty: 3, liqRate: 0.3 });
  assert.deepEqual([r.verdict, r.totalVosfor, r.dissolveValue], ["nodata", null, null]);
  assert.equal(computePackEV({ items: ["raro", "nuevo"], rolls: [{ RARE: 1 }] }, arcanos).evVosfor, 24);
});

test("sin stats no hay veredicto", () => {
  assert.deepEqual(arcaneVerdict("sin_datos", { sin_datos: { vosfor: 24 } }, GASTO_REAL), {});
  FAILED_STATS.add("sin_precio");
  assert.equal(arcaneVerdict("sin_precio", { sin_precio: { vosfor: null } }, GASTO_REAL).bestAction, "nodata", "pedido y sin respuesta: no sigue cargando");
});

test("requestPackStats avisa a los oyentes cuando todos los stats salen de IndexedDB", async () => {
  const slug = "cache_hit_test_arcane";
  const stat = { pe: 12, v: 8, vm: 2, bb: 10, pem: 200, bbm: 180, rm: 5 };
  const origGet = dbHelper.get;
  let avisos = 0;
  const quita = onArcaneStats(() => { avisos++; });
  dbHelper.get = async (key) => (key === `arcstat_${slug}` ? { val: stat, time: Date.now() } : null);
  try {
    await requestPackStats({ id: "cache_pack", items: [slug] });
    assert.deepEqual(ARC_STATS.get(slug), stat);
    assert.equal(avisos, 1);
  } finally {
    quita();
    dbHelper.get = origGet;
    ARC_STATS.delete(slug);
  }
});
