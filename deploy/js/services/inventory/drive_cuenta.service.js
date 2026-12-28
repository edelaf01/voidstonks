import { CLAVE_ARROZAL, CLAVE_ARROZAL_SYNC } from "../../utils/arrozal/sync_partida.js";
import { validaReliquias, validaPiezas } from "../../utils/inventory/cambios_inventario.js";
import { validaArcanos } from "../../utils/inventory/arcanos_inventario.js";
import { validateRankedArcanes, cloneRankedArcanes } from "../../utils/inventory/ranked_arcanes.js";

export const CLAVE_SYNC_COPIA = "vs_drive_sync_copia";
export const CLAVE_SYNC_OTRA_CUENTA = "vs_drive_otra_cuenta";

function generaIdDispositivo() {
  const bytes = new Uint8Array(12);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function creaCuentaDrive({
  cliente,
  pideConReintentoAuth,
  storage,
  leeEstado,
  aplicaInventario,
  avisaGancho,
  reiniciaArrozal,
  puedeResolver,
  trasResolver,
  desconectarSinRevocar,
  estaConectado,
} = {}) {
  let metaMemoria = null;
  let comprobada = false;
  let cuentaPendiente = null;
  let respaldoPendiente = null;
  const oyentesCopia = new Set();

  function leeMeta() {
    if (metaMemoria) return structuredClone(metaMemoria);
    try {
      const crudo = storage()?.getItem(CLAVE_SYNC_COPIA);
      if (!crudo) return null;
      const d = JSON.parse(crudo);
      if (!d || typeof d !== "object" || Array.isArray(d)) return null;
      return d;
    } catch (e) {
      console.warn("[sync] copia local ilegible:", e);
      return null;
    }
  }

  function guardaMeta(meta, { enMemoria = true } = {}) {
    try {
      const st = storage();
      const texto = JSON.stringify(meta);
      if (st && st.getItem(CLAVE_SYNC_COPIA) !== texto) st.setItem(CLAVE_SYNC_COPIA, texto);
      metaMemoria = null;
      return true;
    } catch (e) {
      if (enMemoria) metaMemoria = structuredClone(meta);
      console.warn("[sync] no se pudo guardar copia local:", e);
      return false;
    }
  }

  function aseguraMeta() {
    const actual = leeMeta();
    if (actual?.dispositivo) return actual;
    const nueva = {
      dispositivo: generaIdDispositivo(),
      archivoPropioId: null,
      conectado: false,
      copia: null,
      cuenta: null,
    };
    guardaMeta(nueva);
    return nueva;
  }

  function leeCopiaAnterior() {
    try {
      const crudo = storage()?.getItem(CLAVE_SYNC_OTRA_CUENTA);
      if (!crudo) return null;
      const d = JSON.parse(crudo);
      if (!d || typeof d !== "object" || Array.isArray(d)) return null;
      if (d.cuenta !== null && (typeof d.cuenta !== "string" || !d.cuenta.trim())) return null;
      if (d.arrozal !== null && typeof d.arrozal !== "string") return null;
      const rel = validaReliquias(d.inventory);
      const prime = validaPiezas(d.primeInventory);
      const arcanes = d.arcaneInventory !== undefined ? validaArcanos(d.arcaneInventory) : {};
      const rankedArcanes = d.rankedArcanes !== undefined ? validateRankedArcanes(d.rankedArcanes) : {};
      if (!rel || !prime || !arcanes || !rankedArcanes) return null;
      return {
        cuenta: d.cuenta === null ? null : d.cuenta.trim(),
        inventory: [...rel.values()],
        primeInventory: prime,
        arcaneInventory: arcanes,
        rankedArcanes,
        arrozal: d.arrozal,
        parcial: d.parcial === true,
      };
    } catch (e) {
      console.warn("[sync-cuenta] copia anterior ilegible:", e);
      return null;
    }
  }

  const hayCopiaAnterior = () => Boolean(leeCopiaAnterior());

  function notificaCopiaAnterior() {
    const hay = hayCopiaAnterior();
    for (const fn of oyentesCopia) fn(hay);
  }

  function invalida() {
    comprobada = false;
    cuentaPendiente = null;
    respaldoPendiente = null;
  }

  async function comprobar(cortada = () => false) {
    if (comprobada) return { estado: "ok" };
    const r = await pideConReintentoAuth(() => cliente.cuenta());
    if (cortada()) return { estado: "cortada" };
    if (!r.ok) return { estado: "error", res: r };

    const id = r.id;
    const meta = aseguraMeta();
    if (meta.cuenta) {
      if (meta.cuenta === id) {
        comprobada = true;
        cuentaPendiente = null;
        return { estado: "ok" };
      }
      comprobada = false;
      cuentaPendiente = id;
      return { estado: "otra_cuenta" };
    }

    if (meta.archivoPropioId) {
      const m = await pideConReintentoAuth(() => cliente.meta(meta.archivoPropioId));
      if (cortada()) return { estado: "cortada" };
      if (m.status === 404) {
        comprobada = false;
        cuentaPendiente = id;
        return { estado: "otra_cuenta" };
      }
      if (!m.ok) return { estado: "error", res: m };
    }

    const actual = aseguraMeta();
    actual.cuenta = id;
    guardaMeta(actual);
    comprobada = true;
    cuentaPendiente = null;
    return { estado: "ok" };
  }

  async function resuelveCuenta(eleccion) {
    if (eleccion !== "cuenta" && eleccion !== "juntar") return { ok: false };
    if (!puedeResolver() || !cuentaPendiente) return { ok: false };
    const st = storage();
    if (!st) return { ok: false };

    const metaAntes = aseguraMeta();
    const cuentaAnterior = metaAntes.cuenta || null;
    let prevArzSync = null;
    let previaOtra = null;
    let arrozalCrudo = null;
    try {
      prevArzSync = st.getItem(CLAVE_ARROZAL_SYNC);
      if (!respaldoPendiente) {
        arrozalCrudo = st.getItem(CLAVE_ARROZAL) ?? null;
        previaOtra = st.getItem(CLAVE_SYNC_OTRA_CUENTA);
      }
    } catch (e) {
      console.warn("[sync-cuenta] no se pudo leer datos para copia anterior:", e);
      return { ok: false };
    }

    let copia = respaldoPendiente;
    let guardoOtra = false;
    if (!copia) {
      const { inventory, primeInventory, arcaneInventory = {}, rankedArcanes = {} } = leeEstado();
      const anteriorGuardada = leeCopiaAnterior();
      const invVacio = inventory.length === 0
        && Object.keys(primeInventory).length === 0
        && Object.keys(arcaneInventory).length === 0
        && Object.keys(rankedArcanes).length === 0;
      const mismoRespaldo = anteriorGuardada && anteriorGuardada.cuenta === cuentaAnterior
        && (anteriorGuardada.parcial || (invVacio && arrozalCrudo === null));
      if (mismoRespaldo) {
        copia = {
          cuenta: anteriorGuardada.cuenta,
          inventory: anteriorGuardada.inventory,
          primeInventory: anteriorGuardada.primeInventory,
          arcaneInventory: anteriorGuardada.arcaneInventory || {},
          rankedArcanes: anteriorGuardada.rankedArcanes || {},
          arrozal: anteriorGuardada.arrozal,
        };
      } else {
        copia = {
          cuenta: cuentaAnterior,
          inventory: structuredClone(inventory),
          primeInventory: structuredClone(primeInventory),
          arcaneInventory: structuredClone(arcaneInventory),
          rankedArcanes: cloneRankedArcanes(rankedArcanes),
          arrozal: arrozalCrudo,
        };
        try {
          st.setItem(CLAVE_SYNC_OTRA_CUENTA, JSON.stringify(copia));
          guardoOtra = true;
        } catch (e) {
          console.warn("[sync-cuenta] no se pudo guardar copia anterior:", e);
          return { ok: false };
        }
      }
    }

    let invVaciado = false;
    let arzVaciado = false;
    let arzReiniciado = false;

    const revierte = () => {
      let limpio = true;
      if (arzVaciado && copia.arrozal !== null) {
        try {
          st.setItem(CLAVE_ARROZAL, copia.arrozal);
        } catch (e) {
          limpio = false;
          console.warn("[sync-cuenta] no se pudo revertir partida:", e);
        }
      }
      if (invVaciado) {
        const okInv = aplicaInventario({
          inventory: copia.inventory,
          primeInventory: copia.primeInventory,
          arcaneInventory: copia.arcaneInventory,
          rankedArcanes: copia.rankedArcanes,
        }) !== false;
        if (!okInv) limpio = false;
      }
      if (arzReiniciado) {
        try {
          if (prevArzSync === null) st.removeItem(CLAVE_ARROZAL_SYNC);
          else st.setItem(CLAVE_ARROZAL_SYNC, prevArzSync);
        } catch (e) {
          console.warn("[sync-cuenta] no se pudo revertir reloj de partida:", e);
        }
      }
      if (limpio && guardoOtra) {
        try {
          if (previaOtra === null) st.removeItem(CLAVE_SYNC_OTRA_CUENTA);
          else st.setItem(CLAVE_SYNC_OTRA_CUENTA, previaOtra);
        } catch (e) {
          console.warn("[sync-cuenta] no se pudo revertir copia anterior:", e);
        }
      } else if (!limpio) {
        respaldoPendiente = copia;
        try {
          st.setItem(CLAVE_SYNC_OTRA_CUENTA, JSON.stringify({ ...copia, parcial: true }));
        } catch (e) {
          console.warn("[sync-cuenta] no se pudo marcar copia parcial:", e);
        }
        notificaCopiaAnterior();
      }
      return { ok: false };
    };

    if (eleccion === "cuenta") {
      if (aplicaInventario({ inventory: [], primeInventory: {}, arcaneInventory: {}, rankedArcanes: {} }) === false) return revierte();
      invVaciado = true;
      try {
        st.removeItem(CLAVE_ARROZAL);
        arzVaciado = true;
      } catch (e) {
        console.warn("[sync-cuenta] no se pudo vaciar partida local:", e);
        return revierte();
      }
      if (!reiniciaArrozal({ sucia: false, esperaComprobacion: true })) return revierte();
      arzReiniciado = true;
    } else {
      if (!reiniciaArrozal({ sucia: Boolean(copia.arrozal), esperaComprobacion: !copia.arrozal })) return revierte();
      arzReiniciado = true;
    }

    const metaNueva = {
      ...metaAntes,
      cuenta: cuentaPendiente,
      copia: null,
      archivoPropioId: null,
      pendiente: false,
    };
    if (!guardaMeta(metaNueva, { enMemoria: false })) return revierte();

    comprobada = true;
    cuentaPendiente = null;
    respaldoPendiente = null;
    if (eleccion === "cuenta") avisaGancho("arrozal-cambiada");
    notificaCopiaAnterior();
    await trasResolver();
    return { ok: true };
  }

  async function recuperaAnterior() {
    const st = storage();
    const copia = leeCopiaAnterior();
    if (!st || !copia) return { ok: false };

    await desconectarSinRevocar();
    if (estaConectado()) return { ok: false };

    const invOk = aplicaInventario({
      inventory: copia.inventory,
      primeInventory: copia.primeInventory,
      arcaneInventory: copia.arcaneInventory,
      rankedArcanes: copia.rankedArcanes,
    }) !== false;

    let arzOk = true;
    try {
      if (copia.arrozal === null) st.removeItem(CLAVE_ARROZAL);
      else st.setItem(CLAVE_ARROZAL, copia.arrozal);
    } catch (e) {
      arzOk = false;
      console.warn("[sync-cuenta] no se pudo restaurar partida:", e);
    }

    const arzMetaOk = reiniciaArrozal({ sucia: false, esperaComprobacion: true });
    if (arzOk) avisaGancho("arrozal-cambiada");

    const meta = aseguraMeta();
    meta.cuenta = copia.cuenta;
    meta.conectado = false;
    meta.copia = null;
    meta.archivoPropioId = null;
    meta.pendiente = false;
    const metaOk = guardaMeta(meta, { enMemoria: false });

    if (!invOk || !arzOk || !arzMetaOk || !metaOk) return { ok: false };

    try {
      st.removeItem(CLAVE_SYNC_OTRA_CUENTA);
    } catch (e) {
      console.warn("[sync-cuenta] no se pudo borrar copia anterior:", e);
      return { ok: false };
    }
    notificaCopiaAnterior();
    return { ok: true };
  }

  const suscribeCopiaAnterior = (fn) => {
    oyentesCopia.add(fn);
    return () => oyentesCopia.delete(fn);
  };

  return {
    leeMeta,
    guardaMeta,
    aseguraMeta,
    estaComprobada: () => comprobada,
    tienePendiente: () => Boolean(cuentaPendiente),
    invalida,
    comprobar,
    interfaz: {
      resuelveCuenta,
      hayCopiaAnterior,
      recuperaAnterior,
      suscribeCopiaAnterior,
      puedeResolverCuenta: () => Boolean(puedeResolver() && cuentaPendiente),
    },
  };
}
