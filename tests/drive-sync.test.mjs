import { test } from "node:test";
import assert from "node:assert/strict";
import {
  VERSION_SYNC,
  PREFIJO_ARCHIVO_INV,
  validaArchivoSync,
  mezclaDocumentos,
} from "../deploy/js/utils/inventory/sync_inventario.js";
import { creaClienteDrive } from "../deploy/js/repositories/drive.repository.js";
import { creaAuthDrive } from "../deploy/js/repositories/drive_auth.repository.js";
import { creaSyncDrive, CLAVE_SYNC_COPIA } from "../deploy/js/services/inventory/drive_sync.service.js";
import { DRIVE_SYNC_TEXTS } from "../deploy/js/assets/drive_sync_texts.js";

function creaDriveSimulado() {
  const archivos = new Map();
  let seq = 0;
  let tick = 1000;
  const llamadas = [];
  const errores = [];
  const puertas = [];

  const sigResp = (tipo, detalle = {}) => {
    llamadas.push({ tipo, ...detalle });
    if (errores.length) return errores.shift();
    return null;
  };

  const fetchSim = async (url, init = {}) => {
    const u = new URL(url);
    const method = init.method || "GET";
    const auth = init.headers?.Authorization || "";
    const err = sigResp(method, { path: u.pathname, query: u.search });
    if (err === "network") throw new TypeError("offline");
    if (err) {
      return new Response(JSON.stringify(err.body || {}), {
        status: err.status,
        headers: err.headers || { "Content-Type": "application/json" },
      });
    }
    if (!auth.startsWith("Bearer ")) return new Response("{}", { status: 401 });
    if ((method === "POST" || method === "PATCH") && puertas.length) {
      const { llega, abierta } = puertas.shift();
      llega();
      await abierta;
    }

    if (u.pathname === "/drive/v3/files" && method === "GET") {
      const files = [...archivos.values()].map((f) => ({
        id: f.id,
        name: f.name,
        modifiedTime: f.modifiedTime,
        size: String(Buffer.byteLength(f.texto, "utf8")),
      }));
      return new Response(JSON.stringify({ files }), { status: 200 });
    }
    if (u.pathname === "/upload/drive/v3/files" && method === "POST") {
      const partes = String(init.body || "").split("\r\n\r\n");
      const meta = JSON.parse(partes[1].split("\r\n--")[0]);
      const texto = partes[2].split("\r\n--")[0];
      const id = `f${++seq}`;
      const modifiedTime = new Date(tick += 1000).toISOString();
      archivos.set(id, { id, name: meta.name, texto, modifiedTime });
      return new Response(JSON.stringify({ id, name: meta.name, modifiedTime }), { status: 200 });
    }
    const m = /^\/(?:upload\/)?drive\/v3\/files\/([^/]+)$/.exec(u.pathname);
    if (m) {
      const id = decodeURIComponent(m[1]);
      const f = archivos.get(id);
      if (method === "GET" && u.searchParams.get("alt") === "media") {
        if (!f) return new Response("{}", { status: 404 });
        return new Response(f.texto, {
          status: 200,
          headers: { "Content-Length": String(Buffer.byteLength(f.texto, "utf8")) },
        });
      }
      if (method === "GET") {
        if (!f) return new Response("{}", { status: 404 });
        return new Response(JSON.stringify({
          id: f.id,
          name: f.name,
          modifiedTime: f.modifiedTime,
          size: String(Buffer.byteLength(f.texto, "utf8")),
        }), { status: 200 });
      }
      if (method === "PATCH") {
        if (!f) return new Response("{}", { status: 404 });
        f.texto = String(init.body || "");
        f.modifiedTime = new Date(tick += 1000).toISOString();
        return new Response(JSON.stringify({ id: f.id, name: f.name, modifiedTime: f.modifiedTime }), { status: 200 });
      }
      if (method === "DELETE") {
        archivos.delete(id);
        return new Response("", { status: 204 });
      }
    }
    return new Response("{}", { status: 404 });
  };

  return {
    archivos,
    llamadas,
    inyectaError(e) { errores.push(e); },
    escrituras: () => llamadas.filter((l) => l.tipo === "PATCH" || l.tipo === "POST").length,
    copiaDe(id) {
      const f = [...archivos.values()].find((a) => a.name === `${PREFIJO_ARCHIVO_INV}${id}.json`);
      return f ? JSON.parse(f.texto) : null;
    },
    retenSubida() {
      let abre;
      let llega;
      const abierta = new Promise((r) => { abre = r; });
      const enCurso = new Promise((r) => { llega = r; });
      puertas.push({ llega, abierta });
      return { abre, enCurso };
    },
    ponArchivo(name, texto) {
      const id = `f${++seq}`;
      const modifiedTime = new Date(tick += 1000).toISOString();
      archivos.set(id, { id, name, texto, modifiedTime });
      return id;
    },
    fetch: fetchSim,
  };
}

function creaDispositivo(sim, {
  id = "disp-a",
  inventory = [],
  primeInventory = {},
  ahora = () => 1_700_000_000_000,
  tokenInicial = "tok-ok",
  online = true,
  azar = () => 0.5,
  locks = null,
  perdido = false,
  ls = new Map([[CLAVE_SYNC_COPIA, JSON.stringify({
    dispositivo: id,
    archivoPropioId: null,
    conectado: false,
    copia: null,
  })]]),
} = {}) {
  const estadoLocal = { inventory: structuredClone(inventory), primeInventory: structuredClone(primeInventory) };
  const avisos = [];
  const oyentesGancho = new Map();
  const timers = new Map();
  let nextTimer = 1;
  let token = tokenInicial;
  let enLinea = online;

  const auth = {
    disponible: () => true,
    esEscritorio: () => false,
    tokenVigente: () => token,
    conectar: async () => (token ? { ok: true, accessToken: token } : { ok: false, motivo: "error" }),
    renovar: async () => (token ? { ok: true, accessToken: token } : { ok: false, motivo: "reconectar" }),
    tieneSesionGuardada: async () => Boolean(token),
    invalidaToken: () => { token = null; },
    desconectar: async () => { token = null; },
  };
  const drive = creaClienteDrive({ fetch: sim.fetch, getToken: async () => token });
  const sync = creaSyncDrive({
    auth,
    drive,
    storage: () => ({
      getItem: (k) => (ls.has(k) ? ls.get(k) : null),
      setItem: (k, v) => ls.set(k, String(v)),
      removeItem: (k) => ls.delete(k),
    }),
    locks: () => locks,
    refresca: () => {},
    inventarioPerdido: () => {
      const antes = perdido;
      perdido = false;
      return antes;
    },
    enLinea: () => enLinea,
    ahora,
    reloj: ahora,
    azar,
    leeEstado: () => ({ inventory: estadoLocal.inventory, primeInventory: estadoLocal.primeInventory }),
    aplicaInventario: ({ inventory: inv, primeInventory: prime }) => {
      if (inv !== undefined) estadoLocal.inventory = structuredClone(inv);
      if (prime !== undefined) estadoLocal.primeInventory = structuredClone(prime);
      for (const fn of oyentesGancho.get("estado-guardado") || []) fn({ origen: "remoto" });
      return true;
    },
    escuchaGancho: (tema, fn) => {
      if (!oyentesGancho.has(tema)) oyentesGancho.set(tema, new Set());
      oyentesGancho.get(tema).add(fn);
      return () => oyentesGancho.get(tema).delete(fn);
    },
    setTimer: (fn, ms) => {
      const tid = nextTimer++;
      timers.set(tid, { fn, ms });
      return tid;
    },
    clearTimer: (tid) => timers.delete(tid),
  });
  sync.suscribeAviso((a) => avisos.push(a));

  return {
    sync,
    estadoLocal,
    avisos,
    timers,
    ls,
    setToken: (t) => { token = t; },
    setOnline: (v) => { enLinea = v; sync.setEnLinea(v); },
    guardaLocal(inv, prime) {
      if (inv !== undefined) estadoLocal.inventory = inv;
      if (prime !== undefined) estadoLocal.primeInventory = prime;
      for (const fn of oyentesGancho.get("estado-guardado") || []) fn({ origen: "local" });
    },
  };
}

function creaLocksSimulados() {
  let cola = Promise.resolve();
  return {
    request(_nombre, fn) {
      const turno = cola.then(fn);
      cola = turno.catch(() => {});
      return turno;
    },
  };
}

const asienta = () => new Promise((r) => setTimeout(r, 20));

test("textos ES y EN tienen exactamente las mismas claves no vacías", () => {
  const es = Object.keys(DRIVE_SYNC_TEXTS.es).sort();
  const en = Object.keys(DRIVE_SYNC_TEXTS.en).sort();
  assert.deepEqual(es, en);
  for (const k of es) {
    assert.ok(DRIVE_SYNC_TEXTS.es[k].trim().length > 0);
    assert.ok(DRIVE_SYNC_TEXTS.en[k].trim().length > 0);
  }
});

test("dos dispositivos convergen con cambios en objetos distintos y en el mismo", async () => {
  const sim = creaDriveSimulado();
  let t = 1_700_000_000_000;
  const a = creaDispositivo(sim, { id: "disp-a", ahora: () => t });
  const b = creaDispositivo(sim, { id: "disp-b", ahora: () => t });

  await a.sync.conectar();
  await b.sync.conectar();

  t += 1000;
  a.guardaLocal([{ name: "Lith A1", count: 2 }], { "Ash Prime Chassis": 2 });
  await a.sync.subeAhora();

  b.guardaLocal([{ name: "Axi B1", count: 3 }], { "Ash Prime Chassis": 5 });
  await b.sync.subeAhora();

  await a.sync.sincronizaAhora();
  await b.sync.sincronizaAhora();

  assert.deepEqual(a.estadoLocal.primeInventory, { "Ash Prime Chassis": 5 });
  assert.deepEqual(b.estadoLocal.primeInventory, { "Ash Prime Chassis": 5 });
  assert.equal(a.estadoLocal.inventory.length, 2);
  assert.equal(b.estadoLocal.inventory.length, 2);

  const empate = mezclaDocumentos([
    { dispositivo: "disp-a", reliquias: { "Neo N1": [1, 5000] }, piezas: {} },
    { dispositivo: "disp-z", reliquias: { "Neo N1": [9, 5000] }, piezas: {} },
  ]);
  assert.deepEqual(empate.reliquias, { "Neo N1": [9, 5000] });
});

test("un borrado se propaga al otro dispositivo y no genera bucle de subidas", async () => {
  const sim = creaDriveSimulado();
  let t = 1_700_000_000_000;
  const a = creaDispositivo(sim, {
    id: "disp-a",
    inventory: [{ name: "Lith A1", count: 2 }],
    primeInventory: { "Ash Prime Chassis": 2 },
    ahora: () => t,
  });
  const b = creaDispositivo(sim, { id: "disp-b", ahora: () => t });

  await a.sync.conectar();
  await b.sync.conectar();
  assert.deepEqual(b.estadoLocal.inventory, [{ name: "Lith A1", count: 2 }]);

  t += 2000;
  a.guardaLocal([], {});
  await a.sync.subeAhora();

  const escriturasAntes = sim.llamadas.filter((l) => l.tipo === "PATCH" || l.tipo === "POST").length;
  await b.sync.sondeaAhora();

  assert.deepEqual(b.estadoLocal.inventory, []);
  assert.deepEqual(b.estadoLocal.primeInventory, {});
  const escriturasDespues = sim.llamadas.filter((l) => l.tipo === "PATCH" || l.tipo === "POST").length;
  assert.equal(escriturasDespues, escriturasAntes);
});

test("primera conexión sin datos sube lo local; con datos suma lo propio, gana Drive en diferencias y ofrece deshacer", async () => {
  const sim = creaDriveSimulado();
  let t = 1_700_000_000_000;
  const a = creaDispositivo(sim, {
    id: "disp-a",
    inventory: [{ name: "Lith A1", count: 5 }],
    primeInventory: { "Ash Prime Chassis": 4 },
    ahora: () => t,
  });
  await a.sync.conectar();
  assert.equal(sim.archivos.size, 1);
  assert.equal(a.avisos.length, 0);

  t += 1000;
  const b = creaDispositivo(sim, {
    id: "disp-b",
    inventory: [{ name: "Lith A1", count: 1 }, { name: "Meso C1", count: 2 }],
    primeInventory: { "Ash Prime Chassis": 1, "Volt Prime Systems": 3 },
    ahora: () => t,
  });
  await b.sync.conectar();

  assert.deepEqual(b.estadoLocal.inventory, [
    { name: "Lith A1", count: 5 },
    { name: "Meso C1", count: 2 },
  ]);
  assert.deepEqual(b.estadoLocal.primeInventory, {
    "Ash Prime Chassis": 4,
    "Volt Prime Systems": 3,
  });
  const aviso = b.avisos.find((x) => x.tipo === "primera_mezcla");
  assert.ok(aviso);
  assert.deepEqual(aviso.revierteInv(b.estadoLocal.inventory), [
    { name: "Lith A1", count: 1 },
    { name: "Meso C1", count: 2 },
  ]);
  assert.deepEqual(aviso.reviertePrime(b.estadoLocal.primeInventory), {
    "Ash Prime Chassis": 1,
    "Volt Prime Systems": 3,
  });
});

test("primera conexión con inventario local vacío nunca borra lo remoto", async () => {
  const sim = creaDriveSimulado();
  const t = 1_700_000_000_000;
  sim.ponArchivo(`${PREFIJO_ARCHIVO_INV}remoto.json`, JSON.stringify({
    v: VERSION_SYNC,
    dispositivo: "remoto",
    reliquias: { "Axi K1": [7, t] },
    piezas: { "Nova Prime Blueprint": [2, t] },
  }));

  const vacio = creaDispositivo(sim, { id: "disp-vacio", inventory: [], primeInventory: {}, ahora: () => t });
  await vacio.sync.conectar();

  assert.deepEqual(vacio.estadoLocal.inventory, [{ name: "Axi K1", count: 7 }]);
  assert.deepEqual(vacio.estadoLocal.primeInventory, { "Nova Prime Blueprint": 2 });
  assert.equal(vacio.avisos.length, 0);
});

test("archivo malo se ignora avisando una vez sin tumbar el resto; versión futura bloquea y pide actualizar", async (t) => {
  t.mock.method(console, "warn", () => {});
  const sim = creaDriveSimulado();
  const ahora = 1_700_000_000_000;
  sim.ponArchivo(`${PREFIJO_ARCHIVO_INV}malo.json`, "{roto");
  sim.ponArchivo(`${PREFIJO_ARCHIVO_INV}bueno.json`, JSON.stringify({
    v: VERSION_SYNC,
    dispositivo: "bueno",
    reliquias: { "Lith G1": [3, ahora] },
    piezas: {},
  }));

  const d = creaDispositivo(sim, { id: "disp-a", ahora: () => ahora });
  await d.sync.conectar();
  await d.sync.sincronizaAhora();

  assert.deepEqual(d.estadoLocal.inventory, [{ name: "Lith G1", count: 3 }]);
  assert.equal(d.avisos.filter((x) => x.tipo === "archivo_malo").length, 1);

  assert.equal(validaArchivoSync(JSON.stringify({
    v: 1, dispositivo: "otro", reliquias: { "Lith A1": [1, ahora + 6 * 60_000] }, piezas: {},
  }), ahora).ok, false);
  assert.equal(validaArchivoSync('{"v":1,"dispositivo":"otro","reliquias":{},"piezas":{"__proto__":[1,100]}}', ahora).ok, false);

  sim.ponArchivo(`${PREFIJO_ARCHIVO_INV}futuro.json`, JSON.stringify({
    v: 2,
    dispositivo: "futuro",
    reliquias: { "Lith G1": [99, ahora] },
    piezas: {},
  }));
  await d.sync.sincronizaAhora();
  assert.equal(d.sync.estado(), "actualizar");
  assert.deepEqual(d.estadoLocal.inventory, [{ name: "Lith G1", count: 3 }]);
  assert.equal(d.avisos.filter((x) => x.tipo === "version_futura").length, 1);
});

test("token caducado o 401 pasa a reconectar sin perder cambios ni abrir ventanas", async () => {
  const sim = creaDriveSimulado();
  const d = creaDispositivo(sim, { id: "disp-a" });
  await d.sync.conectar();
  assert.equal(d.sync.estado(), "sincronizado");

  d.guardaLocal([{ name: "Neo N9", count: 4 }], {});
  sim.inyectaError({ status: 401 });
  await d.sync.subeAhora();

  assert.equal(d.sync.estado(), "reconectar");
  d.setToken("tok-nuevo");
  await d.sync.conectar();
  assert.equal(d.sync.estado(), "sincronizado");
  const propio = [...sim.archivos.values()].find((f) => f.name === `${PREFIJO_ARCHIVO_INV}disp-a.json`);
  assert.equal(JSON.parse(propio.texto).reliquias["Neo N9"][0], 4);
});

test("error de red y 429 reintentan con espera creciente y conservan los cambios", async (t) => {
  t.mock.method(console, "warn", () => {});
  const sim = creaDriveSimulado();
  const d = creaDispositivo(sim, { id: "disp-a", azar: () => 0.5 });
  await d.sync.conectar();

  const sacaUltimoTimer = () => {
    const [tid, entry] = [...d.timers.entries()].at(-1);
    d.timers.delete(tid);
    return entry;
  };

  d.guardaLocal([{ name: "Meso M1", count: 2 }], {});
  sim.inyectaError("network");
  await d.sync.subeAhora();
  assert.equal(d.sync.estado(), "sin_conexion");
  const t1 = sacaUltimoTimer();
  assert.equal(t1.ms, 2000);

  sim.inyectaError({ status: 429 });
  await t1.fn();
  const t2 = sacaUltimoTimer();
  assert.equal(t2.ms, 4000);

  await t2.fn();
  assert.equal(d.sync.estado(), "sincronizado");
  const propio = [...sim.archivos.values()].find((f) => f.name === `${PREFIJO_ARCHIVO_INV}disp-a.json`);
  assert.equal(JSON.parse(propio.texto).reliquias["Meso M1"][0], 2);
});

test("un cambio local sin capturar no se revierte al llegar otro remoto", async () => {
  const sim = creaDriveSimulado();
  let t = 1_700_000_000_000;
  const a = creaDispositivo(sim, { id: "disp-a", primeInventory: { "Ash Prime Chassis": 1 }, ahora: () => t });
  const b = creaDispositivo(sim, { id: "disp-b", ahora: () => t });
  await a.sync.conectar();
  await b.sync.conectar();
  await a.sync.sincronizaAhora();

  t += 1000;
  b.guardaLocal([{ name: "Axi B1", count: 3 }]);
  await b.sync.subeAhora();
  a.estadoLocal.primeInventory = { "Ash Prime Chassis": 4 };
  await a.sync.sondeaAhora();

  assert.deepEqual(a.estadoLocal.primeInventory, { "Ash Prime Chassis": 4 });
  assert.deepEqual(a.estadoLocal.inventory, [{ name: "Axi B1", count: 3 }]);
  await a.sync.subeAhora();
  assert.equal(sim.copiaDe("disp-a").piezas["Ash Prime Chassis"][0], 4);
});

test("un cambio sin subir sobrevive a cerrar y se sube al reabrir", async () => {
  const sim = creaDriveSimulado();
  const antes = creaDispositivo(sim, { id: "disp-a" });
  await antes.sync.conectar();
  antes.guardaLocal([{ name: "Neo N9", count: 4 }]);
  antes.sync.detener();

  const despues = creaDispositivo(sim, { inventory: antes.estadoLocal.inventory, ls: antes.ls });
  await despues.sync.iniciar();

  assert.equal(sim.copiaDe("disp-a").reliquias["Neo N9"][0], 4);
});

test("si falla la segunda descarga, la primera se aplica en el reintento", async () => {
  const sim = creaDriveSimulado();
  const t = 1_700_000_000_000;
  const d = creaDispositivo(sim, { id: "disp-a", ahora: () => t });
  await d.sync.conectar();
  for (const [disp, nombre] of [["otro-1", "Lith A1"], ["otro-2", "Meso B2"]]) {
    sim.ponArchivo(`${PREFIJO_ARCHIVO_INV}${disp}.json`, JSON.stringify({
      v: VERSION_SYNC, dispositivo: disp, reliquias: { [nombre]: [2, t] }, piezas: {},
    }));
  }

  sim.inyectaError(null);
  sim.inyectaError(null);
  sim.inyectaError({ status: 500 });
  await d.sync.sincronizaAhora();
  assert.equal(d.sync.estado(), "sin_conexion");
  await d.sync.sincronizaAhora();

  assert.deepEqual(d.estadoLocal.inventory.map((r) => r.name).sort(), ["Lith A1", "Meso B2"]);
});

test("desconectar con una subida en curso no reactiva la sincronización", async () => {
  const sim = creaDriveSimulado();
  const d = creaDispositivo(sim, { id: "disp-a" });
  await d.sync.conectar();
  d.guardaLocal([{ name: "Neo N9", count: 4 }]);

  const subida = sim.retenSubida();
  const enMarcha = d.sync.subeAhora();
  await subida.enCurso;
  await d.sync.desconectar();
  subida.abre();
  await enMarcha;

  const meta = JSON.parse(d.ls.get(CLAVE_SYNC_COPIA));
  assert.equal(d.sync.estado(), "desconectado");
  assert.equal(d.timers.size, 0);
  assert.deepEqual([meta.conectado, meta.copia, meta.archivoPropioId], [false, null, null]);
  assert.deepEqual(d.estadoLocal.inventory, [{ name: "Neo N9", count: 4 }]);
});

test("desconectar mientras se da permiso no vuelve a conectar", async () => {
  const sim = creaDriveSimulado();
  const d = creaDispositivo(sim, { id: "disp-a" });
  const conexion = d.sync.conectar();
  await d.sync.desconectar();
  await conexion;

  assert.equal(d.sync.estado(), "desconectado");
  assert.equal(JSON.parse(d.ls.get(CLAVE_SYNC_COPIA)).conectado, false);
  assert.equal(sim.llamadas.length, 0);
});

test("un cambio hecho durante la primera subida se acaba subiendo", async () => {
  const sim = creaDriveSimulado();
  const d = creaDispositivo(sim, { id: "disp-a", inventory: [{ name: "Lith A1", count: 1 }] });
  const subida = sim.retenSubida();
  const conexion = d.sync.conectar();
  await subida.enCurso;
  d.guardaLocal([{ name: "Lith A1", count: 6 }]);
  subida.abre();
  await conexion;
  await d.sync.subeAhora();

  assert.equal(sim.copiaDe("disp-a").reliquias["Lith A1"][0], 6);
});

test("un cambio de otra pestaña durante la subida se acaba subiendo", async () => {
  const sim = creaDriveSimulado();
  const lider = creaDispositivo(sim, { id: "disp-a" });
  await lider.sync.conectar();
  const otra = creaDispositivo(sim, { ls: lider.ls, locks: { request: () => new Promise(() => {}) } });
  await otra.sync.iniciar();

  lider.guardaLocal([{ name: "Lith A1", count: 1 }]);
  const subida = sim.retenSubida();
  const enMarcha = lider.sync.subeAhora();
  await subida.enCurso;
  otra.guardaLocal([{ name: "Lith A1", count: 7 }]);
  lider.guardaLocal([{ name: "Lith A1", count: 7 }]);
  subida.abre();
  await enMarcha;
  await lider.sync.subeAhora();

  assert.equal(sim.copiaDe("disp-a").reliquias["Lith A1"][0], 7);
});

test("si falta el archivo propio se vuelve a crear sin deshacer cambios locales", async () => {
  const sim = creaDriveSimulado();
  let t = 1_700_000_000_000;
  const a = creaDispositivo(sim, { id: "disp-a", inventory: [{ name: "Lith A1", count: 2 }], ahora: () => t });
  const b = creaDispositivo(sim, { id: "disp-b", ahora: () => t });
  await a.sync.conectar();
  await b.sync.conectar();
  const propio = [...sim.archivos.values()].find((f) => f.name.includes("disp-a"));
  sim.archivos.delete(propio.id);

  t += 1000;
  a.guardaLocal([{ name: "Lith A1", count: 9 }]);
  await a.sync.sincronizaAhora();

  assert.deepEqual(a.estadoLocal.inventory, [{ name: "Lith A1", count: 9 }]);
  assert.equal(sim.copiaDe("disp-a").reliquias["Lith A1"][0], 9);
});

test("perder el guardado local recupera el inventario, y vaciarlo a propósito sí se propaga", async () => {
  const sim = creaDriveSimulado();
  let t = 1_700_000_000_000;
  const inventory = [{ name: "Lith A1", count: 4 }];
  const primeInventory = { "Ash Prime Chassis": 2 };
  const antes = creaDispositivo(sim, { id: "disp-a", inventory, primeInventory, ahora: () => t });
  const b = creaDispositivo(sim, { id: "disp-b", ahora: () => t });
  await antes.sync.conectar();
  await b.sync.conectar();
  antes.sync.detener();

  t += 1000;
  const a = creaDispositivo(sim, { ls: antes.ls, perdido: true, ahora: () => t });
  await a.sync.iniciar();
  await b.sync.sincronizaAhora();
  assert.deepEqual(a.estadoLocal, { inventory, primeInventory });
  assert.deepEqual(b.estadoLocal, { inventory, primeInventory });

  t += 1000;
  a.guardaLocal([], {});
  await a.sync.subeAhora();
  await a.sync.iniciar();
  await b.sync.sincronizaAhora();
  assert.deepEqual(a.estadoLocal, { inventory: [], primeInventory: {} });
  assert.deepEqual(b.estadoLocal, { inventory: [], primeInventory: {} });
});

test("al reconectar cuenta la última copia del propio dispositivo", async () => {
  const sim = creaDriveSimulado();
  let t = 1_700_000_000_000;
  const a = creaDispositivo(sim, {
    id: "disp-a",
    primeInventory: { "Braton Prime Barrel": 2, "Ash Prime Chassis": 1 },
    ahora: () => t,
  });
  const b = creaDispositivo(sim, { id: "disp-b", ahora: () => t });
  await a.sync.conectar();
  await b.sync.conectar();
  t += 1000;
  a.guardaLocal(undefined, { "Braton Prime Barrel": 5 });
  await a.sync.subeAhora();
  await a.sync.desconectar();

  a.setToken("tok-ok");
  t += 1000;
  await a.sync.conectar();
  assert.deepEqual(a.estadoLocal.primeInventory, { "Braton Prime Barrel": 5 });
  assert.equal(sim.copiaDe("disp-a").piezas["Braton Prime Barrel"][0], 5);
  assert.equal(a.avisos.length, 0);
});

test("sin espacio para guardar la copia local no crea un archivo nuevo en cada vuelta", async (t) => {
  t.mock.method(console, "warn", () => {});
  const sim = creaDriveSimulado();
  const lleno = { has: () => false, get: () => null, set: () => { throw new Error("quota"); }, delete: () => {} };
  const d = creaDispositivo(sim, { ls: lleno });
  await d.sync.conectar();
  await d.sync.sincronizaAhora();
  await d.sync.sincronizaAhora();
  assert.equal(sim.archivos.size, 1);
});

test("la pestaña visible toma el relevo cuando la otra se oculta", async () => {
  const sim = creaDriveSimulado();
  const locks = creaLocksSimulados();
  const a = creaDispositivo(sim, { id: "disp-a", locks });
  await a.sync.conectar();
  await asienta();
  const b = creaDispositivo(sim, { ls: a.ls, locks });
  await b.sync.iniciar();
  await asienta();
  assert.equal(b.sync.estado(), "sincronizado");

  const antes = sim.escrituras();
  b.guardaLocal([{ name: "Meso M1", count: 2 }]);
  await b.sync.subeAhora();
  assert.equal(sim.escrituras(), antes);

  await a.sync.setVisible(false);
  await asienta();
  assert.equal(sim.copiaDe("disp-a").reliquias["Meso M1"][0], 2);
  assert.equal(b.sync.estado(), "sincronizado");
});

test("al ocultar la pestaña se sube lo pendiente antes de soltar el turno", async () => {
  const sim = creaDriveSimulado();
  const d = creaDispositivo(sim, { id: "disp-a", locks: creaLocksSimulados() });
  await d.sync.conectar();
  await asienta();
  d.guardaLocal([{ name: "Neo N9", count: 4 }]);
  await d.sync.setVisible(false);
  assert.equal(sim.copiaDe("disp-a").reliquias["Neo N9"][0], 4);
  assert.equal(d.timers.size, 0);
});

test("config vacía no está disponible y no hace peticiones ni carga GIS", async () => {
  let cargoGis = false;
  let fetchLlamado = false;
  const auth = creaAuthDrive({
    escritorio: false,
    webId: "",
    desktopId: "",
    cargaGisFn: async () => { cargoGis = true; return true; },
  });
  const drive = creaClienteDrive({
    fetch: async () => { fetchLlamado = true; return new Response("{}"); },
    getToken: async () => auth.tokenVigente(),
  });
  const sync = creaSyncDrive({ auth, drive, locks: () => null });

  assert.equal(sync.disponible(), false);
  await sync.iniciar();
  const res = await sync.conectar();
  assert.equal(res.ok, false);
  assert.equal(cargoGis, false);
  assert.equal(fetchLlamado, false);
});
