export function normalizaMision(n) {
  const s = String(n || "").trim().replace(/\s+/g, " ").toUpperCase();
  return s || null;
}

export const platPorHora = (s) => (Number(s.plat) || 0) / (s.minutos / 60);

export function agrupaPorMision(sesiones = []) {
  const mapa = new Map();
  for (const s of Array.isArray(sesiones) ? sesiones : []) {
    if (s?.cerrada !== true || !Number.isFinite(s.minutos) || s.minutos <= 0 || !Number.isFinite(s.rondas) || s.rondas <= 0) continue;
    const mision = normalizaMision(s.mision);
    if (!mision) continue;
    if (!mapa.has(mision)) mapa.set(mision, []);
    mapa.get(mision).push(s);
  }
  return [...mapa.entries()].map(([mision, lista]) => ({ mision, sesiones: lista }));
}

export function rondasOptimas(grupoSesiones = [], { minimoSesiones = 3, margen = 0.05 } = {}) {
  const lista = Array.isArray(grupoSesiones) ? grupoSesiones : (grupoSesiones?.sesiones || []);
  const tramos = new Map();
  for (const s of lista) {
    if (!Number.isFinite(s?.rondas) || s.rondas <= 0 || !Number.isFinite(s?.minutos) || s.minutos <= 0) continue;
    if (!tramos.has(s.rondas)) tramos.set(s.rondas, []);
    tramos.get(s.rondas).push(platPorHora(s));
  }
  const tabla = [...tramos.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([rondas, valores]) => ({
      rondas,
      n: valores.length,
      platH: valores.reduce((a, b) => a + b, 0) / valores.length,
    }));
  let mejor = null;
  for (const tramo of tabla) {
    if (tramo.n < minimoSesiones) continue;
    if (!mejor || tramo.platH > mejor.platH * (1 + margen)) mejor = tramo;
  }
  return { tabla, recomendada: mejor ? mejor.rondas : null };
}

export function resumenMisiones(sesiones = []) {
  return agrupaPorMision(sesiones)
    .map(({ mision, sesiones: grupo }) => {
      const { tabla, recomendada } = rondasOptimas(grupo);
      const media = grupo.reduce((a, s) => a + platPorHora(s), 0) / grupo.length;
      return { mision, n: grupo.length, platH: Math.round(media), recomendada, tabla };
    })
    .sort((a, b) => b.n - a.n || a.mision.localeCompare(b.mision));
}
