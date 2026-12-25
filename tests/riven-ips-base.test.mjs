import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const { state } = await import("../deploy/js/state.js");
const { calculateRivenGrade, getRivenStatRange } = await import("../deploy/js/utils/rivens/riven_logic.js");
const { generateRivenName } = await import("../deploy/js/utils/rivens/riven_naming.js");
const { RivenOCRService } = await import("../deploy/js/services/rivens/riven_ocr.service.js");

const TIPOS = ["Rifle", "Shotgun", "Pistol", "Melee", "Archgun"];
const IPS = ["Impact", "Puncture", "Slash"];

test("impacto, perforación y corte tienen el mismo rango en los cinco tipos", () => {
  const esperados = [
    [2, false, false, 192.5, 235.2],
    [2, true, false, 240.6, 294],
    [2, true, true, 96.2, 117.6],
    [3, false, false, 145.8, 178.2],
    [3, true, false, 182.3, 222.8],
    [3, true, true, 145.8, 178.2],
  ];
  for (const t of TIPOS) for (const stat of IPS) for (const [buffs, conNeg, esNeg, min, max] of esperados) {
    const r = getRivenStatRange({ t }, stat, esNeg, buffs, conNeg);
    const caso = `${t} ${stat} ${buffs}+${conNeg ? 1 : 0} ${esNeg ? "negativo" : "positivo"}`;
    assert.ok(Math.abs(r.min - min) <= 0.11 && Math.abs(r.max - max) <= 0.11, `${caso}: ${r.min} a ${r.max}`);
  }
});

test("la nota sale de la escala de la actualización 45", () => {
  const casos = [
    ["Rifle", "Slash", 200, false, 3, true, 43.7],
    ["Rifle", "Slash", 135, false, 3, true, 0],
    ["Rifle", "Slash", 135 * 9 / 6, false, 3, true, 49.9],
    ["Rifle", "Impact", -150, true, 3, true, 87],
    ["Rifle", "Impact", -107, true, 2, true, 49.5],
    ["Archgun", "Puncture", 210, false, 2, false, 41],
    ["Archgun", "Puncture", 160.4, false, 2, false, 0],
    ["Archgun", "Impact", -162, true, 3, true, 50],
  ];
  for (const [t, stat, valor, esNeg, buffs, conNeg, pct] of casos) {
    const g = calculateRivenGrade({ t }, stat, valor, esNeg, buffs, conNeg);
    assert.ok(Math.abs(Number(g.pct) - pct) <= 0.11, `${t} ${stat} ${valor}: ${g.pct}`);
  }
});

test("un corte medio no pasa por delante de un crítico mejor en el nombre", () => {
  const nombre = generateRivenName("Braton", [
    { name: "Slash", value: 195 },
    { name: "Critical Chance", value: 180 },
    { name: "Multishot", value: 100 },
  ], { t: "Rifle" }, 3, true, 8);
  assert.equal(nombre, "Braton Crita-satisus");
});

test("el escáner acepta en arch-gun el corte nuevo, a rango 8 y a rango 3", () => {
  state.weaponMap = { Imperator: { t: "Archgun" } };
  for (const corte of [222.7, 99.1]) {
    const v = RivenOCRService.validateRiven({
      weaponName: "Imperator",
      stats: [
        { name: "Slash", value: corte, isPositive: true },
        { name: "Critical Chance", value: 112.4, isPositive: true },
        { name: "Critical Damage", value: 90.1, isPositive: true },
        { name: "Zoom", value: -54.2, isPositive: false },
      ],
    });
    assert.deepEqual(v.issues, []);
  }
});
