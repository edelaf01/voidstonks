export function edadMs(valor, ahora = Date.now()) {
  const ts = typeof valor === "number" ? valor : typeof valor === "string" && valor ? Date.parse(valor) : NaN;
  if (!Number.isFinite(ts)) return null;
  return Math.max(0, ahora - ts);
}

export function formatDataAge(ageMs, t) {
  if (typeof ageMs !== "number" || !Number.isFinite(ageMs)) return null;
  if (ageMs < 3600000) {
    const n = Math.max(1, Math.floor(ageMs / 60000));
    return (t.dataFreshMin || "{n} min").replace("{n}", String(n));
  }
  if (ageMs < 86400000) {
    const n = Math.floor(ageMs / 3600000);
    return (t.dataFreshHour || "{n} h").replace("{n}", String(n));
  }
  const n = Math.floor(ageMs / 86400000);
  return (t.dataFreshDay || "{n} d").replace("{n}", String(n));
}
