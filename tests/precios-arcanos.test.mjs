import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ensureArcanePricesUpdated,
  refrescaFechaArcanos,
  getArcanePricesAge,
} from "../deploy/js/services/market/precios_arcanos.service.js";

test("la fecha de los arcanos se pide una vez y se refresca a petición", async () => {
  const original = globalThis.fetch;
  let pedidos = 0;
  globalThis.fetch = async () => {
    pedidos++;
    return { ok: true, status: 200, json: async () => ({ updated: new Date(Date.now() - 60000).toISOString() }) };
  };
  try {
    assert.equal(getArcanePricesAge(), null);
    await Promise.all([ensureArcanePricesUpdated(), ensureArcanePricesUpdated()]);
    assert.equal(pedidos, 1);
    assert.ok(getArcanePricesAge() >= 60000);
    await refrescaFechaArcanos();
    assert.equal(pedidos, 2);
  } finally {
    globalThis.fetch = original;
  }
});
