import { test } from "node:test";
import assert from "node:assert/strict";
import { state } from "../deploy/js/state.js";

const { parseRelicName, resolveWeaponName, farmLinkHtml } = await import("../deploy/js/utils/farm_links.js");

test("parseRelicName normaliza y exige que la reliquia exista", () => {
  state.relicsDatabase = { "Axi A1 Relic": {} };
  assert.equal(parseRelicName("axi a1"), "Axi A1");
  assert.equal(parseRelicName("Lith Z9"), null);
  state.relicsDatabase = { "Requiem ETERNA": {} };
  assert.equal(parseRelicName("Requiem Eterna Relic"), "Requiem ETERNA");
});

test("resolveWeaponName ignora mayúsculas", () => {
  state.weaponMap = { Braton: {} };
  assert.equal(resolveWeaponName(" braton "), "Braton");
  assert.equal(resolveWeaponName("Nada"), null);
});

test("farmLinkHtml crea botón si resuelve y escapa si no", () => {
  state.relicsDatabase = { "Axi A1 Relic": {} };
  state.weaponMap = {};
  assert.match(farmLinkHtml("Axi A1"), /data-farm-kind="relic"/);
  assert.equal(farmLinkHtml("<b>"), "&lt;b&gt;");
});
