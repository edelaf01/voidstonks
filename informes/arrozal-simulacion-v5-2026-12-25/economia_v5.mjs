import fs from "node:fs";
import { creaAzar, DIA, HORA, iteraSesiones, MIN, PERFILES } from "./comun.mjs";
import { CULTIVOS, ORDEN } from "./config_v5.mjs";

const CAMPO = JSON.parse(fs.readFileSync(new URL("campo_v5.json", import.meta.url), "utf8"));
const TAMANOS = [4, 6, 8, 10, 12, 14, 16];

export function creaMotorV5(cfg) {
  const listaTerrenos = Object.keys(cfg.terrenos);
  const cero = () => Object.fromEntries(ORDEN.map((c) => [c, 0]));

  const nueva = () => ({
    t: 0,
    grano: 0,
    vida: 0,
    historico: 0,
    n: cero(),
    nivel: cero(),
    cuadrilla: {},
    pacto: {},
    abonos: 0,
    kavats: 0,
    rango: 0,
    formas: 0,
    terrenos: { casa: 4 },
    aprendidos: 1,
    esencia: 0,
    esenciaLibre: 0,
    acero: {},
    vueltas: 0,
    semillas: 0,
    crecida: cero(),
    piezas: 0,
    maximos: cero(),
    cpsMax: 0,
  });

  const album = (e) => {
    let a = 0;
    for (const c of ORDEN) a += e.maximos[c] >= 1 ? 1 + Math.floor(e.maximos[c] / 50) : 0;
    a += Math.floor(Math.log10(e.historico + 1)) + Math.floor(Math.log10(e.cpsMax + 1));
    a += Math.min(12, e.formas) + Object.keys(e.terrenos).length * 2 + Math.min(10, e.vueltas);
    return a;
  };

  const porEdificio = (e) => {
    const p = {};
    for (const c of ORDEN) {
      let u = cfg.edificios[c].gpm * cfg.niveles.mult ** e.nivel[c] * (1 + cfg.semilla.suma * e.crecida[c]);
      const k = ORDEN.indexOf(c);
      if (c === "G") u *= 2 ** Object.keys(e.cuadrilla).length;
      else if (e.cuadrilla[c]) u *= 1 + (e.n.G * cfg.cuadrillas.porClon) / k;
      p[c] = u;
    }
    cfg.pactos.pares.forEach(([menor, mayor], i) => {
      for (let v = 0; v < 2; v++) {
        if (!e.pacto[`${i}${v}`]) continue;
        p[menor] *= 1 + cfg.pactos.alMenor * e.n[mayor];
        p[mayor] *= 1 + cfg.pactos.alMayor * e.n[menor];
      }
    });
    for (const c of ORDEN) p[c] *= e.n[c];
    return p;
  };

  const calidad = (tid, parcelas, k, modo) => {
    let n = 4;
    for (const x of TAMANOS) if (parcelas >= x) n = x;
    const fila = CAMPO[tid][k][n];
    return fila.tablero.v + cfg.pesoColocar * (fila[modo].v - fila.tablero.v);
  };

  const campo = (e, modo) => {
    let s = 0;
    let total = 0;
    for (const tid of Object.keys(e.terrenos)) total += e.terrenos[tid];
    const polo = 1 + (cfg.forma.polo * Math.min(e.formas, total)) / total;
    for (const tid of Object.keys(e.terrenos)) {
      s += cfg.terrenos[tid].parte * (e.terrenos[tid] / 16) * calidad(tid, e.terrenos[tid], e.aprendidos, modo) * polo;
    }
    return s;
  };

  const global = (e) => {
    let m = (1 + cfg.rango.suma * e.rango) * (1 + cfg.forma.suma * e.formas) * (1 + cfg.acero.porNivel * e.esencia);
    m *= (1 + cfg.abonos.suma) ** e.abonos;
    const leche = album(e) * cfg.album.porPieza;
    for (let k = 0; k < e.kavats; k++) m *= 1 + leche * cfg.album.kavats[k].fuerza;
    for (const x of cfg.acero.mejoras) if (x.mult && e.acero[x.id]) m *= x.mult;
    return m;
  };

  const produccion = (e, modo) => {
    const p = porEdificio(e);
    let s = 0;
    for (const c of ORDEN) s += p[c];
    return s * global(e) * (1 + campo(e, modo));
  };

  const costeEdificio = (e, c) => cfg.edificios[c].coste * cfg.subeEdificio ** e.n[c];
  const costeRango = (e) => cfg.rango.coste * cfg.rango.sube ** e.rango * cfg.rango.encareceForma ** e.formas;

  const opciones = (e) => {
    const ops = [];
    for (let i = 0; i < ORDEN.length; i++) {
      const c = ORDEN[i];
      const b = cfg.edificios[c];
      if (b.terreno && !e.terrenos[b.terreno]) continue;
      if (i > 0 && e.vida < b.coste * 0.5 && e.n[c] === 0) break;
      ops.push({ id: `edificio_${c}`, tipo: "edificio", c, coste: costeEdificio(e, c), pon: () => e.n[c]++, quita: () => e.n[c]-- });
      const s = e.nivel[c];
      if (s < cfg.niveles.pide.length && e.n[c] >= cfg.niveles.pide[s]) {
        ops.push({ id: `nivel_${c}_${s}`, tipo: "unica", coste: b.coste * cfg.niveles.precio[s], pon: () => e.nivel[c]++, quita: () => e.nivel[c]-- });
      }
      if (i > 0 && !e.cuadrilla[c] && e.n[c] >= cfg.cuadrillas.pide) {
        ops.push({ id: `cuadrilla_${c}`, tipo: "unica", coste: b.coste * cfg.cuadrillas.precio, pon: () => (e.cuadrilla[c] = 1), quita: () => delete e.cuadrilla[c] });
      }
    }
    cfg.pactos.pares.forEach(([a, b], i) => {
      for (let v = 0; v < 2; v++) {
        const id = `${i}${v}`;
        if (e.pacto[id] || (v === 1 && !e.acero.pactos2)) continue;
        if (Math.min(e.n[a], e.n[b]) < cfg.pactos.pide[v]) continue;
        const coste = (cfg.edificios[a].coste * 10 + cfg.edificios[b].coste) * cfg.pactos.precio[v];
        ops.push({ id: `pacto_${id}`, tipo: "unica", coste, pon: () => (e.pacto[id] = 1), quita: () => delete e.pacto[id] });
      }
    });
    if (e.abonos < cfg.abonos.tope) {
      const coste = cfg.abonos.precio * cfg.abonos.sube ** e.abonos;
      if (e.vida >= coste / 20) ops.push({ id: `abono_${e.abonos}`, tipo: "unica", coste, pon: () => e.abonos++, quita: () => e.abonos-- });
    }
    const k = cfg.album.kavats[e.kavats];
    if (k && album(e) >= k.pide) ops.push({ id: `kavat_${e.kavats}`, tipo: "unica", coste: k.precio, pon: () => e.kavats++, quita: () => e.kavats-- });
    if (e.rango < cfg.rango.tope) ops.push({ id: "rango", tipo: "rango", coste: costeRango(e), pon: () => e.rango++, quita: () => e.rango-- });
    for (const tid of listaTerrenos) {
      const t = cfg.terrenos[tid];
      const hay = e.terrenos[tid];
      if (!hay) {
        if ((t.pideForma ?? 0) > e.formas || (t.pide && !e.terrenos[t.pide])) continue;
        ops.push({ id: `terreno_${tid}`, tipo: "terreno", tid, coste: t.coste, pon: () => (e.terrenos[tid] = 4), quita: () => delete e.terrenos[tid] });
      } else if (hay < 16) {
        ops.push({ id: `parcela_${tid}`, tipo: "parcela", coste: t.parcela * t.subeParcela ** (hay - 4), pon: () => e.terrenos[tid]++, quita: () => e.terrenos[tid]-- });
      }
    }
    return ops;
  };

  const esenciaPosible = (e) => Math.floor((e.historico / cfg.acero.divide) ** (1 / cfg.acero.raiz) + 1e-9);

  const asciende = (e) => {
    const gana = esenciaPosible(e) - e.esencia;
    e.esencia += gana;
    e.esenciaLibre += gana;
    e.vueltas++;
    for (const x of cfg.acero.mejoras) {
      if (e.acero[x.id] || e.esenciaLibre < x.coste) continue;
      e.esenciaLibre -= x.coste;
      e.acero[x.id] = 1;
    }
    const mejores = [...ORDEN].sort((a, b) => e.nivel[b] - e.nivel[a]);
    const guarda = (e.acero.ranura1 ? 1 : 0) + (e.acero.ranura2 ? 1 : 0);
    const nivel = cero();
    mejores.slice(0, guarda).forEach((c) => (nivel[c] = Math.min(4, e.nivel[c])));
    Object.assign(e, { grano: 0, vida: 0, n: cero(), nivel, cuadrilla: {}, pacto: {}, abonos: 0, kavats: 0, rango: 0 });
    if (e.acero.arranque) for (const c of ["G", "C", "I", "O"]) e.n[c] = 10;
    return gana;
  };

  return { nueva, album, porEdificio, campo, global, produccion, opciones, costeRango, esenciaPosible, asciende };
}

export function simulaV5({ config, perfil = "normal", estrategia = "normal", modo = "tablero", dias = 180, semilla = 101 }) {
  const M = creaMotorV5(config);
  const e = M.nueva();
  const azar = creaAzar(semilla);
  const P = config.presencia;
  const F = config.fisura;
  const r = {
    hitos: {},
    formas: [],
    aceros: [],
    novedades: [0],
    compras: [0],
    porDia: new Array(dias).fill(0),
    sesiones: 0,
    sesionesVacias: 0,
    sesionesVaciasTras: {},
    fotos: {},
    origen: { ausente: 0, presente: 0, visitas: 0, pedidos: 0, fisura: 0 },
    maximo: 0,
    malo: false,
  };
  const anota = (id) => {
    if (r.hitos[id] === undefined) r.hitos[id] = e.t;
  };
  const suma = (x, origen) => {
    e.grano += x;
    e.vida += x;
    e.historico += x;
    r.origen[origen] += x;
  };
  let prod = 0;
  const recalcula = () => {
    prod = M.produccion(e, modo);
    e.cpsMax = Math.max(e.cpsMax, prod);
  };
  const extraFisura = F.activa ? (F.dura / F.cadaMin) * (F.mult - 1) * F.acierto : 0;
  const extraVisita = P.visitaPremioMin / P.visitaCadaMin;
  const toque = () => (prod <= 0 ? 60 : e.t < 5 * MIN ? 40 : 0);
  const ritmo = () => prod * (1 + extraVisita + extraFisura) + toque();

  const avanzaPresente = (ms) => {
    const m = ms / MIN;
    suma((prod + toque()) * m, "presente");
    suma(prod * extraVisita * m, "visitas");
    if (extraFisura) suma(prod * extraFisura * m, "fisura");
    e.t += ms;
  };

  const tomaFoto = (d) => {
    const p = M.porEdificio(e);
    const total = ORDEN.reduce((a, c) => a + p[c], 0) || 1;
    r.fotos[d] = {
      prod,
      campo: M.campo(e, modo),
      reparto: Object.fromEntries(ORDEN.map((c) => [c, p[c] / total])),
      aporta: Object.fromEntries(
        ORDEN.map((c) => {
          const n = e.n[c];
          e.n[c] = 0;
          const q = M.porEdificio(e);
          e.n[c] = n;
          return [c, 1 - ORDEN.reduce((a, x) => a + q[x], 0) / total];
        }),
      ),
      n: { ...e.n },
      formas: e.formas,
      vueltas: e.vueltas,
      esencia: e.esencia,
      album: M.album(e),
      vida: e.vida,
      historico: e.historico,
      campoFijo: Object.fromEntries(["notocar", "igual", "tablero", "optimo"].map((x) => [x, M.produccion(e, x)])),
    };
  };
  const dFotos = [1, 3, 7, 14, 30, 45, 60, 90, 120, 180, 270, 365].filter((d) => d <= dias);
  let kFoto = 0;
  const miraFotos = () => {
    while (kFoto < dFotos.length && e.t >= dFotos[kFoto] * DIA) tomaFoto(dFotos[kFoto++]);
  };

  const elige = () => {
    const ops = M.opciones(e);
    if (estrategia === "barata") {
      let mejor = ops[0];
      for (const o of ops) if (o.coste < mejor.coste) mejor = o;
      return mejor;
    }
    const lista = [];
    for (const o of ops) {
      o.pon();
      let d = M.produccion(e, modo) - prod;
      o.quita();
      if (o.tipo === "rango") d += prod * 0.01;
      if (d <= 0) continue;
      const espera = Math.max(0, o.coste - e.grano) / Math.max(1e-6, ritmo());
      const topeEspera = estrategia === "renta" ? Infinity : o.tipo === "terreno" ? 720 : o.tipo === "edificio" ? 60 : 240;
      if (espera > topeEspera) continue;
      const ruido = estrategia === "renta" ? 1 : 0.6 + 0.8 * azar();
      lista.push({ o, espera, nota: (espera + o.coste / d) * ruido });
    }
    if (!lista.length) return ops.reduce((a, b) => (b.coste < a.coste ? b : a));
    lista.sort((a, b) => a.nota - b.nota);
    const top = lista[0];
    if (top.espera <= 0) return top.o;
    const ganga = lista.find((x) => x.espera <= 0 && x.o.coste <= top.o.coste * 0.1);
    return ganga ? ganga.o : top.o;
  };

  let ultimaSemilla = 0;
  let ultimoPedido = -Infinity;
  const plantaSemillas = () => {
    while (e.t - ultimaSemilla >= config.semilla.horas * HORA) {
      ultimaSemilla += config.semilla.horas * HORA;
      e.semillas++;
    }
    for (;;) {
      const p = M.porEdificio(e);
      const c = [...ORDEN].sort((a, b) => p[b] - p[a])[0];
      if (e.semillas < e.crecida[c] + 1) break;
      e.semillas -= e.crecida[c] + 1;
      e.crecida[c]++;
    }
  };

  const compra = (o) => {
    e.grano -= o.coste;
    o.pon();
    if (o.tipo === "edificio") {
      e.maximos[o.c] = Math.max(e.maximos[o.c], e.n[o.c]);
      if (e.n[o.c] === 1 && r.hitos[o.c] === undefined) r.novedades.push(e.t);
      anota(o.c);
      e.aprendidos = CULTIVOS.filter((c) => c === "G" || e.maximos[c] > 0).length;
    } else if (o.tipo === "unica" || o.tipo === "terreno") {
      r.novedades.push(e.t);
      if (o.tipo === "terreno" || o.id.startsWith("kavat") || o.id.startsWith("pacto")) anota(o.id);
    }
    r.compras.push(e.t);
    r.porDia[Math.min(dias - 1, Math.floor(e.t / DIA))]++;
    if (e.rango >= config.rango.tope) {
      e.formas++;
      e.rango = 0;
      r.formas.push(e.t);
      r.novedades.push(e.t);
    }
    recalcula();
  };

  for (const { ini, fin } of iteraSesiones(PERFILES[perfil], dias)) {
    recalcula();
    if (ini > e.t) {
      const horas = e.acero.ausencia72 ? 72 : e.acero.ausencia48 ? 48 : P.ausenciaHoras;
      suma(prod * Math.min((ini - e.t) / MIN, horas * 60), "ausente");
      e.t = ini;
    }
    miraFotos();
    plantaSemillas();
    recalcula();
    if (e.t - ultimoPedido >= P.pedidoCadaHoras * HORA && e.t > 0) {
      suma(prod * P.pedidoPremioMin, "pedidos");
      ultimoPedido = e.t;
    }
    let hechas = 0;
    while (e.t < fin) {
      const o = elige();
      if (e.grano >= o.coste) {
        compra(o);
        hechas++;
        continue;
      }
      const falta = ((o.coste - e.grano) / Math.max(1e-6, ritmo())) * MIN;
      avanzaPresente(Math.min(fin - e.t, Math.max(500, Math.min(falta, 5 * MIN))));
      const posible = M.esenciaPosible(e);
      const pideGanar = Math.max(config.acero.primera, e.esencia * config.acero.repite);
      if (posible - e.esencia >= pideGanar) {
        r.aceros.push({ t: e.t, gana: M.asciende(e) });
        r.novedades.push(e.t);
        recalcula();
      }
    }
    r.sesiones++;
    if (!hechas) {
      r.sesionesVacias++;
      const mes = Math.floor(e.t / (30 * DIA)) + 1;
      r.sesionesVaciasTras[mes] = (r.sesionesVaciasTras[mes] ?? 0) + 1;
    }
    r.maximo = Math.max(r.maximo, e.historico);
    if (!Number.isFinite(e.historico) || !Number.isFinite(prod)) r.malo = true;
  }
  if (dias * DIA > e.t) {
    suma(prod * Math.min((dias * DIA - e.t) / MIN, P.ausenciaHoras * 60), "ausente");
    e.t = dias * DIA;
  }
  miraFotos();

  const hueco = (lista, desde, hasta) => {
    const l = lista.filter((t) => t >= desde && t <= hasta);
    let h = 0;
    let antes = desde;
    for (const t of [...l, hasta]) {
      h = Math.max(h, t - antes);
      antes = t;
    }
    return h;
  };
  const fin = dias * DIA;
  const corte = Math.min(120 * DIA, fin);
  r.huecoCompra = hueco(r.compras, 0, fin);
  r.huecoNovedad120 = hueco(r.novedades, 0, corte);
  r.huecoNovedadResto = fin > corte ? hueco(r.novedades, corte, fin) : null;
  delete r.compras;
  r.novedades = r.novedades.length;
  return { e, r, M };
}
