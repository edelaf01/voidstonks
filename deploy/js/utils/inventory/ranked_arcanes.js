import { mezclaPiezas } from "./cambios_inventario.js";
import { maxRankOf } from "../vosfor_math.js";

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const RE_SLUG = /^[a-z0-9_]{1,80}$/;
export const RE_RANKED_KEY = /^[a-z0-9_]{1,80}@[1-5]$/;

export const isValidRankedSlug = (slug) => typeof slug === "string" && !FORBIDDEN_KEYS.has(slug) && RE_SLUG.test(slug);
const isValidRank = (rank) => Number.isInteger(rank) && rank >= 1 && rank <= 5;
const isPlainObject = (val) => Boolean(val) && typeof val === "object" && !Array.isArray(val);

export function validateRankedArcanes(raw) {
  if (!isPlainObject(raw)) return null;
  const out = {};
  for (const [slug, ranks] of Object.entries(raw)) {
    if (!isValidRankedSlug(slug) || !isPlainObject(ranks)) return null;
    const cleanRanks = {};
    for (const [rankKey, count] of Object.entries(ranks)) {
      if (FORBIDDEN_KEYS.has(rankKey) || !/^[1-5]$/.test(rankKey)) return null;
      if (typeof count !== "number" || !Number.isInteger(count) || count < 1) return null;
      cleanRanks[rankKey] = count;
    }
    if (Object.keys(cleanRanks).length > 0) out[slug] = cleanRanks;
  }
  return out;
}

export function cloneRankedArcanes(raw) {
  const out = {};
  if (!isPlainObject(raw)) return out;
  for (const [slug, ranks] of Object.entries(raw)) {
    if (!isValidRankedSlug(slug) || !isPlainObject(ranks)) continue;
    const cleanRanks = {};
    for (const [rankKey, count] of Object.entries(ranks)) {
      if (FORBIDDEN_KEYS.has(rankKey) || !/^[1-5]$/.test(rankKey)) continue;
      if (typeof count === "number" && Number.isInteger(count) && count > 0) {
        cleanRanks[rankKey] = count;
      }
    }
    if (Object.keys(cleanRanks).length > 0) out[slug] = cleanRanks;
  }
  return out;
}

export function flattenRankedArcanes(ranked) {
  const out = {};
  if (!isPlainObject(ranked)) return out;
  for (const [slug, ranks] of Object.entries(ranked)) {
    if (!isValidRankedSlug(slug) || !isPlainObject(ranks)) continue;
    for (const [rankKey, count] of Object.entries(ranks)) {
      if (FORBIDDEN_KEYS.has(rankKey) || !/^[1-5]$/.test(rankKey)) continue;
      const n = Math.floor(Number(count) || 0);
      if (n > 0) out[`${slug}@${rankKey}`] = n;
    }
  }
  return out;
}

export function unflattenRankedArcanes(flat) {
  const out = {};
  if (!isPlainObject(flat)) return out;
  for (const [key, count] of Object.entries(flat)) {
    if (FORBIDDEN_KEYS.has(key) || !RE_RANKED_KEY.test(key)) continue;
    if (typeof count !== "number" || !Number.isInteger(count) || count < 1) continue;
    const sep = key.lastIndexOf("@");
    const slug = key.slice(0, sep);
    const rankKey = key.slice(sep + 1);
    if (!out[slug]) out[slug] = {};
    out[slug][rankKey] = count;
  }
  return out;
}

export function sameRankedArcanes(a, b) {
  const fa = flattenRankedArcanes(a);
  const fb = flattenRankedArcanes(b);
  const keysA = Object.keys(fa);
  if (keysA.length !== Object.keys(fb).length) return false;
  for (const key of keysA) {
    if (!Object.hasOwn(fb, key) || fa[key] !== fb[key]) return false;
  }
  return true;
}

export function mergeRankedArcanesThreeWay(base, local, remote) {
  return unflattenRankedArcanes(
    mezclaPiezas(
      flattenRankedArcanes(base),
      flattenRankedArcanes(local),
      flattenRankedArcanes(remote),
    ),
  );
}

export function mergeRankedArcanesPage(current, scannedRows) {
  const out = cloneRankedArcanes(current);
  const pageTotals = new Map();
  for (const row of Array.isArray(scannedRows) ? scannedRows : []) {
    const slug = row?.slug;
    const rank = row?.rank;
    if (!isValidRankedSlug(slug) || !isValidRank(rank)) continue;
    const rawQty = row?.qty;
    if (Number.isInteger(rawQty) && rawQty <= 0) continue;
    const qty = Number.isInteger(rawQty) ? rawQty : 1;
    const key = `${slug}@${rank}`;
    pageTotals.set(key, (pageTotals.get(key) || 0) + qty);
  }
  let changed = false;
  for (const [key, pageCount] of pageTotals) {
    const sep = key.lastIndexOf("@");
    const slug = key.slice(0, sep);
    const rankKey = key.slice(sep + 1);
    const prev = out[slug]?.[rankKey] || 0;
    if (pageCount > prev) {
      if (!out[slug]) out[slug] = {};
      out[slug][rankKey] = pageCount;
      changed = true;
    }
  }
  return { ranked: out, changed };
}

export function countRankedArcanes(ranked) {
  let total = 0;
  for (const count of Object.values(flattenRankedArcanes(ranked))) total += count;
  return total;
}

export function summarizeRankedArcanes(ranked, arcanesMeta, { verdictOf, lang = "en" } = {}) {
  const rows = [];
  let totalCopies = 0;
  let totalPlat = 0;
  const src = cloneRankedArcanes(ranked);

  for (const [slug, ranks] of Object.entries(src)) {
    const meta = arcanesMeta?.[slug] || {};
    const name = (lang === "es" ? meta.es : meta.en) || meta.en || slug;
    const maxRank = maxRankOf(meta);
    const verdict = verdictOf?.(slug) || {};
    const sellR0 = verdict.sell || 0;
    const sellMax = verdict.sellR5 || 0;

    for (const [rankKey, count] of Object.entries(ranks)) {
      const rank = Number(rankKey);
      const isMax = rank >= maxRank;
      const unitPlat = isMax ? sellMax : 0;
      const rowTotal = Math.round(unitPlat * count);
      totalCopies += count;
      totalPlat += rowTotal;
      rows.push({ slug, name, rank, maxRank, count, isMax, unitPlat, totalPlat: rowTotal, sellR0, sellMax });
    }
  }

  rows.sort((a, b) => (b.totalPlat - a.totalPlat) || (b.rank - a.rank) || a.name.localeCompare(b.name));
  return { rows, totalCopies, totalPlat };
}
