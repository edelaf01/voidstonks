import { RIVEN_STATS, canBeNegative } from "../config.js";

const VERSION = "1";
const MIN_RANK = 0;
const MAX_RANK = 8;
const MIN_ROLLS = 0;
const MAX_ROLLS = 9999;
const MIN_MR = 8;
const MAX_MR = 16;
const MAX_STAT_VAL = 1000;
const MAX_WEAPON_LEN = 100;
const POLARITIES = new Set(["V", "D", "-", "None"]);
const INT_RE = /^\d+$/;
const NUM_RE = /^\d+(?:\.\d+)?$/;

const STAT_BY_SLUG = new Map(RIVEN_STATS.map((s) => [s.slug, s]));
const STAT_BY_NAME = new Map();
for (const s of RIVEN_STATS) {
  STAT_BY_NAME.set(s.name_en.toLowerCase(), s);
}
STAT_BY_NAME.set("critical chance", STAT_BY_SLUG.get("critical_chance"));
STAT_BY_NAME.set("critical damage", STAT_BY_SLUG.get("critical_damage"));
STAT_BY_NAME.set("fire rate", STAT_BY_SLUG.get("fire_rate_/_attack_speed"));
STAT_BY_NAME.set("attack speed", STAT_BY_SLUG.get("fire_rate_/_attack_speed"));

function resolveStatDef(stat) {
  if (!stat || typeof stat !== "object") return null;
  if (typeof stat.slug === "string") {
    const bySlug = STAT_BY_SLUG.get(stat.slug.trim());
    if (bySlug) return bySlug;
  }
  if (typeof stat.name === "string") {
    const key = stat.name.trim().toLowerCase();
    return STAT_BY_NAME.get(key) || STAT_BY_SLUG.get(key) || null;
  }
  return null;
}

function hasControlChar(str) {
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if (c < 32 || c === 127) return true;
  }
  return false;
}

function validWeapon(raw) {
  if (typeof raw !== "string") return "";
  const weapon = raw.trim();
  if (!weapon || weapon.length > MAX_WEAPON_LEN) return "";
  if (weapon.includes("~") || hasControlChar(weapon)) return "";
  return weapon;
}

function parseIntInRange(raw, min, max) {
  if (typeof raw !== "string" || !INT_RE.test(raw)) return null;
  const n = Number.parseInt(raw, 10);
  return Number.isSafeInteger(n) && n >= min && n <= max ? n : null;
}

function parseStatVal(raw) {
  if (typeof raw !== "string" || !NUM_RE.test(raw)) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 && n <= MAX_STAT_VAL ? n : null;
}

function formatStatVal(val) {
  return String(Number(val.toFixed(2)));
}

export function encodeRivenCtx(roll) {
  if (!roll || typeof roll !== "object") return null;
  const weapon = validWeapon(roll.weapon ?? roll.weaponName);
  if (!weapon) return null;

  const rank = roll.rank == null || roll.rank === "" ? 8 : (typeof roll.rank === "boolean" ? NaN : Number(roll.rank));
  if (!Number.isInteger(rank) || rank < MIN_RANK || rank > MAX_RANK) return null;

  const polarity = roll.polarity == null || roll.polarity === "" ? "None" : String(roll.polarity);
  if (!POLARITIES.has(polarity)) return null;

  const rolls = roll.rolls == null || roll.rolls === "" ? null : (typeof roll.rolls === "boolean" ? NaN : Number(roll.rolls));
  if (rolls !== null && (!Number.isInteger(rolls) || rolls < MIN_ROLLS || rolls > MAX_ROLLS)) return null;

  const mr = roll.mr == null || roll.mr === "" ? null : (typeof roll.mr === "boolean" ? NaN : Number(roll.mr));
  if (mr !== null && (!Number.isInteger(mr) || mr < MIN_MR || mr > MAX_MR)) return null;

  if (!Array.isArray(roll.stats)) return null;
  const seen = new Set();
  const positives = [];
  let negative = null;

  for (const stat of roll.stats) {
    const def = resolveStatDef(stat);
    if (!def || seen.has(def.slug)) return null;
    if (typeof stat.value === "boolean" || stat.value === "" || stat.value == null) return null;
    const rawNum = Number(stat.value);
    if (!Number.isFinite(rawNum)) return null;
    const isPositive = stat.isPositive != null ? Boolean(stat.isPositive) : rawNum > 0;
    const mag = isPositive ? rawNum : Math.abs(rawNum);
    if (!(mag > 0) || mag > MAX_STAT_VAL) return null;
    seen.add(def.slug);
    if (isPositive) {
      positives.push([def.slug, formatStatVal(mag)]);
    } else {
      if (negative || !canBeNegative(def.name_en)) return null;
      negative = [`-${def.slug}`, formatStatVal(mag)];
    }
  }

  if (positives.length < 2 || positives.length > 3) return null;

  const parts = [weapon, VERSION, String(rank), polarity, rolls === null ? "-" : String(rolls), mr === null ? "-" : String(mr)];
  for (const [slug, val] of positives) parts.push(slug, val);
  if (negative) parts.push(negative[0], negative[1]);
  return parts.join("~");
}

export function encodeRivenHash(roll) {
  const ctx = encodeRivenCtx(roll);
  return ctx ? `#riven/${encodeURIComponent(ctx)}` : null;
}

export function parseRivenCtx(ctx) {
  if (typeof ctx !== "string") return null;
  const trimmed = ctx.trim();
  if (!trimmed) return null;

  const sep = trimmed.indexOf("~");
  if (sep < 0) {
    const weapon = validWeapon(trimmed);
    return weapon ? { weapon, roll: null } : null;
  }

  const parts = trimmed.split("~");
  const weapon = validWeapon(parts[0]);
  if (!weapon) return null;

  const fallback = { weapon, roll: null };
  if (parts.length < 10 || parts.length > 14 || parts.length % 2 !== 0) return fallback;
  if (parts[1] !== VERSION) return fallback;

  const rank = parseIntInRange(parts[2], MIN_RANK, MAX_RANK);
  if (rank === null) return fallback;

  const polarity = parts[3];
  if (!POLARITIES.has(polarity)) return fallback;

  const rolls = parts[4] === "-" ? null : parseIntInRange(parts[4], MIN_ROLLS, MAX_ROLLS);
  if (parts[4] !== "-" && rolls === null) return fallback;

  const mr = parts[5] === "-" ? null : parseIntInRange(parts[5], MIN_MR, MAX_MR);
  if (parts[5] !== "-" && mr === null) return fallback;

  const seen = new Set();
  const stats = [];
  let posCount = 0;
  let negCount = 0;

  for (let i = 6; i < parts.length; i += 2) {
    const rawSlug = parts[i];
    const isNeg = rawSlug.startsWith("-");
    const slug = isNeg ? rawSlug.slice(1) : rawSlug;
    const def = STAT_BY_SLUG.get(slug);
    if (!def || seen.has(slug)) return fallback;
    if (isNeg && !canBeNegative(def.name_en)) return fallback;

    const mag = parseStatVal(parts[i + 1]);
    if (mag === null) return fallback;

    seen.add(slug);
    if (isNeg) {
      negCount++;
      if (negCount > 1) return fallback;
      stats.push({ slug, name: def.name_en, value: -mag, isPositive: false });
    } else {
      posCount++;
      if (posCount > 3) return fallback;
      stats.push({ slug, name: def.name_en, value: mag, isPositive: true });
    }
  }

  if (posCount < 2) return fallback;

  return {
    weapon,
    roll: { weapon, rank, polarity, rolls, mr, stats },
  };
}

export function parseRivenHash(hash) {
  const raw = String(hash || "").trim().replace(/^#/, "").trim();
  const cut = raw.indexOf("/");
  if (cut < 0) return null;
  if (raw.slice(0, cut).trim().toLowerCase() !== "riven") return null;
  let ctx = "";
  try {
    ctx = decodeURIComponent(raw.slice(cut + 1));
  } catch {
    return null;
  }
  return parseRivenCtx(ctx);
}
