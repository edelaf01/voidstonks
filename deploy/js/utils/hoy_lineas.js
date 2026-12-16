export const DISMISS_PREFIX = "voidstonks_hoy_descartes_";
export const MAX_POR_BLOQUE = 3;

export function recorta(lineas, ocultos, max = MAX_POR_BLOQUE) {
  return (lineas || [])
    .filter((l) => !ocultos?.has(l.id))
    .sort((a, b) => b.prioridad - a.prioridad)
    .slice(0, max);
}

export function limpiaDescartesAntiguos(storage, claveHoy, prefijo = DISMISS_PREFIX) {
  if (!storage) return 0;
  let borradas = 0;
  try {
    const aBorrar = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (typeof k === "string" && k.startsWith(prefijo) && k !== claveHoy) {
        aBorrar.push(k);
      }
    }
    for (const k of aBorrar) {
      storage.removeItem(k);
      borradas++;
    }
  } catch {
    return borradas;
  }
  return borradas;
}
