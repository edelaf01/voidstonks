import { test } from "node:test";
import assert from "node:assert/strict";
import { TEXTS } from "../deploy/js/assets/texts.js";
import { armaMensajeLFG, chatLink, chatLine, squadTag, textoReliquia } from "../deploy/js/utils/chat_link.js";

test("las piezas de componente pierden el «Blueprint» entero", () => {
  assert.equal(chatLink("Zephyr Prime Systems Blueprint"), "[Zephyr Prime Systems]");
  assert.equal(chatLink("Caliban Prime Chassis Blueprint"), "[Caliban Prime Chassis]");
  assert.equal(chatLink("Ash Prime Neuroptics Blueprint"), "[Ash Prime Neuroptics]");
  assert.equal(chatLink("Odonata Prime Harness Blueprint"), "[Odonata Prime Harness]");
  assert.equal(chatLink("Helios Prime Cerebrum Blueprint"), "[Helios Prime Cerebrum]");
});

test("el plano del set deja «Blueprint» FUERA del corchete", () => {
  assert.equal(chatLink("Hydroid Prime Blueprint"), "[Hydroid Prime] Blueprint");
  assert.equal(chatLink("Dual Zoren Prime Blueprint"), "[Dual Zoren Prime] Blueprint");
});

test("lo que ya enlaza no se toca", () => {
  assert.equal(chatLink("Bronco Prime Barrel"), "[Bronco Prime Barrel]");
  assert.equal(chatLink("Dual Zoren Prime Handle"), "[Dual Zoren Prime Handle]");
  assert.equal(chatLink("Vadarya Prime Stock"), "[Vadarya Prime Stock]");
  assert.equal(chatLink("Lith A8 Relic"), "[Lith A8 Relic]");
});

test("un nombre vacío no deja unos corchetes sueltos en la línea", () => {
  assert.equal(chatLink(""), "");
  assert.equal(chatLink(null), "");
});

test("la línea lleva el precio solo cuando se sabe", () => {
  assert.equal(chatLine("Zephyr Prime Systems Blueprint", 35), "[Zephyr Prime Systems] 35 :platinum:");
  assert.equal(chatLine("Hydroid Prime Blueprint", 20), "[Hydroid Prime] Blueprint 20 :platinum:");
  assert.equal(chatLine("Bronco Prime Barrel", 0), "[Bronco Prime Barrel]");
});

test("el hueco de escuadra dice cuántos sois, no cuántos faltan", () => {
  assert.equal(squadTag(1), "3/4");
  assert.equal(squadTag(2), "2/4");
  assert.equal(squadTag(3), "1/4");
});

test("la reliquia se escribe igual en los dos idiomas de la app, con su refinamiento", () => {
  const datos = { activity: "radshare", count: 2, extra: "axi a24", selects: { "lfg-radshare-ref": "Flawless" } };
  assert.equal(armaMensajeLFG(datos, TEXTS.es), "H [Reliquia Axi A24] Impecable 2/4");
  assert.equal(armaMensajeLFG(datos, TEXTS.en), "H [Axi A24 Relic] Flawless 2/4");
  assert.equal(armaMensajeLFG({ ...datos, selects: {} }, TEXTS.es), "H [Reliquia Axi A24] Radiante 2/4");
  assert.equal(textoReliquia("", "Intact", TEXTS.es), "[RELIQUIA] Intacta");
});

test("quien busca hueco no dice cuántos son ni pide papeles", () => {
  const datos = { activity: "eidolon", count: 1, roles: ["Volt"], selects: { "lfg-eidolon-runs": "3x3" } };
  assert.match(armaMensajeLFG(datos, TEXTS.es), /^H .* 3x3 LF Volt 3\/4$/);
  assert.match(armaMensajeLFG({ ...datos, hueco: true }, TEXTS.es), /^LFG .* 3x3$/);
});

test("fuera de rango o sin valor se queda en un hueco válido", () => {
  assert.equal(squadTag(4), "1/4", "no pueden faltar 4: tú ya estás");
  assert.equal(squadTag(0), "3/4");
  assert.equal(squadTag(undefined), "3/4");
});
