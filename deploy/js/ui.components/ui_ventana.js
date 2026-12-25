import { isTouchPointer } from "../utils/tap.js";

export function creaNodo(tag, className, text) {
  const nodo = document.createElement(tag);
  if (className) nodo.className = className;
  if (text !== undefined) nodo.textContent = text;
  return nodo;
}

export function rotulaBoton(boton, textos) {
  if (!boton) return;
  const rotulo = textos.triggerLabel || textos.title;
  boton.setAttribute("aria-label", rotulo);
  boton.title = rotulo;
}

const ENFOCABLES =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

const FIJAS = {
  "scan-success-modal": { cierre: ".modal-backdrop" },
  "grading-modal": { cierre: ".modal-backdrop" },
  "update-modal": { cierre: ".modal-backdrop" },
  "calibration-modal": { cierre: "#btn-calib-skip" },
  "orokin-confirm-modal": { cierre: ".modal-backdrop", foco: "#orokin-btn-cancel", descripcion: "orokin-confirm-msg" },
};

const pila = [];
let serie = 0;

const nivel = (nodo) => Number.parseInt(getComputedStyle(nodo).zIndex, 10) || 0;

function enTecla(e) {
  const ventana = pila.at(-1);
  if (!ventana || e.defaultPrevented || e.isComposing) return;
  if (e.key === "Escape") {
    e.preventDefault?.();
    if (!e.repeat) ventana.cerrar();
    return;
  }
  if (e.key !== "Tab") return;
  const { caja } = ventana;
  const items = [...caja.querySelectorAll(ENFOCABLES)].filter(
    (n) => n.getClientRects().length > 0 && getComputedStyle(n).visibility !== "hidden",
  );
  const activo = document.activeElement;
  const borde = e.shiftKey ? items[0] : items.at(-1);
  if (items.length && activo !== borde && activo !== caja && caja.contains(activo)) return;
  e.preventDefault();
  ((e.shiftKey ? items.at(-1) : items[0]) || caja).focus();
}

export function abreVentana(raiz, { caja = raiz, cerrar, foco, titulo, descripcion, previo } = {}) {
  for (let i = pila.length - 1; i >= 0; i--) {
    if (!pila[i].raiz.isConnected) pila.splice(i, 1);
  }
  if (pila.some((v) => v.raiz === raiz)) return;
  const activo = document.activeElement;
  const debajo = pila.at(-1);
  const subida = Boolean(debajo) && nivel(raiz) <= nivel(debajo.raiz);
  if (subida) raiz.style.zIndex = String(nivel(debajo.raiz) + 1);

  caja.setAttribute("role", "dialog");
  caja.setAttribute("aria-modal", "true");
  caja.setAttribute("tabindex", "-1");
  if (titulo) {
    if (!titulo.id) titulo.id = `ventana-titulo-${++serie}`;
    caja.setAttribute("aria-labelledby", titulo.id);
  }
  if (descripcion) caja.setAttribute("aria-describedby", descripcion);

  if (!pila.length) document.addEventListener("keydown", enTecla);
  pila.push({ raiz, caja, cerrar, subida, previo: previo === undefined ? activo : previo });
  if (!activo || !caja.contains(activo)) (foco || caja).focus?.();
}

export function cierraVentana(raiz) {
  const i = pila.findIndex((v) => v.raiz === raiz);
  if (i < 0) return;
  const [{ subida, previo }] = pila.splice(i, 1);
  if (subida) raiz.style.zIndex = "";
  if (!pila.length) document.removeEventListener("keydown", enTecla);

  const encima = pila[i];
  if (encima) {
    if (raiz.contains(encima.previo)) encima.previo = previo;
    return;
  }
  const activo = document.activeElement;
  if (activo && activo !== document.body && !raiz.contains(activo)) return;
  const abreTeclado = isTouchPointer() && previo?.matches?.("input, textarea");
  if (previo?.isConnected && !abreTeclado) previo.focus?.({ preventScroll: true });
  const debajo = pila.at(-1);
  if (debajo && !debajo.caja.contains(document.activeElement)) debajo.caja.focus?.();
}

export function creaVentana(titulo, nombreCerrar, clase = "", alCerrar = undefined) {
  const raiz = document.createElement("div");
  raiz.className = "orders-modal-backdrop";
  const caja = document.createElement("div");
  caja.className = `orders-modal${clase ? ` ${clase}` : ""}`;
  const cabecera = document.createElement("div");
  cabecera.className = "orders-modal-head";
  const rotulo = document.createElement("h3");
  rotulo.className = "orders-modal-title";
  rotulo.textContent = titulo;
  const x = document.createElement("button");
  x.type = "button";
  x.className = "close-modal-btn";
  x.textContent = "✕";
  x.setAttribute("aria-label", nombreCerrar);

  const cerrar = () => {
    raiz.remove();
    cierraVentana(raiz);
    alCerrar?.();
  };
  x.addEventListener("click", cerrar);
  raiz.addEventListener("click", (e) => { if (e.target === raiz) cerrar(); });

  cabecera.append(rotulo, x);
  caja.appendChild(cabecera);
  raiz.appendChild(caja);

  const mostrar = (foco) => {
    document.body.appendChild(raiz);
    abreVentana(raiz, { caja, cerrar, foco, titulo: rotulo });
  };
  return { caja, cerrar, mostrar };
}

export function vigilaVentanas() {
  for (const [id, { cierre, foco, descripcion }] of Object.entries(FIJAS)) {
    const raiz = document.getElementById(id);
    const caja = raiz?.querySelector(".scan-result-card");
    if (!caja) continue;
    let previo;
    raiz.addEventListener("focusin", (e) => {
      if (!raiz.contains(e.relatedTarget)) previo = e.relatedTarget;
    });
    const sincroniza = () => {
      if (raiz.classList.contains("hidden")) {
        cierraVentana(raiz);
        previo = undefined;
        return;
      }
      abreVentana(raiz, {
        caja,
        cerrar: () => raiz.querySelector(cierre)?.click(),
        foco: foco && raiz.querySelector(foco),
        titulo: raiz.querySelector(".scan-header h3"),
        descripcion,
        previo: caja.contains(document.activeElement) ? previo : undefined,
      });
    };
    new MutationObserver(sincroniza).observe(raiz, { attributes: true, attributeFilter: ["class"] });
    sincroniza();
  }
}
