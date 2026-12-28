function buildCatalogMap(staticData) {
  const map = new Map();
  for (const v of staticData?.vendedores ?? []) {
    const groups = [v?.ciclo, v?.fijos, v?.posible];
    for (const group of groups) {
      if (!Array.isArray(group)) continue;
      for (const item of group) {
        if (item?.uniqueName && !map.has(item.uniqueName)) map.set(item.uniqueName, item);
      }
    }
  }
  return map;
}

function normalizeName(rawName, fallback) {
  if (rawName && typeof rawName === "object" && !Array.isArray(rawName)) {
    const en = typeof rawName.en === "string" && rawName.en.trim() ? rawName.en.trim() : fallback?.en || "";
    const es = typeof rawName.es === "string" && rawName.es.trim() ? rawName.es.trim() : fallback?.es || en;
    return { en: en || es, es: es || en };
  }
  if (typeof rawName === "string" && rawName.trim()) {
    const text = rawName.trim();
    return { en: fallback?.en || text, es: fallback?.es || text };
  }
  return fallback ? { en: fallback.en || fallback.es || "", es: fallback.es || fallback.en || "" } : { en: "", es: "" };
}

export function normalizeWorkerVendorItem(item, catalogMap) {
  if (!item || typeof item !== "object" || typeof item.uniqueName !== "string") return null;
  const base = catalogMap instanceof Map ? catalogMap.get(item.uniqueName) : null;
  const out = {
    ...(base ? { ...base } : {}),
    uniqueName: item.uniqueName,
    nombre: normalizeName(item.name ?? item.nombre, base?.nombre),
  };
  if (Number.isInteger(item.cantidad) && item.cantidad > 0) out.cantidad = item.cantidad;
  if (Number.isInteger(item.limit) && item.limit > 0) out.limiteSemanal = item.limit;
  else if (Number.isInteger(item.limiteSemanal) && item.limiteSemanal > 0) out.limiteSemanal = item.limiteSemanal;
  if (Number.isInteger(item.duracionDias) && item.duracionDias > 0) out.duracionDias = item.duracionDias;
  if (Array.isArray(item.costs) && item.costs.length > 0) {
    out.costs = item.costs;
    if (!out.coste && item.costs.length === 1) {
      const only = item.costs[0];
      out.coste = {
        cantidad: only.amount,
        moneda: typeof only.resource === "string"
          ? { en: only.resource, es: only.resource }
          : only.resource,
      };
    }
  }
  return out;
}

export function mergeWeeklyVendorsData(staticData, workerDoc) {
  if (!staticData || !Array.isArray(staticData.vendedores)) return staticData;
  const workerVendors = workerDoc?.vendors;
  if (!workerVendors || typeof workerVendors !== "object" || Array.isArray(workerVendors)) {
    return staticData;
  }
  const catalogMap = buildCatalogMap(staticData);
  const vendedores = staticData.vendedores.map((vendor) => {
    if (!vendor || typeof vendor !== "object" || !Object.hasOwn(workerVendors, vendor.id)) return vendor;
    const entry = workerVendors[vendor.id];
    if (!entry || typeof entry !== "object") return vendor;
    if (entry.stale === false && Array.isArray(entry.items) && entry.items.length > 0) {
      const enriched = entry.items
        .map((it) => normalizeWorkerVendorItem(it, catalogMap))
        .filter(Boolean);
      if (!enriched.length) return vendor;
      return {
        ...vendor,
        provisional: false,
        confirmado: true,
        pendienteSemana: false,
        semanaConfirmada: entry.weekStartUtc,
        capturadoEn: entry.capturedAtUtc ?? null,
        rotacionConfirmada: enriched,
      };
    }
    if (entry.stale === true) {
      return {
        ...vendor,
        pendienteSemana: true,
      };
    }
    return vendor;
  });
  return { ...staticData, vendedores };
}
