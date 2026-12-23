import { before, test } from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const OVERRIDES = { Torid: { coScaling: "additive" }, Haalvu: { coScaling: "multiplicative" } };
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes("cleaned_weapons")) return { ok: true, json: async () => [] };
  if (u.includes("metastats")) return { ok: true, json: async () => ({}) };
  if (u.includes("combat_stats_overrides")) return { ok: true, json: async () => OVERRIDES };
  const cat = /data\/json\/([A-Za-z-]+)\.json/.exec(u);
  if (cat) return { ok: true, json: async () => WFCD[cat[1]] || [] };
  return { ok: false, status: 404, json: async () => ({}) };
};

const { state } = await import("../deploy/js/state.js");
const { fetchRivenWeapons } = await import("../deploy/js/services/rivens/rivens.service.js");

const proyectil = (name, type) => ({ name, type, attacks: [{ name: "Normal Attack", shot_type: "Projectile" }] });
const hitscan = (name, type) => ({ name, type, attacks: [{ name: "Normal Attack", shot_type: "Hit-Scan" }] });

const WFCD = {
  Primary: [
    ...["Boltor", "Kuva Bramma", "Lenz", "Acceltra", "Acceltra Prime", "Stahlta", "Torid", "Haalvu"].map((n) => proyectil(n, "Rifle")),
    ...["Shedu", "Quellor", "Harpak", "Zenith"].map((n) => hitscan(n, "Rifle")),
    proyectil("Cedo", "Shotgun"),
    { name: "Braton", type: "Rifle" },
  ],
  Secondary: [
    ...["Epitaph", "Sporelacer", "Catchmoon", "Zymos"].map((n) => proyectil(n, "Pistol")),
    ...["Seer", "Tenet Diplos"].map((n) => hitscan(n, "Pistol")),
  ],
  Melee: ["Skana", "Nikana Prime", "Corufell", "Syam"].map((n) => hitscan(n, "Melee")),
  "Arch-Gun": [proyectil("Velocitus", "Arch-Gun")],
};

let db;
before(async () => {
  const ruido = console.error;
  console.error = () => {};
  try {
    await fetchRivenWeapons();
    // fetchWeaponCombatStats is called without await from fetchRivenWeapons
    for (let i = 0; i < 200 && !state.combatStatsDB; i++) await new Promise(r => setTimeout(r, 5));
  } finally { console.error = ruido; }
  db = state.combatStatsDB;
});

const co = (name) => db[name].coScaling;

test("un proyectil que no está en la lista suma plano", () => {
  assert.equal(co("Boltor"), "additive");
  assert.equal(co("Kuva Bramma"), "additive");
  assert.equal(co("Lenz"), "additive");
});

test("Acceltra suma plano pese a ser proyectil", () => {
  assert.equal(co("Acceltra"), "additive");
  assert.equal(co("Acceltra Prime"), "additive");
});

test("el melee normal suma plano", () => {
  assert.equal(co("Skana"), "additive");
  assert.equal(co("Nikana Prime"), "additive");
});

test("un melee que solo multiplica en su ataque pesado no se marca", () => {
  assert.equal(co("Corufell"), "additive");
  assert.equal(co("Syam"), "additive");
});

test("las armas de la lista multiplican, sean proyectil o hitscan", () => {
  for (const n of ["Shedu", "Stahlta", "Seer", "Epitaph", "Velocitus"]) {
    assert.equal(co(n), "multiplicative", n);
  }
});

test("Sporelacer suma plano y Catchmoon multiplica", () => {
  assert.equal(co("Sporelacer"), "additive");
  assert.equal(co("Catchmoon"), "multiplicative");
});

test("multiplicar solo en un modo secundario no marca el arma", () => {
  for (const n of ["Cedo", "Quellor", "Harpak", "Zenith", "Tenet Diplos", "Zymos"]) {
    assert.equal(co(n), "additive", n);
  }
});

test("el override manda sobre la lista curada", () => {
  assert.equal(co("Torid"), "additive");
  assert.equal(co("Haalvu"), "multiplicative");
});

test("un arma sin datos de ataque sigue teniendo insignia", () => {
  assert.equal(co("Braton"), "additive");
});
