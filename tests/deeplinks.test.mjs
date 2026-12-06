import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.document = { getElementById: () => null, addEventListener: () => {}, querySelector: () => null };

const { aplicarCtx } = await import("../deploy/js/utils/deeplinks.js");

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
