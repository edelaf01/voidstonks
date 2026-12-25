import { TEXTS } from "../assets/texts.js";
import { PREGUNTAS_TEXTS } from "../assets/preguntas_texts.js";
import { state } from "../state.js";
import { armaMensajeLFG, squadSizeOf } from "../utils/chat_link.js";
import { getRelicCounts, relicKey } from "../utils/inventory/relic_counts.js";
import { esActividadLFG, rolesDeActividad } from "../utils/preguntas/lfg_jerga.js";
import { guardaPref, leePref } from "./ui_prefs.service.js";

const CLAVE_ULTIMOS = "vs:lfg:ultimos";
const MAX_ULTIMOS = 3;
const MAX_TEXTO = 60;
const IDIOMAS = ["es", "en"];
const REFINADO = "lfg-radshare-ref";
const CON_MODO = { circuit: "lfg-circuit-mode", cascade: "lfg-cascade-mode", isleweaver: "lfg-isleweaver-mode", railjack: "lfg-railjack-mode" };
const CON_ELITE = { eda: "elite", temporal: "eliteTemp" };

const idioma = () => (IDIOMAS.includes(state.currentLang) ? state.currentLang : "en");
const esTexto = (v) => typeof v === "string" && v.length <= MAX_TEXTO;

export function mensajeDeLFG(o) {
  if (o?.k !== "lfg" || !o.lfg) return "";
  if (o.lfg.activity === "radshare" && !String(o.lfg.extra || "").trim()) return "";
  return armaMensajeLFG(o.lfg, TEXTS[o.lfg.idioma || idioma()]);
}

export function reliquiasPropias(base, era = "") {
  const nombres = new Map((state.allRelicNames || []).map((n) => [relicKey(n), n]));
  const cuentas = new Map();
  for (const [nombre, n] of Object.entries(getRelicCounts())) {
    const propia = nombres.get(relicKey(nombre));
    if (propia && n > 0 && propia.toLowerCase().startsWith(era)) cuentas.set(propia, (cuentas.get(propia) || 0) + n);
  }
  return [...cuentas]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b, undefined, { numeric: true }))
    .map(([n, cantidad]) => ({ ...base, n: `radshare:${n}`, cantidad, lfg: { ...base.lfg, extra: n } }));
}

function valida(d) {
  if (!d || typeof d !== "object" || !esActividadLFG(d.activity)) return null;
  const extra = esTexto(d.extra) ? d.extra.trim() : "";
  if (d.activity === "radshare" && !extra) return null;
  if (!Number.isInteger(d.count) || d.count < 1 || d.count >= squadSizeOf(d.activity)) return null;
  const roles = Array.isArray(d.roles) ? rolesDeActividad(d.activity).filter((r) => d.roles.includes(r)) : [];
  const selects = Object.fromEntries(Object.entries(d.selects || {}).filter(([id, v]) => /^lfg-[a-z-]+$/.test(id) && esTexto(v)));
  if (REFINADO in selects && !Object.hasOwn(TEXTS.es.refs, selects[REFINADO].toLowerCase())) return null;
  const marcas = Object.fromEntries(["elite", "eliteTemp", "hueco"].filter((k) => typeof d[k] === "boolean").map((k) => [k, d[k]]));
  return { activity: d.activity, count: d.count, roles, selects, extra, ...marcas, ...(IDIOMAS.includes(d.idioma) ? { idioma: d.idioma } : {}) };
}

function leeUltimos() {
  try {
    const lista = JSON.parse(leePref(CLAVE_ULTIMOS) || "[]");
    return Array.isArray(lista) ? lista.map(valida).filter(Boolean).slice(0, MAX_ULTIMOS) : [];
  } catch (error) {
    console.warn("[lfg]", error);
    return [];
  }
}

export const ultimosMensajes = () => leeUltimos().map((lfg, i) => ({ n: `ultimo:${i}`, k: "lfg", lfg }));

export function guardaMensaje(datos) {
  const nuevo = valida(datos);
  if (!nuevo) return;
  const clave = JSON.stringify(nuevo);
  const otros = leeUltimos().filter((d) => JSON.stringify(d) !== clave);
  guardaPref(CLAVE_ULTIMOS, JSON.stringify([nuevo, ...otros].slice(0, MAX_ULTIMOS)));
}

export function ajustesDeLFG(lfg) {
  const t = TEXTS[idioma()];
  const a = PREGUNTAS_TEXTS[idioma()].ajustes;
  const tam = squadSizeOf(lfg.activity);
  const conSelect = (id, valor) => ({ ...lfg, selects: { ...lfg.selects, [id]: valor } });
  const opcion = (texto, activa, cambio, etiqueta = texto) => ({ texto, etiqueta, activa, cambio });
  const grupos = [
    { rotulo: a.papel, opciones: [opcion(a.anfitrion, !lfg.hueco, { ...lfg, hueco: undefined }), opcion(a.hueco, Boolean(lfg.hueco), { ...lfg, hueco: true })] },
    {
      rotulo: a.sois,
      oculto: Boolean(lfg.hueco),
      opciones: Array.from({ length: tam - 1 }, (_, i) => opcion(String(i + 1), tam - lfg.count === i + 1, { ...lfg, count: tam - i - 1 })),
    },
  ];
  if (lfg.activity === "radshare") {
    const actual = lfg.selects?.[REFINADO] || "Rad";
    grupos.push({
      rotulo: t.controls.refinamiento,
      opciones: ["Rad", "Flawless", "Exceptional", "Intact"].map((r) => opcion(t.scannerHUD.relicsRefShort[r], r === actual, conSelect(REFINADO, r), t.refs[r.toLowerCase()])),
    });
  }
  const modo = CON_MODO[lfg.activity];
  if (modo) {
    const esSP = lfg.selects?.[modo] === "SP";
    grupos.push({ rotulo: a.modo, opciones: [opcion(t.lfgRoles.normal, !esSP, conSelect(modo, "normal")), opcion("SP", esSP, conSelect(modo, "SP"), t.lfgRoles.steelpath)] });
  }
  const elite = CON_ELITE[lfg.activity];
  if (elite) {
    grupos.push({ rotulo: a.modo, opciones: [opcion(t.lfgRoles.normal, !lfg[elite], { ...lfg, [elite]: false }), opcion(t.lfgRoles.elite, Boolean(lfg[elite]), { ...lfg, [elite]: true })] });
  }
  const enIdioma = lfg.idioma || idioma();
  grupos.push({ rotulo: a.idioma, opciones: IDIOMAS.map((i) => opcion(i.toUpperCase(), i === enIdioma, { ...lfg, idioma: i }, a.idiomas[i])) });
  return grupos;
}
