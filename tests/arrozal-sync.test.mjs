import { test } from "node:test";
import assert from "node:assert/strict";
import {
  VERSION_SYNC_ARROZAL,
  PREFIJO_ARCHIVO_ARZ,
  CLAVE_ARROZAL,
  CLAVE_ARROZAL_SYNC,
  CLAVE_ARROZAL_OTRA,
  validaSobrePartida,
  comparaRelojes,
  uneRelojes,
} from "../deploy/js/utils/arrozal/sync_partida.js";
import { partidaNueva, VERSION_PARTIDA } from "../deploy/js/utils/arrozal/motor.js";
import { creaSyncArrozal, SUBIDA_PARTIDA_MS } from "../deploy/js/services/arrozal_sync.service.js";
import { creaClienteDrive } from "../deploy/js/repositories/drive.repository.js";
import { creaSyncDrive, CLAVE_SYNC_COPIA } from "../deploy/js/services/inventory/drive_sync.service.js";
import { ARROZAL_NUBE_TEXTS } from "../deploy/js/assets/arrozal_nube_texts.js";
import { creaDriveSimulado, creaLocksSimulados } from "./_helpers/drive-simulado.mjs";

const T0 = 1_800_000_000_000;

function partidaConGrano(grano, t = T0) {
  const p = partidaNueva(t);
  p.grano = grano;
  p.vida = Math.max(p.vida, grano);
  return p;
}

function creaDispositivo(sim, {
  id = "disp-a",
  inventory = [],
  primeInventory = {},
  partida = null,
  partidaCruda = null,
  ahora = () => T0,
  tokenInicial = "tok-ok",
  online = true,
  azar = () => 0.5,
  locks = null,
  ls = null,
  fallaEscritura = () => false,
} = {}) {
  const mapa = ls || new Map([[CLAVE_SYNC_COPIA, JSON.stringify({
    dispositivo: id,
    archivoPropioId: null,
    conectado: false,
    copia: null,
  })]]);
  if (partida !== null && !ls) mapa.set(CLAVE_ARROZAL, JSON.stringify(partida));
  if (partidaCruda !== null && !ls) mapa.set(CLAVE_ARROZAL, partidaCruda);

  const estadoLocal = { inventory: structuredClone(inventory), primeInventory: structuredClone(primeInventory) };
  const avisos = [];
  const eventos = [];
  const oyentesGancho = new Map();
  const timers = new Map();
  let nextTimer = 1;
  let token = tokenInicial;
  let enLinea = online;

  const avisaGancho = (tema, datos) => {
    eventos.push(tema);
    for (const fn of oyentesGancho.get(tema) || []) fn(datos);
  };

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
      getItem: (k) => (mapa.has(k) ? mapa.get(k) : null),
      setItem: (k, v) => {
        if (fallaEscritura(k)) throw new Error("QuotaExceededError");
        mapa.set(k, String(v));
      },
      removeItem: (k) => mapa.delete(k),
    }),
    locks: () => locks,
    refresca: () => {},
    inventarioPerdido: () => false,
    enLinea: () => enLinea,
    ahora,
    reloj: ahora,
    azar,
    leeEstado: () => ({ inventory: estadoLocal.inventory, primeInventory: estadoLocal.primeInventory }),
    aplicaInventario: ({ inventory: inv, primeInventory: prime }) => {
      if (inv !== undefined) estadoLocal.inventory = structuredClone(inv);
      if (prime !== undefined) estadoLocal.primeInventory = structuredClone(prime);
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
  sync.suscribeAviso((a) => avisos.push(a));

  return {
    sync,
    estadoLocal,
    avisos,
    eventos,
    timers,
    ls: mapa,
    setToken: (t) => { token = t; },
    setOnline: (v) => { enLinea = v; sync.setEnLinea(v); },
    leePartida: () => (mapa.has(CLAVE_ARROZAL) ? JSON.parse(mapa.get(CLAVE_ARROZAL)) : null),
    leeOtra: () => (mapa.has(CLAVE_ARROZAL_OTRA) ? JSON.parse(mapa.get(CLAVE_ARROZAL_OTRA)) : null),
    leeMetaArz: () => (mapa.has(CLAVE_ARROZAL_SYNC) ? JSON.parse(mapa.get(CLAVE_ARROZAL_SYNC)) : null),
    guardaPartida(p) {
      mapa.set(CLAVE_ARROZAL, JSON.stringify(p));
      avisaGancho("arrozal-guardado");
    },
    cierraJuego(p) {
      if (p) {
        mapa.set(CLAVE_ARROZAL, JSON.stringify(p));
        avisaGancho("arrozal-guardado");
      }
      avisaGancho("arrozal-cerrado");
    },
    guardaInv(inv, prime) {
      if (inv !== undefined) estadoLocal.inventory = inv;
      if (prime !== undefined) estadoLocal.primeInventory = prime;
      avisaGancho("estado-guardado", { origen: "local" });
    },
  };
}

const asienta = () => new Promise((r) => setTimeout(r, 20));

test("validación de sobre, relojes vectoriales y paridad de textos", (t) => {
  t.mock.method(console, "warn", () => {});
  const es = Object.keys(ARROZAL_NUBE_TEXTS.es).sort();
  const en = Object.keys(ARROZAL_NUBE_TEXTS.en).sort();
  assert.deepEqual(es, en);
  for (const k of es) {
    assert.ok(ARROZAL_NUBE_TEXTS.es[k].trim().length > 0);
    assert.ok(ARROZAL_NUBE_TEXTS.en[k].trim().length > 0);
  }
  assert.equal(typeof creaSyncArrozal, "function");

  const valido = {
    v: VERSION_SYNC_ARROZAL,
    dispositivo: "disp-a",
    reloj: { "disp-a": 2 },
    guardada: T0,
    partida: partidaConGrano(100),
  };
  assert.equal(validaSobrePartida(JSON.stringify(valido)).ok, true);
  assert.equal(validaSobrePartida(JSON.stringify({ ...valido, v: 2 })).motivo, "version_futura");
  assert.equal(validaSobrePartida("x".repeat(1024 * 1024 + 1)).ok, false);
  assert.equal(validaSobrePartida(JSON.stringify({ ...valido, dispositivo: "x" })).ok, false);
  assert.equal(validaSobrePartida(JSON.stringify({ ...valido, dispositivo: "__proto__" })).ok, false);
  assert.equal(validaSobrePartida('{"v":1,"dispositivo":"disp-a","reloj":{"__proto__":1},"guardada":1,"partida":{}}').ok, false);
  assert.equal(validaSobrePartida(JSON.stringify({ ...valido, reloj: { "disp-a": 0 } })).ok, false);
  assert.equal(validaSobrePartida(JSON.stringify({ ...valido, reloj: { "disp-a": 1.5 } })).ok, false);
  assert.equal(validaSobrePartida(JSON.stringify({ ...valido, reloj: { "disp-a": Number.MAX_SAFE_INTEGER + 1 } })).ok, false);
  const relojGrande = Object.fromEntries(Array.from({ length: 65 }, (_, i) => [`disp_${i}`, 1]));
  assert.equal(validaSobrePartida(JSON.stringify({ ...valido, reloj: relojGrande })).ok, false);

  assert.equal(comparaRelojes({ a: 1 }, { a: 1 }), "igual");
  assert.equal(comparaRelojes({ a: 1 }, { a: 2 }), "antes");
  assert.equal(comparaRelojes({ a: 2, b: 1 }, { a: 1, b: 1 }), "despues");
  assert.equal(comparaRelojes({ a: 2, b: 1 }, { a: 1, b: 2 }), "choque");
  assert.deepEqual(uneRelojes({ a: 2, b: 1 }, { a: 1, b: 3, c: 1 }), { a: 2, b: 3, c: 1 });
});

test("B sin partida adopta la de A", async () => {
  const sim = creaDriveSimulado();
  let t = T0;
  const a = creaDispositivo(sim, { id: "disp-a", partida: partidaConGrano(4200, t), ahora: () => t });
  await a.sync.conectar();
  assert.equal(sim.copiaArrozalDe("disp-a").partida.grano, 4200);

  t += 1000;
  const b = creaDispositivo(sim, { id: "disp-b", ahora: () => t });
  await b.sync.conectar();

  assert.equal(b.leePartida().grano, 4200);
  assert.equal(b.sync.choqueArrozal(), null);
  assert.equal(b.eventos.includes("arrozal-cambiada"), true);
  assert.equal(b.eventos.includes("arrozal-guardado"), false);
  assert.deepEqual(b.leeMetaArz(), { reloj: { "disp-a": 1 }, sucia: false });
});

test("abrir el juego en B antes de la primera comprobación no crea choque", async () => {
  const sim = creaDriveSimulado();
  let t = T0;
  const a = creaDispositivo(sim, { id: "disp-a", partida: partidaConGrano(9000, t), ahora: () => t });
  await a.sync.conectar();

  t += 5000;
  const b = creaDispositivo(sim, { id: "disp-b", ahora: () => t });
  const puerta = sim.retenListado();
  const conectando = b.sync.conectar();
  await puerta.enCurso;

  t += 2000;
  b.guardaPartida(partidaConGrano(5, t));
  puerta.abre();
  await conectando;

  assert.equal(b.sync.choqueArrozal(), null);
  assert.equal(b.leePartida().grano, 9000);
  assert.equal(b.leeMetaArz().sucia, false);
});

test("jugar en A y luego en B por turnos no pregunta nunca", async () => {
  const sim = creaDriveSimulado();
  let t = T0;
  const a = creaDispositivo(sim, { id: "disp-a", partida: partidaConGrano(100, t), ahora: () => t, locks: creaLocksSimulados() });
  const b = creaDispositivo(sim, { id: "disp-b", ahora: () => t });

  await a.sync.conectar();
  await asienta();
  await b.sync.conectar();
  assert.equal(b.leePartida().grano, 100);

  t += 30_000;
  a.guardaPartida(partidaConGrano(250, t));
  const subidasAntes = sim.escrituras();
  await a.sync.sincronizaAhora();
  assert.equal(sim.escrituras(), subidasAntes);

  a.cierraJuego(partidaConGrano(300, t));
  await asienta();
  assert.equal(sim.copiaArrozalDe("disp-a").partida.grano, 300);

  t += 1000;
  await b.sync.sincronizaAhora();
  assert.equal(b.sync.choqueArrozal(), null);
  assert.equal(b.leePartida().grano, 300);

  t += SUBIDA_PARTIDA_MS;
  b.guardaPartida(partidaConGrano(650, t));
  await b.sync.sincronizaAhora();
  assert.equal(sim.copiaArrozalDe("disp-b").partida.grano, 650);

  await a.sync.sincronizaAhora();
  assert.equal(a.sync.choqueArrozal(), null);
  assert.equal(a.leePartida().grano, 650);

  t += 10_000;
  a.guardaPartida(partidaConGrano(900, t));
  await a.sync.setVisible(false);
  assert.equal(sim.copiaArrozalDe("disp-a").partida.grano, 900);
});

test("jugar en los dos sin sincronizar da choque y no sube ni pisa nada hasta elegir", async () => {
  const sim = creaDriveSimulado();
  let t = T0;
  const a = creaDispositivo(sim, { id: "disp-a", partida: partidaConGrano(100, t), ahora: () => t });
  const b = creaDispositivo(sim, { id: "disp-b", ahora: () => t });
  await a.sync.conectar();
  await b.sync.conectar();

  t += SUBIDA_PARTIDA_MS;
  a.guardaPartida(partidaConGrano(500, t));
  a.guardaInv([{ name: "Lith A1", count: 3 }], {});
  await a.sync.sincronizaAhora();

  t += 5000;
  b.guardaPartida(partidaConGrano(700, t));
  const escriturasAntes = sim.escrituras();
  await b.sync.sincronizaAhora();

  const choque = b.sync.choqueArrozal();
  assert.ok(choque);
  assert.equal(choque.local.grano, 700);
  assert.equal(choque.remoto.grano, 500);
  assert.equal(b.leePartida().grano, 700);
  assert.equal(sim.copiaArrozalDe("disp-b"), null);
  assert.equal(b.estadoLocal.inventory[0].name, "Lith A1");
  assert.equal(sim.escrituras(), escriturasAntes);

  await b.sync.sincronizaAhora();
  assert.equal(sim.copiaArrozalDe("disp-b"), null);
});

test("elegir local y elegir nube convergen en ambos dispositivos y la otra queda guardada", async (tc) => {
  tc.mock.method(console, "warn", () => {});
  const sim = creaDriveSimulado();
  let t = T0;
  let sinEspacioOtra = false;
  const a = creaDispositivo(sim, { id: "disp-a", partida: partidaConGrano(100, t), ahora: () => t });
  const b = creaDispositivo(sim, {
    id: "disp-b",
    ahora: () => t,
    fallaEscritura: (k) => sinEspacioOtra && k === CLAVE_ARROZAL_OTRA,
  });
  await a.sync.conectar();
  await b.sync.conectar();

  t += SUBIDA_PARTIDA_MS;
  a.guardaPartida(partidaConGrano(400, t));
  await a.sync.sincronizaAhora();
  b.guardaPartida(partidaConGrano(750, t + 1000));
  await b.sync.sincronizaAhora();
  assert.ok(b.sync.choqueArrozal());

  sinEspacioOtra = true;
  assert.deepEqual(await b.sync.resuelveChoqueArrozal("local"), { ok: false });
  assert.ok(b.sync.choqueArrozal());
  assert.equal(b.sync.hayOtraArrozal(), false);
  sinEspacioOtra = false;

  assert.deepEqual(await b.sync.resuelveChoqueArrozal("local"), { ok: true });
  assert.equal(b.sync.choqueArrozal(), null);
  assert.equal(b.leePartida().grano, 750);
  assert.equal(b.leeOtra().grano, 400);
  assert.equal(b.sync.hayOtraArrozal(), true);
  await a.sync.sincronizaAhora();
  assert.equal(a.leePartida().grano, 750);
  assert.equal(a.sync.choqueArrozal(), null);

  t += SUBIDA_PARTIDA_MS;
  a.guardaPartida(partidaConGrano(1200, t));
  await a.sync.sincronizaAhora();
  b.guardaPartida(partidaConGrano(900, t + 1000));
  await b.sync.sincronizaAhora();
  assert.ok(b.sync.choqueArrozal());

  assert.deepEqual(await b.sync.resuelveChoqueArrozal("nube"), { ok: true });
  assert.equal(b.sync.choqueArrozal(), null);
  assert.equal(b.leePartida().grano, 1200);
  assert.equal(b.leeOtra().grano, 900);
  await a.sync.sincronizaAhora();
  assert.equal(a.leePartida().grano, 1200);
  assert.equal(a.sync.choqueArrozal(), null);
});

test("partida local perdida o ilegible no pisa la nube", async (tc) => {
  tc.mock.method(console, "warn", () => {});
  const sim = creaDriveSimulado();
  let t = T0;
  const a1 = creaDispositivo(sim, { id: "disp-a", partida: partidaConGrano(5000, t), ahora: () => t });
  await a1.sync.conectar();
  a1.sync.detener();

  const lsSinPartida = new Map(a1.ls);
  lsSinPartida.delete(CLAVE_ARROZAL);
  t += 1000;
  const a2 = creaDispositivo(sim, { id: "disp-a", ls: lsSinPartida, ahora: () => t });
  await a2.sync.iniciar();
  assert.equal(a2.leePartida().grano, 5000);
  assert.equal(sim.copiaArrozalDe("disp-a").partida.grano, 5000);
  a2.sync.detener();

  const lsRota = new Map(a2.ls);
  lsRota.set(CLAVE_ARROZAL, "{roto");
  t += 1000;
  const a3 = creaDispositivo(sim, { id: "disp-a", ls: lsRota, ahora: () => t });
  t += 20_000;
  a3.guardaPartida(partidaConGrano(0, t));
  await a3.sync.iniciar();
  assert.ok(a3.sync.choqueArrozal());
  assert.equal(sim.copiaArrozalDe("disp-a").partida.grano, 5000);
  a3.sync.detener();

  const lsBorradaMenu = new Map(a2.ls);
  t += SUBIDA_PARTIDA_MS;
  const a4 = creaDispositivo(sim, { id: "disp-a", ls: lsBorradaMenu, ahora: () => t });
  await a4.sync.iniciar();
  t += SUBIDA_PARTIDA_MS;
  a4.guardaPartida(partidaConGrano(0, t));
  await a4.sync.sincronizaAhora();
  assert.equal(a4.sync.choqueArrozal(), null);
  assert.equal(sim.copiaArrozalDe("disp-a").partida.grano, 0);
});

test("subida fallida se reintenta", async (tc) => {
  tc.mock.method(console, "warn", () => {});
  const sim = creaDriveSimulado();
  let t = T0;
  const a = creaDispositivo(sim, { id: "disp-a", partida: partidaConGrano(300, t), ahora: () => t });
  await a.sync.conectar();

  t += SUBIDA_PARTIDA_MS;
  a.guardaPartida(partidaConGrano(800, t));
  sim.inyectaError(null);
  sim.inyectaError(null);
  sim.inyectaError({ status: 500 });
  await a.sync.sincronizaAhora();

  assert.equal(a.sync.estado(), "sin_conexion");
  assert.equal(a.leeMetaArz().sucia, true);
  assert.equal(sim.copiaArrozalDe("disp-a").partida.grano, 300);

  const [tid, entry] = [...a.timers.entries()].at(-1);
  a.timers.delete(tid);
  await entry.fn();

  assert.equal(a.sync.estado(), "sincronizado");
  assert.equal(a.leeMetaArz().sucia, false);
  assert.equal(sim.copiaArrozalDe("disp-a").partida.grano, 800);

  t += SUBIDA_PARTIDA_MS;
  a.guardaPartida(partidaConGrano(900, t));
  const subida = sim.retenSubida();
  const enMarcha = a.sync.sincronizaAhora();
  await subida.enCurso;
  a.guardaPartida(partidaConGrano(950, t + 100));
  subida.abre();
  await enMarcha;
  assert.equal(a.leeMetaArz().sucia, true);
});

test("versión futura no se toca", async () => {
  const sim = creaDriveSimulado();
  const futuraLocal = JSON.stringify({ version: VERSION_PARTIDA + 1, t: T0, grano: 999 });
  const a = creaDispositivo(sim, { id: "disp-a", partidaCruda: futuraLocal, inventory: [{ name: "Lith A1", count: 2 }] });
  await a.sync.conectar();
  assert.equal(sim.copiaArrozalDe("disp-a"), null);
  assert.equal(a.ls.get(CLAVE_ARROZAL), futuraLocal);

  const b = creaDispositivo(sim, { id: "disp-b", partida: partidaConGrano(100, T0) });
  sim.ponArchivo(`${PREFIJO_ARCHIVO_ARZ}futuro.json`, JSON.stringify({
    v: VERSION_SYNC_ARROZAL + 1,
    dispositivo: "futuro",
    reloj: { futuro: 5 },
    guardada: T0,
    partida: {},
  }));
  await b.sync.conectar();

  assert.equal(b.avisos.filter((x) => x.tipo === "version_futura").length, 1);
  assert.equal(b.leePartida().grano, 100);
  assert.equal(sim.copiaArrozalDe("disp-b"), null);
  assert.equal(b.estadoLocal.inventory[0].name, "Lith A1");
  assert.equal(b.sync.estado(), "sincronizado");

  const sim2 = creaDriveSimulado();
  sim2.ponArchivo(`${PREFIJO_ARCHIVO_ARZ}futuro2.json`, JSON.stringify({
    v: VERSION_SYNC_ARROZAL,
    dispositivo: "futuro2",
    reloj: { futuro2: 3 },
    guardada: T0,
    partida: { version: VERSION_PARTIDA + 1, t: T0, grano: 500 },
  }));
  const c = creaDispositivo(sim2, { id: "disp-c", partida: partidaConGrano(50, T0) });
  await c.sync.conectar();
  assert.equal(c.avisos.filter((x) => x.tipo === "version_futura").length, 1);
  assert.equal(c.leePartida().grano, 50);
  assert.equal(sim2.copiaArrozalDe("disp-c"), null);
});

test("archivo malo no afecta al inventario", async (tc) => {
  tc.mock.method(console, "warn", () => {});
  const sim = creaDriveSimulado();
  const a = creaDispositivo(sim, { id: "disp-a", inventory: [{ name: "Axi K1", count: 4 }] });
  await a.sync.conectar();

  sim.ponArchivo(`${PREFIJO_ARCHIVO_ARZ}malo.json`, "{roto");
  const b = creaDispositivo(sim, { id: "disp-b" });
  await b.sync.conectar();
  await b.sync.sincronizaAhora();

  assert.equal(b.estadoLocal.inventory[0].name, "Axi K1");
  assert.equal(b.avisos.filter((x) => x.tipo === "archivo_malo").length, 1);
  assert.equal(b.sync.estado(), "sincronizado");
});

test("borrarCopia borra ambos tipos", async () => {
  const sim = creaDriveSimulado();
  const a = creaDispositivo(sim, {
    id: "disp-a",
    inventory: [{ name: "Lith A1", count: 2 }],
    partida: partidaConGrano(350, T0),
  });
  await a.sync.conectar();
  assert.equal(sim.archivos.size, 2);

  const res = await a.sync.borrarCopia();
  assert.equal(res.ok, true);
  assert.equal(sim.archivos.size, 0);
  assert.equal(a.sync.estado(), "desconectado");
  assert.equal(a.leePartida().grano, 350);
});

test("desconectar y reconectar sin jugar no pregunta", async () => {
  const sim = creaDriveSimulado();
  let t = T0;
  const a = creaDispositivo(sim, { id: "disp-a", partida: partidaConGrano(600, t), ahora: () => t });
  const b = creaDispositivo(sim, { id: "disp-b", ahora: () => t });
  await a.sync.conectar();
  await b.sync.conectar();

  const metaAntes = b.leeMetaArz();
  await b.sync.desconectar();
  assert.deepEqual(b.leeMetaArz(), metaAntes);

  b.setToken("tok-ok");
  t += 5000;
  await b.sync.conectar();
  assert.equal(b.sync.choqueArrozal(), null);
  assert.equal(b.leePartida().grano, 600);
});

test("recuperaOtra intercambia", async () => {
  const sim = creaDriveSimulado();
  let t = T0;
  const a = creaDispositivo(sim, { id: "disp-a", partida: partidaConGrano(100, t), ahora: () => t });
  const b = creaDispositivo(sim, { id: "disp-b", ahora: () => t });
  await a.sync.conectar();
  await b.sync.conectar();

  t += SUBIDA_PARTIDA_MS;
  a.guardaPartida(partidaConGrano(400, t));
  await a.sync.sincronizaAhora();
  b.guardaPartida(partidaConGrano(900, t + 1000));
  await b.sync.sincronizaAhora();
  await b.sync.resuelveChoqueArrozal("local");
  assert.deepEqual([b.leePartida().grano, b.leeOtra().grano], [900, 400]);

  await b.sync.desconectar();
  const resDesc = await b.sync.recuperaOtraArrozal();
  assert.equal(resDesc.ok, true);
  assert.deepEqual([b.leePartida().grano, b.leeOtra().grano], [400, 900]);
  assert.equal(b.leeMetaArz().sucia, true);

  b.setToken("tok-ok");
  await b.sync.conectar();
  assert.equal(sim.copiaArrozalDe("disp-b").partida.grano, 400);

  await a.sync.sincronizaAhora();
  assert.equal(a.leePartida().grano, 400);

  const resCon = await b.sync.recuperaOtraArrozal();
  assert.equal(resCon.ok, true);
  assert.deepEqual([b.leePartida().grano, b.leeOtra().grano], [900, 400]);
  assert.equal(sim.copiaArrozalDe("disp-b").partida.grano, 900);
  await a.sync.sincronizaAhora();
  assert.equal(a.leePartida().grano, 900);
});

test("al volver a la vista con un guardado previo a setVisible(true) adopta sin choque", async () => {
  const sim = creaDriveSimulado();
  let t = T0;
  const a = creaDispositivo(sim, { id: "disp-a", partida: partidaConGrano(100, t), ahora: () => t });
  const b = creaDispositivo(sim, { id: "disp-b", ahora: () => t });

  await a.sync.conectar();
  t += 5000;
  a.guardaPartida(partidaConGrano(150, t));
  await a.sync.setVisible(false);
  assert.equal(sim.copiaArrozalDe("disp-a").partida.grano, 150);
  assert.equal(a.leeMetaArz().sucia, false);

  t += 1000;
  await b.sync.conectar();
  assert.equal(b.leePartida().grano, 150);

  t += SUBIDA_PARTIDA_MS;
  b.guardaPartida(partidaConGrano(850, t));
  await b.sync.sincronizaAhora();
  assert.equal(sim.copiaArrozalDe("disp-b").partida.grano, 850);

  t += 30_000;
  a.guardaPartida(partidaConGrano(160, t));
  await a.sync.setVisible(true);

  assert.equal(a.sync.choqueArrozal(), null);
  assert.equal(a.leePartida().grano, 850);
  assert.equal(a.leeMetaArz().sucia, false);
});

test("al volver a la vista sin cambios ajenos el guardado de A acaba subido", async () => {
  const sim = creaDriveSimulado();
  let t = T0;
  const a = creaDispositivo(sim, { id: "disp-a", partida: partidaConGrano(100, t), ahora: () => t });

  await a.sync.conectar();
  await a.sync.setVisible(false);

  t += 30_000;
  a.guardaPartida(partidaConGrano(260, t));
  await a.sync.setVisible(true);
  assert.equal(a.sync.choqueArrozal(), null);
  assert.equal(a.leeMetaArz().sucia, true);

  await a.sync.setVisible(false);
  assert.equal(sim.copiaArrozalDe("disp-a").partida.grano, 260);
  assert.equal(a.leeMetaArz().sucia, false);

  const bloqueado = creaDispositivo(sim, {
    id: "disp-a",
    ls: new Map(a.ls),
    ahora: () => t,
    locks: { request: () => new Promise(() => {}) },
  });
  await bloqueado.sync.iniciar();
  await bloqueado.sync.setVisible(false);
  t += 1000;
  await bloqueado.sync.setVisible(true);
  t += 20_000;
  bloqueado.guardaPartida(partidaConGrano(310, t));
  await bloqueado.sync.setVisible(false);
  assert.equal(bloqueado.leeMetaArz().sucia, true);
});

test("los metadatos iguales no se vuelven a escribir", () => {
  const sim = creaDriveSimulado();
  let escrituras = 0;
  const cuentaEscrituras = (k) => {
    if (k === CLAVE_ARROZAL_SYNC) escrituras++;
    return false;
  };

  const igual = JSON.stringify({ reloj: {}, sucia: false });
  const a = creaDispositivo(sim, {
    ls: new Map([[CLAVE_ARROZAL_SYNC, igual]]),
    fallaEscritura: cuentaEscrituras,
  });
  assert.equal(escrituras, 0);
  assert.equal(a.ls.get(CLAVE_ARROZAL_SYNC), igual);
  a.sync.detener();

  const b = creaDispositivo(sim, {
    ls: new Map([[CLAVE_ARROZAL_SYNC, JSON.stringify({ reloj: { "disp-a": 1 }, sucia: true })]]),
    fallaEscritura: cuentaEscrituras,
  });
  assert.equal(escrituras, 1);
  assert.deepEqual(b.leeMetaArz(), { reloj: {}, sucia: false });
  b.sync.detener();
});
