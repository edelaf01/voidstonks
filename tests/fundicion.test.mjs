import { test } from "node:test";
import assert from "node:assert/strict";
import { piezasDeConstruccion, aplicaConstruccion } from "../deploy/js/utils/inventory/fundicion.js";

const setsDatabase = {
  "Zhuge Prime": ["Zhuge Prime Blueprint", "Zhuge Prime Barrel", "Zhuge Prime String", "Zhuge Prime Grip"],
  "Zephyr Prime": ["Zephyr Prime Blueprint", "Zephyr Prime Neuroptics Blueprint", "Zephyr Prime Chassis Blueprint", "Zephyr Prime Systems Blueprint"],
  "Helios Prime": ["Helios Prime Blueprint", "Helios Prime Cerebrum", "Helios Prime Carapace", "Helios Prime Systems"],
};

const reqs = (set, piece) => set === "Zhuge Prime" && piece === "Zhuge Prime String" ? 2 : 1;

test("arma: plano y componentes según requeridas()", () => {
  const piezas = piezasDeConstruccion("ZHUGE PRIME", setsDatabase, reqs);
  assert.deepEqual(piezas, [
    { name: "Zhuge Prime Blueprint", qty: 1 },
    { name: "Zhuge Prime Barrel", qty: 1 },
    { name: "Zhuge Prime String", qty: 2 },
    { name: "Zhuge Prime Grip", qty: 1 }
  ]);
});

test("warframe: plano principal, y componentes terminados en Blueprint se obvian (se piden ya forjados)", () => {
  const piezas = piezasDeConstruccion("ZEPHYR PRIME", setsDatabase, reqs);
  assert.deepEqual(piezas, [
    { name: "Zephyr Prime Blueprint", qty: 1 }
  ]);
});

test("componente suelto: si es un blueprint de algún set, lo devuelve", () => {
  const piezas = piezasDeConstruccion("ZEPHYR PRIME NEUROPTICS", setsDatabase, reqs);
  assert.deepEqual(piezas, [
    { name: "Zephyr Prime Neuroptics Blueprint", qty: 1 }
  ]);
});

test("centinela: plano principal y piezas no-plano", () => {
  const piezas = piezasDeConstruccion("HELIOS PRIME", setsDatabase, reqs);
  assert.deepEqual(piezas, [
    { name: "Helios Prime Blueprint", qty: 1 },
    { name: "Helios Prime Cerebrum", qty: 1 },
    { name: "Helios Prime Carapace", qty: 1 },
    { name: "Helios Prime Systems", qty: 1 }
  ]);
});

test("FORMA u objeto irrelevante devuelve array vacío", () => {
  assert.deepEqual(piezasDeConstruccion("FORMA", setsDatabase, reqs), []);
});

test("aplicaConstruccion: set completo resta plano y componentes según reqs sin mutar y guarda previo", () => {
  const inv = { "Zhuge Prime Blueprint": 2, "Zhuge Prime Barrel": 1, "Zhuge Prime String": 3, "Zhuge Prime Grip": 2 };
  const original = { ...inv };
  const res = aplicaConstruccion(inv, "ZHUGE PRIME", setsDatabase, reqs);
  assert.deepEqual(res.inventario, { "Zhuge Prime Blueprint": 1, "Zhuge Prime Barrel": 0, "Zhuge Prime String": 1, "Zhuge Prime Grip": 1 });
  assert.deepEqual(res.restadas, [
    { name: "Zhuge Prime Blueprint", qty: 1, quedan: 1 },
    { name: "Zhuge Prime Barrel", qty: 1, quedan: 0 },
    { name: "Zhuge Prime String", qty: 2, quedan: 1 },
    { name: "Zhuge Prime Grip", qty: 1, quedan: 1 },
  ]);
  assert.deepEqual(res.ausentes, []);
  assert.deepEqual(inv, original);
  assert.deepEqual(res.previo, original);
});

test("aplicaConstruccion: pieza suelta resta solo su plano", () => {
  const inv = { "Zephyr Prime Blueprint": 1, "Zephyr Prime Neuroptics Blueprint": 2 };
  const res = aplicaConstruccion(inv, "ZEPHYR PRIME NEUROPTICS", setsDatabase, reqs);
  assert.deepEqual(res.inventario, { "Zephyr Prime Blueprint": 1, "Zephyr Prime Neuroptics Blueprint": 1 });
  assert.deepEqual(res.restadas, [{ name: "Zephyr Prime Neuroptics Blueprint", qty: 1, quedan: 1 }]);
  assert.deepEqual(res.ausentes, []);
});

test("aplicaConstruccion: piezas ausentes no se añaden al inventario y cantidad menor queda en 0", () => {
  const inv = { "Zhuge Prime Blueprint": 1, "Zhuge Prime String": 1 };
  const res = aplicaConstruccion(inv, "ZHUGE PRIME", setsDatabase, reqs);
  assert.deepEqual(res.inventario, { "Zhuge Prime Blueprint": 0, "Zhuge Prime String": 0 });
  assert.equal(Object.hasOwn(res.inventario, "Zhuge Prime Barrel"), false);
  assert.equal(Object.hasOwn(res.inventario, "Zhuge Prime Grip"), false);
  assert.deepEqual(res.ausentes, ["Zhuge Prime Barrel", "Zhuge Prime Grip"]);
  assert.deepEqual(res.restadas, [
    { name: "Zhuge Prime Blueprint", qty: 1, quedan: 0 },
    { name: "Zhuge Prime String", qty: 1, quedan: 0 },
  ]);
});

test("aplicaConstruccion: FORMA deja el inventario igual y no resta piezas", () => {
  const inv = { "Zhuge Prime Blueprint": 2 };
  const res = aplicaConstruccion(inv, "FORMA", setsDatabase, reqs);
  assert.deepEqual(res.inventario, inv);
  assert.deepEqual(res.restadas, []);
  assert.deepEqual(res.piezas, []);
});
