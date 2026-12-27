import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installFakeDocument, FakeCanvas } from "./_helpers/fake-canvas.mjs";
import { decodePng } from "./_helpers/png.mjs";

installFakeDocument();
const { OCRService } = await import("../deploy/js/services/scanner/ocr.service.js");
const { emparejaArcano, filaArcano, esContextoArcanos, isRankedArcanesContext, CONSOLE_ARCANES_GRID_WIDTH, tirasDeNombreArcano, rejillaArcanos, paginaArcanosBasura, fusionaPaginaArcanos, mismaListaArcanos, inventoryArcaneCell } = await import("../deploy/js/utils/inventory/arcanos_disolucion.js");
const { firmaTexto, mismoTexto } = await import("../deploy/js/utils/vision/frame_hash.js");

test("esContextoArcanos", () => {
  assert.equal(esContextoArcanos("ARCANE_DISSOLUTION"), true);
  assert.equal(esContextoArcanos("INVENTORY_ARCANES"), true);
  assert.equal(esContextoArcanos("ARCANES_CONSOLE"), true);
  assert.equal(esContextoArcanos("INVENTORY"), false);
  assert.equal(esContextoArcanos(undefined), false);
  assert.equal(isRankedArcanesContext("INVENTORY_ARCANES"), true);
  assert.equal(isRankedArcanesContext("ARCANES_CONSOLE"), true);
  assert.equal(isRankedArcanesContext("ARCANE_DISSOLUTION"), false);
  assert.equal(CONSOLE_ARCANES_GRID_WIDTH, 0.595);
});

const tradables = {
  "arcane_camisado": ["Arcane Camisado", "Camisado Arcano", 5],
  "arcane_concentration": ["Arcane Concentration", "Concentración Arcana", 5],
  "arcane_consequence": ["Arcane Consequence", "Consecuencia Arcana", 5],
  "akimbo_slip_shot": ["Akimbo Slip Shot", "Akimbo Slip Shot", 5]
};

const similitud = (a, b) => OCRService.similarityOCR(a, b);

test("emparejaArcano: OCR cases", () => {
  assert.equal(emparejaArcano("Arcane Camisado", tradables, similitud)?.slug, "arcane_camisado");
  assert.equal(emparejaArcano("Arcane\nConcentration", tradables, similitud)?.slug, "arcane_concentration");
  assert.equal(emparejaArcano("Arcane Consequenc", tradables, similitud)?.slug, "arcane_consequence");
  assert.equal(emparejaArcano("Arcane Concentration", tradables, similitud)?.slug, "arcane_concentration");
  assert.equal(emparejaArcano("ee 4 ,,", tradables, similitud), null);
});

test("emparejaArcano: una palabra genérica compartida por varios arcanos devuelve null", () => {
  const varios = {
    arcane_ice: ["Arcane Ice", "Hielo Arcano", 5],
    arcane_grace: ["Arcane Grace", "Gracia Arcana", 5],
    secondary_surge: ["Secondary Surge", "Oleada Secundaria", 5],
    secondary_outburst: ["Secondary Outburst", "Estallido Secundario", 5],
  };
  assert.equal(emparejaArcano("ARCANE", varios, similitud, "eng"), null);
  assert.equal(emparejaArcano("SECONDARY", varios, similitud, "eng"), null);
});

test("filaArcano: rangosMax calculation", () => {
  const meta5 = { maxRank: 5 };
  assert.equal(filaArcano({ slug: "a", name: "A", qty: 143 }, meta5, null).rangosMax, 6);

  const meta3 = { maxRank: 3 };
  assert.equal(filaArcano({ slug: "b", name: "B", qty: 143 }, meta3, null).rangosMax, 14);
});

test("veredictoArcano: 5 ramas de acción", async () => {
  const { veredictoArcano } = await import("../deploy/js/utils/inventory/arcanos_disolucion.js");
  const t = { vosfor: { verdictSell: "Vender", verdictSellR0: "Vender R0", verdictDissolve: "Disolver", verdictEven: "Conservar" } };

  assert.deepEqual(veredictoArcano({ accion: "sell_max", maxRank: 5 }, t), { texto: "Vender R5", tono: "verde" });
  assert.deepEqual(veredictoArcano({ accion: "sell_r0", maxRank: 5 }, t), { texto: "Vender R0", tono: "verde" });
  assert.deepEqual(veredictoArcano({ accion: "dissolve", maxRank: 5 }, t), { texto: "Disolver", tono: "cian" });
  assert.deepEqual(veredictoArcano({ accion: "even", maxRank: 5 }, t), { texto: "Conservar", tono: "gris" });
  assert.deepEqual(veredictoArcano({ accion: "pending", maxRank: 5 }, t), { texto: "…", tono: "gris" });
});

test("la firma de las tiras de nombre no ve la animación de los arcanos y sí el scroll o un nombre nuevo", () => {
  const img = decodePng(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "_fixtures/inventory_arcanes_1920x1080.png")));
  const rejilla = { gridX: 70, gridY: 182, cellW: 207, cellH: 222, cols: 6, rows: 4 };
  const lienzo = (cambia) => {
    const data = new Uint8ClampedArray(img.data);
    cambia?.(data);
    const cvs = new FakeCanvas(img.width, img.height);
    cvs.getContext("2d").putImageData({ width: img.width, height: img.height, data }, 0, 0);
    return cvs;
  };
  const pinta = (data, x0, x1, y0, y1, f) => {
    for (let y = y0; y < Math.min(y1, img.height); y++) for (let x = x0; x < x1; x++) f(data, (y * img.width + x) * 4);
  };
  const tiras = tirasDeNombreArcano(rejilla, { x: 0, y: 0 }, img.width, img.height);
  assert.equal(tiras.length, 4);
  const firma = (cvs) => firmaTexto(cvs, tiras);
  const base = firma(lienzo());

  const animado = lienzo((d) => {
    for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) {
      pinta(d, 70 + Math.round((c + 0.2) * 207), 70 + Math.round((c + 0.8) * 207), 182 + Math.round((r + 0.17) * 222), 182 + Math.round((r + 0.67) * 222),
        (px, i) => { if (px[i + 2] > 120) for (let k = 0; k < 3; k++) px[i + k] = Math.min(255, px[i + k] + 70); });
    }
  });
  assert.equal(mismoTexto(base, firma(animado)), true);
  assert.equal(mismoTexto(base, firma(lienzo((d) => d.copyWithin(0, 60 * img.width * 4)))), false);
  assert.equal(mismoTexto(base, firma(lienzo((d) => pinta(d, 290, 470, 340, 366, (px, i) => { px[i] = px[i + 1] = 22; px[i + 2] = 30; })))), false);
  const sutil = lienzo((d) => pinta(d, 70 + 3 * 207, 70 + 5 * 207, 182 + Math.round(3.75 * 222), 182 + Math.round(3.75 * 222) + 8,
    (px, i) => { px[i] = px[i + 1] = px[i + 2] = 240; }));
  assert.equal(mismoTexto(base, firma(sutil)), false);
});

test("rejillaArcanos respeta la posición en la página, recorta filas vacías y sin posición va en orden", () => {
  assert.deepEqual(rejillaArcanos([]), { cols: 0, celdas: [] });
  const a = { name: "A", r: 1, c: 0 }, b = { name: "B", r: 2, c: 3 };
  const { cols, celdas } = rejillaArcanos([b, a]);
  assert.equal(cols, 4);
  assert.deepEqual(celdas.map((f) => f?.name ?? null), ["A", null, null, null, null, null, null, "B"]);
  const sinSitio = rejillaArcanos([{ name: "X" }, { name: "Y" }, { name: "Z" }], 2);
  assert.equal(sinSitio.cols, 2);
  assert.deepEqual(sinSitio.celdas.map((f) => f?.name ?? null), ["X", "Y", "Z", null]);
});

test("filaArcano lleva la posición y los precios de R0 y rango máximo del veredicto", () => {
  const meta = { maxRank: 5, fusionLimit: 5 };
  const f = filaArcano({ slug: "a", name: "A", qty: 30, r: 2, c: 4 }, meta, { bestAction: "sell_max", sell: 3.5, sellR5: 90 });
  assert.deepEqual([f.r, f.c, f.precioR0, f.precioMax, f.accion], [2, 4, 3.5, 90, "sell_max"]);
  assert.deepEqual([filaArcano({ name: "B", qty: 1 }, meta, null).precioR0, filaArcano({ name: "B", qty: 1 }, meta, null).accion], [null, "pending"]);
});

test("lineasArcano: nombre sin el prefijo Arcane y el veredicto justo debajo", async () => {
  const { lineasArcano } = await import("../deploy/js/utils/inventory/arcanos_disolucion.js");
  const t = { vosfor: { verdictSell: "Vender", verdictSellR0: "Vender R0", verdictDissolve: "Disolver", verdictEven: "Conservar" } };
  const l = lineasArcano({ name: "Arcane Grace", qty: 21, maxRank: 5, rangosMax: 1, accion: "sell_max", precioR0: 4.5, precioMax: 120 }, t);
  assert.equal(l[0].texto, "Grace");
  assert.deepEqual(l[1], { texto: "Vender R5", tono: "verde" });
  assert.equal(l.length, 5);
});

test("paginaArcanosBasura: solo con rejilla recién anclada por color, lote, al menos 3 celdas con texto y menos de la mitad casando", () => {
  const reconoce = (ws) => ws[0] === "ARCANE";
  const lote = (...filas) => new Map(filas.map((ws, i) => [`r0c${i}`, ws]));
  const base = { modoArcanos: true, reciennacida: true, calib: { colorAnchored: true }, reconoce };
  const basura = lote(["ARCANE", "GRACE"], ["ZZ"], ["QQ"], ["XX"]);

  assert.equal(paginaArcanosBasura({ ...base, lote: basura }), true);
  assert.equal(paginaArcanosBasura({ ...base, modoArcanos: false, lote: basura }), false);
  assert.equal(paginaArcanosBasura({ ...base, reciennacida: false, lote: basura }), false);
  assert.equal(paginaArcanosBasura({ ...base, calib: {}, lote: basura }), false);
  assert.equal(paginaArcanosBasura({ ...base, calib: null, lote: basura }), false);
  assert.equal(paginaArcanosBasura({ ...base, lote: null }), false);
  assert.equal(paginaArcanosBasura({ ...base, lote: lote(["ZZ"], ["QQ"]) }), false);
  assert.equal(paginaArcanosBasura({ ...base, lote: lote(["ARCANE", "A"], ["ARCANE", "B"], ["ZZ"], ["QQ"]) }), false);
  assert.equal(paginaArcanosBasura({ ...base, lote: lote(["ARCANE", "A"], null, ["ZZ"], null, ["QQ"], null, ["XX"]) }), true);
});

test("fusionaPaginaArcanos: hover conserva tapadas y cantidad previa, quitar hover y scroll actualizan, vacía conserva", () => {
  const previa = Array.from({ length: 24 }, (_, i) => ({
    slug: `arc_${i}`,
    name: `Arc ${i}`,
    qty: i === 15 ? 293 : i + 1,
    r: Math.floor(i / 6),
    c: i % 6,
  }));
  const tapadas = new Set(["2:4", "2:5", "3:4", "3:5"]);
  const conHover = previa
    .filter((f) => !tapadas.has(`${f.r}:${f.c}`))
    .map((f) => (f.slug === "arc_15" ? { ...f, qty: 934 } : f));
  const fusion = fusionaPaginaArcanos(previa, conHover);
  assert.equal(fusion.length, 24);
  assert.equal(fusion.find((f) => f.slug === "arc_15").qty, 293);
  assert.equal(mismaListaArcanos(previa, fusion), true);

  const disuelto = previa.map((f) => (f.slug === "arc_15" ? { ...f, qty: 283 } : f));
  assert.equal(fusionaPaginaArcanos(previa, disuelto).find((f) => f.slug === "arc_15").qty, 283);

  const scroll = previa.map((f, i) => ({ ...f, slug: `otro_${i}`, name: `Otro ${i}` }));
  assert.deepEqual(fusionaPaginaArcanos(previa, scroll), scroll);

  assert.deepEqual(fusionaPaginaArcanos(previa, []), previa);

  const dupPrev = [
    { slug: "arcane_energize", name: "Arcane Energize", qty: 1, r: 0, c: 0, rank: 5 },
    { slug: "arcane_energize", name: "Arcane Energize", qty: 3, r: 0, c: 1, rank: 0 },
    { slug: "arcane_grace", name: "Arcane Grace", qty: 2, r: 0, c: 2, rank: 2 },
  ];
  const dupCur = [
    { slug: "arcane_energize", name: "Arcane Energize", qty: 9, r: 0, c: 0, rank: 5 },
    { slug: "arcane_grace", name: "Arcane Grace", qty: 2, r: 0, c: 2, rank: 2 },
  ];
  const dupMerged = fusionaPaginaArcanos(dupPrev, dupCur);
  assert.equal(dupMerged.length, 3);
  assert.deepEqual(dupMerged[0], { slug: "arcane_energize", name: "Arcane Energize", qty: 1, r: 0, c: 0, rank: 5 });
  assert.deepEqual(dupMerged[1], { slug: "arcane_energize", name: "Arcane Energize", qty: 3, r: 0, c: 1, rank: 0 });

  const ranklessPrev = [
    { slug: "arcane_energize", name: "Arcane Energize", qty: 10, r: 0, c: 0 },
    { slug: "arcane_energize", name: "Arcane Energize", qty: 4, r: 0, c: 1 },
    { slug: "arcane_grace", name: "Arcane Grace", qty: 2, r: 0, c: 2 },
  ];
  const ranklessCur = [
    { slug: "arcane_energize", name: "Arcane Energize", qty: 99, r: 0, c: 0 },
  ];
  const ranklessMerged = fusionaPaginaArcanos(ranklessPrev, ranklessCur);
  assert.equal(ranklessMerged.length, 2);
  assert.deepEqual(ranklessMerged.map((f) => `${f.slug}@${f.r}:${f.c}=${f.qty}`), [
    "arcane_energize@0:0=10",
    "arcane_grace@0:2=2",
  ]);

  const diffRankPrev = [
    { slug: "arcane_energize", name: "Arcane Energize", qty: 3, r: 0, c: 0, rank: 0 },
    { slug: "arcane_grace", name: "Arcane Grace", qty: 2, r: 0, c: 1, rank: 2 },
    { slug: "arcane_aegis", name: "Arcane Aegis", qty: 1, r: 0, c: 2, rank: 5 },
  ];
  const diffRankCur = [
    { slug: "arcane_energize", name: "Arcane Energize", qty: 2, r: 0, c: 0, rank: 5 },
    { slug: "arcane_grace", name: "Arcane Grace", qty: 2, r: 0, c: 1, rank: 2 },
  ];
  assert.deepEqual(fusionaPaginaArcanos(diffRankPrev, diffRankCur), diffRankCur);

  assert.equal(mismaListaArcanos(
    [{ slug: "a", qty: 1, r: 0, c: 0, rank: 0 }],
    [{ slug: "a", qty: 1, r: 0, c: 0, rank: 5 }]
  ), false);
  assert.equal(mismaListaArcanos(
    [{ slug: "a", qty: 1, r: 0, c: 0, rank: 5 }],
    [{ slug: "a", qty: 1, r: 0, c: 0, rank: 5 }]
  ), true);
  assert.equal(filaArcano({ slug: "a", name: "Arcane A", qty: 1, r: 0, c: 0, rank: 3 }, { maxRank: 5 }, null).rank, 3);
  assert.equal("rank" in filaArcano({ slug: "a", name: "Arcane A", qty: 1, r: 0, c: 0 }, { maxRank: 5 }, null), false);
});

test("inventoryArcaneCell handles maxed, partial, R0, and clipped rows", () => {
  const t = { vosfor: { verdictNoData: "N/A" } };
  assert.deepEqual(
    inventoryArcaneCell({ name: "Arcane Energize", qty: 1, rank: 5, maxRank: 5, precioR0: 30, precioMax: 400 }, t),
    { lineas: [{ texto: "Energize" }, { texto: "R5", tono: "verde" }, { texto: "400 pl", tono: "oro" }], tono: "verde" }
  );
  assert.deepEqual(
    inventoryArcaneCell({ name: "Arcane Energize", qty: 1, rank: 5, maxRank: 5, precioR0: 30, precioMax: 0 }, t),
    { lineas: [{ texto: "Energize" }, { texto: "R5", tono: "verde" }, { texto: "N/A", tono: "gris" }], tono: "gris" }
  );
  assert.deepEqual(
    inventoryArcaneCell({ name: "Arcane Grace", qty: 1, rank: 2, maxRank: 5, precioR0: 4.5, precioMax: 120 }, t),
    { lineas: [{ texto: "Grace" }, { texto: "R2/5", tono: "cian" }, { texto: "R0 4.5 pl", tono: "oro" }, { texto: "R5 120 pl", tono: "oro" }], tono: "cian" }
  );
  assert.deepEqual(
    inventoryArcaneCell({ name: "Arcane Grace", qty: 1, rank: 0, maxRank: 5, precioR0: 4, precioMax: 120 }, t),
    { lineas: [{ texto: "Grace" }, { texto: "R0", tono: "gris" }, { texto: "R0 4 pl", tono: "oro" }, { texto: "R5 120 pl", tono: "oro" }], tono: "gris" }
  );
  assert.deepEqual(
    inventoryArcaneCell({ name: "Arcane Grace", qty: 12, rank: 0, maxRank: 5, precioR0: 4, precioMax: 120 }, t),
    { lineas: [{ texto: "Grace" }, { texto: "R0 · ×12", tono: "gris" }, { texto: "R0 4 pl", tono: "oro" }, { texto: "R5 120 pl", tono: "oro" }], tono: "gris" }
  );
  assert.deepEqual(
    inventoryArcaneCell({ name: "Arcane Grace", qty: 1, rank: null, maxRank: 5, precioR0: 4, precioMax: 120 }, t),
    { lineas: [{ texto: "Grace" }, { texto: "R0 4 pl", tono: "oro" }, { texto: "R5 120 pl", tono: "oro" }], tono: "gris" }
  );
});
