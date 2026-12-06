import { test } from "node:test";
import assert from "node:assert/strict";

const storage = new Map();
globalThis.localStorage = {
  getItem: (k) => storage.get(k) ?? null,
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
  clear: () => storage.clear(),
};

let dispatchedEvents = [];
globalThis.window = {
  dispatchEvent: (ev) => {
    dispatchedEvents.push(ev.type);
  },
};

const {
  GOALS_CHANGED_EVENT,
  getGoals,
  hasGoal,
  addGoal,
  removeGoal,
} = await import("../deploy/js/services/farms/goals.service.js");

const setsDB = {
  "Gara Prime": ["Gara Prime Blueprint", "Gara Prime Chassis"],
  "Nidus Prime": ["Nidus Prime Blueprint", "Nidus Prime Neuroptics"],
};

function resetEnv() {
  storage.clear();
  dispatchedEvents = [];
}

test("getGoals devuelve lista vacía cuando no hay metas guardadas", () => {
  resetEnv();
  assert.deepEqual(getGoals(setsDB), []);
});

test("getGoals tolera JSON corrupto o no array devolviendo lista vacía", () => {
  for (const raw of ["{json_roto", "null", '{"set":"Gara Prime"}']) {
    resetEnv();
    storage.set("vs_goals_v1", raw);
    assert.deepEqual(getGoals(setsDB), []);
  }
});

test("getGoals filtra sets inexistentes cuando hay base de datos cargada", () => {
  resetEnv();
  storage.set(
    "vs_goals_v1",
    JSON.stringify([
      { set: "Gara Prime", added: 100 },
      { set: "Inexistente Prime", added: 200 },
    ]),
  );
  assert.deepEqual(getGoals(setsDB), [{ set: "Gara Prime", added: 100 }]);
  assert.equal(getGoals({}).length, 2);
});

test("addGoal añade una meta válida y la persiste", () => {
  resetEnv();
  assert.equal(addGoal("Gara Prime", setsDB), true);
  const goals = getGoals(setsDB);
  assert.equal(goals.length, 1);
  assert.equal(goals[0].set, "Gara Prime");
});

test("addGoal no duplica una meta ya existente", () => {
  resetEnv();
  assert.equal(addGoal("Gara Prime", setsDB), true);
  assert.equal(addGoal("Gara Prime", setsDB), false);
  assert.equal(getGoals(setsDB).length, 1);
});

test("addGoal resuelve el nombre canónico sin distinguir mayúsculas", () => {
  resetEnv();
  assert.equal(addGoal("  gara prime  ", setsDB), true);
  assert.equal(getGoals(setsDB)[0].set, "Gara Prime");
});

test("addGoal devuelve false si el set no existe en la base de datos", () => {
  resetEnv();
  assert.equal(addGoal("No Existe Prime", setsDB), false);
  assert.equal(addGoal("   ", setsDB), false);
  assert.deepEqual(getGoals(setsDB), []);
});

test("hasGoal comprueba si la meta existe ignorando mayúsculas", () => {
  resetEnv();
  addGoal("Nidus Prime", setsDB);
  assert.equal(hasGoal("nidus prime", setsDB), true);
  assert.equal(hasGoal("Gara Prime", setsDB), false);
});

test("removeGoal elimina una meta existente y devuelve false si no estaba", () => {
  resetEnv();
  addGoal("Gara Prime", setsDB);
  assert.equal(removeGoal("Gara Prime"), true);
  assert.deepEqual(getGoals(setsDB), []);
  assert.equal(removeGoal("Gara Prime"), false);
});

test("addGoal y removeGoal disparan GOALS_CHANGED_EVENT al modificar metas", () => {
  resetEnv();
  addGoal("Gara Prime", setsDB);
  addGoal("Gara Prime", setsDB);
  removeGoal("No Existe Prime");
  removeGoal("Gara Prime");
  assert.deepEqual(dispatchedEvents, [GOALS_CHANGED_EVENT, GOALS_CHANGED_EVENT]);
});
