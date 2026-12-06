import { test } from "node:test";
import assert from "node:assert/strict";
import { relicSetValue, partDropChance, pickSetToTrack } from "../deploy/js/utils/inventory/relic_set_value.js";

const RAD = { rare: 0.1, uncommon: 0.4, common: 0.5 };

const SETS = {
  "Nidus Prime": ["Nidus Prime Blueprint", "Nidus Prime Neuroptics", "Nidus Prime Chassis", "Nidus Prime Systems"],
  "Gara Prime": ["Gara Prime Blueprint", "Gara Prime Neuroptics", "Gara Prime Chassis", "Gara Prime Systems"],
};
const getSetName = (part) => (part.match(/(.*?) (Prime|Vandal|Wraith)/) || [])[0]?.trim() || "Otros";
const deps = (primeInventory) => ({
  setsDatabase: SETS, primeInventory,
  getSetName, getRequiredCount: () => 1, dropChances: RAD, squadSize: 4,
});

const RARE = { chance: 2 }, UNCOMMON = { chance: 11 }, COMMON = { chance: 25 };
const drop = (name, rarity) => ({ name, ...rarity });

test("runs: sin piezas que falten, la reliquia no sirve para sets", () => {
  const owned = Object.fromEntries(SETS["Nidus Prime"].map((p) => [p, 1]));
  const r = relicSetValue([drop("Nidus Prime Systems", COMMON)], deps(owned));
  assert.equal(r.runs, Infinity);
  assert.deepEqual(r.missing, []);
});

test("runs: Forma y demás no cuentan como set", () => {
  const r = relicSetValue([drop("Forma Blueprint", COMMON)], deps({}));
  assert.equal(r.runs, Infinity);
});

test("runs: más piezas que faltan ⇒ menos runs", () => {
  const una = relicSetValue([drop("Nidus Prime Systems", COMMON)], deps({}));
  const tres = relicSetValue([
    drop("Nidus Prime Systems", COMMON),
    drop("Nidus Prime Chassis", COMMON),
    drop("Gara Prime Chassis", COMMON),
  ], deps({}));
  assert.ok(tres.runs < una.runs, `${tres.runs} debería ser menor que ${una.runs}`);
});

test("runs: una común que falta cuesta menos runs que una rara", () => {
  const comun = relicSetValue([drop("Nidus Prime Systems", COMMON)], deps({}));
  const rara = relicSetValue([drop("Nidus Prime Systems", RARE)], deps({}));
  assert.ok(comun.runs < rara.runs, `común ${comun.runs} vs rara ${rara.runs}`);
});

test("runs: la escuadra de 4 baja las runs frente a ir solo", () => {
  const solo = relicSetValue([drop("Nidus Prime Systems", RARE)], { ...deps({}), squadSize: 1 });
  const grupo = relicSetValue([drop("Nidus Prime Systems", RARE)], deps({}));
  assert.equal(Math.round(solo.runs), 10);
  assert.ok(grupo.runs < solo.runs / 2, `en grupo ${grupo.runs} vs solo ${solo.runs}`);
});

test("runs: bestSet es el set más cerca de cerrarse", () => {
  const owned = {
    "Nidus Prime Blueprint": 1, "Nidus Prime Neuroptics": 1, "Nidus Prime Chassis": 1,
    "Gara Prime Blueprint": 1,
  };
  const r = relicSetValue([
    drop("Gara Prime Chassis", COMMON),
    drop("Nidus Prime Systems", RARE),
  ], deps(owned));
  assert.equal(r.bestSet, "Nidus Prime");
  assert.equal(r.bestSetMissing, 1, "a Nidus le queda 1 pieza");
});

test("runs: una pieza a medias (requiere 2, tienes 1) sigue faltando", () => {
  const d = { ...deps({ "Nidus Prime Systems": 1 }), getRequiredCount: () => 2 };
  const r = relicSetValue([drop("Nidus Prime Systems", COMMON)], d);
  assert.ok(Number.isFinite(r.runs));
  assert.equal(r.missing.length, 1);
});

test("bestSet: un set EMPEZADO gana a uno pequeño sin tocar", () => {
  const SETS2 = { ...SETS, "Akbronco Prime": ["Akbronco Prime Blueprint", "Akbronco Prime Link"] };
  const owned = {
    "Nidus Prime Blueprint": 1, "Nidus Prime Neuroptics": 1, "Nidus Prime Chassis": 1,
  };
  const r = relicSetValue([
    drop("Akbronco Prime Link", COMMON),
    drop("Nidus Prime Systems", RARE),
  ], { ...deps(owned), setsDatabase: SETS2 });
  assert.equal(r.bestSet, "Nidus Prime", "un set a medias manda sobre uno sin empezar");
  assert.equal(r.bestSetMissing, 1);
  assert.equal(r.bestSetTotal, 4);
  assert.equal(r.bestSetStarted, true);
});

test("bestSet: sin nada empezado, decide la pieza más probable", () => {
  const SETS2 = { ...SETS, "Akbronco Prime": ["Akbronco Prime Blueprint", "Akbronco Prime Link"] };
  const r = relicSetValue([
    drop("Akbronco Prime Link", RARE),
    drop("Nidus Prime Systems", COMMON),
  ], { ...deps({}), setsDatabase: SETS2 });
  assert.equal(r.bestSetStarted, false);
  assert.equal(r.bestSet, "Nidus Prime", "ninguno empezado: gana la que de verdad vas a sacar");
});

test("odds: tener más copias sube la probabilidad de cerrar el set", () => {
  const una = relicSetValue([drop("Nidus Prime Systems", RARE)], { ...deps({}), stock: 1 });
  const doce = relicSetValue([drop("Nidus Prime Systems", RARE)], { ...deps({}), stock: 12 });
  assert.ok(doce.odds > una.odds, `12 copias ${doce.odds} vs 1 copia ${una.odds}`);
  assert.ok(doce.odds > 0.95, `con 12 copias debería ser casi seguro, es ${doce.odds}`);
  assert.equal(una.runs, doce.runs);
});

test("odds: sin nada que falte, ni runs ni odds", () => {
  const owned = Object.fromEntries(SETS["Nidus Prime"].map((p) => [p, 1]));
  const r = relicSetValue([drop("Nidus Prime Systems", COMMON)], { ...deps(owned), stock: 99 });
  assert.equal(r.odds, 0);
});

test("partDropChance reparte la probabilidad entre las piezas del tramo", () => {
  assert.equal(partDropChance(2, RAD), 0.1);
  assert.equal(partDropChance(11, RAD), 0.2);
  assert.ok(Math.abs(partDropChance(25, RAD) - 0.5 / 3) < 1e-9);
});

test("pickSetToTrack: elige el set al que menos le falta", () => {
  const owned = { "Nidus Prime Blueprint": 1, "Nidus Prime Neuroptics": 1, "Nidus Prime Chassis": 1 };
  const v = relicSetValue(
    [drop("Nidus Prime Systems", RARE), drop("Gara Prime Systems", COMMON)],
    deps(owned),
  );
  assert.equal(pickSetToTrack(v, null), "Nidus Prime");
});

test("pickSetToTrack: si la reliquia no cierra nada tuyo, no se toca el seguimiento", () => {
  const todo = Object.fromEntries(
    [...SETS["Nidus Prime"], ...SETS["Gara Prime"]].map((p) => [p, 1]),
  );
  const v = relicSetValue([drop("Nidus Prime Systems", RARE)], deps(todo));
  assert.equal(pickSetToTrack(v, "Gara Prime"), null);
});

test("pickSetToTrack: el set que ya sigues gana si sale en la reliquia", () => {
  const owned = { "Gara Prime Blueprint": 1, "Gara Prime Neuroptics": 1, "Gara Prime Chassis": 1 };
  const v = relicSetValue(
    [drop("Gara Prime Systems", RARE), drop("Nidus Prime Systems", COMMON)],
    deps(owned),
  );
  assert.equal(pickSetToTrack(v, null), "Gara Prime");
  assert.equal(pickSetToTrack(v, "Nidus Prime"), null);
});

test("pickSetToTrack: si el set que sigues no sale, se cambia al que toca", () => {
  const v = relicSetValue([drop("Nidus Prime Systems", RARE)], deps({}));
  assert.equal(pickSetToTrack(v, "Gara Prime"), "Nidus Prime");
});

test("runs: las caídas de una reliquia se excluyen, así que la probabilidad de la run es la suma", () => {
  const INTACT = { rare: 0.02, uncommon: 0.22, common: 0.76 };
  const r = relicSetValue([
    drop("Nidus Prime Systems", COMMON),
    drop("Nidus Prime Chassis", COMMON),
    drop("Gara Prime Chassis", COMMON),
  ], { ...deps({}), dropChances: INTACT, squadSize: 1 });
  assert.ok(Math.abs(r.runs - 1 / 0.76) < 1e-9, `${r.runs} ≈ 1.32`);
});

test("runs: con piezas que piden dos copias, lo que falta se cuenta en unidades", () => {
  const sets = { "Bo Prime": ["Bo Prime Blueprint", "Bo Prime Handle", "Bo Prime Ornament"] };
  const getRequiredCount = (set, part) => (part === "Bo Prime Ornament" ? 2 : 1);
  const r = relicSetValue([drop("Bo Prime Ornament", COMMON)], {
    ...deps({ "Bo Prime Blueprint": 1, "Bo Prime Handle": 1 }), setsDatabase: sets, getRequiredCount,
  });
  assert.equal(r.missing[0].setMissing, 2, "una caída deja el set a una de cerrar, no lo cierra");
  assert.equal(r.missing[0].setTotal, 4);
});

test("runs: con el set ya completo, una pieza solo cuenta si cierra la segunda copia", () => {
  const owned = Object.fromEntries(SETS["Nidus Prime"].map((p) => [p, 1]));
  const cierra = relicSetValue([drop("Nidus Prime Systems", COMMON)], deps({ ...owned, "Nidus Prime Blueprint": 2, "Nidus Prime Neuroptics": 2, "Nidus Prime Chassis": 2 }));
  assert.equal(cierra.missing[0].setMissing, 1);
  const noCierra = relicSetValue([drop("Nidus Prime Systems", COMMON)], deps(owned));
  assert.deepEqual(noCierra.missing, []);
});
