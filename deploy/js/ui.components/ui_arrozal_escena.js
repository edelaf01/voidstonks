import { leeRopaVoidy } from "../services/voidy_ropa.service.js";
import { subscribe } from "../store/state.store.js";
import { cuentaEdificios } from "../utils/arrozal/edificios.js";
import { hitos, nivelDe, oferta } from "../utils/arrozal/mejoras.js";
import { avanceDe } from "../utils/arrozal/motor.js";
import { cambiosDePaleta, fotogramasDe } from "../utils/arrozal/piezas.js";
import { MEJORAS, ORDEN_CULTIVOS, POSICIONES, TERRENO_INICIO } from "../utils/arrozal/reglas.js";
import { ANCLAS_PADDY, CELDA_PIEZA, OFFSET_VOIDY, anclaDe, cuadroDePieza, piezasPuestas } from "../utils/voidy_ropa.js";

const RUTA = "assets/arrozal/";
const RUTA_ROPA = new URL("../../assets/voidy_ropa/", import.meta.url).href;
const CELDA = 24;
const MARGEN = 4;
const ANCHO_MINIMO = 168;
const ALTO_BASE = 190;
const FONDO_ALTO = 52;
const CIELO = { alta: 60, baja: 66 };
const CAMPO = { minimo: 104, maximo: 150 };
const COLUMNA_MAXIMA = 120;
const CAMINO = { alta: 30, baja: 25 };
const MARCADOR = { izquierda: 230, derecha: 124, abajo: 48 };
const ASTRO = 40;
const LOSA = 16;
const TROZO = 8;
const MARCO = { normal: 0, lista: 1, vacia: 2 };
const TORRE = { w: 32, h: 40, eje: 12 };
const EDIFICIO = { w: 24, h: 32 };
const FAROL = { w: 16, h: 24, colores: 3 };
const HOJAS_COMUNES = ["arrozal_base", "cultivos", "iconos"];
const HOJAS_ESCENARIO = ["fondo", "astro", "molino_torre", "molino_rotor", "farol", "silo", "campana", "parcela_marco", "agua", "suelo", "adornos"];
const COLORES = {
  casa: ["#1b1a3a", "#1f3b3a", "#2a2350"],
  lua: ["#1b2847", "#222b40", "#181e2e"],
  orbe: ["#15364a", "#203142", "#162432"],
  deimos: ["#361321", "#29191b", "#1b1015"],
  hollvania: ["#132620", "#232b2d", "#181e20"],
};
const PLANTA = { w: 20, h: 24 };
const ICONO = 16;
const ICONOS_FILA = 8;
const GRANDE = 2;
const FASES = [0, 0.25, 0.5, 0.75, 1];
const VOIDY = {
  quieto: { fila: 0, fps: 6 },
  corta: { fila: 1, fps: 7 },
  anda: { fila: 2, fps: 9 },
};
const CORTE_MS = 860;
const PASEO_MS = 2600;
const FRAME_MS = 31;
const QUIETO_MS = 500;
const VELOCIDAD = 70;
const MOTAS = 60;
const RESTA = "#ff5a6a";
const GOTAS = 5;
const AGUAS = 4;
const ADORNOS = 6;
const PASO_LOSAS = 24;
const CAMINO_LOSAS = [3, 0, 3, 3, 2, 3, 0];
const FUERA = 343;
const TINTES = {
  G: "#f08a2c", C: "#7ff0ff", I: "#b8f044", O: "#f2b632", S: "#3ff0f0", N: "#f0cb85", M: "#9fe4ff", R: "#5dff8f", L: "#ff7a1f",
};

const imagenes = new Map();

function cargaImagen(src) {
  if (!imagenes.has(src)) {
    imagenes.set(src, new Promise((bien, mal) => {
      const img = new Image();
      img.onload = () => bien(img);
      img.onerror = () => {
        imagenes.delete(src);
        mal(new Error(`no carga ${src}`));
      };
      img.src = src;
    }));
  }
  return imagenes.get(src);
}

const cargaHoja = (ruta) => cargaImagen(RUTA + ruta);
const rutaHoja = (terreno, nombre) =>
  terreno === TERRENO_INICIO
    ? `${nombre === "astro" ? "lua" : nombre}.png`
    : `escenarios/${terreno}/${nombre}.png`;

function tinta(ctx, cambios) {
  if (!cambios.size) return;
  const { width, height } = ctx.canvas;
  const datos = ctx.getImageData(0, 0, width, height);
  const d = datos.data;
  for (let i = 0; i < d.length; i += 4) {
    const nuevo = cambios.get((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
    if (nuevo === undefined || !d[i + 3]) continue;
    d[i] = nuevo >> 16;
    d[i + 1] = (nuevo >> 8) & 255;
    d[i + 2] = nuevo & 255;
  }
  ctx.putImageData(datos, 0, 0);
}

export async function componeVisitante({ celda, facciones }, visita) {
  const faccion = facciones[visita.c];
  const animaciones = Object.entries(fotogramasDe(faccion, visita));
  const hojas = new Map();
  for (const [, { cuadros }] of animaciones) for (const { hoja } of cuadros.flat()) hojas.set(hoja, null);
  await Promise.all([...hojas.keys()].map(async (hoja) => hojas.set(hoja, await cargaHoja(`facciones/${hoja}`))));
  const lado = celda + 2 * MARGEN;
  const lienzo = document.createElement("canvas");
  lienzo.width = lado * Math.max(...animaciones.map(([, { cuadros }]) => cuadros.length));
  lienzo.height = lado * animaciones.length;
  const ctx = lienzo.getContext("2d", { willReadFrequently: true });
  const anims = {};
  animaciones.forEach(([nombre, { fps, cuadros }], fila) => {
    anims[nombre] = { fila, fps, total: cuadros.length };
    cuadros.forEach((piezas, columna) => {
      for (const p of piezas) {
        ctx.drawImage(
          hojas.get(p.hoja), p.columna * celda, p.fila * celda, celda, celda,
          columna * lado + MARGEN + p.x, fila * lado + MARGEN + p.y, celda, celda,
        );
      }
    });
  });
  tinta(ctx, cambiosDePaleta(faccion, visita.paleta));
  return { lienzo, lado, anims };
}

function lienzoDe(ancho, alto) {
  const lienzo = document.createElement("canvas");
  lienzo.width = ancho;
  lienzo.height = alto;
  return lienzo.getContext("2d");
}

function repartoCampo(ancho, total, { cielo, campo }) {
  const hay = POSICIONES.slice(0, total);
  const columnas = 1 + Math.max(...hay.map(([x]) => x));
  const filas = 1 + Math.max(...hay.map(([, y]) => y));
  const w = Math.min(COLUMNA_MAXIMA, Math.floor((ancho - 6) / columnas));
  const h = Math.floor(campo / filas);
  const x0 = Math.floor((ancho - w * columnas) / 2);
  const caja = ([x, y]) => ({ x: x0 + x * w + 1, y: cielo + y * h + 1, w: w - 2, h: h - 2 });
  const libre = POSICIONES[total];
  return { x0, cajas: hay.map(caja), libre: libre && libre[0] < columnas && libre[1] < filas ? caja(libre) : null };
}

function enFila(piezas, desde, hasta) {
  const ocupa = piezas.reduce((s, { w }) => s + w, 0);
  const hueco = (hasta - desde - ocupa) / (piezas.length + 1);
  let x = desde;
  return piezas.map((pieza) => {
    const puesta = { ...pieza, x: Math.round(x + hueco) };
    x += hueco + pieza.w;
    return puesta;
  });
}

function repartoCielo(ancho, escala) {
  const derecha = Math.ceil(MARCADOR.derecha / escala);
  const alta = ancho - derecha - Math.ceil(MARCADOR.izquierda / escala) >= ASTRO;
  const astro = alta ? { x: ancho - derecha - ASTRO - 2, y: 3 } : { x: ancho - ASTRO + 2, y: Math.ceil(MARCADOR.abajo / escala) };
  const farol = { tipo: "farol", w: FAROL.w };
  const silo = { tipo: "silo", w: EDIFICIO.w };
  const molino = { tipo: "molino", w: TORRE.w };
  const campana = { tipo: "campana", w: EDIFICIO.w };
  const piezas = alta
    ? [
      ...enFila([farol, silo, farol, molino, farol, farol], 0, astro.x + 4),
      ...enFila([campana, ...Array(ancho - astro.x - ASTRO > EDIFICIO.w + 2 * FAROL.w ? 2 : 1).fill(farol)], astro.x + ASTRO - 4, ancho),
    ]
    : enFila([farol, silo, farol, molino, farol, campana], 0, astro.x + 4);
  return { alta, astro, faroles: piezas.filter(({ tipo }) => tipo === "farol"), ...Object.fromEntries(piezas.map(({ tipo, x }) => [tipo, x])) };
}

const tramos = (largo) => {
  const lista = [[0, 0, TROZO], [2 * TROZO, largo - TROZO, TROZO]];
  for (let p = TROZO; p < largo - TROZO; p += TROZO) lista.push([TROZO, p, Math.min(TROZO, largo - TROZO - p)]);
  return lista;
};

function ponMarco(ctx, hoja, variante, x, y, w, h) {
  for (const [sy, dy, dh] of tramos(h)) for (const [sx, dx, dw] of tramos(w)) ctx.drawImage(hoja, sx, variante * 3 * TROZO + sy, dw, dh, x + dx, y + dy, dw, dh);
}

function componeParcelas({ agua, parcela_marco: marco }, { w, h }, cieloColor) {
  const ctx = lienzoDe(w * AGUAS, h * Object.keys(MARCO).length);
  ctx.fillStyle = cieloColor;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  for (const variante of Object.values(MARCO)) {
    for (let k = 0; k < AGUAS; k++) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(k * w, variante * h, w, h);
      ctx.clip();
      if (agua) for (let y = 0; y < h; y += LOSA) for (let x = y % (2 * LOSA); x < w; x += 2 * LOSA) ctx.drawImage(agua, k * LOSA, 0, LOSA, LOSA, k * w + x, variante * h + y, LOSA, LOSA);
      ctx.restore();
      if (marco) ponMarco(ctx, marco, variante, k * w, variante * h, w, h);
    }
  }
  return ctx.canvas;
}

function componeBase({ fondo, suelo, adornos, parcela_marco: marco }, ancho, { cielo, campo, alto }, { x0, libre }, [cieloColor, campoColor, caminoColor]) {
  const ctx = lienzoDe(ancho, alto);
  const fin = cielo + campo;
  const cubre = (color, y, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, y, ancho, h);
  };
  cubre(cieloColor, 0, cielo);
  cubre(campoColor, cielo, campo);
  cubre(caminoColor, fin, alto - fin);
  if (fondo) ctx.drawImage(fondo, Math.floor((ancho - fondo.width) / 2), cielo - FONDO_ALTO);
  if (suelo) {
    for (let y = 0; y < campo; y += LOSA) {
      const h = Math.min(LOSA, campo - y);
      for (let x = 0; x < ancho; x += LOSA) ctx.drawImage(suelo, 0, 0, LOSA, h, x, cielo + y, LOSA, h);
    }
    for (const [k, variante] of CAMINO_LOSAS.entries()) {
      const h = Math.min(LOSA, alto - fin - LOSA * (k % 2));
      for (let x = k * PASO_LOSAS; x < ancho; x += CAMINO_LOSAS.length * PASO_LOSAS) ctx.drawImage(suelo, variante * LOSA, LOSA, LOSA, h, x, fin + LOSA * (k % 2), LOSA, h);
    }
  }
  cubre("#12111c", fin, 1);
  if (adornos) {
    const adorno = (k, x, y) => ctx.drawImage(adornos, (k % ADORNOS) * LOSA, 0, LOSA, LOSA, Math.round(x), y, LOSA, LOSA);
    for (let k = 0; k < 4; k++) adorno([2, 3, 0, 4][k], (ancho * (k + 0.5)) / 4 - 8, alto - LOSA - 1);
    if (x0 >= LOSA + 4) {
      for (let y = cielo + 14, k = 0; y < fin - LOSA; y += 40, k++) {
        adorno(k, x0 / 2 - 8, y);
        adorno(k + 3, ancho - x0 / 2 - 8, y);
      }
    }
  }
  if (marco && libre) ponMarco(ctx, marco, MARCO.vacia, libre.x, libre.y, libre.w, libre.h);
  return ctx.canvas;
}

function llenoSilo(e) {
  const { coste } = oferta(e, "rango", 1);
  return e.grano >= coste ? 2 : e.grano * 3 >= coste ? 1 : 0;
}

export function creaEscena(canvas, { capaVoidy, lee, flujos, quieta, iconos, alFallarEscenario }) {
  const ctx = canvas.getContext("2d");
  const ctxVoidy = capaVoidy.getContext("2d");
  const voidy = { x: 20, y: Infinity, meta: null, anim: "quieto", desde: 0, paseo: 0 };
  const comunes = {};
  const escenarios = new Map();
  const ropaImgs = {};
  const botes = new Map();
  let motas = [];
  let intruso = null;
  let campo = { cajas: [], libre: null };
  let cielo = null;
  let medida = null;
  let guardado = null;
  let puesto = null;
  let cargando = null;
  let viaje = 0;
  let escala = 2;
  let ultimo = 0;
  let rafId = null;
  let activo = false;
  let ultimoDibujo = 0;
  let puestas = piezasPuestas(leeRopaVoidy({ arrozal: true }));

  const terrenoActual = () => lee().donde ?? TERRENO_INICIO;
  const escenarioActual = () => escenarios.get(puesto) ?? {};

  const cortando = (ahora) => voidy.anim === "corta" && ahora - voidy.desde < CORTE_MS;

  const haz = (anim, ahora) => {
    voidy.anim = anim;
    voidy.desde = ahora;
  };

  function pideRopa() {
    puestas = piezasPuestas(leeRopaVoidy({ arrozal: true }));
    for (const pieza of puestas) {
      if (ropaImgs[pieza.id]) continue;
      cargaImagen(RUTA_ROPA + pieza.archivo)
        .then((img) => {
          ropaImgs[pieza.id] = img;
          if (medida) dibuja();
        })
        .catch((error) => console.warn("[arrozal]", error));
    }
  }

  function pideComunes() {
    for (const nombre of HOJAS_COMUNES.filter((n) => !comunes[n])) {
      cargaHoja(`${nombre}.png`)
        .then((img) => {
          comunes[nombre] = img;
          if (medida) dibuja();
        })
        .catch((error) => console.warn("[arrozal]", error));
    }
    pideRopa();
  }

  function cargaEscenario() {
    const destino = terrenoActual();
    puesto ??= destino;
    if (escenarios.has(destino)) {
      viaje++;
      cargando = null;
      if (puesto !== destino) {
        puesto = destino;
        guardado = null;
        if (medida) dibuja();
      }
      return;
    }
    if (cargando === destino) return;
    cargando = destino;
    const turno = ++viaje;
    Promise.all(HOJAS_ESCENARIO.map((n) => cargaHoja(rutaHoja(destino, n)).then((img) => [n, img])))
      .then((pares) => {
        if (turno === viaje) cargando = null;
        escenarios.set(destino, Object.fromEntries(pares));
        if (turno !== viaje || terrenoActual() !== destino) return;
        puesto = destino;
        guardado = null;
        if (medida) dibuja();
      })
      .catch((error) => {
        if (turno === viaje) cargando = null;
        console.warn("[arrozal]", error);
        if (turno !== viaje || terrenoActual() !== destino) return;
        alFallarEscenario?.();
      });
  }

  const olvidaRopa = subscribe("voidyRopa", () => {
    pideRopa();
    if (medida) dibuja();
  });

  function mide() {
    const ancho = canvas.parentElement?.clientWidth || 340;
    const libre = globalThis.innerHeight - FUERA;
    escala = Math.max(1, Math.min(Math.floor(ancho / ANCHO_MINIMO), Math.max(2, Math.floor(libre / ALTO_BASE))));
    canvas.width = Math.ceil(ancho / escala);
    cielo = repartoCielo(canvas.width, escala);
    const arriba = cielo.alta ? CIELO.alta : CIELO.baja;
    const cabe = cielo.alta ? Math.floor(libre / escala) - arriba - CAMINO.alta : 0;
    const altoCampo = Math.min(CAMPO.maximo, Math.max(CAMPO.minimo, cabe));
    medida = { cielo: arriba, campo: altoCampo, fin: arriba + altoCampo, alto: arriba + altoCampo + (cielo.alta ? CAMINO.alta : CAMINO.baja) };
    canvas.height = medida.alto;
    canvas.style.width = `${canvas.width * escala}px`;
    canvas.style.height = `${medida.alto * escala}px`;
    ctx.imageSmoothingEnabled = false;
    capaVoidy.width = canvas.width;
    capaVoidy.height = medida.alto;
    capaVoidy.style.width = canvas.style.width;
    capaVoidy.style.height = canvas.style.height;
    ctxVoidy.imageSmoothingEnabled = false;
    campo = repartoCampo(canvas.width, lee().parcelas.length, medida);
    guardado = null;
    voidy.y = Math.min(voidy.y, medida.alto - CELDA - 2);
    pideComunes();
    cargaEscenario();
    dibuja();
    return { escala, alto: medida.alto * escala, ...campo };
  }

  const pon = (color, x, y, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
  };

  function pintaIcono(nombre, x, y) {
    const k = iconos.indexOf(nombre);
    if (comunes.iconos) ctx.drawImage(comunes.iconos, (k % ICONOS_FILA) * ICONO, Math.floor(k / ICONOS_FILA) * ICONO, ICONO, ICONO, Math.round(x), Math.round(y), ICONO, ICONO);
  }

  const pieza = (nombre, columna, fila, w, h, x, y) => {
    const hoja = escenarioActual()[nombre];
    if (hoja) ctx.drawImage(hoja, columna * w, fila * h, w, h, x, y, w, h);
  };

  function pintaMolino(e, tiempo) {
    const total = cuentaEdificios(e);
    if (total < 10) return;
    const y = medida.cielo - TORRE.h + 1;
    pieza("molino_torre", 0, Math.min(4, hitos(total)), TORRE.w, TORRE.h, cielo.molino, y);
    pieza("molino_rotor", Math.floor((tiempo * 12) / 1000) % 8, 0, TORRE.w, TORRE.w, cielo.molino, y + TORRE.eje - TORRE.w / 2);
  }

  function pintaCielo(e, tiempo) {
    pieza("astro", Math.floor((tiempo * 3) / 1000) % 4, 0, ASTRO, ASTRO, cielo.astro.x, cielo.astro.y);
    const suelo = medida.cielo - EDIFICIO.h + 1;
    if (nivelDe(e, "silo")) pieza("silo", 0, llenoSilo(e), EDIFICIO.w, EDIFICIO.h, cielo.silo, suelo);
    if (nivelDe(e, "campana")) pieza("campana", intruso && !intruso.fuera ? Math.floor((tiempo * 5) / 1000) % 4 : 0, 0, EDIFICIO.w, EDIFICIO.h, cielo.campana, suelo);
    pintaMolino(e, tiempo);
    const { faroles } = cielo;
    const encendidos = Math.round((faroles.length * nivelDe(e, "farolillos")) / MEJORAS.farolillos.tope);
    faroles.forEach(({ x }, k) => {
      const turno = k % 2 ? Math.ceil(faroles.length / 2) + (k - 1) / 2 : k / 2;
      if (turno >= encendidos) return;
      const y = medida.cielo - FAROL.h - 3 - 2 * (k % 2) + Math.round(Math.sin(tiempo / 700 + k));
      pieza("farol", (Math.floor((tiempo * 4) / 1000) + k) % 4, k % FAROL.colores, FAROL.w, FAROL.h, x, y);
    });
  }

  function pintaPlanta(c, fase, x, y, hundida, vaiven) {
    if (!comunes.cultivos) return;
    const sx = fase * PLANTA.w;
    const sy = ORDEN_CULTIVOS.indexOf(c) * PLANTA.h;
    const alto = PLANTA.h - hundida;
    const copa = 11;
    ctx.drawImage(comunes.cultivos, sx, sy, PLANTA.w, copa, x + vaiven, y + hundida, PLANTA.w, copa);
    if (alto > copa) ctx.drawImage(comunes.cultivos, sx, sy + copa, PLANTA.w, alto - copa, x, y + hundida + copa, PLANTA.w, alto - copa);
  }

  function pintaSuelo({ i, p, caja: { x, y, w, h }, lista }, tiempo) {
    const variante = !p.viva ? MARCO.vacia : lista ? MARCO.lista : MARCO.normal;
    ctx.drawImage(guardado.parcelas, ((Math.floor((tiempo * 4) / 1000) + i) % AGUAS) * w, variante * h, w, h, x, y, w, h);
    if (!p.viva) {
      const [cx, cy] = [x + Math.floor(w / 2), y + Math.floor(h / 2) - 1];
      pon("#ffd166", cx - 5, cy - 1, 10, 2);
      pon("#ffd166", cx - 1, cy - 5, 2, 10);
    }
  }

  function agregaFilas(destino, { i, p, caja: { x, y, w, h }, parte, lista }, ahora) {
    if (!p.viva) return;
    const fase = Math.min(3, lista ? 3 : FASES.findLastIndex((f) => parte >= f));
    const dentro = lista ? 1 : (parte - FASES[fase]) / (FASES[fase + 1] - FASES[fase]);
    const porFila = Math.max(1, Math.floor((w - 4) / 19));
    const lote = {
      i,
      c: p.c,
      x,
      lista,
      fase,
      hundida: Math.round((1 - dentro) * 4),
      salto: ahora < (botes.get(i) ?? 0) ? 2 : 0,
      porFila,
      hueco: (w - 4 - porFila * PLANTA.w) / porFila,
    };
    const filas = h >= 44 ? 2 : 1;
    const paso = Math.min(Math.floor(h / 2 - 3), h - 32);
    for (let f = 0; f < filas; f++) {
      const base = y + h - 4 - PLANTA.h - (filas - 1 - f) * paso;
      destino.push({ lote, f, base, linea: base + PLANTA.h });
    }
  }

  function pintaFila({ lote: { i, c, x, lista, fase, hundida, salto, porFila, hueco }, f, base }, tiempo) {
    for (let k = 0; k < porFila; k++) {
      const onda = Math.sin(tiempo / (lista ? 260 : 620) + k * 1.1 + f * 2 + i);
      const px = Math.round(x + 2 + hueco / 2 + k * (PLANTA.w + hueco));
      pintaPlanta(c, fase, px, base - salto - (lista && onda > 0.4 ? 1 : 0), hundida, Math.round(onda * 0.8));
    }
  }

  function pintaMarcas(e, { i, p, caja: { x, y, w, h }, parte }, tiempo) {
    if (p.polo) pintaIcono("forma", x + w - 13, y - 5);
    if (!p.viva) return;
    pon("#12111c", x + 3, y + h - 6, w - 6, 3);
    pon(TINTES[p.c], x + 4, y + h - 5, Math.round((w - 8) * parte), 2);
    for (let k = 0; k < Math.min(5, e.niveles[p.c] ?? 0); k++) {
      pon("#12111c", x + 3 + k * 4, y - 2, 4, 4);
      pon(TINTES[p.c], x + 4 + k * 4, y - 1, 2, 2);
    }
    if (p.oro) {
      for (let k = 0; k < 3; k++) if ((Math.floor(tiempo / 220) + k) % 3) pon("#fff4c8", x + 5 + ((k * 23 + i * 7) % (w - 8)), y + 5 + ((k * 13) % (h - 12)), 2, 2);
    }
  }

  function pintaFlujos(tiempo) {
    for (const { de, a, c, valor } of flujos()) {
      const [p, q] = [campo.cajas[de], campo.cajas[a]];
      if (!p || !q) continue;
      const [x, y] = [p.x + p.w / 2, p.y + p.h / 2];
      const [dx, dy] = [q.x + q.w / 2 - x, q.y + q.h / 2 - y];
      for (let k = 0; k < GOTAS; k++) {
        const va = 0.2 + 0.6 * (((k + 0.5) / GOTAS + tiempo / 1600) % 1);
        const lado = 2 + Math.round(va * 3);
        pon("#12111c", x + dx * va - lado / 2 - 1, y + dy * va - lado / 2 - 1, lado + 2, lado + 2);
        pon(valor < 0 ? RESTA : TINTES[c], x + dx * va - lado / 2, y + dy * va - lado / 2, lado, lado);
      }
    }
  }

  function pintaPieza(pieza, dx, dy, tiempo) {
    const img = ropaImgs[pieza.id];
    if (!img) return;
    const paso = cuadroDePieza(pieza, tiempo, quieta());
    ctxVoidy.drawImage(
      img,
      paso * CELDA_PIEZA, 0, CELDA_PIEZA, CELDA_PIEZA,
      dx - OFFSET_VOIDY[0], dy - OFFSET_VOIDY[1], CELDA_PIEZA, CELDA_PIEZA,
    );
  }

  function pintaVoidy(ahora) {
    ctxVoidy.clearRect(0, 0, capaVoidy.width, capaVoidy.height);
    if (!comunes.arrozal_base) return;
    const { fila, fps } = VOIDY[voidy.anim];
    const paso = Math.floor(((ahora - voidy.desde) * fps) / 1000);
    const columna = quieta() ? 0 : voidy.anim === "corta" ? Math.min(5, paso) : paso % 6;
    const espejo = voidy.anim === "anda" && voidy.meta && voidy.meta.x < voidy.x;
    const [dx, dy] = anclaDe(ANCLAS_PADDY, fila, columna) ?? [0, 0];
    ctxVoidy.save();
    ctxVoidy.translate(Math.round(voidy.x) + (espejo ? CELDA : 0), Math.round(voidy.y));
    if (espejo) ctxVoidy.scale(-1, 1);
    for (const pieza of puestas) if (pieza.capa === "detras") pintaPieza(pieza, dx, dy, ahora);
    ctxVoidy.drawImage(comunes.arrozal_base, columna * CELDA, fila * CELDA, CELDA, CELDA, 0, 0, CELDA, CELDA);
    for (const pieza of puestas) if (pieza.capa === "delante") pintaPieza(pieza, dx, dy, ahora);
    ctxVoidy.restore();
  }

  const dura = (anim) => {
    const a = intruso.traje?.anims[anim];
    return a ? (a.total * 1000) / a.fps : 0;
  };

  function pintaIntruso(ahora) {
    if (!intruso?.traje) return;
    const { lienzo, lado, anims } = intruso.traje;
    const { fila, fps, total } = anims[intruso.anim];
    const paso = quieta() ? 0 : Math.floor(((ahora - intruso.desde) * fps) / 1000);
    const columna = intruso.anim === "muerte" ? Math.min(total - 1, paso) : paso % total;
    const grande = lado * GRANDE;
    ctx.drawImage(lienzo, columna * lado, fila * lado, lado, lado, Math.round(intruso.x) - MARGEN * GRANDE, medida.alto - 2 - (CELDA + MARGEN) * GRANDE, grande, grande);
  }

  function pintaMotas(dt) {
    motas = motas.filter((m) => (m.vida -= dt) > 0);
    for (const m of motas) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.vy += 160 * dt;
      pon(m.color, m.x, m.y, 2, 2);
    }
  }

  function dibuja(dt = 0) {
    const ahora = performance.now();
    const tiempo = quieta() ? 0 : ahora;
    const e = lee();
    const listo = puesto ?? terrenoActual();
    if (!guardado || guardado.escenario !== listo || guardado.total !== campo.cajas.length) {
      const escenario = escenarios.get(listo) ?? {};
      const colores = COLORES[listo] ?? COLORES[TERRENO_INICIO];
      guardado = {
        escenario: listo,
        total: campo.cajas.length,
        base: componeBase(escenario, canvas.width, medida, campo, colores),
        parcelas: componeParcelas(escenario, campo.cajas[0], colores[0]),
      };
    }
    ctx.drawImage(guardado.base, 0, 0);
    pintaCielo(e, tiempo);
    if (campo.libre) {
      const { x, y, w, h } = campo.libre;
      pintaIcono("parcela", x + w / 2 - 8, y + h / 2 - 8);
    }
    const parcelas = [];
    const filas = [];
    for (let i = 0; i < campo.cajas.length; i++) {
      const p = e.parcelas[i];
      if (!p) continue;
      const parte = avanceDe(e, p);
      const parcela = { i, p, caja: campo.cajas[i], parte, lista: p.viva && parte >= 1 };
      parcelas.push(parcela);
      pintaSuelo(parcela, tiempo);
      agregaFilas(filas, parcela, ahora);
    }
    filas.sort((a, b) => a.linea - b.linea);
    for (const fila of filas) pintaFila(fila, tiempo);
    for (const parcela of parcelas) pintaMarcas(e, parcela, tiempo);
    pintaFlujos(tiempo);
    pintaIntruso(ahora);
    pintaMotas(dt);
    pintaVoidy(ahora);
  }

  function mueveVoidy(dt, ahora) {
    if (cortando(ahora)) return;
    if (!voidy.meta) {
      if (voidy.anim !== "quieto") haz("quieto", ahora);
      if (ahora < voidy.paseo) return;
      voidy.meta = { x: 8 + Math.random() * canvas.width * 0.5, y: medida.alto - CELDA - 4 + Math.random() * 3, corta: false };
    }
    const dx = voidy.meta.x - voidy.x;
    const dy = voidy.meta.y - voidy.y;
    const lejos = Math.hypot(dx, dy);
    const paso = VELOCIDAD * dt;
    if (lejos > paso + 1) {
      if (voidy.anim !== "anda") haz("anda", ahora);
      voidy.x += (dx / lejos) * paso;
      voidy.y += (dy / lejos) * paso;
      return;
    }
    haz(voidy.meta.corta ? "corta" : "quieto", ahora);
    voidy.meta = null;
    voidy.paseo = ahora + PASEO_MS;
  }

  function mueveIntruso(dt, ahora) {
    if (!intruso) return;
    const pasa = ahora - intruso.desde;
    const cambia = (anim) => Object.assign(intruso, { anim, desde: ahora });
    const sitio = canvas.width * 0.6;
    if (intruso.anim === "hit" && pasa > dura("hit")) cambia(intruso.fuera ? "muerte" : intruso.x > sitio ? "walk" : "idle");
    else if (intruso.anim === "muerte" && pasa > dura("muerte")) intruso = null;
    else if (intruso.anim === "walk") {
      intruso.x -= 28 * dt;
      if (intruso.x <= sitio) cambia("idle");
    } else if (intruso.anim === "idle" && pasa > 3500) cambia("attack");
    else if (intruso.anim === "attack" && pasa > dura("attack")) cambia("idle");
  }

  function salpica(x, y, color, cuantas) {
    if (quieta()) return;
    for (let k = 0; k < cuantas && motas.length < MOTAS; k++) motas.push({ x, y, vx: (Math.random() - 0.5) * 90, vy: -40 - Math.random() * 50, vida: 0.5 + Math.random() * 0.3, color });
  }

  function cuadro() {
    const ahora = performance.now();
    const dt = Math.min(0.3, (ahora - ultimo) / 1000);
    ultimo = ahora;
    if (!quieta()) {
      mueveIntruso(dt, ahora);
      mueveVoidy(dt, ahora);
    }
    dibuja(dt);
  }

  function programaRaf() {
    if (!activo || document.hidden || rafId !== null || typeof requestAnimationFrame !== "function") return;
    rafId = requestAnimationFrame(pasoRaf);
  }

  function cancelaRaf() {
    if (rafId !== null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(rafId);
    rafId = null;
  }

  function pasoRaf(ahora) {
    rafId = null;
    if (!activo || document.hidden) return;
    const paso = quieta() ? QUIETO_MS : FRAME_MS;
    if (!ultimoDibujo || ahora - ultimoDibujo >= paso) {
      ultimoDibujo = ahora;
      try {
        cuadro();
      } catch (error) {
        console.warn("[arrozal]", error);
      }
    }
    programaRaf();
  }

  function alVisibilidad() {
    if (document.hidden) cancelaRaf();
    else if (activo) {
      ultimo = performance.now();
      ultimoDibujo = 0;
      programaRaf();
    }
  }

  document.addEventListener("visibilitychange", alVisibilidad);

  function arranca() {
    if (activo) return;
    activo = true;
    ultimo = performance.now();
    ultimoDibujo = 0;
    programaRaf();
  }

  function para() {
    activo = false;
    cancelaRaf();
  }

  return {
    mide,
    cargaEscenario,
    cuadro,
    arranca,
    para,
    corte({ i, c, oro }, conVoidy) {
      const caja = campo.cajas[i];
      if (!caja) return;
      const ahora = performance.now();
      botes.set(i, ahora + 140);
      salpica(caja.x + caja.w / 2, caja.y + caja.h / 2, oro ? "#ffd166" : TINTES[c], oro ? 14 : 6);
      if (conVoidy && !quieta() && !voidy.meta?.corta && !cortando(ahora)) voidy.meta = { x: caja.x + 2, y: caja.y + caja.h - CELDA + 1, corta: true };
    },
    roza(i) {
      const caja = campo.cajas[i];
      botes.set(i, performance.now() + 100);
      salpica(caja.x + caja.w / 2, caja.y + caja.h / 2, "#7fd4ee", 2);
    },
    trae(visita, piezas) {
      if (!visita || !piezas?.facciones[visita.c]) {
        if (intruso && !intruso.fuera) intruso = null;
        return;
      }
      if (intruso && !intruso.fuera && intruso.semilla === visita.semilla) return;
      const este = { semilla: visita.semilla, anim: quieta() ? "idle" : "walk", desde: performance.now(), x: canvas.width * (quieta() ? 0.6 : 0.95), traje: null, fuera: false };
      intruso = este;
      componeVisitante(piezas, visita)
        .then((traje) => (este.traje = traje))
        .catch((error) => console.warn("[arrozal]", error));
    },
    golpea(vencida) {
      if (!intruso) return;
      intruso.fuera = vencida;
      salpica(intruso.x + CELDA, medida.alto - 30, "#ffd166", vencida ? 16 : 4);
      if (quieta()) {
        if (vencida) intruso = null;
        return;
      }
      Object.assign(intruso, { anim: "hit", desde: performance.now() });
    },
    sitioIntruso: () => (intruso && !intruso.fuera ? { x: Math.round(intruso.x), y: medida.alto - 2 - CELDA * GRANDE, lado: CELDA * GRANDE } : null),
    desmonta() {
      para();
      document.removeEventListener("visibilitychange", alVisibilidad);
      olvidaRopa();
    },
  };
}
