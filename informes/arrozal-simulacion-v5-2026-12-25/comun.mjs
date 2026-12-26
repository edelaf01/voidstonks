export const MIN = 60000;
export const HORA = 60 * MIN;
export const DIA = 24 * HORA;

export const PERFILES = {
  normal: { ratos: [0, 8, 16], minutos: 31, primera: 45 },
  activo: { ratos: [0, 3, 6, 9, 12, 14], minutos: 40, primera: 90 },
  casual: { ratos: [0, 10], minutos: 10, primera: 20 },
  ausente: { ratos: [0], minutos: 5, primera: 10, cada: 2 },
};

export function creaAzar(semilla) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function iteraSesiones(perfil, dias) {
  const lista = [];
  for (let d = 0; d < dias; d += perfil.cada ?? 1) {
    for (const h of perfil.ratos) {
      const ini = d * DIA + h * HORA;
      const minutos = d === 0 && h === 0 ? Math.max(perfil.minutos, perfil.primera ?? 0) : perfil.minutos;
      lista.push({ ini, fin: ini + minutos * MIN });
    }
  }
  return lista;
}

export function mediana(lista) {
  const l = lista.filter((x) => x !== null && x !== undefined && Number.isFinite(x)).sort((a, b) => a - b);
  if (!l.length) return null;
  return l[Math.floor(l.length / 2)];
}

export function fmtTiempo(ms) {
  if (ms === null || ms === undefined) return "no llega";
  if (ms < HORA) return `${(ms / MIN).toFixed(1).replace(".", ",")} min`;
  if (ms < 2 * DIA) return `${(ms / HORA).toFixed(1).replace(".", ",")} h`;
  return `${(ms / DIA).toFixed(1).replace(".", ",")} d`;
}

export function fmtNum(x) {
  if (x === null || x === undefined) return "-";
  if (x < 1000) return x.toFixed(x < 10 ? 2 : 0).replace(".", ",");
  return x.toExponential(2).replace(".", ",").replace("e+", "e");
}
