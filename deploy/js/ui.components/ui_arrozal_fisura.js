import { state } from "../state.js";
import { ARROZAL_FISURA_TEXTS } from "../assets/arrozal_fisura_texts.js";
import { ARROZAL_RELICS_TEXTS } from "../assets/arrozal_relics_texts.js";
import { guardaPref, leePref } from "../services/ui_prefs.service.js";
import { abreReliquia, botinEntero, cierraFisura, fisuraFija, pasaFisura, seSiega, siega } from "../utils/arrozal/fisuras.js";
import { EFECTOS_FISURA, FISURA, MEJORAS_FISURA } from "../utils/arrozal/reglas.js";
import { fmtNumero, fmtRestante } from "../utils/formato.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { alTocar, boton, escribe, grano, icono, rehaz } from "./ui_arrozal_tienda.js";
import { esEditable, hayModalAbierto } from "./ui_palette_atajos.js";
import { creaNodo } from "./ui_ventana.js";

const CLAVE_SIN_PRISA = "vs_arrozal_sin_prisa";
const SVG = "http://www.w3.org/2000/svg";
const LADO = 76;
const LADO_LLUVIA = 56;
const INTENTOS = 30;
const REVISA_SITIO_MS = 1000;
const TAPAN = "button:not(.arz-parcela), input, a";
const GRIETA = [
  ["arz-grieta-rama", "M24 20 15 15 11 6M42 25 51 20 58 22M21 40 12 43 7 52M42 44 50 50 52 58"],
  ["arz-grieta-halo", "M33 1 38 13 45 21 43 28 49 35 42 43 41 51 32 63 27 51 20 44 22 36 15 30 23 21 25 12Z"],
  ["arz-grieta-luz", "M33 11 35 20 39 25 37 31 41 36 36 43 32 53 29 43 25 39 28 33 23 29 29 22Z"],
];

const textos = () => ARROZAL_FISURA_TEXTS[state.currentLang] ?? ARROZAL_FISURA_TEXTS.es;
const sinPrisa = () => leePref(CLAVE_SIN_PRISA) === "1";

function dibujaGrieta() {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 64 64");
  svg.setAttribute("aria-hidden", "true");
  svg.append(...GRIETA.map(([clase, d]) => {
    const trazo = document.createElementNS(SVG, "path");
    trazo.setAttribute("class", clase);
    trazo.setAttribute("d", d);
    return trazo;
  }));
  return svg;
}

function aLaVista(nodo) {
  const { left, top, right, bottom } = nodo.getBoundingClientRect();
  const x = Math.max(0, left);
  const y = Math.max(0, top);
  return { x, y, w: Math.min(innerWidth, right) - x, h: Math.min(innerHeight, bottom) - y };
}

export function creaFisura({ raiz, campo, marcador, lee, nombreDe, di, quieta, alCambiar }) {
  const grietas = creaNodo("div", "arz-grietas");
  const activos = creaNodo("div", "arz-efectos");
  activos.setAttribute("role", "group");
  const bolsillo = boton("arz-reliquia hidden", "reliquia", abre);
  const voz = creaNodo("span", "arz-voz");
  voz.setAttribute("role", "status");
  const ganado = new Map();
  let sitios = [];
  let lado = LADO;
  let dedo = null;

  function estorbos(x, y) {
    const m = marcador.getBoundingClientRect();
    const pisa = x < m.right && x + lado > m.left && y < m.bottom && y + lado > m.top;
    const fin = lado - 4;
    const puntos = [[lado / 2, lado / 2], [4, 4], [fin, 4], [4, fin], [fin, fin]];
    return puntos.reduce((n, [dx, dy]) => {
      const nodo = document.elementFromPoint(x + dx, y + dy);
      if (!nodo || !raiz.contains(nodo)) return n + 3;
      return n + (nodo.closest(TAPAN) ? 1 : 0);
    }, pisa ? 5 : 0);
  }

  function buscaSitio() {
    const { left, top } = raiz.getBoundingClientRect();
    let mejor = null;
    for (const zona of [campo, raiz].map(aLaVista)) {
      if (zona.w < lado || zona.h < lado) continue;
      for (let k = 0; k < INTENTOS && mejor?.n !== 0; k++) {
        const x = zona.x + Math.random() * (zona.w - lado);
        const y = zona.y + Math.random() * (zona.h - lado);
        const n = estorbos(x, y);
        if (!mejor || n < mejor.n) mejor = { x: x - left, y: y - top, n };
      }
    }
    return mejor ?? { x: 0, y: 0, n: 0 };
  }

  function tapada(x, y) {
    const nodo = document.elementFromPoint(x + lado / 2, y + lado / 2);
    return !nodo || !raiz.contains(nodo);
  }

  function coloca(b, i) {
    const { left, top } = raiz.getBoundingClientRect();
    const ahora = performance.now();
    if (!sitios[i]) {
      sitios[i] = { ...buscaSitio(), revisado: ahora };
    } else {
      const x = left + sitios[i].x;
      const y = top + sitios[i].y;
      const fuera = x < 0 || y < 0 || x + lado > innerWidth || y + lado > innerHeight;
      if (fuera) {
        sitios[i] = { ...buscaSitio(), revisado: ahora };
      } else if (ahora - sitios[i].revisado >= REVISA_SITIO_MS) {
        sitios[i].revisado = ahora;
        if (tapada(x, y)) {
          const otro = buscaSitio();
          if (!otro.n) sitios[i] = { ...otro, revisado: ahora };
        }
      }
    }
    const px = `${left + sitios[i].x}px`;
    const py = `${top + sitios[i].y}px`;
    if (b.style.left !== px || b.style.top !== py) Object.assign(b.style, { left: px, top: py });
  }

  function creaGrieta() {
    const b = boton("arz-fisura", "fisura", () => {});
    b.append(dibujaGrieta(), creaNodo("i", "arz-fisura-borde"), creaNodo("span", "arz-quedan"));
    b.setAttribute("aria-label", textos().cerrar);
    b.addEventListener("pointerdown", () => aprieta(() => quieta() && lee().fisura.abierta?.quedan > 1 && cierra()));
    alTocar(b, () => cierra([...grietas.children].indexOf(b)));
    return b;
  }

  function cuenta(res) {
    const { efectos, mejoras } = textos();
    const { id, c, mejora } = res.fisura;
    const { queda = 0 } = lee().fisura.efectos.find((x) => x.id === id) ?? {};
    const datos = { n: grano(res.grano), m: fmtNumero(EFECTOS_FISURA[id].mult ?? 1), c: c ? nombreDe(c) : "", s: fmtNumero(Math.round(queda / 1000)) };
    const hecho = plantilla(efectos[id].hecho, datos);
    let msg = mejora ? `${hecho}. ${mejoras[mejora]}` : hecho;
    if (res.relicDrop || res.tracesAdded > 0) {
      const tr = ARROZAL_RELICS_TEXTS[state.currentLang] ?? ARROZAL_RELICS_TEXTS.es;
      const tier = res.relicDrop ? (tr.tiers[res.relicDrop.tier] ?? res.relicDrop.tier) : "";
      const extra = res.relicDrop && res.tracesAdded > 0
        ? plantilla(tr.relicDropToast, { t: tier, v: fmtNumero(res.tracesAdded) })
        : res.relicDrop
          ? plantilla(tr.relicOnlyDropToast, { t: tier })
          : plantilla(tr.tracesOnlyToast, { v: fmtNumero(res.tracesAdded) });
      msg = `${msg} · ${extra}`;
    }
    di(msg);
    alCambiar(res);
  }

  function apuntaGrano({ fisura: { id }, grano: n }) {
    ganado.set(id, (ganado.get(id) ?? 0) + n);
  }

  function cuentaGanado() {
    const { abierta, efectos } = lee().fisura;
    for (const [id, n] of ganado) {
      if (abierta?.id === id || efectos.some((x) => x.id === id)) continue;
      ganado.delete(id);
      di(`${textos().efectos[id].nombre} +${grano(n)}`);
    }
  }

  function enfoca() {
    (grietas.firstChild ?? campo.querySelector(".arz-elegida") ?? campo.firstChild)?.focus({ preventScroll: true });
  }

  function cierra(i = 0) {
    const res = cierraFisura(lee());
    if (!res) return;
    const conFoco = grietas.contains(document.activeElement);
    if (res.fisura.grieta) {
      apuntaGrano(res);
      if (!quieta()) {
        grietas.children[i].remove();
        sitios.splice(i, 1);
      }
      if (!lee().fisura.abierta) alCambiar(res);
    } else cuenta(res);
    pintaGrietas();
    if (conFoco) enfoca();
  }

  function abre() {
    const res = abreReliquia(lee());
    if (res) cuenta(res);
  }

  function toca() {
    const res = siega(lee());
    if (!res) return;
    apuntaGrano(res);
  }

  function aprieta(hace) {
    dedo = { hace, falta: FISURA.sostenMs };
  }

  const suelta = () => (dedo = null);

  function sostiene(ms) {
    if (!dedo || (dedo.falta -= ms) > 0) return;
    dedo.falta = Math.max(0, dedo.falta + FISURA.sostenMs);
    dedo.hace();
  }

  function pintaGrietas() {
    const { abierta } = lee().fisura;
    const clave = abierta ? `${abierta.id ?? ""}${abierta.oleada}` : "";
    const cuantas = !abierta ? 0 : quieta() ? 1 : abierta.quedan;
    if ((grietas.dataset.clave ?? "") !== clave || grietas.childElementCount !== cuantas) {
      const conFoco = grietas.contains(document.activeElement);
      grietas.dataset.clave = clave;
      grietas.classList.toggle("arz-lluvia", cuantas > 1);
      lado = cuantas > 1 ? LADO_LLUVIA : LADO;
      sitios = [];
      grietas.replaceChildren(...Array.from({ length: cuantas }, creaGrieta));
      if (!abierta?.oleada) escribe(voz, abierta ? textos().aparece : "");
      if (conFoco) enfoca();
    }
    if (!abierta) return;
    const parte = fisuraFija(lee()) ? 1 : Math.min(1, abierta.queda / FISURA.avisoMs);
    [...grietas.children].forEach((b, i) => {
      coloca(b, i);
      b.classList.toggle("arz-acaba", parte < 1);
      b.style.setProperty("--queda", parte.toFixed(2));
      escribe(b.lastChild, abierta.quedan > cuantas ? fmtNumero(abierta.quedan) : "");
    });
  }

  function pintaActivos() {
    const t = textos();
    const { efectos, reliquias, abierta } = lee().fisura;
    const clave = efectos.map(({ id, c }) => `${id}${c ?? ""}`).join();
    if (activos.dataset.clave !== clave) {
      activos.dataset.clave = clave;
      rehaz(activos, ...efectos.map(({ id, c }) => {
        const nodo = creaNodo("span", "arz-efecto");
        const mult = EFECTOS_FISURA[id].mult;
        const baseName = c ? `${t.efectos[id].nombre} (${nombreDe(c)})` : t.efectos[id].nombre;
        const label = mult ? `${baseName} ×${fmtNumero(mult)}` : baseName;
        nodo.title = label;
        nodo.dataset.stat = "fissurePower";
        nodo.tabIndex = 0;
        nodo.append(icono(c ? `pasiva${c}` : EFECTOS_FISURA[id].icono), creaNodo("span", "arz-efecto-nom", label), creaNodo("span"));
        return nodo;
      }), bolsillo);
    }
    efectos.forEach(({ queda }, i) => escribe(activos.children[i].lastChild, fmtRestante(queda, { desde: "s" })));
    bolsillo.classList.toggle("hidden", !reliquias);
    bolsillo.disabled = Boolean(abierta);
    escribe(bolsillo, plantilla(t.abreReliquia, { n: fmtNumero(reliquias) }));
    campo.classList.toggle("arz-siega", seSiega(lee()));
  }

  function filaMejora([id, { cerradas }]) {
    const t = textos();
    const lograda = lee().fisura.cerradas >= cerradas;
    return creaNodo("li", lograda ? "" : "arz-por-ver", lograda ? t.mejoras[id] : plantilla(t.mejoraCon, { n: fmtNumero(cerradas) }));
  }

  function ficha() {
    const t = textos();
    const e = lee();
    const caja = creaNodo("section", "arz-ficha");
    const mejoras = creaNodo("ul", "arz-ficha-lista");
    mejoras.append(...Object.entries(MEJORAS_FISURA).map(filaMejora));
    const prisa = creaNodo("label", "arz-casilla");
    const casilla = creaNodo("input");
    casilla.type = "checkbox";
    casilla.checked = sinPrisa();
    casilla.addEventListener("change", () => guardaPref(CLAVE_SIN_PRISA, casilla.checked ? "1" : "0"));
    prisa.append(casilla, creaNodo("span", "", t.sinPrisa));
    caja.append(
      creaNodo("strong", "", t.ficha),
      creaNodo("span", "arz-premio", plantilla(t.cerradas, { n: fmtNumero(e.fisura.cerradas) })),
      creaNodo("span", "arz-premio", plantilla(t.reliquias, { n: fmtNumero(e.fisura.reliquias), m: fmtNumero(FISURA.bolsillo) })),
      creaNodo("span", "arz-premio", plantilla(t.entero, { n: grano(botinEntero(e)) })),
      mejoras,
      prisa,
    );
    return caja;
  }

  const TECLAS = { f: () => cierra(), r: abre };

  function alTeclear(ev) {
    const hace = TECLAS[ev.key.toLowerCase()];
    if (!hace || ev.ctrlKey || ev.metaKey || ev.altKey || ev.defaultPrevented || esEditable(ev.target) || hayModalAbierto()) return;
    if (!ev.repeat || lee().fisura.abierta?.quedan > 1) hace();
  }

  const ESCUCHAS = { keydown: alTeclear, keyup: suelta, pointerup: suelta, pointercancel: suelta };

  function empiezaSiega() {
    toca();
    aprieta(toca);
  }

  campo.addEventListener("pointerdown", (ev) => {
    if (!ev.button) empiezaSiega();
  });
  campo.addEventListener("keydown", (ev) => {
    if (ev.key === " " && !ev.repeat) empiezaSiega();
  });

  return {
    grietas,
    activos,
    voz,
    ficha,
    pasa(ms) {
      const { fisura } = lee();
      const antes = fisura.efectos.length;
      sostiene(ms);
      const res = pasaFisura(lee(), ms, { sinPrisa: sinPrisa() });
      if (fisura.efectos.length !== antes) alCambiar(res);
      cuentaGanado();
    },
    pinta() {
      pintaGrietas();
      pintaActivos();
    },
    abre() {
      for (const [tipo, hace] of Object.entries(ESCUCHAS)) document.addEventListener(tipo, hace);
    },
    cierra() {
      suelta();
      for (const [tipo, hace] of Object.entries(ESCUCHAS)) document.removeEventListener(tipo, hace);
    },
    traduce() {
      activos.setAttribute("aria-label", textos().activos);
      delete activos.dataset.clave;
      for (const b of grietas.children) b.setAttribute("aria-label", textos().cerrar);
    },
  };
}
