export const TIEMPOS = {
  pausa: [900, 4200],
  sentado: [8000, 20000],
  dormir: [80000, 160000],
  siesta: [3500, 7000],
  paja: [60000, 120000],
  ausencia: 60000,
  travesura: [240000, 480000],
  trasPestana: 60000,
  reintento: 30000,
  calma: 5000,
  descolocado: [6000, 11000],
  vuelta: 600,
  vueltaRapida: 160,
  asiento: 1200,
  revisa: 150,
  trasCambio: 700,
  scroll: 1000,
  parado: 4000,
};

export const LADO = 48;
export const PIES = 2;
export const INTENTOS = 4;
export const BARRAS = ".tabs, #footer-relic, #ds-status";

const GRAVEDAD = 0.0022;
const VUELO_MAXIMO = 1.1;
const TRAMOS = 16;
const PESOS = { pasea: 36, salta: 18, reposa: 18, sienta: 16, mira: 12, sombreros: 5 };
const TRAMO_LARGO = 120;
const PUNTOS_DEL_CUERPO = [[4, 12], [24, 12], [44, 12], [4, 44], [24, 44], [44, 44], [24, 28]];

export const LIMITES = { px: 40, grados: 3, minPx: 6, minGrados: 0.4, subida: 8, cerca: 80, ancho: 140, alto: 36, altoMovible: 0.6 };

export const BLOQUES = {
  relic: "#hoy-card, #relic-contents > div, #relic-drops-list > .component-row, #mode-relic .farm-routes > *",
  set: "#setResults > .set-container, #setResults .component-row",
  riven: "#mode-riven .recommended-god-roll-card, #riven-history-chart-container, #riven-ciclo-container > *, #rivenCuriosidadesArma, #index-results-container > *",
  lfg: "#mode-lfg > div",
  bounties: "#invasions-banner, #goals-container .gl-list > *, #bounties-list-container > *, #lich-weapons-container > *, #traders-container .tr-card, #weekly-vendors-container .wv-panel",
  vosfor: "#vosfor-content > *, #vosfor-content > * > section",
  ducat: "#ducat-content .duc-panel, #ducat-content > *",
  tools: "#tools-content section",
};

const RESPUESTAS = {
  relic: "#relic-contents > div",
  set: "#setResults > *",
  weekly: "#weekly-vendors-container .wv-panel",
  traders: "#traders-container .tr-card",
  weapons: "#lich-weapons-container > *",
};

const EN_EDICION = 'input, select, textarea, form, [contenteditable]:not([contenteditable="false"])';
const FUERA = "button, a, nav, header, dialog, [role='dialog'], [role='tablist'], .hidden, .farms-subnav, .form-group, .vs-empty, .vs-loading-block";
const PULSABLE = "button, a, input, select, textarea, summary, label, [onclick], [role='button'], [data-key-click], [data-action]";

export const entre = ([min, max], azar = Math.random) => min + (max - min) * azar();

export function selectorRespuesta({ tab, ctx, vendedor }) {
  const base = RESPUESTAS[ctx] || RESPUESTAS[tab] || null;
  return ctx === "weekly" && vendedor ? `${base}[data-vendor-id="${vendedor}"]` : base;
}

export function bloqueVisible(el, techo, suelo) {
  if (!el?.isConnected || el.closest(FUERA)) return null;
  const r = el.getBoundingClientRect();
  return r.width >= LIMITES.ancho && r.height >= LIMITES.alto && r.top >= techo && r.top <= suelo ? r : null;
}

export function pesoDeTapar(el) {
  if (!el) return 2;
  if (el.closest(PULSABLE)) return 2;
  const conTexto = [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim());
  return conTexto || el.matches("img, svg, svg *, canvas") ? 1 : 0;
}

export function huecoLibre({ x, y }, ancho, alto, debajo, rejilla = 14) {
  for (let dy = 0; dy < alto + rejilla; dy += rejilla) {
    for (let dx = 0; dx < ancho + rejilla; dx += rejilla) {
      if (pesoDeTapar(debajo(x + Math.min(dx, ancho - 1), y + Math.min(dy, alto - 1))) > 1) return false;
    }
  }
  return true;
}

export function sueloDe(barras) {
  const todoFijo = document.documentElement.dataset?.shell === "desktop";
  const altos = (barras ? [...document.querySelectorAll(barras)] : [])
    .filter((el) => todoFijo || getComputedStyle(el).position === "fixed")
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.height && r.top > innerHeight / 2)
    .map((r) => r.top);
  return Math.min(innerHeight, ...altos);
}

export const pesoDelCuerpo =({ x, y }, debajo) => Math.max(...PUNTOS_DEL_CUERPO.map(([dx, dy]) => pesoDeTapar(debajo(x + dx, y + dy))));

export const sePuedeTocar = (sitio, debajo) => pesoDelCuerpo(sitio, debajo) < 2;

export const estaPisando = (bloque, { x, y }, debajo) => {
  const el = debajo(x + LADO / 2, y + LADO - PIES + 4);
  return Boolean(el) && bloque.contains(el);
};

export function lejania(rect, v, { rumbo = 0, techo, suelo }) {
  const dx = Math.max(rect.left - v.x, v.x + LADO - rect.right, 0);
  if (rumbo) return Math.hypot(dx, rect.top - techo - (suelo - techo) * (rumbo < 0 ? 0.25 : 0.6));
  const dy = rect.top - LADO + PIES - v.y;
  return dx || dy < 0 ? Math.hypot(dx, dy) + suelo : dy;
}

export function bloquesAProbar(lista, lejos, probados) {
  const orden = lista.filter((b) => !probados.has(b.bloque)).sort((a, b) => lejos(a) - lejos(b));
  const cercanos = orden.splice(0, INTENTOS / 2);
  const altos = orden.sort((a, b) => a.rect.top - b.rect.top).slice(0, INTENTOS / 2);
  return [...cercanos, ...altos];
}

export function seQuedaAtras(rect, recorrido, { techo, suelo }) {
  if (Math.abs(recorrido) < TRAMO_LARGO) return false;
  const altura = (rect.top - techo) / (suelo - techo);
  return recorrido < 0 ? altura > 0.7 : altura < 0.1;
}

export function sitioDelBocadillo({ voidy, ancho, alto, limites, libre }) {
  const centro = voidy.left + voidy.width / 2 - ancho / 2;
  const ajusta = (n, min, max) => Math.round(Math.max(min, Math.min(max, n)));
  const x = ajusta(centro, limites.left, limites.right - ancho);
  const y = ajusta(voidy.bottom - alto, limites.top, limites.bottom - alto);
  const candidatos = [
    { x, y: voidy.top - alto },
    { x: voidy.left - ancho - 4, y },
    { x: voidy.right + 4, y },
    { x, y: voidy.bottom },
    { x: voidy.left, y: voidy.bottom },
    { x: voidy.right - ancho, y: voidy.bottom },
    { x: voidy.left, y: voidy.top - alto },
    { x: voidy.right - ancho, y: voidy.top - alto },
  ].map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  const cabe = (p) => p.x >= limites.left && p.x + ancho <= limites.right && p.y >= limites.top && p.y + alto <= limites.bottom;
  return candidatos.find((p) => cabe(p) && (!libre || libre(p))) || (libre ? null : { x, y: ajusta(voidy.top - alto, limites.top, limites.bottom - alto) });
}

export function eligeActo({ actos, anterior, inactivo, sueno }, azar = Math.random) {
  if (inactivo >= sueno) return "duerme";
  const posibles = actos.filter((a) => a === "pasea" || a !== anterior);
  let tirada = azar() * posibles.reduce((suma, a) => suma + PESOS[a], 0);
  return posibles.find((a) => (tirada -= PESOS[a]) < 0) || posibles.at(-1);
}

export function trayecto(desde, hasta, cae = false) {
  const dx = hasta.x - desde.x;
  const cima = cae ? Math.min(desde.y, hasta.y) : Math.min(desde.y, hasta.y) - Math.min(70, 24 + Math.abs(dx) * 0.12);
  const sube = Math.sqrt((2 * (desde.y - cima)) / GRAVEDAD);
  const baja = Math.sqrt((2 * (hasta.y - cima)) / GRAVEDAD);
  const natural = Math.max(1, sube + baja);
  const ms = Math.max(natural, Math.abs(dx) / VUELO_MAXIMO);
  const puntos = Array.from({ length: TRAMOS + 1 }, (_, i) => {
    const t = (natural * i) / TRAMOS - sube;
    return { x: desde.x + (dx * i) / TRAMOS, y: cima + (GRAVEDAD * t * t) / 2 };
  });
  puntos[TRAMOS] = { ...hasta };
  return { ms, sube: (sube / natural) * ms, puntos };
}

export function puntoEn(puntos, avance) {
  const sitio = Math.min(1, Math.max(0, avance)) * (puntos.length - 1);
  const i = Math.min(puntos.length - 2, Math.floor(sitio));
  const [a, b] = [puntos[i], puntos[i + 1]];
  return { x: a.x + (b.x - a.x) * (sitio - i), y: a.y + (b.y - a.y) * (sitio - i) };
}

export function sePuedeMover(bloque, estilo, alto) {
  if (bloque.querySelector(EN_EDICION) || bloque.style.transform || bloque.getAnimations().length) return false;
  if (["fixed", "sticky"].includes(estilo.position) || estilo.animationName !== "none") return false;
  if ([estilo.transform, estilo.translate, estilo.rotate, estilo.scale].some((v) => v && v !== "none")) return false;
  return bloque.getBoundingClientRect().height <= alto * LIMITES.altoMovible;
}

export function cercaDe(punto, r, margen = LIMITES.cerca) {
  return Boolean(punto) && punto.x >= r.left - margen && punto.x <= r.right + margen && punto.y >= r.top - margen && punto.y <= r.bottom + margen;
}

export function enUso({ bloque, rect, puntero, foco, ultimaActividad, ahora }) {
  return ahora - ultimaActividad < TIEMPOS.calma || cercaDe(puntero, rect) || Boolean(foco && bloque.contains(foco));
}

const grados = (rad) => (rad * 180) / Math.PI;

function giroQueCabe(rect, hueco) {
  const porAlto = grados(Math.asin(Math.min(1, (2 * LIMITES.subida) / rect.width)));
  const porAncho = grados(Math.asin(Math.min(1, Math.max(0, (2 * hueco) / rect.height))));
  return Math.min(LIMITES.grados, porAlto, porAncho);
}

export function planTravesura(rect, limites, azar = Math.random) {
  const izquierda = Math.max(0, rect.left - limites.left);
  const derecha = Math.max(0, limites.right - rect.right);
  const signo = derecha > izquierda ? 1 : -1;
  const giro = giroQueCabe(rect, Math.min(izquierda, derecha));
  const tipos = [];
  const hueco = Math.floor(Math.min(LIMITES.px, Math.max(izquierda, derecha)));
  if (hueco >= LIMITES.minPx) tipos.push("empuja", "arrastra");
  if (giro >= LIMITES.minGrados) tipos.push("tuerce");
  if (!tipos.length) return null;
  const tipo = tipos[Math.min(tipos.length - 1, Math.floor(azar() * tipos.length))];
  return tipo === "tuerce" ? { tipo, dx: 0, grados: signo * giro } : { tipo, dx: signo * hueco, grados: 0 };
}

export function pasosDeEmpuje({ dx, grados: giro }, tirones) {
  return Array.from({ length: tirones + 1 }, (_, i) => ({
    transform: `translateX(${(dx * i) / tirones}px) rotate(${(giro * i) / tirones}deg)`,
    easing: "ease-out",
  }));
}

export function mueveBloque(bloque, plan, tirones, duracion) {
  let anim = bloque.animate(pasosDeEmpuje(plan, tirones), { duration: duracion, fill: "forwards" });
  return {
    congela() {
      if (anim.playState === "running") anim.pause();
    },
    vuelve(ms, alAcabar) {
      const vuelta = bloque.animate([{ transform: getComputedStyle(bloque).transform }, { transform: "none" }], { duration: ms, easing: "ease-out" });
      anim.cancel();
      anim = vuelta;
      vuelta.onfinish = () => {
        vuelta.cancel();
        alAcabar();
      };
    },
    suelta() {
      anim.onfinish = null;
      anim.cancel();
    },
  };
}
