import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decodePng } from "./_helpers/png.mjs";
import { readArcaneRank } from "../deploy/js/utils/vision/arcane_rank.js";

function makeArcaneTile(rank, maxRank, color, cellW = 207, cellH = 222, bg = [20, 20, 24], brightGapIndices = []) {
  const sx = 10;
  const sy = 10;
  const width = cellW + 20;
  const height = cellH + 20;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = bg[0];
    data[i + 1] = bg[1];
    data[i + 2] = bg[2];
    data[i + 3] = 255;
  }

  const cx = sx + cellW * 0.5;
  const baseY = Math.round(sy + cellH * 0.875);
  const dx = cellW * 0.0975;
  const startX = cx - ((maxRank - 1) / 2) * dx;
  const radius = Math.max(5, Math.round(cellW * 0.036));

  for (const k of brightGapIndices) {
    const gx = Math.round(startX + (k - 0.5) * dx);
    for (let oy = -2; oy <= 2; oy++) {
      for (let ox = -2; ox <= 2; ox++) {
        const x = gx + ox;
        const y = baseY + oy;
        if (x < 0 || x >= width || y < 0 || y >= height) continue;
        const idx = (y * width + x) * 4;
        data[idx] = 245;
        data[idx + 1] = 245;
        data[idx + 2] = 245;
        data[idx + 3] = 255;
      }
    }
  }

  for (let k = 0; k < maxRank; k++) {
    const px = Math.round(startX + k * dx);
    const isFilled = k < rank;
    for (let oy = -radius; oy <= radius; oy++) {
      for (let ox = -radius; ox <= radius; ox++) {
        const d = Math.abs(ox) + Math.abs(oy);
        if (d > radius) continue;
        if (!isFilled && d < radius - 1) continue;
        const x = px + ox;
        const y = baseY + oy;
        if (x < 0 || x >= width || y < 0 || y >= height) continue;
        const idx = (y * width + x) * 4;
        data[idx] = color[0];
        data[idx + 1] = color[1];
        data[idx + 2] = color[2];
        data[idx + 3] = 255;
      }
    }
  }

  return { imageData: { data, width, height }, cell: { sx, sy }, cellW, cellH };
}

const THEMES = [
  ["Vitruvian", [245, 227, 173]],
  ["Corpus", [111, 229, 253]],
  ["Stalker", [255, 61, 51]],
  ["Tenno", [6, 106, 74]],
  ["Deadlock", [255, 255, 255]],
];

test("readArcaneRank reads R0, R2/5, R5/5, and R3/3 across themes", () => {
  for (const [name, color] of THEMES) {
    for (const [rank, maxRank] of [[0, 5], [2, 5], [5, 5], [3, 3]]) {
      const { imageData, cell, cellW, cellH } = makeArcaneTile(rank, maxRank, color);
      assert.equal(readArcaneRank(imageData, cell, cellW, cellH, maxRank), rank, `${name} R${rank}/${maxRank}`);
    }
  }
});

test("readArcaneRank reads 720p R0/5 as 0 across themes", () => {
  for (const [name, color] of THEMES) {
    const { imageData, cell, cellW, cellH } = makeArcaneTile(0, 5, color, 138, 148);
    assert.equal(readArcaneRank(imageData, cell, cellW, cellH, 5), 0, `${name} 720p R0/5`);
  }
});

test("readArcaneRank reads low-contrast dark Tenno R5/5 on mid-brightness background", () => {
  const { imageData, cell, cellW, cellH } = makeArcaneTile(5, 5, [6, 106, 74], 207, 222, [60, 80, 70]);
  assert.equal(readArcaneRank(imageData, cell, cellW, cellH, 5), 5);
});

test("readArcaneRank ignores bright art hitting 4 of 6 inter-diamond gaps", () => {
  const { imageData, cell, cellW, cellH } = makeArcaneTile(5, 5, [245, 227, 173], 207, 222, [20, 20, 24], [0, 1, 3, 5]);
  assert.equal(readArcaneRank(imageData, cell, cellW, cellH, 5), 5);
});

test("readArcaneRank returns null when diamonds are clipped or inputs are invalid", () => {
  const blank = { data: new Uint8ClampedArray(240 * 240 * 4).fill(20), width: 240, height: 240 };
  assert.equal(readArcaneRank(blank, { sx: 10, sy: 10 }, 207, 222, 5), null);
  assert.equal(readArcaneRank(null, { sx: 10, sy: 10 }, 207, 222, 5), null);
  assert.equal(readArcaneRank(blank, { sx: 10, sy: 10 }, 10, 222, 5), null);
  assert.equal(readArcaneRank(blank, { sx: 10, sy: 10 }, 207, 222, 0), null);
  assert.equal(readArcaneRank(blank, { sx: 10, sy: 500 }, 207, 222, 5), null);
  assert.equal(readArcaneRank(blank, { sx: NaN, sy: 10 }, 207, 222, 5), null);
});

test("readArcaneRank on real inventory_arcanes_1920x1080 fixture", () => {
  const fixturePath = path.join(path.dirname(fileURLToPath(import.meta.url)), "_fixtures/inventory_arcanes_1920x1080.png");
  const img = decodePng(fs.readFileSync(fixturePath));
  const gridX = 70;
  const gridY = 182;
  const cellW = 207;
  const cellH = 222;
  for (let r = 0; r <= 2; r++) {
    for (let c = 0; c < 6; c++) {
      assert.equal(
        readArcaneRank(img, { sx: gridX + c * cellW, sy: gridY + r * cellH }, cellW, cellH, 5),
        0,
        `r${r}c${c}`
      );
    }
  }
  for (let c = 1; c < 6; c++) {
    assert.equal(
      readArcaneRank(img, { sx: gridX + c * cellW, sy: gridY + 3 * cellH }, cellW, cellH, 5),
      null,
      `r3c${c}`
    );
  }
});
