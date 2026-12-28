import { leeFiestaVoidy, leeRopaVoidy } from "../services/voidy_ropa.service.js";
import { subscribe } from "../store/state.store.js";
import { ANIMACIONES, disfrazDe, ropaDe } from "../utils/voidy_festivos.js";
import { PIES, TIEMPOS, eligeActo, entre, puntoEn, trayecto } from "../utils/voidy_paseo.js";
import { ALTO_CABEZA, ANCLAS_APP, CORTE_TORRE, HUECOS_ROPA, PIEZAS_ROPA, anclaDe } from "../utils/voidy_ropa.js";
import { creaNodo } from "./ui_ventana.js";

const RUTA_ROPA = new URL("../../assets/voidy_ropa/", import.meta.url).href;

const VELOCIDAD = 90;
const AGACHADO = 120;
const MARGEN = 8;
const PROBABILIDAD_PAJA = 0.08;

export const relevo = { presta: null, devuelve: null, saluda: false };

const paja = { puesta: false, hasta: 0 };

function sorteaPaja() {
  const ahora = performance.now();
  if (paja.puesta && ahora < paja.hasta) return;
  paja.puesta = Math.random() < PROBABILIDAD_PAJA;
  paja.hasta = ahora + entre(TIEMPOS.paja);
}

export const menosMovimiento = () => Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

export function resalta(bloque) {
  const color = getComputedStyle(document.body).getPropertyValue("--active-theme-color").trim() || "currentColor";
  bloque.animate(
    [{ outline: "2px solid transparent" }, { outline: `2px solid ${color}`, offset: 0.2 }, { outline: `2px solid ${color}`, offset: 0.7 }, { outline: "2px solid transparent" }],
    { duration: 1800 },
  );
}

const duracion = (nombre, veces = 1) => (ANIMACIONES[nombre].cuadros / ANIMACIONES[nombre].fps) * 1000 * veces;

function viste(papel, idioma = document.documentElement.lang) {
  const conPaja = paja.puesta && !Object.values(leeRopaVoidy()).some(Boolean);
  if (leeFiestaVoidy()) return ropaDe(papel, disfrazDe(new Date(), idioma, conPaja));
  return ropaDe(papel, conPaja ? "arroz" : "");
}

export function creaActor(lado, { arrozal = false, sinFiesta = false } = {}) {
  const nodo = creaNodo("span", "voidy-actor");
  const dibujo = creaNodo("span", "voidy");
  const capas = Object.fromEntries(HUECOS_ROPA.map((hueco) => [hueco, creaNodo("span", `voidy-pieza is-${hueco}`)]));
  nodo.style.setProperty("--voidy-lado", `${lado}px`);
  const torre = creaNodo("span", "voidy voidy-torre");
  nodo.append(dibujo, ...Object.values(capas), torre);
  const papelDe = (papel, idioma) => (sinFiesta ? (ANIMACIONES[papel] ? papel : "idle") : viste(papel, idioma));
  let pos = { x: 0, y: 0 };
  let relojDibujo = 0;
  let pendiente = null;
  let viaje = null;
  let enAire = false;
  let puesto = "";
  let cabeza = null;

  function aplicaRopa() {
    const ropa = leeRopaVoidy({ arrozal });
    cabeza = ropa.cabeza;
    for (const hueco of HUECOS_ROPA) {
      const pieza = PIEZAS_ROPA[ropa[hueco]];
      const capa = capas[hueco];
      capa.hidden = !pieza;
      if (!pieza) {
        capa.style.backgroundImage = "";
        continue;
      }
      capa.style.backgroundImage = `url("${RUTA_ROPA}${pieza.archivo}")`;
      capa.classList.toggle("is-quieta", !pieza.fps);
      capa.style.setProperty("--pieza-ciclo", pieza.fps ? `${pieza.fotogramas / pieza.fps}s` : "0s");
    }
  }

  function pinta(nombre, cuadro) {
    puesto = nombre;
    const { fila } = ANIMACIONES[nombre];
    const ancla = anclaDe(ANCLAS_APP, fila, cuadro);
    nodo.classList.toggle("is-sentado", nombre.endsWith("sit"));
    nodo.classList.toggle("sin-ropa", !ancla);
    if (ancla) {
      nodo.style.setProperty("--pieza-x", ancla[0]);
      nodo.style.setProperty("--pieza-y", ancla[1]);
    }
    const conTorre = nombre === "tf2_hats" && cabeza in ALTO_CABEZA;
    nodo.classList.toggle("con-torre", conTorre);
    if (conTorre) {
      nodo.style.setProperty("--torre-corte", CORTE_TORRE[cuadro]);
      nodo.style.setProperty("--torre-y", ALTO_CABEZA[cabeza] + ancla[1] + 1 - CORTE_TORRE[cuadro]);
    }
    dibujo.style.backgroundPosition = `${-cuadro * lado}px ${-fila * lado}px`;
    torre.style.backgroundPosition = dibujo.style.backgroundPosition;
  }

  function quieto(papel = menosMovimiento() ? "reposo" : "idle", cuadro = 0, idioma = undefined) {
    clearTimeout(relojDibujo);
    pinta(papelDe(papel, idioma), cuadro);
  }

  function refresca(idioma) {
    if (puesto === "semanasanta" || puesto.endsWith("idle")) quieto(undefined, 0, idioma);
  }

  function anima(papel, veces = 1, { desde = 0, ms = 0, luego = "" } = {}) {
    const nombre = papelDe(papel);
    quieto(nombre, desde);
    if (menosMovimiento()) return;
    const { cuadros, fps, posa } = ANIMACIONES[nombre];
    const total = cuadros * veces;
    const cada = ms ? ms / (total - desde) : 1000 / fps;
    let cuadro = desde;
    let siguiente = performance.now() + cada;
    const sigue = () => {
      cuadro += 1;
      if (cuadro < total) {
        pinta(nombre, cuadro % cuadros);
        const ahora = performance.now();
        siguiente = ahora - siguiente > cada * 2 ? ahora + cada : siguiente + cada;
        relojDibujo = setTimeout(sigue, Math.max(0, siguiente - ahora));
      } else if (luego) anima(luego, Infinity);
      else quieto(posa ? nombre : undefined);
    };
    relojDibujo = setTimeout(sigue, cada);
  }

  function ponEn(p) {
    pos = { x: p.x, y: p.y };
    nodo.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
  }

  const donde = () => (viaje ? puntoEn(viaje.puntos, (performance.now() - viaje.desde) / viaje.ms) : pos);

  function resuelve(completo) {
    const { reloj, hecho } = pendiente || {};
    clearTimeout(reloj);
    pendiente = null;
    hecho?.(completo);
  }

  function corta() {
    const aqui = donde();
    viaje?.anim.cancel();
    viaje = null;
    ponEn(aqui);
    resuelve(false);
  }

  function espera(ms) {
    resuelve(false);
    return new Promise((hecho) => {
      pendiente = { hecho, reloj: setTimeout(() => resuelve(true), ms) };
    });
  }

  async function recorre(puntos, ms, easing = "linear") {
    corta();
    const fotogramas = puntos.map(({ x, y }) => ({ transform: `translate(${x}px, ${y}px)`, easing }));
    ponEn(puntos.at(-1));
    viaje = { puntos, ms, desde: performance.now(), anim: nodo.animate(fotogramas, { duration: ms, fill: "forwards" }) };
    const completo = await espera(ms);
    if (!completo) return false;
    viaje.anim.cancel();
    viaje = null;
    return true;
  }

  const mira = (dx) => {
    if (dx) nodo.classList.toggle("is-izquierda", dx < 0);
  };

  async function camina(x) {
    const { y } = pos;
    mira(x - pos.x);
    sorteaPaja();
    anima("walk", Infinity);
    if (!(await recorre([{ ...pos }, { x, y }], (Math.abs(x - pos.x) / VELOCIDAD) * 1000 || 1))) return false;
    quieto();
    return true;
  }

  async function salta(hasta, cae = false, aterriza = true) {
    mira(hasta.x - pos.x);
    if (!cae && !enAire) {
      quieto("jump");
      if (!(await espera(AGACHADO))) return false;
    }
    const vuelo = trayecto(pos, hasta, cae);
    if (cae) anima("fall", Infinity);
    else anima("jump", 1, { desde: 1, ms: vuelo.sube * 1.4, luego: "fall" });
    enAire = true;
    if (!(await recorre(vuelo.puntos, vuelo.ms))) return false;
    enAire = false;
    return !aterriza || gesto("land");
  }

  function gesto(papel, veces = 1) {
    const nombre = papelDe(papel);
    anima(nombre, veces);
    return espera(duracion(nombre, veces));
  }

  const reposa = () => gesto("reposo", 2);

  async function sienta() {
    let queda = entre(TIEMPOS.sentado);
    while (queda > 0) {
      const pausa = entre(TIEMPOS.pausa);
      if (!(await gesto("sit")) || !(await espera(pausa))) return false;
      queda -= pausa + duracion("sit");
    }
    quieto();
    return true;
  }

  async function duerme() {
    while ((await gesto("sleep")) && (await espera(entre(TIEMPOS.siesta))));
    return false;
  }

  const olvidaRopa = subscribe("voidyRopa", aplicaRopa);
  const olvidaFiesta = sinFiesta ? null : subscribe("voidyFiesta", () => refresca());

  function apaga() {
    clearTimeout(relojDibujo);
    corta();
    olvidaRopa();
    olvidaFiesta?.();
  }

  aplicaRopa();
  quieto();
  return { nodo, anima, quieto, refresca, ponEn, donde, corta, espera, recorre, mira, camina, salta, gesto, reposa, sienta, duerme, apaga };
}

export function creaVoidy(lado) {
  const casa = creaNodo("span", "voidy-casa");
  const actor = creaActor(lado);
  casa.setAttribute("aria-hidden", "true");
  casa.style.setProperty("--voidy-lado", `${lado}px`);
  actor.nodo.setAttribute("aria-hidden", "true");
  let dentro = false;
  let volando = false;
  let enBorde = false;
  let humor = null;
  let dormido = false;
  let turno = 0;
  let sueno = 0;
  let ultimaActividad = 0;
  let ultimoTecleo = 0;
  let sombreros = false;
  let velo = null;
  const alturas = new WeakMap();

  function sitios() {
    const hueco = casa.getBoundingClientRect();
    const caja = casa.closest(".palette").getBoundingClientRect();
    return { hueco: { x: hueco.left, y: hueco.top }, borde: { y: caja.top - lado + PIES, min: caja.left + MARGEN, max: caja.right - lado - MARGEN } };
  }

  function enSuSitio() {
    const { hueco, borde } = sitios();
    const { x, y } = actor.donde();
    return enBorde ? Math.abs(y - borde.y) <= PIES : Math.hypot(x - hueco.x, y - hueco.y) <= PIES;
  }

  function para() {
    turno += 1;
    volando = false;
    dormido = false;
    actor.corta();
  }

  async function vuela(hasta, cae) {
    volando = true;
    const llega = await actor.salta(hasta, cae);
    if (llega) volando = false;
    return llega;
  }

  async function cambiaDeSitio() {
    const { hueco, borde } = sitios();
    const meta = enBorde ? hueco : { x: entre([borde.min, Math.min(borde.max, borde.min + lado * 4)]), y: borde.y };
    if (!(await vuela(meta, false))) return false;
    enBorde = !enBorde;
    return true;
  }

  async function luceSombreros() {
    sombreros = true;
    const completo = await actor.gesto("tf2_hats", 3);
    sombreros = false;
    return completo;
  }

  const actos = {
    pasea() {
      const { min, max } = sitios().borde;
      return actor.camina(Math.round(entre([min, max])));
    },
    salta: cambiaDeSitio,
    reposa: actor.reposa,
    mira: () => actor.gesto("curious", 2),
    sienta: actor.sienta,
    sombreros: luceSombreros,
    duerme: () => {
      dormido = true;
      return actor.duerme();
    },
  };

  async function vive() {
    if (!dentro || menosMovimiento()) return;
    const mio = ++turno;
    let anterior = "";
    while ((await actor.espera(entre(TIEMPOS.pausa))) && mio === turno) {
      if (!enSuSitio()) {
        aCasa(false, false);
        return;
      }
      const posibles = enBorde ? ["pasea", "salta", "reposa", "sienta", "mira", "sombreros"] : ["reposa", "mira", "sombreros"];
      if (!enBorde && sitios().borde.y >= 0) posibles.push("salta");
      const acto = eligeActo({ actos: posibles, anterior, inactivo: performance.now() - ultimaActividad, sueno });
      if (!(await actos[acto]()) || mio !== turno) return;
      if (humor) {
        muestraHumor();
        return;
      }
      anterior = acto;
    }
  }

  async function muestraHumor() {
    if (sombreros) return;
    para();
    const mio = humor;
    if (mio.nombre === "tf2_hats") {
      if (!(await luceSombreros())) return;
    } else if (mio.veces === Infinity) {
      actor.anima(mio.nombre, mio.veces);
      return;
    } else if (!(await actor.gesto(mio.nombre, mio.veces)) || humor !== mio) return;
    if (humor === mio) humor = null;
    actor.quieto();
    sigue();
  }

  function sigue() {
    if (humor) muestraHumor();
    else vive();
  }

  function anotaActividad() {
    ultimaActividad = performance.now();
    sueno = entre(TIEMPOS.dormir);
  }

  function anima(nombre, veces = 1) {
    anotaActividad();
    humor = { nombre, veces };
    if (dentro && !volando) muestraHumor();
  }

  function quieto() {
    anotaActividad();
    ultimoTecleo = ultimaActividad;
    if (!humor && !dormido) return;
    humor = null;
    if (volando || sombreros) return;
    para();
    actor.quieto();
    vive();
  }

  async function aCasa(cae, saluda) {
    para();
    volando = true;
    if (!(await actor.espera(TIEMPOS.revisa))) return;
    const { hueco } = sitios();
    enBorde = false;
    if (!(await vuela(hueco, cae))) return;
    if (saluda && !humor && !(await actor.gesto("wave", 2))) return;
    sigue();
  }

  function revisaSitio() {
    if (!dentro || volando || sombreros || enSuSitio()) return;
    recoloca();
  }

  async function alDesplazar({ target }) {
    const paso = target.scrollTop - (alturas.get(target) || 0);
    alturas.set(target, target.scrollTop);
    if (!paso || !dentro || volando || sombreros || humor || menosMovimiento() || performance.now() - ultimoTecleo < TIEMPOS.scroll) return;
    ultimaActividad = performance.now();
    const sube = paso < 0;
    if (sube === enBorde || (sube && sitios().borde.y < 0)) return;
    para();
    if (await cambiaDeSitio()) sigue();
  }

  function vigila() {
    if (velo) return;
    velo = casa.closest(".palette-veil");
    velo.addEventListener("scroll", alDesplazar, { capture: true, passive: true });
    new ResizeObserver(revisaSitio).observe(casa.closest(".palette"));
  }

  function entra() {
    dentro = true;
    anotaActividad();
    vigila();
    velo.append(actor.nodo);
    const { hueco } = sitios();
    if (menosMovimiento()) {
      actor.quieto();
      actor.ponEn(hueco);
      return;
    }
    const venia = relevo.presta?.();
    actor.ponEn(venia || { x: hueco.x, y: -lado });
    aCasa(!venia, relevo.saluda || !venia);
    relevo.saluda = false;
  }

  function sale() {
    dentro = false;
    humor = null;
    const aqui = actor.donde();
    para();
    actor.quieto();
    relevo.devuelve?.(aqui);
  }

  function recoloca() {
    if (!dentro) return;
    if (menosMovimiento()) actor.ponEn(sitios().hueco);
    else if (document.hidden) para();
    else aCasa(false, false);
  }

  new MutationObserver(() => {
    const abierto = document.body.classList.contains("palette-open");
    if (abierto && !dentro) entra();
    else if (!abierto && dentro) sale();
  }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  globalThis.addEventListener("resize", recoloca);
  document.addEventListener("visibilitychange", recoloca);
  actor.nodo.addEventListener("mousedown", (e) => e.preventDefault());
  actor.nodo.addEventListener("click", () => casa.click());

  return { nodo: casa, quieto, anima };
}
