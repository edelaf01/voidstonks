import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeRivenCtx, encodeRivenHash, parseRivenCtx, parseRivenHash } from "../deploy/js/utils/riven_link.js";
import { parseTabHash } from "../deploy/js/utils/tab_hash.js";

test("ida y vuelta de tirada completa y formato esperado", () => {
  const roll = {
    weapon: "Torid",
    rank: 8,
    polarity: "V",
    rolls: 12,
    mr: 16,
    stats: [
      { name: "Crit Chance", value: 120.5, isPositive: true },
      { name: "Multishot", value: 90, isPositive: true },
      { name: "Zoom", value: -40, isPositive: false },
    ],
  };

  const hash = encodeRivenHash(roll);
  assert.equal(hash, "#riven/Torid~1~8~V~12~16~critical_chance~120.5~multishot~90~-zoom~40");

  const parsed = parseRivenHash(hash);
  assert.deepEqual(parsed, {
    weapon: "Torid",
    roll: {
      weapon: "Torid",
      rank: 8,
      polarity: "V",
      rolls: 12,
      mr: 16,
      stats: [
        { slug: "critical_chance", name: "Crit Chance", value: 120.5, isPositive: true },
        { slug: "multishot", name: "Multishot", value: 90, isPositive: true },
        { slug: "zoom", name: "Zoom", value: -40, isPositive: false },
      ],
    },
  });
});

test("ida y vuelta con nombres con espacios, & y apóstrofos y slugs con /", () => {
  const casos = [
    {
      weapon: "Silva & Aegis Prime",
      rank: 0,
      polarity: "-",
      rolls: 0,
      mr: 8,
      stats: [
        { name: "Damage", value: 165.4, isPositive: true },
        { name: "Fire Rate / Attack Speed", value: 55.2, isPositive: true },
        { name: "Crit Damage", value: 95, isPositive: true },
      ],
    },
    {
      weapon: "Reaper's Prime",
      rank: 5,
      polarity: "None",
      rolls: 140,
      mr: 14,
      stats: [
        { slug: "critical_chance", value: 210, isPositive: true },
        { slug: "range", value: 2.8, isPositive: true },
        { slug: "impact_damage", value: -88.5, isPositive: false },
      ],
    },
  ];

  for (const c of casos) {
    const hash = encodeRivenHash(c);
    assert.ok(hash && hash.startsWith("#riven/"));
    const tabState = parseTabHash(hash, ["riven"]);
    assert.equal(tabState.tab, "riven");
    const parsed = parseRivenCtx(tabState.ctx);
    assert.equal(parsed.weapon, c.weapon);
    assert.equal(parsed.roll.rank, c.rank);
    assert.equal(parsed.roll.polarity, c.polarity);
    assert.equal(parsed.roll.rolls, c.rolls);
    assert.equal(parsed.roll.mr, c.mr);
    assert.equal(parsed.roll.stats.length, c.stats.length);
  }
});

test("enlace antiguo solo con arma sigue devolviendo solo el arma", () => {
  assert.deepEqual(parseRivenHash("#riven/Torid"), { weapon: "Torid", roll: null });
  assert.deepEqual(parseRivenHash("#riven/Silva%20%26%20Aegis%20Prime"), { weapon: "Silva & Aegis Prime", roll: null });
  assert.deepEqual(parseRivenCtx("Kuva Bramma"), { weapon: "Kuva Bramma", roll: null });
});

test("tiradas inválidas abren solo el arma y encodeRivenCtx las rechaza", () => {
  const invalidos = [
    "Torid~2~8~V~12~16~critical_chance~120~multishot~90",
    "Torid~1~9~V~12~16~critical_chance~120~multishot~90",
    "Torid~1~4.5~V~12~16~critical_chance~120~multishot~90",
    "Torid~1~8~X~12~16~critical_chance~120~multishot~90",
    "Torid~1~8~V~-1~16~critical_chance~120~multishot~90",
    "Torid~1~8~V~12~7~critical_chance~120~multishot~90",
    "Torid~1~8~V~12~17~critical_chance~120~multishot~90",
    "Torid~1~8~V~12~16~critical_chance~120",
    "Torid~1~8~V~12~16~critical_chance~120~-zoom~40",
    "Torid~1~8~V~12~16~critical_chance~120~multishot~90~critical_damage~80~toxin_damage~70",
    "Torid~1~8~V~12~16~critical_chance~120~multishot~90~-zoom~40~-impact_damage~50",
    "Torid~1~8~V~12~16~inventado~120~multishot~90",
    "Torid~1~8~V~12~16~critical_chance~120~critical_chance~90",
    "Torid~1~8~V~12~16~critical_chance~120~multishot~90~-critical_chance~40",
    "Torid~1~8~V~12~16~critical_chance~120~multishot~90~-toxin_damage~40",
    "Torid~1~8~V~12~16~critical_chance~0~multishot~90",
    "Torid~1~8~V~12~16~critical_chance~-10~multishot~90",
    "Torid~1~8~V~12~16~critical_chance~1500~multishot~90",
    "Torid~1~8~V~12~16~critical_chance~NaN~multishot~90",
    "Torid~1~8~V~12~16~critical_chance~120~multishot",
  ];

  for (const ctx of invalidos) {
    assert.deepEqual(parseRivenCtx(ctx), { weapon: "Torid", roll: null }, ctx);
  }

  assert.equal(parseRivenHash("#riven/~1~8~V~12~16~critical_chance~120~multishot~90"), null);
  assert.equal(encodeRivenCtx({ weapon: "Torid", stats: [{ name: "Crit Chance", value: 120 }] }), null);
  assert.equal(encodeRivenCtx({ weapon: "", stats: [{ name: "Crit Chance", value: 120 }, { name: "Multishot", value: 90 }] }), null);
  assert.equal(encodeRivenCtx({ weapon: "Torid", stats: [{ name: "Crit Chance", value: 0 }, { name: "Multishot", value: 90 }] }), null);
});

test("tiradas desconocidas viajan como - y vuelven como null, manteniendo 0", () => {
  const base = {
    weapon: "Torid",
    rank: 8,
    polarity: "V",
    mr: 16,
    stats: [
      { name: "Crit Chance", value: 120.5, isPositive: true },
      { name: "Multishot", value: 90, isPositive: true },
    ],
  };

  const hashNull = encodeRivenHash({ ...base, rolls: null });
  assert.equal(hashNull, "#riven/Torid~1~8~V~-~16~critical_chance~120.5~multishot~90");
  assert.equal(parseRivenHash(hashNull).roll.rolls, null);

  const hashZero = encodeRivenHash({ ...base, rolls: 0 });
  assert.equal(hashZero, "#riven/Torid~1~8~V~0~16~critical_chance~120.5~multishot~90");
  assert.equal(parseRivenHash(hashZero).roll.rolls, 0);

  assert.deepEqual(parseRivenCtx("Torid~1~8~V~~16~critical_chance~120.5~multishot~90"), { weapon: "Torid", roll: null });
  assert.deepEqual(parseRivenCtx("Torid~1~8~V~abc~16~critical_chance~120.5~multishot~90"), { weapon: "Torid", roll: null });
});
