import { test, describe, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { installFakeDocument, FakeCanvas } from "./_helpers/fake-canvas.mjs";
import { mulberry32, buildItemPool, makeRewardFrame, addTintJunk, addUIBackground, UI_BACKGROUND_WORDS, REQUIEMS } from "./_helpers/synthetic-pool.mjs";

installFakeDocument();

const { OCRService } = await import("../deploy/js/services/scanner/ocr.service.js");
const { VisionService, NAME_TEXT_COLORS } = await import("../deploy/js/services/scanner/vision.service.js");
const { state } = await import("../deploy/js/state.js");

const DB_ITEMS = [
  "Akbolto Prime Receiver", "Akbolto Prime Blueprint",
  "Paris Prime String", "Paris Prime Blueprint", "Paris Prime Grip", "Paris Prime Upper Limb",
  "Yareli Prime Chassis Blueprint", "Yareli Prime Systems Blueprint", "Yareli Prime Blueprint",
  "Nezha Prime Chassis Blueprint", "Mesa Prime Chassis Blueprint", "Ivara Prime Chassis Blueprint",
  "Forma Blueprint",
  "Ris", "Lohk", "Xata", "Vome", "Jahu", "Fass", "Netra", "Khra",
  "Quassus Prime Blueprint", "Braton Prime Receiver", "Braton Prime Barrel", "Braton Prime Blueprint",
  "Bronco Prime Receiver", "Bronco Prime Blueprint",
  "Grendel Prime Neuroptics Blueprint", "Grendel Prime Chassis Blueprint", "Grendel Prime Blueprint",
  "Gunsen Prime Blueprint", "Gunsen Prime Blade", "Gunsen Prime Handle",
  "Volt Prime Blueprint", "Volt Prime Systems Blueprint",
];

const IMG_W = 1614;
const w = (text, cx, cy) => ({ text, bbox: { x0: cx - 20, x1: cx + 20, y0: cy - 8, y1: cy + 8 } });

function parse(words, dbItems = DB_ITEMS, imageW = IMG_W) {
  state.itemsDatabase = Object.fromEntries(dbItems.map(n => [n, [{ ducats: 15 }]]));
  OCRService.cachedDbItems = [];
  OCRService.knownParts = new Set();
  OCRService.initMatcherData();
  return OCRService.parseRewards({ words, imageW });
}

const names = res => res.map(r => r.name);

describe("parseRewards: frames sintéticos multilínea", () => {

  test("4 columnas a 1 línea con owned/crafted por columna", () => {
    const res = parse([
      w("10", 640, 40), w("Owned", 700, 40),
      w("2", 885, 40), w("Owned", 940, 40),
      w("2", 1120, 40), w("Crafted", 1180, 40),
      w("Akbolto", 365, 248), w("Prime", 440, 248), w("Receiver", 515, 248),
      w("Paris", 615, 248), w("Prime", 683, 248), w("String", 750, 248),
      w("Bronco", 855, 248), w("Prime", 925, 248), w("Receiver", 995, 248),
      w("Forma", 1120, 248), w("Blueprint", 1200, 248),
    ]);
    assert.deepEqual(names(res), ["Akbolto Prime Receiver", "Paris Prime String", "Bronco Prime Receiver", "Forma Blueprint"]);
    assert.equal(res[1].owned, 10);
    assert.equal(res[3].crafted, 1);
  });

  test("nombre a 2 líneas (Yareli Prime Chassis / Blueprint) matchea con owned del badge", () => {
    const res = parse([
      w("2", 885, 40), w("Owned", 940, 40),
      w("Akbolto", 365, 248), w("Prime", 440, 248), w("Receiver", 515, 248),
      w("Paris", 615, 248), w("Prime", 683, 248), w("String", 750, 248),
      w("Yareli", 855, 240), w("Prime", 925, 240), w("Chassis", 995, 240),
      w("Blueprint", 925, 262),
      w("Forma", 1120, 248), w("Blueprint", 1200, 248),
    ]);
    assert.ok(names(res).includes("Yareli Prime Chassis Blueprint"));
    const yareli = res.find(r => r.name === "Yareli Prime Chassis Blueprint");
    assert.equal(yareli.owned, 2);
    assert.equal(res.length, 4);
  });

  test("nombre a 3 líneas (Grendel Prime / Neuroptics / Blueprint) matchea", () => {
    const res = parse([
      w("Braton", 365, 248), w("Prime", 440, 248), w("Receiver", 515, 248),
      w("Grendel", 855, 226), w("Prime", 925, 226),
      w("Neuroptics", 890, 248),
      w("Blueprint", 925, 270),
      w("Forma", 1120, 248), w("Blueprint", 1200, 248),
    ]);
    assert.deepEqual(names(res), ["Braton Prime Receiver", "Grendel Prime Neuroptics Blueprint", "Forma Blueprint"]);
  });

  test("ancla espuria de requiem (basura 'ris' del tinte) no roba la columna de Paris", () => {
    const res = parse([
      w("Akbolto", 365, 248), w("Prime", 440, 248), w("Receiver", 515, 248),
      w("Paris", 615, 248), w("Prime", 683, 248), w("String", 750, 248),
      w("RIS", 770, 300),
      w("Forma", 1120, 248), w("Blueprint", 1200, 248),
    ]);
    assert.ok(names(res).includes("Paris Prime String"));
    assert.ok(!names(res).includes("Ris"), "el requiem espurio no debe aparecer como recompensa");
  });

  test("la 2ª línea del vecino (Neuroptics a la IZQUIERDA de su ancla) no mata al main blueprint", () => {
    const res = parse([
      w("Braton", 365, 248), w("Prime", 440, 248), w("Receiver", 515, 248),
      w("Gunsen", 614, 246), w("Prime", 679, 246), w("Blueprint", 751, 248),
      w("Grendel", 899, 224), w("Prime", 965, 224),
      w("Neuroptics", 886, 248), w("Blueprint", 980, 248),
      w("Quassus", 1113, 248), w("Prime", 1180, 248), w("Blueprint", 1250, 248),
    ]);
    assert.deepEqual(names(res), [
      "Braton Prime Receiver", "Gunsen Prime Blueprint",
      "Grendel Prime Neuroptics Blueprint", "Quassus Prime Blueprint",
    ]);
  });

  test("una parte del nombre que solo está en la tarjeta de al lado no se le cuenta", () => {
    const db = ["Khora Prime Systems Blueprint", "Khora Prime Neuroptics Blueprint", "Khora Prime Blueprint",
      "Sevagoth Prime Neuroptics Blueprint", "Sevagoth Prime Blueprint", "Fang Prime Blade", "Redeemer Prime Blade"];
    const columnas = [440, 683, 925, 1167].map((c) => ({ x0: (c - 121) / IMG_W, x1: (c + 121) / IMG_W }));
    const palabras = (sistemas) => [
      w("Fang", 380, 248), w("Prime", 440, 248), w("Blade", 500, 248),
      w("Khora", 615, 224), w("Prime", 683, 224), ...(sistemas ? [w(sistemas, 750, 224)] : []), w("Blueprint", 683, 248),
      w("Sevagoth", 890, 224), w("Prime", 965, 224), w("Neuroptics", 870, 248), w("Blueprint", 980, 248),
      w("Redeemer", 1100, 248), w("Prime", 1170, 248), w("Blade", 1230, 248),
    ];
    const khora = (sistemas) => {
      state.itemsDatabase = Object.fromEntries(db.map((n) => [n, [{ ducats: 15 }]]));
      OCRService.cachedDbItems = [];
      OCRService.knownParts = new Set();
      OCRService.initMatcherData();
      return names(OCRService.parseRewards({ words: palabras(sistemas), imageW: IMG_W, columnas }))[1];
    };
    assert.equal(khora("Svstemns"), "Khora Prime Systems Blueprint", "el rescate de componente mira su propia columna");
    assert.equal(khora(null), "Khora Prime Blueprint", "sin rastro de Systems, mejor el plano que la pieza de otra tarjeta");
    assert.equal(khora("Systems"), "Khora Prime Systems Blueprint");
  });

  test("la penalización main-BP SIGUE activa con la parte del propio nombre", () => {
    const res = parse([
      w("Volt", 855, 240), w("Prime", 925, 240), w("Systems", 995, 240),
      w("Blueprint", 925, 262),
    ]);
    assert.deepEqual(names(res), ["Volt Prime Systems Blueprint"]);
  });

  test("nombre largo en la ÚLTIMA columna (sin nextAnchor) no se amputa", () => {
    // last token sits at ~0.24W from anchor; MARGIN_RIGHT 0.26 covers it without extending to the edge
    const res = parse([
      w("Akbolto", 365, 248), w("Prime", 440, 248), w("Receiver", 515, 248),
      w("Quassus", 1220, 248), w("Prime", 1390, 248), w("Blueprint", 1600, 248),
    ]);
    assert.deepEqual(names(res), ["Akbolto Prime Receiver", "Quassus Prime Blueprint"]);
  });

  test("columnas de menos que cartas no recortan el rótulo", () => {
    const db = [
      "Dual Kamas Prime Blueprint", "Dual Kamas Prime Blade",
      "Daikyu Prime String", "Daikyu Prime Blueprint",
      "Sevagoth Prime Systems Blueprint", "Sevagoth Prime Blueprint", "Sevagoth Prime Neuroptics Blueprint",
      "Xaku Prime Systems Blueprint", "Xaku Prime Blueprint",
    ];
    const tok = (text, x0, y0) => ({ text, bbox: { x0, y0, x1: x0 + text.length * 9, y1: y0 + 18 } });
    const words = [
      tok("Crafted", 327, 28), tok("4Owned", 572, 29), tok("5Owned", 814, 29), tok("4Owned", 1057, 29),
      tok("Dual", 360, 215), tok("Kamas", 417, 215), tok("Prime", 473, 215),
      tok("Sevagoth", 812, 215), tok("Prime", 889, 215), tok("Systems", 966, 215),
      tok("Xaku", 1074, 215), tok("Prime", 1139, 215), tok("Systems", 1203, 215),
      tok("Blueprint", 396, 235), tok("Daikyu", 592, 235), tok("Prime", 654, 235), tok("String", 717, 235),
      tok("Blueprint", 884, 236), tok("Blueprint", 1126, 236),
    ];
    const columnas = [{ x0: 0.3, x1: 0.45 }, { x0: 0.45, x1: 0.6 }];
    state.itemsDatabase = Object.fromEntries(db.map((n) => [n, [{ ducats: 15 }]]));
    OCRService.cachedDbItems = [];
    OCRService.knownParts = new Set();
    OCRService.initMatcherData();
    const res = OCRService.parseRewards({ words, imageW: IMG_W, columnas });
    assert.deepEqual(names(res), [
      "Dual Kamas Prime Blueprint",
      "Daikyu Prime String",
      "Sevagoth Prime Systems Blueprint",
      "Xaku Prime Systems Blueprint",
    ]);
  });
});

describe("parseRewards: pool aleatoria de objetos (fisuras)", () => {
  const POOL = buildItemPool();

  function pickDistinct(rand, k) {
    const chosen = [];
    while (chosen.length < k) {
      const it = POOL[Math.floor(rand() * POOL.length)];
      if (!chosen.includes(it)) chosen.push(it);
    }
    return chosen;
  }

  test("60 frames aleatorios (2-4 recompensas, 1-3 líneas): se recuperan todas", () => {
    const rand = mulberry32(0xC0FFEE);
    for (let i = 0; i < 60; i++) {
      const k = 2 + Math.floor(rand() * 3);
      const items = pickDistinct(rand, k);
      const frame = makeRewardFrame(items, { rand, narrow: rand() < 0.5 });
      const res = parse(frame.words, POOL, frame.imageW);
      assert.deepEqual(
        res.map(r => r.name), items,
        `semilla iter ${i}: esperaba [${items}] y salió [${res.map(r => r.name)}]`,
      );
    }
  });

  test("30 frames con basura de tinte (posibles anclas espurias): sin fantasmas ni pérdidas", () => {
    const rand = mulberry32(0xBADA55);
    for (let i = 0; i < 30; i++) {
      const k = 3 + Math.floor(rand() * 2);
      // real requiems only drop alone: excluded here so any requiem appearing in output is a phantom
      const items = pickDistinct(rand, k).map(it => REQUIEMS.includes(it) ? "Forma Blueprint" : it);
      const unique = [...new Set(items)];
      const frame = addTintJunk(makeRewardFrame(unique, { rand, narrow: true }), rand, 2 + Math.floor(rand() * 3));
      const res = parse(frame.words, POOL, frame.imageW);
      const got = res.map(r => r.name);
      for (const it of unique) assert.ok(got.includes(it), `iter ${i}: perdido "${it}" en [${got}]`);
      for (const g of got) {
        assert.ok(!REQUIEMS.includes(g), `iter ${i}: requiem fantasma "${g}" colado por la basura`);
      }
    }
  });

  test("palabras de la UI de fondo no adoptan un nombre del catálogo ni roban recompensas", () => {
    const rand = mulberry32(0xF205);
    const POOL = buildItemPool();
    for (let i = 0; i < 40; i++) {
      const k = 2 + Math.floor(rand() * 3);
      const items = [];
      while (items.length < k) {
        const it = POOL[Math.floor(rand() * POOL.length)];
        if (!items.includes(it) && !REQUIEMS.includes(it)) items.push(it);
      }
      const frame = addUIBackground(makeRewardFrame(items, { rand, narrow: rand() < 0.5 }), rand, 3 + Math.floor(rand() * 4));
      const got = parse(frame.words, POOL, frame.imageW).map(r => r.name);
      assert.deepEqual(got, items, `iter ${i}: la UI de fondo alteró el resultado`);
    }
  });

  test("cada palabra de la UI de fondo, aislada, no matchea ninguna recompensa", () => {
    const POOL = buildItemPool();
    for (const w of UI_BACKGROUND_WORDS) {
      const frame = makeRewardFrame(["Akbolto Prime Receiver"], { rand: mulberry32(1) });
      frame.words.push({ text: w, bbox: { x0: 900, x1: 980, y0: 292, y1: 308 } });
      const got = parse(frame.words, POOL, frame.imageW).map(r => r.name);
      assert.deepEqual(got, ["Akbolto Prime Receiver"], `"${w}" fabricó una recompensa fantasma`);
    }
  });

  test("badges owned/crafted se atribuyen a su columna", () => {
    const rand = mulberry32(0xFEED);
    const items = ["Akbolto Prime Receiver", "Paris Prime String", "Yareli Prime Chassis Blueprint", "Forma Blueprint"];
    const frame = makeRewardFrame(items, {
      rand,
      badges: [null, { owned: 10 }, { owned: 2 }, { crafted: true }],
    });
    const res = parse(frame.words, POOL, frame.imageW);
    assert.deepEqual(res.map(r => r.name), items);
    assert.equal(res[1].owned, 10);
    assert.equal(res[2].owned, 2);
    assert.equal(res[3].crafted, 1);
  });
});

const FRAME_W = 400, FRAME_H = 200;

function makeFrame(bg, textColor) {
  const data = new Uint8ClampedArray(FRAME_W * FRAME_H * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = bg[0]; data[i + 1] = bg[1]; data[i + 2] = bg[2]; data[i + 3] = 255;
  }
  for (let y = 55; y < 70; y++) {
    for (let x = 40; x < 360; x += 40) {
      for (const xx of [x, x + 1]) {
        const o = (y * FRAME_W + xx) * 4;
        data[o] = textColor[0]; data[o + 1] = textColor[1]; data[o + 2] = textColor[2];
      }
    }
  }
  return { width: FRAME_W, height: FRAME_H, data };
}

function maskStats(cvs) {
  const ctx = cvs.getContext("2d");
  const d = ctx.getImageData(0, 0, cvs.width, cvs.height).data;
  let black = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] === 0) black++;
  return { black, total: d.length / 4 };
}

describe("prepareRewardNamesCanvas: escalera de máscaras y gate", () => {

  test("fondo oscuro + texto crema: máscara laxa aísla el texto", () => {
    const frame = makeFrame([90, 30, 30], [245, 243, 238]);
    const cvs = VisionService.prepareRewardNamesCanvas(frame, FRAME_W, FRAME_H, 1);
    assert.ok(cvs instanceof FakeCanvas, "debe devolver canvas, no null");
    const { black, total } = maskStats(cvs);
    assert.ok(black > 0, "el texto debe quedar en negro");
    assert.ok(black / total < 0.10, `máscara limpia, densidad ${black / total}`);
  });

  test("fondo rosado brillante (tinte Steel Path): la laxa revienta y la ESTRICTA rescata", () => {
    const frame = makeFrame([217, 135, 135], [250, 248, 245]);
    const cvs = VisionService.prepareRewardNamesCanvas(frame, FRAME_W, FRAME_H, 1);
    assert.ok(cvs instanceof FakeCanvas, "la máscara estricta debe rescatar el frame");
    const { black, total } = maskStats(cvs);
    assert.ok(black > 0, "las letras deben sobrevivir a la máscara estricta");
    assert.ok(black / total < 0.10, `solo letras, densidad ${black / total}`);
  });

  test("tinte saturado que cubre todo: el TINT_CAP lo descarta y la laxa aísla el texto", () => {
    const frame = makeFrame([178, 36, 36], [248, 246, 240]);
    const cvs = VisionService.prepareRewardNamesCanvas(frame, FRAME_W, FRAME_H, 1);
    assert.ok(cvs instanceof FakeCanvas);
    const { black, total } = maskStats(cvs);
    assert.ok(black > 0 && black / total < 0.10);
  });

  test("fondo casi blanco: lo aísla la máscara por color de tema", () => {
    const frame = makeFrame([235, 226, 222], [250, 248, 245]);
    const cvs = VisionService.prepareRewardNamesCanvas(frame, FRAME_W, FRAME_H, 1);
    assert.ok(cvs instanceof FakeCanvas, "la máscara por tema debe rescatar el frame");
    const { black, total } = maskStats(cvs);
    assert.equal(black, 240, "debe quedarse con las columnas de texto y nada más");
    assert.ok(black / total < 0.10, `máscara limpia, densidad ${black / total}`);
  });

  test("sin letras que aislar: null (pasada saltada)", () => {
    const frame = makeFrame([235, 226, 222], [250, 248, 245]);
    for (let i = 0; i < frame.data.length; i += 4) {
      frame.data[i] = 235; frame.data[i + 1] = 226; frame.data[i + 2] = 222;
    }
    assert.equal(VisionService.prepareRewardNamesCanvas(frame, FRAME_W, FRAME_H, 1), null);
  });

  test("letras sin contraste real contra el fondo: null", () => {
    const frame = makeFrame([235, 226, 222], [238, 229, 225]);
    assert.equal(VisionService.prepareRewardNamesCanvas(frame, FRAME_W, FRAME_H, 1), null);
  });
});

describe("prepareRewardNamesCanvas: barrido fuente × fondo × luminancia", () => {
  const BGS = [
    { name: "oscuro neutro", rgb: [40, 40, 45] },
    { name: "tinte rojo oscuro", rgb: [90, 30, 30] },
    { name: "tinte rojo medio", rgb: [150, 60, 60] },
    { name: "rosa Steel Path", rgb: [217, 135, 135] },
  ];
  const TEXTS = [{ name: "White", r: 255, g: 255, b: 255 }, ...NAME_TEXT_COLORS.filter(t => t.name !== "White")];

  const toHsv = ([r, g, b]) => {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d !== 0) {
      if (mx === r) h = ((g - b) / d) % 6;
      else if (mx === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6; if (h < 0) h += 1;
    }
    return [h, mx === 0 ? 0 : d / mx, mx];
  };
  const hueDist = (a, b) => { let d = Math.abs(a - b); return d > 0.5 ? 1 - d : d; };

  const textPixelsInCrop = () => {
    const pts = [];
    for (let y = 55; y < 70; y++) for (let x = 40; x < 360; x += 40) pts.push([x - 32, y - 37], [x + 1 - 32, y - 37]);
    return pts;
  };

  for (const bg of BGS) {
    for (const txt of TEXTS) {
      test(`texto ${txt.name} sobre ${bg.name}`, () => {
        const frame = makeFrame(bg.rgb, [txt.r, txt.g, txt.b]);
        const cvs = VisionService.prepareRewardNamesCanvas(frame, FRAME_W, FRAME_H, 1);

        if (cvs === null) return;

        const { black, total } = maskStats(cvs);
        assert.ok(black / total <= 0.10, `máscara densa ${(black / total).toFixed(2)} debió gatearse`);

        const [hT, sT, vT] = toHsv([txt.r, txt.g, txt.b]);
        const [hB, sB, vB] = toHsv(bg.rgb);
        const neutralBright = vT > 0.85 && sT < 0.28;
        const selectableHue = vT > 0.62 && sT > 0.55;
        const bgInHueMask = vB > 0.30 && sB > 0.45;
        const hueClash = bgInHueMask && hueDist(hT, hB) < 0.15;

        if (neutralBright || (selectableHue && !hueClash)) {
          const ctx = cvs.getContext("2d");
          const d = ctx.getImageData(0, 0, cvs.width, cvs.height).data;
          const pts = textPixelsInCrop();
          const alive = pts.filter(([x, y]) => d[(y * cvs.width + x) * 4] === 0).length;
          assert.ok(alive / pts.length >= 0.6,
            `texto aislable pero solo ${alive}/${pts.length} píxeles sobrevivieron`);
        }
      });
    }
  }
});

test("un glifo mal se corrige dentro de una tarjeta, pero no fuera", () => {
  const W = 1690;
  const palabra = (t, x) => ({ text: t, confidence: 85, bbox: { x0: x, y0: 10, x1: x + 90, y1: 30 } });
  const rotulo = [palabra("Lovos", 500), palabra("Prime", 600), palabra("Ehassis", 700), palabra("Blueprint", 500)];
  const words = [...rotulo, palabra("Crafted", 600)];
  const columnas = [{ x0: 0.02, x1: 0.28 }, { x0: 0.27, x1: 0.53 }, { x0: 0.52, x1: 0.78 }];

  const sinCols = OCRService.parseRewards({ words, imageW: W });
  assert.deepEqual(sinCols.map((r) => r.name), ["Lavos Prime Chassis Blueprint"]);

  assert.deepEqual(OCRService.parseRewards({ words: rotulo, imageW: W }), [], "sin columnas ni Owned o Crafted no se da por tarjeta");

  const soloHud = OCRService.parseRewards({
    words: [palabra("Front", 500), ...words.slice(2)], imageW: W,
  });
  assert.deepEqual(soloHud.map((r) => r.name), [], "sin PRIME cerca no es un rótulo, es HUD");

  const conCols = OCRService.parseRewards({ words: rotulo, imageW: W, columnas });
  assert.deepEqual(conCols.map((r) => r.name), ["Lavos Prime Chassis Blueprint"]);

  const fuera = OCRService.parseRewards({
    words: [palabra("Lovos", 1600), ...words.slice(1)], imageW: W, columnas,
  });
  assert.deepEqual(fuera.map((r) => r.name), []);
});

describe("parseRewards en español: insignias por posición y crafted", () => {
  const MAPA_ES = JSON.parse(readFileSync(new URL("../deploy/assets/json/ocr_names_es.json", import.meta.url), "utf8"));
  const idiomaPrevio = state.visionSettings.ocrLang;
  const mapaPrevio = OCRService._nombresOCR.es;
  const wp = (text, cx, cy) => ({ text, confidence: 95, bbox: { x0: cx - 22, x1: cx + 22, y0: cy - 9, y1: cy + 9 } });

  beforeEach(() => {
    OCRService._nombresOCR.es = MAPA_ES;
    state.visionSettings.ocrLang = "spa";
    OCRService.initMatcherData();
  });

  after(() => {
    OCRService._nombresOCR.es = mapaPrevio;
    state.visionSettings.ocrLang = idiomaPrevio;
    OCRService.initMatcherData();
  });

  test("ES número encima del nombre sin palabra inglesa (y sufijo pegado) marca owned y ownedRead", () => {
    const res = OCRService.parseRewards({
      imageW: IMG_W,
      words: [
        wp("2", 400, 222),
        wp("3POSEÍDOS", 650, 222),
        wp("Cañón", 365, 248), wp("de", 415, 248), wp("Braton", 465, 248), wp("Prime", 520, 248),
        wp("Plano", 615, 248), wp("de", 660, 248), wp("Nidus", 705, 248), wp("Prime", 755, 248),
        wp("Plano", 855, 248), wp("de", 905, 248), wp("Forma", 955, 248),
      ],
    });
    assert.deepEqual(names(res), ["Braton Prime Barrel", "Nidus Prime Blueprint", "Forma Blueprint"]);
    assert.equal(res[0].owned, 2);
    assert.equal(res[0].ownedRead, true);
    assert.equal(res[1].owned, 3);
    assert.equal(res[1].ownedRead, true);
    assert.equal(res[2].owned, null);
    assert.equal(res[2].ownedRead, false);
  });

  test("ES número del temporizador lejos arriba, mm:ss o a la altura del nombre no se asigna", () => {
    const res = OCRService.parseRewards({
      imageW: IMG_W,
      words: [
        wp("14", 680, 40),
        wp("0:14", 410, 222),
        wp("5", 980, 248),
        wp("7", 920, 280),
        wp("Cañón", 365, 248), wp("de", 415, 248), wp("Braton", 465, 248), wp("Prime", 520, 248),
        wp("Plano", 615, 248), wp("de", 660, 248), wp("Nidus", 705, 248), wp("Prime", 755, 248),
        wp("Plano", 855, 248), wp("de", 905, 248), wp("Forma", 955, 248),
      ],
    });
    assert.deepEqual(names(res), ["Braton Prime Barrel", "Nidus Prime Blueprint", "Forma Blueprint"]);
    for (const r of res) {
      assert.equal(r.owned, null);
      assert.equal(r.ownedRead, false);
    }
  });

  test("ES FABRICADO, FORJADO y CONSTRUIDO con o sin tilde marcan crafted", () => {
    const res = OCRService.parseRewards({
      imageW: IMG_W,
      words: [
        wp("FABRICADO", 410, 222),
        wp("Forjado", 650, 222),
        wp("Construído", 900, 222),
        wp("Cañón", 365, 248), wp("de", 415, 248), wp("Braton", 465, 248), wp("Prime", 520, 248),
        wp("Plano", 615, 248), wp("de", 660, 248), wp("Nidus", 705, 248), wp("Prime", 755, 248),
        wp("Plano", 855, 248), wp("de", 905, 248), wp("Forma", 955, 248),
      ],
    });
    assert.deepEqual(names(res), ["Braton Prime Barrel", "Nidus Prime Blueprint", "Forma Blueprint"]);
    for (const r of res) {
      assert.equal(r.crafted, 1);
      assert.equal(r.owned, null);
      assert.equal(r.ownedRead, false);
    }
  });
});
