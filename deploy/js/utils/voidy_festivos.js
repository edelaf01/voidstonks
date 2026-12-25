const DIA = 86400000;

const FECHAS = [
  ["halloween", 1026, 1102],
  ["navidad", 1218, 1230],
  ["anonuevo", 1231, 1231],
  ["anonuevo", 101, 102],
  ["reyes", 103, 107],
  ["valentin", 212, 215],
];

export const ANIMACIONES = {
  idle: { fila: 0, cuadros: 4, fps: 4 },
  walk: { fila: 1, cuadros: 6, fps: 9 },
  curious: { fila: 2, cuadros: 4, fps: 4 },
  work: { fila: 3, cuadros: 4, fps: 6 },
  panic: { fila: 5, cuadros: 4, fps: 9 },
  tf2_hats: { fila: 6, cuadros: 6, fps: 6 },
  point: { fila: 7, cuadros: 4, fps: 6 },
  jump: { fila: 8, cuadros: 5, fps: 10 },
  fall: { fila: 9, cuadros: 2, fps: 8 },
  land: { fila: 10, cuadros: 3, fps: 10 },
  sit: { fila: 11, cuadros: 4, fps: 3, posa: true },
  sleep: { fila: 12, cuadros: 4, fps: 2, posa: true },
  wave: { fila: 13, cuadros: 4, fps: 6 },
  xmas_idle: { fila: 14, cuadros: 4, fps: 4 },
  xmas_snow: { fila: 16, cuadros: 6, fps: 6 },
  xmas_gift: { fila: 17, cuadros: 4, fps: 6 },
  newyear: { fila: 18, cuadros: 6, fps: 6, posa: true },
  reyes: { fila: 19, cuadros: 6, fps: 5, posa: true },
  valentin: { fila: 20, cuadros: 6, fps: 5, posa: true },
  semanasanta: { fila: 21, cuadros: 4, fps: 4, posa: true },
  halloween_witch: { fila: 22, cuadros: 6, fps: 6, posa: true },
  halloween_ghost: { fila: 24, cuadros: 6, fps: 6 },
  halloween_pumpkin: { fila: 25, cuadros: 4, fps: 5 },
  rice_farm: { fila: 27, cuadros: 6, fps: 6 },
  sickle: { fila: 28, cuadros: 6, fps: 7 },
};

const GESTOS = ["jump", "fall", "land", "sit", "sleep", "wave", "point", "curious"];

const FILAS = {
  navidad: { walk: 15, gestos: 31 },
  anonuevo: { walk: 39, gestos: 40 },
  reyes: { walk: 48, gestos: 49 },
  valentin: { walk: 57, gestos: 58 },
  semanasanta: { walk: 66, gestos: 67 },
  halloween: { walk: 23, gestos: 75 },
  arroz: { walk: 29, gestos: 83 },
};

for (const [disfraz, { walk, gestos }] of Object.entries(FILAS)) {
  ANIMACIONES[`${disfraz}_idle`] = { fila: walk, cuadros: 1, fps: 1 };
  ANIMACIONES[`${disfraz}_walk`] = { ...ANIMACIONES.walk, fila: walk };
  GESTOS.forEach((gesto, i) => {
    ANIMACIONES[`${disfraz}_${gesto}`] = { ...ANIMACIONES[gesto], fila: gestos + i };
  });
}

const FAENA = ["rice_farm", "sickle"];
const siempre = (nombre) => ({ reposo: [nombre], tf2_hats: [nombre], celebra: [nombre] });

const ROPA = {
  halloween: { reposo: ["halloween_witch"], tf2_hats: ["halloween_ghost", "halloween_pumpkin"], celebra: ["halloween_witch"] },
  navidad: { reposo: ["xmas_idle"], tf2_hats: ["xmas_snow", "xmas_gift"], celebra: ["xmas_gift"] },
  anonuevo: siempre("newyear"),
  reyes: siempre("reyes"),
  valentin: siempre("valentin"),
  semanasanta: siempre("semanasanta"),
  arroz: { tf2_hats: FAENA },
};

const SUPLENTE = { reposo: "idle", celebra: "idle", work: "curious", panic: "curious" };

export function pascua(anio) {
  const a = anio % 19;
  const b = Math.floor(anio / 100);
  const c = anio % 100;
  const d = Math.floor(b / 4);
  const g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - d - g + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return new Date(anio, Math.floor(n / 31) - 1, (n % 31) + 1);
}

function esSemanaSanta(fecha) {
  const hoy = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
  const faltan = Math.round((pascua(fecha.getFullYear()) - hoy) / DIA);
  return faltan >= 0 && faltan <= 7;
}

export function fiestaDe(fecha, idioma) {
  const dia = (fecha.getMonth() + 1) * 100 + fecha.getDate();
  const fija = FECHAS.find(([, desde, hasta]) => dia >= desde && dia <= hasta);
  if (fija) return fija[0];
  return idioma === "es" && esSemanaSanta(fecha) ? "semanasanta" : "";
}

export const disfrazDe = (fecha, idioma, conPaja) => fiestaDe(fecha, idioma) || (conPaja ? "arroz" : "");

export function ropaDe(papel, disfraz, azar = Math.random) {
  const opciones = papel === "farmeo" ? FAENA : ROPA[disfraz]?.[papel];
  if (opciones) return opciones[Math.floor(azar() * opciones.length)];
  const vestido = `${disfraz}_${SUPLENTE[papel] || papel}`;
  if (ANIMACIONES[vestido]) return vestido;
  return ANIMACIONES[papel] ? papel : SUPLENTE[papel];
}
