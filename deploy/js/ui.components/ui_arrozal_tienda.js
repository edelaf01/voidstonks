import { cuentaEdificios } from "../utils/arrozal/edificios.js";
import { asoma, efecto, EFECTOS, hitos, monedaDe, nivelDe, oferta, siguienteHito, siguienteOculta } from "../utils/arrozal/mejoras.js";
import { terrenosDe } from "../utils/arrozal/motor.js";
import { NUMEROS } from "../utils/arrozal/numeros.js";
import { GRUPOS_MEJORA, MEJORAS, ORDEN_CULTIVOS, ORDEN_MEJORAS, RANGO_MAXIMO, TERRENO_INICIO } from "../utils/arrozal/reglas.js";
import { fmtNumero } from "../utils/formato.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { creaNodo } from "./ui_ventana.js";

export const ICONOS = [
  "grano", "sello", "forma", "toque", "voidy", "abono", "parcela", "rango",
  "riego", "arrastre", "resiembra", "lindes", "mezcla", "trato", "ofrenda", "recuerdo",
  "oro", "polaridad", "manos", "aspas", "regalos", "vecindad", "alianza", "ahorro",
  ...ORDEN_CULTIVOS.map((c) => `pasiva${c}`),
];
const EDIFICIOS = new Set(["farolillos", "silo", "campana"]);
const ICONO_MONEDA = { grano: "grano", sellos: "sello", puntos: "forma" };
const CANTIDADES = [1, 10, 100, Infinity];
const HITOS_BARRA = [0, 10, 25, 50, 100];
const CON_HITOS = new Set(["riego"]);
const SIN_CIFRA = new Set(["resiembra", "arrastre", "mezcla"]);
const PARTES = new Set(["polaridad"]);
const CUENTAS = new Set(["parcela", "recuerdo"]);
const EDIFICIOS_TAB = "edificios";
const VESTIDOR = "vestidor";

const cifra = (n) => fmtNumero(n, { maximumFractionDigits: 2 });

export function grano(n) {
  const v = Math.floor(n);
  if (v >= 1e15) return fmtNumero(v, { notation: "scientific", maximumFractionDigits: 2 });
  return fmtNumero(v, v >= 10000 ? { notation: "compact", maximumFractionDigits: 1 } : { maximumFractionDigits: 0 });
}

export const cosecha = (n) => (n < 10 ? fmtNumero(n, { maximumFractionDigits: 1 }) : grano(n));

export function cambioRitmo(n, t) {
  const abs = Math.abs(n);
  if (abs < 0.05) return plantilla(t.porMinuto, { n: fmtNumero(0) });
  return plantilla(t.porMinuto, { n: `${n < 0 ? "−" : "+"}${cosecha(abs)}` });
}

export function icono(nombre) {
  const nodo = creaNodo("span", "arz-icono");
  const k = ICONOS.indexOf(nombre);
  nodo.style.setProperty("--columna", k % 8);
  nodo.style.setProperty("--fila", Math.floor(k / 8));
  nodo.setAttribute("aria-hidden", "true");
  return nodo;
}

export function planta(c) {
  const nodo = creaNodo("span", "arz-planta");
  nodo.style.setProperty("--fila", ORDEN_CULTIVOS.indexOf(c));
  nodo.setAttribute("aria-hidden", "true");
  return nodo;
}

export function boton(clase, foco, alPulsar, texto) {
  const b = creaNodo("button", clase, texto);
  b.type = "button";
  b.dataset.foco = foco;
  b.addEventListener("click", alPulsar);
  return b;
}

export function alTocar(nodo, hacer) {
  nodo.addEventListener("pointerdown", (ev) => {
    if (!ev.button) hacer();
  });
  nodo.addEventListener("click", (ev) => {
    if (!ev.detail) hacer();
  });
}

export function barra() {
  const nodo = creaNodo("span", "arz-barra");
  nodo.append(creaNodo("i"));
  return nodo;
}

export function llena(nodo, parte) {
  nodo.firstChild.style.transform = `scaleX(${Math.min(1, Math.max(0, parte)).toFixed(3)})`;
}

export function escribe(nodo, texto) {
  if (nodo.textContent !== texto) nodo.textContent = texto;
}

export function rehaz(nodo, ...hijos) {
  const foco = nodo.contains(document.activeElement) ? document.activeElement.dataset.foco : null;
  const quedan = hijos.filter(Boolean);
  for (const viejo of [...nodo.childNodes]) if (!quedan.includes(viejo)) viejo.remove();
  quedan.forEach((hijo, i) => {
    if (nodo.childNodes[i] !== hijo) nodo.insertBefore(hijo, nodo.childNodes[i] ?? null);
  });
  if (foco) nodo.querySelector(`[data-foco="${foco}"]`)?.focus({ preventScroll: true });
}

export const por = (v) => `×${v >= 10000 ? grano(v) : cifra(v)}`;
export const parte = (v, decimales = 1) => fmtNumero(v, { style: "percent", maximumFractionDigits: decimales, signDisplay: "exceptZero" });

function dibujo(id) {
  const caja = creaNodo("span", "arz-dibujo");
  caja.append(EDIFICIOS.has(id) ? creaNodo("span", `arz-edificio arz-edificio-${id}`) : icono(id));
  return caja;
}

function valor(e, id, n, t) {
  const v = EFECTOS[id](n);
  if (id === "voidy") return n ? plantilla(t.segundos, { n: cifra(v / efecto(e, "manos")) }) : "";
  if (id === "oro") return n ? plantilla(t.cada, { n: v }) : "";
  if (id === "silo") return plantilla(t.horas, { n: v });
  if (PARTES.has(id)) return parte(v);
  if (CUENTAS.has(id)) return cifra(v);
  return por(v);
}

const paso = (ahora, luego) => (ahora && luego && ahora !== luego ? `${ahora} → ${luego}` : ahora || luego);
const acabada = (e, id) => nivelDe(e, id) >= MEJORAS[id].tope;
const unica = (id) => MEJORAS[id].tope === 1 && MEJORAS[id].grupo !== "forma";
const seRepite = (id) => id !== "forma" && monedaDe(id) === "grano" && MEJORAS[id].tope > 1;
const hayCantidad = (e) => Object.values(e.mejoras).reduce((s, n) => s + n, e.rango + cuentaEdificios(e)) >= 10;
const abiertos = (e) => GRUPOS_MEJORA.filter((g) => (g === "forma" ? e.formas > 0 : ORDEN_MEJORAS.some((id) => MEJORAS[id].grupo === g && asoma(e, id))));
const pestanasDe = (e, conEdificios, conVestidor) => {
  const lista = abiertos(e);
  const base = conEdificios ? [EDIFICIOS_TAB, ...lista] : (lista.length ? lista : ["campo"]);
  return conVestidor ? [...base, VESTIDOR] : base;
};

function puede(e, id, cuantas = 1) {
  const { veces, coste } = oferta(e, id, cuantas);
  return veces > 0 && asoma(e, id) && e[monedaDe(id)] >= coste;
}

function visibles(e, grupo) {
  const ids = ORDEN_MEJORAS.filter((id) => MEJORAS[id].grupo === grupo && (grupo === "forma" || asoma(e, id)) && !(unica(id) && acabada(e, id)));
  return e.rango >= RANGO_MAXIMO ? ids.map((id) => (id === "rango" ? "forma" : id)) : ids;
}

export function iconoTerreno(id) {
  if (id === TERRENO_INICIO) return icono("parcela");
  const img = creaNodo("img", "arz-terreno-icono");
  img.src = `assets/arrozal/escenarios/${id}/icono.png`;
  img.alt = "";
  img.width = 16;
  img.height = 16;
  img.decoding = "async";
  img.setAttribute("aria-hidden", "true");
  return img;
}

const hayTerrenos = (e) => e.formas > 0 || terrenosDe(e).abiertos.length > 1;

export function creaTienda(host, { lee, textos, alComprar, mano, alUsarForma, alViajar, alAbrirTerreno, vestidor, edificios }) {
  const mejoras = creaNodo("div", "arz-mejoras");
  let grupo = edificios ? EDIFICIOS_TAB : "campo";
  let cantidad = 1;
  let firma = "";
  let cartas = [];
  let marcas = [];
  let terrenosUI = null;
  let sombra = null;
  let novedadRopa = false;

  function creaTerrenos(e) {
    const t = textos();
    const { abiertos: lista, donde, siguiente } = terrenosDe(e);
    const fila = creaNodo("div", "arz-grupos arz-terrenos");
    fila.setAttribute("role", "group");
    fila.setAttribute("aria-label", t.listaTerrenos);
    const botones = lista.map((id) => {
      const b = boton("arz-grupo", `terreno-${id}`, () => alViajar?.(id));
      b.setAttribute("aria-pressed", String(id === donde));
      b.append(iconoTerreno(id), creaNodo("span", "", t.terrenos[id]));
      return { id, b };
    });
    fila.append(...botones.map(({ b }) => b));
    let abre = null;
    if (siguiente) {
      const { id, coste, formas } = siguiente;
      const b = boton("arz-grupo arz-terreno-abre", `terreno-abre-${id}`, () => {
        if (!terrenosDe(lee()).siguiente?.puede) return;
        alAbrirTerreno?.(id);
        host.querySelector(`[data-foco="terreno-${id}"]`)?.focus({ preventScroll: true });
      });
      b.append(iconoTerreno(id), creaNodo("span", "", t.terrenos[id]));
      if (formas) {
        const pide = creaNodo("span", "arz-terreno-coste");
        pide.append(icono("forma"), creaNodo("span", "", fmtNumero(formas)));
        b.append(pide);
      }
      const precio = creaNodo("span", "arz-terreno-coste");
      precio.append(icono("grano"), creaNodo("span", "", grano(coste)));
      b.append(precio);
      const partes = [t.terrenos[id], formas ? plantilla(t.terrenoFormas, { n: fmtNumero(formas) }) : "", plantilla(t.coste.grano, { n: grano(coste) })].filter(Boolean);
      b.setAttribute("aria-label", partes.join(". "));
      fila.append(b);
      abre = { b };
    }
    terrenosUI = { botones, abre };
    return fila;
  }

  function actualizaTerrenos(e) {
    if (!terrenosUI) return;
    const { donde, siguiente } = terrenosDe(e);
    for (const { id, b } of terrenosUI.botones) b.setAttribute("aria-pressed", String(id === donde));
    if (!terrenosUI.abre || !siguiente) return;
    const { b } = terrenosUI.abre;
    b.classList.toggle("arz-puede", siguiente.puede);
    b.setAttribute("aria-disabled", String(!siguiente.puede));
  }

  function creaCarta(id) {
    const hacer = (seguido) => {
      if (id !== "forma" && !puede(lee(), id, cantidad)) return false;
      if (id === "forma") alUsarForma();
      else alComprar([id], cantidad, seguido);
      return true;
    };
    const b = boton("arz-mejora", `mejora-${id}`, (ev) => mano.pulsa(ev, `mejora-${id}`, hacer));
    if (seRepite(id)) mano.mantiene(b, hacer);
    const letras = creaNodo("span", "arz-mejora-letras");
    const efectos = creaNodo("span");
    const precio = creaNodo("span", "arz-precio");
    const coste = creaNodo("span");
    const nivel = creaNodo("span", "arz-nivel");
    const hito = CON_HITOS.has(id) ? barra() : null;
    letras.append(creaNodo("strong", "", textos().mejoras[id].nombre), efectos);
    if (id !== "forma") precio.append(icono(ICONO_MONEDA[monedaDe(id)]), coste);
    b.append(dibujo(id), letras, nivel, precio);
    if (hito) b.append(hito);
    return { id, b, efectos, precio, coste, nivel, hito };
  }

  function rotulaEfecto(e, { id, efectos }, veces, cerrada, llenaYa) {
    const t = textos();
    const { efecto: rotulo } = t.mejoras[id];
    if (cerrada) {
      escribe(efectos, plantilla(t.pideAntes, { n: t.mejoras[Object.keys(MEJORAS[id].pide)[0]].nombre }));
      return;
    }
    if (SIN_CIFRA.has(id)) {
      escribe(efectos, rotulo);
      return;
    }
    const n = nivelDe(e, id);
    escribe(efectos, `${rotulo} ${paso(valor(e, id, n, t), llenaYa ? "" : valor(e, id, n + veces, t))}`);
  }

  function actualizaCarta(e, carta) {
    const t = textos();
    const { id, b } = carta;
    if (id === "forma") {
      escribe(carta.efectos, plantilla(t.mejoras.forma.efecto, { p: parte(NUMEROS.forma.suma, 0) }));
      b.classList.add("arz-puede");
      return;
    }
    const n = nivelDe(e, id);
    const llenaYa = acabada(e, id);
    const cerrada = !asoma(e, id);
    const { veces, coste } = oferta(e, id, cantidad);
    const alcanza = puede(e, id, cantidad);
    b.classList.toggle("arz-puede", alcanza);
    b.classList.toggle("arz-cerrada", cerrada);
    b.setAttribute("aria-disabled", String(!alcanza));
    escribe(carta.nivel, llenaYa ? t.completa : n ? plantilla(t.nivel, { n }) : "");
    escribe(carta.coste, `${grano(coste)}${veces > 1 ? ` (×${veces})` : ""}`);
    carta.precio.classList.toggle("hidden", llenaYa);
    rotulaEfecto(e, carta, veces, cerrada, llenaYa);
    b.setAttribute("aria-label", `${t.mejoras[id].nombre}. ${carta.efectos.textContent}. ${llenaYa ? t.completa : plantilla(t.coste[monedaDe(id)], { n: grano(coste) })}`);
    if (!carta.hito) return;
    const meta = siguienteHito(n);
    const previo = HITOS_BARRA[hitos(n)] ?? meta - 100;
    llena(carta.hito, (n - previo) / (meta - previo));
  }

  function silueta(e) {
    const id = siguienteOculta(e, grupo);
    if (!id) return null;
    const nodo = creaNodo("div", "arz-mejora arz-oculta");
    nodo.setAttribute("role", "img");
    nodo.setAttribute("aria-label", textos().oculta);
    const avance = barra();
    nodo.append(dibujo(id), avance);
    return { id, nodo, avance };
  }

  function pinta(e) {
    const t = textos();
    const esVestidor = grupo === VESTIDOR;
    const esEdificios = grupo === EDIFICIOS_TAB;
    const cabeza = creaNodo("div", "arz-tienda-cabeza");
    const pestanas = creaNodo("div", "arz-grupos");
    marcas = pestanasDe(e, Boolean(edificios), Boolean(vestidor)).map((g) => {
      const b = boton("arz-grupo", `grupo-${g}`, () => {
        grupo = g;
        if (g === VESTIDOR) {
          novedadRopa = false;
          vestidor?.anima();
        } else {
          vestidor?.pausa();
        }
        actualiza();
      }, g === VESTIDOR ? t.vestidor : t.grupos[g]);
      b.setAttribute("aria-pressed", String(g === grupo));
      return { g, b };
    });
    pestanas.append(...marcas.map(({ b }) => b));
    cabeza.append(pestanas);
    if (esVestidor && vestidor) {
      cartas = [];
      terrenosUI = null;
      sombra = null;
      rehaz(host, cabeza, vestidor.nodo);
      vestidor.actualiza();
      return;
    }
    if (hayCantidad(e)) {
      const cuantas = creaNodo("div", "arz-grupos arz-cantidades");
      cuantas.setAttribute("role", "group");
      cuantas.setAttribute("aria-label", t.cantidad);
      cuantas.append(...CANTIDADES.map((n) => {
        const b = boton("arz-grupo", `cantidad-${n}`, () => {
          cantidad = n;
          actualiza();
        }, n === Infinity ? t.maximo : `×${n}`);
        b.setAttribute("aria-pressed", String(n === cantidad));
        return b;
      }));
      cabeza.append(cuantas);
    }
    if (esEdificios && edificios) {
      cartas = [];
      terrenosUI = null;
      sombra = null;
      rehaz(host, cabeza, edificios.nodo);
      return;
    }
    terrenosUI = null;
    const terrenos = grupo === "campo" && hayTerrenos(e) ? creaTerrenos(e) : null;
    cartas = visibles(e, grupo).map((id) => cartas.find((carta) => carta.id === id) ?? creaCarta(id));
    sombra = silueta(e);
    rehaz(mejoras, ...cartas.map(({ b }) => b), sombra?.nodo);
    rehaz(host, cabeza, terrenos, mejoras);
  }

  function actualiza() {
    const e = lee();
    const pestanas = pestanasDe(e, Boolean(edificios), Boolean(vestidor));
    if (!pestanas.includes(grupo)) {
      grupo = edificios ? EDIFICIOS_TAB : "campo";
      vestidor?.pausa();
    }
    const esVestidor = grupo === VESTIDOR;
    const esEdificios = grupo === EDIFICIOS_TAB;
    const infoTerrenos = terrenosDe(e);
    const firmaTerrenos = grupo === "campo" && hayTerrenos(e) ? [infoTerrenos.abiertos, infoTerrenos.siguiente?.id ?? ""].join() : "";
    const nueva = esVestidor
      ? [grupo, pestanas].join("|")
      : esEdificios
        ? [grupo, cantidad, pestanas, hayCantidad(e)].join("|")
        : [grupo, cantidad, pestanas, hayCantidad(e), firmaTerrenos, visibles(e, grupo), siguienteOculta(e, grupo)].join("|");
    if (nueva !== firma) {
      firma = nueva;
      pinta(e);
    }
    if (esVestidor) vestidor?.actualiza();
    else if (esEdificios) edificios?.actualiza(cantidad);
    else {
      actualizaTerrenos(e);
      for (const carta of cartas) actualizaCarta(e, carta);
      if (sombra) llena(sombra.avance, e.vida / (oferta(e, sombra.id, 1).coste * 0.5));
    }
    for (const { g, b } of marcas) {
      const hay =
        g === grupo
          ? false
          : g === VESTIDOR
            ? novedadRopa
            : g === EDIFICIOS_TAB
              ? Boolean(edificios?.hay())
              : ORDEN_MEJORAS.some((id) => MEJORAS[id].grupo === g && puede(e, id)) || (g === "campo" && Boolean(infoTerrenos.siguiente?.puede));
      b.classList.toggle("arz-hay", hay);
    }
  }

  return {
    actualiza,
    marcaRopa(hay = true) {
      novedadRopa = Boolean(hay) && grupo !== VESTIDOR;
    },
    abre() {
      if (grupo === VESTIDOR) vestidor?.anima();
    },
    pausa() {
      mano.para();
      vestidor?.pausa();
    },
    desmonta() {
      vestidor?.desmonta();
    },
    traduce() {
      firma = "";
      cartas = [];
      host.setAttribute("aria-label", textos().tienda);
      edificios?.traduce();
      vestidor?.traduce();
      actualiza();
    },
  };
}
