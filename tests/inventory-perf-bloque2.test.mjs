import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const BASE = new URL("../deploy/", import.meta.url);

const uiSrc = readFileSync(new URL("js/ui.js", BASE), "utf8");
const invSrc = readFileSync(new URL("js/ui.components/inventory/ui_inventory.js", BASE), "utf8");
const routesSrc = readFileSync(new URL("js/ui.components/farms/ui_farm_routes.js", BASE), "utf8");
const primeSrc = readFileSync(new URL("js/ui.components/inventory/ui_prime_inventory.js", BASE), "utf8");
const trackerSrc = readFileSync(new URL("js/ui.components/inventory/ui_set_tracker.js", BASE), "utf8");
const stylesCss = readFileSync(new URL("styles.css", BASE), "utf8");

if (!globalThis.localStorage) {
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
}
if (!globalThis.document) {
  globalThis.document = {
    createElement: () => ({ className: "", dataset: {}, innerHTML: "", parentNode: null }),
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
  };
}

const { state } = await import("../deploy/js/state.js");
const { relicRuns, goalMetaHtml } = await import("../deploy/js/ui.components/inventory/ui_inventory_goals.js");
const { filasGuardadas, creaPintorDeFilas, forgetRow } = await import("../deploy/js/ui.components/inventory/ui_inventory_filas.js");

test("relicRuns shares setStatCache and goalMetaHtml uses precomputedRuns without recomputing", () => {
  state.currentLang = "en";
  state.refinement = "Rad";
  state.squadSize = 4;
  state.setsDatabase = { "Mag Prime": ["Mag Prime Blueprint", "Mag Prime Chassis"] };
  state.primeInventory = { "Mag Prime Blueprint": 1 };
  state.relicsDatabase = {
    "Lith M1": [{ name: "Mag Prime Chassis", chance: 11 }],
    "Meso M2": [{ name: "Mag Prime Chassis", chance: 11 }],
  };

  const setStatCache = new Map();
  const r1 = relicRuns("Lith M1", 1, setStatCache);
  assert.equal(setStatCache.has("Mag Prime"), true);
  const r2 = relicRuns("Meso M2", 2, setStatCache);
  assert.equal(setStatCache.size, 1);
  assert.ok(r2.odds > r1.odds);

  const sentinel = {
    runs: 2.5,
    odds: 0.75,
    missing: [{ part: "Sentinel Prime Systems" }],
    bestSet: "Sentinel Prime",
    bestSetMissing: 1,
    bestSetTotal: 4,
    bestSetStarted: true,
  };
  const html = goalMetaHtml("Unknown Relic", 1, sentinel);
  assert.match(html, /Sentinel Prime/);
  assert.match(html, /2\.5/);
});

test("creaPintorDeFilas and forgetRow reuse unchanged rows and rebuild on count change or invalidation", () => {
  state.currentLang = "en";
  state.relicStatusDB = {};
  state.relicsDatabase = { "Lith M1": [{ name: "Mag Prime Chassis", chance: 11 }] };
  state.setsDatabase = { "Mag Prime": ["Mag Prime Blueprint", "Mag Prime Chassis"] };
  state.primeInventory = { "Mag Prime Blueprint": 1 };

  const cache = filasGuardadas("bloque2-key");
  cache.runs.set("Lith M1", {
    count: 2,
    val: {
      runs: 3,
      odds: 0.5,
      missing: [{ part: "Mag Prime Chassis" }],
      bestSet: "Cached Prime",
      bestSetMissing: 1,
      bestSetTotal: 4,
      bestSetStarted: true,
    },
  });

  const paint = creaPintorDeFilas("sets", cache.filas, cache.runs);
  const first = paint({ name: "Lith M1", count: 2 });
  assert.equal(first.dataset.count, "2");
  assert.match(first.innerHTML, /Cached Prime/);

  const reused = paint({ name: "Lith M1", count: 2 });
  assert.equal(reused, first);

  const rebuiltByCount = paint({ name: "Lith M1", count: 3 });
  assert.notEqual(rebuiltByCount, first);
  assert.equal(rebuiltByCount.dataset.count, "3");

  forgetRow("Lith M1");
  assert.equal(cache.filas.has("Lith M1"), false);
  assert.equal(cache.runs.has("Lith M1"), false);

  const rebuiltAfterForget = paint({ name: "Lith M1", count: 3 });
  assert.notEqual(rebuiltAfterForget, rebuiltByCount);
});

test("ui_inventory reuses valueMap, guards hidden chips and loader, and ui.js debounces handleInvSearch", () => {
  const renderStart = invSrc.indexOf("export async function renderInventory()");
  const hiddenGuardIdx = invSrc.indexOf('if (!listaInventarioALaVista("relics"))', renderStart);
  const chipsIdx = invSrc.indexOf("renderInvGoalChips();", renderStart);
  assert.ok(hiddenGuardIdx > renderStart && chipsIdx > hiddenGuardIdx);

  assert.match(invSrc, /const newHash = `\$\{inventorySignature\(state\.inventory\)\}\|\$\{rowCacheKey\}\|/);
  assert.match(invSrc, /const guardadas = filasGuardadas\(rowCacheKey\);/);
  assert.match(invSrc, /if \(list\.children\.length === 0\) \{\s*showLoadingIn\(list/);
  assert.match(invSrc, /const setStatCache = new Map\(\);[\s\S]*relicRuns\(name, count, setStatCache\)/);
  assert.match(invSrc, /creaPintorDeFilas\(goal, guardadas\.filas, guardadas\.runs\)/);
  assert.match(invSrc, /triggerPriceFetch\(filtered, valueMap\)/);
  assert.match(invSrc, /const stats = precomputedValues\?\.get\(rName\) \|\| await calculateRelicValue\(rName\);/);
  assert.match(invSrc, /forgetRow\(name\);/);
  assert.ok(!/olvidaFilas/.test(invSrc));
  assert.match(invSrc, /const runValues = new Map\(\);[\s\S]*compareByGoalSets\(\s*runValues\.get\(nombreDe\(a\)\),\s*runValues\.get\(nombreDe\(b\)\),/);
  assert.match(invSrc, /if \(el\.innerHTML !== html\) el\.innerHTML = html;/);

  assert.match(uiSrc, /let invSearchTimer = null;/);
  assert.match(uiSrc, /handleInvSearch:\s*\(val\)\s*=>\s*\{[\s\S]*clearTimeout\(invSearchTimer\);[\s\S]*setTimeout\(\(\) => \{ invSearchTimer = null; renderInventory\(\); \}, 120\);/);

  const invRowRule = stylesCss.slice(stylesCss.indexOf(".inv-row {"), stylesCss.indexOf(".inv-row {") + 260);
  assert.match(invRowRule, /transition:\s*background-color 0\.2s ease, border-color 0\.2s ease;/);
  const invBtnRule = stylesCss.slice(
    stylesCss.indexOf("#inventory-container button:not(.fr-go):not(.fr-head):not(.inv-stale-chip):not(.inv-card-btn)"),
    stylesCss.indexOf("#inventory-container button:not(.fr-go):not(.fr-head):not(.inv-stale-chip):not(.inv-card-btn)") + 450,
  );
  assert.match(invBtnRule, /transition:\s*background-color 0\.2s ease, color 0\.2s ease, border-color 0\.2s ease;/);
});

test("ui_farm_routes guards refresh on active host, ui_prime_inventory schedules routes without drop-shadow, and ui_set_tracker avoids double render", () => {
  assert.match(routesSrc, /function hasActiveRoutesHost\(\)/);
  assert.match(routesSrc, /el\.closest\?\.\("#mode-relic"\)/);
  assert.match(routesSrc, /if \(!hasActiveRoutesHost\(\)\) return;/);
  assert.match(routesSrc, /exposeGlobals\(\{ renderFarmRoutes, scheduleFarmRoutesRefresh \}, "ui\.components\/farms\/ui_farm_routes\.js"\);/);

  assert.match(primeSrc, /import \{ scheduleFarmRoutesRefresh \} from "\.\.\/farms\/ui_farm_routes\.js";/);
  assert.match(primeSrc, /scheduleFarmRoutesRefresh\(\);/);
  assert.ok(!/renderFarmRoutes\(/.test(primeSrc));
  const svgDecl = primeSrc.slice(primeSrc.indexOf("const TARGET_SVG_INLINE"), primeSrc.indexOf("const TARGET_SVG_INLINE") + 200);
  assert.ok(!/drop-shadow/.test(svgDecl));

  const minusBlock = trackerSrc.slice(trackerSrc.indexOf("btnMinus.onclick"), trackerSrc.indexOf("const btnPlus"));
  const plusBlock = trackerSrc.slice(trackerSrc.indexOf("btnPlus.onclick"), trackerSrc.indexOf("controlsDiv.appendChild"));
  assert.match(minusBlock, /const partSet = getSetName\(partName\);\s*if \(partSet === "Otros" \|\| state\.currentActiveSet !== partSet\) renderSetTracker\(\);/);
  assert.match(plusBlock, /const partSet = getSetName\(partName\);\s*if \(partSet === "Otros" \|\| state\.currentActiveSet !== partSet\) renderSetTracker\(\);/);

  const macroBlock = trackerSrc.slice(trackerSrc.indexOf("export function updateMacroTracker"), trackerSrc.indexOf("export function updateMacroTracker") + 450);
  assert.match(macroBlock, /const setParts = state\.setsDatabase\?\.\[setName\];/);
  assert.match(macroBlock, /\[\.\.\.setParts, `\$\{setName\} Set`\]/);
});
