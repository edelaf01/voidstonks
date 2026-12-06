import { test } from "node:test";
import assert from "node:assert/strict";
import { buildGoalPlan, buildGoalsPlans } from "../deploy/js/utils/inventory/goal_plan.js";

const setsDatabase = {
  "Gara Prime": ["Gara Prime Blueprint", "Gara Prime Chassis"],
  "Nidus Prime": ["Nidus Prime Blueprint", "Nidus Prime Neuroptics"],
};

const itemsDatabase = {
  "Gara Prime Chassis": [
    { relic: "Neo N20 Relic", tier: "Neo", rarity: "Rare", chance: 2 },
    { relic: "Meso P13 Relic", tier: "Meso", rarity: "Common", chance: 25 },
  ],
  "Nidus Prime Neuroptics": [
    { relic: "Lith N4 Relic", tier: "Lith", rarity: "Common", chance: 25 },
  ],
};

const baseDeps = {
  setsDatabase,
  itemsDatabase,
  primeInventory: {},
  relicCounts: {},
  relicSources: {
    "Meso P13": [{ location: "Io (Jupiter)", mission: "Defense", rotation: "A", chance: 10 }],
    "Neo N20": [{ location: "Ukko (Void)", mission: "Capture", rotation: "A", chance: 6 }],
  },
  relicStatusDB: {},
  fissures: [],
  getRequiredCount: () => 1,
};

test("buildGoalPlan devuelve null si el set no existe", () => {
  assert.equal(buildGoalPlan("Inexistente Prime", baseDeps), null);
});

test("buildGoalPlan cuenta el set construido y apunta al siguiente", () => {
  const plan = buildGoalPlan("Gara Prime", {
    ...baseDeps,
    primeInventory: { "Gara Prime Blueprint": 1, "Gara Prime Chassis": 1 },
  });
  assert.equal(plan.complete, false);
  assert.equal(plan.ownedSets, 1);
  assert.equal(plan.ownedParts, 0);
  assert.equal(plan.totalParts, 2);
  assert.deepEqual(
    plan.missing
      .map((m) => ({ part: m.part, needed: m.needed }))
      .sort((a, b) => a.part.localeCompare(b.part)),
    [
      { part: "Gara Prime Blueprint", needed: 1 },
      { part: "Gara Prime Chassis", needed: 1 },
    ],
  );
});

test("buildGoalPlan cuenta múltiples sets y el avance hacia el siguiente", () => {
  const plan = buildGoalPlan("Gara Prime", {
    ...baseDeps,
    primeInventory: { "Gara Prime Blueprint": 3, "Gara Prime Chassis": 2 },
  });
  assert.equal(plan.ownedSets, 2);
  assert.equal(plan.ownedParts, 1);
  assert.equal(plan.totalParts, 2);
  assert.equal(plan.missing.length, 1);
  assert.equal(plan.missing[0].part, "Gara Prime Chassis");
  assert.equal(plan.missing[0].needed, 1);
});

test("buildGoalPlan ordena las reliquias de partes faltantes y calcula status ready o none", () => {
  const plan = buildGoalPlan("Gara Prime", {
    ...baseDeps,
    primeInventory: { "Gara Prime Blueprint": 1 },
    relicCounts: { "Meso P13": 4 },
    fissures: [{ node: "Io (Jupiter)", type: "Capture", tier: "Meso", expiry: 9e12 }],
  });
  assert.equal(plan.complete, false);
  assert.equal(plan.status, "ready");
  assert.equal(plan.readyRelicCount, 1);
  assert.equal(plan.missing.length, 1);

  const [chassis] = plan.missing;
  assert.equal(chassis.part, "Gara Prime Chassis");
  assert.equal(chassis.status, "ready");
  assert.deepEqual(
    chassis.relics.map((r) => ({ relic: r.relic, status: r.status, owned: r.owned })),
    [
      { relic: "Meso P13", status: "ready", owned: 4 },
      { relic: "Neo N20", status: "none", owned: 0 },
    ],
  );
});

test("buildGoalPlan marca disponibilidad vaulted cuando la reliquia está en bóveda", () => {
  const plan = buildGoalPlan("Gara Prime", {
    ...baseDeps,
    primeInventory: { "Gara Prime Blueprint": 1 },
    relicSources: {
      "Meso P13": [{ location: "Io (Jupiter)", mission: "Capture", chance: 10 }],
    },
    relicStatusDB: { "Neo N20": "vaulted" },
  });
  const [activa, boveda] = plan.missing[0].relics;
  assert.equal(activa.relic, "Meso P13");
  assert.equal(activa.availability, "active");
  assert.equal(activa.vaulted, false);
  assert.equal(boveda.relic, "Neo N20");
  assert.equal(boveda.availability, "vaulted");
  assert.equal(boveda.vaulted, true);
});

test("buildGoalsPlans devuelve un plan por cada meta válida", () => {
  const plans = buildGoalsPlans(
    [{ set: "Gara Prime", added: 1 }, { set: "Inexistente Prime", added: 2 }, "Nidus Prime"],
    {
      ...baseDeps,
      primeInventory: { "Gara Prime Blueprint": 1, "Gara Prime Chassis": 1 },
    },
  );
  assert.deepEqual(plans.map((p) => p.setName), ["Gara Prime", "Nidus Prime"]);
  assert.equal(plans[0].ownedSets, 1);
  assert.equal(plans[1].complete, false);
});
