const CLAVES_PROHIBIDAS = new Set(["__proto__", "constructor", "prototype"]);

const claveReliquia = (name) => String(name || "").replace(/\s+Relic$/i, "").trim().toUpperCase();

const contadorDe = (valor) => (Number.isFinite(Number(valor)) ? Number(valor) : 0);

export function mapaReliquias(fuente) {
  const out = new Map();
  if (fuente instanceof Map) {
    for (const [k, e] of fuente) {
      if (k && e && e.count > 0) out.set(k, { name: e.name, count: e.count });
    }
    return out;
  }
  for (const item of Array.isArray(fuente) ? fuente : []) {
    const esTexto = typeof item === "string";
    const name = String(esTexto ? item : item?.name || "").trim();
    const k = claveReliquia(name);
    if (!k) continue;
    const raw = esTexto || item?.count === undefined ? 1 : Number(item.count);
    const count = Number.isFinite(raw) ? Math.floor(raw) : 0;
    if (count <= 0) continue;
    const prev = out.get(k);
    if (prev) prev.count += count;
    else out.set(k, { name, count });
  }
  return out;
}

export function clonaPiezas(obj) {
  const out = {};
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return out;
  for (const [k, v] of Object.entries(obj)) {
    if (!CLAVES_PROHIBIDAS.has(k)) out[k] = v;
  }
  return out;
}

export function validaReliquias(raw) {
  if (!Array.isArray(raw)) return null;
  const out = new Map();
  for (const item of raw) {
    let name;
    let count;
    if (typeof item === "string") {
      name = item.trim();
      count = 1;
    } else if (item && typeof item === "object" && !Array.isArray(item)) {
      if (typeof item.name !== "string") return null;
      name = item.name.trim();
      if (item.count !== undefined && (typeof item.count !== "number" || !Number.isInteger(item.count) || item.count < 0)) {
        return null;
      }
      count = item.count === undefined ? 1 : item.count;
    } else {
      return null;
    }
    const k = claveReliquia(name);
    if (!k) return null;
    if (count <= 0) continue;
    const prev = out.get(k);
    if (prev) prev.count += count;
    else out.set(k, { name, count });
  }
  return out;
}

export function validaPiezas(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!k.trim() || CLAVES_PROHIBIDAS.has(k)) return null;
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0) return null;
    out[k] = v;
  }
  return out;
}

export function mezclaReliquias(base, local, remoto) {
  const mBase = mapaReliquias(base);
  const mLocal = mapaReliquias(local);
  const mRemoto = mapaReliquias(remoto);
  const out = [];
  for (const [k, eLocal] of mLocal) {
    const cBase = mBase.get(k)?.count || 0;
    if (eLocal.count !== cBase) {
      out.push({ name: eLocal.name, count: eLocal.count });
    } else {
      const eRem = mRemoto.get(k);
      if (eRem) out.push({ name: eRem.name, count: eRem.count });
    }
  }
  for (const [k, eRem] of mRemoto) {
    if (mLocal.has(k)) continue;
    if (!mBase.has(k)) out.push({ name: eRem.name, count: eRem.count });
  }
  return out;
}

export function mezclaPiezas(base, local, remoto) {
  const b = base || {};
  const l = local || {};
  const r = remoto || {};
  const claves = new Set([...Object.keys(l), ...Object.keys(r), ...Object.keys(b)]);
  const out = {};
  for (const k of claves) {
    if (CLAVES_PROHIBIDAS.has(k)) continue;
    const enBase = Object.hasOwn(b, k);
    const enLocal = Object.hasOwn(l, k);
    const enRemoto = Object.hasOwn(r, k);
    const localCambio = enLocal !== enBase || (enLocal && l[k] !== b[k]);
    if (localCambio) {
      if (enLocal) out[k] = l[k];
    } else if (enRemoto) {
      out[k] = r[k];
    }
  }
  return out;
}

export function mismasReliquias(a, b) {
  const ma = mapaReliquias(a);
  const mb = mapaReliquias(b);
  if (ma.size !== mb.size) return false;
  for (const [k, ea] of ma) {
    if (mb.get(k)?.count !== ea.count) return false;
  }
  return true;
}

export function mismasPiezas(a, b) {
  const oa = a || {};
  const ob = b || {};
  const ka = Object.keys(oa);
  if (ka.length !== Object.keys(ob).length) return false;
  for (const k of ka) {
    if (!Object.hasOwn(ob, k) || oa[k] !== ob[k]) return false;
  }
  return true;
}

export function preparaDeshacer(antes, despues) {
  if (Array.isArray(antes) || Array.isArray(despues)) {
    const mAntes = mapaReliquias(antes);
    const mDespues = mapaReliquias(despues);
    const cambios = [];
    for (const k of new Set([...mAntes.keys(), ...mDespues.keys()])) {
      const eA = mAntes.get(k);
      const eD = mDespues.get(k);
      const cA = eA?.count || 0;
      const cD = eD?.count || 0;
      if (cA === cD) continue;
      cambios.push({ k, nombre: eA?.name || eD.name, delta: cA - cD });
    }
    return (actual) => {
      const mActual = mapaReliquias(actual);
      for (const { k, nombre, delta } of cambios) {
        const e = mActual.get(k);
        const nuevo = Math.max(0, (e?.count || 0) + delta);
        if (nuevo > 0) mActual.set(k, { name: e?.name || nombre, count: nuevo });
        else mActual.delete(k);
      }
      return [...mActual.values()];
    };
  }

  const a = antes || {};
  const d = despues || {};
  const cambios = [];
  for (const k of new Set([...Object.keys(a), ...Object.keys(d)])) {
    if (CLAVES_PROHIBIDAS.has(k)) continue;
    const enA = Object.hasOwn(a, k);
    const vA = enA ? a[k] : undefined;
    const enD = Object.hasOwn(d, k);
    const vD = enD ? d[k] : undefined;
    if (enA === enD && vA === vD) continue;
    cambios.push({ k, enA, vA, enD, vD });
  }
  return (actual) => {
    const out = clonaPiezas(actual);
    for (const { k, enA, vA, enD, vD } of cambios) {
      const enAct = Object.hasOwn(out, k);
      const vAct = enAct ? out[k] : undefined;
      if (enAct === enD && vAct === vD) {
        if (enA) out[k] = vA;
        else delete out[k];
      } else {
        const nuevo = Math.max(0, contadorDe(vAct) + contadorDe(vA) - contadorDe(vD));
        if (nuevo === 0 && (!enA || !enAct)) delete out[k];
        else out[k] = nuevo;
      }
    }
    return out;
  };
}
