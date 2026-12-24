import { htmlPanel, coloca, zonasEnPixeles, textosCtrl } from "./paneles.js";

const capa = document.getElementById("capa");
const vista = () => ({ ancho: innerWidth, alto: innerHeight });
const idiomaActual = () => (document.documentElement.lang === "en" ? "en" : "es");
const SELECTOR_CLIC = ".panel:not(.oculto) > .barra-titulo, .panel:not(.oculto):not([data-estado='minimizado']) .botones";
const SELECTOR_HOVER = ".panel:not(.oculto) > .barra-titulo:hover, .panel:not(.oculto):not([data-estado='minimizado']) .botones:hover";

function escala() {
  document.documentElement.style.fontSize = `${(innerHeight / 1440) * 16}px`;
}

function grupoDe(nombre) {
  let el = capa.querySelector(`section[data-grupo="${nombre}"]`);
  if (!el) {
    el = document.createElement("section");
    el.dataset.grupo = nombre;
    capa.appendChild(el);
  }
  return el;
}

let dentro = false;

function avisaRaton(ahora) {
  if (ahora === dentro) return;
  dentro = ahora;
  globalThis.overlay.raton(dentro);
}

function revisaHover() {
  avisaRaton(!!capa.querySelector(SELECTOR_HOVER));
}

function avisaZonas() {
  const rects = [...capa.querySelectorAll(SELECTOR_CLIC)].map((n) => n.getBoundingClientRect());
  globalThis.overlay.zonas(zonasEnPixeles(rects, devicePixelRatio));
}

const ultimos = new Map();
const minimizados = new Set();
const cerrados = new Map();
const anclas = new WeakMap();

function marcaCerrado(grupo, indice) {
  let set = cerrados.get(grupo);
  if (!set) {
    set = new Set();
    cerrados.set(grupo, set);
  }
  set.add(indice);
}

function aplicaEstado(nodo, estado) {
  const base = anclas.get(nodo);
  const t = textosCtrl(idiomaActual());
  nodo.dataset.estado = estado;
  const btnMin = nodo.querySelector('[data-ctrl="min"]');
  const btnMax = nodo.querySelector('[data-ctrl="max"]');
  if (btnMin) {
    const lbl = estado === "minimizado" ? t.rest : t.min;
    btnMin.classList.toggle("activo", estado === "minimizado");
    btnMin.title = lbl;
    btnMin.setAttribute("aria-label", lbl);
  }
  if (btnMax) {
    const lbl = estado === "maximizado" ? t.norm : t.max;
    btnMax.classList.toggle("activo", estado === "maximizado");
    btnMax.title = lbl;
    btnMax.setAttribute("aria-label", lbl);
  }
  if (!base) return;
  if (estado === "maximizado") {
    nodo.style.width = "max-content";
    nodo.style.minWidth = `${base.ancho}px`;
    nodo.style.maxWidth = `${Math.max(base.ancho, vista().ancho - base.left - 8)}px`;
    nodo.style.minHeight = "";
  } else {
    nodo.style.width = `${base.ancho}px`;
    nodo.style.minWidth = "";
    nodo.style.maxWidth = "";
    nodo.style.minHeight = estado === "normal" && base.alto ? `${base.alto}px` : "";
  }
}

function pinta({ grupo, paneles, mismoAncho }, conservar = false) {
  const el = grupoDe(grupo);
  const previos = conservar ? [...el.children].map((n) => n.dataset.estado) : null;
  el.classList.toggle("igual", !!mismoAncho);
  const idioma = idiomaActual();
  el.innerHTML = paneles.map((p) => htmlPanel(p, { grupo, idioma, estado: "normal" })).join("");
  const nodos = [...el.children];
  const anchos = nodos.map((n) => n.getBoundingClientRect().width);
  coloca(paneles, anchos, vista(), mismoAncho).forEach((pos, i) => {
    nodos[i].style.width = `${pos.width}px`;
  });
  const altos = nodos.map((n) => n.getBoundingClientRect().height);
  const posiciones = coloca(paneles, anchos, vista(), mismoAncho, altos);
  posiciones.forEach((pos, i) => {
    Object.assign(nodos[i].style, { left: `${pos.left}px`, top: `${pos.top}px` });
  });
  const altoComun = mismoAncho ? Math.max(0, ...altos) : 0;
  const setCerr = cerrados.get(grupo);
  const grupoMin = minimizados.has(grupo);
  nodos.forEach((n, i) => {
    n.dataset.indice = String(i);
    anclas.set(n, { left: posiciones[i].left, top: posiciones[i].top, ancho: posiciones[i].width, alto: altoComun });
    const estado = previos?.[i] || (grupoMin ? "minimizado" : "normal");
    aplicaEstado(n, estado);
    if (setCerr?.has(i)) n.classList.add("oculto");
    n.classList.add("listo");
  });
  for (const z of el.querySelectorAll(".barra-titulo, .botones")) {
    z.addEventListener("pointerenter", () => avisaRaton(true));
    z.addEventListener("pointerleave", revisaHover);
  }
  revisaHover();
  avisaZonas();
}

function atajo(accion) {
  const paneles = [...capa.querySelectorAll(".panel:not(.oculto)")];
  if (!paneles.length) return;
  if (accion === "minimizar") {
    const todosMin = paneles.every((p) => p.dataset.estado === "minimizado");
    const siguiente = todosMin ? "normal" : "minimizado";
    for (const p of paneles) {
      aplicaEstado(p, siguiente);
      const grupo = p.closest("section[data-grupo]")?.dataset.grupo;
      if (grupo) {
        if (siguiente === "minimizado") minimizados.add(grupo);
        else minimizados.delete(grupo);
      }
    }
  } else if (accion === "cerrar") {
    for (const p of paneles) {
      p.classList.add("oculto");
      const grupo = p.closest("section[data-grupo]")?.dataset.grupo;
      if (grupo) marcaCerrado(grupo, Number(p.dataset.indice));
    }
  }
  revisaHover();
  avisaZonas();
}

capa.addEventListener("error", (e) => {
  if (!(e.target instanceof HTMLImageElement)) return;
  e.target.remove();
  avisaZonas();
}, true);

capa.addEventListener("click", (e) => {
  const ctrl = e.target.closest("[data-ctrl]");
  if (ctrl) {
    const panel = ctrl.closest(".panel");
    const grupo = panel?.closest("section[data-grupo]")?.dataset.grupo;
    if (!panel || !grupo) return;
    const accion = ctrl.dataset.ctrl;
    if (accion === "min") {
      const siguiente = panel.dataset.estado === "minimizado" ? "normal" : "minimizado";
      aplicaEstado(panel, siguiente);
      if (siguiente === "minimizado") minimizados.add(grupo);
      else minimizados.delete(grupo);
    } else if (accion === "max") {
      const siguiente = panel.dataset.estado === "maximizado" ? "normal" : "maximizado";
      aplicaEstado(panel, siguiente);
      minimizados.delete(grupo);
    } else if (accion === "cerrar") {
      panel.classList.add("oculto");
      marcaCerrado(grupo, Number(panel.dataset.indice));
    }
    revisaHover();
    avisaZonas();
    return;
  }
  const boton = e.target.closest("[data-accion]");
  const grupo = boton?.closest("section[data-grupo]")?.dataset.grupo;
  if (boton && grupo) globalThis.overlay.accion(grupo, boton.dataset.accion);
});

globalThis.overlay.alRecibir((msg) => {
  if (msg.idioma === "es" || msg.idioma === "en") document.documentElement.lang = msg.idioma;
  if (msg.tipo === "grupo") {
    if (ultimos.get(msg.grupo)?.clave !== msg.clave) cerrados.delete(msg.grupo);
    ultimos.set(msg.grupo, msg);
    pinta(msg);
  } else if (msg.tipo === "quita") {
    ultimos.delete(msg.grupo);
    cerrados.delete(msg.grupo);
    capa.querySelector(`section[data-grupo="${msg.grupo}"]`)?.remove();
    revisaHover();
    avisaZonas();
  } else if (msg.tipo === "atajo") {
    atajo(msg.accion);
  }
});

addEventListener("blur", () => avisaRaton(false));
document.addEventListener("pointerleave", () => avisaRaton(false));

addEventListener("resize", () => {
  escala();
  for (const msg of ultimos.values()) pinta(msg, true);
});

escala();
globalThis.overlay.listo();
