import assert from "node:assert/strict";
import { test } from "node:test";
import { ARROZAL_HELP_TEXTS } from "../deploy/js/assets/arrozal_help_texts.js";
import {
  createHelpState,
  dismissHelpHint,
  formatLiveStatValue,
  HELP_MILESTONES,
  HELP_STAT_META,
  HELP_STAT_ORDER,
  HELP_STORAGE_KEY,
  liveStatSummary,
  migrateHelpState,
  muteHelpHints,
  nextHelpHint,
  resetHelpHints,
  sanitizeHelpState,
} from "../deploy/js/utils/arrozal/help.js";
import { partidaNueva } from "../deploy/js/utils/arrozal/motor.js";

const EMOJI_RE = /\p{Extended_Pictographic}/u;

function collectKeys(obj, prefix = "") {
  const keys = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      keys.push(...collectKeys(v, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

function collectStrings(obj) {
  const out = [];
  for (const v of Object.values(obj)) {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) out.push(...v.filter((x) => typeof x === "string"));
    else if (v && typeof v === "object") out.push(...collectStrings(v));
  }
  return out;
}

test("migrateHelpState keeps fresh players active and quiets veterans", () => {
  const fresh = partidaNueva(1000);
  const sFresh = migrateHelpState(null, fresh, 1000);
  assert.equal(HELP_STORAGE_KEY, "vs_arrozal_help");
  assert.equal(sFresh.v, 1);
  assert.equal(sFresh.m, 0);
  assert.equal(sFresh.s, 0);
  assert.equal(sFresh.d, 0);

  const vetForma = { ...partidaNueva(1000), formas: 1 };
  assert.equal(migrateHelpState(null, vetForma, 1000).m, 1);

  const vetRank = { ...partidaNueva(1000), rango: 15, terrenos: { casa: 4, lua: 4 } };
  assert.equal(migrateHelpState(null, vetRank, 1000).m, 1);

  const kept = migrateHelpState({ v: 1, s: 5, d: 5, m: 0, t: 42 }, vetForma, 999);
  assert.deepEqual(kept, { v: 1, s: 5, d: 5, m: 0, t: 42 });
});

test("bitmask lifecycle stays compact and skips completed milestones", () => {
  const e = partidaNueva(1000);
  let st = createHelpState(1000);
  assert.ok(JSON.stringify(st).length <= 45);

  const first = nextHelpHint(e, st);
  assert.equal(first.hint?.id, "board_base");
  assert.equal(first.completedMask, 0);

  st = dismissHelpHint(st, first.hint.bit, 2000);
  assert.equal(st.s & 1, 1);
  assert.equal(st.d & 1, 1);
  assert.equal(nextHelpHint(e, st).hint, null);

  e.edificios.G = 2;
  e.cosechas.G = 3;
  e.vida = 50;
  const freshSt = createHelpState(3000);
  const skipped = nextHelpHint(e, freshSt);
  assert.equal(skipped.completedMask & 1, 1);
  assert.equal(skipped.hint?.id, "orders_visitors");

  const muted = muteHelpHints(freshSt, true, 4000);
  assert.equal(muted.m, 1);
  assert.equal(nextHelpHint(e, muted).hint, null);

  const reset = resetHelpHints(5000);
  assert.deepEqual(reset, { v: 1, s: 0, d: 0, m: 0, t: 5000 });
  assert.deepEqual(sanitizeHelpState({ v: 1, s: 4096, d: -1, m: 9, t: NaN }), { v: 1, s: 0, d: 0, m: 0, t: 0 });
});

test("liveStatSummary reflects Paddy real math and caps", () => {
  const e = partidaNueva(1000);
  e.edificios.G = 5;
  e.mejoras.silo = 1;
  e.sindicato = { id: "loka", cargas: 3, t: 1000 };
  e.mods.owned = { blind_rage: 1, corrosive_projection: 1 };
  e.mods.ranks = { blind_rage: 5, corrosive_projection: 5 };
  e.mods.configs[0].aura = "corrosive_projection";
  e.mods.configs[0].slots[0] = "blind_rage";
  e.relicMarket.traces = 45;
  e.relicMarket.ducats = 120;
  e.hybrids.codex = ["kuva_spore"];
  e.hybrids.equipped = ["kuva_spore"];
  e.steelPath.essence = 20;
  e.steelPath.shards = { crimson: 2 };
  e.steelPath.tauShards = { azure: 1 };
  e.steelPath.equipped = [{ color: "crimson", tau: false }, null, null, null, null];

  const snap = liveStatSummary(e);
  assert.equal(snap.siloHours, 48);
  assert.ok(snap.offlineBonus >= 0.35);
  assert.ok(snap.buildingCost >= -0.25);
  assert.ok(snap.voidRecharge >= -0.6);

  assert.match(formatLiveStatValue(e, "offlineBonus"), /% \(48 h\)$/);
  assert.equal(formatLiveStatValue(e, "siloCap"), "48 h");
  assert.match(formatLiveStatValue(e, "grain"), /\/min\)$/);
  assert.match(formatLiveStatValue(e, "voidTraces"), /^45\/\d+$/);
  assert.equal(formatLiveStatValue(e, "ducats"), "120");
  assert.equal(formatLiveStatValue(e, "hybridsCodex"), "1/18 (1/2)");
  assert.match(formatLiveStatValue(e, "steelEssence"), /^20 \(\+\d+%\)$/);
  assert.equal(formatLiveStatValue(e, "archonShards"), "1/5 (3)");
});

test("ARROZAL_HELP_TEXTS has ES/EN parity, 28 stats, 12 hints, and zero emojis", () => {
  assert.equal(HELP_STAT_ORDER.length, 28);
  assert.equal(HELP_MILESTONES.length, 12);
  assert.deepEqual(collectKeys(ARROZAL_HELP_TEXTS.es), collectKeys(ARROZAL_HELP_TEXTS.en));

  for (const lang of ["es", "en"]) {
    const t = ARROZAL_HELP_TEXTS[lang];
    for (const key of HELP_STAT_ORDER) {
      assert.ok(HELP_STAT_META[key], `missing meta for ${key}`);
      assert.ok(Array.isArray(t.stats[key]) && t.stats[key].length === 3, `missing stat ${lang}.${key}`);
    }
    for (const ms of HELP_MILESTONES) {
      assert.equal(typeof t.hints[ms.id], "string", `missing hint ${lang}.${ms.id}`);
    }
    for (const str of collectStrings(t)) {
      assert.equal(EMOJI_RE.test(str), false, `emoji found in ${lang}: ${str}`);
    }
  }
});
