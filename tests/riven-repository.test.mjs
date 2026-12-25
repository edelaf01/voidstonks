import { test } from "node:test";
import assert from "node:assert/strict";

const peticiones = [];
let responder = async () => ({ ok: true, status: 200, json: async () => [] });
globalThis.fetch = async (url) => { peticiones.push(String(url)); return responder(); };

const R = await import("../deploy/js/repositories/riven.repository.js");
const { state } = await import("../deploy/js/state.js");

const ultima = () => peticiones.at(-1);
const reset = () => { peticiones.length = 0; };

test("cada consulta va al worker que le toca", async () => {
  reset();
  responder = async () => ({ ok: true, status: 200, json: async () => ({}) });

  await R.fetchCurrentRivens();
  assert.ok(ultima().startsWith(R.RIVEN_API_BASE), ultima());

  await R.fetchWeaponHistory("Braton Prime");
  assert.ok(ultima().startsWith(R.RIVEN_API_BASE), ultima());
});

test("el historial pide el arma por el nombre que guarda el worker", async () => {
  reset();
  responder = async () => ({ ok: true, status: 200, json: async () => [] });
  state.allRivenNames = ["Braton", "Braton Prime", "Tenet Grigori", "Cobra & Crane", "Cobra & Crane Prime", "Mk1-Braton", "Ax-52"];
  const casos = {
    "Tenet Grigori": "Tenet Grigori",
    "Braton Prime": "Braton",
    "Mk1-Braton": "Braton",
    "Cobra & Crane Prime": "Cobra & Crane",
    "Ax-52": "Ax-52",
  };
  for (const [arma, pedida] of Object.entries(casos)) {
    await R.fetchWeaponHistory(arma);
    assert.equal(new URL(ultima()).searchParams.get("weapon"), pedida, arma);
  }
  state.allRivenNames = [];
});

test("el historial devuelve un array venga en el formato que venga", async () => {
  responder = async () => ({ ok: true, status: 200, json: async () => [{ p: 100 }] });
  assert.deepEqual(await R.fetchWeaponHistory("X"), [{ p: 100 }]);

  responder = async () => ({ ok: true, status: 200, json: async () => ({ data: [{ p: 200 }], pos: [], neg: [] }) });
  assert.deepEqual(await R.fetchWeaponHistory("X"), [{ p: 200 }]);

  responder = async () => ({ ok: true, status: 200, json: async () => ({ pos: [], neg: [] }) });
  assert.deepEqual(await R.fetchWeaponHistory("X"), [], "sin data, lista vacía y no undefined");
});

test("un error del worker se propaga con su código", async () => {
  responder = async () => ({ ok: false, status: 503, json: async () => ({}) });
  await assert.rejects(() => R.fetchCurrentRivens(), /503/);
});

test("el error del historial dice de qué arma era", async () => {
  responder = async () => ({ ok: false, status: 500, json: async () => ({}) });
  await assert.rejects(() => R.fetchWeaponHistory("Braton Prime"), /Braton Prime/);
});
