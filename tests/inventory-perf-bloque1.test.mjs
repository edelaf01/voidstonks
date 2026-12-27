import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const BASE = new URL("../deploy/", import.meta.url);

const liveSrc = readFileSync(new URL("js/ui.components/inventory/ui_inventory_live.js", BASE), "utf8");
const primeSrc = readFileSync(new URL("js/ui.components/inventory/ui_prime_inventory.js", BASE), "utf8");
const arcaneSrc = readFileSync(new URL("js/ui.components/inventory/ui_arcane_inventory.js", BASE), "utf8");
const invCss = readFileSync(new URL("css/components/inventory.css", BASE), "utf8");

test("ui_inventory_live avoids offsetWidth, gates live painting on visibility, and preserves contracts", () => {
  assert.ok(!/offsetWidth/.test(liveSrc));
  assert.match(liveSrc, /function isPartsListVisible\(/);
  assert.match(liveSrc, /price-live-tag/);
  assert.match(liveSrc, /if \(staleFilterOn\) llenaGruposDePrecio\(slug\)/);

  const paintLiveStart = liveSrc.indexOf("function paintLivePrice");
  const paintLiveEnd = liveSrc.indexOf("function paintStale");
  assert.ok(!/llenaGruposDePrecio/.test(liveSrc.slice(paintLiveStart, paintLiveEnd)));

  const initBody = liveSrc.slice(liveSrc.indexOf("async function initLivePrices"), liveSrc.indexOf("async function initLivePrices") + 700);
  assert.match(initBody, /catch/);
  assert.match(initBody, /liveHooked = false/);

  const toggleBody = liveSrc.slice(liveSrc.indexOf("export function toggleStaleFilter"), liveSrc.indexOf("export function toggleStaleFilter") + 900);
  assert.ok(!/renderPrimeInventory\(\)/.test(toggleBody));
  assert.match(toggleBody, /is-price-stale/);

  const chipBody = liveSrc.slice(liveSrc.indexOf("function refreshStaleChip"), liveSrc.indexOf("function refreshStaleChip") + 1200);
  assert.ok(!/style\.display = n > 0/.test(chipBody));
  assert.match(chipBody, /is-empty/);
  assert.match(chipBody, /staleChipWatching/);
});

test("ui_prime_inventory guards total updates and skips duplicate cached fetch", () => {
  assert.match(primeSrc, /export async function updatePrimeTotalValue\(\) \{\s*if \(!listaInventarioALaVista\("parts"\)\) return;/);
  assert.match(primeSrc, /escucha\("precio-pieza", \(\) => \{\s*if \(!listaInventarioALaVista\("parts"\)\) return;/);
  assert.match(primeSrc, /if \(!globalThis\.MEMORY_CACHE\?\.has\(slug\)\)/);
  assert.match(invCss, /\.inv-arc-row\s*\{[^}]*content-visibility:\s*auto;[^}]*contain-intrinsic-size:\s*auto 76px;/);
});

test("leeHistorialSets and guardaHistorialSets cache reads and invalidate on clear or external change", async () => {
  const store = new Map();
  let getCalls = 0;
  let setCalls = 0;
  globalThis.localStorage = {
    getItem(k) {
      getCalls++;
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      setCalls++;
      store.set(k, String(v));
    },
    removeItem(k) {
      store.delete(k);
    },
    clear() {
      store.clear();
    },
  };

  const { leeHistorialSets, guardaHistorialSets } = await import("../deploy/js/repositories/storage.repository.js");

  const first = { d: 100, p: { "Mag Prime": [50] } };
  guardaHistorialSets(first);
  assert.equal(setCalls, 1);

  guardaHistorialSets({ d: 100, p: { "Mag Prime": [50] } });
  assert.equal(setCalls, 1);

  const a = leeHistorialSets();
  const b = leeHistorialSets();
  assert.equal(a, b);
  assert.deepEqual(a, first);

  const external = { d: 101, p: { "Mag Prime": [60] } };
  store.set("vs_set_trend", JSON.stringify(external));
  const c = leeHistorialSets();
  assert.notEqual(c, a);
  assert.deepEqual(c, external);

  globalThis.localStorage.clear();
  assert.equal(leeHistorialSets(), null);
  assert.ok(getCalls >= 4);

  guardaHistorialSets(external);
  assert.equal(setCalls, 2);
});

test("cicloVault and momentoSets memoize results and recompute when inventory changes", async () => {
  const { state } = await import("../deploy/js/state.js");
  const { MEMORY_CACHE } = await import("../deploy/js/repositories/storage.repository.js");

  const now = Date.UTC(2026, 11, 27);
  const today = new Date(now).toISOString().slice(0, 10);

  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("tendencias") || u.includes("trends")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          updated: "2026-12-27T00:00:00Z",
          t: {
            mag_prime_set: { p: 100, p7: 80, v: 20, vc: { t: "resurgence_actual", d: "2026-12-01", h: today } },
            ash_prime_set: { p: 90, p7: 85, v: 10, vc: { t: "vault", d: today } },
          },
        }),
      };
    }
    if (u.includes("historial_sets.json")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          d: ["2026-11-29", "2026-12-06", "2026-12-13", "2026-12-20", "2026-12-27"],
          s: { "Mag Prime Set": [70, 75, 80, 90, 100] },
        }),
      };
    }
    if (u.includes("eventos_prime.json")) {
      return { ok: true, status: 200, json: async () => ({ _varzia: { fin: "2027-01-10T00:00:00Z" } }) };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  };

  state.setsDatabase = {
    "Mag Prime": ["Mag Prime Blueprint", "Mag Prime Chassis"],
    "Ash Prime": ["Ash Prime Blueprint"],
  };
  state.primeInventory = { "Mag Prime Blueprint": 1 };
  MEMORY_CACHE.set("mag_prime_set", 100);
  MEMORY_CACHE.set("ash_prime_set", 90);

  const { cicloVault, momentoSets } = await import("../deploy/js/services/inventory/inventory.service.js");

  const v1 = await cicloVault(now);
  const v2 = await cicloVault(now);
  assert.equal(v1, v2);
  assert.equal(v1.find((r) => r.slug === "mag_prime_set")?.propio, true);
  assert.equal(v1.find((r) => r.slug === "ash_prime_set")?.propio, false);

  state.primeInventory = { "Mag Prime Blueprint": 1, "Ash Prime Blueprint": 1 };
  const v3 = await cicloVault(now);
  assert.notEqual(v3, v1);
  assert.equal(v3.find((r) => r.slug === "ash_prime_set")?.propio, true);

  const m1 = await momentoSets(now);
  const m2 = await momentoSets(now);
  assert.equal(m1, m2);

  state.primeInventory = { "Mag Prime Blueprint": 2, "Ash Prime Blueprint": 1 };
  const m3 = await momentoSets(now);
  assert.notEqual(m3, m1);
});

test("ui_arcane_inventory debounces search and stats listener with skipFetch and patches modified row in place", () => {
  assert.match(arcaneSrc, /onArcaneStats\(\(\) => \{\s*clearTimeout\(statsTimer\);\s*statsTimer = setTimeout\(/);
  assert.match(arcaneSrc, /renderArcaneInventory\(\{ skipFetch: true \}\);\s*\}\s*\}, 200\);/);
  assert.match(arcaneSrc, /export function handleArcaneSearch\(val\) \{[\s\S]*clearTimeout\(searchTimer\);[\s\S]*setTimeout\([\s\S]*renderArcaneInventory\(\{ skipFetch: true \}\);[\s\S]*120\);/);
  assert.match(arcaneSrc, /row\.dataset\.slug = f\.slug;/);
  assert.match(arcaneSrc, /existingRow\.replaceWith\(pintaFila\(updatedRow, t\)\)/);
  assert.match(arcaneSrc, /if \(!skipFetch\) pendingFetch = true;/);
});
