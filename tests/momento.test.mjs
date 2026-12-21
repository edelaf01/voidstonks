import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MOMENTO,
  rangoDe,
  caidaTipica,
  senalMomento,
  precioBajoPrediccion,
  vaultEstimadoDe,
  cargaVaultEstimado,
} from "../deploy/js/utils/inventory/momento.js";

function fechasSemanales(inicio, n) {
  const base = Date.parse(inicio);
  return Array.from({ length: n }, (_, i) =>
    new Date(base + i * 7 * 86400000).toISOString().slice(0, 10)
  );
}

test("rangoDe devuelve null con precio no valido o sin datos", () => {
  assert.equal(rangoDe([], 0, null), null);
  assert.equal(rangoDe([], -10, null), null);
  assert.equal(rangoDe([], Number.NaN, null), null);
  assert.equal(rangoDe([], 100, null), null);
  assert.equal(rangoDe([], 100, { d: [], s: {} }), null);
});

test("rangoDe usa muestras propias con al menos 12 cocientes", () => {
  const d = fechasSemanales("2025-09-04", 16);
  const precios = [
    100, 100, 100, 100,
    110, 120, 130, 140,
    110, 120, 130, 140,
    121, 144, 169, 196,
  ];
  const puntos = d.map((fecha, i) => ({ d: fecha, p: precios[i] }));
  const historial = {
    d: fechasSemanales("2025-09-04", 8),
    s: { "Ash Prime Set": [200, 200, 200, 200, 100, 100, 100, 100] },
  };
  const r = rangoDe(puntos, 100, historial);
  assert.ok(r);
  assert.equal(r.horizonte, 28);
  assert.equal(r.ref, 100);
  assert.ok(r.p10 <= r.p50 && r.p50 <= r.p90);
  assert.equal(r.p10, 100);
  assert.equal(r.p50, 115);
  assert.equal(r.p90, 139);
});

test("rangoDe usa cuantiles globales del historial sin muestras propias", () => {
  const historial = {
    d: fechasSemanales("2026-01-01", 8),
    s: { "Ash Prime Set": [100, 100, 100, 100, 120, 120, 120, 120] },
  };
  const r = rangoDe([], 100, historial);
  assert.deepEqual(r, {
    ref: 100,
    p10: 120,
    p50: 120,
    p90: 120,
    nivel: "baja",
    horizonte: 28,
  });
});

test("caidaTipica devuelve null sin _unvaults", () => {
  const historial = {
    d: fechasSemanales("2025-12-04", 20),
    s: { "Ash Prime Set": Array(20).fill(100) },
  };
  assert.equal(caidaTipica(historial, {}), null);
});

test("caidaTipica devuelve null con menos muestras que CAIDA_MIN_MUESTRAS", () => {
  const precios = [
    100, 100, 100, 100,
    90, 80, 70, 60, 60, 65, 70, 75, 80, 85, 90, 95, 100, 100, 100, 100,
  ];
  const historial = {
    d: fechasSemanales("2025-12-04", 20),
    s: { "Ash Prime Set": precios },
  };
  const eventos = {
    _unvaults: { "Ash Prime": [["2026-01-01", "2026-03-01"]] },
  };
  assert.equal(caidaTipica(historial, eventos), null);
});

test("senalMomento devuelve vacio sin nombre", () => {
  const r = senalMomento({ hoy: Date.parse("2026-01-10") });
  assert.deepEqual(r, {
    estado: null,
    confianza: null,
    fase: null,
    motivo: null,
    evento: null,
    serie: [],
    rango: null,
  });
});

test("senalMomento devuelve vacio sin ciclo ni propio", () => {
  const r = senalMomento({
    nombre: "Ash Prime",
    eventos: {},
    hoy: Date.parse("2026-01-10"),
  });
  assert.deepEqual(r, {
    estado: null,
    confianza: null,
    fase: null,
    motivo: null,
    evento: null,
    serie: [],
    rango: null,
  });
});

test("senalMomento recomienda vender en ventana con precio suficiente", () => {
  const eventos = {
    "Ash Prime": {},
    _unvaults: { "Ash Prime": [["2026-01-15", "2026-03-15"]] },
  };
  const r = senalMomento({
    nombre: "Ash Prime",
    eventos,
    precio: 80,
    hoy: Date.parse("2026-01-10"),
  });
  assert.equal(r.fase, "anuncio");
  assert.equal(r.estado, "vender");
  assert.equal(r.motivo, "ventana");
  assert.equal(r.confianza, "alta");
});

test("senalMomento recomienda esperar en ventana con precio bajo", () => {
  const eventos = {
    "Ash Prime": {},
    _unvaults: { "Ash Prime": [["2026-01-15", "2026-03-15"]] },
  };
  const r = senalMomento({
    nombre: "Ash Prime",
    eventos,
    precio: 20,
    hoy: Date.parse("2026-01-18"),
  });
  assert.equal(r.fase, "semana1");
  assert.equal(r.estado, "esperar");
  assert.equal(r.motivo, null);
});

test("senalMomento recomienda comprar en fase compra con descuento", () => {
  const historial = {
    d: fechasSemanales("2025-12-11", 4),
    s: { "Ash Prime Set": [100, 100, 100, 95] },
  };
  const eventos = {
    "Ash Prime": {},
    _unvaults: { "Ash Prime": [["2026-01-01", "2026-03-01"]] },
  };
  const r = senalMomento({
    nombre: "Ash Prime",
    historial,
    eventos,
    precio: 75,
    hoy: Date.parse("2026-03-10"),
  });
  assert.equal(r.fase, "compra");
  assert.equal(r.estado, "comprar");
  assert.equal(r.motivo, "bajoPrevio");
  assert.equal(r.pct, 25);
  assert.equal(r.mantener, MOMENTO.MANTENER_DIAS);
});

test("senalMomento recomienda esperar en sinEvento", () => {
  const eventos = {
    "Ash Prime": { v: true },
    _unvaults: { "Ash Prime": [["2026-01-01", "2026-03-01"]] },
  };
  const r = senalMomento({
    nombre: "Ash Prime",
    eventos,
    precio: 100,
    hoy: Date.parse("2026-09-01"),
  });
  assert.equal(r.fase, "sinEvento");
  assert.equal(r.estado, "esperar");
  assert.equal(r.motivo, null);
});

test("senalMomento solo recomienda vender por caida en la fase de espera sin pisar comprar ni ventana", () => {
  const sinEv = senalMomento({
    nombre: "Ash Prime",
    eventos: { "Ash Prime": { v: true } },
    tendencia: { p7: 100, v: 2 },
    precio: 80,
    propio: true,
    hoy: Date.parse("2026-09-01"),
  });
  assert.equal(sinEv.fase, "sinEvento");
  assert.equal(sinEv.estado, "esperar");
  assert.equal(sinEv.motivo, "caida");
  assert.equal(sinEv.confianza, "baja");
  assert.equal(sinEv.pct, 20);

  const espera = senalMomento({
    nombre: "Ash Prime",
    eventos: {
      "Ash Prime": {},
      _unvaults: { "Ash Prime": [["2026-01-01", "2026-02-15"]] },
    },
    tendencia: { p7: 100, v: 1 },
    precio: 85,
    propio: true,
    hoy: Date.parse("2026-01-20"),
  });
  assert.equal(espera.fase, "espera");
  assert.equal(espera.estado, "vender");
  assert.equal(espera.motivo, "caida");
  assert.equal(espera.confianza, "media");
  assert.equal(espera.pct, 15);

  const noPropio = senalMomento({
    nombre: "Ash Prime",
    eventos: { "Ash Prime": { v: true } },
    tendencia: { p7: 100, v: 2 },
    precio: 80,
    propio: false,
    hoy: Date.parse("2026-09-01"),
  });
  assert.equal(noPropio.estado, "esperar");
  assert.equal(noPropio.motivo, null);

  const sinVol = senalMomento({
    nombre: "Ash Prime",
    eventos: { "Ash Prime": { v: true } },
    tendencia: { p7: 100 },
    precio: 80,
    propio: true,
    hoy: Date.parse("2026-09-01"),
  });
  assert.equal(sinVol.estado, "esperar");
  assert.equal(sinVol.motivo, null);

  const compra = senalMomento({
    nombre: "Ash Prime",
    historial: {
      d: fechasSemanales("2025-12-11", 4),
      s: { "Ash Prime Set": [100, 100, 100, 95] },
    },
    eventos: {
      "Ash Prime": {},
      _unvaults: { "Ash Prime": [["2026-01-01", "2026-03-01"]] },
    },
    tendencia: { p7: 100, v: 5 },
    precio: 75,
    propio: true,
    hoy: Date.parse("2026-03-10"),
  });
  assert.equal(compra.fase, "compra");
  assert.equal(compra.estado, "comprar");
  assert.equal(compra.motivo, "bajoPrevio");

  const bloqueado = senalMomento({
    nombre: "Ash Prime",
    eventos: {
      "Ash Prime": {},
      _unvaults: { "Ash Prime": [["2026-01-01", "2026-01-29"], ["2026-02-15", "2026-03-15"]] },
    },
    tendencia: { p7: 100, v: 5 },
    precio: 75,
    propio: true,
    hoy: Date.parse("2026-02-10"),
  });
  assert.equal(bloqueado.fase, "anuncio");
  assert.equal(bloqueado.estado, "esperar");
  assert.equal(bloqueado.motivo, null);
});

test("senalMomento usa inicio real de Varzia, deduplica y mantiene el hueco", () => {
  const conIni = senalMomento({
    nombre: "Sevagoth Prime",
    eventos: {
      "Sevagoth Prime": {},
      _unvaults: { "Sevagoth Prime": [["2026-11-27", "2027-01-07"]] },
      _varzia: { ini: "2026-11-27T19:00:00.000Z", fin: "2027-01-07T19:20:00.000Z", n: ["Sevagoth Prime"] },
    },
    precio: 80,
    hoy: Date.parse("2026-12-16"),
  });
  assert.equal(conIni.fase, "espera");
  assert.equal(conIni.estado, "esperar");
  assert.deepEqual(conIni.evento, { tipo: "varzia", inicio: "2026-11-27", fin: "2027-01-07" });

  const desdeUnvault = senalMomento({
    nombre: "Sevagoth Prime",
    eventos: {
      "Sevagoth Prime": {},
      _unvaults: { "Sevagoth Prime": [["2026-11-27", "2027-01-07"]] },
      _varzia: { fin: "2027-01-07T19:20:00.000Z", n: ["Sevagoth Prime"] },
    },
    precio: 80,
    hoy: Date.parse("2026-12-16"),
  });
  assert.equal(desdeUnvault.fase, "espera");
  assert.deepEqual(desdeUnvault.evento, { tipo: "varzia", inicio: "2026-11-27", fin: "2027-01-07" });

  const fallback = senalMomento({
    nombre: "Sevagoth Prime",
    eventos: {
      "Sevagoth Prime": {},
      _varzia: { fin: "2027-01-07T19:20:00.000Z", n: ["Sevagoth Prime"] },
    },
    precio: 80,
    hoy: Date.parse("2026-12-16"),
  });
  assert.equal(fallback.fase, "semana1");
  assert.equal(fallback.estado, "vender");
  assert.deepEqual(fallback.evento, { tipo: "varzia", inicio: "2026-12-10", fin: "2027-01-07" });

  const huecoCorto = senalMomento({
    nombre: "Sevagoth Prime",
    eventos: {
      "Sevagoth Prime": {},
      _unvaults: { "Sevagoth Prime": [["2026-11-27", "2027-01-07"]] },
      _varzia: {
        ini: "2026-11-27T19:00:00.000Z",
        fin: "2027-01-07T19:20:00.000Z",
        n: ["Sevagoth Prime"],
        sig: { ini: "2027-01-07T19:20:00.000Z", fin: "2027-02-04T19:00:00.000Z", n: ["Sevagoth Prime"] },
      },
    },
    precio: 80,
    hoy: Date.parse("2027-01-01"),
  });
  assert.equal(huecoCorto.fase, "anuncio");
  assert.equal(huecoCorto.estado, "esperar");

  const huecoOk = senalMomento({
    nombre: "Sevagoth Prime",
    eventos: {
      "Sevagoth Prime": {},
      _unvaults: { "Sevagoth Prime": [["2026-11-27", "2027-01-07"]] },
      _varzia: { ini: "2026-11-27T19:00:00.000Z", fin: "2027-01-07T19:20:00.000Z", n: ["Sevagoth Prime"] },
    },
    tendencia: { vc: { t: "resurgence_proxima", d: "2027-02-01" } },
    precio: 80,
    hoy: Date.parse("2027-01-25"),
  });
  assert.equal(huecoOk.fase, "anuncio");
  assert.equal(huecoOk.estado, "vender");
  assert.equal(huecoOk.confianza, "media");
});

test("precioBajoPrediccion detecta referencia baja y rechaza null", () => {
  assert.equal(precioBajoPrediccion({ ref: 14 }), true);
  assert.equal(precioBajoPrediccion({ ref: 15 }), false);
  assert.equal(precioBajoPrediccion(null), false);
});

test("vaultEstimadoDe devuelve null antes de cargar", () => {
  assert.equal(vaultEstimadoDe("ash_prime_set"), null);
});

test("cargaVaultEstimado carga eventos y vaultEstimadoDe devuelve mes o null si vaulted", async () => {
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      "Ash Prime": { ve: "2027-03-15" },
      "Loki Prime": { v: true, ve: "2027-03-15" },
    }),
  });
  try {
    await cargaVaultEstimado();
    assert.equal(vaultEstimadoDe("ash_prime_set"), "2027-03");
    assert.equal(vaultEstimadoDe("loki_prime_set"), null);
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});
