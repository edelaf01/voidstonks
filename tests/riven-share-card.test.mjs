import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildShareCardData,
  renderShareCardCanvas,
  copyOrDownloadShareCard,
  safeShareFileName,
} from "../deploy/js/utils/rivens/riven_share_card.js";

function createMockCanvasFactory() {
  const calls = [];
  const createCanvas = (width, height) => {
    const grad = { addColorStop() {} };
    const ctx = {
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      font: "",
      textAlign: "left",
      textBaseline: "alphabetic",
      createLinearGradient: () => grad,
      createRadialGradient: () => grad,
      fillRect() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      arcTo() {},
      arc() {},
      closePath() {},
      fill() {},
      stroke() {},
      drawImage() {},
      measureText: (txt) => ({ width: String(txt).length * 7 }),
      fillText(text, x, y) {
        calls.push({ text: String(text), x, y, fillStyle: this.fillStyle, font: this.font });
      },
    };
    return {
      width,
      height,
      getContext: () => ctx,
    };
  };
  return { createCanvas, calls };
}

test("banda completa con rolls desconocidos construye y pinta la tarjeta sin fabricar 0 ni cargar imágenes externas", async () => {
  const fecha = new Date(2026, 11, 17, 12, 0, 0);
  const input = {
    weapon: "Torid",
    rivenName: "Torid Crita-satitis",
    weaponType: "Rifle",
    weaponImage: "https://example.invalid/torid.png",
    rank: 8,
    rolls: null,
    stats: [
      { name: "Crit Chance", value: 120.5, isPositive: true },
      { name: "Multishot", value: 90, isPositive: true },
      { name: "Zoom", value: -40, isPositive: false },
    ],
    grade: "S+",
    gradeColor: "grade-s",
    score: 94,
    price: { low: 450, fair: 680, high: 950 },
    confidence: { level: "alta", source: "modelo" },
    date: fecha,
  };

  const es = buildShareCardData(input, "es");
  assert.equal(es.weapon, "Torid");
  assert.equal(es.rivenName, "Torid Crita-satitis");
  assert.equal(es.weaponImage, null);
  assert.equal(es.rankText, "Rango 8");
  assert.equal(es.rolls, null);
  assert.equal(es.rollsText, null);
  assert.deepEqual(es.metaItems, ["Rango 8"]);
  assert.equal(es.stats.length, 3);
  assert.equal(es.stats[0].text, "+120.5% Prob. Crítica");
  assert.equal(es.stats[0].isNegative, false);
  assert.equal(es.stats[2].text, "-40% Zoom");
  assert.equal(es.stats[2].isNegative, true);
  assert.equal(es.grade, "S+");
  assert.equal(es.scoreText, "94%");
  assert.equal(es.price.available, true);
  assert.equal(es.price.lowText, "450 pl");
  assert.equal(es.price.fairText, "680 pl");
  assert.equal(es.price.highText, "950 pl");
  assert.equal(es.price.noEstimateText, null);
  assert.equal(es.confidence.text, "Confianza alta");
  assert.equal(es.confidence.pips, 3);
  assert.equal(es.brand, "voidstonks.com");
  assert.equal(es.dateIso, "2026-12-17");
  assert.equal(es.fileName, "voidstonks-torid-2026-12-17.png");
  assert.ok(es.disclaimer.length > 0);

  const en = buildShareCardData({ ...input, rolls: 0 }, "en");
  assert.equal(en.rankText, "Rank 8");
  assert.equal(en.rollsText, "Rolls: 0");
  assert.equal(en.confidence.text, "High confidence");
  assert.equal(en.price.lowLabel, "Low");
  assert.equal(en.price.fairLabel, "Fair");
  assert.equal(en.price.highLabel, "High");

  const loadedUrls = [];
  const { createCanvas, calls } = createMockCanvasFactory();
  const canvas = await renderShareCardCanvas(es, {
    createCanvas,
    loadImage: async (src) => {
      loadedUrls.push(src);
      return null;
    },
  });

  assert.ok(canvas);
  assert.ok(canvas.width <= 800);
  assert.ok(!loadedUrls.some((u) => u.startsWith("http")));
  const texts = calls.map((c) => c.text);
  assert.ok(texts.includes("Torid"));
  assert.ok(texts.includes("Torid Crita-satitis"));
  assert.ok(texts.includes("Rango 8"));
  assert.ok(!texts.some((t) => /ciclos|rolls/i.test(t)));
  assert.ok(texts.includes("450 pl"));
  assert.ok(texts.includes("680 pl"));
  assert.ok(texts.includes("950 pl"));
  assert.ok(texts.includes("Confianza alta"));
  assert.ok(texts.includes("voidstonks.com"));
  const negDraw = calls.find((c) => c.text === "-40%");
  assert.equal(negDraw?.fillStyle, "#ff5c5c");
});

test("banda incompleta omite cualquier cifra de precio y muestra sin estimación", async () => {
  const base = {
    weapon: "Glaive Prime",
    weaponType: "Melee",
    rank: 8,
    rolls: 5,
    stats: [
      { name: "Crit Chance", value: 180, isPositive: true },
      { name: "Crit Damage", value: 95, isPositive: true },
    ],
    grade: "A",
    gradeColor: "grade-a",
    score: 74,
    confidence: { level: "unavailable", source: null },
    date: new Date(2026, 11, 17, 12, 0, 0),
  };

  for (const partial of [
    { low: 300, fair: 500, high: null },
    { low: null, fair: 500, high: 800 },
    { low: 300, fair: 0, high: 800 },
    { low: 300, fair: Number.NaN, high: 800 },
  ]) {
    const model = buildShareCardData({ ...base, price: partial }, "es");
    assert.equal(model.price.available, false);
    assert.equal(model.price.low, null);
    assert.equal(model.price.fair, null);
    assert.equal(model.price.high, null);
    assert.equal(model.price.lowText, null);
    assert.equal(model.price.fairText, null);
    assert.equal(model.price.highText, null);
    assert.equal(model.price.noEstimateText, "Sin estimación");
    assert.equal(model.confidence.text, "Confianza no disponible");
  }

  const enModel = buildShareCardData({ ...base, price: { low: 300, fair: 500, high: null } }, "en");
  assert.equal(enModel.price.available, false);
  assert.equal(enModel.price.noEstimateText, "No estimate");
  assert.equal(enModel.confidence.text, "Confidence unavailable");

  const esModel = buildShareCardData({ ...base, price: { low: 300, fair: 500, high: null } }, "es");
  const { createCanvas, calls } = createMockCanvasFactory();
  await renderShareCardCanvas(esModel, { createCanvas, loadImage: async () => null });
  const texts = calls.map((c) => c.text);
  assert.ok(texts.includes("Sin estimación"));
  assert.ok(!texts.some((t) => /\b(300|500|800)\b/.test(t)));
});

test("cuando falla el portapapeles cae a descarga con nombre seguro y revoca el object URL", async () => {
  const clipItems = [];
  const revoked = [];
  const links = [];
  let appended = 0;

  class MockClipboardItem {
    constructor(data) {
      this.data = data;
      clipItems.push(data);
    }
  }

  const mockEnv = {
    ClipboardItem: MockClipboardItem,
    navigator: {
      clipboard: {
        write: async () => {
          throw new Error("Clipboard denied");
        },
      },
    },
    URL: {
      createObjectURL: (blob) => `blob:test-${blob.size}`,
      revokeObjectURL: (url) => {
        revoked.push(url);
      },
    },
    document: {
      body: {
        appendChild: () => {
          appended++;
        },
      },
      createElement: (tag) => {
        assert.equal(tag, "a");
        const el = {
          href: "",
          download: "",
          clicked: false,
          removed: false,
          click() {
            this.clicked = true;
          },
          remove() {
            this.removed = true;
          },
        };
        links.push(el);
        return el;
      },
    },
  };

  const fakeBlob = new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" });
  const fileName = safeShareFileName("Kuva Bramma / Élite!", new Date(2026, 11, 17, 12, 0, 0));
  assert.equal(fileName, "voidstonks-kuva-bramma-elite-2026-12-17.png");

  const pending = copyOrDownloadShareCard(Promise.resolve(fakeBlob), fileName, mockEnv);
  assert.equal(clipItems.length, 1);
  assert.equal(typeof clipItems[0]["image/png"]?.then, "function");

  const res = await pending;
  assert.deepEqual(res, { status: "downloaded", fileName });
  assert.equal(appended, 1);
  assert.equal(links.length, 1);
  assert.equal(links[0].download, fileName);
  assert.equal(links[0].href, "blob:test-4");
  assert.equal(links[0].clicked, true);
  assert.equal(links[0].removed, true);
  assert.deepEqual(revoked, ["blob:test-4"]);

  const errRes = await copyOrDownloadShareCard(Promise.reject(new Error("toBlob failed")), fileName, mockEnv);
  assert.deepEqual(errRes, { status: "error", fileName });
  assert.equal(links.length, 1);
});
