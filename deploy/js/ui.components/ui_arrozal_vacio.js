import { state } from "../state.js";
import { ARROZAL_VACIO_TEXTS } from "../assets/arrozal_vacio_texts.js";
import { produccion, usaHabilidad } from "../utils/arrozal/motor.js";
import {
  bonosSindicato,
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
  voidReapReward,
} from "../utils/arrozal/vacio.js";
import { HORA_ARROZAL } from "../utils/arrozal/reglas.js";
import { fmtNumero, fmtRestante } from "../utils/formato.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { barra, boton, escribe, grano, llena, parte } from "./ui_arrozal_tienda.js";
import { creaNodo, creaVentana } from "./ui_ventana.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const PATHS = {
  energia: "M13 2L4 14h6l-1 8 9-12h-6l1-8z",
  siega: "M18 4a8 8 0 0 0-9.9 10.6L4 18.7 5.3 20l4.1-4.1A8 8 0 0 0 18 4zm-2.1 2.1a5.5 5.5 0 0 1-5.8 7.8l5.8-7.8z",
  estasis: "M12 3a9 9 0 1 0 9 9 9 9 0 0 0-9-9zm1 9.4l3.2 2-.8 1.3-3.9-2.4V7h1.5v5.4z",
  pulso: "M12 4a8 8 0 1 0 8 8 8 8 0 0 0-8-8zm0 3a5 5 0 1 1-5 5 5 5 0 0 1 5-5zm0 2.5a2.5 2.5 0 1 0 2.5 2.5A2.5 2.5 0 0 0 12 9.5z",
  sindicato: "M12 2l7 4v6c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6l7-4z",
};

const SIMBOLOS_SINDICATO = {
  loka: "M12 2.5C9.8 6.2 9.2 9.7 10.6 13.2L12 15.8l1.4-2.6C14.8 9.7 14.2 6.2 12 2.5zM5.2 8.2C5.4 12.6 7.5 16 11 17.5c-.6-3.3-2.5-6.6-5.8-9.3zm13.6 0c-3.3 2.7-5.2 6-5.8 9.3 3.5-1.5 5.6-4.9 5.8-9.3zM7 19.2c1.6.9 3.3 1.3 5 1.3s3.4-.4 5-1.3l-1-1.7c-1.2.6-2.5.9-4 .9s-2.8-.3-4-.9l-1 1.7z",
  perrin: "M12 2.5l9.5 17H2.5l9.5-17zm0 4.5L6.3 17.2h11.4L12 7zm0 3.6l2.8 5H9.2l2.8-5z",
  velo: "M12 2L9.2 11.2 12 14.5l2.8-3.3L12 2zm-5.2 6.5C5.2 11.4 5.5 15 8.5 17.5l2-2.2c-1.8-1.6-2.4-4-3.7-6.8zm10.4 0c-1.3 2.8-1.9 5.2-3.7 6.8l2 2.2c3-2.5 3.3-6.1 1.7-9zM10.5 15.8L12 22l1.5-6.2L12 17l-1.5-1.2z",
  meridiano: "M12 2L4 5.5v6.2c0 4.8 3.3 8.9 8 10.3 4.7-1.4 8-5.5 8-10.3V5.5L12 2zm0 4.6l4.5 2.7v2.3L12 8.9l-4.5 2.7V9.3L12 6.6zm0 4.7l4.5 2.7v2.3L12 13.6l-4.5 2.7V14l4.5-2.7z",
  suda: "M12 2L3 12l9 10 9-10L12 2zm0 3.6L17.8 12 12 18.4 6.2 12 12 5.6zM12 8.6L8.9 12 12 15.4 15.1 12 12 8.6z",
  arbitros: "M12 2l-1.4 3.5v11h2.8v-11L12 2zM4 8.5v1.6h6.6V8.5H4zM13.4 8.5v1.6H20V8.5h-6.6zM6 10.9l-2.4 4.2h4.8L6 10.9zm12 0l-2.4 4.2h4.8L18 10.9zM9.2 16.5v1.7h2V22h1.6v-3.8h2v-1.7H9.2z",
};

const MENOR_ES_MEJOR = new Set(["costeEdif", "fisuraPrisa"]);
const INVIERTE_SIGNO = new Set(["fisuraPrisa"]);
const STAT_KEY_MAP = {
  luz: "lightBonus",
  offline: "offlineBonus",
  fisuraPrisa: "fissureRate",
  costeEdif: "buildingCost",
  sellosBono: "sigils",
  botinFisura: "fissurePower",
  fisuraMult: "fissurePower",
  visitaMult: "visitaMult",
  edifProd: "buildingProd",
  pasivas: "passiveBonus",
  polaridad: "polarityBonus",
  pedidoVel: "pedidoVel",
  recargaVacio: "voidRecharge",
  formaBono: "formaPoints",
  arranque: "arranque",
  fisuraDura: "fissureDuration",
};

const tv = () => ARROZAL_VACIO_TEXTS[state.currentLang] ?? ARROZAL_VACIO_TEXTS.es;
const tiempo = (ms) => fmtRestante(ms, { desde: "s", segundos: ms < HORA_ARROZAL });
const srcEscuela = (id) => `assets/mod_frame/polarity_${id}.webp`;

function creaSvg(id, clase = "arz-vacio-svg") {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", clase);
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", PATHS[id] || PATHS.energia);
  path.setAttribute("fill", "currentColor");
  path.setAttribute("fill-rule", "evenodd");
  svg.append(path);
  return svg;
}

function iconoEscuela(id) {
  const img = creaNodo("img", "arz-escuela-ico");
  img.src = srcEscuela(id);
  img.alt = "";
  img.width = 18;
  img.height = 18;
  img.loading = "lazy";
  img.decoding = "async";
  img.setAttribute("aria-hidden", "true");
  return img;
}

function iconoFisura() {
  const img = creaNodo("img", "arz-vacio-hab-img");
  img.src = "assets/fissureicon.webp";
  img.alt = "";
  img.width = 16;
  img.height = 16;
  img.loading = "lazy";
  img.decoding = "async";
  img.setAttribute("aria-hidden", "true");
  return img;
}

function iconoSindicato(id, clase = "arz-vacio-svg") {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", clase);
  svg.setAttribute("aria-hidden", "true");
  const d = id && SIMBOLOS_SINDICATO[id] ? SIMBOLOS_SINDICATO[id] : PATHS.sindicato;
  if (id && SIMBOLOS_SINDICATO[id]) svg.dataset.sindicato = id;
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", d);
  path.setAttribute("fill", "currentColor");
  path.setAttribute("fill-rule", "evenodd");
  svg.append(path);
  return svg;
}

function emblemaSindicato(id) {
  const caja = creaNodo("span", "arz-sind-emblema");
  caja.dataset.sindicato = id;
  caja.append(iconoSindicato(id, "arz-sind-emblema-svg"));
  return caja;
}

function resumenPacto(e, t) {
  const actual = e.sindicato.id;
  const aliado = SINDICATOS[actual].aliado;
  const caja = creaNodo("div", "arz-pacto-resumen");
  const pareja = creaNodo("div", "arz-pacto-pareja");
  pareja.append(
    iconoSindicato(actual, "arz-vacio-svg"),
    creaNodo("strong", "", t.sindicatos[actual].nombre),
    creaNodo("span", "arz-pacto-mas", "+"),
    iconoSindicato(aliado, "arz-vacio-svg"),
    creaNodo("span", "arz-pacto-aliado-nom", `${t.sindicatos[aliado].nombre} (${fmtNumero(0.5, { style: "percent" })})`),
  );
  const chips = creaNodo("div", "arz-pacto-chips");
  const entradas = Object.entries(bonosSindicato(e))
    .filter(([, v]) => Math.abs(v) > 1e-9)
    .map(([k, v]) => {
      const bueno = MENOR_ES_MEJOR.has(k) ? v < 0 : v > 0;
      const mostrar = INVIERTE_SIGNO.has(k) ? -v : v;
      const pct = parte(mostrar, 1).replace("-", "−");
      return { bueno, key: STAT_KEY_MAP[k] ?? "", texto: `${t.efectos[k]} ${pct}` };
    })
    .sort((a, b) => Number(b.bueno) - Number(a.bueno));
  for (const { bueno, key, texto } of entradas) {
    const chip = creaNodo("span", `arz-pacto-chip ${bueno ? "arz-pacto-chip-pro" : "arz-pacto-chip-contra"}`, texto);
    if (key) {
      chip.dataset.stat = key;
      chip.tabIndex = 0;
    }
    chips.append(chip);
  }
  caja.append(pareja, chips);
  return caja;
}

export function creaVacio({ lee, di, alCambiar, alPactar }) {
  let claveEstados = "";
  let claveRotulos = "";
  let claveSiega = "";
  let siegaMedida = 0;
  let sindicatoMostrado = undefined;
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
  const btnEscuelaIco = iconoEscuela(ESCUELAS[0]);
  const btnEscuelaTxt = creaNodo("span");
  btnEscuela.append(btnEscuelaIco, btnEscuelaTxt);

  const btnSindicato = boton("arz-chip arz-vacio-sel", "sindicato", abreSindicatos);
  const btnSindicatoIco = iconoSindicato(null);
  const btnSindicatoTxt = creaNodo("span");
  btnSindicato.append(btnSindicatoIco, btnSindicatoTxt);
  selWrap.append(btnEscuela, btnSindicato);
  top.append(energiaBox, estados, selWrap);

  const habs = creaNodo("div", "arz-vacio-habs");
  const botonesHab = {};
  for (const id of ORDEN_HABILIDADES) {
    const b = boton("arz-vacio-hab", `hab-${id}`, () => pulsar(id));
    b.dataset.hab = id;
    const nombre = creaNodo("span", "arz-vacio-hab-nom");
    const coste = creaNodo("span", "arz-vacio-hab-coste", String(HABILIDADES_VACIO[id].coste));
    const desc = creaNodo("span", "arz-vacio-hab-desc");
    b.append(id === "desgarro" ? iconoFisura() : creaSvg(id), nombre, coste, desc);
    habs.append(b);
    botonesHab[id] = { b, nombre, desc };
  }

  nodo.append(top, habs);

  function pulsar(id) {
    const e = lee();
    if (!e) return;
    const res = usaHabilidad(e, id, Date.now());
    if (!res) return;
    const t = tv();
    const out = res.vacio;
    let hecho = "";
    if (id === "desgarro") hecho = t.habilidades.desgarro.hecho;
    else if (id === "siega") hecho = plantilla(t.habilidades.siega.hecho, { n: grano(out.grano) });
    else if (id === "estasis") hecho = plantilla(t.habilidades.estasis.hecho, { t: tiempo(Math.max(1000, out.extendidoMs)) });
    else if (id === "pulso") hecho = plantilla(t.habilidades.pulso.hecho, { e: t.escuelas[out.escuela].nombre });
    di(out.sobrecarga ? `${hecho} · ${t.sobrecargaAviso}` : hecho);
    siegaMedida = 0;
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
      const badge = creaNodo("span", "arz-escuela-badge");
      badge.append(iconoEscuela(id));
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
      fila.append(badge, info, b);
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

    const intro = creaNodo("p", "arz-pacto-intro", t.pactoIntro);
    const lista = creaNodo("div", "arz-sindicatos");
    for (const id of ORDEN_SINDICATOS) {
      const esAct = id === actual;
      const esAli = id === aliado;
      const cls = esAct ? " arz-sindicato-on" : esAli ? " arz-sindicato-aliado" : "";
      const fila = creaNodo("div", `arz-sindicato${cls}`);
      const info = creaNodo("div", "arz-sindicato-info");
      const nom = creaNodo("div", "arz-sindicato-cab");
      nom.append(
        creaNodo("strong", "", t.sindicatos[id].nombre),
        creaNodo("span", "arz-sindicato-estilo", t.sindicatos[id].estilo),
      );
      if (esAli) nom.append(creaNodo("span", "arz-sindicato-tag", t.aliado));
      info.append(
        nom,
        creaNodo("span", "arz-sindicato-pro", t.sindicatos[id].pro),
        creaNodo("span", "arz-sindicato-contra", t.sindicatos[id].contra),
        creaNodo("span", "arz-sindicato-aliado-txt", plantilla(t.traeAliado, { n: t.sindicatos[SINDICATOS[id].aliado].nombre })),
      );
      const b = boton("arz-boton", `sind-${id}`, () => {
        const cur = lee();
        if (!cur || !eligeSindicato(cur, id, Date.now())) return;
        ventana.cerrar();
        alPactar();
        pinta();
      }, esAct ? t.activo : t.elegir);
      b.disabled = esAct || (actual !== null && e.sindicato.cargas <= 0);
      fila.append(emblemaSindicato(id), info, b);
      lista.append(fila);
    }
    ventana.caja.append(cab, intro);
    if (actual) ventana.caja.append(resumenPacto(e, t));
    ventana.caja.append(lista);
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
    const sinId = e.sindicato?.id ?? null;
    escribe(btnSindicatoTxt, sinId ? t.sindicatos[sinId].nombre : t.sinPacto);
    if (sinId !== sindicatoMostrado) {
      sindicatoMostrado = sinId;
      const d = sinId && SIMBOLOS_SINDICATO[sinId] ? SIMBOLOS_SINDICATO[sinId] : PATHS.sindicato;
      btnSindicatoIco.firstChild.setAttribute("d", d);
      if (sinId && SIMBOLOS_SINDICATO[sinId]) btnSindicatoIco.dataset.sindicato = sinId;
      else delete btnSindicatoIco.dataset.sindicato;
    }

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
      claveSiega = "";
      siegaMedida = 0;
      btnEscuelaIco.src = srcEscuela(v.esc);
      energiaBox.title = t.energia;
      for (const id of ORDEN_HABILIDADES) {
        const { b, nombre, desc } = botonesHab[id];
        escribe(nombre, t.habilidades[id].nombre);
        if (id !== "siega") {
          const habDesc = id === "pulso" ? t.escuelas[v.esc].desc : t.habilidades[id].desc;
          b.title = habDesc;
          escribe(desc, habDesc);
        }
      }
    }
    const ahora = Date.now();
    if (!siegaMedida || ahora - siegaMedida >= 1000) {
      siegaMedida = ahora;
      const siegaPreview = grano(voidReapReward(e, produccion(e)));
      const claveSiegaAct = `${state.currentLang}|${siegaPreview}`;
      if (claveSiegaAct !== claveSiega) {
        claveSiega = claveSiegaAct;
        const siegaTxt = `${t.habilidades.siega.desc} · ${plantilla(t.siegaAhora, { n: siegaPreview })}`;
        botonesHab.siega.b.title = siegaTxt;
        escribe(botonesHab.siega.desc, siegaTxt);
      }
    }
    for (const id of ORDEN_HABILIDADES) {
      botonesHab[id].b.disabled = !puedeLanzarAhora(e, id);
    }

    if (vistaSindicatos) {
      if (!vistaSindicatos.cab.isConnected) {
        vistaSindicatos = null;
      } else {
        const faltan = siguienteCargaPactoMs(e, ahora);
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
