import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.document = { getElementById: () => null, addEventListener: () => {}, querySelector: () => null };

const { state } = await import("../deploy/js/state.js");
const { aplicarCtx, navegarA, urlCompartible } = await import("../deploy/js/utils/deeplinks.js");

test("aplicarCtx en rivens y farms llama a los globales expuestos", async () => {
  const vistos = [];
  globalThis.selectRivenWeapon = (c) => vistos.push(["riven", c]);
  globalThis.switchFarmsSubview = (c) => vistos.push(["farms", c]);
  aplicarCtx("riven", "Braton");
  aplicarCtx("bounties", "traders");
  aplicarCtx("bounties", "otra");
  await Promise.resolve();
  assert.deepEqual(vistos, [["riven", "Braton"], ["farms", "traders"]]);
});

test("navegarA con tirada de riven deja el hash solo con el arma y carga la tirada tras abrir el modal", async () => {
  const prevTab = state.activeTab;
  const prevLoc = globalThis.location;
  const prevHist = globalThis.history;
  const prevDoc = globalThis.document;
  const ctx = "Torid~1~8~V~12~16~critical_chance~120.5~multishot~90~-zoom~40";
  const orden = [];

  try {
    state.activeTab = "riven";
    globalThis.location = {
      hash: `#riven/${encodeURIComponent(ctx)}`,
      href: `https://voidstonks.com/#riven/${encodeURIComponent(ctx)}`,
    };
    globalThis.history = {
      replaceState: (_s, _t, url) => { globalThis.location.hash = url; },
      pushState: (_s, _t, url) => { globalThis.location.hash = url; },
    };
    globalThis.switchTab = (t) => { state.activeTab = t; };
    globalThis.selectRivenWeapon = async (w) => { orden.push(["select", w]); };
    globalThis.openGradingModal = async () => { orden.push(["open"]); };
    globalThis.loadRivenRollFromLink = (r) => { orden.push(["load", r.weapon, r.rank, r.polarity, r.rolls, r.mr, r.stats.length]); };

    navegarA({ tab: "riven", ctx });
    await new Promise((r) => setTimeout(r, 0));

    assert.equal(globalThis.location.hash, "#riven/Torid");
    assert.deepEqual(orden, [
      ["select", "Torid"],
      ["open"],
      ["load", "Torid", 8, "V", 12, 16, 3],
    ]);

    globalThis.document = { ...prevDoc, documentElement: { dataset: { shell: "desktop" } } };
    globalThis.location = { href: "http://voidstonks.localhost:8080/?shell=desktop#riven/Torid", hash: "#riven/Torid" };
    assert.equal(urlCompartible("#riven/Torid"), "https://voidstonks.com/#riven/Torid");

    globalThis.document = { ...prevDoc, documentElement: { dataset: {} } };
    globalThis.location = { href: "https://example.test/app/#riven/Torid", hash: "#riven/Torid" };
    assert.equal(urlCompartible("#riven/Torid"), "https://example.test/app/#riven/Torid");
  } finally {
    state.activeTab = prevTab;
    globalThis.location = prevLoc;
    globalThis.history = prevHist;
    globalThis.document = prevDoc;
  }
});
