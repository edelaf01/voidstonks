import { state } from "../state.js";
import { ARROZAL_VACIO_TEXTS } from "../assets/arrozal_vacio_texts.js";
import { usaHabilidad } from "../utils/arrozal/motor.js";
import {
  eligeEscuela,
  eligeSindicato,
  ESCUELAS,
  HABILIDADES_VACIO,
  hayVacio,
  ORDEN_HABILIDADES,
  ORDEN_SINDICATOS,
  pasaVacio,
  puedeLanzarAhora,
  siguienteCargaPactoMs,
  SINDICATOS,
  VACIO,
} from "../utils/arrozal/vacio.js";
import { HORA_ARROZAL } from "../utils/arrozal/reglas.js";
import { fmtNumero, fmtRestante } from "../utils/formato.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { barra, boton, escribe, grano, llena } from "./ui_arrozal_tienda.js";
import { creaNodo, creaVentana } from "./ui_ventana.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const PATHS = {
  energia: "M13 2L4 14h6l-1 8 9-12h-6l1-8z",
  desgarro: "M12 2L9 10l-7 2 7 2 3 8 3-8 7-2-7-2-3-8z",
  siega: "M18 4a8 8 0 0 0-9.9 10.6L4 18.7 5.3 20l4.1-4.1A8 8 0 0 0 18 4zm-2.1 2.1a5.5 5.5 0 0 1-5.8 7.8l5.8-7.8z",
  estasis: "M12 3a9 9 0 1 0 9 9 9 9 0 0 0-9-9zm1 9.4l3.2 2-.8 1.3-3.9-2.4V7h1.5v5.4z",
  pulso: "M12 4a8 8 0 1 0 8 8 8 8 0 0 0-8-8zm0 3a5 5 0 1 1-5 5 5 5 0 0 1 5-5zm0 2.5a2.5 2.5 0 1 0 2.5 2.5A2.5 2.5 0 0 0 12 9.5z",
  escuela: "M12 3L3 8l9 5 9-5-9-5zm-6 8.2V16l6 3.2L18 16v-4.8l-6 3.3-6-3.3z",
  sindicato: "M12 2l7 4v6c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6l7-4z",
};

const tv = () => ARROZAL_VACIO_TEXTS[state.currentLang] ?? ARROZAL_VACIO_TEXTS.es;
const tiempo = (ms) => fmtRestante(ms, { desde: "s", segundos: ms < HORA_ARROZAL });

function creaSvg(id) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "arz-vacio-svg");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", PATHS[id] || PATHS.energia);
  path.setAttribute("fill", "currentColor");
  svg.append(path);
  return svg;
}

export function creaVacio({ lee, di, alCambiar, alPactar }) {
  let claveEstados = "";
  let claveRotulos = "";
  let vistaSindicatos = null;
  const nodo = creaNodo("section", "arz-vacio arz-vacio-oculta");
  const top = creaNodo("div", "arz-vacio-top");
  const energiaBox = creaNodo("div", "arz-vacio-energia");
  const energiaIco = creaSvg("energia");
  const energiaBarra = barra();
  const energiaTxt = creaNodo("span", "arz-vacio-cifra");
  energiaBox.append(energiaIco, energiaBarra, energiaTxt);

  const estados = creaNodo("div", "arz-vacio-estados");
  const selWrap = creaNodo("div", "arz-vacio-sels");
  const btnEscuela = boton("arz-chip arz-vacio-sel", "escuela", abreEscuelas);
  const btnEscuelaTxt = creaNodo("span");
  btnEscuela.append(creaSvg("escuela"), btnEscuelaTxt);

  const btnSindicato = boton("arz-chip arz-vacio-sel", "sindicato", abreSindicatos);
  const btnSindicatoTxt = creaNodo("span");
  btnSindicato.append(creaSvg("sindicato"), btnSindicatoTxt);
  selWrap.append(btnEscuela, btnSindicato);
  top.append(energiaBox, estados, selWrap);

  const habs = creaNodo("div", "arz-vacio-habs");
  const botonesHab = {};
  for (const id of ORDEN_HABILIDADES) {
    const b = boton("arz-vacio-hab", `hab-${id}`, () => pulsar(id));
    const nombre = creaNodo("span", "arz-vacio-hab-nom");
    const coste = creaNodo("span", "arz-vacio-hab-coste", String(HABILIDADES_VACIO[id].coste));
    b.append(creaSvg(id), nombre, coste);
    habs.append(b);
    botonesHab[id] = { b, nombre };
  }

  nodo.append(top, habs);

  function pulsar(id) {
    const e = lee();
    if (!e) return;
    const res = usaHabilidad(e, id, Date.now());
    if (!res) return;
    const t = tv();
    const out = res.vacio;
    if (out.sobrecarga) {
      di(t.sobrecargaAviso);
    } else if (id === "desgarro") {
      di(t.habilidades.desgarro.hecho);
    } else if (id === "siega") {
      di(plantilla(t.habilidades.siega.hecho, { n: grano(out.grano) }));
    } else if (id === "estasis") {
      di(plantilla(t.habilidades.estasis.hecho, { t: tiempo(Math.max(1000, out.extendidoMs)) }));
    } else if (id === "pulso") {
      di(plantilla(t.habilidades.pulso.hecho, { e: t.escuelas[out.escuela].nombre }));
    }
    alCambiar(res);
    pinta();
  }

  function abreEscuelas() {
    const e = lee();
    if (!e?.vacio) return;
    const t = tv();
    const ventana = creaVentana(t.escuela, t.cerrar, "arz-ventana");
    const lista = creaNodo("div", "arz-escuelas");
    for (const id of ESCUELAS) {
      const activa = e.vacio.esc === id;
      const fila = creaNodo("div", `arz-sindicato${activa ? " arz-sindicato-on" : ""}`);
      const info = creaNodo("div", "arz-sindicato-info");
      info.append(
        creaNodo("strong", "", t.escuelas[id].nombre),
        creaNodo("span", "arz-sindicato-pro", t.escuelas[id].desc),
      );
      const b = boton("arz-boton", `esc-${id}`, () => {
        const cur = lee();
        if (!cur || !eligeEscuela(cur, id)) return;
        ventana.cerrar();
        alPactar();
        pinta();
      }, activa ? t.activo : t.elegir);
      b.disabled = activa;
      fila.append(info, b);
      lista.append(fila);
    }
    ventana.caja.append(lista);
    ventana.mostrar();
  }

  function abreSindicatos() {
    const e = lee();
    if (!e?.sindicato) return;
    const ahora = Date.now();
    pasaVacio(e, ahora);
    const t = tv();
    const ventana = creaVentana(t.sindicato, t.cerrar, "arz-ventana");
    const actual = e.sindicato.id;
    const aliado = actual ? SINDICATOS[actual].aliado : null;
    const enemigo = actual ? SINDICATOS[actual].enemigo : null;
    const faltan = siguienteCargaPactoMs(e, ahora);
    const cab = creaNodo("div", "arz-vacio-top");
    const cargasTxt = creaNodo("span", "arz-ritmo", plantilla(t.cargas, { n: e.sindicato.cargas }));
    const proximaTxt = creaNodo("span", `arz-ritmo${faltan > 0 ? "" : " hidden"}`, faltan > 0 ? plantilla(t.proximaCarga, { t: tiempo(faltan) }) : "");
    cab.append(cargasTxt, proximaTxt);
    vistaSindicatos = { cab, cargasTxt, proximaTxt };
    if (actual) {
      const salir = boton("arz-chip", "sin-pacto", () => {
        const cur = lee();
        if (!cur || !eligeSindicato(cur, null, Date.now())) return;
        ventana.cerrar();
        alPactar();
        pinta();
      }, t.dejarPacto);
      salir.disabled = e.sindicato.cargas <= 0;
      cab.append(salir);
    }

    const lista = creaNodo("div", "arz-sindicatos");
    for (const id of ORDEN_SINDICATOS) {
      const esAct = id === actual;
      const esAli = id === aliado;
      const esEne = id === enemigo;
      const cls = esAct ? " arz-sindicato-on" : esAli ? " arz-sindicato-aliado" : esEne ? " arz-sindicato-enemigo" : "";
      const fila = creaNodo("div", `arz-sindicato${cls}`);
      const info = creaNodo("div", "arz-sindicato-info");
      const nom = creaNodo("strong", "", t.sindicatos[id].nombre);
      if (esAli) nom.append(creaNodo("span", "arz-sindicato-tag", t.aliado));
      if (esEne) nom.append(creaNodo("span", "arz-sindicato-tag", t.enemigo));
      info.append(
        nom,
        creaNodo("span", "arz-sindicato-pro", t.sindicatos[id].pro),
        creaNodo("span", "arz-sindicato-contra", t.sindicatos[id].contra),
      );
      const b = boton("arz-boton", `sind-${id}`, () => {
        const cur = lee();
        if (!cur || !eligeSindicato(cur, id, Date.now())) return;
        ventana.cerrar();
        alPactar();
        pinta();
      }, esAct ? t.activo : t.elegir);
      b.disabled = esAct || (actual !== null && e.sindicato.cargas <= 0);
      fila.append(info, b);
      lista.append(fila);
    }
    ventana.caja.append(cab, lista);
    ventana.mostrar();
  }

  function pinta() {
    const e = lee();
    const visible = Boolean(e && hayVacio(e));
    nodo.classList.toggle("arz-vacio-oculta", !visible);
    if (!visible) return;
    const t = tv();
    const v = e.vacio;
    const en = Math.floor(v.e);
    llena(energiaBarra, v.e / VACIO.energiaMax);
    escribe(energiaTxt, plantilla(t.energiaCorta, { n: fmtNumero(en) }));
    escribe(btnEscuelaTxt, t.escuelas[v.esc]?.nombre || v.esc);
    const sinId = e.sindicato?.id;
    escribe(btnSindicatoTxt, sinId ? t.sindicatos[sinId].nombre : t.sinPacto);

    const sSobre = v.sobre > 0 ? Math.ceil(v.sobre / 1000) : 0;
    const sMad = v.mad > 0 ? Math.ceil(v.mad / 1000) : 0;
    const sZen = v.zen > 0 ? Math.ceil(v.zen / 1000) : 0;
    const clave = `${state.currentLang}|${sSobre}|${sMad}|${sZen}|${v.vaz ? 1 : 0}|${v.una}`;
    if (clave !== claveEstados) {
      claveEstados = clave;
      const pills = [];
      if (sSobre > 0) pills.push(creaNodo("span", "arz-vacio-pill arz-vacio-warn", `${t.estados.sobre} ${tiempo(sSobre * 1000)}`));
      if (sMad > 0) pills.push(creaNodo("span", "arz-vacio-pill", `${t.estados.mad} ${tiempo(sMad * 1000)}`));
      if (sZen > 0) pills.push(creaNodo("span", "arz-vacio-pill", `${t.estados.zen} ${tiempo(sZen * 1000)}`));
      if (v.vaz) pills.push(creaNodo("span", "arz-vacio-pill", t.estados.vaz));
      if (v.una > 0) pills.push(creaNodo("span", "arz-vacio-pill", plantilla(t.estados.una, { n: v.una })));
      estados.replaceChildren(...pills);
    }

    const claveRot = `${state.currentLang}|${v.esc}`;
    if (claveRot !== claveRotulos) {
      claveRotulos = claveRot;
      energiaBox.title = t.energia;
      for (const id of ORDEN_HABILIDADES) {
        const { b, nombre } = botonesHab[id];
        escribe(nombre, t.habilidades[id].nombre);
        b.title = id === "pulso" ? t.escuelas[v.esc].desc : t.habilidades[id].desc;
      }
    }
    for (const id of ORDEN_HABILIDADES) {
      botonesHab[id].b.disabled = !puedeLanzarAhora(e, id);
    }

    if (vistaSindicatos) {
      if (!vistaSindicatos.cab.isConnected) {
        vistaSindicatos = null;
      } else {
        const faltan = siguienteCargaPactoMs(e, Date.now());
        escribe(vistaSindicatos.cargasTxt, plantilla(t.cargas, { n: e.sindicato.cargas }));
        escribe(vistaSindicatos.proximaTxt, faltan > 0 ? plantilla(t.proximaCarga, { t: tiempo(faltan) }) : "");
        vistaSindicatos.proximaTxt.classList.toggle("hidden", !(faltan > 0));
      }
    }
  }

  function traduce() {
    const t = tv();
    nodo.setAttribute("aria-label", t.titulo);
    btnEscuela.title = t.escuela;
    btnSindicato.title = t.sindicato;
    pinta();
  }

  const avisoSellos = (premio, sellos) => plantilla(tv().pedidoSellos, { n: grano(premio), s: fmtNumero(sellos) });

  return { nodo, pinta, traduce, avisoSellos };
}
