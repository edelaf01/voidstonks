import { seEstaMirando } from "../utils/shell.js";
import {
  INTENTOS,
  LADO,
  PIES,
  TIEMPOS,
  bloqueVisible,
  bloquesAProbar,
  cercaDe,
  eligeActo,
  entre,
  enUso,
  estaPisando,
  lejania,
  mueveBloque,
  pesoDelCuerpo,
  planTravesura,
  sePuedeMover,
  sePuedeTocar,
  seQuedaAtras,
  sueloDe,
} from "../utils/voidy_paseo.js";
import { ANIMACIONES } from "../utils/voidy_festivos.js";
import { creaNodo } from "./ui_ventana.js";
import { creaActor, menosMovimiento } from "./ui_voidy.js";

const MIRADAS = 6;
const TIRONES = 4;
const HOLGURA = 2;
const MARGEN_BORDE = 8;
const CICLO_PASO = (ANIMACIONES.walk.cuadros / ANIMACIONES.walk.fps) * 1000;

export function creaVivo({ selector, panel, barras, distraido, alTocar, travesuras = false, desde = 0 }) {
  const actor = creaActor(LADO);
  const caja = actor.nodo;
  const toque = creaNodo("button", "voidy-toque");
  toque.type = "button";
  caja.classList.add("voidy-paseo");
  caja.append(toque);
  document.body.append(caja);

  const oyentes = new AbortController();
  let turno = 0;
  let fijo = false;
  let sitio = null;
  let antes = null;
  let prestado = false;
  let enMarcha = false;
  let dormido = false;
  let travesura = null;
  let ultimoMovido = null;
  let puntero = null;
  let destino = null;
  let recorrido = 0;
  let ultimoScroll = 0;
  let relojRevisa = 0;
  let relojToque = 0;
  let probados = new WeakSet();
  let ocultaDesde = 0;
  let ultimaActividad = performance.now();
  let sueno = entre(TIEMPOS.dormir);
  let proxima = performance.now() + entre(TIEMPOS.travesura);

  const alturas = new WeakMap();
  const vigilaTamano = new ResizeObserver(() => revisa());
  const vigilaRepintado = new MutationObserver(() => {
    suelta();
    revisa();
  });

  const puede = () => seEstaMirando() && !distraido();
  const ancho = () => document.documentElement.clientWidth;
  const debajo = (x, y) => document.elementsFromPoint(x, y).find((el) => !caja.contains(el));
  const techo = () => Math.max(0, document.querySelector(".site-header")?.getBoundingClientRect().bottom || 0) + LADO;

  const base = () => sueloDe(barras);

  const pantalla = () => ({ techo: techo(), suelo: base() - LADO });

  function visible(bloque) {
    const { techo: arriba, suelo } = pantalla();
    return bloqueVisible(bloque, arriba, suelo);
  }

  function origen() {
    if (fijo) return { x: 0, y: 0 };
    const { left, top } = document.body.getBoundingClientRect();
    return { x: left, y: top };
  }

  function local({ x, y }) {
    const o = origen();
    return { x: x - o.x, y: y - o.y };
  }

  function vista() {
    const { x, y } = actor.donde();
    const o = origen();
    return { x: x + o.x, y: y + o.y };
  }

  const aLaVista = ({ x, y }) => y > -LADO && y < innerHeight && x > -LADO && x < ancho();

  function fija(si) {
    if (si === fijo) return;
    const v = vista();
    fijo = si;
    caja.classList.toggle("is-fijo", si);
    actor.ponEn(local(v));
  }

  const ponTocable = (si) => caja.classList.toggle("is-tocable", si);

  function toca() {
    if (!enMarcha) ponTocable(Boolean(sitio) && sePuedeTocar(vista(), debajo));
  }

  function bloques() {
    const lista = selector();
    if (!lista) return [];
    const { techo: arriba, suelo } = pantalla();
    return [...document.querySelectorAll(lista)].map((bloque) => ({ bloque, rect: bloqueVisible(bloque, arriba, suelo) })).filter((b) => b.rect);
  }

  function huecoEntre(min, max, y, preferida) {
    const inicio = Math.max(0, min);
    const tope = Math.min(max, ancho() - LADO);
    if (tope < inicio) return null;
    const equis = Array.from({ length: MIRADAS }, () => entre([inicio, tope]));
    if (preferida !== undefined) equis.unshift(Math.min(tope, Math.max(inicio, preferida)));
    let mejor = null;
    for (const x of equis.map(Math.round)) {
      const peso = pesoDelCuerpo({ x, y }, debajo);
      if (!mejor || peso < mejor.peso) mejor = { x, y, peso };
      if (!peso) break;
    }
    return mejor.peso < 2 ? mejor : null;
  }

  function huecoEnBloque(bloque, rect, x) {
    const hueco = huecoEntre(rect.left, rect.right - LADO, Math.round(rect.top - LADO + PIES), x);
    return hueco && estaPisando(bloque, hueco, debajo) ? { ...hueco, bloque } : null;
  }

  const huecoEnSuelo = (x) => huecoEntre(MARGEN_BORDE, ancho() - LADO - MARGEN_BORDE, Math.round(base() - LADO + PIES), x);

  function bloqueCercano(v) {
    const donde = { ...pantalla(), rumbo: Math.sign(recorrido) };
    const lejos = ({ rect }) => lejania(rect, v, donde);
    for (const { bloque, rect } of bloquesAProbar(bloques(), lejos, probados)) {
      probados.add(bloque);
      const hueco = huecoEnBloque(bloque, rect, v.x);
      if (hueco) return hueco;
    }
    return null;
  }

  function prefiereOtro() {
    if (sitio.aposta && !recorrido) return false;
    if (sitio.bloque && !seQuedaAtras(sitio.bloque.getBoundingClientRect(), recorrido, pantalla())) return false;
    probados = new WeakSet();
    const meta = bloqueCercano(vista());
    return Boolean(meta) && meta.bloque !== sitio.bloque;
  }

  function otroSitio() {
    const lista = bloques().filter((b) => b.bloque !== sitio.bloque);
    let intentos = 0;
    while (lista.length && Math.random() > 0.15) {
      if (intentos++ === INTENTOS) return null;
      const [{ bloque, rect }] = lista.splice(Math.floor(Math.random() * lista.length), 1);
      const hueco = huecoEnBloque(bloque, rect);
      if (hueco) return hueco;
    }
    const suelo = sitio.bloque && huecoEnSuelo();
    return suelo ? { ...suelo, aposta: true } : null;
  }

  function sitioDeAntes() {
    if (!antes) return null;
    const { bloque, x } = antes;
    antes = null;
    if (!bloque) return huecoEnSuelo(x);
    const rect = visible(bloque);
    return rect && huecoEnBloque(bloque, rect, rect.left + x);
  }

  function sitioValido() {
    if (!sitio) return false;
    const { x, y } = vista();
    const rect = sitio.bloque ? visible(sitio.bloque) : { top: base(), left: 0, right: ancho() };
    if (!rect || Math.abs(rect.top - LADO + PIES - y) > HOLGURA) return false;
    if (x < rect.left - HOLGURA || x > rect.right - LADO + HOLGURA) return false;
    if (sitio.bloque && !estaPisando(sitio.bloque, { x, y }, debajo)) return false;
    return enMarcha || sePuedeTocar({ x, y }, debajo);
  }

  async function va({ bloque = null, x, y, aposta = false }) {
    const salida = performance.now();
    sitio = null;
    destino = { bloque };
    ponTocable(false);
    vigilaTamano.disconnect();
    fija(!bloque);
    const v = vista();
    if (menosMovimiento()) actor.ponEn(local({ x, y }));
    else if (!(await actor.salta(local({ x, y }), y > v.y && Math.abs(x - v.x) < LADO / 2))) return false;
    sitio = { bloque, aposta };
    destino = null;
    if (ultimoScroll > salida) revisa();
    for (const el of [bloque, panel()]) if (el) vigilaTamano.observe(el);
    toca();
    return true;
  }

  async function recoloca() {
    const v = vista();
    probados = new WeakSet();
    const meta = sitioDeAntes() || bloqueCercano(v) || huecoEnSuelo(v.x);
    recorrido = 0;
    if (meta) {
      if (!aLaVista(v)) actor.ponEn(local({ x: meta.x, y: v.y < innerHeight / 2 ? -LADO : innerHeight }));
      return va(meta);
    }
    sitio = null;
    ponTocable(false);
    if (!aLaVista(v)) return false;
    fija(true);
    const fuera = { x: v.x, y: innerHeight + LADO };
    if (menosMovimiento()) actor.ponEn(fuera);
    else await actor.salta(fuera, true, false);
    return false;
  }

  async function pasea() {
    const v = vista();
    const hueco = sitio.bloque ? huecoEnBloque(sitio.bloque, sitio.bloque.getBoundingClientRect()) : huecoEnSuelo();
    const dx = hueco ? hueco.x - v.x : 0;
    if (Math.abs(dx) < LADO / 2) return actor.gesto("idle");
    const mio = turno;
    let libre = true;
    for (let d = 0; d < Math.abs(dx); d += LADO / 2) libre &&= sePuedeTocar({ x: v.x + Math.sign(dx) * d, y: v.y }, debajo);
    enMarcha = true;
    ponTocable(libre);
    const llega = await actor.camina(actor.donde().x + dx);
    if (mio !== turno) return false;
    enMarcha = false;
    toca();
    return llega;
  }

  const actos = {
    pasea,
    salta() {
      const meta = otroSitio();
      return meta ? va(meta) : actor.gesto("curious");
    },
    reposa: actor.reposa,
    mira: () => actor.gesto("curious", 2),
    sienta: actor.sienta,
    sombreros: () => actor.gesto("tf2_hats", 3),
    duerme() {
      dormido = true;
      return actor.duerme();
    },
  };

  async function vive(mio) {
    let anterior = "";
    if (menosMovimiento()) actor.quieto();
    while (mio === turno) {
      await actor.espera(puede() && !menosMovimiento() ? entre(TIEMPOS.pausa) : TIEMPOS.parado);
      if (mio !== turno) return;
      if (relojRevisa || (sitio && !puede())) continue;
      if (!sitioValido()) {
        await recoloca();
        continue;
      }
      toca();
      const arriba = !sitio.bloque && !sitio.aposta && bloqueCercano(vista());
      if (arriba) {
        await va(arriba);
        continue;
      }
      if (menosMovimiento()) continue;
      if (travesuras && !travesura && performance.now() >= proxima) {
        proxima = performance.now() + TIEMPOS.reintento;
        await haceTravesura();
        continue;
      }
      const posibles = ["pasea", "salta", "reposa", "mira", "sombreros"];
      if (sitio.bloque) posibles.push("sienta");
      anterior = eligeActo({ actos: posibles, anterior, inactivo: performance.now() - ultimaActividad, sueno });
      await actos[anterior]();
    }
  }

  function para() {
    turno += 1;
    destino = null;
    enMarcha = false;
    if (dormido) sueno = entre(TIEMPOS.dormir);
    dormido = false;
    actor.corta();
    actor.quieto();
    if (!travesura?.congelada) devuelve(TIEMPOS.vueltaRapida);
  }

  async function haz(tarea) {
    if (prestado || document.hidden) return;
    para();
    const mio = turno;
    await tarea?.();
    if (mio === turno && !sitio) await recoloca();
    if (mio === turno) vive(mio);
  }

  function revisa(espera = TIEMPOS.revisa) {
    relojRevisa ||= setTimeout(() => {
      relojRevisa = 0;
      if (prestado || document.hidden || (destino && (!destino.bloque || visible(destino.bloque)))) return;
      if (sitio && (!puede() || (sitioValido() && !prefiereOtro()))) {
        toca();
        return;
      }
      sitio = null;
      haz();
    }, espera);
  }

  function limitesDe(bloque) {
    const limites = { left: 0, right: ancho() };
    for (let el = bloque.parentElement; el && el !== document.body; el = el.parentElement) {
      if (getComputedStyle(el).overflowX === "visible") continue;
      const r = el.getBoundingClientRect();
      limites.left = Math.max(limites.left, r.left);
      limites.right = Math.min(limites.right, r.left + el.clientLeft + el.clientWidth);
    }
    return limites;
  }

  const ocupado = (bloque, rect) => enUso({ bloque, rect, puntero, foco: document.activeElement, ultimaActividad, ahora: performance.now() });

  const seDeja = (bloque, rect) => rect.bottom <= base() && !ocupado(bloque, rect) && sePuedeMover(bloque, getComputedStyle(bloque), innerHeight);

  function planea() {
    const lista = bloques().filter((b) => b.bloque !== ultimoMovido);
    while (lista.length) {
      const [{ bloque, rect }] = lista.splice(Math.floor(Math.random() * lista.length), 1);
      const plan = seDeja(bloque, rect) && planTravesura(rect, limitesDe(bloque));
      if (!plan) continue;
      const aLaIzquierda = plan.tipo === "empuja" ? plan.dx > 0 : plan.dx < 0 || plan.grados < 0;
      const meta = { bloque, x: Math.round(aLaIzquierda ? rect.left : rect.right - LADO), y: Math.round(rect.top - LADO + PIES) };
      if (sePuedeTocar(meta, debajo)) return { bloque, plan, meta };
    }
    return null;
  }

  async function haceTravesura() {
    const { bloque, plan, meta } = planea() || {};
    if (!bloque || !(await va(meta)) || !(await actor.gesto("curious"))) return;
    const rect = visible(bloque);
    if (!rect || !puede() || !seDeja(bloque, rect)) return;
    const duracion = CICLO_PASO * TIRONES;
    const { x, y } = actor.donde();
    ultimoMovido = bloque;
    proxima = performance.now() + entre(TIEMPOS.travesura);
    travesura = { bloque, rect, mov: mueveBloque(bloque, plan, TIRONES, duracion), congelada: false, volviendo: false };
    for (const el of [bloque, bloque.parentElement]) if (el) vigilaRepintado.observe(el, { childList: true });
    actor.mira(plan.tipo === "arrastra" ? -plan.dx : plan.dx || plan.grados);
    actor.anima(plan.dx ? "walk" : "point", Infinity);
    const pasos = Array.from({ length: TIRONES + 1 }, (_, i) => ({ x: x + (plan.dx * i) / TIRONES, y }));
    if (!(await actor.recorre(pasos, duracion, "ease-out"))) return;
    if (!(await actor.gesto("curious", 2)) || !(await actor.espera(entre(TIEMPOS.descolocado)))) return;
    devuelve(TIEMPOS.vuelta);
    if (!plan.dx) return;
    actor.mira(-plan.dx);
    actor.anima("walk", Infinity);
    if (await actor.recorre([pasos.at(-1), pasos[0]], TIEMPOS.vuelta)) actor.quieto();
  }

  function devuelve(ms) {
    clearTimeout(relojToque);
    if (!travesura || travesura.volviendo) return;
    travesura.volviendo = true;
    travesura.congelada = false;
    travesura.mov.vuelve(ms, () => {
      vigilaRepintado.disconnect();
      travesura = null;
    });
  }

  function suelta() {
    clearTimeout(relojToque);
    if (!travesura) return;
    vigilaRepintado.disconnect();
    travesura.mov.suelta();
    travesura = null;
  }

  function hayActividad() {
    ultimaActividad = performance.now();
    if (dormido) haz(() => actor.gesto("curious"));
  }

  function alMover(e) {
    puntero = { x: e.clientX, y: e.clientY };
    hayActividad();
    if (travesura && !travesura.congelada && !travesura.volviendo && cercaDe(puntero, travesura.rect)) haz();
  }

  function alPulsar(e) {
    if (!caja.contains(e.target)) caja.classList.add("is-traspasa");
    if (!travesura?.bloque.contains(e.target)) {
      alMover(e);
      return;
    }
    puntero = { x: e.clientX, y: e.clientY };
    ultimaActividad = performance.now();
    clearTimeout(relojToque);
    travesura.congelada = true;
    travesura.volviendo = false;
    travesura.mov.congela();
    haz();
  }

  function alSoltar(e) {
    caja.classList.remove("is-traspasa");
    if (e.pointerType !== "mouse") puntero = null;
    if (!travesura?.congelada) return;
    clearTimeout(relojToque);
    relojToque = setTimeout(() => devuelve(TIEMPOS.vueltaRapida), TIEMPOS.vueltaRapida);
  }

  function alEnfocar(e) {
    if (travesura && !travesura.congelada && travesura.bloque.contains(e.target)) haz();
  }

  const alturaDe = (el) => (el === document ? -document.body.getBoundingClientRect().top : el.scrollTop);

  function mideScroll(el) {
    const altura = alturaDe(el);
    const paso = altura - (alturas.get(el) ?? altura);
    const ahora = performance.now();
    if (ahora - ultimoScroll > TIEMPOS.scroll || paso * recorrido < 0) recorrido = 0;
    alturas.set(el, altura);
    recorrido += paso;
    ultimoScroll = ahora;
  }

  function sigueAlBloque(el) {
    if (el === document || !sitio?.bloque || enMarcha || travesura || !el.contains(sitio.bloque)) return;
    actor.ponEn(local({ x: vista().x, y: sitio.bloque.getBoundingClientRect().top - LADO + PIES }));
  }

  function alDesplazar(e) {
    if (prestado || caja.contains(e.target)) return;
    mideScroll(e.target);
    ponTocable(false);
    hayActividad();
    devuelve(TIEMPOS.vueltaRapida);
    sigueAlBloque(e.target);
    revisa();
  }

  function alCambiarPestana() {
    proxima = Math.max(proxima, performance.now() + TIEMPOS.trasPestana);
    suelta();
    ponTocable(false);
    clearTimeout(relojRevisa);
    relojRevisa = 0;
    revisa(TIEMPOS.trasCambio);
  }

  async function despierta() {
    if (!sitio) return;
    if ((await actor.gesto("sleep")) && (await actor.gesto("curious"))) await actor.gesto("wave", 2);
  }

  function alCambiarVisibilidad() {
    if (document.hidden) {
      ocultaDesde = performance.now();
      suelta();
      para();
      return;
    }
    ultimaActividad = performance.now();
    haz(ultimaActividad - ocultaDesde > TIEMPOS.ausencia ? despierta : null);
  }

  function senala(bloque) {
    const rect = visible(bloque);
    if (!rect) return false;
    const meta = huecoEnBloque(bloque, rect);
    if (meta) {
      haz(async () => {
        if (!(await va(meta))) return;
        actor.mira(rect.left + rect.width / 2 - meta.x - LADO / 2);
        await actor.gesto("point", 3);
      });
    }
    return true;
  }

  const saluda = () => haz(async () => {
    if (sitio || (await recoloca())) await actor.gesto("wave", 2);
  });

  function presta() {
    const v = vista();
    if (sitio) antes = { bloque: sitio.bloque, x: v.x - (sitio.bloque?.getBoundingClientRect().left || 0) };
    para();
    prestado = true;
    caja.classList.add("is-prestado");
    return aLaVista(v) ? v : null;
  }

  function vuelve(pos, conSaludo) {
    prestado = false;
    sitio = null;
    ultimaActividad = performance.now();
    fija(true);
    actor.ponEn(pos);
    caja.classList.remove("is-prestado");
    if (conSaludo) saluda();
    else haz();
  }

  const escucha = (donde, evento, fn, capture = false) => donde.addEventListener(evento, fn, { signal: oyentes.signal, passive: true, capture });
  escucha(document, "pointermove", alMover);
  escucha(document, "pointerdown", alPulsar, true);
  escucha(document, "pointerup", alSoltar, true);
  escucha(document, "pointercancel", alSoltar, true);
  escucha(document, "keydown", hayActividad, true);
  escucha(document, "focusin", alEnfocar);
  escucha(document, "scroll", alDesplazar, true);
  escucha(document, "visibilitychange", alCambiarVisibilidad);
  escucha(document, "vs:tab", alCambiarPestana);
  escucha(globalThis, "resize", () => revisa());
  escucha(globalThis.matchMedia("(prefers-reduced-motion: reduce)"), "change", () => haz());
  escucha(toque, "pointerenter", toca);
  toque.addEventListener("mousedown", (e) => e.preventDefault());
  toque.addEventListener("click", alTocar);
  alturas.set(document, alturaDe(document));
  actor.ponEn({ x: desde, y: -LADO * 2 });

  return {
    caja,
    toque,
    senala,
    saluda,
    refresca: actor.refresca,
    luceSombreros: () => haz(() => actor.gesto("tf2_hats", 3)),
    presta,
    vuelve,
    empieza: () => haz(async () => {
      if (await actor.espera(TIEMPOS.asiento)) await recoloca();
    }),
    apaga() {
      oyentes.abort();
      suelta();
      turno += 1;
      actor.apaga();
      clearTimeout(relojRevisa);
      vigilaTamano.disconnect();
      caja.remove();
    },
  };
}
