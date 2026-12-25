import { TEXTS } from "../config.js";
import { state } from "../state.js";
import { ClipboardService } from "../services/clipboard.service.js";
import { ajustesDeLFG, guardaMensaje, mensajeDeLFG, reliquiasPropias, ultimosMensajes } from "../services/lfg.service.js";
import { claseDe, imagenDe, nombreVisible, preguntaVisible, preguntasDe, respondePregunta, textosPreguntas, tieneRespuesta, tituloPregunta } from "../services/preguntas.service.js";
import { creaEnlazador } from "../services/enlaces.service.js";
import { sugiere } from "../services/sugerencias.service.js";
import { fmtNumero } from "../utils/formato.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { leeSoloH } from "../utils/preguntas/lfg_jerga.js";
import { showToast } from "./ui_components.js";
import { creaNodo } from "./ui_ventana.js";

const HUMOR = { no_existe: "panic", no_encontrado: "panic", palabras: "panic", sin_precio: "panic", muchos: "curious", falta_codigo: "curious", falta_reliquia: "curious", sin_actividad: "curious" };
const MAX_PROPIAS = 20;
const DE_FARMEO = new Set(["donde", "como", "hay", "recursos"]);

const itemPregunta = (q, o) => ({ kind: "pregunta", q, o, label: (q === "lfg" && mensajeDeLFG(o)) || tituloPregunta(q, o), nombre: nombreVisible(o), clase: claseDe(o), img: imagenDe(o) });

export function creaMiniatura(src, reserva = "") {
  const caja = creaNodo("span", "palette-opt-thumb");
  caja.setAttribute("aria-hidden", "true");
  if (!src && !reserva) return caja;
  const img = creaNodo("img", "palette-opt-img");
  img.loading = "lazy";
  img.decoding = "async";
  img.alt = "";
  img.onerror = () => {
    if (reserva && img.getAttribute("src") !== reserva) img.src = reserva;
    else img.remove();
  };
  img.src = src || reserva;
  caja.append(img);
  return caja;
}

export function grupoMontadas(montadas = textosPreguntas().montadas) {
  return { rotulo: textosPreguntas().ejemplos, items: montadas.map((m) => ({ kind: "montada", label: m.rotulo, texto: m.texto })), chips: true };
}

function rotuloDe(r, t) {
  if (r.estado === "nose" && r.motivo !== "sin_objeto") return t.cerca;
  return r.estado === "duda" && r.pregunta && r.objs.length > 1 ? t.duda : t.seccion;
}

function parecidas(r) {
  const cerca = (r.cerca || []).map((o) => ({ q: preguntaVisible("donde", o), o }));
  return cerca.filter(({ q, o }) => tieneRespuesta(q, o)).map(({ q, o }) => itemPregunta(q, o));
}

function gruposDeReliquias(r, t) {
  const ultimos = r.sola ? ultimosMensajes().map((o) => itemPregunta("lfg", o)) : [];
  const propias = reliquiasPropias(r.objs[0], r.era);
  const items = propias.slice(0, MAX_PROPIAS).map((o) => ({ ...itemPregunta("lfg", o), clase: `x${fmtNumero(o.cantidad)}` }));
  const rotulo = propias.length > items.length ? plantilla(t.tusReliquiasDe, { n: items.length, m: fmtNumero(propias.length) }) : t.tusReliquias;
  const grupos = [{ rotulo: t.ultimosMensajes, items: ultimos }];
  if (items.length) grupos.push({ rotulo, items });
  else grupos.push({ aviso: [t.nose.falta_reliquia], items: r.sola ? [] : [itemPregunta("lfg", r.objs[0])] });
  return { pregunta: true, humor: items.length || ultimos.length ? "" : HUMOR.falta_reliquia, grupos };
}

export function gruposDePregunta(motor, texto) {
  const t = textosPreguntas();
  const r = leeSoloH(texto) || motor.entiende(texto);
  if (r.motivo === "falta_reliquia") return gruposDeReliquias(r, t);
  const { preguntas, montadas } = sugiere(motor, texto, r);
  const grupos = montadas.length ? [grupoMontadas(montadas)] : [];
  const items = preguntas.map(({ q, o }) => itemPregunta(q, o));
  const cercanas = { rotulo: t.cerca, items: items.length ? items : parecidas(r) };
  const avisoLfg = r.motivo === "sin_actividad";
  const avisa = r.pregunta && !grupos.length && (!items.length || r.motivo === "falta_codigo" || avisoLfg);
  if (avisa) {
    const aviso = avisoLfg ? [t.nose[r.motivo]] : [t.nose[r.motivo] || t.nose.no_encontrado, t.puedo];
    return { pregunta: true, humor: HUMOR[r.motivo], grupos: [{ aviso, ...(avisoLfg ? { items } : cercanas) }] };
  }
  if (!items.length && !grupos.length) return { pregunta: false, grupos, reserva: cercanas };
  if (items.length) grupos.push({ rotulo: rotuloDe(r, t), items });
  return { pregunta: r.pregunta, humor: r.estado === "duda" && r.pregunta ? "curious" : "", grupos };
}

function chipReliquia(r, alPulsar) {
  const chip = creaNodo("button", `relic-status-tag pregunta-reliquia ${r.key}`, r.n);
  chip.type = "button";
  chip.title = r.text;
  chip.setAttribute("aria-label", `${r.n}, ${r.text}`);
  chip.addEventListener("click", () => alPulsar({ n: r.n, k: "reliquia" }));
  return chip;
}

function pintaFila(f, conImagen, alReliquia, pon) {
  const li = creaNodo("li", conImagen ? "pregunta-fila con-imagen" : "pregunta-fila");
  if (conImagen) li.append(creaMiniatura(f.img));
  li.append(pon(creaNodo("span", "pregunta-fila-nombre"), f.n, { fila: true, familia: f.familia, objeto: f.objeto }));
  if (f.v) li.append(pon(creaNodo("span", "pregunta-fila-valor"), f.v, { fila: true }));
  if (!f.reliquias) return li;
  const caja = creaNodo("span", "pregunta-reliquias");
  caja.append(...f.reliquias.map((r) => chipReliquia(r, alReliquia)));
  if (f.nota) caja.append(creaNodo("small", "pregunta-nota", f.nota));
  li.append(caja);
  return li;
}

function pintaBloque(b, alReliquia, pon) {
  const seccion = creaNodo("section", "pregunta-bloque");
  if (b.titulo) seccion.append(creaNodo("h3", "pregunta-bloque-titulo", b.titulo));
  const lista = creaNodo("ul", "pregunta-filas");
  const conImagen = b.filas.some((f) => f.img);
  lista.append(...b.filas.map((f) => pintaFila(f, conImagen, alReliquia, pon)));
  seccion.append(lista);
  if (b.mas > 0) seccion.append(creaNodo("p", "pregunta-nota", plantilla(textosPreguntas().masSitios, { n: b.mas })));
  return seccion;
}

const ponTexto = (nodo, texto) => {
  nodo.append(texto);
  return nodo;
};

function creaDicho(lineas, pon = ponTexto) {
  const dicho = creaNodo("div", "pregunta-dicho");
  dicho.append(...lineas.map((linea) => pon(creaNodo("p"), linea)));
  return dicho;
}

function botonFicha(clase, texto, alPulsar) {
  const boton = creaNodo("button", clase, texto);
  boton.type = "button";
  boton.addEventListener("click", alPulsar);
  return boton;
}

function copiaMensaje(texto, boton) {
  ClipboardService.copy(texto).then((via) => {
    const t = TEXTS[state.currentLang] || TEXTS.en;
    showToast(via === "queued" ? t.clipboard.queued : t.clipboard.copied);
    if (boton.classList.contains("is-copied")) return;
    const rotulo = boton.textContent;
    boton.textContent = t.btnCopied;
    boton.classList.add("is-copied");
    setTimeout(() => {
      boton.textContent = rotulo;
      boton.classList.remove("is-copied");
    }, 1500);
  }).catch((err) => console.warn("[preguntas]", err));
}

function creaAjustes(lfg, alCambiar) {
  const caja = creaNodo("div", "pregunta-ajustes");
  let ajustes = ajustesDeLFG(lfg);
  const grupos = ajustes.map(({ rotulo, opciones }, i) => {
    const grupo = creaNodo("div", "pregunta-ajuste");
    grupo.setAttribute("role", "group");
    grupo.setAttribute("aria-label", rotulo);
    const botones = opciones.map(({ texto, etiqueta }, j) => {
      const boton = botonFicha("pregunta-boton", texto, () => {
        const { cambio } = ajustes[i].opciones[j];
        ajustes = ajustesDeLFG(cambio);
        marca();
        alCambiar(cambio);
      });
      boton.setAttribute("aria-label", etiqueta);
      return boton;
    });
    grupo.append(creaNodo("span", "pregunta-ajuste-rotulo", rotulo), ...botones);
    caja.append(grupo);
    return { grupo, botones };
  });
  function marca() {
    grupos.forEach(({ grupo, botones }, i) => {
      grupo.classList.toggle("hidden", Boolean(ajustes[i].oculto));
      botones.forEach((boton, j) => boton.setAttribute("aria-pressed", String(ajustes[i].opciones[j].activa)));
    });
  }
  marca();
  return caja;
}

function ponConEnlaces(nodo, trozos, abre) {
  nodo.append(...trozos.map((x) => {
    if (typeof x === "string") return x;
    const boton = botonFicha("pregunta-enlace", x.texto, () => abre(x.q, x.o));
    boton.title = tituloPregunta(x.q, x.o);
    return boton;
  }));
  return nodo;
}

export function creaFicha({ alVolver, alAbrir, voidy }) {
  const nodo = creaNodo("div", "pregunta-ficha hidden");
  nodo.tabIndex = -1;
  let pila = [];

  const cabecera = (titulo, o, estado) => {
    const cab = creaNodo("div", "pregunta-cabecera");
    const imagen = imagenDe(o);
    const h = creaNodo("h2", "pregunta-titulo", titulo);
    h.tabIndex = -1;
    cab.append(botonFicha("pregunta-boton", textosPreguntas().volver, () => vuelve()), ...(imagen ? [creaMiniatura(imagen)] : []), h);
    if (estado) cab.append(creaNodo("span", `relic-status-tag pregunta-estado ${estado.key}`, estado.text));
    return cab;
  };

  const enfoca = () => nodo.querySelector(".pregunta-titulo")?.focus({ preventScroll: true });

  function pie(q, o, destino, botonCopiar) {
    const t = textosPreguntas();
    const caja = creaNodo("div", "pregunta-pie");
    if (botonCopiar) caja.append(botonCopiar);
    if (destino) {
      const clase = botonCopiar ? "pregunta-boton" : "pregunta-boton is-principal";
      caja.append(botonFicha(clase, plantilla(t.abrir, { n: t.destinos[destino.tab] }), () => alAbrir(destino)));
    }
    for (const otra of preguntasDe(o).filter((x) => x !== q)) {
      caja.append(botonFicha("pregunta-boton", tituloPregunta(otra, o), () => abre(otra, o)));
    }
    return caja;
  }

  function piezasDeMensaje(actual, r) {
    if (!r.copiar) return null;
    const mensaje = creaNodo("div", "pregunta-dicho pregunta-mensaje", r.copiar);
    mensaje.setAttribute("aria-live", "polite");
    const boton = botonFicha("pregunta-boton is-principal", (TEXTS[state.currentLang] || TEXTS.en).btnCopy, () => {
      copiaMensaje(mensaje.textContent, boton);
      guardaMensaje(actual.o.lfg);
    });
    const ajustes = creaAjustes(actual.o.lfg, (lfg) => {
      actual.o = { ...actual.o, lfg };
      r.destino.lfg = lfg;
      mensaje.textContent = mensajeDeLFG(actual.o);
    });
    return { mensaje, ajustes, boton };
  }

  async function pinta(copia = false) {
    const actual = pila.at(-1);
    const { q, o } = actual;
    const t = textosPreguntas();
    nodo.classList.remove("hidden");
    nodo.replaceChildren(cabecera(tituloPregunta(q, o), o), creaDicho([t.cargando]));
    nodo.scrollTop = 0;
    enfoca();
    voidy.anima("work", Infinity);
    let r = null;
    try {
      r = await respondePregunta(q, o);
    } catch (error) {
      console.warn("[preguntas]", error);
    }
    if (pila.at(-1) !== actual) return;
    const conservaFoco = nodo.contains(document.activeElement);
    let botonCopiar = null;
    if (!r) {
      nodo.replaceChildren(cabecera(tituloPregunta(q, o), o), creaDicho([t.sinDatos]));
      voidy.anima("panic", 2);
    } else {
      const alReliquia = (reliquia) => abre("donde", reliquia);
      const enlaza = creaEnlazador(q, o);
      const pon = (padre, texto, opciones) => ponConEnlaces(padre, enlaza(texto, opciones), abre);
      const lfg = piezasDeMensaje(actual, r);
      botonCopiar = lfg?.boton;
      const dicho = lfg
        ? [lfg.mensaje, lfg.ajustes]
        : r.lineas.length ? [creaDicho(r.lineas, pon)] : [];
      nodo.replaceChildren(
        cabecera(r.titulo, o, r.estado),
        ...dicho,
        ...r.bloques.map((b) => pintaBloque(b, alReliquia, pon)),
        ...(r.nota ? [pon(creaNodo("p", "pregunta-nota"), r.nota)] : []),
        pie(q, o, r.destino, botonCopiar),
      );
      if (r.sinDato) voidy.anima("panic", 2);
      else voidy.anima(DE_FARMEO.has(q) ? "farmeo" : "point", 3);
    }
    if (copia && botonCopiar) {
      botonCopiar.focus({ preventScroll: true });
      botonCopiar.click();
    } else if (conservaFoco) enfoca();
  }

  function abre(q, o, copia = false) {
    pila.push({ q, o });
    pinta(copia);
  }

  function vuelve() {
    pila.pop();
    if (pila.length) {
      pinta();
      return;
    }
    cierra();
    alVolver();
  }

  function cierra() {
    pila = [];
    nodo.classList.add("hidden");
    nodo.replaceChildren();
    voidy.quieto();
  }

  function repinta() {
    if (!pila.length) return;
    pila.push({ ...pila.pop() });
    pinta();
  }

  return { nodo, abre, vuelve, cierra, repinta, abierta: () => pila.length > 0 };
}
