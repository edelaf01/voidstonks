import { RIVEN_STATS, TEXTS } from "../../config.js";
import { valorDelStat } from "./riven_stat_display.js";
import { tipoDeArma } from "./riven_cycling.js";
import { normalizeStatName } from "./riven_naming.js";
import { posicionEnBanda, textoConfianzaTasacion } from "./riven_tasacion_visual.js";
import { rotuloBanda } from "./riven_tooltips.js";

export const CARD_WIDTH = 760;
const PLAT_ASSET = "assets/relic_contents/platinum.webp";
const RIVEN_ASSET = "assets/riven.webp";
const FONT_SANS = '"Segoe UI", system-ui, -apple-system, sans-serif';

const GRADE_STYLES = {
  "grade-s": { bg: "#ffd700", fg: "#140d1e", border: "#fff0a6" },
  "grade-a": { bg: "#ff8c00", fg: "#140d1e", border: "#ffc06b" },
  "grade-b": { bg: "#00e5ff", fg: "#101820", border: "#8cf3ff" },
  "grade-c": { bg: "#a879ec", fg: "#ffffff", border: "#d8c2fb" },
  "grade-f": { bg: "#ff4d4d", fg: "#ffffff", border: "#ff9999" },
};

const CONF_COLORS = {
  alta: "#4fbd4f",
  media: "#c5a856",
  baja: "#ff4444",
};

export function isLocalAssetUrl(src) {
  if (typeof src !== "string") return false;
  const trimmed = src.trim();
  if (!trimmed) return false;
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(trimmed)) return false;
  return trimmed.startsWith("assets/") || trimmed.startsWith("./assets/") || trimmed.startsWith("/assets/");
}

function resolveDate(raw) {
  if (raw instanceof Date && Number.isFinite(raw.getTime())) return raw;
  if (typeof raw === "string" || typeof raw === "number") {
    const parsed = new Date(raw);
    if (Number.isFinite(parsed.getTime())) return parsed;
  }
  return new Date();
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function formatIsoDate(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function formatDisplayDate(date, isEs) {
  try {
    return date.toLocaleDateString(isEs ? "es-ES" : "en-US", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return formatIsoDate(date);
  }
}

export function safeShareFileName(weapon, date) {
  const cleanWeapon = String(weapon || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "riven";
  const iso = formatIsoDate(resolveDate(date));
  return `voidstonks-${cleanWeapon}-${iso}.png`;
}

function parsePrice(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  return Math.round(value);
}

function formatPlat(value, isEs) {
  try {
    return value.toLocaleString(isEs ? "es-ES" : "en-US");
  } catch {
    return String(value);
  }
}

function localizedStatLabel(rawName, internalName, weaponType, isEs) {
  const rawLower = String(rawName || "").trim().toLowerCase();
  const normLower = String(internalName || "").trim().toLowerCase();
  const def = RIVEN_STATS.find((s) => {
    const enLower = s.name_en.toLowerCase();
    if (enLower === rawLower || s.slug === rawLower) return true;
    if (normalizeStatName(s.name_en, weaponType).toLowerCase() === normLower) return true;
    if (normalizeStatName(s.name_en).toLowerCase() === normLower) return true;
    if (enLower.includes(" / ") && enLower.split(" / ").includes(normLower)) return true;
    return false;
  });
  if (def) return isEs ? def.name_es : def.label_en || def.name_en;
  return String(internalName || rawName || "").trim();
}

export function buildShareCardData(input, lang = "es") {
  const isEs = lang === "es";
  const t = TEXTS[isEs ? "es" : "en"]?.deeplinks || TEXTS.en.deeplinks;
  const weapon = String(input?.weapon || "").trim();
  const rawRiven = String(input?.rivenName || "").trim();
  const rivenName = rawRiven
    && rawRiven.toLowerCase() !== weapon.toLowerCase()
    && rawRiven.toLowerCase() !== `${weapon.toLowerCase()} riven`
    ? rawRiven
    : null;

  const weaponImage = isLocalAssetUrl(input?.weaponImage) ? input.weaponImage.trim() : null;
  const rank = typeof input?.rank === "number" && Number.isInteger(input.rank) && input.rank >= 0 && input.rank <= 8
    ? input.rank
    : null;
  const rolls = typeof input?.rolls === "number" && Number.isInteger(input.rolls) && input.rolls >= 0
    ? input.rolls
    : null;
  const rankText = rank !== null ? t.cardRank.replace("{n}", String(rank)) : null;
  const rollsText = rolls !== null ? t.cardRolls.replace("{n}", String(rolls)) : null;
  const metaItems = [rankText, rollsText].filter(Boolean);

  const typeIdx = tipoDeArma(input?.weaponType);
  const stats = [];
  for (const stat of Array.isArray(input?.stats) ? input.stats : []) {
    if (!stat || !stat.name || typeof stat.value !== "number" || !Number.isFinite(stat.value)) continue;
    const isNegative = stat.isPositive != null ? !stat.isPositive : stat.value < 0;
    const absVal = Number(Math.abs(stat.value).toFixed(2));
    if (!(absVal > 0)) continue;
    const internalName = normalizeStatName(stat.name, input?.weaponType);
    const label = localizedStatLabel(stat.name, internalName, input?.weaponType, isEs);
    const valueText = valorDelStat({ name: internalName, value: absVal, isPositive: !isNegative }, typeIdx);
    stats.push({
      valueText,
      label,
      text: `${valueText} ${label}`,
      isNegative,
    });
  }

  const grade = String(input?.grade || "").trim() || "—";
  const gradeColor = GRADE_STYLES[input?.gradeColor] ? input.gradeColor : "grade-f";
  const score = typeof input?.score === "number" && Number.isFinite(input.score)
    ? Math.round(input.score)
    : null;
  const scoreText = score !== null ? `${score}%` : null;

  const low = parsePrice(input?.price?.low);
  const fair = parsePrice(input?.price?.fair);
  const high = parsePrice(input?.price?.high);
  const hasFullBand = low !== null && fair !== null && high !== null;

  const price = hasFullBand
    ? {
        available: true,
        title: t.cardPriceTitle,
        low,
        fair,
        high,
        lowLabel: t.cardMin,
        fairLabel: t.cardFair,
        highLabel: t.cardHigh,
        lowText: `${formatPlat(low, isEs)} p`,
        fairText: `${formatPlat(fair, isEs)} p`,
        highText: `${formatPlat(high, isEs)} p`,
        position: posicionEnBanda({ low, fair, high }),
        noEstimateText: null,
      }
    : {
        available: false,
        title: t.cardPriceTitle,
        low: null,
        fair: null,
        high: null,
        lowLabel: t.cardMin,
        fairLabel: t.cardFair,
        highLabel: t.cardHigh,
        lowText: null,
        fairText: null,
        highText: null,
        position: null,
        noEstimateText: t.cardNoEstimate,
      };

  const rawLevel = input?.confidence?.level;
  const level = rawLevel === "alta" || rawLevel === "media" || rawLevel === "baja" || rawLevel === "unavailable"
    ? rawLevel
    : null;
  const pips = level === "alta" ? 3 : level === "media" ? 2 : level === "baja" ? 1 : 0;
  const sourceText = input?.confidence?.source
    ? rotuloBanda(input.confidence.source, isEs).corto
    : null;
  const confidence = {
    level,
    pips,
    text: textoConfianzaTasacion(level, isEs),
    sourceText,
  };

  const dateObj = resolveDate(input?.date);
  return {
    lang: isEs ? "es" : "en",
    weapon,
    rivenName,
    weaponImage,
    rank,
    rolls,
    rankText,
    rollsText,
    metaItems,
    stats,
    grade,
    gradeColor,
    gradeLabel: t.cardGrade,
    score,
    scoreText,
    price,
    confidence,
    disclaimer: t.cardDisclaimer,
    dateIso: formatIsoDate(dateObj),
    dateText: formatDisplayDate(dateObj, isEs),
    brand: "voidstonks.com",
    fileName: safeShareFileName(weapon, dateObj),
  };
}

function loadLocalImage(src) {
  if (!isLocalAssetUrl(src) || typeof Image !== "function") return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const done = (img) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(img);
    };
    const img = new Image();
    const timer = setTimeout(() => done(null), 1500);
    img.onload = () => done(img.naturalWidth > 0 ? img : null);
    img.onerror = () => done(null);
    img.src = src;
  });
}

function roundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function measureWidth(ctx, text) {
  if (typeof ctx.measureText === "function") {
    const m = ctx.measureText(text);
    if (m && typeof m.width === "number") return m.width;
  }
  return String(text).length * 8;
}

function fitText(ctx, text, maxWidth) {
  const str = String(text ?? "");
  if (!str || maxWidth <= 0) return "";
  if (measureWidth(ctx, str) <= maxWidth) return str;
  const ellipsis = "...";
  if (measureWidth(ctx, ellipsis) >= maxWidth) return "";
  let lo = 0;
  let hi = str.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measureWidth(ctx, str.slice(0, mid).trimEnd() + ellipsis) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return str.slice(0, lo).trimEnd() + ellipsis;
}

function drawContainedImage(ctx, img, x, y, w, h) {
  if (!img || !img.naturalWidth || !img.naturalHeight) return;
  const scale = Math.min(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  try {
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  } catch {}
}

export async function renderShareCardCanvas(cardData, options = {}) {
  const width = Math.min(800, Math.max(480, Math.round(options.width || CARD_WIDTH)));
  const pad = 26;
  const innerW = width - pad * 2;
  const headerH = cardData.rivenName ? 104 : 80;
  const statsCount = Math.max(1, cardData.stats.length);
  const statsBoxH = 24 + statsCount * 32;
  const priceBoxH = cardData.price.available ? 142 : 98;
  const footerH = 40;
  const height = 24 + headerH + 14 + statsBoxH + 14 + priceBoxH + 14 + footerH + 16;

  const createCanvas = options.createCanvas || (() => {
    if (typeof document !== "undefined" && typeof document.createElement === "function") {
      return document.createElement("canvas");
    }
    return null;
  });
  const canvas = createCanvas(width, height);
  if (!canvas) return null;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return null;

  const loader = options.loadImage || loadLocalImage;
  const safeLoad = (src) => (isLocalAssetUrl(src) ? Promise.resolve(loader(src)).catch(() => null) : Promise.resolve(null));
  const [weaponImg, platImg, rivenImg] = await Promise.all([
    safeLoad(cardData.weaponImage),
    safeLoad(PLAT_ASSET),
    safeLoad(RIVEN_ASSET),
  ]);

  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, "#150e21");
  bgGrad.addColorStop(0.55, "#1d122d");
  bgGrad.addColorStop(1, "#0d0914");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  if (typeof ctx.createRadialGradient === "function") {
    const glowLeft = ctx.createRadialGradient(120, 70, 10, 120, 70, 320);
    glowLeft.addColorStop(0, "rgba(162, 53, 226, 0.24)");
    glowLeft.addColorStop(1, "rgba(162, 53, 226, 0)");
    ctx.fillStyle = glowLeft;
    ctx.fillRect(0, 0, width, height);

    const glowRight = ctx.createRadialGradient(width - 90, 50, 10, width - 90, 50, 260);
    glowRight.addColorStop(0, "rgba(212, 175, 55, 0.14)");
    glowRight.addColorStop(1, "rgba(212, 175, 55, 0)");
    ctx.fillStyle = glowRight;
    ctx.fillRect(0, 0, width, height);
  }

  const topBar = ctx.createLinearGradient(0, 0, width, 0);
  topBar.addColorStop(0, "#d4af37");
  topBar.addColorStop(0.5, "#a235e2");
  topBar.addColorStop(1, "#6d28d9");
  ctx.fillStyle = topBar;
  ctx.fillRect(0, 0, width, 4);

  roundedRectPath(ctx, 1, 1, width - 2, height - 2, 14);
  ctx.strokeStyle = "rgba(208, 96, 255, 0.42)";
  ctx.lineWidth = 2;
  ctx.stroke();

  let cursorY = 24;
  const gradeW = 76;
  const gradeX = width - pad - gradeW;
  const gStyle = GRADE_STYLES[cardData.gradeColor] || GRADE_STYLES["grade-f"];

  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.font = `700 11px ${FONT_SANS}`;
  ctx.fillStyle = "#9a8db0";
  ctx.fillText(cardData.gradeLabel.toUpperCase(), gradeX + gradeW / 2, cursorY + 8);

  roundedRectPath(ctx, gradeX, cursorY + 18, gradeW, 56, 10);
  ctx.fillStyle = gStyle.bg;
  ctx.fill();
  ctx.strokeStyle = gStyle.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const gradeFontSize = cardData.grade.length >= 3 ? 23 : 28;
  ctx.font = `900 ${gradeFontSize}px ${FONT_SANS}`;
  ctx.fillStyle = gStyle.fg;
  ctx.fillText(fitText(ctx, cardData.grade, gradeW - 10), gradeX + gradeW / 2, cursorY + 47);

  if (cardData.scoreText) {
    ctx.font = `700 12px ${FONT_SANS}`;
    ctx.fillStyle = "#dcb3ff";
    ctx.fillText(cardData.scoreText, gradeX + gradeW / 2, cursorY + 88);
  }

  let headTextX = pad;
  if (weaponImg) {
    roundedRectPath(ctx, pad, cursorY + 6, 84, 64, 10);
    ctx.fillStyle = "rgba(10, 7, 17, 0.72)";
    ctx.fill();
    ctx.strokeStyle = "rgba(208, 96, 255, 0.28)";
    ctx.lineWidth = 1;
    ctx.stroke();
    drawContainedImage(ctx, weaponImg, pad + 6, cursorY + 12, 72, 52);
    headTextX = pad + 98;
  }

  const headMaxW = Math.max(80, gradeX - headTextX - 18);
  ctx.textAlign = "left";
  ctx.font = `800 28px ${FONT_SANS}`;
  ctx.fillStyle = "#f7f2ff";
  ctx.fillText(fitText(ctx, cardData.weapon, headMaxW), headTextX, cursorY + 24);

  if (cardData.rivenName) {
    ctx.font = `600 16px ${FONT_SANS}`;
    ctx.fillStyle = "#dcb3ff";
    ctx.fillText(fitText(ctx, cardData.rivenName, headMaxW), headTextX, cursorY + 52);
  }

  let pillX = headTextX;
  const pillY = cardData.rivenName ? cursorY + 72 : cursorY + 48;
  ctx.font = `600 12px ${FONT_SANS}`;
  for (const metaLabel of cardData.metaItems) {
    const availW = gradeX - pillX - 18;
    if (availW < 36) break;
    const text = fitText(ctx, metaLabel, availW - 20);
    const pillW = Math.min(availW, measureWidth(ctx, text) + 20);
    roundedRectPath(ctx, pillX, pillY, pillW, 24, 6);
    ctx.fillStyle = "rgba(162, 53, 226, 0.18)";
    ctx.fill();
    ctx.strokeStyle = "rgba(208, 96, 255, 0.36)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "#e6d7f7";
    ctx.fillText(text, pillX + 10, pillY + 12.5);
    pillX += pillW + 8;
  }

  cursorY += headerH + 14;

  roundedRectPath(ctx, pad, cursorY, innerW, statsBoxH, 12);
  ctx.fillStyle = "rgba(10, 7, 17, 0.62)";
  ctx.fill();
  ctx.strokeStyle = "rgba(208, 96, 255, 0.24)";
  ctx.lineWidth = 1;
  ctx.stroke();

  cardData.stats.forEach((stat, idx) => {
    const rowTop = cursorY + 12 + idx * 32;
    const rowMid = rowTop + 16;
    if (idx > 0) {
      ctx.beginPath();
      ctx.moveTo(pad + 16, rowTop);
      ctx.lineTo(pad + innerW - 16, rowTop);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.06)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    roundedRectPath(ctx, pad + 14, rowMid - 9, 3, 18, 2);
    ctx.fillStyle = stat.isNegative ? "#ff5c5c" : "#c080e0";
    ctx.fill();

    ctx.textAlign = "left";
    ctx.font = `800 17px ${FONT_SANS}`;
    const valStr = fitText(ctx, stat.valueText, 130);
    ctx.fillStyle = stat.isNegative ? "#ff5c5c" : "#e4c465";
    ctx.fillText(valStr, pad + 26, rowMid);

    const valW = measureWidth(ctx, valStr);
    const labelX = pad + 26 + valW + 10;
    const labelMaxW = Math.max(40, pad + innerW - 16 - labelX);
    ctx.font = `600 16px ${FONT_SANS}`;
    ctx.fillStyle = stat.isNegative ? "#ff7b7b" : "#f2ecfa";
    ctx.fillText(fitText(ctx, stat.label, labelMaxW), labelX, rowMid);
  });

  cursorY += statsBoxH + 14;

  roundedRectPath(ctx, pad, cursorY, innerW, priceBoxH, 12);
  ctx.fillStyle = "rgba(10, 7, 17, 0.68)";
  ctx.fill();
  ctx.strokeStyle = "rgba(212, 175, 55, 0.32)";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.font = `800 11px ${FONT_SANS}`;
  ctx.fillStyle = "#c080e0";
  ctx.fillText(fitText(ctx, cardData.price.title.toUpperCase(), innerW - 36), pad + 18, cursorY + 20);

  const bandX = pad + 18;
  const bandW = innerW - 36;

  if (cardData.price.available) {
    const colW = bandW / 3;
    const cols = [
      { align: "left", x: bandX, label: cardData.price.lowLabel, value: cardData.price.lowText, labelColor: "#9a8db0", valColor: "#f4effa", size: 22 },
      { align: "center", x: bandX + bandW / 2, label: cardData.price.fairLabel, value: cardData.price.fairText, labelColor: "#e4c465", valColor: "#ffd700", size: 26, icon: platImg },
      { align: "right", x: bandX + bandW, label: cardData.price.highLabel, value: cardData.price.highText, labelColor: "#9a8db0", valColor: "#f4effa", size: 22 },
    ];
    for (const col of cols) {
      ctx.textAlign = col.align;
      ctx.font = `700 11px ${FONT_SANS}`;
      ctx.fillStyle = col.labelColor;
      ctx.fillText(fitText(ctx, col.label.toUpperCase(), colW - 8), col.x, cursorY + 44);

      ctx.font = `800 ${col.size}px ${FONT_SANS}`;
      ctx.fillStyle = col.valColor;
      const maxValW = col.icon ? colW - 28 : colW - 8;
      const fitted = fitText(ctx, col.value, maxValW);
      if (col.icon) {
        const tw = measureWidth(ctx, fitted);
        const totalW = tw + 22;
        const startX = col.x - totalW / 2;
        ctx.textAlign = "left";
        ctx.fillText(fitted, startX, cursorY + 68);
        drawContainedImage(ctx, col.icon, startX + tw + 6, cursorY + 59, 16, 16);
      } else {
        ctx.fillText(fitted, col.x, cursorY + 68);
      }
    }

    const barY = cursorY + 90;
    roundedRectPath(ctx, bandX, barY, bandW, 8, 4);
    const barGrad = ctx.createLinearGradient(bandX, barY, bandX + bandW, barY);
    barGrad.addColorStop(0, "rgba(197, 168, 86, 0.2)");
    barGrad.addColorStop(1, "rgba(212, 175, 55, 0.78)");
    ctx.fillStyle = barGrad;
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
    ctx.lineWidth = 1;
    ctx.stroke();

    if (cardData.price.position !== null) {
      const markerX = bandX + Math.max(2, Math.min(bandW - 2, cardData.price.position * bandW));
      roundedRectPath(ctx, markerX - 2, barY - 4, 4, 16, 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
    }
  } else {
    ctx.textAlign = "center";
    ctx.font = `700 20px ${FONT_SANS}`;
    ctx.fillStyle = "#9a8db0";
    ctx.fillText(fitText(ctx, cardData.price.noEstimateText, bandW), bandX + bandW / 2, cursorY + 48);
  }

  const confY = cardData.price.available ? cursorY + 120 : cursorY + 78;
  let confX = bandX;
  ctx.textAlign = "left";
  if (cardData.confidence.sourceText) {
    ctx.font = `700 12px ${FONT_SANS}`;
    ctx.fillStyle = "#9a8db0";
    const srcLabel = `${cardData.confidence.sourceText}:`;
    ctx.fillText(srcLabel, confX, confY);
    confX += measureWidth(ctx, srcLabel) + 8;
  }

  const pipColor = CONF_COLORS[cardData.confidence.level] || null;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(confX + 4.5, confY, 4.5, 0, Math.PI * 2);
    if (i < cardData.confidence.pips && pipColor) {
      ctx.fillStyle = pipColor;
      ctx.fill();
    } else {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.3)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    confX += 13;
  }

  confX += 4;
  ctx.font = `700 13px ${FONT_SANS}`;
  ctx.fillStyle = "#e8ddf5";
  const confMaxW = Math.max(60, pad + innerW - 18 - confX);
  ctx.fillText(fitText(ctx, cardData.confidence.text, confMaxW), confX, confY);

  cursorY += priceBoxH + 14;

  ctx.beginPath();
  ctx.moveTo(pad, cursorY);
  ctx.lineTo(pad + innerW, cursorY);
  ctx.strokeStyle = "rgba(208, 96, 255, 0.2)";
  ctx.lineWidth = 1;
  ctx.stroke();

  const footY = cursorY + 22;
  ctx.font = `700 12px ${FONT_SANS}`;
  const brandW = measureWidth(ctx, cardData.brand);
  ctx.font = `500 12px ${FONT_SANS}`;
  const datePart = `${cardData.dateText}  |  `;
  const dateW = measureWidth(ctx, datePart);
  const iconSpace = rivenImg ? 20 : 0;
  const rightTotalW = dateW + iconSpace + brandW;
  const rightStartX = pad + innerW - rightTotalW;

  ctx.textAlign = "left";
  ctx.fillStyle = "#9a8db0";
  ctx.fillText(datePart, rightStartX, footY);
  if (rivenImg) {
    drawContainedImage(ctx, rivenImg, rightStartX + dateW, footY - 8, 15, 15);
  }
  ctx.font = `700 12px ${FONT_SANS}`;
  ctx.fillStyle = "#e4c465";
  ctx.fillText(cardData.brand, rightStartX + dateW + iconSpace, footY);

  const discMaxW = Math.max(80, rightStartX - pad - 16);
  ctx.font = `500 12px ${FONT_SANS}`;
  ctx.fillStyle = "#9a8db0";
  ctx.fillText(fitText(ctx, cardData.disclaimer, discMaxW), pad, footY);

  return canvas;
}

export async function shareCardToPngBlob(cardData, options = {}) {
  const canvas = await renderShareCardCanvas(cardData, options);
  if (!canvas) throw new Error("Canvas unavailable");
  if (typeof canvas.toBlob === "function") {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Empty PNG blob"));
      }, "image/png");
    });
  }
  if (typeof canvas.convertToBlob === "function") {
    const blob = await canvas.convertToBlob({ type: "image/png" });
    if (blob) return blob;
  }
  throw new Error("PNG export unavailable");
}

function downloadPngBlob(blob, fileName, env) {
  const doc = env?.document;
  const urlApi = env?.URL;
  if (!doc || typeof doc.createElement !== "function" || typeof urlApi?.createObjectURL !== "function") {
    return false;
  }
  const url = urlApi.createObjectURL(blob);
  try {
    const link = doc.createElement("a");
    link.href = url;
    link.download = fileName;
    doc.body?.appendChild?.(link);
    link.click();
    link.remove?.();
    return true;
  } catch {
    return false;
  } finally {
    urlApi.revokeObjectURL?.(url);
  }
}

export async function copyOrDownloadShareCard(blobPromise, fileName, env = globalThis) {
  let resolvedBlob = null;
  const tracked = Promise.resolve(blobPromise).then((blob) => {
    if (!blob) throw new Error("Empty image blob");
    resolvedBlob = blob;
    return blob;
  });
  tracked.catch(() => {});

  const nav = env?.navigator;
  const ClipItem = env?.ClipboardItem;
  if (typeof ClipItem === "function" && typeof nav?.clipboard?.write === "function") {
    try {
      const item = new ClipItem({ "image/png": tracked });
      await nav.clipboard.write([item]);
      return { status: "copied", fileName };
    } catch {}
  }

  try {
    if (!resolvedBlob) resolvedBlob = await tracked;
  } catch {
    return { status: "error", fileName };
  }

  return downloadPngBlob(resolvedBlob, fileName, env)
    ? { status: "downloaded", fileName }
    : { status: "error", fileName };
}
