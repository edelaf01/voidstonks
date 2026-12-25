import { state } from "../state.js";
import { TEXTS } from "../config.js";
import { getSlug } from "./slugs.utils.js";
import { rutaIconoArcano } from "./iconos_items.js";
import { CATULAST_RELICS } from "../assets/catulast_relics.js";

const iconPathCache = new Map();
const setNameCache = new Map();
const requiredCountCache = new Map();

export function getSetName(fullName) {
  if (!fullName) return "Otros";
  if (state.setDePieza?.[fullName]) return state.setDePieza[fullName];
  if (setNameCache.has(fullName)) return setNameCache.get(fullName);
  const match = fullName.match(/(.*?) (Prime|Vandal|Wraith)/);
  const res = match ? match[0].trim() : "Otros";
  setNameCache.set(fullName, res);
  return res;
}

export function getRequiredCount(setName, partName) {
  const cacheKey = `${setName}::${partName}`;
  if (requiredCountCache.has(cacheKey)) return requiredCountCache.get(cacheKey);

  const resolveCount = () => {
    const manifest = state.primeManifest || [];
    const weapons = state.weaponDetailsDB || [];
    const item =
      manifest.find((i) => i.name === setName) ||
      weapons.find((i) => i.name === setName);
    if (!item?.components) return 1;

    let cleanPart =
      partName === setName ? "Blueprint" : partName.replace(setName, "").trim();
    if (cleanPart.endsWith(" Blueprint"))
      cleanPart = cleanPart.replace(" Blueprint", "").trim();

    const comp = item.components.find(
      (c) =>
        c.name === cleanPart ||
        c.name + " Blueprint" === cleanPart ||
        setName + " " + c.name === partName,
    );
    return comp ? comp.itemCount : 1;
  };

  const res = resolveCount();
  if (state.primeManifest?.length || state.weaponDetailsDB?.length)
    requiredCountCache.set(cacheKey, res);
  return res;
}

export function calculateTotalFullSets(setName) {
  if (!setName || setName === "Otros") return 0;

  let allParts = [];
  if (state.setsDatabase?.[setName]) {
    allParts = state.setsDatabase[setName];
  } else {
    if (!globalThis.setPartsCache) globalThis.setPartsCache = new Map();
    if (!globalThis.setPartsCache.has(setName) || globalThis.setPartsCache.get(setName).length === 0) {
      const parts = Object.keys(state.itemsDatabase || {}).filter(
        (name) =>
          (name === setName || name.startsWith(setName + " ")) &&
          !name.endsWith(" Set")
      );
      globalThis.setPartsCache.set(setName, parts);
    }
    allParts = globalThis.setPartsCache.get(setName);
  }


  let possibleSets = Infinity;
  allParts.forEach((partName) => {
    const requiredCount = getRequiredCount(setName, partName);
    const owned = state.primeInventory[partName] || 0;
    const safeReq = requiredCount > 0 ? requiredCount : 1;
    const sets = Math.floor(owned / safeReq);
    if (!Number.isNaN(sets) && sets < possibleSets) {
      possibleSets = sets;
    }
  });
  if (possibleSets === Infinity || Number.isNaN(possibleSets)) {
    possibleSets = 0;
  }

  const setItemOwned = state.primeInventory[setName + " Set"] || 0;
  return possibleSets + setItemOwned;
}

export function getItemIcon(itemName) {
  if (!itemName) return null;
  if (iconPathCache.has(itemName)) return iconPathCache.get(itemName);

  const resolveIcon = () => {
    let originalName = itemName
        .toLowerCase()
        .trim()
        .replace(/^\d+x\s+/, "");

    if (originalName === "forma blueprint") {
      return "assets/relic_contents/forma.webp";
    }

    if (originalName === "silva & aegis prime") return "assets/relic_contents/silva__aegis_prime.webp";
    if (originalName === "kavasa prime" || originalName === "kavasa prime collar") return "assets/relic_contents/kavasa_prime_kubrow_collar.webp";

    const arcano = rutaIconoArcano(originalName);
    if (arcano) return arcano;

    const baseSlug = originalName
        .replace(" set", "")
        .replaceAll(/\s+&\s+/g, "__")
        .replaceAll(/[\s-]+/g, "_")
        .replaceAll(/[^a-z0-9_]/g, "");

    const pPrefix = originalName.includes("prime") ? "prime_" : "";
    const basePath = `assets/relic_contents/${pPrefix}`;

    if (originalName.includes("systems")) {
      const archwings = ["amesha", "odonata", "elytron", "itzal"];
      const isArchwing = archwings.some((aw) => originalName.includes(aw));
      return `${basePath}systems${isArchwing ? "_archwing" : ""}.webp`;
    }

    if (/limb(?!o)/.test(originalName)) {
      return `${basePath}blade.webp`;
    }

    if (originalName.includes("string")) {
      return `${basePath}stock.webp`;
    }

    if (
        originalName.includes("grip") ||
        originalName.includes("pouch") ||
        originalName.includes("band")
    ) {
      return `${basePath}grip.webp`;
    }

    const partMappings = [
      ["neuroptics", ["neuroptics"]],
      ["cerebrum", ["cerebrum"]],
      ["carapace", ["carapace"]],
      ["harness", ["harness"]],
      ["wings", ["wings"]],
      ["barrel", ["barrel"]],
      ["receiver", ["receiver"]],
      ["stock", ["stock", "motor"]],
      ["link", ["link", "chain", "buckle"]],
      ["blade", ["blade", "stars"]],
      ["hilt", ["hilt", "handle", "ornament", "tip", "guard"]],
      ["disc", ["disc"]],
      ["boot", ["boot"]],
      ["gauntlet", ["gauntlet"]],
      ["head", ["head"]],
      ["chassis", ["chassis"]],
    ];

    const match = partMappings.find(([_, keywords]) =>
        keywords.some((k) => originalName.includes(k)),
    );

    if (match) {
      return `${basePath}${match[0]}.webp`;
    }

    if (originalName.includes("blueprint") || originalName.endsWith(" bp")) {
      const setSlug = baseSlug.replace(/(_blueprint|_bp)$/, "");
      return `assets/relic_contents/${setSlug}.webp`;
    }

    return `assets/relic_contents/${baseSlug}.webp`;
  };

  const result = resolveIcon();
  iconPathCache.set(itemName, result);
  return result;
}

export const DEFAULT_WEAPON_SVG = `data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 128 128%22 width=%22100%25%22 height=%22100%25%22><defs><radialGradient id=%22bgGlow%22 cx=%2250%25%22 cy=%2250%25%22 r=%2250%25%22><stop offset=%220%25%22 stop-color=%22%231a2233%22 /><stop offset=%22100%25%22 stop-color=%22%230c0f17%22 /></radialGradient><linearGradient id=%22goldGrad%22 x1=%220%25%22 y1=%220%25%22 x2=%22100%25%22 y2=%22100%25%22><stop offset=%220%25%22 stop-color=%22%23ffe082%22 /><stop offset=%22100%25%22 stop-color=%22%23ffb300%22 /></linearGradient><filter id=%22glow%22><feGaussianBlur stdDeviation=%223%22 result=%22coloredBlur%22/><feMerge><feMergeNode in=%22coloredBlur%22/><feMergeNode in=%22SourceGraphic%22/></feMerge></filter></defs><rect width=%22100%25%22 height=%22100%25%22 fill=%22url(%23bgGlow)%22 rx=%2212%22 stroke=%22%2321263d%22 stroke-width=%221.5%22/><circle cx=%2264%22 cy=%2264%22 r=%2244%22 stroke=%22%2321263d%22 stroke-width=%222%22 fill=%22none%22 opacity=%220.6%22/><circle cx=%2264%22 cy=%2264%22 r=%2244%22 stroke=%22url(%23goldGrad)%22 stroke-width=%221.5%22 fill=%22none%22 stroke-dasharray=%2224 16%22 opacity=%220.4%22/><g filter=%22url(%23glow)%22 stroke=%22url(%23goldGrad)%22 stroke-width=%223.5%22 stroke-linecap=%22round%22 fill=%22none%22 opacity=%220.85%22><path d=%22M44 84 L84 44%22 /><path d=%22M40 76 L48 84%22 /><path d=%22M44 84 L38 90%22 stroke-width=%225%22 /><path d=%22M80 40 L88 32 M88 32 L84 32 M88 32 L88 36%22 stroke-width=%222%22 /></g><path d=%22M18 18 L24 18 M18 18 L18 24 M110 18 L104 18 M110 18 L110 24 M18 110 L24 110 M18 110 L18 104 M110 110 L104 110 M110 110 L110 104%22 stroke=%22%23383f61%22 stroke-width=%221%22 fill=%22none%22 opacity=%220.5%22/></svg>`;

export function progresoSets(setNames) {
  const piezas = [];
  let tengo = 0;
  let total = 0;
  let sets = Infinity;
  for (const setName of setNames) {
    const partes = state.setsDatabase?.[setName] || [];
    if (!partes.length) continue;
    for (const name of partes) {
      const req = getRequiredCount(setName, name) || 1;
      const qty = state.primeInventory?.[name] || 0;
      piezas.push({ set: setName, name, qty, req });
      tengo += Math.min(qty, req);
      total += req;
    }
    sets = Math.min(sets, calculateTotalFullSets(setName));
  }
  return { piezas, tengo, total, sets: Number.isFinite(sets) ? sets : 0 };
}

export function etiquetaProgresoSet(p) {
  const t = TEXTS[state.currentLang]?.inventory || {};
  if (!p?.total) return "";
  if (p.sets > 0) return (t.setSets || "x{n} sets").replace("{n}", p.sets);
  return (t.setPiezas || "{a}/{b}").replace("{a}", p.tengo).replace("{b}", p.total);
}

function bareRelicName(relicName) {
  return typeof relicName === "string" ? relicName.replace(/\s+Relic$/i, "").trim() : "";
}

export function catulastInfo(relicName) {
  const rank = CATULAST_RELICS[bareRelicName(relicName).toUpperCase()];
  if (!rank) return null;
  const t = TEXTS[state.currentLang] || TEXTS.en;
  return { text: t.catulast, title: t.catulastRank.replace("{n}", rank) };
}

export function getRelicStatus(relicName) {
  const clean = bareRelicName(relicName);
  const catulast = catulastInfo(clean);
  const base = (clean && state.activeResurgenceList?.has(clean.toUpperCase()))
    ? "aya"
    : (state.relicStatusDB?.[relicName] || state.relicStatusDB?.[clean] || "vaulted");
  if (catulast && base === "vaulted") return { key: "catulast", ...catulast };
  const t = TEXTS[state.currentLang] || TEXTS.en;
  const text = t[base] || t.vaulted || "VAULTED";
  if (catulast) return { key: base, text: `${text} · ${catulast.text}`, title: catulast.title };
  return { key: base, text };
}

export function isRelicVaulted(relicName, statusDB = state.relicStatusDB, resurgence = state.activeResurgenceList) {
  const clean = bareRelicName(relicName);
  if (!clean || resurgence?.has(clean.toUpperCase()) || catulastInfo(clean)) return false;
  return (statusDB?.[relicName] || statusDB?.[clean]) === "vaulted";
}

export function isPartVaulted(partName, itemsDB = state.itemsDatabase, statusDB = state.relicStatusDB, resurgence = state.activeResurgenceList) {
  const relics = itemsDB?.[partName];
  if (!Array.isArray(relics) || !relics.length) return false;
  return relics.every((r) => isRelicVaulted(r?.relic, statusDB, resurgence));
}
