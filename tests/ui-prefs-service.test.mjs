import { test } from "node:test";
import assert from "node:assert/strict";

const { leePref, guardaPref } = await import("../deploy/js/services/ui_prefs.service.js");

test("guardaPref y leePref leen y escriben en localStorage", () => {
  const almacen = {};
  globalThis.localStorage = {
    getItem: (k) => (k in almacen ? almacen[k] : null),
    setItem: (k, v) => { almacen[k] = String(v); },
  };
  guardaPref("k", "1");
  assert.equal(leePref("k"), "1");
});

test("lo anotado en la visita se recuerda, y sin almacén no falla", async () => {
  const { anotaEnEstaVisita, yaEnEstaVisita } = await import("../deploy/js/services/ui_prefs.service.js");
  const almacen = new Map();
  globalThis.sessionStorage = { getItem: (k) => almacen.get(k) ?? null, setItem: (k, v) => almacen.set(k, v) };
  assert.equal(yaEnEstaVisita("k"), false);
  anotaEnEstaVisita("k");
  assert.equal(yaEnEstaVisita("k"), true);
  globalThis.sessionStorage = undefined;
  assert.equal(yaEnEstaVisita("k"), false);
  assert.doesNotThrow(() => anotaEnEstaVisita("k"));
});

test("si localStorage falla, leePref devuelve el valor de reserva y guardaPref no lanza", () => {
  globalThis.localStorage = {
    getItem: () => { throw new Error("x"); },
    setItem: () => { throw new Error("x"); },
  };
  assert.equal(leePref("k", "1"), "1");
  assert.doesNotThrow(() => guardaPref("k", "1"));
});
