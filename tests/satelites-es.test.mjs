import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizaTexto } from "../deploy/js/utils/inventory/busqueda_rejilla.js";
import { reliquiaDelTitulo, eraDelRotulo } from "../deploy/js/utils/vision/relic_grid.js";
import { parseVentaKiosco } from "../deploy/js/utils/inventory/ducat_kiosk.js";
import { leeCasillaTradeo, leeDialogoTradeo } from "../deploy/js/utils/vision/trade_post.js";

globalThis.document ??= { createElement: () => ({ getContext: () => null }) };
const { OCRService } = await import("../deploy/js/services/scanner/ocr.service.js");
const { state } = await import("../deploy/js/state.js");

const nombres = [];
for (const T of ["Lith", "Meso", "Neo", "Axi"]) {
  for (const L of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") for (let n = 1; n <= 20; n++) nombres.push(`${T} ${L}${n}`);
}
state.allRelicNames = nombres;
const matchRelic = (w) => OCRService.getRelicMatch(w);

const TRADABLES = {
  arcane_velocity: ["Arcane Velocity", "Velocidad Arcana", 5],
};

test("normalizaTexto quita tildes y espacios finales", () => {
  assert.equal(normalizaTexto("Neurópticas  "), "neuropticas");
});

test("eraDelRotulo trata RÉQUIEM igual que REQUIEM", () => {
  assert.equal(eraDelRotulo("RÉQUIEM"), eraDelRotulo("REQUIEM"));
});

test("reliquiaDelTitulo reconoce títulos en español e inglés", () => {
  assert.equal(reliquiaDelTitulo("RECOMPENSAS POSIBLES DE RELIQUIA LITH A1", matchRelic), "Lith A1");
  assert.equal(reliquiaDelTitulo("Meso C6 Relic - Possible Rewards", matchRelic), "Meso C6");
});

test("parseVentaKiosco pasa la palabra acentuada al resolver", () => {
  let recibidas = null;
  const resolver = (palabras) => {
    recibidas = palabras;
    return palabras.includes("Neurópticas") ? "Khora Prime Neuroptics" : null;
  };
  const items = parseVentaKiosco(["1 X Neurópticas de Khora Prime 45"], resolver);
  assert.deepEqual(recibidas, ["Neurópticas", "de", "Khora", "Prime"]);
  assert.deepEqual(items, [{ name: "Khora Prime Neuroptics", qty: 1, ducats: 45 }]);
});

test("leeDialogoTradeo parsea el diálogo en español como el de inglés", () => {
  const en = leeDialogoTradeo("You are offering:\nArcane Velocity\nand will receive from Tenno the following:\nPlatinum x 80\nOK CANCEL", { tradables: TRADABLES });
  const es = leeDialogoTradeo("ESTÁS OFRECIENDO\nVelocidad Arcana\nRECIBIRÁS\nLOS SIGUIENTES OBJETOS\nPlatino x 80\nACEPTAR", { tradables: TRADABLES });
  assert.deepEqual(es, en);
  assert.deepEqual(es, {
    doy: [{ tipo: "arcano", slug: "arcane_velocity", name: "Arcane Velocity", maxRank: 5, qty: 1 }],
    recibo: [{ tipo: "platino", name: "Platinum", qty: 80 }],
  });
});

test("leeCasillaTradeo reconoce platino en español", () => {
  assert.deepEqual(leeCasillaTradeo("PLATINO 120", { tradables: TRADABLES }), {
    tipo: "platino",
    name: "Platinum",
    qty: 120,
  });
});
