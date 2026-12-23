import { veredictoVenta } from "./vender_ya.js";
import { diasParaVender, DIAS_PARA_VENDER } from "./dias_para_vender.js";

export const Y_RECOMPENSAS = 0.44;
export const VEREDICTO_VENTA_RECOMPENSA = {
  PRECIO_MIN_VENDER: 8,
  DIAS_MAX_VENDER: 3,
};

export function veredictoRecompensa(it, tendencia, hoy = Date.now()) {
  const volumen = tendencia?.v;
  if (!Number.isFinite(volumen) || volumen <= 0) return null;
  const dv = diasParaVender({ volumen, qty: 1 });
  if (!dv) return null;
  const precio = it?.price > 0 ? it.price : (tendencia.p || 0);
  const v = veredictoVenta({ precio, tendencia, hoy });
  if (v.motivo === "vault" || v.motivo === "resurgenciaActual") return { accion: "guardar", dias: dv.dias };
  const vender = v.urgente || (precio >= VEREDICTO_VENTA_RECOMPENSA.PRECIO_MIN_VENDER && dv.dias <= VEREDICTO_VENTA_RECOMPENSA.DIAS_MAX_VENDER);
  return { accion: vender ? "vender" : "guardar", dias: dv.dias };
}

export function textoVeredictoRecompensa(veredicto, t) {
  if (!veredicto || !t) return "";
  if (veredicto.accion === "vender") {
    const d = veredicto.dias > DIAS_PARA_VENDER.TOPE ? `${DIAS_PARA_VENDER.TOPE}+` : String(veredicto.dias);
    return plantilla(t.verdictSellNow, { d });
  }
  return t.verdictKeep || "";
}

function numero(plat) {
  return plat < 10 ? plat.toFixed(1) : String(Math.round(plat));
}

export const plantilla = (texto, datos) => String(texto || "").replace(/\{(\w+)\}/g, (_, k) => datos[k] ?? "");
export const sinPrime = (set) => String(set || "").replace(/ Prime$/, "");
const TONO_DESTINO = { sell: "oro", set: "morado", ducats: "cian" };

export const inventarioFiable = (inventario) => Object.keys(inventario || {}).length > 0;

export function desgloseSet(pieza, { primeInventory = {}, setsDatabase = {}, getSetName, getRequiredCount = () => 1 } = {}) {
  if (!inventarioFiable(primeInventory)) return null;
  const set = getSetName?.(pieza);
  const piezas = setsDatabase[set];
  if (!Array.isArray(piezas) || !piezas.includes(pieza)) return null;
  const lista = piezas.map((name) => ({ name, tengo: primeInventory[name] || 0, pide: Math.max(1, getRequiredCount(set, name) || 1) }));
  return { set, completos: Math.min(...lista.map((p) => Math.floor(p.tengo / p.pide))), piezas: lista };
}

function filasDelSet(it, d, t, precioDelSet = 0) {
  return [
    [{ texto: plantilla(t.lblSetsOwned, { n: d.completos }), tono: d.completos ? "verde" : "gris" }],
    ...(precioDelSet > 0 ? [[{ texto: t.lblSetPrice, tono: "gris" }, { texto: String(Math.round(precioDelSet)), tono: "oro", icono: "plat" }]] : []),
    ...d.piezas.map((pz) => [
      { texto: pz.name.replace(`${d.set} `, ""), tono: pz.name === it.name ? "cian" : "gris" },
      { texto: pz.pide > 1 ? `${pz.tengo}/${pz.pide}` : String(pz.tengo), tono: pz.tengo >= pz.pide ? "verde" : pz.tengo ? "blanco" : "apagado" },
    ]),
  ];
}

function filasDetalle(it, v, tienes, t, desglose = null, precioDelSet = 0, veredicto = null) {
  const filas = [];
  if (v?.set) {
    const fiable = typeof tienes === "number";
    if (v.left === 0 && fiable) filas.push([{ texto: sinPrime(v.set), tono: "morado" }, { texto: t.lblSetCloses, tono: "verde" }]);
    else if (v.left > 0) filas.push([{ texto: sinPrime(v.set), tono: "morado" }, { texto: plantilla(t.lblSetLeft, { n: v.left }), tono: "gris" }]);
    else filas.push([{ texto: sinPrime(v.set), tono: "morado" }]);
  }
  if (v?.plat > 0 && v.route !== "none") {
    const valor = v.route === "ducats" ? it.ducats : numero(v.route === "set" ? v.setGain : v.sale);
    filas.push([{ texto: t.lblRoute, tono: "gris" }, {
      texto: plantilla(t[`lblRoute_${v.route}`], { v: valor }), tono: TONO_DESTINO[v.route], icono: v.route === "ducats" ? "ducado" : "plat",
    }]);
  }
  const txtVeredicto = textoVeredictoRecompensa(veredicto, t);
  if (txtVeredicto) {
    filas.push([{ texto: t.lblMarket, tono: "gris" }, { texto: txtVeredicto, tono: veredicto.accion === "vender" ? "verde" : "gris" }]);
  }
  if (desglose) filas.push(...filasDelSet(it, desglose, t, precioDelSet));
  else if (typeof tienes === "number") filas.push([{ texto: t.lblInApp, tono: "gris" }, { texto: String(tienes), tono: tienes > 0 ? "blanco" : "apagado" }]);
  return filas;
}

export function panelesDeRecompensas(items, { anchoReferencia, mejor = null, mejores = null, cerca = null, precioSet = 0, valores = null, inventario = null, t, iconoDe = null, sets = null, esVaulted = null, tendenciaDe = null }) {
  const n = items.length;
  const invFiable = inventarioFiable(inventario) ? inventario : null;
  return items.map((it, i) => {
    const conX = typeof it.xPos === "number" && it.xPos > 0 && anchoReferencia > 0;
    const x = conX ? it.xPos / anchoReferencia : 0.5 + (i - (n - 1) / 2) * 0.126;
    const esMejor = mejor?.name === it.name && mejor.value.plat >= 1;
    const set = cerca?.name === it.name && (invFiable || cerca.left !== 0) ? cerca : null;
    const pl = mejores?.plat?.has(it.name), duc = mejores?.ducats?.has(it.name);

    const imagen = iconoDe?.(it.name);
    const bloques = [{ tipo: "titulo", texto: String(it.name || "").replace(" Prime", ""), tono: "blanco", ...(imagen ? { imagen } : {}) }];
    if (esMejor) {
      bloques.push({ tipo: "chips", chips: [{ texto: t.tagBestValue.replace("{plat}", numero(mejor.value.plat)), tipo: mejor.clear ? "valor" : "valor-justo" }] });
    }
    const porque = [];
    if (set) {
      const cierra = set.left === 0;
      porque.push({ texto: `${cierra ? t.tagBestSet : t.tagBestSetNear}${cierra && precioSet > 0 ? ` · ${precioSet} pl` : ""}`, tipo: cierra ? "set" : "set-cerca" });
    }
    if (pl) porque.push({ texto: t.tagBestPl, tipo: "pl" });
    if (duc) porque.push({ texto: t.tagBestDuc, tipo: "duc" });
    if (porque.length) bloques.push({ tipo: "chips", chips: porque });

    const marcaVaulted = (it.vaulted || esVaulted?.(it.name)) ? ` · ${t.tagVaulted || "VAULTED"}` : "";
    if (it.crafted) bloques.push({ tipo: "estado", texto: `${t.lblCrafted || "Crafted"}${marcaVaulted}`, tono: "apagado" });
    else if (it.sinCifra) bloques.push({ tipo: "estado", texto: `${t.lblOwnedUnknown}${marcaVaulted}`, tono: "naranja" });
    else if (!it.ownedRead && !it.ownedInferred) bloques.push({ tipo: "estado", texto: `${t.lblUnread}${marcaVaulted}`, tono: "naranja" });
    else bloques.push({ tipo: "estado", texto: `${it.owned} ${t.lblSeen}${marcaVaulted}`, tono: "verde" });

    const desglose = sets && invFiable ? desgloseSet(it.name, { ...sets, primeInventory: invFiable }) : null;
    const veredicto = tendenciaDe ? veredictoRecompensa(it, tendenciaDe(it.name)) : null;
    const detalle = filasDetalle(it, valores?.get(it.name), invFiable ? (invFiable[it.name] || 0) : null, t, desglose, desglose ? sets.precioSetDe?.(desglose.set) || 0 : 0, veredicto);
    if (detalle.length) bloques.push({ tipo: "lista", filas: detalle });

    const sinValor = !(it.price > 0) && !(it.ducats > 0);
    bloques.push({ tipo: "separador" }, {
      tipo: "precio",
      plat: it.price > 0 ? String(it.price) : sinValor ? "—" : "?",
      ducados: it.ducats > 0 ? String(it.ducats) : sinValor ? "—" : "",
    });
    const borde = esMejor ? "valor" : set?.left === 0 ? "set" : pl ? "pl" : duc ? "duc" : "";
    return { x, y: Y_RECOMPENSAS, borde, bloques };
  });
}
