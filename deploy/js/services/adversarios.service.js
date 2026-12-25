import { ADVERSARIOS_TEXTS } from "../assets/adversarios_texts.js";
import { OBJETOS_TEXTS } from "../assets/objetos_texts.js";
import { damageMeta } from "../utils/damage_types.js";
import { fmtFecha, fmtNumero } from "../utils/formato.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { FUENTES_FIJAS, ORIGENES, PROGENITORES, RELACIONADOS, TEMAS_DE_FUENTE } from "../utils/preguntas/adversarios_datos.js";
import { limpiaPregunta } from "../utils/preguntas/motor_preguntas.js";
import { invasionesCargadas } from "./farms/fissures.service.js";
import { fetchLichWeapons } from "./farms/lich_weapons.service.js";
import { serverNow } from "./server_clock.service.js";

const TIENDAS = ["glast", "eleanor"];
const TEMAS_CON_TIENDA = ["hermana", "coda"];
export const esFamilia = (q) => ["wraith", "vandal", "invasiones"].includes(q);
const cuando = (ms) => fmtFecha(ms, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const porcentaje = (n) => `${fmtNumero(n, { maximumFractionDigits: 1 })} %`;

export const esTema = (q) => q in RELACIONADOS;
const armaDe = (o) => o.de || o.n;
export const tieneOrigen = (o) => ["arma", "set", "pieza"].includes(o.k) && armaDe(o) in ORIGENES;
export const recursoExplicado = (nombre, idioma) => OBJETOS_TEXTS[idioma][nombre];
export const tituloTema = (tema, idioma) => ADVERSARIOS_TEXTS[idioma].temas[tema].titulo;
export const vaATienda = (o) => TEMAS_CON_TIENDA.includes(o.n) || (tieneOrigen(o) && ORIGENES[o.n].some(([f]) => TIENDAS.includes(f)));

export function temasDe(o) {
  if (o.k === "tema") return [o.n, ...RELACIONADOS[o.n]];
  return tieneOrigen(o) ? ORIGENES[o.n].flatMap(([f]) => TEMAS_DE_FUENTE[f] || []) : [];
}

const laTrae = (baro, nombre) => Boolean(baro?.inventory?.some((x) => limpiaPregunta(x.item) === limpiaPregunta(nombre)));

function bloqueInvasion(armas, t) {
  const suyas = armas.map((n) => `${limpiaPregunta(n)} `);
  const filas = invasionesCargadas().flatMap((inv) => [...(inv.attackerItems || []), ...(inv.defenderItems || [])]
    .filter((i) => suyas.some((n) => `${limpiaPregunta(i.name)} `.startsWith(n)))
    .map((i) => ({ n: inv.node, v: i.name })));
  return filas.length ? [{ titulo: t.enInvasion, filas }] : [];
}

export function respondeFamilia(tema, idioma, baro) {
  const t = ADVERSARIOS_TEXTS[idioma];
  const { lineas, nota = "" } = t.temas[tema];
  const deInvasiones = tema === "invasiones";
  const familia = new RegExp(` ${tema}$`, "i");
  const armas = Object.keys(ORIGENES).filter((n) => (deInvasiones ? ORIGENES[n].some(([f]) => f === "invasion") : familia.test(n)));
  const invasion = bloqueInvasion(armas, t);
  if (deInvasiones) return { lineas, bloques: [...invasion, { filas: armas.map((n) => ({ n })) }], nota };
  const deBaro = armas.filter((n) => laTrae(baro, n));
  const dan = (f) => armas.filter((n) => ORIGENES[n].some(([x]) => x === f)).map((n) => n.replace(familia, ""));
  const fuentes = [...new Set(armas.flatMap((n) => ORIGENES[n].map(([f]) => f)))];
  const filasDe = (fijas) => fuentes.filter((f) => FUENTES_FIJAS.includes(f) === fijas).map((f) => ({ n: `${dan(f).join(", ")}: ${t.fuentes[f]}`, familia: tema }));
  return {
    lineas,
    bloques: [
      ...invasion,
      ...(deBaro.length ? [{ titulo: t.traeBaro, filas: deBaro.map((n) => ({ n })) }] : []),
      { titulo: t.cuandoQuieras, filas: filasDe(true) },
      { titulo: t.segunToque, filas: filasDe(false) },
    ],
    nota,
  };
}

export function respondeTema(tema, idioma) {
  const { lineas, bloques, nota = "" } = ADVERSARIOS_TEXTS[idioma].temas[tema];
  if (tema !== "progenitor") return { lineas, bloques, nota };
  const filas = Object.entries(PROGENITORES).map(([elemento, frames]) => ({ n: frames.join(", "), v: damageMeta(elemento, idioma).label }));
  return { lineas, bloques: [{ filas }], nota };
}

async function bloqueTienda(nombre, fuente, t, idioma) {
  const tienda = (await fetchLichWeapons()).find((v) => v.key === fuente);
  if (!tienda || Number(tienda.end) <= serverNow()) return null;
  const buscada = limpiaPregunta(nombre);
  const arma = tienda.weapons.find((w) => limpiaPregunta(w.name) === buscada);
  const fin = cuando(Number(tienda.end));
  if (!arma) return { filas: [{ n: plantilla(t.noAhora, { n: fin }) }] };
  const bonus = arma.bonus ? { v: `${damageMeta(arma.bonus.element, idioma).label} ${porcentaje(arma.bonus.percent)}` } : {};
  return { titulo: t.ahora, filas: [{ n: plantilla(t.hasta, { n: fin }), ...bonus }] };
}

export async function respondeOrigen(o, idioma, baro) {
  const t = ADVERSARIOS_TEXTS[idioma];
  const origenes = ORIGENES[armaDe(o)];
  const filas = origenes.map(([fuente, creditos, ducados]) => {
    const v = creditos ? plantilla(t.precioBaro, { c: fmtNumero(creditos), d: fmtNumero(ducados) }) : t.precios[fuente];
    return { n: t.fuentes[fuente], ...(v ? { v } : {}) };
  });
  const tienda = TIENDAS.includes(origenes[0][0]) ? await bloqueTienda(o.n, origenes[0][0], t, idioma) : null;
  return {
    lineas: [laTrae(baro, o.n) && t.traeAhora, ...origenes.map(([fuente]) => t.ayudas[fuente])].filter(Boolean),
    bloques: [...bloqueInvasion([o.n], t), { titulo: t.consigue, filas }, tienda].filter(Boolean),
  };
}
