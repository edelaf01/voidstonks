import { state } from "../state.js";
import { ARROZAL_EDIFICIOS_TEXTS } from "../assets/arrozal_edificios_texts.js";
import { asomaEdificio, ofertaEdificio, unicas } from "../utils/arrozal/edificios.js";
import { porEdificios, sumaria } from "../utils/arrozal/motor.js";
import { NUMEROS } from "../utils/arrozal/numeros.js";
import { fmtNumero } from "../utils/formato.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { barra, boton, escribe, grano, icono, llena, parte, planta, por, rehaz } from "./ui_arrozal_tienda.js";
import { creaNodo } from "./ui_ventana.js";

const APOYO_PACTOS = new Set(["O", "S", "N"]);
const ROMANOS = [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
const POR_MANO = NUMEROS.manos.mult.reduce((a, x) => (a.push((a.at(-1) ?? NUMEROS.manos.porOtro) * x), a), []);

const textosEdificios = () => ARROZAL_EDIFICIOS_TEXTS[state.currentLang] ?? ARROZAL_EDIFICIOS_TEXTS.es;
const ritmo = (n) => (n < 100 ? fmtNumero(n, { maximumFractionDigits: 1 }) : grano(n));

function romano(n) {
  let resto = n;
  let salida = "";
  for (const [valor, letra] of ROMANOS) {
    while (resto >= valor) {
      salida += letra;
      resto -= valor;
    }
  }
  return salida;
}

function infoUnica(u, t, te) {
  if (u.tipo === "nivel") {
    const lista = te.niveles[u.c];
    const nombre = u.grado < lista.length ? lista[u.grado] : `${lista.at(-1)} ${romano(u.grado - lista.length + 2)}`;
    return { nombre, efecto: plantilla(te.nivelEfecto, { c: t.cultivos[u.c], m: por(NUMEROS.niveles.mult) }) };
  }
  if (u.tipo === "cuadrilla") {
    const i = NUMEROS.orden.indexOf(u.c);
    const g = t.cultivos[NUMEROS.cuadrillas.edificio];
    const c = t.cultivos[u.c];
    const datos = { g, c, m: por(NUMEROS.cuadrillas.mult), p: parte(NUMEROS.cuadrillas.porUnidad, 0), k: fmtNumero(i) };
    return {
      nombre: plantilla(te.cuadrillaNombre, { c }),
      efecto: plantilla(i === 1 ? te.cuadrillaEfectoUno : te.cuadrillaEfectoVarios, datos),
    };
  }
  if (u.tipo === "manos") {
    const nombre = u.grado < te.manos.length ? te.manos[u.grado] : `${te.manos.at(-1)} ${romano(u.grado - te.manos.length + 2)}`;
    const valor = POR_MANO[u.grado];
    const n = valor < 10000 ? fmtNumero(valor, { maximumFractionDigits: 1 }) : grano(valor);
    return { nombre, efecto: plantilla(te.manosEfecto, { g: t.cultivos[NUMEROS.manos.edificio], n }) };
  }
  if (u.tipo === "pacto") {
    const [a, b] = u.par.map((c) => t.cultivos[c]);
    const base = plantilla(te.pactoNombre, { a, b });
    const nombre = u.grado ? `${base} ${romano(u.grado + 1)}` : base;
    return {
      nombre,
      efecto: plantilla(te.pactoEfecto, { a, b, p: parte(NUMEROS.pactos.alMenor, 1), q: parte(NUMEROS.pactos.alMayor, 1) }),
    };
  }
  const n = Number(u.id.slice(6)) + 1;
  return {
    nombre: plantilla(te.abonoNombre, { n: fmtNumero(n) }),
    efecto: plantilla(te.abonoEfecto, { p: parte(NUMEROS.abonos.suma, 0) }),
  };
}

function dibujoUnica(u) {
  if (u.tipo === "nivel") return [planta(u.c), creaNodo("span", "arz-unica-umbral", fmtNumero(NUMEROS.niveles.pide[u.grado], { maximumFractionDigits: 0 }))];
  if (u.tipo === "cuadrilla") return [NUMEROS.cuadrillas.edificio, u.c].map(planta);
  if (u.tipo === "pacto") return u.par.map(planta);
  if (u.tipo === "abono") return [icono("abono")];
  return [icono("manos")];
}

function notaApoyo(e, c, te) {
  if (c === NUMEROS.manos.edificio) return e.manos > 0 ? te.apoyoManos : "";
  return APOYO_PACTOS.has(c) ? te.apoyoPactos : "";
}

export function creaEdificios({ lee, textos, alComprar }) {
  let cantidadActual = 1;
  let seleccionada = null;
  let firmaUnicas = "";
  let firmaEdificios = "";
  let listaUnicas = [];
  let botonesUnicas = [];
  let filas = [];
  let siluetasNodos = [];

  const nodo = creaNodo("div", "arz-edificios");

  const bloqueUnicas = creaNodo("section", "arz-unicas hidden");
  const tituloUnicas = creaNodo("h3", "arz-bloque-titulo");
  const gridUnicas = creaNodo("div", "arz-unicas-grid");
  const detalleUnica = creaNodo("div", "arz-unica-detalle hidden");
  detalleUnica.setAttribute("aria-live", "polite");
  const detalleTxt = creaNodo("div", "arz-unica-detalle-txt");
  const detalleNombre = creaNodo("strong");
  const detalleEfecto = creaNodo("span");
  detalleTxt.append(detalleNombre, detalleEfecto);
  const detalleComprar = boton("arz-unica-comprar", "unica-comprar", compraSeleccionada);
  const detalleComprarTxt = creaNodo("span");
  const detallePrecio = creaNodo("span", "arz-unica-precio");
  const detalleCoste = creaNodo("span");
  detallePrecio.append(icono("grano"), detalleCoste);
  detalleComprar.append(detalleComprarTxt, detallePrecio);
  detalleUnica.append(detalleTxt, detalleComprar);
  bloqueUnicas.append(tituloUnicas, gridUnicas, detalleUnica);

  const bloquePrevio = creaNodo("div", "arz-previo hidden");
  const previoTexto = creaNodo("span", "arz-previo-texto");
  const previoBarra = barra();
  bloquePrevio.append(previoTexto, previoBarra);

  const listaEdificios = creaNodo("div", "arz-edificios-lista");
  nodo.append(bloqueUnicas, bloquePrevio, listaEdificios);

  function compraSeleccionada() {
    const e = lee();
    const item = listaUnicas.find((u) => u.id === seleccionada);
    if (item && e.grano >= item.coste) alComprar(item.id, 1);
  }

  function eligeUnica(id) {
    seleccionada = id;
    const e = lee();
    actualizaEstadoUnicas(e);
    pintaDetalle(e);
  }

  function pintaDetalle(e) {
    const t = textos();
    const te = textosEdificios();
    const elegida = listaUnicas.find((u) => u.id === seleccionada) ?? null;
    if (!elegida) {
      const conFoco = detalleUnica.contains(document.activeElement);
      seleccionada = null;
      detalleUnica.classList.add("hidden");
      if (conFoco) (gridUnicas.firstChild ?? listaEdificios.firstChild)?.focus({ preventScroll: true });
      return;
    }
    detalleUnica.classList.remove("hidden");
    const { nombre, efecto } = infoUnica(elegida, t, te);
    const puede = e.grano >= elegida.coste;
    escribe(detalleNombre, nombre);
    escribe(detalleEfecto, efecto);
    escribe(detalleComprarTxt, te.comprar);
    escribe(detalleCoste, grano(elegida.coste));
    detalleComprar.classList.toggle("arz-puede", puede);
    detalleComprar.setAttribute("aria-disabled", String(!puede));
    const rotulo = `${te.comprar}: ${nombre}. ${plantilla(t.coste.grano, { n: grano(elegida.coste) })}`;
    if (detalleComprar.getAttribute("aria-label") !== rotulo) detalleComprar.setAttribute("aria-label", rotulo);
  }

  function actualizaEstadoUnicas(e) {
    for (const { u, b } of botonesUnicas) {
      const puede = e.grano >= u.coste;
      const activa = seleccionada === u.id;
      b.classList.toggle("arz-puede", puede);
      b.classList.toggle("arz-apagada", !puede);
      b.classList.toggle("arz-seleccionada", activa);
      b.setAttribute("aria-pressed", String(activa));
    }
  }

  function creaBotonUnica(u, t, te) {
    const clase = u.tipo === "pacto" || u.tipo === "cuadrilla" ? "arz-unica-btn arz-unica-pareja" : "arz-unica-btn";
    const b = boton(clase, `unica-${u.id}`, () => eligeUnica(u.id));
    b.append(...dibujoUnica(u));
    const { nombre } = infoUnica(u, t, te);
    b.setAttribute("aria-label", `${nombre}. ${plantilla(t.coste.grano, { n: grano(u.coste) })}`);
    return { u, b };
  }

  function creaFila(c) {
    const b = boton("arz-edificio-fila", `edificio-${c}`, () => {
      const e = lee();
      const { veces, coste } = ofertaEdificio(e, c, cantidadActual);
      if (veces > 0 && Number.isFinite(coste) && e.grano >= coste) alComprar(c, cantidadActual);
    });
    const dib = creaNodo("span", "arz-edificio-dibujo");
    dib.append(planta(c));
    const info = creaNodo("span", "arz-edificio-info");
    const nombre = creaNodo("span", "arz-edificio-nombre");
    const precio = creaNodo("span", "arz-edificio-precio");
    const coste = creaNodo("span");
    precio.append(icono("grano"), coste);
    const suma = creaNodo("span", "arz-edificio-stats");
    const nota = creaNodo("span", "arz-edificio-nota");
    info.append(nombre, precio, suma, nota);
    const cant = creaNodo("span", "arz-edificio-cant");
    b.append(dib, info, cant);
    return { c, b, nombre, coste, suma, nota, cant };
  }

  function creaSilueta(c, conBarra) {
    const caja = creaNodo("div", "arz-edificio-fila arz-edificio-silueta");
    caja.setAttribute("role", "img");
    const dib = creaNodo("span", "arz-edificio-dibujo");
    dib.append(planta(c));
    const avance = conBarra ? barra() : null;
    caja.append(dib);
    if (avance) caja.append(avance);
    return { c, nodo: caja, avance };
  }

  function actualiza(cantidad = 1) {
    cantidadActual = cantidad;
    const e = lee();
    const t = textos();
    const te = textosEdificios();

    listaUnicas = unicas(e).sort((a, b) => a.coste - b.coste);
    bloqueUnicas.classList.toggle("hidden", !listaUnicas.length);
    if (listaUnicas.length) {
      escribe(tituloUnicas, te.unicas);
      const nuevaUnicas = listaUnicas.map((u) => u.id).join(",");
      if (nuevaUnicas !== firmaUnicas) {
        firmaUnicas = nuevaUnicas;
        botonesUnicas = listaUnicas.map((u) => creaBotonUnica(u, t, te));
        rehaz(gridUnicas, ...botonesUnicas.map(({ b }) => b));
      }
      actualizaEstadoUnicas(e);
      pintaDetalle(e);
    } else if (firmaUnicas || seleccionada) {
      firmaUnicas = "";
      botonesUnicas = [];
      seleccionada = null;
      detalleUnica.classList.add("hidden");
      gridUnicas.replaceChildren();
    }

    const prodActual = e.previo ? porEdificios(e) : 0;
    const conPrevio = Boolean(e.previo) && prodActual < e.previo.porMinuto;
    bloquePrevio.classList.toggle("hidden", !conPrevio);
    if (conPrevio) {
      escribe(previoTexto, plantilla(te.previo, { n: ritmo(prodActual), m: ritmo(e.previo.porMinuto) }));
      llena(previoBarra, e.previo.porMinuto > 0 ? prodActual / e.previo.porMinuto : 1);
    }

    const visibles = NUMEROS.orden.filter((c) => asomaEdificio(e, c));
    const siluetas = NUMEROS.orden.slice(visibles.length, visibles.length + 2);
    const nuevaEdificios = `${visibles.join(",")}|${siluetas.join(",")}`;
    if (nuevaEdificios !== firmaEdificios) {
      firmaEdificios = nuevaEdificios;
      filas = visibles.map(creaFila);
      siluetasNodos = siluetas.map((c, i) => creaSilueta(c, i === 0));
      rehaz(listaEdificios, ...filas.map(({ b }) => b), ...siluetasNodos.map(({ nodo: s }) => s));
    }

    for (const fila of filas) {
      const { veces, coste } = ofertaEdificio(e, fila.c, cantidad);
      const alcanza = veces > 0 && Number.isFinite(coste) && e.grano >= coste;
      const nombreTxt = t.cultivos[fila.c];
      const sumaTxt = plantilla(t.porMinuto, { n: `+${ritmo(sumaria(e, fila.c, veces))}` });
      const lote = veces > 1 ? `×${veces}` : "";
      const notaTxt = notaApoyo(e, fila.c, te);
      const cantTxt = fmtNumero(e.edificios[fila.c] ?? 0, { maximumFractionDigits: 0 });
      escribe(fila.nombre, nombreTxt);
      escribe(fila.coste, lote ? `${grano(coste)} (${lote})` : grano(coste));
      escribe(fila.suma, sumaTxt);
      escribe(fila.nota, notaTxt);
      escribe(fila.cant, cantTxt);
      fila.b.classList.toggle("arz-puede", alcanza);
      fila.b.classList.toggle("arz-apagada", !alcanza);
      fila.b.setAttribute("aria-disabled", String(!alcanza));
      const rotulo = [nombreTxt, cantTxt, sumaTxt, notaTxt, lote, plantilla(t.coste.grano, { n: grano(coste) })].filter(Boolean).join(". ");
      if (fila.b.getAttribute("aria-label") !== rotulo) fila.b.setAttribute("aria-label", rotulo);
    }

    if (siluetasNodos[0]?.avance) {
      const { c, avance } = siluetasNodos[0];
      llena(avance, e.vida / (NUMEROS.edificios.base[c].coste * NUMEROS.edificios.asoma));
    }
    for (const s of siluetasNodos) {
      if (s.nodo.getAttribute("aria-label") !== te.oculta) s.nodo.setAttribute("aria-label", te.oculta);
    }
  }

  function hay() {
    const e = lee();
    for (const c of NUMEROS.orden) {
      if (!asomaEdificio(e, c)) break;
      const { coste } = ofertaEdificio(e, c, 1);
      if (Number.isFinite(coste) && e.grano >= coste) return true;
    }
    return unicas(e).some((u) => e.grano >= u.coste);
  }

  function traduce() {
    firmaUnicas = "";
  }

  return { nodo, actualiza, hay, traduce };
}
