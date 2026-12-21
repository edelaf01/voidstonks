const MS_SEMANA = 7 * 86400000;

export function inicioSemana(ms = Date.now()) {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
}

export function finSemana(ms = Date.now()) {
  return inicioSemana(ms) + MS_SEMANA;
}

export function semanasDesde(isoLunes, ms = Date.now()) {
  return Math.floor((ms - Date.parse(isoLunes)) / MS_SEMANA);
}

export function indiceCiclo(isoLunes, base, n, ms = Date.now()) {
  return (((base + semanasDesde(isoLunes, ms)) % n) + n) % n;
}
