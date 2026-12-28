import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(SCRIPT_DIR, "..");
const CATALOG_PATH = join(ROOT, "deploy", "assets", "json", "vendedores_semanales.json");
const EXTRA_PATH = join(SCRIPT_DIR, "vendedores_semanales_extra.json");
const API = process.env.API || "https://api.voidstonks.com";
const TIMEOUT_MS = 20000;
const VENDORS = new Set(["acrithis", "natahgasa"]);
const SOURCES = new Set(["ocr", "manual", "script"]);

function parseArgs(argv) {
  const args = { vendor: "", file: "", week: "", source: "script", fromExtra: false, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--vendor") args.vendor = (argv[++i] || "").toLowerCase();
    else if (a === "--file") args.file = argv[++i] || "";
    else if (a === "--week") args.week = argv[++i] || "";
    else if (a === "--source") args.source = argv[++i] || "script";
    else if (a === "--from-extra") args.fromExtra = true;
    else if (a === "--dry-run") args.dryRun = true;
  }
  return args;
}

function buildDictionary() {
  const byUnique = new Map();
  const byName = new Map();
  const catalog = JSON.parse(readFileSync(CATALOG_PATH, "utf8"));
  const extra = JSON.parse(readFileSync(EXTRA_PATH, "utf8"));
  const register = (item) => {
    if (!item?.uniqueName) return;
    const prev = byUnique.get(item.uniqueName);
    const merged = {
      uniqueName: item.uniqueName,
      nombre: {
        en: item.nombre?.en || prev?.nombre?.en || "",
        es: item.nombre?.es || prev?.nombre?.es || "",
      },
      ...(item.duracionDias ? { duracionDias: item.duracionDias } : {}),
    };
    byUnique.set(item.uniqueName, merged);
    if (merged.nombre.en) byName.set(merged.nombre.en.trim().toLowerCase(), merged);
    if (merged.nombre.es) byName.set(merged.nombre.es.trim().toLowerCase(), merged);
  };
  for (const v of catalog.vendedores ?? []) {
    for (const grp of [v.ciclo, v.fijos, v.posible]) {
      if (Array.isArray(grp)) grp.forEach(register);
    }
  }
  for (const grp of [extra.natahgasa?.fijos, extra.natahgasa?.posible]) {
    if (Array.isArray(grp)) grp.forEach(register);
  }
  return { byUnique, byName, extra };
}

function mondayIso(nowMs = Date.now()) {
  const d = new Date(nowMs);
  const day = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day)).toISOString().slice(0, 10);
}

function normalizeItem(raw, dict) {
  const candidate = typeof raw === "string" ? { uniqueName: raw } : raw;
  if (!candidate || typeof candidate !== "object") throw new Error("Invalid item entry");
  const key = typeof candidate.uniqueName === "string" ? candidate.uniqueName.trim() : "";
  const label = typeof candidate.name === "string"
    ? candidate.name.trim().toLowerCase()
    : typeof candidate.nombre?.en === "string"
      ? candidate.nombre.en.trim().toLowerCase()
      : "";
  const known = dict.byUnique.get(key) || (label ? dict.byName.get(label) : null);
  if (!known) throw new Error(`Unknown item: ${key || label || JSON.stringify(raw)}`);
  const out = {
    uniqueName: known.uniqueName,
    name: {
      en: candidate.name?.en || known.nombre.en || known.nombre.es,
      es: candidate.name?.es || known.nombre.es || known.nombre.en,
    },
  };
  if (Number.isInteger(candidate.cantidad) && candidate.cantidad > 0) out.cantidad = candidate.cantidad;
  if (Number.isInteger(candidate.limit) && candidate.limit > 0) out.limit = candidate.limit;
  else if (Number.isInteger(candidate.limiteSemanal) && candidate.limiteSemanal > 0) out.limit = candidate.limiteSemanal;
  if (known.duracionDias || (Number.isInteger(candidate.duracionDias) && candidate.duracionDias > 0)) {
    out.duracionDias = candidate.duracionDias || known.duracionDias;
  }
  if (Array.isArray(candidate.costs) && candidate.costs.length > 0) out.costs = candidate.costs;
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!VENDORS.has(args.vendor)) throw new Error("Missing or invalid --vendor (acrithis|natahgasa)");
  if (!SOURCES.has(args.source)) throw new Error("Invalid --source (ocr|manual|script)");
  const dict = buildDictionary();

  let rawItems;
  let weekStartUtc = args.week || mondayIso();
  if (args.fromExtra) {
    if (args.vendor !== "natahgasa") throw new Error("--from-extra is only supported for natahgasa");
    rawItems = dict.extra.natahgasa?.semana?.objetos ?? [];
    weekStartUtc = args.week || dict.extra.natahgasa?.semana?.lunes || weekStartUtc;
  } else if (args.file) {
    const doc = JSON.parse(readFileSync(args.file, "utf8"));
    rawItems = Array.isArray(doc) ? doc : doc.items;
    if (!args.week && typeof doc.weekStartUtc === "string") weekStartUtc = doc.weekStartUtc;
  } else {
    throw new Error("Provide --from-extra or --file <path>");
  }

  if (!Array.isArray(rawItems) || !rawItems.length) throw new Error("No items to upload");
  const items = rawItems.map((it) => normalizeItem(it, dict));
  const payload = {
    vendor: args.vendor,
    weekStartUtc,
    capturedAtUtc: new Date().toISOString(),
    source: args.source,
    items,
  };

  if (args.dryRun) {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }

  const weeklySecret = process.env.WEEKLY_VENDORS_SECRET;
  const secret = weeklySecret || process.env.PRECIOS_SECRET;
  if (!secret) throw new Error("Missing WEEKLY_VENDORS_SECRET (or PRECIOS_SECRET)");
  const authHeader = weeklySecret ? "X-Weekly-Vendors-Secret" : "X-Precios-Secret";
  const res = await fetch(`${API}/?type=weekly_vendors_upload`, {
    method: "POST",
    headers: { [authHeader]: secret, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Upload failed ${res.status}: ${text.slice(0, 200)}`);
  console.log(`uploaded ${args.vendor} ${weekStartUtc} (${items.length} items)`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
