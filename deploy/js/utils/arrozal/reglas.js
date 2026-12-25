export const MINUTO_ARROZAL = 60000;
export const HORA_ARROZAL = 60 * MINUTO_ARROZAL;
export const RANGO_MAXIMO = 30;
export const PARCELAS_INICIO = 4;

export const CULTIVOS = {
  G: { id: "grineer", min: 0.1, pago: 1, vida: 0 },
  C: { id: "corpus", min: 0.5, pago: 1.1, vida: 150 },
  I: { id: "infestado", min: 2, pago: 1.2, vida: 1500 },
  O: { id: "corrupto", min: 5, pago: 1.35, vida: 60000 },
  S: { id: "sentient", min: 15, pago: 1.5, vida: 3e6 },
  N: { id: "narmer", min: 30, pago: 1.65, vida: 6e7 },
  M: { id: "murmur", min: 45, pago: 1.8, vida: 6e8 },
  R: { id: "techrot", min: 60, pago: 2, vida: 6e9 },
  L: { id: "scaldra", min: 60, pago: 2, vida: 6e9 },
};
export const ORDEN_CULTIVOS = Object.keys(CULTIVOS);

export const PASIVAS = { G: 0.15, C: 0.18, I: 0.15, O: 1, S: 0.2, N: 0.25, M: 0.25, R: 0.15, L: 0.15 };

export const POSICIONES = [
  [0, 0], [1, 0], [0, 1], [1, 1],
  [2, 0], [2, 1],
  [0, 2], [1, 2], [2, 2],
  [3, 0], [3, 1], [3, 2],
  [0, 3], [1, 3], [2, 3], [3, 3],
];

export const REGLAS = {
  granoMinuto: 10,
  quema: 0.1,
  goteo: 0.5,
  goteoDesde: 0.5,
  pacto: 0.4,
  polo: 0.5,
  rangoMejora: 1.08,
  formaMejora: 1.25,
  formaEncarece: 3.5,
  toqueMs: 1000,
  toqueCorto: 1,
  oroMultiplica: 5,
  molinoMs: 5000,
  molinoMinuto: 1,
  visitasDesde: 60,
  visitaPrimera: 0.5,
  visitaMinimo: 2,
  visitaMaximo: 5,
  visitaPremioMinutos: 0.8,
  especialAzar: 0.12,
  atraeParte: 1 / 3,
  atraeVeces: 2,
  pedidosDesde: 1500,
  pedidoMinutosParcela: 240,
  pedidoPremioMinutos: 60,
  pedidoElegido: 3,
  pedidoArranque: 8,
  campoTipico: 1.5,
  ausenciaHoras: 24,
};

export const PAREJAS_PEDIDO = [
  ["G", "C"],
  ["O", "I"],
  ["S", "G"],
  ["N", "C"],
  ["M", "O"],
  ["L", "R"],
  ["G", "N"],
];

export const PALETAS_VISITA = [
  { azar: 0.7, premio: 1, golpes: 1 },
  { azar: 0.2, premio: 2, golpes: 2 },
  { azar: 0.08, premio: 4, golpes: 4 },
  { azar: 0.02, premio: 12, golpes: 6 },
];

const linea = (semilla, coste) => ({ grupo: "semillas", semilla, coste, sube: 1.3, tope: 200 });
const pacto = (a, b, coste) => ({ grupo: "trucos", pacto: [a, b], coste, sube: 1, tope: 1, pide: { [`linea${a}`]: 10, [`linea${b}`]: 10 } });

export const MEJORAS = {
  resiembra: { grupo: "campo", coste: 5, sube: 1, tope: 1 },
  toque: { grupo: "campo", coste: 8, sube: 1.35, tope: 40 },
  voidy: { grupo: "campo", coste: 16, sube: 2.4, tope: 10, pide: { resiembra: 1 } },
  abono: { grupo: "campo", coste: 16, sube: 1.24, tope: 400 },
  parcela: { grupo: "campo", coste: 45, sube: 2.4, tope: 12 },
  rango: { grupo: "campo", coste: 60, sube: 1.75, tope: RANGO_MAXIMO },
  riego: { grupo: "campo", coste: 90, sube: 1.45, tope: 50 },
  molino: { grupo: "campo", coste: 180, sube: 1.3, tope: 100 },

  lineaG: linea("G", 80),
  lineaC: linea("C", 300),
  lineaI: linea("I", 4000),
  lineaO: linea("O", 1e5),
  lineaS: linea("S", 4e6),
  lineaN: linea("N", 8e7),
  lineaM: linea("M", 4e8),
  lineaR: linea("R", 3e9),
  lineaL: linea("L", 3e9),

  arrastre: { grupo: "trucos", coste: 35, sube: 1, tope: 1 },
  mezcla: { grupo: "trucos", coste: 900, sube: 1, tope: 1, vida: CULTIVOS.C.vida },
  lindes: { grupo: "trucos", coste: 1500, sube: 14, tope: 6, vida: CULTIVOS.C.vida },
  farolillos: { grupo: "trucos", coste: 700, sube: 60, tope: 3 },
  silo: { grupo: "trucos", coste: 4000, sube: 500, tope: 2 },
  pactoGC: pacto("G", "C", 25000),
  pactoIO: pacto("I", "O", 3e6),
  pactoSN: pacto("S", "N", 5e8),
  pactoMR: { ...pacto("M", "R", 5e10), pacto: ["M", "R", "L"] },

  campana: { grupo: "trucos", moneda: "sellos", coste: 1, tope: 10 },
  trato: { grupo: "trucos", moneda: "sellos", coste: 1, tope: 10 },
  ofrenda: { grupo: "trucos", moneda: "sellos", coste: 2, tope: 50 },

  recuerdo: { grupo: "forma", moneda: "puntos", coste: 1, tope: 3 },
  oro: { grupo: "forma", moneda: "puntos", coste: 1, tope: 3, pide: { recuerdo: 1 } },
  polaridad: { grupo: "forma", moneda: "puntos", coste: 2, tope: 2, pide: { oro: 1 } },
  manos: { grupo: "forma", moneda: "puntos", coste: 1, tope: 1 },
  aspas: { grupo: "forma", moneda: "puntos", coste: 1, tope: 3, pide: { manos: 1 } },
  regalos: { grupo: "forma", moneda: "puntos", coste: 2, tope: 2, pide: { aspas: 1 } },
  vecindad: { grupo: "forma", moneda: "puntos", coste: 1, tope: 1 },
  alianza: { grupo: "forma", moneda: "puntos", coste: 1, tope: 3, pide: { vecindad: 1 } },
  ahorro: { grupo: "forma", moneda: "puntos", coste: 2, tope: 2, pide: { alianza: 1 } },
};
export const ORDEN_MEJORAS = Object.keys(MEJORAS);
export const GRUPOS_MEJORA = ["campo", "semillas", "trucos", "forma"];

export const FISURA = {
  desde: CULTIVOS.C.vida,
  primeraMs: 45000,
  esperaMinima: 5,
  esperaVariable: 10,
  esperaEscala: 3000,
  esperaPotencia: 6,
  duraMs: 13000,
  avisoMs: 3000,
  vuelveMs: 5000,
  sinPrisaMs: 60000,
  saltoMs: 2000,
  ausenciaMs: 4 * HORA_ARROZAL,
  trasAusenciaMs: [20000, 60000],
  repite: 0.2,
  acumula: 2,
  topeMinutos: 240,
  bolsillo: 2,
  toquesSegundo: 6,
  toquesSeguidos: 2,
  sostenMs: 200,
};

export const EFECTOS_FISURA = {
  botin: { peso: 36, minutos: 8, parte: 0.15 },
  sobrecarga: { peso: 36, dura: 77000, mult: 7, icono: "rango" },
  estirpe: { peso: 14, dura: 40000, mult: 10, faccion: true },
  siega: { peso: 6, dura: 10000, minutosToque: 0.1, icono: "toque" },
  cadena: { peso: 4, oleadas: [0.5, 1, 2, 3, 5.5], grietas: 1, grietaMs: 3000 },
  tormenta: { peso: 3, oleadas: [0.5], grietas: 20, grietaMs: 7000 },
  reliquia: { peso: 1, guarda: true },
};
export const EFECTO_SEGURO = "sobrecarga";

export const MEJORAS_FISURA = {
  rastreador: { cerradas: 7, prisa: 0.75, duraMs: 20000 },
  extractor: { cerradas: 27, prisa: 0.75, duraMs: 26000 },
  reactante: { cerradas: 77, alarga: 1.5 },
};

export const LUZ = { logro: 0.02, casilla: 0.005, tramos: [0.25, 0.5, 0.75, 0.95] };
export const TITULAR = { cadaMs: 20000, premiado: 0.02, minutos: 2 };

export const LOGROS = {
  grano1: { mide: "vida", meta: 1e3 },
  grano2: { mide: "vida", meta: 1e6 },
  grano3: { mide: "vida", meta: 1e9 },
  grano4: { mide: "vida", meta: 1e12 },
  hoz1: { mide: "cosechas", meta: 100 },
  hoz2: { mide: "cosechas", meta: 2500 },
  hoz3: { mide: "cosechas", meta: 25000 },
  hoz4: { mide: "cosechas", meta: 250000 },
  semillas1: { mide: "semillas", meta: 3 },
  semillas2: { mide: "semillas", meta: 6 },
  semillas3: { mide: "semillas", meta: 9 },
  mezcla1: { mide: "variado", meta: 3 },
  mezcla2: { mide: "variado", meta: 6 },
  parcelas1: { mide: "parcelas", meta: 9 },
  parcelas2: { mide: "parcelas", meta: 16 },
  rango1: { mide: "rango", meta: 10 },
  rango2: { mide: "rango", meta: RANGO_MAXIMO },
  forma1: { mide: "formas", meta: 1 },
  forma2: { mide: "formas", meta: 5 },
  forma3: { mide: "formas", meta: 10 },
  polos1: { mide: "polos", meta: 16 },
  voidy1: { mide: "voidy", meta: 10 },
  abono1: { mide: "abono", meta: 100 },
  molino1: { mide: "molino", meta: 50 },
  pacto1: { mide: "pactos", meta: 1 },
  pacto2: { mide: "pactos", meta: 4 },
  visita1: { mide: "visitas", meta: 1 },
  visita2: { mide: "visitas", meta: 25 },
  visita3: { mide: "visitas", meta: 100 },
  album1: { mide: "casillas", meta: 9 },
  album2: { mide: "casillas", meta: 18 },
  album3: { mide: "casillas", meta: 36 },
  pedido1: { mide: "pedidos", meta: 1 },
  pedido2: { mide: "pedidos", meta: 10 },
  pedido3: { mide: "pedidos", meta: 50 },
  fisura1: { mide: "cerradas", meta: 1 },
  fisura2: { mide: "cerradas", meta: 7 },
  fisura3: { mide: "cerradas", meta: 27 },
  fisura4: { mide: "cerradas", meta: 77 },
  ropa1: { mide: "prendas", meta: 13 },
};

export const DESBLOQUEOS_ROPA = Object.freeze({
  cabeza_paja: Object.freeze({ tipo: "inicio" }),
  cabeza_grineer: Object.freeze({ tipo: "cosecha", c: "G", meta: 1000 }),
  cabeza_corpus: Object.freeze({ tipo: "cosecha", c: "C", meta: 500 }),
  espalda_infestada: Object.freeze({ tipo: "cosecha", c: "I", meta: 250 }),
  cara_visor: Object.freeze({ tipo: "album", meta: 6 }),
  cabeza_excalibur: Object.freeze({ tipo: "formas", meta: 1 }),
  espalda_syandana: Object.freeze({ tipo: "formas", meta: 2 }),
  cabeza_lotus: Object.freeze({ tipo: "album", meta: 15 }),
  cara_narmer: Object.freeze({ tipo: "formas", meta: 4 }),
  cara_sentient: Object.freeze({ tipo: "formas", meta: 6 }),
  espalda_orokin: Object.freeze({ tipo: "formas", meta: 8 }),
  cabeza_techrot: Object.freeze({ tipo: "formas", meta: 10 }),
  espalda_scaldra: Object.freeze({ tipo: "formas", meta: 12 }),
});
export const ORDEN_ROPA = Object.freeze(Object.keys(DESBLOQUEOS_ROPA));
