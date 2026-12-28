import { state, aplicaInventarioRemoto, consumeGuardadoPerdido, refrescaDeOtraPestana } from "../../state.js";
import { avisa, escucha } from "../../utils/ganchos.js";
import {
  VERSION_SYNC,
  PREFIJO_ARCHIVO_INV,
  validaArchivoSync,
  deduceCambios,
  mezclaDocumentos,
  mezclaPrimeraConexion,
  aplicacionDeDocumento,
} from "../../utils/inventory/sync_inventario.js";
import { PREFIJO_ARCHIVO_ARZ } from "../../utils/arrozal/sync_partida.js";
import { creaSyncArrozal } from "../arrozal_sync.service.js";
import { creaCuentaDrive, CLAVE_SYNC_COPIA, CLAVE_SYNC_OTRA_CUENTA } from "./drive_cuenta.service.js";
import { creaClienteDrive } from "../../repositories/drive.repository.js";
import { creaAuthDrive } from "../../repositories/drive_auth.repository.js";
import { serverNow, isClockSynced } from "../server_clock.service.js";

export { CLAVE_SYNC_COPIA, CLAVE_SYNC_OTRA_CUENTA };
export const CLAVE_SYNC_ESTADO = "vs_drive_sync_estado";

const NOMBRE_BLOQUEO = "voidstonks-drive-sync";
const DEBOUNCE_SUBIDA_MS = 2000;
const MAX_ESPERA_SUBIDA_MS = 5000;
const SONDEO_MS = 5000;
const LISTADO_MS = 60_000;
const REINTENTO_BASE_MS = 2000;
const REINTENTO_MAX_MS = 5 * 60 * 1000;
const MAX_BYTES = 1024 * 1024;

export function creaSyncDrive({
  auth = creaAuthDrive(),
  drive,
  storage = () => globalThis.localStorage,
  locks = () => globalThis.navigator?.locks,
  enLinea = () => globalThis.navigator?.onLine !== false,
  ahora = () => Date.now(),
  reloj = () => (isClockSynced() ? serverNow() : ahora()),
  azar = Math.random,
  leeEstado = () => ({ inventory: state.inventory, primeInventory: state.primeInventory, arcaneInventory: state.arcaneInventory, rankedArcanes: state.rankedArcanes }),
  aplicaInventario = aplicaInventarioRemoto,
  refresca = refrescaDeOtraPestana,
  inventarioPerdido = consumeGuardadoPerdido,
  escuchaGancho = escucha,
  avisaGancho = avisa,
  cargaPartida,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
} = {}) {
  const cliente = drive || creaClienteDrive({ getToken: () => obteToken() });

  let estado = "desconectado";
  let esLider = false;
  let visible = true;
  let escanerActivo = false;
  let conectado = false;
  let borrando = false;
  let versionFutura = false;
  let pendienteSubida = false;
  let pendienteDesde = null;
  let subidaEnVuelo = Promise.resolve();
  let timerSubida = null;
  let timerSondeo = null;
  let timerReintento = null;
  let intentosFallidos = 0;
  let ultimoListado = 0;
  let ocupada = false;
  let sesion = 0;
  let intentoConexion = 0;
  let sueltaBloqueo = null;
  let esperandoBloqueo = false;
  let arrozalForzadoPendiente = false;
  let arrozalEnVuelo = Promise.resolve();
  const conocidos = new Map();
  const malosAvisados = new Set();
  const oyentesEstado = new Set();
  const oyentesAviso = new Set();
  const desuscripciones = [];

  const nombrePropio = (disp) => `${PREFIJO_ARCHIVO_INV}${disp}.json`;
  const parado = () => !conectado || !esLider || versionFutura || estado === "reconectar" || estado === "otra_cuenta";

  function publicaEstado(nuevo, { forzar = false } = {}) {
    if (estado === nuevo && !forzar) return;
    estado = nuevo;
    if (esLider || nuevo === "desconectado") {
      try {
        storage()?.setItem(CLAVE_SYNC_ESTADO, JSON.stringify({ estado: nuevo }));
      } catch (e) {
        console.warn("[sync] no se pudo publicar estado:", e);
      }
    }
    for (const fn of oyentesEstado) fn(nuevo);
  }

  function emiteAviso(aviso) {
    for (const fn of oyentesAviso) fn(aviso);
  }

  async function obteToken() {
    const vigente = auth.tokenVigente();
    if (vigente) return vigente;
    const r = await auth.renovar();
    return r.ok ? r.accessToken : null;
  }

  async function pideConReintentoAuth(fn) {
    let res = await fn();
    if (res.status === 401) {
      auth.invalidaToken();
      if (auth.esEscritorio()) {
        const ren = await auth.renovar();
        if (ren.ok) res = await fn();
        else if (ren.motivo === "red") return { ok: false, status: 0, red: true, retryAfter: 0 };
      }
    }
    return res;
  }

  function paraTimers() {
    if (timerSubida) { clearTimer(timerSubida); timerSubida = null; }
    if (timerSondeo) { clearTimer(timerSondeo); timerSondeo = null; }
    if (timerReintento) { clearTimer(timerReintento); timerReintento = null; }
  }

  function calculaBackoff(retryAfter = 0) {
    intentosFallidos++;
    const base = Math.min(REINTENTO_MAX_MS, REINTENTO_BASE_MS * (2 ** Math.min(intentosFallidos - 1, 10)));
    const conAzar = Math.min(REINTENTO_MAX_MS, Math.round(base * (0.75 + azar() * 0.5)));
    return Math.min(REINTENTO_MAX_MS, Math.max(conAzar, Math.max(0, Number(retryAfter) || 0) * 1000));
  }

  async function compruebaCuenta(cortada) {
    const res = await cuenta.comprobar(cortada);
    if (res.estado === "cortada" || cortada()) return { ok: false, cortada: true };
    if (res.estado === "ok") return { ok: true };
    if (res.estado === "otra_cuenta") {
      paraTimers();
      arrozalForzadoPendiente = false;
      sesion++;
      ocupada = false;
      borrando = false;
      publicaEstado("otra_cuenta", { forzar: true });
      return { ok: false, otraCuenta: true };
    }
    return { ok: false, error: res.res };
  }

  async function aseguraCuenta(cortada) {
    const res = await compruebaCuenta(cortada);
    if (res.ok) return true;
    if (res.error) manejaError(res.error);
    return false;
  }

  function manejaError(res) {
    arrozal.sinComprobacionInicial();
    if (res.status === 401) {
      auth.invalidaToken();
      cuenta.invalida();
      publicaEstado("reconectar");
      sueltaLiderazgo();
      return;
    }
    const espera = calculaBackoff(res.retryAfter);
    publicaEstado("sin_conexion");
    paraTimers();
    timerReintento = setTimer(() => {
      timerReintento = null;
      if (parado()) return;
      if (pendienteSubida) return subeSiHaceFalta();
      if (visible) return sincronizaCompleta();
      if (arrozal.puedeSubirForzado()) return subeArrozalSiHaceFalta();
    }, espera);
  }

  function programaSondeo() {
    if (timerSondeo) clearTimer(timerSondeo);
    timerSondeo = null;
    if (parado() || !visible || timerReintento) return;
    timerSondeo = setTimer(() => {
      timerSondeo = null;
      tickSondeo();
    }, SONDEO_MS);
  }

  function puedeSubirAhora() {
    return visible || borrando || escanerActivo || auth.esEscritorio();
  }

  function programaSubida() {
    if (parado() || !pendienteSubida || !puedeSubirAhora() || timerReintento) return;
    const t = ahora();
    if (pendienteDesde === null) pendienteDesde = t;
    const restanteMax = Math.max(0, MAX_ESPERA_SUBIDA_MS - (t - pendienteDesde));
    const espera = Math.min(DEBOUNCE_SUBIDA_MS, restanteMax);
    if (timerSubida) clearTimer(timerSubida);
    timerSubida = setTimer(() => {
      timerSubida = null;
      subeSiHaceFalta();
    }, espera);
  }

  function avisaArchivoMalo(id, modifiedTime) {
    const clave = `${id}:${modifiedTime || ""}`;
    if (malosAvisados.has(clave)) return;
    malosAvisados.add(clave);
    emiteAviso({ tipo: "archivo_malo" });
  }

  function marcaVersionFutura() {
    arrozal.sinComprobacionInicial();
    paraTimers();
    publicaEstado("actualizar");
    if (versionFutura) return;
    versionFutura = true;
    emiteAviso({ tipo: "version_futura" });
  }

  function cortaPorDescarga(desc) {
    if (desc.motivo === "version_futura") { marcaVersionFutura(); return true; }
    if (desc.motivo === "error") { manejaError(desc.res); return true; }
    return false;
  }

  async function descargaYValida(archivo) {
    const invalido = () => { avisaArchivoMalo(archivo.id, archivo.modifiedTime); return { ok: false, motivo: "invalido" }; };
    if (archivo.size > MAX_BYTES) return invalido();
    const r = await pideConReintentoAuth(() => cliente.descargar(archivo.id));
    if (!r.ok) return r.demasiadoGrande ? invalido() : { ok: false, motivo: "error", res: r };
    const v = validaArchivoSync(r.texto, reloj());
    if (!v.ok) return v.motivo === "version_futura" ? v : invalido();
    return { ok: true, datos: v.datos };
  }

  function enviaCopia(dispositivo, archivoPropioId, texto) {
    const crea = () => cliente.crear(nombrePropio(dispositivo), texto);
    return pideConReintentoAuth(async () => {
      if (!archivoPropioId) return crea();
      const res = await cliente.actualizar(archivoPropioId, texto);
      return res.status === 404 ? crea() : res;
    });
  }

  async function subeCopia({ dispositivo, archivoPropioId, copia }, cortada) {
    const texto = JSON.stringify({
      v: VERSION_SYNC,
      dispositivo,
      reliquias: copia.reliquias,
      piezas: copia.piezas, arcanos: copia.arcanos || {}, arcanosRango: copia.arcanosRango || {},
    });
    const envio = enviaCopia(dispositivo, archivoPropioId, texto);
    subidaEnVuelo = envio.catch(() => null);
    const res = await envio;
    if (cortada()) return false;
    if (!res.ok) {
      manejaError(res);
      return false;
    }
    const actual = aseguraMeta();
    if (!actual.conectado) return false;
    actual.archivoPropioId = res.archivo.id;
    actual.pendiente = JSON.stringify(actual.copia) !== JSON.stringify(copia);
    guardaMeta(actual);
    pendienteSubida = actual.pendiente;
    pendienteDesde = pendienteSubida ? ahora() : null;
    return true;
  }

  function recuperaDeCopia() {
    const meta = leeMeta();
    if (!inventarioPerdido() || !meta?.conectado || !meta.copia) return;
    const { inventory, primeInventory, arcaneInventory, rankedArcanes } = leeEstado();
    const rescate = mezclaPrimeraConexion([meta.copia], inventory, primeInventory, reloj(), arcaneInventory, rankedArcanes);
    aplicaInventario({ inventory: rescate.inventory, primeInventory: rescate.primeInventory, arcaneInventory: rescate.arcaneInventory, rankedArcanes: rescate.rankedArcanes });
  }

  function capturaCambiosLocales() {
    const meta = aseguraMeta();
    if (!meta.copia) return meta;
    const { inventory, primeInventory, arcaneInventory, rankedArcanes } = leeEstado();
    const res = deduceCambios(meta.copia, inventory, primeInventory, reloj(), arcaneInventory, rankedArcanes);
    if (res.cambio) {
      meta.copia = { reliquias: res.reliquias, piezas: res.piezas, arcanos: res.arcanos, arcanosRango: res.arcanosRango };
      meta.pendiente = true;
      guardaMeta(meta);
    }
    pendienteSubida = Boolean(meta.pendiente);
    return meta;
  }

  function mezclaRemotos(docs) {
    const meta = capturaCambiosLocales();
    if (!docs.length || !meta.copia) return meta;
    const mezclado = mezclaDocumentos([
      { dispositivo: meta.dispositivo, reliquias: meta.copia.reliquias, piezas: meta.copia.piezas, arcanos: meta.copia.arcanos || {}, arcanosRango: meta.copia.arcanosRango || {} },
      ...docs,
    ]);
    const { inventory, primeInventory, arcaneInventory, rankedArcanes } = leeEstado();
    const aplicado = aplicacionDeDocumento(mezclado, inventory, primeInventory, arcaneInventory, rankedArcanes);
    meta.copia = mezclado;
    guardaMeta(meta);
    aplicaInventario(aplicado);
    return meta;
  }

  async function sincronizaCompleta() {
    if (!conectado || !esLider || ocupada || versionFutura || (estado === "otra_cuenta" && cuenta.tienePendiente())) return;
    if (!enLinea()) {
      arrozal.sinComprobacionInicial();
      if (estado !== "otra_cuenta") publicaEstado("sin_conexion");
      return;
    }
    ocupada = true;
    paraTimers();
    const propia = sesion;
    const cortada = () => propia !== sesion;
    if (estado !== "otra_cuenta") publicaEstado("sincronizando");
    try {
      if (!(await aseguraCuenta(cortada))) return;
      if (estado !== "sincronizando") publicaEstado("sincronizando");
      const listado = await pideConReintentoAuth(() => cliente.listar(PREFIJO_ARCHIVO_INV));
      if (cortada()) return;
      if (!listado.ok) {
        manejaError(listado);
        return;
      }
      ultimoListado = ahora();
      let meta = aseguraMeta();
      const miNombre = nombrePropio(meta.dispositivo);
      const propio = listado.archivos.find((f) => f.name === miNombre) || null;
      const ajenos = listado.archivos.filter((f) => f.name !== miNombre);

      meta.archivoPropioId = propio?.id || null;
      if (!propio && meta.copia) meta.pendiente = true;
      guardaMeta(meta);

      const idsActuales = new Set(ajenos.map((f) => f.id));
      for (const id of [...conocidos.keys()]) {
        if (!idsActuales.has(id)) conocidos.delete(id);
      }

      const docsRemotos = [];
      const porLeer = propio && !meta.copia ? [...ajenos, propio] : ajenos;
      for (const f of porLeer) {
        const previo = conocidos.get(f.id);
        if (previo && previo.modifiedTime === f.modifiedTime && previo.doc) {
          docsRemotos.push(previo.doc);
          continue;
        }
        const desc = await descargaYValida(f);
        if (cortada() || cortaPorDescarga(desc)) return;
        const doc = desc.ok ? desc.datos : null;
        if (f !== propio) conocidos.set(f.id, { name: f.name, modifiedTime: f.modifiedTime, doc });
        if (doc) docsRemotos.push(doc);
      }

      meta = aseguraMeta();
      if (!meta.copia) {
        const { inventory, primeInventory, arcaneInventory, rankedArcanes } = leeEstado();
        const primera = mezclaPrimeraConexion(docsRemotos, inventory, primeInventory, reloj(), arcaneInventory, rankedArcanes);
        meta.copia = { reliquias: primera.reliquias, piezas: primera.piezas, arcanos: primera.arcanos, arcanosRango: primera.arcanosRango };
        meta.pendiente = true;
        guardaMeta(meta);
        pendienteSubida = true;
        if (primera.desdeRemoto) {
          aplicaInventario({ inventory: primera.inventory, primeInventory: primera.primeInventory, arcaneInventory: primera.arcaneInventory, rankedArcanes: primera.rankedArcanes });
        }
        if (primera.huboDiferencias) {
          emiteAviso({
            tipo: "primera_mezcla",
            revierteInv: primera.revierteInv,
            reviertePrime: primera.reviertePrime, revierteArcanes: primera.revierteArcanes, revierteRankedArcanes: primera.revierteRankedArcanes,
          });
        }
      } else {
        meta = mezclaRemotos(docsRemotos);
      }

      if (pendienteSubida && !(await subeCopia(meta, cortada))) return;
      const forzarArrozal = arrozalForzadoPendiente;
      arrozalForzadoPendiente = false;
      const resArz = await arrozal.vuelta(meta.dispositivo, cortada, { forzar: forzarArrozal });
      if (cortada()) return;
      if (!resArz.ok && resArz.error) { manejaError(resArz.error); return; }
      if (!visible) arrozal.alOcultar();
      terminaVuelta();
    } finally {
      liberaOcupada(cortada);
    }
  }

  function liberaOcupada(cortada) {
    if (cortada()) return;
    ocupada = false;
    if (arrozalForzadoPendiente) {
      arrozalForzadoPendiente = false;
      subeArrozalSiHaceFalta();
    }
  }

  async function subeArrozalSiHaceFalta() {
    if (parado()) return;
    if (ocupada) { arrozalForzadoPendiente = true; return; }
    if (!arrozal.puedeSubirForzado()) return;
    if (!enLinea()) { publicaEstado("sin_conexion"); return; }
    ocupada = true;
    const propia = sesion;
    const cortada = () => propia !== sesion;
    const tarea = (async () => {
      if (!(await aseguraCuenta(cortada))) return;
      const res = await arrozal.subeForzado(cuenta.aseguraMeta().dispositivo, cortada);
      if (cortada()) return;
      if (!res.ok && res.error) manejaError(res.error);
      else intentosFallidos = 0;
    })().finally(() => liberaOcupada(cortada));
    arrozalEnVuelo = tarea.catch(() => null);
    return tarea;
  }

  function terminaVuelta() {
    intentosFallidos = 0;
    publicaEstado("sincronizado");
    if (pendienteSubida) programaSubida();
    programaSondeo();
  }

  async function tickSondeo() {
    if (parado() || !visible || ocupada) return;
    if (!enLinea()) {
      publicaEstado("sin_conexion");
      return;
    }
    if (!cuenta.estaComprobada() || ahora() - ultimoListado >= LISTADO_MS || !cuenta.aseguraMeta().copia) {
      await sincronizaCompleta();
      return;
    }
    ocupada = true;
    const propia = sesion;
    const cortada = () => propia !== sesion;
    try {
      const docsCambiados = [];
      for (const [id, info] of [...conocidos]) {
        const r = await pideConReintentoAuth(() => cliente.meta(id));
        if (cortada()) return;
        if (r.status === 404) {
          conocidos.delete(id);
          continue;
        }
        if (!r.ok) {
          manejaError(r);
          return;
        }
        if (r.archivo.modifiedTime === info.modifiedTime) continue;
        const desc = await descargaYValida(r.archivo);
        if (cortada() || cortaPorDescarga(desc)) return;
        conocidos.set(id, {
          name: r.archivo.name || info.name,
          modifiedTime: r.archivo.modifiedTime,
          doc: desc.ok ? desc.datos : null,
        });
        if (desc.ok) docsCambiados.push(desc.datos);
      }
      if (docsCambiados.length) mezclaRemotos(docsCambiados);
      terminaVuelta();
    } finally {
      liberaOcupada(cortada);
    }
  }

  async function subeSiHaceFalta() {
    if (parado() || ocupada) return;
    const meta = capturaCambiosLocales();
    if (!pendienteSubida) return;
    if (!meta.copia || !meta.archivoPropioId) {
      await sincronizaCompleta();
      return;
    }
    if (!enLinea()) {
      publicaEstado("sin_conexion");
      return;
    }
    ocupada = true;
    paraTimers();
    const propia = sesion;
    const cortada = () => propia !== sesion;
    publicaEstado("sincronizando");
    try {
      if (!(await aseguraCuenta(cortada))) return;
      if (await subeCopia(meta, cortada)) terminaVuelta();
    } finally {
      liberaOcupada(cortada);
    }
  }

  function sueltaLiderazgo() {
    paraTimers();
    sesion++;
    ocupada = false;
    esLider = false;
    if (sueltaBloqueo) {
      const fn = sueltaBloqueo;
      sueltaBloqueo = null;
      subidaEnVuelo.then(fn);
    }
  }

  async function subeYSuelta() {
    await arrozalEnVuelo;
    await subeSiHaceFalta();
    if (!timerReintento) await subeArrozalSiHaceFalta();
    if (!puedeSubirAhora()) sueltaLiderazgo();
    if (!visible) arrozal.alOcultar();
  }

  function oculta() {
    if (!puedeSubirAhora()) return subeYSuelta();
    if (!ocupada && !arrozal.puedeSubirForzado()) return arrozal.alOcultar();
    return arrozalEnVuelo
      .then(() => (timerReintento ? undefined : subeArrozalSiHaceFalta()))
      .then(() => { if (!visible) arrozal.alOcultar(); });
  }

  function paraLocal() {
    conectado = false;
    pendienteSubida = false;
    pendienteDesde = null;
    intentosFallidos = 0;
    versionFutura = false;
    arrozalForzadoPendiente = false;
    conocidos.clear();
    malosAvisados.clear();
    cuenta.invalida();
    arrozal.desconectar();
    sueltaLiderazgo();
  }

  function tomaLiderazgo() {
    if (!conectado || !puedeSubirAhora()) return Promise.resolve();
    if (esLider) return sincronizaCompleta();
    const lk = locks();
    if (!lk?.request) {
      esLider = true;
      refresca();
      return sincronizaCompleta();
    }
    if (esperandoBloqueo) return Promise.resolve();
    esperandoBloqueo = true;
    lk.request(NOMBRE_BLOQUEO, () => new Promise((resolve) => {
      esperandoBloqueo = false;
      if (!conectado || !puedeSubirAhora()) {
        resolve();
        return;
      }
      sueltaBloqueo = resolve;
      esLider = true;
      refresca();
      sincronizaCompleta();
    })).catch((e) => {
      esperandoBloqueo = false;
      console.warn("[sync] bloqueo entre pestañas:", e);
    });
    return Promise.resolve();
  }

  function conectaGanchos() {
    if (desuscripciones.length) return;
    desuscripciones.push(escuchaGancho("estado-guardado", ({ origen } = {}) => {
      if (origen === "remoto" || !conectado) return;
      capturaCambiosLocales();
      if (pendienteSubida) programaSubida();
    }));
    desuscripciones.push(escuchaGancho("escaner-activo", () => {
      escanerActivo = true;
      if (!esLider) tomaLiderazgo();
      else if (pendienteSubida) programaSubida();
    }));
    desuscripciones.push(escuchaGancho("escaner-parado", () => {
      escanerActivo = false;
      if (!puedeSubirAhora()) subeYSuelta();
    }));
  }

  function alEstadoExterno(valor) {
    if (typeof valor !== "string") return;
    try {
      const d = JSON.parse(valor);
      if (d?.estado === "desconectado") {
        if (leeMeta()?.conectado) return;
        paraLocal();
        auth.invalidaToken();
      }
      if (!esLider && typeof d?.estado === "string" && d.estado !== estado) {
        estado = d.estado;
        for (const fn of oyentesEstado) fn(estado);
      }
    } catch (e) {
      console.warn("[sync] estado externo ilegible:", e);
    }
  }

  function copiaEstadoDelLider() {
    if (!esLider) alEstadoExterno(storage()?.getItem(CLAVE_SYNC_ESTADO));
  }

  async function iniciar() {
    if (!auth.disponible()) return arrozal.sinComprobacionInicial();
    recuperaDeCopia();
    conectaGanchos();
    if (!leeMeta()?.conectado) {
      if (conectado) paraLocal();
      arrozal.sinComprobacionInicial();
      publicaEstado("desconectado");
      return;
    }
    conectado = true;
    const haySesion = await auth.tieneSesionGuardada();
    if (!conectado) return;
    if (!haySesion) {
      arrozal.sinComprobacionInicial();
      publicaEstado("reconectar");
      return;
    }
    copiaEstadoDelLider();
    await tomaLiderazgo();
  }

  async function desconectar({ revocar = false } = {}) {
    intentoConexion++;
    paraLocal();
    const meta = leeMeta();
    if (meta) {
      meta.conectado = false;
      meta.copia = null;
      meta.pendiente = false;
      meta.archivoPropioId = null;
      guardaMeta(meta);
    }
    publicaEstado("desconectado");
    const res = await auth.desconectar({ revocar });
    return { revocado: Boolean(res?.revocado) };
  }

  const arrozal = creaSyncArrozal({
    cliente, pideConReintentoAuth, storage, ahora, reloj, escuchaGancho, avisaGancho, emiteAviso, cargaPartida,
    registraSubida: (p) => { subidaEnVuelo = p.catch(() => null); },
    pideSubidaForzada: subeArrozalSiHaceFalta,
  });

  const cuenta = creaCuentaDrive({
    cliente, pideConReintentoAuth, storage, leeEstado, aplicaInventario, avisaGancho,
    reiniciaArrozal: (opts) => arrozal.reinicia(opts),
    puedeResolver: () => esLider && estado === "otra_cuenta" && !ocupada,
    trasResolver: () => {
      pendienteSubida = false;
      pendienteDesde = null;
      conocidos.clear();
      malosAvisados.clear();
      ultimoListado = 0;
      publicaEstado("sincronizando");
      return sincronizaCompleta();
    },
    desconectarSinRevocar: () => desconectar({ revocar: false }),
    estaConectado: () => conectado,
  });
  const { leeMeta, guardaMeta, aseguraMeta } = cuenta;

  return {
    disponible: () => auth.disponible(),
    estado: () => estado,
    suscribeEstado(fn) {
      oyentesEstado.add(fn);
      return () => oyentesEstado.delete(fn);
    },
    suscribeAviso(fn) {
      oyentesAviso.add(fn);
      return () => oyentesAviso.delete(fn);
    },

    iniciar,

    async conectar() {
      if (!auth.disponible()) return { ok: false, motivo: "no_configurado" };
      conectaGanchos();
      cuenta.invalida();
      sueltaLiderazgo();
      publicaEstado("sincronizando");
      const intento = ++intentoConexion;
      const r = await auth.conectar();
      if (intento !== intentoConexion) {
        if (r.ok && !conectado) await auth.desconectar();
        return { ok: false, motivo: "cancelado" };
      }
      if (!r.ok) {
        const meta = leeMeta();
        publicaEstado(meta?.conectado ? "reconectar" : "desconectado");
        if (r.motivo === "sin_permiso") emiteAviso({ tipo: "sin_permiso" });
        else emiteAviso({ tipo: "error_conectar" });
        return r;
      }
      const meta = aseguraMeta();
      meta.conectado = true;
      guardaMeta(meta);
      conectado = true;
      versionFutura = false;
      intentosFallidos = 0;
      await tomaLiderazgo();
      copiaEstadoDelLider();
      return { ok: true };
    },

    desconectar,

    async borrarCopia() {
      if (!auth.disponible()) return { ok: false, motivo: "no_configurado" };
      if (estado === "otra_cuenta") return { ok: false, motivo: "otra_cuenta" };
      paraTimers();
      const propia = ++sesion;
      const cortada = () => propia !== sesion;
      ocupada = true;
      borrando = true;
      const termina = (res) => {
        if (!cortada()) ocupada = false;
        borrando = false;
        return res;
      };
      const falla = (res) => {
        termina();
        if (conectado) manejaError(res);
        if (!puedeSubirAhora()) sueltaLiderazgo();
        return { ok: false, status: res.status };
      };
      await subidaEnVuelo;
      if (cortada()) return termina({ ok: false, motivo: "cancelado" });
      const ver = await compruebaCuenta(cortada);
      if (ver.cortada) return termina({ ok: false, motivo: "cancelado" });
      if (ver.otraCuenta) return termina({ ok: false, motivo: "otra_cuenta" });
      if (ver.error) return falla(ver.error);
      for (const prefijo of [PREFIJO_ARCHIVO_INV, PREFIJO_ARCHIVO_ARZ]) {
        const listado = await pideConReintentoAuth(() => cliente.listar(prefijo));
        if (cortada()) return termina({ ok: false, motivo: "cancelado" });
        if (!listado.ok) return falla(listado);
        for (const f of listado.archivos) {
          const r = await pideConReintentoAuth(() => cliente.borrar(f.id));
          if (cortada()) return termina({ ok: false, motivo: "cancelado" });
          if (!r.ok) return falla(r);
        }
      }
      borrando = false;
      const { revocado } = await desconectar({ revocar: true });
      return { ok: true, revocado };
    },

    setVisible(si) {
      const nuevo = Boolean(si);
      if (visible === nuevo) return undefined;
      visible = nuevo;
      if (visible) { arrozal.alMostrar(); return iniciar(); }
      if (timerSondeo) { clearTimer(timerSondeo); timerSondeo = null; }
      return oculta();
    },

    setEnLinea(si) {
      if (parado()) return;
      if (!si) {
        if (timerSondeo) { clearTimer(timerSondeo); timerSondeo = null; }
        publicaEstado("sin_conexion");
      } else {
        intentosFallidos = 0;
        if (timerReintento) { clearTimer(timerReintento); timerReintento = null; }
        sincronizaCompleta();
      }
    },

    alEstadoExterno,

    sincronizaAhora: () => sincronizaCompleta(),
    sondeaAhora: () => tickSondeo(),
    subeAhora: () => subeSiHaceFalta(),

    ...arrozal.interfaz,
    ...cuenta.interfaz,

    detener() {
      sueltaLiderazgo();
      arrozal.detener();
      for (const fn of desuscripciones.splice(0)) fn();
    },
  };
}

export const syncDrive = creaSyncDrive();
export const syncDisponible = () => syncDrive.disponible();
