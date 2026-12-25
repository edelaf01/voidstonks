import assert from "node:assert/strict";
import { optionalSource } from "./_helpers/optional-source.mjs";

const WORKER = new URL("../workers/api/worker.js", import.meta.url);
const { missing, test } = optionalSource(WORKER);
const worker = missing ? null : (await import(WORKER)).default;

const lado = (type) => ({ faction: "Corpus", reward: type ? { items: [], countedItems: [{ type, key: type, count: 1 }] } : null });
const invasion = (node, ataque, defensa) => ({ id: node, node, attacker: lado(ataque), defender: lado(defensa), completion: 40, completed: false });

test("las invasiones dejan pasar piezas Wraith y Vandal y catalizadores, y no el resto", async (t) => {
  const recibidas = [
    invasion("Wraith", null, "Karak Wraith Barrel"),
    invasion("Vandal", "Snipetron Vandal Receiver", "Sheev Blueprint"),
    invasion("Catalizador", "Orokin Catalyst Blueprint", null),
    invasion("Nada", "Fieldron", "Detonite Injector"),
  ];
  const { fetch, caches } = globalThis;
  t.after(() => Object.assign(globalThis, { fetch, caches }));
  globalThis.fetch = async () => new Response(JSON.stringify(recibidas));
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  const res = await worker.fetch(new Request("https://api.test/?type=invasions"), {}, { waitUntil() {} });
  const salen = await res.json();
  assert.deepEqual(salen.map((i) => [i.node, i.importantSides]), [["Wraith", ["defender"]], ["Vandal", ["attacker"]], ["Catalizador", ["attacker"]]]);
  assert.deepEqual(salen[1].attackerItems, [{ name: "Snipetron Vandal Receiver", count: 1 }]);
});
