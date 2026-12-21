// groups weapon variants toward the base weapon for fallback stat weights
export const VARIANT_PREFIXES = [
  'Kuva ', 'Tenet ', 'Prisma ', 'Dex ', 'Mara ', 'Mk1-', 'Mk1 ', 'Ceti ',
  'Mutalist ', 'Sancti ', 'Secura ', 'Rakta ', 'Telos ',
  'Synoid ', 'Vaykor ', 'Coda ', 'Carmine ', 'Shadow ',
];

export const VARIANT_SUFFIXES = [
  ' Prime', ' Wraith', ' Vandal', ' Prisma', ' Dex',
  ' Blueprint', ' Umbra', ' Coda',
];

export function extractFamilyName(weaponName) {
  const overrides = {
    "prisma dual decurions": "Dual Decurion",
    "dual decurions": "Dual Decurion",
    "prisma dual decurion": "Dual Decurion",
    "dex furis": "Afuris",
    "dex afuris": "Afuris",
    "pangolin prime": "Pangolin Sword",
    "prime laser rifle": "Laser Rifle",
    "prime burst laser": "Burst Laser",
    "prime robo-deth": "Robo-Deth",
    "prime deth machine rifle": "Deth Machine Rifle",
    "vaykor marelok": "Marelok",
    "vaykor hek": "Hek"
  };

  const lowerName = weaponName.trim().toLowerCase();
  if (overrides[lowerName]) {
    return overrides[lowerName];
  }

  const prefixes = VARIANT_PREFIXES;
  const suffixes = VARIANT_SUFFIXES;

  let name = weaponName.trim();

  for (const prefix of prefixes) {
    if (name.toLowerCase().startsWith(prefix.toLowerCase())) {
      name = name.substring(prefix.length).trim();
      break;
    }
  }

  for (const suffix of suffixes) {
    if (name.toLowerCase().endsWith(suffix.toLowerCase())) {
      name = name.substring(0, name.length - suffix.length).trim();
      break;
    }
  }

  return name;
}

export function getNakedName(name) {
  if (!name) return "";
  let s = name.toLowerCase().replaceAll("_", " ").trim();

  if (s === "dual decurions" || s === "prisma dual decurions") s = "dual decurion";
  if (s === "pangolin sword") s = "pangolin";

  const prefixes = [...VARIANT_PREFIXES.map(p => p.toLowerCase()), "prime "];
  const suffixes = VARIANT_SUFFIXES.map(x => x.toLowerCase());

  for (const pre of prefixes) {
    if (s.startsWith(pre)) {
      s = s.substring(pre.length);
      break;
    }
  }
  for (const suf of suffixes) {
    if (s.endsWith(suf)) {
      s = s.substring(0, s.length - suf.length);
      break;
    }
  }
  return s.trim();
}
