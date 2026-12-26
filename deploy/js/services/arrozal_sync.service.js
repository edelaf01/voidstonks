import { avisa, escucha } from "../utils/ganchos.js";
import {
  VERSION_SYNC_ARROZAL,
  PREFIJO_ARCHIVO_ARZ,
  CLAVE_ARROZAL,
  CLAVE_ARROZAL_SYNC,
  CLAVE_ARROZAL_OTRA,
  validaReloj,
  validaSobrePartida,
  comparaRelojes,
  uneRelojes,
  incrementaReloj,
  eligeCandidato,
} from "../utils/arrozal/sync_partida.js";

export const SUBIDA_PARTIDA_MS = 3 * 60 * 1000;
const VENTANA_INICIO_MS = 15 * 1000;
const MAX_BYTES = 1024 * 1024;

export function creaSyncArrozal({
  cliente,
  pideConReintentoAuth = (fn) => fn(),
  storage = () => globalThis.localStorage,
  ahora = () => Date.now(),
  reloj = ahora,
  escuchaGancho = escucha,
  avisaGancho = avisa,
  emiteAviso = () => {},
  registraSubida = () => {},
  cargaPartida = () => import("../utils/arrozal/partida.js"),
  pideSubidaForzada = () => Promise.resolve(),
} = {}) {
  let inicioVentana = ahora();
  let primeraComprobacion = false;
  let guardadoEnArranque = false;
  let contadorGuardados = 0;
  let ultimoEnvio = 0;
  let archivoPropioId = null;
  let versionFutura = false;
  let choquePendiente = null;
  let metaMemoria = null;
  let moduloPartida = null;
  let crudoInicial = null;
  let teniaMetaAlInicio = false;
  let inicialValidada = false;
  let huboGuardadoReal = false;
  const conocidos = new Map();
  const malosAvisados = new Set();
  const oyentesChoque = new Set();
  const oyentesOtra = new Set();
  const desuscripciones = [];

  const nombrePropio = (disp) => `${PREFIJO_ARCHIVO_ARZ}${disp}.json`;
  const obtienePartida = () => (moduloPartida ??= cargaPartida());

  function leeCrudoLocal() {
    try {
      return storage()?.getItem(CLAVE_ARROZAL) || null;
    } catch (e) {
      console.warn("[sync-arrozal] no se pudo leer partida local:", e);
      return null;
    }
  }

  function leeMeta() {
    if (metaMemoria) return structuredClone(metaMemoria);
    try {
      const crudo = storage()?.getItem(CLAVE_ARROZAL_SYNC);
      if (!crudo) return null;
      const d = JSON.parse(crudo);
      if (!d || typeof d !== "object" || Array.isArray(d)) return null;
      const r = validaReloj(d.reloj, { permiteVacio: true });
      if (!r) return null;
      return { reloj: r, sucia: Boolean(d.sucia) };
    } catch (e) {
      console.warn("[sync-arrozal] metadatos ilegibles:", e);
      return null;
    }
  }

  function guardaMeta(meta, { enMemoria = true } = {}) {
    const limpia = { reloj: { ...meta.reloj }, sucia: Boolean(meta.sucia) };
    try {
      const st = storage();
      const texto = JSON.stringify(limpia);
      if (st && st.getItem(CLAVE_ARROZAL_SYNC) !== texto) st.setItem(CLAVE_ARROZAL_SYNC, texto);
      metaMemoria = null;
      return true;
    } catch (e) {
      if (enMemoria) metaMemoria = limpia;
      console.warn("[sync-arrozal] no se pudo guardar metadatos:", e);
      return false;
    }
  }

  function aseguraMeta() {
    return leeMeta() || { reloj: {}, sucia: false };
  }

  function notificaChoque() {
    const actual = choque();
    for (const fn of oyentesChoque) fn(actual);
  }

  function notificaOtra() {
    const hay = hayOtra();
    for (const fn of oyentesOtra) fn(hay);
  }

  function avisaArchivoMalo(id, modifiedTime) {
    const clave = `${id}:${modifiedTime || ""}`;
    if (malosAvisados.has(clave)) return;
    malosAvisados.add(clave);
    emiteAviso({ tipo: "archivo_malo" });
  }

  function marcaVersionFutura() {
    if (versionFutura) return;
    versionFutura = true;
    emiteAviso({ tipo: "version_futura" });
  }

  function marcaSucia() {
    huboGuardadoReal = true;
    const meta = aseguraMeta();
    if (!meta.sucia) {
      meta.sucia = true;
      guardaMeta(meta);
    }
  }

  function finComprobacion(adopto) {
    if (primeraComprobacion) return;
    primeraComprobacion = true;
    inicioVentana = null;
    const habia = guardadoEnArranque;
    guardadoEnArranque = false;
    if (!adopto && habia) marcaSucia();
  }

  function alGuardar() {
    contadorGuardados++;
    if (!primeraComprobacion && (inicioVentana === null || ahora() - inicioVentana < VENTANA_INICIO_MS)) {
      guardadoEnArranque = true;
      return;
    }
    guardadoEnArranque = false;
    marcaSucia();
  }

  function alOcultar() {
    if (guardadoEnArranque) {
      guardadoEnArranque = false;
      marcaSucia();
    }
    if (choquePendiente || aseguraMeta().sucia) return;
    primeraComprobacion = false;
    inicioVentana = null;
  }

  function alMostrar() {
    if (!primeraComprobacion && inicioVentana === null) {
      inicioVentana = ahora();
    }
  }

  function alPerder() {
    inicialValidada = true;
    crudoInicial = null;
    guardaMeta({ reloj: {}, sucia: false });
  }

  function revisaEstadoInicial() {
    const crudo = leeCrudoLocal();
    const meta = leeMeta();
    if (!crudo) {
      inicialValidada = true;
      if (meta) guardaMeta({ reloj: {}, sucia: false });
      return;
    }
    let objeto = null;
    try {
      const parsed = JSON.parse(crudo);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) objeto = parsed;
    } catch (e) {
      console.warn("[sync-arrozal] partida local ilegible al iniciar:", e);
    }
    if (!objeto) {
      inicialValidada = true;
      if (meta) guardaMeta({ reloj: {}, sucia: false });
      return;
    }
    crudoInicial = crudo;
    teniaMetaAlInicio = Boolean(meta);
  }

  async function validaInicial() {
    if (inicialValidada) return;
    const { abrePartida, esPartidaFutura } = await obtienePartida();
    if (inicialValidada) return;
    inicialValidada = true;
    const texto = crudoInicial;
    crudoInicial = null;
    if (!texto || esPartidaFutura(texto)) return;
    if (!abrePartida(texto)) {
      guardaMeta({ reloj: {}, sucia: huboGuardadoReal });
      return;
    }
    if (!teniaMetaAlInicio && !leeMeta()) {
      guardaMeta({ reloj: {}, sucia: true });
    }
  }

  async function descargaYValida(archivo, cortada) {
    if (archivo.size > MAX_BYTES) {
      avisaArchivoMalo(archivo.id, archivo.modifiedTime);
      return { ok: false, motivo: "invalido" };
    }
    const r = await pideConReintentoAuth(() => cliente.descargar(archivo.id));
    if (cortada()) return { ok: false, motivo: "cortada" };
    if (!r.ok) {
      if (r.demasiadoGrande) {
        avisaArchivoMalo(archivo.id, archivo.modifiedTime);
        return { ok: false, motivo: "invalido" };
      }
      return { ok: false, motivo: "error", res: r };
    }
    const v = validaSobrePartida(r.texto);
    if (!v.ok) {
      if (v.motivo === "version_futura") return v;
      avisaArchivoMalo(archivo.id, archivo.modifiedTime);
      return { ok: false, motivo: "invalido" };
    }
    const { abrePartida, esPartidaFutura } = await obtienePartida();
    if (cortada()) return { ok: false, motivo: "cortada" };
    const textoPartida = JSON.stringify(v.datos.partida);
    const partida = abrePartida(textoPartida);
    if (!partida) {
      if (esPartidaFutura(textoPartida)) return { ok: false, motivo: "version_futura" };
      avisaArchivoMalo(archivo.id, archivo.modifiedTime);
      return { ok: false, motivo: "invalido" };
    }
    return { ok: true, datos: { ...v.datos, partida } };
  }

  function adopta(candidato, meta) {
    try {
      storage()?.setItem(CLAVE_ARROZAL, JSON.stringify(candidato.partida));
    } catch (e) {
      console.warn("[sync-arrozal] no se pudo guardar partida adoptada:", e);
      return false;
    }
    guardaMeta({ reloj: uneRelojes(meta.reloj, candidato.reloj), sucia: false });
    avisaGancho("arrozal-cambiada");
    return true;
  }

  function enviaCopia(dispositivo, texto) {
    const crea = () => cliente.crear(nombrePropio(dispositivo), texto);
    return pideConReintentoAuth(async () => {
      if (!archivoPropioId) return crea();
      const res = await cliente.actualizar(archivoPropioId, texto);
      return res.status === 404 ? crea() : res;
    });
  }

  async function subir(dispositivo, partidaLocal, crudoEnviado, cortada) {
    let meta = aseguraMeta();
    const versionGuardado = contadorGuardados;
    if (meta.sucia || Object.keys(meta.reloj).length === 0) {
      meta = { reloj: incrementaReloj(meta.reloj, dispositivo), sucia: true };
      guardaMeta(meta);
    }
    const guardada = Math.max(0, Math.floor(reloj()));
    const sobre = {
      v: VERSION_SYNC_ARROZAL,
      dispositivo,
      reloj: meta.reloj,
      guardada,
      partida: partidaLocal,
    };
    const envio = enviaCopia(dispositivo, JSON.stringify(sobre));
    registraSubida(envio);
    const res = await envio;
    if (cortada()) return { ok: true };
    if (!res.ok) {
      ultimoEnvio = 0;
      return { ok: false, error: res };
    }
    archivoPropioId = res.archivo.id;
    ultimoEnvio = ahora();
    conocidos.set(res.archivo.id, {
      modifiedTime: res.archivo.modifiedTime,
      sobre: { dispositivo, reloj: meta.reloj, guardada, partida: partidaLocal },
    });
    if (contadorGuardados === versionGuardado && leeCrudoLocal() === crudoEnviado) {
      const actual = aseguraMeta();
      actual.sucia = false;
      guardaMeta(actual);
    }
    return { ok: true };
  }

  async function vuelta(dispositivo, cortada = () => false, { forzar = false } = {}) {
    try {
      return await vueltaInterna(dispositivo, cortada, forzar);
    } catch (e) {
      console.warn("[sync-arrozal] vuelta:", e);
      return { ok: true };
    }
  }

  async function vueltaInterna(dispositivo, cortada, forzar) {
    if (choquePendiente || versionFutura) {
      finComprobacion(false);
      return { ok: true };
    }
    if (!inicialValidada) {
      await validaInicial();
      if (cortada()) return { ok: true };
    }
    const crudoLocal = leeCrudoLocal();
    if (crudoLocal) {
      const { esPartidaFutura } = await obtienePartida();
      if (cortada()) return { ok: true };
      if (esPartidaFutura(crudoLocal)) {
        finComprobacion(false);
        return { ok: true };
      }
    }

    const listado = await pideConReintentoAuth(() => cliente.listar(PREFIJO_ARCHIVO_ARZ));
    if (cortada()) return { ok: true };
    if (!listado.ok) {
      finComprobacion(false);
      return { ok: false, error: listado };
    }

    const miNombre = nombrePropio(dispositivo);
    const propio = listado.archivos.find((f) => f.name === miNombre) || null;
    archivoPropioId = propio?.id || null;

    const idsActuales = new Set(listado.archivos.map((f) => f.id));
    for (const id of [...conocidos.keys()]) {
      if (!idsActuales.has(id)) conocidos.delete(id);
    }

    const remotos = [];
    for (const f of listado.archivos) {
      const previo = conocidos.get(f.id);
      if (previo && previo.modifiedTime === f.modifiedTime) {
        if (previo.sobre) remotos.push(previo.sobre);
        continue;
      }
      const desc = await descargaYValida(f, cortada);
      if (cortada()) return { ok: true };
      if (desc.motivo === "version_futura") {
        marcaVersionFutura();
        finComprobacion(false);
        return { ok: true };
      }
      if (desc.motivo === "error") {
        finComprobacion(false);
        return { ok: false, error: desc.res };
      }
      const sobre = desc.ok ? desc.datos : null;
      conocidos.set(f.id, { modifiedTime: f.modifiedTime, sobre });
      if (sobre) remotos.push(sobre);
    }

    const meta = aseguraMeta();
    const candidato = eligeCandidato(remotos, meta.reloj);

    if (candidato) {
      const cmp = comparaRelojes(candidato.reloj, meta.reloj);
      if (cmp === "despues" && !meta.sucia) {
        const adopto = adopta(candidato, meta);
        finComprobacion(adopto);
        return { ok: true };
      }
      const crudoAhora = leeCrudoLocal();
      let partidaLocal = null;
      if (crudoAhora) {
        const { abrePartida, esPartidaFutura } = await obtienePartida();
        if (cortada()) return { ok: true };
        if (esPartidaFutura(crudoAhora)) {
          finComprobacion(false);
          return { ok: true };
        }
        partidaLocal = abrePartida(crudoAhora);
      }
      if (!partidaLocal) {
        const adopto = adopta(candidato, meta);
        finComprobacion(adopto);
        return { ok: true };
      }
      finComprobacion(false);
      choquePendiente = {
        remoto: candidato,
        local: { grano: partidaLocal.grano, guardada: partidaLocal.t },
        localCrudo: crudoAhora,
      };
      notificaChoque();
      return { ok: true };
    }

    finComprobacion(false);
    const metaTras = aseguraMeta();
    const crudoAhora = leeCrudoLocal();
    if (!crudoAhora) return { ok: true };
    const faltaPropio = !propio;
    if (!metaTras.sucia && !faltaPropio) return { ok: true };
    if (!faltaPropio && !forzar && ultimoEnvio > 0 && ahora() - ultimoEnvio < SUBIDA_PARTIDA_MS) {
      return { ok: true };
    }
    const { abrePartida, esPartidaFutura } = await obtienePartida();
    if (cortada()) return { ok: true };
    if (esPartidaFutura(crudoAhora)) return { ok: true };
    const partidaLocal = abrePartida(crudoAhora);
    if (!partidaLocal) return { ok: true };
    return subir(dispositivo, partidaLocal, crudoAhora, cortada);
  }

  function puedeSubirForzado() {
    if (!primeraComprobacion || choquePendiente || versionFutura) return false;
    return aseguraMeta().sucia;
  }

  async function subeForzado(dispositivo, cortada = () => false) {
    try {
      if (!puedeSubirForzado()) return { ok: true };
      if (!inicialValidada) {
        await validaInicial();
        if (cortada()) return { ok: true };
      }
      const crudo = leeCrudoLocal();
      if (!crudo) return { ok: true };
      const { abrePartida, esPartidaFutura } = await obtienePartida();
      if (cortada()) return { ok: true };
      if (esPartidaFutura(crudo)) return { ok: true };
      const partidaLocal = abrePartida(crudo);
      if (!partidaLocal) return { ok: true };
      if (!aseguraMeta().sucia) return { ok: true };
      return await subir(dispositivo, partidaLocal, crudo, cortada);
    } catch (e) {
      console.warn("[sync-arrozal] subida forzada:", e);
      return { ok: true };
    }
  }

  function choque() {
    if (!choquePendiente) return null;
    let local = { ...choquePendiente.local };
    const crudo = leeCrudoLocal();
    if (crudo) {
      try {
        const d = JSON.parse(crudo);
        if (d && typeof d === "object" && Number.isFinite(d.grano) && Number.isFinite(d.t)) {
          local = { grano: d.grano, guardada: d.t };
        }
      } catch (e) {
        console.warn("[sync-arrozal] lectura local para choque:", e);
      }
    }
    return {
      local,
      remoto: {
        grano: choquePendiente.remoto.partida.grano,
        guardada: choquePendiente.remoto.guardada,
      },
    };
  }

  function hayOtra() {
    try {
      return Boolean(storage()?.getItem(CLAVE_ARROZAL_OTRA));
    } catch (e) {
      console.warn("[sync-arrozal] no se pudo comprobar la otra partida:", e);
      return false;
    }
  }

  async function resuelveChoque(eleccion) {
    if (!choquePendiente || (eleccion !== "local" && eleccion !== "nube")) return { ok: false };
    const st = storage();
    if (!st) return { ok: false };
    const actual = leeCrudoLocal() ?? choquePendiente.localCrudo;
    const remotoTexto = JSON.stringify(choquePendiente.remoto.partida);
    const otraTexto = eleccion === "local" ? remotoTexto : actual;
    let previaOtra = null;
    try {
      previaOtra = st.getItem(CLAVE_ARROZAL_OTRA);
      st.setItem(CLAVE_ARROZAL_OTRA, otraTexto);
    } catch (e) {
      console.warn("[sync-arrozal] no se pudo guardar la otra partida:", e);
      return { ok: false };
    }
    if (eleccion === "nube") {
      try {
        st.setItem(CLAVE_ARROZAL, remotoTexto);
      } catch (e) {
        console.warn("[sync-arrozal] no se pudo guardar partida de la nube:", e);
        try {
          if (previaOtra === null) st.removeItem(CLAVE_ARROZAL_OTRA);
          else st.setItem(CLAVE_ARROZAL_OTRA, previaOtra);
        } catch (err) {
          console.warn("[sync-arrozal] no se pudo revertir la otra partida:", err);
        }
        return { ok: false };
      }
    }
    const meta = aseguraMeta();
    const nuevoReloj = uneRelojes(meta.reloj, choquePendiente.remoto.reloj);
    guardaMeta({ reloj: nuevoReloj, sucia: true });
    choquePendiente = null;
    notificaChoque();
    notificaOtra();
    if (eleccion === "nube") avisaGancho("arrozal-cambiada");
    await pideSubidaForzada();
    return { ok: true };
  }

  async function recuperaOtra() {
    const st = storage();
    if (!st) return { ok: false };
    let otra = null;
    let actual = null;
    try {
      otra = st.getItem(CLAVE_ARROZAL_OTRA);
      actual = st.getItem(CLAVE_ARROZAL);
    } catch (e) {
      console.warn("[sync-arrozal] no se pudo leer para intercambiar:", e);
      return { ok: false };
    }
    if (!otra) return { ok: false };
    try {
      st.setItem(CLAVE_ARROZAL, otra);
    } catch (e) {
      console.warn("[sync-arrozal] no se pudo escribir partida recuperada:", e);
      return { ok: false };
    }
    try {
      if (actual) st.setItem(CLAVE_ARROZAL_OTRA, actual);
      else st.removeItem(CLAVE_ARROZAL_OTRA);
    } catch (e) {
      console.warn("[sync-arrozal] no se pudo guardar partida desplazada:", e);
      try {
        if (actual) st.setItem(CLAVE_ARROZAL, actual);
        else st.removeItem(CLAVE_ARROZAL);
      } catch (err) {
        console.warn("[sync-arrozal] no se pudo revertir intercambio:", err);
      }
      return { ok: false };
    }
    inicialValidada = true;
    crudoInicial = null;
    const meta = aseguraMeta();
    meta.sucia = true;
    guardaMeta(meta);
    notificaOtra();
    avisaGancho("arrozal-cambiada");
    await pideSubidaForzada();
    return { ok: true };
  }

  function reinicia({ sucia = false, esperaComprobacion = false } = {}) {
    if (!guardaMeta({ reloj: {}, sucia: Boolean(sucia) }, { enMemoria: false })) return false;
    const habiaChoque = Boolean(choquePendiente);
    choquePendiente = null;
    conocidos.clear();
    malosAvisados.clear();
    archivoPropioId = null;
    versionFutura = false;
    ultimoEnvio = 0;
    inicialValidada = true;
    crudoInicial = null;
    huboGuardadoReal = false;
    guardadoEnArranque = false;
    primeraComprobacion = !esperaComprobacion;
    inicioVentana = esperaComprobacion ? ahora() : null;
    if (habiaChoque) notificaChoque();
    return true;
  }

  function desconectar() {
    finComprobacion(false);
    const habiaChoque = Boolean(choquePendiente);
    choquePendiente = null;
    conocidos.clear();
    malosAvisados.clear();
    archivoPropioId = null;
    versionFutura = false;
    ultimoEnvio = 0;
    if (habiaChoque) notificaChoque();
  }

  function detener() {
    for (const fn of desuscripciones.splice(0)) fn();
  }

  revisaEstadoInicial();
  desuscripciones.push(escuchaGancho("arrozal-guardado", alGuardar));
  desuscripciones.push(escuchaGancho("arrozal-perdida", alPerder));
  desuscripciones.push(escuchaGancho("arrozal-cerrado", () => {
    pideSubidaForzada().catch((e) => console.warn("[sync-arrozal] cierre:", e));
  }));

  const suscribeChoque = (fn) => {
    oyentesChoque.add(fn);
    return () => oyentesChoque.delete(fn);
  };
  const suscribeOtra = (fn) => {
    oyentesOtra.add(fn);
    return () => oyentesOtra.delete(fn);
  };

  return {
    vuelta,
    subeForzado,
    puedeSubirForzado,
    sinComprobacionInicial: () => finComprobacion(false),
    alOcultar,
    alMostrar,
    choque,
    suscribeChoque,
    resuelveChoque,
    hayOtra,
    suscribeOtra,
    recuperaOtra,
    reinicia,
    desconectar,
    detener,
    interfaz: {
      choqueArrozal: choque,
      suscribeChoqueArrozal: suscribeChoque,
      resuelveChoqueArrozal: resuelveChoque,
      hayOtraArrozal: hayOtra,
      suscribeOtraArrozal: suscribeOtra,
      recuperaOtraArrozal: recuperaOtra,
    },
  };
}
