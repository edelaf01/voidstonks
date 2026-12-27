import { copiesForMaxRank, maxRankOf } from "../vosfor_math.js";
import { sinAcentos } from "../vision/ocr_words.js";

const CLAVES_PROHIBIDAS = new Set(["__proto__", "constructor", "prototype"]);
const RE_SLUG = /^[a-z0-9_]{1,80}$/;
const RARITIES = ["COMMON", "UNCOMMON", "RARE", "LEGENDARY"];

export function validaArcanos(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out = {};
  for (const [slug, qty] of Object.entries(raw)) {
    if (CLAVES_PROHIBIDAS.has(slug) || !RE_SLUG.test(slug)) return null;
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 0) return null;
    out[slug] = qty;
  }
  return out;
}

export function mezclaArcanosInventario(actual, lista) {
  const out = {};
  if (actual && typeof actual === "object" && !Array.isArray(actual)) {
    for (const [k, v] of Object.entries(actual)) {
      if (!CLAVES_PROHIBIDAS.has(k) && RE_SLUG.test(k) && Number.isInteger(v) && v > 0) out[k] = v;
    }
  }
  let cambio = false;
  for (const item of Array.isArray(lista) ? lista : []) {
    const slug = item?.slug;
    const qty = item?.qty;
    if (!slug || CLAVES_PROHIBIDAS.has(slug) || !RE_SLUG.test(slug)) continue;
    if (!Number.isInteger(qty) || qty <= 0) continue;
    if (out[slug] !== qty) {
      out[slug] = qty;
      cambio = true;
    }
  }
  return { inventario: out, cambio };
}

export function sumaArcanosRecompensa(actual, items) {
  const out = {};
  if (actual && typeof actual === "object" && !Array.isArray(actual)) {
    for (const [k, v] of Object.entries(actual)) {
      if (!CLAVES_PROHIBIDAS.has(k) && RE_SLUG.test(k) && Number.isInteger(v) && v > 0) out[k] = v;
    }
  }
  const añadidas = [];
  for (const item of Array.isArray(items) ? items : []) {
    const slug = item?.slug;
    if (!slug || CLAVES_PROHIBIDAS.has(slug) || !RE_SLUG.test(slug)) continue;
    const qty = Math.max(1, Math.floor(Number(item.qty) || 1));
    out[slug] = (out[slug] || 0) + qty;
    añadidas.push(qty > 1 ? `${item.name} ×${qty}` : item.name);
  }
  return { inventario: out, añadidas };
}

export function resumenInventarioArcanos(arcaneInventory, arcanes, { veredictoDe, lang = "en" } = {}) {
  const filas = [];
  let copias = 0;
  let platVendible = 0;
  let vosforDisoluble = 0;
  const inv = arcaneInventory && typeof arcaneInventory === "object" ? arcaneInventory : {};

  for (const [slug, rawQty] of Object.entries(inv)) {
    if (CLAVES_PROHIBIDAS.has(slug)) continue;
    const qty = Math.floor(Number(rawQty) || 0);
    if (qty <= 0) continue;
    const meta = arcanes?.[slug] || {};
    const nombre = (lang === "es" ? meta.es : meta.en) || meta.en || slug;
    const veredicto = veredictoDe?.(slug) || {};
    const accion = veredicto.bestAction || "pending";
    const maxRank = maxRankOf(meta);
    const copiesMax = copiesForMaxRank(meta);
    const rangosMax = Math.floor(qty / copiesMax);
    const rem = qty % copiesMax;
    const faltan = rem > 0 ? copiesMax - rem : copiesMax;
    const precioR0 = veredicto.sell || 0;
    const precioMax = veredicto.sellR5 || 0;
    const vosforUnit = meta.vosfor ?? null;
    const vosforTotal = vosforUnit != null ? vosforUnit * qty : null;
    const platTotal = accion === "sell_max" && precioMax > 0
      ? Math.round(rangosMax * precioMax + rem * precioR0)
      : (precioR0 > 0 ? Math.round(qty * precioR0) : 0);
    const categoria = (accion === "sell_max" || accion === "sell_r0")
      ? "sell"
      : accion === "dissolve"
        ? "dissolve"
        : accion === "even"
          ? "even"
          : "nodata";

    copias += qty;
    if (categoria === "sell") platVendible += platTotal;
    if (categoria === "dissolve" && vosforTotal != null) vosforDisoluble += vosforTotal;

    filas.push({
      slug,
      nombre,
      qty,
      accion,
      categoria,
      maxRank,
      copiesMax,
      rangosMax,
      rem,
      faltan,
      precioR0,
      precioMax,
      vosforUnit,
      vosforTotal,
      platTotal,
    });
  }

  return {
    filas,
    totales: {
      distintos: filas.length,
      copias,
      platVendible,
      vosforDisoluble,
    },
  };
}

export function filtraYOrdenaArcanos(filas, { filtro = "all", busqueda = "", orden = "plat" } = {}) {
  const q = sinAcentos(busqueda).toLowerCase().trim();
  const filtradas = (Array.isArray(filas) ? filas : []).filter((f) => {
    if (filtro !== "all" && f.categoria !== filtro) return false;
    if (!q) return true;
    return sinAcentos(f.nombre).toLowerCase().includes(q) || f.slug.includes(q);
  });

  const esCerca = (f) => f.rem > 0 && f.accion === "sell_max";
  return filtradas.sort((a, b) => {
    if (orden === "cerca") {
      const ca = esCerca(a) ? 0 : 1;
      const cb = esCerca(b) ? 0 : 1;
      if (ca !== cb) return ca - cb;
      if (ca === 0) return (a.faltan - b.faltan) || (b.precioMax - a.precioMax);
      return (b.platTotal - a.platTotal) || a.nombre.localeCompare(b.nombre);
    }
    if (orden === "vosfor") return ((b.vosforTotal ?? -1) - (a.vosforTotal ?? -1)) || (b.qty - a.qty);
    if (orden === "qty") return (b.qty - a.qty) || (b.platTotal - a.platTotal);
    if (orden === "alpha") return a.nombre.localeCompare(b.nombre);
    return (b.platTotal - a.platTotal) || (b.precioMax - a.precioMax) || a.nombre.localeCompare(b.nombre);
  });
}

export function coleccionesParaInventario(
  data,
  arcaneInventory,
  { getStat, evalPack, evalUnit, realizableR0, realizableMax, hasR5Market, effortPl = 2 },
) {
  const packs = Array.isArray(data?.packs) ? data.packs : [];
  const arcanes = data?.arcanes || {};
  const inv = arcaneInventory && typeof arcaneInventory === "object" ? arcaneInventory : {};

  return packs.map((pack) => {
    const baseEv = evalPack(pack);
    const byRarity = {};
    for (const r of RARITIES) byRarity[r] = [];
    const unidad = new Map();
    const enProgreso = [];
    const ganancias = new Map();
    let enInv = 0;

    for (const slug of pack.items || []) {
      const meta = arcanes[slug];
      if (!meta) continue;
      byRarity[meta.rarity]?.push(slug);
      const st = getStat(slug);
      const baseUnit = evalUnit(meta, st);
      let margUnit = baseUnit;
      const qty = Math.max(0, Math.floor(Number(inv[slug]) || 0));
      if (qty > 0) enInv++;
      const copiesMax = copiesForMaxRank(meta);
      const rem = qty % copiesMax;
      const faltan = rem > 0 ? copiesMax - rem : copiesMax;

      if (rem > 0 && st && hasR5Market(st)) {
        const r5Net = Math.max(0, realizableMax(st) - effortPl);
        const r0Net = Math.max(0, realizableR0(st) - effortPl);
        if (r5Net > r0Net * copiesMax) {
          const marg = Math.min(r5Net, (r5Net - rem * r0Net) / faltan);
          margUnit = Math.max(baseUnit, marg);
        }
      }
      if (rem > 0 && margUnit > baseUnit + 0.1) {
        ganancias.set(slug, margUnit - baseUnit);
        enProgreso.push({
          slug,
          en: meta.en,
          es: meta.es || meta.en,
          rem,
          copiesMax,
          faltan,
          maxRank: maxRankOf(meta),
          sellR5: Math.round(realizableMax(st)),
        });
      }
      unidad.set(slug, margUnit);
    }

    let evConInv = 0;
    for (const roll of pack.rolls || []) {
      for (const r of RARITIES) {
        const w = roll[r] || 0;
        const grupo = byRarity[r];
        if (!w || !grupo.length) continue;
        let sum = 0;
        for (const slug of grupo) sum += unidad.get(slug) || 0;
        evConInv += w * (sum / grupo.length);
      }
    }

    const evBase = baseEv.evPlat;
    const evFinal = Math.round(evConInv * 10) / 10;
    const extra = Math.round(Math.max(0, evFinal - evBase) * 10) / 10;
    enProgreso.sort((a, b) => ((ganancias.get(b.slug) || 0) - (ganancias.get(a.slug) || 0)) || (a.faltan - b.faltan) || (b.sellR5 - a.sellR5));

    const topMeta = baseEv.top?.slug ? arcanes[baseEv.top.slug] : null;
    const topSt = baseEv.top?.slug ? getStat(baseEv.top.slug) : null;
    const top = topMeta ? {
      slug: baseEv.top.slug,
      en: topMeta.en,
      es: topMeta.es || topMeta.en,
      maxRank: maxRankOf(topMeta),
      sellMax: Math.round(hasR5Market(topSt) ? realizableMax(topSt) : realizableR0(topSt)),
    } : null;

    return {
      id: pack.id,
      en: pack.en,
      es: pack.es || pack.en,
      evBase,
      evConInv: evFinal,
      extra,
      ready: baseEv.ready,
      enInv,
      total: (pack.items || []).length,
      cerca: enProgreso.length,
      evVosfor: baseEv.evVosfor ?? 0,
      avgVolume: baseEv.avgVolume ?? 0,
      top,
      enProgreso: enProgreso.slice(0, 3),
    };
  }).sort((a, b) => (b.evConInv - a.evConInv) || (b.evBase - a.evBase));
}
