import { test } from "node:test";
import assert from "node:assert/strict";
import { VERSION_SYNC, PREFIJO_ARCHIVO_INV } from "../deploy/js/utils/inventory/sync_inventario.js";
import {
  VERSION_SYNC_ARROZAL,
  PREFIJO_ARCHIVO_ARZ,
  CLAVE_ARROZAL,
  CLAVE_ARROZAL_SYNC,
} from "../deploy/js/utils/arrozal/sync_partida.js";
import { partidaNueva } from "../deploy/js/utils/arrozal/motor.js";
import { creaClienteDrive } from "../deploy/js/repositories/drive.repository.js";
import { creaAuthDrive } from "../deploy/js/repositories/drive_auth.repository.js";
import {
  creaCuentaDrive,
  CLAVE_SYNC_COPIA,
  CLAVE_SYNC_OTRA_CUENTA,
} from "../deploy/js/services/inventory/drive_cuenta.service.js";
import { creaSyncDrive, CLAVE_SYNC_ESTADO } from "../deploy/js/services/inventory/drive_sync.service.js";
import { creaDriveSimulado, creaLocksSimulados } from "./_helpers/drive-simulado.mjs";

const T0 = 1_800_000_000_000;

function partidaConGrano(grano, t = T0) {
  const p = partidaNueva(t);
  p.grano = grano;
  p.vida = Math.max(p.vida, grano);
  return p;
}

function creaDispositivo(simInicial, {
  id = "disp-a",
  inventory = [],
  primeInventory = {},
  arcaneInventory = {},
  partida = null,
  ahora = () => T0,
  tokenInicial = "tok-a",
  locks = null,
  ls = null,
  fallaEscritura = () => false,
  fallaBorrado = () => false,
  fallaInventario = () => false,
  esEscritorio = false,
  revocado = true,
} = {}) {
  let sim = simInicial;
  const mapa = ls || new Map([[CLAVE_SYNC_COPIA, JSON.stringify({
    dispositivo: id,
    archivoPropioId: null,
    conectado: false,
    copia: null,
  })]]);
  if (partida !== null && !ls) mapa.set(CLAVE_ARROZAL, JSON.stringify(partida));

  const estadoLocal = {
    inventory: structuredClone(inventory),
    primeInventory: structuredClone(primeInventory),
    arcaneInventory: structuredClone(arcaneInventory),
  };
  const eventos = [];
  const oyentesGancho = new Map();
  const timers = new Map();
  let nextTimer = 1;
  let token = tokenInicial;
  let sesionGuardada = Boolean(tokenInicial);
  let conectarLlamadas = 0;
  const desconexiones = [];

  const avisaGancho = (tema, datos) => {
    eventos.push(tema);
    for (const fn of oyentesGancho.get(tema) || []) fn(datos);
  };

  const auth = {
    disponible: () => true,
    esEscritorio: () => esEscritorio,
    tokenVigente: () => token,
    conectar: async () => {
      conectarLlamadas++;
      return token ? { ok: true, accessToken: token } : { ok: false, motivo: "error" };
    },
    renovar: async () => {
      if (token) return { ok: true, accessToken: token };
      if (esEscritorio && sesionGuardada) {
        token = "tok-renovado";
        return { ok: true, accessToken: token };
      }
      return { ok: false, motivo: "reconectar" };
    },
    tieneSesionGuardada: async () => Boolean(token || (esEscritorio && sesionGuardada)),
    invalidaToken: () => { token = null; },
    desconectar: async ({ revocar = false } = {}) => {
      desconexiones.push({ revocar });
      token = null;
      sesionGuardada = false;
      return { revocado: Boolean(revocar && revocado) };
    },
  };
  const drive = creaClienteDrive({
    fetch: (url, init) => sim.fetch(url, init),
    getToken: async () => token || (await auth.renovar()).accessToken || null,
  });
  const sync = creaSyncDrive({
    auth,
    drive,
    storage: () => ({
      getItem: (k) => (mapa.has(k) ? mapa.get(k) : null),
      setItem: (k, v) => {
        if (fallaEscritura(k)) throw new Error("QuotaExceededError");
        mapa.set(k, String(v));
      },
      removeItem: (k) => {
        if (fallaBorrado(k)) throw new Error("RemoveError");
        mapa.delete(k);
      },
    }),
    locks: () => locks,
    refresca: () => {},
    inventarioPerdido: () => false,
    enLinea: () => true,
    ahora,
    reloj: ahora,
    azar: () => 0.5,
    leeEstado: () => ({
      inventory: estadoLocal.inventory,
      primeInventory: estadoLocal.primeInventory,
      arcaneInventory: estadoLocal.arcaneInventory,
    }),
    aplicaInventario: ({ inventory: inv, primeInventory: prime, arcaneInventory: arc }) => {
      if (fallaInventario()) return false;
      if (inv !== undefined) estadoLocal.inventory = structuredClone(inv);
      if (prime !== undefined) estadoLocal.primeInventory = structuredClone(prime);
      if (arc !== undefined) estadoLocal.arcaneInventory = structuredClone(arc);
      avisaGancho("estado-guardado", { origen: "remoto" });
      return true;
    },
    escuchaGancho: (tema, fn) => {
      if (!oyentesGancho.has(tema)) oyentesGancho.set(tema, new Set());
      oyentesGancho.get(tema).add(fn);
      return () => oyentesGancho.get(tema).delete(fn);
    },
    avisaGancho,
    setTimer: (fn, ms) => {
      const tid = nextTimer++;
      timers.set(tid, { fn, ms });
      return tid;
    },
    clearTimer: (tid) => timers.delete(tid),
  });

  return {
    sync,
    estadoLocal,
    eventos,
    timers,
    ls: mapa,
    desconexiones,
    conectarLlamadas: () => conectarLlamadas,
    cambiaCuenta(nuevoSim, nuevoToken = "tok-b") {
      sim = nuevoSim;
      token = nuevoToken;
      sesionGuardada = Boolean(nuevoToken);
    },
    leeMeta: () => JSON.parse(mapa.get(CLAVE_SYNC_COPIA)),
    leeCopiaAnterior: () => (mapa.has(CLAVE_SYNC_OTRA_CUENTA) ? JSON.parse(mapa.get(CLAVE_SYNC_OTRA_CUENTA)) : null),
    leePartida: () => (mapa.has(CLAVE_ARROZAL) ? JSON.parse(mapa.get(CLAVE_ARROZAL)) : null),
    leeMetaArz: () => (mapa.has(CLAVE_ARROZAL_SYNC) ? JSON.parse(mapa.get(CLAVE_ARROZAL_SYNC)) : null),
    guardaLocal(inv, prime) {
      if (inv !== undefined) estadoLocal.inventory = inv;
      if (prime !== undefined) estadoLocal.primeInventory = prime;
      avisaGancho("estado-guardado", { origen: "local" });
    },
    cierraArrozal(p) {
      mapa.set(CLAVE_ARROZAL, JSON.stringify(p));
      avisaGancho("arrozal-guardado");
      avisaGancho("arrozal-cerrado");
    },
  };
}

const llamadasDeArchivos = (sim) => sim.llamadas.filter((l) => l.path !== "/drive/v3/about");
const asienta = () => new Promise((r) => setTimeout(r, 20));

test("A, desconectar, conectar B: no se lee ni sube nada hasta elegir, bloquea borrado y otra pestaña no puede resolver", async () => {
  assert.equal(typeof creaCuentaDrive, "function");
  const simA = creaDriveSimulado({ cuenta: "cuenta-a" });
  const simB = creaDriveSimulado({ cuenta: "cuenta-b" });
  simB.ponArchivo(`${PREFIJO_ARCHIVO_INV}remoto-b.json`, JSON.stringify({
    v: VERSION_SYNC, dispositivo: "remoto-b", reliquias: { "Axi B9": [4, T0] }, piezas: {},
  }));
  const locks = creaLocksSimulados();

  const d = creaDispositivo(simA, {
    id: "disp-a",
    inventory: [{ name: "Lith A1", count: 3 }],
    primeInventory: { "Ash Prime Chassis": 2 },
    partida: partidaConGrano(500),
    locks,
  });
  await d.sync.conectar();
  await asienta();
  assert.equal(d.leeMeta().cuenta, "cuenta-a");

  await d.sync.desconectar();
  assert.equal(d.leeMeta().cuenta, "cuenta-a");

  d.cambiaCuenta(simB, "tok-b");
  await d.sync.conectar();
  await asienta();

  assert.equal(d.sync.estado(), "otra_cuenta");
  assert.equal(d.timers.size, 0);
  assert.deepEqual(llamadasDeArchivos(simB), []);
  assert.equal(JSON.parse(d.ls.get(CLAVE_SYNC_ESTADO)).estado, "otra_cuenta");

  d.guardaLocal([{ name: "Lith A1", count: 9 }]);
  d.cierraArrozal(partidaConGrano(999));
  await d.sync.sincronizaAhora();
  await d.sync.sondeaAhora();
  await d.sync.subeAhora();
  assert.deepEqual(await d.sync.borrarCopia(), { ok: false, motivo: "otra_cuenta" });
  assert.deepEqual(llamadasDeArchivos(simB), []);

  const seguidora = creaDispositivo(simB, { ls: d.ls, locks });
  await seguidora.sync.iniciar();
  await asienta();
  assert.equal(seguidora.sync.estado(), "otra_cuenta");
  assert.deepEqual(await seguidora.sync.resuelveCuenta("cuenta"), { ok: false });
  assert.deepEqual(llamadasDeArchivos(simB), []);

  const driveMal = creaClienteDrive({
    fetch: async () => new Response(JSON.stringify({ user: { permissionId: "" } }), { status: 200 }),
    getToken: async () => "tok",
  });
  assert.equal((await driveMal.cuenta()).status, 502);
});

test("reconectar con otra cuenta sin desconectar pasa a otra_cuenta sin leer ni subir nada", async () => {
  const simA = creaDriveSimulado({ cuenta: "cuenta-a" });
  const simB = creaDriveSimulado({ cuenta: "cuenta-b" });
  const d = creaDispositivo(simA, {
    id: "disp-a",
    inventory: [{ name: "Lith A1", count: 2 }],
    partida: partidaConGrano(400),
  });
  await d.sync.conectar();
  assert.equal(d.sync.estado(), "sincronizado");

  d.cambiaCuenta(simB, "tok-b");
  await d.sync.conectar();

  assert.equal(d.sync.estado(), "otra_cuenta");
  assert.deepEqual(llamadasDeArchivos(simB), []);

  const puerta = simB.retenCuenta();
  const reintento = d.sync.conectar();
  await puerta.enCurso;
  await d.sync.desconectar();
  puerta.abre();
  await reintento;
  assert.equal(d.sync.estado(), "desconectado");
  assert.deepEqual(llamadasDeArchivos(simB), []);
});

test('elegir "cuenta": nada de A acaba en B (incluso si B está vacía), recarga Arrozal y guarda copia', async () => {
  const simA = creaDriveSimulado({ cuenta: "cuenta-a" });
  const simB = creaDriveSimulado({ cuenta: "cuenta-b" });
  const d = creaDispositivo(simA, {
    id: "disp-a",
    inventory: [{ name: "Lith A1", count: 5 }],
    primeInventory: { "Ash Prime Chassis": 2 },
    partida: partidaConGrano(750),
  });
  await d.sync.conectar();
  await d.sync.desconectar();

  d.cambiaCuenta(simB, "tok-b");
  await d.sync.conectar();
  assert.equal(d.sync.estado(), "otra_cuenta");
  d.eventos.length = 0;

  assert.deepEqual(await d.sync.resuelveCuenta("cuenta"), { ok: true });
  assert.equal(d.sync.estado(), "sincronizado");
  assert.deepEqual(d.estadoLocal.inventory, []);
  assert.deepEqual(d.estadoLocal.primeInventory, {});
  assert.equal(d.leePartida(), null);
  assert.equal(d.eventos.includes("arrozal-cambiada"), true);
  assert.deepEqual(d.leeMetaArz(), { reloj: {}, sucia: false });
  assert.deepEqual(simB.copiaDe("disp-a").reliquias, {});
  assert.deepEqual(simB.copiaDe("disp-a").piezas, {});
  assert.equal(simB.copiaArrozalDe("disp-a"), null);

  assert.equal(d.sync.hayCopiaAnterior(), true);
  const copia = d.leeCopiaAnterior();
  assert.equal(copia.cuenta, "cuenta-a");
  assert.deepEqual(copia.inventory, [{ name: "Lith A1", count: 5 }]);
  assert.deepEqual(copia.primeInventory, { "Ash Prime Chassis": 2 });
  assert.equal(JSON.parse(copia.arrozal).grano, 750);

  const simC = creaDriveSimulado({ cuenta: "cuenta-c" });
  simC.ponArchivo(`${PREFIJO_ARCHIVO_INV}remoto-c.json`, JSON.stringify({
    v: VERSION_SYNC, dispositivo: "remoto-c", reliquias: { "Neo C1": [7, T0] }, piezas: {},
  }));
  simC.ponArchivo(`${PREFIJO_ARCHIVO_ARZ}remoto-c.json`, JSON.stringify({
    v: VERSION_SYNC_ARROZAL,
    dispositivo: "remoto-c",
    reloj: { "remoto-c": 2 },
    guardada: T0,
    partida: partidaConGrano(1200),
  }));
  d.cambiaCuenta(simC, "tok-c");
  await d.sync.conectar();
  assert.equal(d.sync.estado(), "otra_cuenta");
  assert.deepEqual(await d.sync.resuelveCuenta("cuenta"), { ok: true });
  assert.deepEqual(d.estadoLocal.inventory, [{ name: "Neo C1", count: 7 }]);
  assert.equal(d.leePartida().grano, 1200);
  assert.equal(d.sync.choqueArrozal(), null);
});

test('elegir "juntar": suma inventario y la partida pregunta si hay una en la nube', async () => {
  const simA = creaDriveSimulado({ cuenta: "cuenta-a" });
  const simB = creaDriveSimulado({ cuenta: "cuenta-b" });
  simB.ponArchivo(`${PREFIJO_ARCHIVO_INV}remoto-b.json`, JSON.stringify({
    v: VERSION_SYNC,
    dispositivo: "remoto-b",
    reliquias: { "Meso B1": [4, T0] },
    piezas: { "Volt Prime Systems": [3, T0] },
  }));
  simB.ponArchivo(`${PREFIJO_ARCHIVO_ARZ}remoto-b.json`, JSON.stringify({
    v: VERSION_SYNC_ARROZAL,
    dispositivo: "remoto-b",
    reloj: { "remoto-b": 1 },
    guardada: T0,
    partida: partidaConGrano(900),
  }));

  const d = creaDispositivo(simA, {
    id: "disp-a",
    inventory: [{ name: "Lith A1", count: 2 }],
    primeInventory: { "Ash Prime Chassis": 1 },
    partida: partidaConGrano(350),
  });
  await d.sync.conectar();
  await d.sync.desconectar();

  d.cambiaCuenta(simB, "tok-b");
  await d.sync.conectar();
  assert.equal(d.sync.estado(), "otra_cuenta");

  assert.deepEqual(await d.sync.resuelveCuenta("juntar"), { ok: true });
  assert.equal(d.sync.estado(), "sincronizado");
  assert.deepEqual(
    d.estadoLocal.inventory.map((r) => r.name).sort(),
    ["Lith A1", "Meso B1"],
  );
  assert.deepEqual(d.estadoLocal.primeInventory, {
    "Ash Prime Chassis": 1,
    "Volt Prime Systems": 3,
  });
  const choque = d.sync.choqueArrozal();
  assert.ok(choque);
  assert.equal(choque.local.grano, 350);
  assert.equal(choque.remoto.grano, 900);
});

test("misma cuenta al reconectar sigue sin preguntar", async () => {
  const simA = creaDriveSimulado({ cuenta: "cuenta-a" });
  const d = creaDispositivo(simA, {
    id: "disp-a",
    inventory: [{ name: "Lith A1", count: 4 }],
    partida: partidaConGrano(300),
  });
  await d.sync.conectar();
  await d.sync.desconectar();

  d.cambiaCuenta(simA, "tok-a-2");
  await d.sync.conectar();
  assert.equal(d.sync.estado(), "sincronizado");
  assert.equal(d.sync.hayCopiaAnterior(), false);
  assert.equal(d.sync.choqueArrozal(), null);
});

test("usuario antiguo sin meta.cuenta: archivo existente sigue y anota cuenta; 404 pregunta", async () => {
  const simA = creaDriveSimulado({ cuenta: "cuenta-a" });
  const idArchivo = simA.ponArchivo(`${PREFIJO_ARCHIVO_INV}disp-a.json`, JSON.stringify({
    v: VERSION_SYNC, dispositivo: "disp-a", reliquias: { "Lith A1": [2, T0] }, piezas: {},
  }));

  const lsMisma = new Map([[CLAVE_SYNC_COPIA, JSON.stringify({
    dispositivo: "disp-a",
    archivoPropioId: idArchivo,
    conectado: true,
    copia: { reliquias: { "Lith A1": [2, T0] }, piezas: {} },
  })]]);
  const misma = creaDispositivo(simA, { ls: lsMisma });
  await misma.sync.iniciar();
  assert.equal(misma.sync.estado(), "sincronizado");
  assert.equal(misma.leeMeta().cuenta, "cuenta-a");

  const simB = creaDriveSimulado({ cuenta: "cuenta-b" });
  const lsOtra = new Map([[CLAVE_SYNC_COPIA, JSON.stringify({
    dispositivo: "disp-a",
    archivoPropioId: idArchivo,
    conectado: true,
    copia: { reliquias: { "Lith A1": [2, T0] }, piezas: {} },
  })]]);
  const otra = creaDispositivo(simB, { ls: lsOtra });
  await otra.sync.iniciar();
  assert.equal(otra.sync.estado(), "otra_cuenta");
  assert.equal(otra.leeMeta().cuenta, undefined);
  assert.equal(simB.escrituras(), 0);
});

test("fallo de red al comprobar no sube nada y el reintento vuelve a comprobar", async (tc) => {
  tc.mock.method(console, "warn", () => {});
  const simA = creaDriveSimulado({ cuenta: "cuenta-a" });
  const simB = creaDriveSimulado({ cuenta: "cuenta-b" });
  const d = creaDispositivo(simA, {
    id: "disp-a",
    inventory: [{ name: "Lith A1", count: 3 }],
  });
  await d.sync.conectar();
  await d.sync.desconectar();

  d.cambiaCuenta(simB, "tok-b");
  simB.inyectaError("network");
  await d.sync.conectar();

  assert.equal(d.sync.estado(), "sin_conexion");
  assert.deepEqual(llamadasDeArchivos(simB), []);
  assert.equal(d.timers.size, 1);

  const [tid, entry] = [...d.timers.entries()][0];
  d.timers.delete(tid);
  await entry.fn();

  assert.equal(d.sync.estado(), "otra_cuenta");
  assert.deepEqual(llamadasDeArchivos(simB), []);
});

test("recuperaAnterior desconecta sin revocar, restaura todo y conserva copia si falla la escritura", async (tc) => {
  tc.mock.method(console, "warn", () => {});
  const simA = creaDriveSimulado({ cuenta: "cuenta-a" });
  const simB = creaDriveSimulado({ cuenta: "cuenta-b" });
  simB.ponArchivo(`${PREFIJO_ARCHIVO_INV}remoto-b.json`, JSON.stringify({
    v: VERSION_SYNC, dispositivo: "remoto-b", reliquias: { "Axi B1": [8, T0] }, piezas: {},
  }));
  let sinEspacio = false;
  const d = creaDispositivo(simA, {
    id: "disp-a",
    inventory: [{ name: "Lith A1", count: 5 }],
    primeInventory: { "Ash Prime Chassis": 2 },
    partida: partidaConGrano(600),
    fallaEscritura: (k) => sinEspacio && k === CLAVE_ARROZAL,
  });
  await d.sync.conectar();
  await d.sync.desconectar();

  d.cambiaCuenta(simB, "tok-b");
  await d.sync.conectar();
  await d.sync.resuelveCuenta("cuenta");
  assert.deepEqual(d.estadoLocal.inventory, [{ name: "Axi B1", count: 8 }]);
  assert.equal(d.leePartida(), null);

  sinEspacio = true;
  d.desconexiones.length = 0;
  assert.deepEqual(await d.sync.recuperaAnterior(), { ok: false });
  assert.equal(d.sync.estado(), "desconectado");
  assert.deepEqual(d.desconexiones, [{ revocar: false }]);
  assert.equal(d.sync.hayCopiaAnterior(), true);

  sinEspacio = false;
  const escriturasAntes = simB.escrituras();
  assert.deepEqual(await d.sync.recuperaAnterior(), { ok: true });
  assert.equal(d.sync.estado(), "desconectado");
  assert.deepEqual(d.estadoLocal.inventory, [{ name: "Lith A1", count: 5 }]);
  assert.deepEqual(d.estadoLocal.primeInventory, { "Ash Prime Chassis": 2 });
  assert.equal(d.leePartida().grano, 600);
  assert.equal(d.leeMeta().cuenta, "cuenta-a");
  assert.equal(d.leeMeta().copia, null);
  assert.equal(d.leeMeta().archivoPropioId, null);
  assert.deepEqual(d.leeMetaArz(), { reloj: {}, sucia: false });
  assert.equal(d.sync.hayCopiaAnterior(), false);
  assert.equal(simB.escrituras(), escriturasAntes);
});

test("revocación fallida en web y en escritorio devuelve revocado=false y borrarCopia lo devuelve", async (tc) => {
  tc.mock.method(console, "warn", () => {});
  const sesion = new Map();
  const storageSesion = () => ({
    getItem: (k) => (sesion.has(k) ? sesion.get(k) : null),
    setItem: (k, v) => sesion.set(k, String(v)),
    removeItem: (k) => sesion.delete(k),
  });

  const conToken = () => {
    sesion.set("vs_drive_token", JSON.stringify({ accessToken: "tok-web", expiresAt: T0 + 3_600_000 }));
  };

  conToken();
  const authErrorWeb = creaAuthDrive({
    escritorio: false,
    webId: "web-id",
    session: storageSesion,
    ahora: () => T0,
    cargaGisFn: async () => true,
    oauth2De: () => ({ revoke: (_tok, cb) => cb({ successful: false, error: "network" }) }),
  });
  assert.deepEqual(await authErrorWeb.desconectar({ revocar: true }), { revocado: false });

  conToken();
  const authTimeoutWeb = creaAuthDrive({
    escritorio: false,
    webId: "web-id",
    session: storageSesion,
    ahora: () => T0,
    cargaGisFn: async () => true,
    oauth2De: () => ({ revoke: () => {} }),
    revokeTimeoutMs: 25,
  });
  assert.deepEqual(await authTimeoutWeb.desconectar({ revocar: true }), { revocado: false });

  const authSinToken = creaAuthDrive({
    escritorio: false,
    webId: "web-id",
    session: storageSesion,
    ahora: () => T0,
    cargaGisFn: async () => true,
    oauth2De: () => ({ revoke: (_tok, cb) => cb({ successful: true }) }),
  });
  assert.deepEqual(await authSinToken.desconectar({ revocar: true }), { revocado: false });

  conToken();
  const authOkWeb = creaAuthDrive({
    escritorio: false,
    webId: "web-id",
    session: storageSesion,
    ahora: () => T0,
    cargaGisFn: async () => true,
    oauth2De: () => ({ revoke: (_tok, cb) => cb({ successful: true }) }),
  });
  assert.deepEqual(await authOkWeb.desconectar({ revocar: true }), { revocado: true });

  const authDeskFallo = creaAuthDrive({
    escritorio: true,
    desktopId: "desk-id",
    pideEscritorio: async () => ({ ok: true, revocado: false }),
  });
  assert.deepEqual(await authDeskFallo.desconectar({ revocar: true }), { revocado: false });

  const authDeskOk = creaAuthDrive({
    escritorio: true,
    desktopId: "desk-id",
    pideEscritorio: async () => ({ ok: true, revocado: true }),
  });
  assert.deepEqual(await authDeskOk.desconectar({ revocar: true }), { revocado: true });
  assert.deepEqual(await authDeskOk.desconectar({ revocar: false }), { revocado: false });

  const sim = creaDriveSimulado({ cuenta: "cuenta-a" });
  const d = creaDispositivo(sim, {
    id: "disp-a",
    inventory: [{ name: "Lith A1", count: 2 }],
    revocado: false,
  });
  await d.sync.conectar();
  assert.deepEqual(await d.sync.borrarCopia(), { ok: true, revocado: false });
  assert.equal(sim.archivos.size, 0);
});

test("al entrar en otra_cuenta la líder avisa ya lista para abrir la ventana y bloquea resuelveCuenta mientras trabaja", async () => {
  const simA = creaDriveSimulado({ cuenta: "cuenta-a" });
  const simB = creaDriveSimulado({ cuenta: "cuenta-b" });
  const d = creaDispositivo(simA, {
    id: "disp-a",
    inventory: [{ name: "Lith A1", count: 2 }],
  });
  await d.sync.conectar();
  await d.sync.desconectar();

  const avisosOtra = [];
  d.sync.suscribeEstado((est) => {
    if (est === "otra_cuenta") avisosOtra.push(d.sync.puedeResolverCuenta());
  });

  d.cambiaCuenta(simB, "tok-b");
  const puerta = simB.retenCuenta();
  const conectando = d.sync.conectar();
  await puerta.enCurso;
  assert.equal(d.sync.puedeResolverCuenta(), false);
  assert.deepEqual(await d.sync.resuelveCuenta("cuenta"), { ok: false });

  puerta.abre();
  await conectando;
  assert.deepEqual(avisosOtra, [true]);
  assert.equal(d.sync.puedeResolverCuenta(), true);
});

test("tras copiar reconectar, otra pestaña líder con token válido o escritorio al volver a la vista reintentan sin bucles", async () => {
  const simA = creaDriveSimulado({ cuenta: "cuenta-a" });
  const locks = creaLocksSimulados();
  const lider = creaDispositivo(simA, {
    id: "disp-a",
    inventory: [{ name: "Lith A1", count: 2 }],
    locks,
  });
  await lider.sync.conectar();
  await asienta();

  const seguidora = creaDispositivo(simA, {
    ls: lider.ls,
    locks,
    tokenInicial: "tok-a-2",
  });
  await seguidora.sync.iniciar();
  await asienta();
  assert.equal(seguidora.sync.estado(), "sincronizado");

  lider.guardaLocal([{ name: "Lith A1", count: 4 }]);
  simA.inyectaError({ status: 401 });
  await lider.sync.subeAhora();
  assert.equal(lider.sync.estado(), "reconectar");

  seguidora.sync.alEstadoExterno(lider.ls.get(CLAVE_SYNC_ESTADO));
  await asienta();
  assert.equal(seguidora.sync.estado(), "sincronizado");
  assert.equal(seguidora.conectarLlamadas(), 0);

  const simB = creaDriveSimulado({ cuenta: "cuenta-b" });
  const desk = creaDispositivo(simA, {
    id: "disp-desk",
    esEscritorio: true,
    inventory: [{ name: "Meso M1", count: 1 }],
  });
  await desk.sync.conectar();
  const llamadasConectarAntes = desk.conectarLlamadas();

  desk.guardaLocal([{ name: "Meso M1", count: 3 }]);
  simA.inyectaError({ status: 401 });
  simA.inyectaError({ status: 401 });
  await desk.sync.subeAhora();
  assert.equal(desk.sync.estado(), "reconectar");
  assert.equal(desk.timers.size, 0);

  await desk.sync.setVisible(false);
  await desk.sync.setVisible(true);
  assert.equal(desk.sync.estado(), "sincronizado");
  assert.equal(desk.conectarLlamadas(), llamadasConectarAntes);

  desk.guardaLocal([{ name: "Meso M1", count: 5 }]);
  simA.inyectaError({ status: 401 });
  simA.inyectaError({ status: 401 });
  await desk.sync.subeAhora();
  assert.equal(desk.sync.estado(), "reconectar");

  desk.cambiaCuenta(simB, "tok-b");
  await desk.sync.setVisible(false);
  await desk.sync.setVisible(true);
  assert.equal(desk.sync.estado(), "otra_cuenta");
  assert.deepEqual(llamadasDeArchivos(simB), []);
  assert.equal(desk.conectarLlamadas(), llamadasConectarAntes);
});

test("fallos al resolver cuenta no suben datos, conservan otra_cuenta y meta, revierten y no machacan la copia buena al reintentar", async (tc) => {
  tc.mock.method(console, "warn", () => {});
  const simA = creaDriveSimulado({ cuenta: "cuenta-a" });
  const simB = creaDriveSimulado({ cuenta: "cuenta-b" });
  let modoFalloInv = false;
  let claveFalloEscritura = null;
  let claveFalloBorrado = null;

  const d = creaDispositivo(simA, {
    id: "disp-a",
    inventory: [{ name: "Lith A1", count: 5 }],
    primeInventory: { "Ash Prime Chassis": 2 },
    partida: partidaConGrano(750),
    fallaInventario: () => modoFalloInv,
    fallaEscritura: (k) => k === claveFalloEscritura,
    fallaBorrado: (k) => k === claveFalloBorrado,
  });
  await d.sync.conectar();
  await d.sync.desconectar();

  d.cambiaCuenta(simB, "tok-b");
  await d.sync.conectar();
  assert.equal(d.sync.estado(), "otra_cuenta");

  const compruebaIntacto = () => {
    assert.equal(d.sync.estado(), "otra_cuenta");
    assert.equal(d.sync.puedeResolverCuenta(), true);
    assert.equal(d.leeMeta().cuenta, "cuenta-a");
    assert.deepEqual(llamadasDeArchivos(simB), []);
    assert.deepEqual(d.estadoLocal.inventory, [{ name: "Lith A1", count: 5 }]);
    assert.deepEqual(d.estadoLocal.primeInventory, { "Ash Prime Chassis": 2 });
    assert.equal(d.leePartida().grano, 750);
  };

  modoFalloInv = true;
  assert.deepEqual(await d.sync.resuelveCuenta("cuenta"), { ok: false });
  modoFalloInv = false;
  compruebaIntacto();

  claveFalloBorrado = CLAVE_ARROZAL;
  assert.deepEqual(await d.sync.resuelveCuenta("cuenta"), { ok: false });
  claveFalloBorrado = null;
  compruebaIntacto();

  claveFalloEscritura = CLAVE_ARROZAL_SYNC;
  assert.deepEqual(await d.sync.resuelveCuenta("cuenta"), { ok: false });
  compruebaIntacto();
  assert.deepEqual(await d.sync.resuelveCuenta("juntar"), { ok: false });
  claveFalloEscritura = null;
  compruebaIntacto();

  claveFalloEscritura = CLAVE_SYNC_COPIA;
  assert.deepEqual(await d.sync.resuelveCuenta("cuenta"), { ok: false });
  compruebaIntacto();
  assert.deepEqual(await d.sync.resuelveCuenta("juntar"), { ok: false });
  claveFalloEscritura = null;
  compruebaIntacto();
  const trasRecarga = creaDispositivo(simB, { ls: d.ls, tokenInicial: "tok-b" });
  await trasRecarga.sync.iniciar();
  assert.equal(trasRecarga.sync.estado(), "otra_cuenta");
  assert.equal(trasRecarga.leeMeta().cuenta, "cuenta-a");
  assert.deepEqual(llamadasDeArchivos(simB), []);

  let contandoInv = false;
  let intentosInv = 0;
  const dParcial = creaDispositivo(simA, {
    id: "disp-p",
    inventory: [{ name: "Lith A1", count: 5 }],
    primeInventory: { "Ash Prime Chassis": 2 },
    partida: partidaConGrano(750),
    fallaInventario: () => {
      if (!contandoInv) return false;
      intentosInv++;
      return intentosInv === 2;
    },
    fallaBorrado: (k) => claveFalloBorrado === k,
  });
  await dParcial.sync.conectar();
  await dParcial.sync.desconectar();
  dParcial.cambiaCuenta(simB, "tok-b");
  await dParcial.sync.conectar();
  assert.equal(dParcial.sync.estado(), "otra_cuenta");

  contandoInv = true;
  claveFalloBorrado = CLAVE_ARROZAL;
  assert.deepEqual(await dParcial.sync.resuelveCuenta("cuenta"), { ok: false });
  contandoInv = false;
  claveFalloBorrado = null;
  assert.equal(dParcial.sync.estado(), "otra_cuenta");
  assert.equal(dParcial.leeMeta().cuenta, "cuenta-a");
  assert.deepEqual(llamadasDeArchivos(simB), []);
  assert.deepEqual(dParcial.estadoLocal.inventory, []);
  assert.deepEqual(dParcial.leeCopiaAnterior().inventory, [{ name: "Lith A1", count: 5 }]);
  assert.equal(JSON.parse(dParcial.leeCopiaAnterior().arrozal).grano, 750);

  assert.deepEqual(await dParcial.sync.resuelveCuenta("cuenta"), { ok: true });
  assert.equal(dParcial.sync.estado(), "sincronizado");
  assert.deepEqual(dParcial.leeCopiaAnterior().inventory, [{ name: "Lith A1", count: 5 }]);
  assert.deepEqual(dParcial.leeCopiaAnterior().primeInventory, { "Ash Prime Chassis": 2 });
  assert.equal(JSON.parse(dParcial.leeCopiaAnterior().arrozal).grano, 750);
});

test("guardaMeta evita escrituras idénticas pero vuelve a escribir si otro cambia la clave", () => {
  const mapa = new Map();
  let escrituras = 0;
  const cuenta = creaCuentaDrive({
    storage: () => ({
      getItem: (k) => (mapa.has(k) ? mapa.get(k) : null),
      setItem: (k, v) => {
        escrituras++;
        mapa.set(k, String(v));
      },
      removeItem: (k) => mapa.delete(k),
    }),
  });
  const meta = { dispositivo: "d1", archivoPropioId: null, conectado: true, copia: null, cuenta: "c1" };
  assert.equal(cuenta.guardaMeta(meta), true);
  assert.equal(escrituras, 1);
  assert.equal(cuenta.guardaMeta(meta), true);
  assert.equal(escrituras, 1);
  mapa.set(CLAVE_SYNC_COPIA, JSON.stringify({ ...meta, cuenta: "otra" }));
  assert.equal(cuenta.guardaMeta(meta), true);
  assert.equal(escrituras, 2);
  assert.equal(JSON.parse(mapa.get(CLAVE_SYNC_COPIA)).cuenta, "c1");
  assert.equal(creaCuentaDrive({ storage: () => null }).guardaMeta(meta), true);
});

test("las peticiones de Drive usan cache no-store", async () => {
  let opciones = null;
  const drive = creaClienteDrive({
    fetch: async (_url, init) => {
      opciones = init;
      return new Response(JSON.stringify({ user: { permissionId: "c1" } }), { status: 200 });
    },
    getToken: async () => "tok",
  });
  const res = await drive.cuenta();
  assert.equal(res.ok, true);
  assert.equal(opciones.cache, "no-store");
});

test("cambiar de cuenta respalda y limpia arcaneInventory, y recuperaAnterior lo restaura", async () => {
  const simA = creaDriveSimulado({ cuenta: "cuenta-a" });
  const simB = creaDriveSimulado({ cuenta: "cuenta-b" });
  simB.ponArchivo(`${PREFIJO_ARCHIVO_INV}remoto-b.json`, JSON.stringify({
    v: VERSION_SYNC,
    dispositivo: "remoto-b",
    reliquias: {},
    piezas: {},
    arcanos: { arcane_aegis: [1, T0] },
  }));

  const d = creaDispositivo(simA, {
    id: "disp-a",
    arcaneInventory: { arcane_energize: 6, molt_augmented: 12 },
  });
  await d.sync.conectar();
  await d.sync.desconectar();

  d.cambiaCuenta(simB, "tok-b");
  await d.sync.conectar();
  assert.equal(d.sync.estado(), "otra_cuenta");

  assert.deepEqual(await d.sync.resuelveCuenta("cuenta"), { ok: true });
  assert.deepEqual(d.estadoLocal.arcaneInventory, { arcane_aegis: 1 });
  assert.deepEqual(d.leeCopiaAnterior().arcaneInventory, { arcane_energize: 6, molt_augmented: 12 });

  assert.deepEqual(await d.sync.recuperaAnterior(), { ok: true });
  assert.deepEqual(d.estadoLocal.arcaneInventory, { arcane_energize: 6, molt_augmented: 12 });
});
