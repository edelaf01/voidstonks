export function readArcaneRank(imageData, cell, cellW, cellH, maxRank = 5) {
  if (
    !imageData?.data ||
    !(imageData.width > 0) ||
    !(imageData.height > 0) ||
    !cell ||
    !Number.isFinite(cell.sx) ||
    !Number.isFinite(cell.sy) ||
    !(cellW >= 16) ||
    !(cellH >= 16) ||
    !(maxRank >= 1)
  ) {
    return null;
  }

  const { data, width, height } = imageData;
  const cx = cell.sx + cellW * 0.5;
  const baseY = Math.round(cell.sy + cellH * 0.875);
  const dx = cellW * 0.0975;
  const startX = cx - ((maxRank - 1) / 2) * dx;
  const rimRadius = Math.max(5, Math.round(cellW * 0.036));
  const halfY = Math.max(5, Math.round(cellH * 0.042));

  if (baseY - rimRadius < 0 || baseY + rimRadius >= height) return null;
  if (Math.round(startX - rimRadius) < 0 || Math.round(startX + (maxRank - 1) * dx + rimRadius) >= width) return null;

  const bgSamples = [];
  for (let k = 0; k <= maxRank; k++) {
    const gx = Math.round(startX + (k - 0.5) * dx);
    if (gx < 0 || gx >= width) continue;
    const idx = (baseY * width + gx) * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    bgSamples.push({ r, g, b, luma: r * 0.299 + g * 0.587 + b * 0.114 });
  }
  if (bgSamples.length < 2) return null;
  bgSamples.sort((a, b) => a.luma - b.luma);
  const { r: bgR, g: bgG, b: bgB } = bgSamples[Math.floor((bgSamples.length - 1) * 0.25)];

  let maxRimSeen = 0;
  const diamonds = [];
  for (let k = 0; k < maxRank; k++) {
    const px = Math.round(startX + k * dx);
    let rim = 0;
    let wSum = 0;
    let xSum = 0;
    let ySum = 0;
    for (let oy = -halfY; oy <= halfY; oy++) {
      const y = baseY + oy;
      if (y < 0 || y >= height) continue;
      const rowOff = y * width;
      for (let ox = -rimRadius; ox <= rimRadius; ox++) {
        const x = px + ox;
        if (x < 0 || x >= width) continue;
        const idx = (rowOff + x) * 4;
        const d = Math.hypot(data[idx] - bgR, data[idx + 1] - bgG, data[idx + 2] - bgB);
        if (d > rim) rim = d;
        if (d > 25) {
          wSum += d;
          xSum += x * d;
          ySum += y * d;
        }
      }
    }
    if (rim < 25) return null;
    if (rim > maxRimSeen) maxRimSeen = rim;

    const mx = wSum > 0 ? Math.round(xSum / wSum) : px;
    const my = wSum > 0 ? Math.round(ySum / wSum) : baseY;
    const coreDists = [];
    for (let oy = -1; oy <= 1; oy++) {
      const y = my + oy;
      if (y < 0 || y >= height) continue;
      const rowOff = y * width;
      for (let ox = -1; ox <= 1; ox++) {
        const x = mx + ox;
        if (x < 0 || x >= width) continue;
        const idx = (rowOff + x) * 4;
        coreDists.push(Math.hypot(data[idx] - bgR, data[idx + 1] - bgG, data[idx + 2] - bgB));
      }
    }
    coreDists.sort((a, b) => a - b);
    const medCore = coreDists[Math.floor(coreDists.length / 2)] ?? 0;
    const ratio = rim > 0 ? medCore / rim : 0;
    diamonds.push({ medCore, rim, ratio });
  }

  const floor = Math.min(40, maxRimSeen * 0.45);
  let rank = 0;
  for (const d of diamonds) {
    if (d.medCore >= floor && d.ratio >= 0.7) rank++;
    else break;
  }
  return rank;
}
