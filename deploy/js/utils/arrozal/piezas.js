import { CULTIVOS } from "./reglas.js";

function leeFaccion(f, json) {
  const roles = Object.keys(json.paletteRoles);
  const capas = json.layerOrder.map((capa) => ({ capa, hoja: f.parts[capa].file, variantes: f.parts[capa].variants.length }));
  const animaciones = Object.fromEntries(Object.entries(f.animations).map(([nombre, { fps, steps }]) => [nombre, { fps, pasos: steps }]));
  const especial = Object.fromEntries(Object.entries(f.special.animations).map(([nombre, { row, frames, fps }]) => [nombre, { fila: row, fotogramas: frames, fps }]));
  return {
    capas,
    animaciones,
    especial: { hoja: f.special.file, animaciones: especial },
    muerte: { hoja: f.death.file, fotogramas: f.death.frames, fps: f.death.fps },
    paletas: json.paletteTiers.map((nivel) => roles.map((rol) => f.palettes[nivel][rol])),
  };
}

export function leeFacciones(json) {
  const facciones = {};
  for (const [c, { id }] of Object.entries(CULTIVOS)) {
    if (json.factions[id]) facciones[c] = leeFaccion(json.factions[id], json);
  }
  return { celda: json.cellSize[0], facciones };
}

export function eligePiezas(faccion, semilla) {
  let resto = semilla;
  return faccion.capas.map(({ capa, hoja, variantes }) => {
    const fila = resto % variantes;
    resto = Math.floor(resto / variantes);
    return { capa, hoja, fila };
  });
}

const tira = (hoja, fila, total) => Array.from({ length: total }, (_, columna) => [{ hoja, fila, columna, x: 0, y: 0 }]);

export function fotogramasDe(faccion, visita) {
  const { muerte, especial } = faccion;
  const res = { muerte: { fps: muerte.fps, cuadros: tira(muerte.hoja, 0, muerte.fotogramas) } };
  if (visita.especial) {
    for (const [nombre, { fila, fotogramas, fps }] of Object.entries(especial.animaciones)) {
      res[nombre] = { fps, cuadros: tira(especial.hoja, fila, fotogramas) };
    }
    return res;
  }
  const elegidas = eligePiezas(faccion, visita.semilla);
  for (const [nombre, { fps, pasos }] of Object.entries(faccion.animaciones)) {
    const cuadros = pasos.map((paso) => elegidas.map(({ capa, hoja, fila }) => {
      const [x, y] = paso.offsets[capa] ?? [0, 0];
      return { hoja, fila, columna: paso[capa] ?? 0, x, y };
    }));
    res[nombre] = { fps, cuadros };
  }
  return res;
}

export function cambiosDePaleta(faccion, paleta) {
  const [base, nueva] = [faccion.paletas[0], faccion.paletas[paleta]];
  const rgb = (h) => Number.parseInt(h.slice(1, 7), 16);
  return new Map(paleta ? base.map((h, i) => [rgb(h), rgb(nueva[i])]) : []);
}
