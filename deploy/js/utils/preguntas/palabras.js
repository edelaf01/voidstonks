export const PARECIDO_FIABLE = 0.8;
export const ERAS = ["lith", "meso", "neo", "axi", "requiem", "vanguard"];
const MAX_COMPARADAS = 64;

export const limpiaPregunta = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
export const raiz = (t) => (t.length > 3 && t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t);
export const trozos = (s) => {
  const n = limpiaPregunta(s);
  return n ? n.split(" ").map(raiz) : [];
};
export const conjunto = (s) => new Set(trozos(s));

function distanciaConCruce(a, b, max) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let anterior = [];
  let previa = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const fila = [i];
    for (let j = 1; j <= b.length; j++) {
      fila[j] = Math.min(fila[j - 1] + 1, previa[j] + 1, previa[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) fila[j] = Math.min(fila[j], anterior[j - 2] + 1);
    }
    anterior = previa;
    previa = fila;
  }
  return previa[b.length];
}

const erratasAdmitidas = (n) => (n <= 3 ? 0 : n <= 7 ? 1 : 2);

const comparadas = new Map();

export function parecidoPalabra(q, c) {
  if (q === c) return 1;
  if (Math.abs(q.length - c.length) > 2) return 0;
  let suyas = comparadas.get(q);
  if (!suyas) {
    if (comparadas.size >= MAX_COMPARADAS) comparadas.clear();
    comparadas.set(q, (suyas = new Map()));
  }
  let valor = suyas.get(c);
  if (valor === undefined) suyas.set(c, (valor = midePar(q, c)));
  return valor;
}

function midePar(q, c) {
  if (/\d/.test(q) || /\d/.test(c)) return 0;
  if (q.length > 4 && (q === `${c}e` || c === `${q}e`)) return 1;
  const max = erratasAdmitidas(Math.min(q.length, c.length));
  if (!max) return 0;
  const d = distanciaConCruce(q, c, max);
  if (d > max) return 0;
  return d === 1 ? PARECIDO_FIABLE : 0.6;
}
