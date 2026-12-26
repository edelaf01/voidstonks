import fs from "node:fs";
import { creaEconomia } from "./economia.mjs";

const CAMPO = JSON.parse(fs.readFileSync(new URL("../arrozal-simulacion-v5-2026-12-25/campo_v5.json", import.meta.url), "utf8"));
export const MIN = 60000;
export const HORA = 60 * MIN;
export const DIA = 24 * HORA;
export const FOTOS = [1, 3, 7, 14, 30, 45, 60, 90, 120, 180, 270, 365];

for (const filas of Object.values(CAMPO)) {
  for (let a = 2; filas[a]; a++) {
    for (const [parcelas, fila] of Object.entries(filas[a])) {
      for (const modo in fila) fila[modo].v = Math.max(fila[modo].v, filas[a - 1][parcelas][modo].v);
    }
  }
}

const calidad = (terreno, parcelas, aprendidos, modo, peso) => {
  const fila = CAMPO[terreno][aprendidos][Math.floor(parcelas / 2) * 2];
  return fila.tablero.v + peso * (fila[modo].v - fila.tablero.v);
};

const creaAzar = (semilla) => {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const visitas = ({ ratos, minutos, primera, cada = 1 }, dias) => {
  const lista = [];
  for (let d = 0; d < dias; d += cada) {
    for (const h of ratos) {
      const ini = d * DIA + h * HORA;
      lista.push({ ini, fin: ini + (d + h === 0 ? primera : minutos) * MIN });
    }
  }
  return lista;
};

const mayorHueco = (lista, desde, hasta) => {
  let hueco = 0;
  let antes = desde;
  for (const t of [...lista.filter((x) => x >= desde && x <= hasta), hasta]) {
    hueco = Math.max(hueco, t - antes);
    antes = t;
  }
  return hueco;
};

export function juega({ numeros: N, prueba: P, perfil = "normal", estrategia = "normal", modo = "optimo", fisura = true, dias = P.dias, semilla = 101 }) {
  const M = creaEconomia(N, calidad);
  const e = M.nueva();
  const azar = creaAzar(semilla);
  const plan = visitas(P.perfiles[perfil], dias);
  const { ruido = 0, barata = false } = P.estrategias[estrategia];
  const F = N.fisura;
  const r = { hitos: {}, formas: [], aceros: [], novedades: [0], primeras: [0], porDia: new Array(dias).fill(0), fotos: {}, origen: { fuera: 0, delante: 0, visitas: 0, pedidos: 0, invasiones: 0, fisura: 0 }, vacias: 0, malo: false };
  const vistas = new Set();
  const baroInicio = N.baro.primeraDia * DIA;
  const baroCada = N.baro.cadaDias * DIA;
  const baroDura = N.baro.duraHoras * HORA;
  let t = 0;
  let prod = 0;
  let ultimaCita = -1;
  let faltaFisura = F.primeraTrasCorpusMin;

  const novedad = (id) => {
    r.novedades.push(t);
    if (!vistas.has(id)) r.primeras.push(t);
    vistas.add(id);
  };
  const cobra = (x, origen) => {
    e.grano += x;
    e.vida += x;
    e.historico += x;
    r.origen[origen] += x;
  };
  const casillas = () => {
    let s = 0;
    for (const c of N.orden) {
      if (r.hitos[c] === undefined) continue;
      const cosechas = (((t - r.hitos[c]) / MIN) * N.campo.parcelas) / N.casillas.maduraMin[c];
      s += N.casillas.colores.filter((p) => cosechas * p >= 1).length;
    }
    return s;
  };
  const recalcula = () => {
    e.casillas = casillas();
    if (M.miraLogros(e)) novedad(`logro_${Object.keys(e.logros).length}`);
    prod = M.produccion(e, modo);
  };

  const mejorasFisura = () => F.mejoras.filter((x) => e.fisuras >= x.cerradas).reduce((m, x) => ({ espera: m.espera * x.espera, efecto: m.efecto * x.efecto }), { espera: 1, efecto: 1 });
  const pesos = Object.values(F.efectos).reduce((s, x) => s + x.peso, 0);
  const minutosFisura = (efecto) => {
    const { botin, sobrecarga, estirpe, siega, cadena, tormenta, reliquia } = F.efectos;
    const vivas = Math.max(1, N.orden.filter((c) => e.maximos[c]).length);
    const s = botin.peso * Math.min(botin.minutos, prod ? (botin.parte * e.grano) / prod : 0) + sobrecarga.peso * (sobrecarga.mult - 1) * sobrecarga.dura * efecto + (estirpe.peso * (estirpe.multFaccion - 1) * estirpe.dura * efecto) / vivas + siega.peso * siega.minutos + cadena.peso * cadena.minutos + tormenta.peso * tormenta.minutos;
    return s / (pesos - reliquia.peso);
  };
  const porMinutoFisura = () => {
    if (!fisura || r.hitos.C === undefined) return 0;
    const m = mejorasFisura();
    return (F.acierto * minutosFisura(m.efecto)) / (F.esperaMedia * m.espera);
  };
  const cierraUna = () => {
    cobra(prod * F.acierto * minutosFisura(mejorasFisura().efecto), "fisura");
    e.fisuras += F.acierto;
  };

  const extraVisita = N.presencia.visitaMin / N.presencia.visitaCadaMin;
  const extraPedido = () => (e.historico >= N.pedidos.desde ? N.pedidos.premioMin / N.pedidos.cadaMin : 0);
  const cobraPedidos = (m) => {
    if (e.historico < N.pedidos.desde || m <= 0) return;
    cobra(prod * extraPedido() * m, "pedidos");
    e.pedidos += m / N.pedidos.cadaMin;
  };
  const toque = () => (prod <= 0 ? P.toques.porMinuto : t < P.toques.minutos * MIN ? P.toques.enMarcha : 0);
  const ritmo = () => prod * (1 + extraVisita + extraPedido() + porMinutoFisura()) + toque();

  const pasa = (ms) => {
    const m = ms / MIN;
    const deFisura = porMinutoFisura();
    cobra((prod + toque()) * m, "delante");
    cobra(prod * extraVisita * m, "visitas");
    cobraPedidos(m);
    if (deFisura) {
      cobra(prod * deFisura * m, "fisura");
      e.fisuras += (F.acierto * m) / (F.esperaMedia * mejorasFisura().espera);
      if (faltaFisura) {
        faltaFisura = 0;
        cierraUna();
      }
    }
    t += ms;
  };

  const foto = (d) => {
    const p = M.porEdificio(e);
    const total = M.suma(e) || 1;
    const aporta = Object.fromEntries(
      N.orden.map((c) => {
        const n = e.n[c];
        e.n[c] = 0;
        const sin = M.suma(e);
        e.n[c] = n;
        return [c, 1 - sin / total];
      }),
    );
    r.fotos[d] = { prod, cuota: Object.fromEntries(N.orden.map((c) => [c, p[c] / total])), aporta, n: { ...e.n }, formas: e.formas, vueltas: e.vueltas, esencia: e.esencia, luz: M.luz(e), logros: Object.keys(e.logros).length, casillas: e.casillas, campo: M.campo(e, modo), vida: e.vida, historico: e.historico, rango: e.rango, abonos: e.abonos, manos: e.manos, pactos: Object.values(e.pacto).reduce((a, b) => a + b, 0) };
  };
  const pendientes = FOTOS.filter((d) => d <= dias);
  const miraFotos = () => {
    while (pendientes.length && t >= pendientes[0] * DIA) foto(pendientes.shift());
  };

  const tarda = (coste, i) => {
    const falta = coste - e.grano;
    if (falta <= 0) return 0;
    const minutos = falta / Math.max(1e-6, ritmo());
    const quedan = (plan[i].fin - t) / MIN;
    if (minutos <= quedan || i + 1 >= plan.length) return minutos;
    const hastaVolver = (plan[i + 1].ini - t) / MIN;
    return Math.max(hastaVolver, falta / Math.max(1e-6, prod * (1 + extraPedido())));
  };

  const elige = (i) => {
    const ops = M.opciones(e);
    const masBarata = ops.reduce((a, b) => (b.coste < a.coste ? b : a));
    if (barata) return masBarata;
    let mejor = null;
    let ganga = null;
    const lista = [];
    const edificios = M.suma(e);
    const resto = M.general(e) * (1 + M.campo(e, modo));
    for (const o of ops) {
      const soloEdificios = o.c ? e.n[o.c] > 0 : o.tipo === "unica" && !o.id.startsWith("abono");
      o.pon();
      const d = (soloEdificios ? M.suma(e) * resto : (o.c ? M.suma(e) : edificios) * M.general(e) * (1 + M.campo(e, modo))) - prod;
      o.quita();
      if (d <= 0) continue;
      const x = { o, paga: o.coste / (d * (1 + extraPedido())), nota: (o.coste / Math.max(1e-6, prod) + o.coste / d) * (1 - ruido + 2 * ruido * azar()) };
      lista.push(x);
      if (!mejor || x.nota < mejor.nota) mejor = x;
    }
    if (!mejor) return masBarata;
    const espera = tarda(mejor.o.coste, i);
    if (!espera) return mejor.o;
    for (const x of lista) if (x.o.coste <= e.grano && x.paga < espera && (!ganga || x.nota < ganga.nota)) ganga = x;
    return (ganga ?? mejor).o;
  };

  const compra = (o) => {
    const forma = M.compra(e, o);
    if (o.c && r.hitos[o.c] === undefined) {
      r.hitos[o.c] = t;
      novedad(o.c);
    }
    if (o.tipo === "terreno") r.hitos[o.id] ??= t;
    if (o.tipo === "unica" || o.tipo === "terreno") novedad(o.id);
    if (forma) {
      r.formas.push(t);
      novedad(`forma_${e.formas}`);
    }
    r.porDia[Math.min(dias - 1, Math.floor(t / DIA))]++;
    recalcula();
  };

  plan.forEach(({ ini, fin }, i) => {
    recalcula();
    const fuera = ini - t;
    if (fuera > 0) {
      const m = Math.min(fuera / MIN, N.presencia.ausenciaHoras * 60);
      cobra(prod * m, "fuera");
      cobraPedidos(m);
      t = ini;
    }
    miraFotos();
    recalcula();
    if (fuera >= 4 * HORA && porMinutoFisura()) cierraUna();
    if (t >= baroInicio) {
      const cita = Math.floor((t - baroInicio) / baroCada);
      if (cita > ultimaCita && t - (baroInicio + cita * baroCada) < baroDura) {
        cobra(prod * N.baro.invasionMin, "invasiones");
        ultimaCita = cita;
        e.invasiones++;
        recalcula();
      }
    }
    let hechas = 0;
    while (t < fin) {
      if (M.esenciaTotal(e) - e.esencia >= Math.max(P.reinicio.primera, e.esencia * P.reinicio.repite)) {
        r.aceros.push({ t, gana: M.reinicia(e) });
        novedad(`acero_${e.vueltas}`);
        recalcula();
      }
      const o = elige(i);
      if (e.grano >= o.coste) {
        compra(o);
        hechas++;
        continue;
      }
      const falta = ((o.coste - e.grano) / Math.max(1e-6, ritmo())) * MIN;
      pasa(Math.min(fin - t, Math.max(500, Math.min(falta * 1.0001, 5 * MIN))));
    }
    if (!hechas) r.vacias++;
    if (!Number.isFinite(e.historico) || !Number.isFinite(prod)) r.malo = true;
  });
  const restoMin = Math.min((dias * DIA - t) / MIN, N.presencia.ausenciaHoras * 60);
  cobra(prod * restoMin, "fuera");
  cobraPedidos(restoMin);
  t = dias * DIA;
  miraFotos();

  const corte = Math.min(P.objetivos.huecoHasta, dias) * DIA;
  r.vacias /= plan.length;
  r.hueco = mayorHueco(r.novedades, 0, corte);
  r.huecoTarde = dias * DIA > corte ? mayorHueco(r.novedades, corte, t) : null;
  r.huecoPrimeras = mayorHueco(r.primeras, 0, corte);
  r.huecoPrimerasTarde = dias * DIA > corte ? mayorHueco(r.primeras, corte, t) : null;
  r.maximo = e.historico;
  r.pedidos = e.pedidos;
  r.invasiones = e.invasiones;
  r.vueltas = r.aceros.map((a, i) => (a.t - (i ? r.aceros[i - 1].t : 0)) / DIA);
  for (const x of ["novedades", "primeras"]) r[x] = r[x].length;
  return r;
}
