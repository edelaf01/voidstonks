import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validaArcanos,
  mezclaArcanosInventario,
  sumaArcanosRecompensa,
  resumenInventarioArcanos,
  filtraYOrdenaArcanos,
  coleccionesParaInventario,
} from "../deploy/js/utils/inventory/arcanos_inventario.js";

test("validaArcanos acepta slugs y enteros >= 0 y rechaza entradas inválidas", () => {
  assert.deepEqual(validaArcanos({ arcane_energize: 19, molt_augmented: 0 }), { arcane_energize: 19, molt_augmented: 0 });
  assert.equal(validaArcanos([]), null);
  assert.equal(validaArcanos({ "Bad Slug!": 2 }), null);
  assert.equal(validaArcanos({ arcane_grace: -1 }), null);
  assert.equal(validaArcanos({ arcane_grace: 1.5 }), null);
  assert.equal(validaArcanos(JSON.parse('{"__proto__":1}')), null);
});

test("mezclaArcanosInventario actualiza páginas sin borrar otras e ignora inválidas", () => {
  const r1 = mezclaArcanosInventario({ arcane_grace: 5 }, [
    { slug: "arcane_energize", qty: 19 },
    { slug: "__proto__", qty: 3 },
    { slug: "bad slug", qty: 2 },
    { slug: "molt_augmented", qty: 0 },
  ]);
  assert.equal(r1.cambio, true);
  assert.deepEqual(r1.inventario, { arcane_grace: 5, arcane_energize: 19 });

  const r2 = mezclaArcanosInventario(r1.inventario, [{ slug: "arcane_energize", qty: 19 }]);
  assert.equal(r2.cambio, false);
});

test("resumenInventarioArcanos y filtraYOrdenaArcanos calculan totales, filtros y orden cerca", () => {
  const arcanes = {
    arcane_energize: { en: "Arcane Energize", es: "Energización Arcana", maxRank: 5, vosfor: 98 },
    secondary_encumber: { en: "Secondary Encumber", es: "Agobio Secundario", maxRank: 5, vosfor: 20 },
    arcane_ice: { en: "Arcane Ice", es: "Hielo Arcano", maxRank: 5, vosfor: 14 },
  };
  const veredictos = {
    arcane_energize: { bestAction: "sell_max", sell: 10, sellR5: 420 },
    secondary_encumber: { bestAction: "sell_max", sell: 4, sellR5: 50 },
    arcane_ice: { bestAction: "dissolve", sell: 1, sellR5: 10 },
  };
  const { filas, totales } = resumenInventarioArcanos(
    { arcane_energize: 19, secondary_encumber: 10, arcane_ice: 30 },
    arcanes,
    { veredictoDe: (s) => veredictos[s], lang: "es" },
  );
  assert.deepEqual(totales, { distintos: 3, copias: 59, platVendible: 230, vosforDisoluble: 420 });
  assert.deepEqual(filtraYOrdenaArcanos(filas, { filtro: "sell", orden: "cerca" }).map((f) => f.slug), ["arcane_energize", "secondary_encumber"]);
  assert.deepEqual(filtraYOrdenaArcanos(filas, { filtro: "dissolve" }).map((f) => f.slug), ["arcane_ice"]);
  assert.deepEqual(filtraYOrdenaArcanos(filas, { busqueda: "energizacion" }).map((f) => f.slug), ["arcane_energize"]);
});

test("coleccionesParaInventario valora mejor el pack que completa un R5 caro y no infla packs sin prima", () => {
  const data = {
    arcanes: {
      rare_a: { en: "Rare A", es: "Raro A", rarity: "RARE", maxRank: 5, vosfor: 98 },
      rare_b: { en: "Rare B", es: "Raro B", rarity: "RARE", maxRank: 5, vosfor: 20 },
    },
    packs: [
      { id: "p_a", en: "Pack A", es: "Pack A", items: ["rare_a"], rolls: [{ RARE: 1 }] },
      { id: "p_b", en: "Pack B", es: "Pack B", items: ["rare_b"], rolls: [{ RARE: 1 }] },
    ],
  };
  const stats = {
    rare_a: { pe: 10, pem: 420, v: 10, vm: 5, bb: 8, bbm: 400 },
    rare_b: { pe: 10, pem: 160, v: 10, vm: 5, bb: 8, bbm: 150 },
  };
  const deps = {
    getStat: (s) => stats[s],
    realizableR0: (st) => st.pe,
    realizableMax: (st) => st.pem,
    hasR5Market: () => true,
    effortPl: 2,
    evalUnit: (meta, st) => Math.max(st.pe - 2, (st.pem - 2) / 21),
    evalPack: (pack) => {
      const s = stats[pack.items[0]];
      const u = Math.max(s.pe - 2, (s.pem - 2) / 21);
      return { evPlat: Math.round(u * 10) / 10, evVosfor: 196, avgVolume: 15, ready: true, top: { slug: pack.items[0] } };
    },
  };

  const vacio = coleccionesParaInventario(data, {}, deps);
  assert.equal(vacio[0].extra, 0);
  assert.equal(vacio[0].evConInv, vacio[0].evBase);
  assert.equal(vacio[0].enInv, 0);
  assert.equal(vacio[0].total, 1);
  assert.equal(vacio[0].cerca, 0);
  assert.equal(vacio[0].evVosfor, 196);
  assert.equal(vacio[0].avgVolume, 15);
  assert.deepEqual(vacio[0].top, { slug: "rare_a", en: "Rare A", es: "Raro A", maxRank: 5, sellMax: 420 });

  const conInv = coleccionesParaInventario(data, { rare_a: 19, rare_b: 19 }, deps);
  assert.equal(conInv[0].id, "p_a");
  assert.ok(conInv[0].evConInv > conInv[0].evBase);
  assert.ok(conInv[0].extra > 0);
  assert.equal(conInv[0].enInv, 1);
  assert.equal(conInv[0].cerca, 1);
  assert.deepEqual(conInv[0].enProgreso[0], {
    slug: "rare_a", en: "Rare A", es: "Raro A", rem: 19, copiesMax: 21, faltan: 2, maxRank: 5, sellR5: 420,
  });
  const packB = conInv.find((c) => c.id === "p_b");
  assert.equal(packB.extra, 0);
  assert.equal(packB.enProgreso.length, 0);
});

test("coleccionesParaInventario ordena enProgreso por ganancia marginal antes que por copias faltantes", () => {
  const data = {
    arcanes: {
      caro: { en: "Arcane Expensive", es: "Caro", rarity: "RARE", maxRank: 5, vosfor: 98 },
      barato: { en: "Arcane Cheap", es: "Barato", rarity: "COMMON", maxRank: 5, vosfor: 14 },
    },
    packs: [
      { id: "p", en: "Pack", es: "Pack", items: ["caro", "barato"], rolls: [{ RARE: 0.5, COMMON: 0.5 }] },
    ],
  };
  const stats = {
    caro: { pe: 10, pem: 420, v: 10, vm: 5, bb: 8, bbm: 400 },
    barato: { pe: 2, pem: 50, v: 10, vm: 5, bb: 1, bbm: 45 },
  };
  const deps = {
    getStat: (s) => stats[s],
    realizableR0: (st) => st.pe,
    realizableMax: (st) => st.pem,
    hasR5Market: () => true,
    effortPl: 2,
    evalUnit: (meta, st) => Math.max(st.pe - 2, (st.pem - 2) / 21),
    evalPack: () => ({ evPlat: 10, ready: true }),
  };
  const [pack] = coleccionesParaInventario(data, { caro: 18, barato: 20 }, deps);
  assert.deepEqual(pack.enProgreso.map((x) => x.slug), ["caro", "barato"]);
});

test("sumaArcanosRecompensa suma copias a existentes y nuevos e ignora entradas inválidas", () => {
  const res = sumaArcanosRecompensa(
    { arcane_energize: 2 },
    [
      { name: "Arcane Energize", slug: "arcane_energize", qty: 1 },
      { name: "Primary Merciless", slug: "primary_merciless", qty: 3 },
      { name: "Bad", slug: "__proto__", qty: 2 },
    ],
  );
  assert.deepEqual(res.inventario, { arcane_energize: 3, primary_merciless: 3 });
  assert.deepEqual(res.añadidas, ["Arcane Energize", "Primary Merciless ×3"]);
});
