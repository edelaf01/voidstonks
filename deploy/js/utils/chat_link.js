import { plantilla } from "./inventory/reward_labels.js";

// turns drop table and market item names into in-game chat links

const COMPONENTES = new Set([
  "Neuroptics", "Chassis", "Systems", "Harness", "Wings", "Carapace", "Cerebrum",
]);

export function chatLink(name) {
  const limpio = String(name || "").trim();
  if (!limpio) return "";
  if (!limpio.endsWith(" Blueprint")) return `[${limpio}]`;

  const base = limpio.slice(0, -" Blueprint".length).trim();
  const ultima = base.split(/\s+/).pop();
  return COMPONENTES.has(ultima) ? `[${base}]` : `[${base}] Blueprint`;
}

// in-game chat "3/4" is how many you already are, not how many are missing
export function squadTag(faltan, tam = 4) {
  const n = Math.max(1, Math.min(tam - 1, Math.round(Number(faltan)) || 1));
  return `${tam - n}/${tam}`;
}

export function chatLine(name, platinum = 0) {
  const link = chatLink(name);
  return platinum > 0 ? `${link} ${platinum} :platinum:` : link;
}

export const SQUAD_SIZES = { icebind: 6 };
export const squadSizeOf = (act) => SQUAD_SIZES[act] || 4;

export const LFG_ROLE_KEYS = {
  DPS: "dps",
  Lures: "lure",
  Support: "support",
  Tank: "tank",
  CC: "cc",
  Nuke: "nuke",
  Speed: "speed",
  Pilot: "pilot",
  Gunner: "gunner",
};

function codigoReliquia(texto) {
  const m = /^(?:(lith|meso|neo|axi|vanguard) ([a-z]\d{1,3})|(requiem) (i{1,3}|iv|eterna))$/i.exec(texto);
  if (!m) return "";
  const era = m[1] || m[3];
  return `${era[0].toUpperCase()}${era.slice(1).toLowerCase()} ${(m[2] || m[4]).toUpperCase()}`;
}

export function textoReliquia(nombre, refinado, textos) {
  const enlace = nombre ? plantilla(textos.relicLink, { n: nombre }) : `[${textos.defaultRelic}]`;
  return `${enlace} ${textos.refs[(refinado || "Rad").toLowerCase()]}`;
}

export function armaMensajeLFG(datos, textos) {
  const act = datos?.activity || "";
  const extra = String(datos?.extra || "").trim();
  const opts = textos?.lfgOpts || {};
  const r = textos?.lfgRoles || {};
  const activityName = opts[act] || act.toUpperCase();
  const roles = (datos?.roles || []).map((v) => r[LFG_ROLE_KEYS[v]] || v);
  const rolesSufijo = roles.length && !datos?.hueco ? ` LF ${roles.join("/")}` : "";
  const sel = datos?.selects || {};
  let msg = `H ${activityName}`;

  if (act === "eidolon") {
    msg = `H ${activityName} ${sel["lfg-eidolon-runs"] || "3x3"}${rolesSufijo}`;
  } else if (act === "temporal") {
    const prefix = datos?.eliteTemp ? `${r.elite || "Elite"} ` : "";
    msg = `H ${prefix}${activityName}`;
  } else if (act === "eda") {
    const prefix = datos?.elite ? `${r.elite || "Elite"} ` : "";
    msg = `H ${prefix}${activityName}`;
  } else if (act === "profit" || act === "eso" || act === "so" || act === "icebind" || act === "exploiter") {
    msg = `H ${activityName}${rolesSufijo}`;
  } else if (act === "arbi") {
    const arbiVal = sel["lfg-arbi-type"];
    if (arbiVal) msg = `H ${r[arbiVal.toLowerCase()] || arbiVal} ${activityName}`;
  } else if (act === "circuit") {
    const prefix = sel["lfg-circuit-mode"] === "SP" ? "SP " : "";
    msg = `H ${prefix}${activityName}`;
  } else if (act === "isovault") {
    msg = `H ${sel["lfg-isovault-tier"] || "T3"} ${activityName}`;
  } else if (act === "kuva") {
    const type = sel["lfg-kuva-type"] || "Survival";
    const kuvaMap = { Survival: r.kuvaSurvival, Flood: r.kuvaFlood, Siphon: r.kuvaSiphon };
    msg = `H ${activityName} ${kuvaMap[type] || type}`;
  } else if (act === "lich") {
    const type = sel["lfg-lich-type"] || "Lich";
    const mode = sel["lfg-lich-mode"] || "murmur";
    msg = `H ${r[type.toLowerCase()] || type} ${r[mode] || mode}`;
  } else if (act === "cascade") {
    const sp = sel["lfg-cascade-mode"] === "SP" ? "SP " : "";
    const pace = sel["lfg-cascade-pace"] || "levelcap";
    msg = `H ${sp}${activityName} ${r[pace] || pace}${rolesSufijo}`;
  } else if (act === "spdisruption") {
    const pace = sel["lfg-disruption-pace"] || "rounds20";
    msg = `H SP ${r.disruption || "Disruption"} ${r[pace] || pace}${rolesSufijo}`;
  } else if (act === "isleweaver") {
    const sp = sel["lfg-isleweaver-mode"] === "SP" ? "SP " : "";
    msg = `H ${sp}${activityName}`;
  } else if (act === "perita") {
    const boss = sel["lfg-perita-boss"] || "any";
    msg = boss === "any" ? `H ${activityName}` : `H ${activityName} ${boss}`;
  } else if (act === "railjack") {
    const sp = sel["lfg-railjack-mode"] === "SP" ? "SP " : "";
    msg = `H ${sp}${r.voidstorm || "Void Storms"}${rolesSufijo}`;
  }

  const reliquia = act === "radshare" ? codigoReliquia(extra) : "";
  if (reliquia) msg = `H ${textoReliquia(reliquia, sel["lfg-radshare-ref"], textos)}`;
  else if (extra) msg += ` ${extra}`;
  return datos?.hueco ? msg.replace(/^H /, "LFG ") : `${msg} ${squadTag(datos?.count, squadSizeOf(act))}`;
}
