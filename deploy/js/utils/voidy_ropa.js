export const CELDA_PIEZA = 32;
export const OFFSET_VOIDY = Object.freeze([4, 8]);
export const HUECOS_ROPA = Object.freeze(["cabeza", "cara", "espalda"]);
export const ORDEN_CAPAS = Object.freeze(["espalda", "cara", "cabeza"]);
export const ROPA_VACIA = Object.freeze({ cabeza: null, cara: null, espalda: null });
export const ROPA_PADDY = Object.freeze({ cabeza: "cabeza_paja", cara: null, espalda: null });

const LISTA_PIEZAS = [
  { id: "cabeza_excalibur", hueco: "cabeza", capa: "delante", fotogramas: 4, fps: 4 },
  { id: "cabeza_grineer", hueco: "cabeza", capa: "delante", fotogramas: 4, fps: 4 },
  { id: "cabeza_corpus", hueco: "cabeza", capa: "delante", fotogramas: 4, fps: 4 },
  { id: "cabeza_lotus", hueco: "cabeza", capa: "delante", fotogramas: 4, fps: 4 },
  { id: "cabeza_techrot", hueco: "cabeza", capa: "delante", fotogramas: 4, fps: 8 },
  { id: "cabeza_paja", hueco: "cabeza", capa: "delante", fotogramas: 4, fps: 0 },
  { id: "cara_narmer", hueco: "cara", capa: "delante", fotogramas: 4, fps: 4 },
  { id: "cara_visor", hueco: "cara", capa: "delante", fotogramas: 4, fps: 6 },
  { id: "cara_sentient", hueco: "cara", capa: "delante", fotogramas: 4, fps: 4 },
  { id: "espalda_syandana", hueco: "espalda", capa: "detras", fotogramas: 4, fps: 6 },
  { id: "espalda_infestada", hueco: "espalda", capa: "detras", fotogramas: 4, fps: 5 },
  { id: "espalda_orokin", hueco: "espalda", capa: "detras", fotogramas: 4, fps: 4 },
  { id: "espalda_scaldra", hueco: "espalda", capa: "detras", fotogramas: 4, fps: 5 },
];

export const PIEZAS_ROPA = Object.freeze(
  Object.fromEntries(
    LISTA_PIEZAS.map((p) => [
      p.id,
      Object.freeze({
        ...p,
        archivo: `piezas/${p.id}.png`,
        icono: `iconos/${p.id}.png`,
      }),
    ]),
  ),
);

export const ANCLAS_APP = Object.freeze({
  0: [[0, 0], [0, 1], [0, 0], [0, 0]],
  1: [[0, 0], [0, 1], [0, -1], [0, 0], [0, 1], [0, -1]],
  2: [[-2, 0], [-2, 1], [-2, 0], [-2, 0]],
  3: [[-4, 0], [-4, 0], [-4, 1], [-4, 0]],
  5: [[-1, 0], [-2, -2], [0, -2], [-1, 1]],
  6: [[0, 1], [1, 1], [2, 2], [0, 1], [-1, 1], [-2, 2]],
  7: [[-3, 0], [-3, 0], [-3, 1], [-3, 0]],
  8: [[0, 2], [0, -2], [0, -4], [0, -5], [0, -4]],
  9: [[0, -4], [-1, -5]],
  10: [[0, 3], [0, -2], [0, 0]],
  11: [[-2, -2], [-2, -1], [-2, -2], [-2, -2]],
  12: [[-1, 1], [-1, 1], [-1, 2], [-1, 2]],
  13: [[-1, 0], [-1, -1], [-1, 0], [-1, 0]],
});

export const CORTE_TORRE = Object.freeze([9, 9, 10, 9, 9, 10]);

export const ALTO_CABEZA = Object.freeze({
  cabeza_excalibur: -1,
  cabeza_grineer: 2,
  cabeza_corpus: -3,
  cabeza_lotus: -1,
  cabeza_techrot: 0,
  cabeza_paja: 2,
});

export const ANCLAS_PADDY= Object.freeze({
  0: [[-2, 1], [-2, 2], [-2, 2], [-2, 0], [-2, -1], [-2, 0]],
  1: [[-4, 0], [-4, 1], [-4, 0], [-4, 1], [-4, 0], [-4, 0]],
  2: [[-2, 0], [-2, 1], [-2, -1], [-2, 0], [-2, 1], [-2, -1]],
});

export const anclaDe = (tabla, fila, cuadro) => tabla[fila]?.[cuadro] ?? null;

export const cuadroDePieza = (pieza, tiempoMs, quieto = false) =>
  quieto || !pieza?.fps ? 0 : Math.floor((tiempoMs * pieza.fps) / 1000) % pieza.fotogramas;

export function normalizaRopa(datos) {
  if (!datos || typeof datos !== "object" || Array.isArray(datos)) return null;
  const limpia = {};
  for (const hueco of HUECOS_ROPA) {
    const id = datos[hueco];
    limpia[hueco] = typeof id === "string" && PIEZAS_ROPA[id]?.hueco === hueco ? id : null;
  }
  return limpia;
}

export const piezasPuestas = (ropa) =>
  ORDEN_CAPAS.map((hueco) => PIEZAS_ROPA[ropa?.[hueco]]).filter(Boolean);
