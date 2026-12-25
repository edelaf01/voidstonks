import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

const guardado = new Map();
globalThis.localStorage = { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, String(v)), removeItem: (k) => guardado.delete(k) };

const { state } = await import("../deploy/js/state.js");
const { leeSoloH } = await import("../deploy/js/utils/preguntas/lfg_jerga.js");
const { ajustesDeLFG, guardaMensaje, mensajeDeLFG, reliquiasPropias, ultimosMensajes } = await import("../deploy/js/services/lfg.service.js");

const radshare = (extra) => ({ activity: "radshare", count: 1, roles: [], selects: { "lfg-radshare-ref": "Rad" }, extra });
const opcion = (lfg, texto) => ajustesDeLFG(lfg).flatMap((g) => g.opciones).find((o) => o.texto === texto);

beforeEach(() => {
  guardado.clear();
  state.currentLang = "es";
});

test("las reliquias propias salen por cantidad y por era, con su nombre del juego", () => {
  state.allRelicNames = ["Axi A2", "Axi A24", "Meso K9"];
  state.inventory = [{ name: "AXI A24 Relic", count: 3 }, { name: "Meso K9", count: 9 }, { name: "Axi A2", count: 5 }, { name: "Neo Z99", count: 7 }];
  const base = leeSoloH("h").objs[0];
  assert.deepEqual(reliquiasPropias(base).map((o) => [o.lfg.extra, o.cantidad]), [["Meso K9", 9], ["Axi A2", 5], ["Axi A24", 3]]);
  assert.equal(mensajeDeLFG(reliquiasPropias(base, "axi")[0]), "H [Reliquia Axi A2] Radiante 3/4");
  assert.equal(mensajeDeLFG(base), "");
});

test("guarda los tres últimos sin repetir y descarta lo que no vale", () => {
  for (const r of ["Axi A1", "Axi A2", "Axi A3", "Axi A4", "Axi A3"]) guardaMensaje(radshare(r));
  assert.deepEqual(ultimosMensajes().map((o) => o.lfg.extra), ["Axi A3", "Axi A4", "Axi A2"]);
  guardaMensaje(radshare(""));
  assert.equal(ultimosMensajes().length, 3);
  guardado.set("vs:lfg:ultimos", JSON.stringify([null, { activity: "toString" }, { ...radshare("Axi A1"), count: 9 }, { ...radshare("Axi A1"), selects: { "lfg-radshare-ref": "x" } }, radshare("Axi A5")]));
  assert.deepEqual(ultimosMensajes().map((o) => o.lfg.extra), ["Axi A5"]);
  guardado.set("vs:lfg:ultimos", "{roto");
  assert.deepEqual(ultimosMensajes(), []);
});

test("cada chip rehace el mensaje sin tocar los datos de antes", () => {
  const lfg = radshare("Axi A24");
  const pulsa = (...textos) => mensajeDeLFG({ k: "lfg", lfg: textos.reduce((d, x) => opcion(d, x).cambio, lfg) });
  assert.equal(pulsa("2", "Exc"), "H [Reliquia Axi A24] Excepcional 2/4");
  assert.equal(pulsa("EN"), "H [Axi A24 Relic] Radiant 3/4");
  assert.equal(pulsa("Busco hueco"), "LFG [Reliquia Axi A24] Radiante");
  assert.equal(pulsa("Busco hueco", "Anfitrión"), "H [Reliquia Axi A24] Radiante 3/4");
  assert.deepEqual(lfg, radshare("Axi A24"));
});

test("solo ofrece los ajustes que tiene cada actividad", () => {
  const datos = (activity) => ({ activity, count: 1, roles: [], selects: {}, extra: "" });
  assert.ok(opcion(datos("circuit"), "SP"));
  assert.ok(opcion(datos("eda"), "Élite"));
  assert.equal(opcion(datos("sortie"), "SP"), undefined);
  assert.equal(opcion(datos("sortie"), "Rad"), undefined);
  assert.ok(opcion(datos("icebind"), "5"));
});
