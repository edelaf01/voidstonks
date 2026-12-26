import {
  MEJORAS as MEJORAS_BASE,
  ORDEN_CULTIVOS,
  PALETAS_VISITA,
  PAREJAS_PEDIDO,
  PARCELAS_INICIO,
  PASIVAS,
  POSICIONES,
  RANGO_MAXIMO,
  REGLAS,
} from "../../deploy/js/utils/arrozal/reglas.js";
import { mapaDe } from "../../deploy/js/utils/arrozal/motor.js";
import { creaAzar, DIA, HORA, iteraSesiones, MIN, PERFILES } from "./comun.mjs";

const mapasToro = new Map();
const mapasPlaza = new Map();

export function mapaToroDe(total) {
  if (!mapasToro.has(total)) {
    const hay = POSICIONES.slice(0, total);
    const porCoord = new Map(hay.map(([x, y], i) => [`${x},${y}`, i]));
    const filas = new Map();
    const cols = new Map();
    let maxX = 0, maxY = 0;
    hay.forEach(([x, y], i) => {
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (!filas.has(y)) filas.set(y, []);
      filas.get(y).push({ x, i });
      if (!cols.has(x)) cols.set(x, []);
      cols.get(x).push({ y, i });
    });
    for (const arr of filas.values()) arr.sort((a, b) => a.x - b.x);
    for (const arr of cols.values()) arr.sort((a, b) => a.y - b.y);
    const W = maxX + 1;
    const H = maxY + 1;

    const lado = hay.map(([x, y], i) => {
      const s = new Set();
      const row = filas.get(y);
      if (row.length >= 2) {
        const k = row.findIndex((o) => o.i === i);
        s.add(row[(k - 1 + row.length) % row.length].i);
        s.add(row[(k + 1) % row.length].i);
      }
      const col = cols.get(x);
      if (col.length >= 2) {
        const k = col.findIndex((o) => o.i === i);
        s.add(col[(k - 1 + col.length) % col.length].i);
        s.add(col[(k + 1) % col.length].i);
      }
      s.delete(i);
      return [...s];
    });

    const esquina = hay.map(([x, y], i) => {
      const s = new Set();
      for (const [dx, dy] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        const nx = (x + dx + W) % W;
        const ny = (y + dy + H) % H;
        const j = porCoord.get(`${nx},${ny}`);
        if (j !== undefined && j !== i) s.add(j);
      }
      return [...s];
    });

    const fila = hay.map(([, y], i) => filas.get(y).map((o) => o.i).filter((j) => j !== i));
    mapasToro.set(total, { lado, esquina, fila });
  }
  return mapasToro.get(total);
}

export function esPlazaDe(total) {
  if (!mapasPlaza.has(total)) {
    const hay = POSICIONES.slice(0, total);
    mapasPlaza.set(
      total,
      hay.map(([x, y]) => (x === 1 || x === 2) && (y === 1 || y === 2))
    );
  }
  return mapasPlaza.get(total);
}

export function mapaTerreno(total, topologia) {
  return topologia === "toro" ? mapaToroDe(total) : mapaDe(total);
}

const HITOS = [10, 25, 50, 100];
const hitos = (n) => (n >= 200 ? HITOS.length - 1 + Math.floor(n / 100) : HITOS.filter((h) => n >= h).length);

const MEJORAS_CAMPO_BASE = {
  resiembra: MEJORAS_BASE.resiembra,
  toque: MEJORAS_BASE.toque,
  voidy: MEJORAS_BASE.voidy,
  abono: MEJORAS_BASE.abono,
  parcela: MEJORAS_BASE.parcela,
  rango: MEJORAS_BASE.rango,
  riego: MEJORAS_BASE.riego,
  molino: MEJORAS_BASE.molino,
  arrastre: MEJORAS_BASE.arrastre,
  mezcla: { ...MEJORAS_BASE.mezcla, vida: undefined },
  lindes: { ...MEJORAS_BASE.lindes, vida: undefined },
  farolillos: MEJORAS_BASE.farolillos,
  silo: MEJORAS_BASE.silo,
  campana: MEJORAS_BASE.campana,
  trato: MEJORAS_BASE.trato,
  ofrenda: MEJORAS_BASE.ofrenda,
  recuerdo: MEJORAS_BASE.recuerdo,
  polaridad: { ...MEJORAS_BASE.polaridad, pide: { recuerdo: 1 } },
  manos: MEJORAS_BASE.manos,
  aspas: MEJORAS_BASE.aspas,
  regalos: MEJORAS_BASE.regalos,
  vecindad: MEJORAS_BASE.vecindad,
  alianza: MEJORAS_BASE.alianza,
  ahorro: MEJORAS_BASE.ahorro,
};

const EFECTOS_CC = {
  toque: (n) => 1 + 0.05 * n,
  voidy: (n) => (n ? 4 * 0.82 ** (n - 1) : 0),
  abono: (n) => (1 + 0.08 * n) * 1.5 ** hitos(n),
  parcela: (n) => PARCELAS_INICIO + n,
  rango: (n) => REGLAS.rangoMejora ** n,
  riego: (n) => (1 + 0.02 * n) * 1.1 ** hitos(n),
  molino: (n) => REGLAS.molinoMinuto * n * 1.5 ** hitos(n),
  farolillos: (n) => 1 + 0.4 * n,
  silo: (n) => REGLAS.ausenciaHoras * (n + 1),
  lindes: (n) => 1 + 0.15 * n,
  campana: (n) => 1 + 0.25 * n,
  trato: (n) => 1 + 0.1 * n,
  ofrenda: (n) => 1 + 0.05 * n,
  recuerdo: (n) => 5 * n,
  polaridad: (n) => REGLAS.polo + 0.25 * n,
  manos: (n) => 1 + 0.6 * n,
  aspas: (n) => 1 + 0.5 * n,
  regalos: (n) => 1 + 0.5 * n,
  vecindad: (n) => 1 + 0.25 * n,
  alianza: (n) => 1 + 0.5 * n,
  ahorro: (n) => 1 - 0.15 * n,
};

const PASAN = {
  G: ({ otras, da }) => otras.forEach((j) => da(j, "vel")),
  C: ({ otras, fila, toma, topologia }) => {
    if (topologia === "orbe") {
      const socios = new Set([...otras, ...fila]);
      socios.forEach((j) => toma(j, 1));
    } else {
      otras.forEach((j) => toma(j, 1));
    }
  },
  I: ({ lado, otras, toma }) => lado.filter((j) => !otras.includes(j)).forEach((j) => toma(j)),
  S: ({ otras, cultivo, toma }) =>
    otras.filter((j, k) => otras.findIndex((o) => cultivo(o) === cultivo(j)) === k).forEach((j) => toma(j)),
  N: ({ lado, otras, cultivo, da }) => {
    if (otras.length > 1 && otras.length === lado.length && otras.every((j) => cultivo(j) === cultivo(otras[0])))
      otras.forEach((j) => da(j));
  },
  M: ({ esquina, da }) => esquina.forEach((j) => da(j)),
  R: ({ fila, da }) => fila.forEach((j) => da(j)),
  L: ({ otras, toma, resta }) =>
    otras.forEach((j) => {
      toma(j);
      resta(j);
    }),
};

function redondeaLimpio(x) {
  if (!Number.isFinite(x) || x <= 0) return 0;
  if (x < 100) return Math.round(x);
  const mag = 10 ** Math.floor(Math.log10(x) - 1);
  return Math.round(x / mag) * mag;
}

export function umbralesParaCantidad(cfg, n) {
  const out = [];
  for (const u of cfg.umbralesBase) {
    if (u <= n) out.push(u);
  }
  const paso = cfg.pasoUmbralInfinito ?? 25;
  const maxBase = cfg.umbralesBase[cfg.umbralesBase.length - 1];
  for (let u = maxBase + paso; u <= n; u += paso) out.push(u);
  return out;
}

export function esUmbralMejora(cfg, n) {
  if (cfg.umbralesBase.includes(n)) return true;
  const maxBase = cfg.umbralesBase[cfg.umbralesBase.length - 1];
  const paso = cfg.pasoUmbralInfinito ?? 25;
  return n > maxBase && (n - maxBase) % paso === 0;
}

export function costeMejoraUnicaDe(cfg, c, u) {
  const f = cfg.facciones[c];
  const mult = cfg.multCosteMejoraUmbral[u] ?? cfg.multCosteMejoraInfinito ?? 45;
  return redondeaLimpio(f.costeBase * f.sube ** (u - 1) * mult);
}

export function creaMotorV4(cfg) {
  const MEJORAS_CAMPO_CC = { ...MEJORAS_CAMPO_BASE };
  if (cfg.mejorasCampo) {
    for (const [id, patch] of Object.entries(cfg.mejorasCampo)) {
      MEJORAS_CAMPO_CC[id] = { ...MEJORAS_CAMPO_BASE[id], ...patch };
    }
  }
  const pactos = {};
  for (const [id, p] of Object.entries(cfg.pactos)) {
    pactos[id] = { id, facciones: p.facciones, coste: p.coste };
  }
  const listaPactos = Object.keys(pactos);
  const listaCampo = Object.keys(MEJORAS_CAMPO_CC);
  const listaTerrenos = Object.keys(cfg.terrenos);
  const condicionesMap = Object.fromEntries(cfg.acero.condiciones.map((c) => [c.id, c]));
  const listaMejorasAcero = Object.keys(cfg.acero.mejoras);
  const pasivaC = cfg.pasivaCorpus ?? PASIVAS.C;
  const pasivaO = cfg.pasivaCorrupto ?? PASIVAS.O;
  const umbralEscala = cfg.umbralDesdeEscalaTotal ?? 25;

  const condActiva = (e) => (e.condicionAcero ? condicionesMap[e.condicionAcero] ?? null : null);
  const nivelAcero = (e, id) => e.mejorasAcero[id] ?? 0;

  const nivelDe = (e, id) => {
    if (id === "rango") return e.rango;
    if (id === "parcela") return e.terrenos.casa.parcelas.length - cfg.terrenos.casa.parcelasInicio;
    return e.mejoras[id] ?? 0;
  };
  const efecto = (e, id) => EFECTOS_CC[id](nivelDe(e, id));
  const fuerzaPasivas = (e) => efecto(e, "lindes") * efecto(e, "vecindad");
  const ritmoVoidy = (e) => (nivelDe(e, "voidy") ? (efecto(e, "voidy") * 1000) / efecto(e, "manos") : Infinity);
  const topeAusencia = (e) => efecto(e, "silo") * HORA;
  const desbloqueados = (vida) => ORDEN_CULTIVOS.filter((c) => vida >= cfg.facciones[c].desbloqueo);
  const plantables = (e) => ORDEN_CULTIVOS.filter((c) => c === "G" || (e.plantas[c] ?? 0) > 0);
  const terrenosActivos = (e) => listaTerrenos.filter((tid) => e.terrenos[tid]);
  const todosTerrenosAbiertos = (e) => listaTerrenos.every((tid) => Boolean(e.terrenos[tid]));

  const totalEdificios = (e) => {
    let s = 0;
    for (const c of ORDEN_CULTIVOS) s += e.plantas[c] ?? 0;
    return s;
  };

  const numLogros = (e) => Object.keys(e.logros).length;
  const multLogros = (e) => (1 + (cfg.bonoPorLogro ?? 0.02)) ** numLogros(e);

  const multAceroGlobal = (e) => cfg.acero.mejoras.forja.mult ** nivelAcero(e, "forja");
  const multAceroCosecha = (e) => {
    const cond = condActiva(e);
    return cfg.acero.mejoras.suelo.mult ** nivelAcero(e, "suelo") * (cond?.cosechaMult ?? 1);
  };
  const multAceroVel = (e) => {
    const cond = condActiva(e);
    return (1 + cfg.acero.mejoras.velocidad_acero.paso * nivelAcero(e, "velocidad_acero")) * (cond?.velMult ?? 1);
  };
  const multAceroCosteTerreno = (e) => {
    const cond = condActiva(e);
    const desc = Math.max(0.5, 1 - cfg.acero.mejoras.atajo.paso * nivelAcero(e, "atajo"));
    return desc * (cond?.costeTerrenoMult ?? 1);
  };
  const baseFormaMult = (e) => REGLAS.formaMejora + cfg.acero.mejoras.temple.paso * nivelAcero(e, "temple");

  const multGlobal = (e) =>
    efecto(e, "rango") *
    baseFormaMult(e) ** e.formas *
    efecto(e, "abono") *
    efecto(e, "ofrenda") *
    multLogros(e) *
    multAceroGlobal(e);

  const multMejorasFaccion = (e, c, totalEdif = totalEdificios(e)) => {
    const cond = condActiva(e);
    const multU = cond?.multUnica ?? cfg.multMejoraUnica ?? 2;
    const compradas = e.unicasPorFaccion[c] ?? 0;
    const escalan = e.unicasEscalaPorFaccion[c] ?? 0;
    let m = multU ** compradas;
    const coef = cfg.escalaTotalEdificios?.[c];
    if (coef && escalan > 0 && totalEdif > 0) {
      m *= 1 + coef * escalan * totalEdif;
    }
    return m;
  };

  const multPactosFaccion = (e, c) => {
    let m = 1;
    const cond = condActiva(e);
    const bono = cfg.pactoBonoPorPlanta * efecto(e, "alianza") * (cond?.pactoMult ?? 1);
    for (const id of listaPactos) {
      const p = pactos[id];
      if (!e.pactos[id] || !p.facciones.includes(c)) continue;
      let otras = 0;
      for (const otra of p.facciones) if (otra !== c) otras += e.plantas[otra] ?? 0;
      m *= 1 + bono * otras;
    }
    return m;
  };

  const gpmUnaPlanta = (e, c, mg = multGlobal(e), totalEdif = totalEdificios(e)) =>
    cfg.facciones[c].gpm * multMejorasFaccion(e, c, totalEdif) * multPactosFaccion(e, c) * mg;

  const prodFaccion = (e, c, mg = multGlobal(e), totalEdif = totalEdificios(e)) => {
    const n = e.plantas[c] ?? 0;
    if (!n) return 0;
    return n * gpmUnaPlanta(e, c, mg, totalEdif);
  };

  const prodFijaDetalle = (e) => {
    const mg = multGlobal(e);
    const totalEdif = totalEdificios(e);
    const porFaccion = {};
    let total = 0;
    for (const c of ORDEN_CULTIVOS) {
      const p = prodFaccion(e, c, mg, totalEdif);
      porFaccion[c] = p;
      total += p;
    }
    return { porFaccion, total, mg, totalEdif };
  };

  const prodMolinoMinuto = (e, fijaTotal, mg) => {
    const n = nivelDe(e, "molino");
    if (!n) return 0;
    const ef = efecto(e, "molino") * efecto(e, "aspas");
    return ef * mg * 0.05 + fijaTotal * cfg.molinoFactorFija * ef;
  };

  const totalParcelas = (e) => {
    let n = 0;
    for (const tid of terrenosActivos(e)) n += e.terrenos[tid].parcelas.length;
    return n;
  };

  const parcelasPonderadas = (e) => {
    let s = 0;
    for (const tid of terrenosActivos(e)) s += e.terrenos[tid].parcelas.length * cfg.terrenos[tid].mult;
    return s;
  };

  const tasaTipica = (e) => {
    const { total, mg } = prodFijaDetalle(e);
    const base = Math.max(cfg.facciones.G.gpm * mg, total);
    return base * (1 + cfg.tasaTipicaCampoFactor * parcelasPonderadas(e) * efecto(e, "riego"));
  };

  const tamanoPedido = (e) => Math.min(1, ((e.pedidos + 1) / REGLAS.pedidoArranque) ** 2);
  const premioPedido = (e) =>
    tasaTipica(e) * REGLAS.pedidoPremioMinutos * tamanoPedido(e) * efecto(e, "trato") * (condActiva(e)?.pedidoMult ?? 1);
  const premioVisita = (e) => {
    const { paleta, especial } = e.visita;
    const cond = condActiva(e);
    return (
      tasaTipica(e) *
      REGLAS.visitaPremioMinutos *
      PALETAS_VISITA[paleta].premio *
      (especial ? 2 : 1) *
      efecto(e, "campana") *
      efecto(e, "regalos") *
      (cond?.visitaMult ?? 1)
    );
  };

  function pasivasTerreno(parcelas, fuerza, tid) {
    const tCfg = cfg.terrenos[tid];
    const topologia = tCfg.topologia;
    const campo = parcelas.map(() => ({ bono: 0, vel: 0, prima: 0 }));
    const mapa = mapaTerreno(parcelas.length, topologia);
    const plaza = topologia === "hollvania" ? esPlazaDe(parcelas.length) : null;
    const bordeMult = tCfg.bordeAyudaMult ?? 2.0;
    const cultivo = (j) => parcelas[j].c;

    const factorAyuda = (de, hacia) => {
      if (!plaza) return 1;
      return !plaza[de] && plaza[hacia] ? bordeMult : 1;
    };

    const apunta = (hacia, de, tipo, valor) => {
      campo[hacia][tipo] += valor * (valor > 0 ? factorAyuda(de, hacia) : 1);
    };

    parcelas.forEach(({ c, viva }, i) => {
      if (!viva) return;
      const vivas = (lista) => lista.filter((j) => parcelas[j].viva);
      const ladoVivas = vivas(mapa.lado[i]);
      const ajenas = (lista) => vivas(lista).filter((j) => cultivo(j) !== c);

      if (topologia === "deimos") {
        const iguales = ladoVivas.filter((j) => cultivo(j) === c).length;
        if (iguales > 0) campo[i].bono += iguales * (tCfg.bonoMismaVecina ?? 0.35);
      }

      if (!PASAN[c]) return;
      const pasBase = c === "C" ? pasivaC : PASIVAS[c];
      const n = pasBase * fuerza;
      PASAN[c]({
        cultivo,
        topologia,
        lado: ladoVivas,
        otras: ajenas(mapa.lado[i]),
        esquina: ajenas(mapa.esquina[i]),
        fila: ajenas(mapa.fila[i]),
        da: (j, tipo = "bono") => apunta(j, i, tipo, n),
        toma: (j, veces = 1) => apunta(i, j, "bono", n * veces),
        resta: (j) => apunta(j, i, "bono", -REGLAS.quema),
      });
    });

    for (const p of campo) p.prima = p.bono + p.vel;
    const copias = parcelas.map(({ c, viva }, i) => {
      if (!viva || c !== "O") return null;
      const [mejor] = mapa.lado[i]
        .filter((j) => parcelas[j].viva && cultivo(j) !== "O")
        .sort((a, b) => campo[b].prima - campo[a].prima);
      return mejor !== undefined && campo[mejor].prima > 0 ? campo[mejor].prima * pasivaO * factorAyuda(mejor, i) : null;
    });
    copias.forEach((valor, i) => {
      if (valor === null) return;
      campo[i].bono += valor;
      campo[i].prima = campo[i].bono + campo[i].vel;
    });
    return campo;
  }

  function contexto(e, camposExistentes = null) {
    const replanta = nivelDe(e, "resiembra") > 0;
    const { porFaccion, total: fijaTotal, mg, totalEdif } = prodFijaDetalle(e);
    const ctx = {
      mg,
      totalEdif,
      porFaccion,
      fijaTotal,
      molinoMin: prodMolinoMinuto(e, fijaTotal, mg),
      vel: efecto(e, "riego") * multAceroVel(e),
      ritmo: replanta ? ritmoVoidy(e) : Infinity,
      fuerza: fuerzaPasivas(e),
      polo: 1 + efecto(e, "polaridad"),
      toque: efecto(e, "toque"),
      aceroCosecha: multAceroCosecha(e),
      replanta,
      campos: camposExistentes ?? {},
    };
    if (!camposExistentes) {
      for (const tid of terrenosActivos(e)) {
        ctx.campos[tid] = pasivasTerreno(e.terrenos[tid].parcelas, ctx.fuerza, tid);
      }
    }
    return ctx;
  }

  const goteoDe = (c) => (cfg.facciones[c].min < REGLAS.goteoDesde ? 0 : REGLAS.goteo);
  const tarda = (e, tid, i, ctx) =>
    (cfg.facciones[e.terrenos[tid].parcelas[i].c].min * MIN) / (ctx.vel * (1 + ctx.campos[tid][i].vel));

  function cosechaParcela(e, tid, i, ctx) {
    const tCfg = cfg.terrenos[tid];
    const { c, polo } = e.terrenos[tid].parcelas[i];
    const f = cfg.facciones[c];
    const prod = ctx.porFaccion[c];
    if (prod <= 0) return 0;
    const multBono = Math.max(0.1, 1 + ctx.campos[tid][i].bono);
    const multDestaca = tCfg.destaca?.[c] ?? 1;
    const multPlaza =
      tCfg.topologia === "hollvania" && esPlazaDe(e.terrenos[tid].parcelas.length)[i] ? tCfg.plazaMult ?? 3.0 : 1;
    return f.x * prod * multBono * (polo ? ctx.polo : 1) * tCfg.mult * multDestaca * multPlaza * ctx.aceroCosecha;
  }

  function esperaDeCola(tiempos, ritmo) {
    const cortes = (espera) => tiempos.reduce((n, d) => n + 1 / (d + espera), 0);
    if (ritmo === Infinity || cortes(0) <= 1 / ritmo) return 0;
    let [bajo, alto] = [0, ritmo * tiempos.length];
    for (let k = 0; k < 20; k++) {
      const medio = (bajo + alto) / 2;
      if (cortes(medio) > 1 / ritmo) bajo = medio;
      else alto = medio;
    }
    return alto;
  }

  function mideTerreno(e, tid, ctx) {
    const parcelas = e.terrenos[tid].parcelas;
    const vivas = parcelas.flatMap((p, i) => (p.viva ? [i] : []));
    const porFaccion = Object.fromEntries(ORDEN_CULTIVOS.map((c) => [c, 0]));
    if (!vivas.length || ctx.ritmo === Infinity) return { total: 0, porFaccion };
    const tiempos = vivas.map((i) => tarda(e, tid, i, ctx));
    const espera = esperaDeCola(tiempos, ctx.ritmo);
    let total = 0;
    for (let k = 0; k < vivas.length; k++) {
      const i = vivas[k];
      const tasa = (cosechaParcela(e, tid, i, ctx) * MIN) / (tiempos[k] + espera);
      porFaccion[parcelas[i].c] += tasa;
      total += tasa;
    }
    return { total, porFaccion };
  }

  function mideCampoDetalle(e, ctx = contexto(e)) {
    const porFaccion = Object.fromEntries(ORDEN_CULTIVOS.map((c) => [c, 0]));
    const porTerreno = {};
    let total = 0;
    for (const tid of terrenosActivos(e)) {
      const mt = mideTerreno(e, tid, ctx);
      porTerreno[tid] = mt.total;
      total += mt.total;
      for (const c of ORDEN_CULTIVOS) porFaccion[c] += mt.porFaccion[c];
    }
    return { total, porFaccion, porTerreno };
  }

  function mideProduccion(e, camposExistentes = null) {
    const ctx = contexto(e, camposExistentes);
    const campo = mideCampoDetalle(e, ctx);
    const porFaccionTotal = {};
    for (const c of ORDEN_CULTIVOS) {
      porFaccionTotal[c] = ctx.porFaccion[c] + campo.porFaccion[c];
    }
    return {
      mg: ctx.mg,
      fija: ctx.fijaTotal,
      campo: campo.total,
      campoPorTerreno: campo.porTerreno,
      molino: ctx.molinoMin,
      total: ctx.fijaTotal + campo.total + ctx.molinoMin,
      fijaPorFaccion: ctx.porFaccion,
      campoPorFaccion: campo.porFaccion,
      totalPorFaccion: porFaccionTotal,
      campos: ctx.campos,
    };
  }

  const parcelaVacia = (c, t) => ({ c, viva: false, ini: t, lista: t, gota: 0, polo: false });

  function creaTerrenoEstado(tid, c, t) {
    const tCfg = cfg.terrenos[tid];
    return {
      libre: t,
      parcelas: Array.from({ length: tCfg.parcelasInicio }, () => parcelaVacia(c, t)),
    };
  }

  function partidaNueva(ahora = 0) {
    return {
      version: 7,
      t: ahora,
      grano: 0,
      vida: 0,
      vidaHistorica: 0,
      rango: 0,
      formas: 0,
      puntos: 0,
      sellos: 0,
      mejoras: {},
      plantas: Object.fromEntries(ORDEN_CULTIVOS.map((c) => [c, 0])),
      mejorasUnicas: {},
      unicasPorFaccion: Object.fromEntries(ORDEN_CULTIVOS.map((c) => [c, 0])),
      unicasEscalaPorFaccion: Object.fromEntries(ORDEN_CULTIVOS.map((c) => [c, 0])),
      totalUnicasCompradas: 0,
      pactos: {},
      mano: "G",
      terrenos: {
        casa: creaTerrenoEstado("casa", "G", ahora),
      },
      pedido: null,
      pedidos: 0,
      pedidosHistoricos: 0,
      visita: null,
      proximaVisita: null,
      visitasVencidas: 0,
      visitasHistoricas: 0,
      logros: {},
      esencia: 0,
      vueltasAcero: 0,
      condicionAcero: null,
      mejorasAcero: {},
    };
  }

  function compruebaLogros(e) {
    const nuevos = [];
    let totEdif = null;
    let totParc = null;
    let totPact = null;
    for (const l of cfg.logros) {
      if (e.logros[l.id]) continue;
      let ok = false;
      if (l.tipo === "edif_total") {
        if (totEdif === null) totEdif = totalEdificios(e);
        ok = totEdif >= l.meta;
      } else if (l.tipo === "edif_fac") {
        ok = (e.plantas[l.fac] ?? 0) >= l.meta;
      } else if (l.tipo === "faccion") {
        ok = e.vida >= cfg.facciones[l.fac].desbloqueo;
      } else if (l.tipo === "pactos") {
        if (totPact === null) totPact = Object.keys(e.pactos).length;
        ok = totPact >= l.meta;
      } else if (l.tipo === "terreno") {
        ok = Boolean(e.terrenos[l.tid]);
      } else if (l.tipo === "parcelas") {
        if (totParc === null) totParc = totalParcelas(e);
        ok = totParc >= l.meta;
      } else if (l.tipo === "formas") {
        ok = e.formas >= l.meta;
      } else if (l.tipo === "unicas") {
        ok = e.totalUnicasCompradas >= l.meta;
      } else if (l.tipo === "visitas") {
        ok = e.visitasHistoricas >= l.meta;
      } else if (l.tipo === "pedidos") {
        ok = e.pedidosHistoricos >= l.meta;
      } else if (l.tipo === "vida") {
        ok = e.vida >= l.meta;
      } else if (l.tipo === "acero") {
        ok = e.vueltasAcero >= l.meta;
      }
      if (ok) {
        e.logros[l.id] = e.t;
        nuevos.push(l.id);
      }
    }
    return nuevos;
  }

  function metaVidaAcero(e) {
    return cfg.acero.vidaBase * cfg.acero.escalaVida ** e.vueltasAcero;
  }

  function esenciaAlReiniciar(e) {
    if (!todosTerrenosAbiertos(e)) return 0;
    const meta = metaVidaAcero(e);
    if (e.vida < meta) return 0;
    const cond = condActiva(e);
    const bonoCond = cond?.bonoEsencia ?? 0;
    const bonoMej = 1 + cfg.acero.mejoras.cosecha_acero.paso * nivelAcero(e, "cosecha_acero");
    const extraVida = (e.vida / meta) ** 0.25;
    return Math.max(1, Math.round(cfg.acero.esenciaBase * (1 + bonoCond) * bonoMej * extraVida));
  }

  function costeMejoraAcero(e, id) {
    const m = cfg.acero.mejoras[id];
    return Math.ceil(m.coste * m.sube ** nivelAcero(e, id));
  }

  function compraMejoraAcero(e, id) {
    const m = cfg.acero.mejoras[id];
    if (!m || nivelAcero(e, id) >= m.tope) return false;
    const coste = costeMejoraAcero(e, id);
    if (e.esencia < coste) return false;
    e.esencia -= coste;
    e.mejorasAcero[id] = nivelAcero(e, id) + 1;
    return true;
  }

  function reiniciaAcero(e, nuevaCondicionId) {
    const ganancia = esenciaAlReiniciar(e);
    if (ganancia <= 0) return 0;
    e.esencia += ganancia;
    e.vueltasAcero++;
    e.condicionAcero = condicionesMap[nuevaCondicionId] ? nuevaCondicionId : cfg.acero.condiciones[0].id;
    e.grano = 0;
    e.vida = 0;
    e.rango = 0;
    e.formas = 0;
    e.puntos = 0;
    e.sellos = 0;
    e.mejoras = {};
    e.plantas = Object.fromEntries(ORDEN_CULTIVOS.map((c) => [c, 0]));
    e.mejorasUnicas = {};
    e.unicasPorFaccion = Object.fromEntries(ORDEN_CULTIVOS.map((c) => [c, 0]));
    e.unicasEscalaPorFaccion = Object.fromEntries(ORDEN_CULTIVOS.map((c) => [c, 0]));
    e.totalUnicasCompradas = 0;
    e.pactos = {};
    e.mano = "G";
    e.terrenos = { casa: creaTerrenoEstado("casa", "G", e.t) };
    e.pedido = null;
    e.pedidos = 0;
    e.visita = null;
    e.proximaVisita = null;
    e.visitasVencidas = 0;
    return ganancia;
  }

  function pedidoNuevo(e) {
    if (e.vida < REGLAS.pedidosDesde) return null;
    const hay = desbloqueados(e.vida);
    const parejas = PAREJAS_PEDIDO.filter((par) => par.every((c) => hay.includes(c)));
    if (!parejas.length) return null;
    const lados = [...parejas[e.pedidos % parejas.length]];
    return {
      lados,
      elegido: null,
      lleva: 0,
      meta: Math.max(1, Math.round(REGLAS.pedidoMinutosParcela * totalParcelas(e) * tamanoPedido(e))),
    };
  }

  function suma(e, valor, res, origen = null) {
    if (valor <= 0) return;
    res.grano += valor;
    if (origen) res.porOrigen[origen] += valor;
    e.grano += valor;
    e.vida += valor;
    e.vidaHistorica += valor;
    e.pedido ??= pedidoNuevo(e);
  }

  function siembra(e, tid, i, t, ctx) {
    const p = e.terrenos[tid].parcelas[i];
    Object.assign(p, { viva: true, ini: t, lista: t + tarda(e, tid, i, ctx), gota: 0 });
  }

  function mudaTerreno(e, tid, ctx, muda) {
    const antes = ctx.campos[tid];
    muda();
    ctx.campos[tid] = pasivasTerreno(e.terrenos[tid].parcelas, ctx.fuerza, tid);
    e.terrenos[tid].parcelas.forEach((p, i) => {
      const r = (1 + antes[i].vel) / (1 + ctx.campos[tid][i].vel);
      if (!p.viva || p.lista <= e.t || r === 1) return;
      p.ini = e.t - (e.t - p.ini) * r;
      p.lista = e.t + (p.lista - e.t) * r;
    });
  }

  const avanceDe = (e, p) => (p.lista > p.ini ? Math.min(1, Math.max(0, (e.t - p.ini) / (p.lista - p.ini))) : 1);

  function gotea(e, tid, i, res, ctx) {
    const p = e.terrenos[tid].parcelas[i];
    const parte = avanceDe(e, p);
    const g = goteoDe(p.c);
    if (!p.viva || !g || parte <= p.gota) return;
    suma(e, cosechaParcela(e, tid, i, ctx) * g * (parte - p.gota), res, "campo");
    p.gota = parte;
  }

  function entrega(e, c, res) {
    const p = e.pedido;
    if (!p?.elegido) return;
    p.lleva += cfg.facciones[c].min * (p.elegido === c ? REGLAS.pedidoElegido : 1);
    if (p.lleva < p.meta) return;
    const premio = premioPedido(e);
    e.pedidos++;
    e.pedidosHistoricos++;
    e.sellos++;
    e.pedido = pedidoNuevo(e);
    suma(e, premio, res, "pedidos");
  }

  function corta(e, tid, i, t, res, ctx, aMano = 1) {
    gotea(e, tid, i, res, ctx);
    const p = e.terrenos[tid].parcelas[i];
    const { c } = p;
    const valor = cosechaParcela(e, tid, i, ctx) * (1 - goteoDe(c)) * aMano;
    if (ctx.replanta) siembra(e, tid, i, t, ctx);
    else p.viva = false;
    suma(e, valor, res, "campo");
    entrega(e, c, res);
  }

  function citaVisita(e, t, azar) {
    const { visitaMinimo: min, visitaMaximo: max, visitaPrimera } = REGLAS;
    const espera = e.visitasVencidas ? min + azar() * (max - min) : visitaPrimera;
    e.proximaVisita = t + (espera * MIN) / efecto(e, "farolillos");
  }

  function llegaVisita(e, facciones, azar) {
    const c = facciones[Math.floor(azar() * facciones.length)];
    let tirada = azar();
    let paleta = PALETAS_VISITA.findIndex((p) => (tirada -= p.azar) < 0);
    if (paleta < 0) paleta = 0;
    const especial = azar() < REGLAS.especialAzar;
    e.visita = { c, paleta, especial, golpes: PALETAS_VISITA[paleta].golpes + (especial ? 1 : 0) };
    e.proximaVisita = null;
  }

  function desplaza(e, ms) {
    e.t += ms;
    if (e.proximaVisita !== null) e.proximaVisita += ms;
    for (const tid of terrenosActivos(e)) {
      const ter = e.terrenos[tid];
      ter.libre += ms;
      for (const p of ter.parcelas) {
        p.ini += ms;
        p.lista += ms;
      }
    }
  }

  const resumenVacio = () => ({ ms: 0, grano: 0, topado: false, porOrigen: { fija: 0, campo: 0, molino: 0, visitas: 0, pedidos: 0 } });

  function avanza(e, ahora, { azar = Math.random, visitan = ORDEN_CULTIVOS, rapido = true } = {}) {
    const res = resumenVacio();
    if (ahora < e.t) desplaza(e, ahora - e.t);
    const fin = Math.min(ahora, e.t + topeAusencia(e));
    res.ms = fin - e.t;
    res.topado = fin < ahora;
    const ctx = contexto(e);
    const activos = terrenosActivos(e);

    if (ctx.replanta) {
      for (const tid of activos) {
        const parcelas = e.terrenos[tid].parcelas;
        if (parcelas.some((p) => !p.viva)) {
          mudaTerreno(e, tid, ctx, () => parcelas.forEach((p, i) => p.viva || siembra(e, tid, i, e.t, ctx)));
        }
      }
    }

    const integraContinuo = (desde, hasta) => {
      const dt = hasta - desde;
      if (dt <= 0) return;
      const mins = dt / MIN;
      if (ctx.fijaTotal > 0) suma(e, ctx.fijaTotal * mins, res, "fija");
      if (ctx.molinoMin > 0) suma(e, ctx.molinoMin * mins, res, "molino");
    };

    const umbralRapido = e.t > 2 * HORA ? 2 * MIN : 20 * MIN;
    if (rapido && fin - e.t > umbralRapido && ctx.ritmo < Infinity) {
      const saltoVisita = e.proximaVisita !== null && e.proximaVisita <= fin ? e.proximaVisita : null;
      if (saltoVisita !== null) {
        const facciones = desbloqueados(e.vida).filter((c) => visitan.includes(c));
        if (facciones.length) llegaVisita(e, facciones, azar);
        else e.proximaVisita = null;
      }
      const dt = fin - e.t;
      const mins = dt / MIN;
      integraContinuo(e.t, fin);
      const campoDet = mideCampoDetalle(e, ctx);
      if (campoDet.total > 0) suma(e, campoDet.total * mins, res, "campo");
      if (e.pedido?.elegido) {
        let avancePedido = 0;
        for (const tid of activos) {
          const parcelas = e.terrenos[tid].parcelas;
          const vivas = parcelas.flatMap((p, i) => (p.viva ? [i] : []));
          if (!vivas.length) continue;
          const tiempos = vivas.map((i) => tarda(e, tid, i, ctx));
          const espera = esperaDeCola(tiempos, ctx.ritmo);
          for (let k = 0; k < vivas.length; k++) {
            const c = parcelas[vivas[k]].c;
            const cortes = dt / (tiempos[k] + espera);
            avancePedido += cortes * cfg.facciones[c].min * (e.pedido.elegido === c ? REGLAS.pedidoElegido : 1);
          }
        }
        e.pedido.lleva += avancePedido;
        if (e.pedido.lleva >= e.pedido.meta) {
          const premio = premioPedido(e);
          e.pedidos++;
          e.pedidosHistoricos++;
          e.sellos++;
          e.pedido = pedidoNuevo(e);
          suma(e, premio, res, "pedidos");
        }
      }
      e.t = fin;
      for (const tid of activos) {
        const ter = e.terrenos[tid];
        ter.libre = fin;
        for (let i = 0; i < ter.parcelas.length; i++) {
          if (ter.parcelas[i].viva) siembra(e, tid, i, fin, ctx);
        }
      }
      if (!e.visita && e.proximaVisita === null && visitan.length && e.vida >= REGLAS.visitasDesde) citaVisita(e, fin, azar);
      if (res.topado) desplaza(e, ahora - fin);
      return res;
    }

    let tCursor = e.t;
    for (;;) {
      let bestT = e.proximaVisita === null ? Infinity : Math.max(tCursor, e.proximaVisita);
      let bestTipo = "visita";
      let bestTid = null;
      let bestIdx = -1;

      if (ctx.ritmo < Infinity) {
        for (const tid of activos) {
          const ter = e.terrenos[tid];
          const parcelas = ter.parcelas;
          let i = 0;
          for (let j = 1; j < parcelas.length; j++) if (parcelas[j].lista < parcelas[i].lista) i = j;
          const corte = Math.max(tCursor, parcelas[i].lista, ter.libre);
          if (corte < bestT) {
            bestT = corte;
            bestTipo = "corte";
            bestTid = tid;
            bestIdx = i;
          }
        }
      }

      if (!(bestT <= fin)) break;
      integraContinuo(tCursor, bestT);
      e.t = bestT;
      tCursor = bestT;
      if (bestTipo === "visita") {
        const facciones = desbloqueados(e.vida).filter((c) => visitan.includes(c));
        if (facciones.length) llegaVisita(e, facciones, azar);
        else e.proximaVisita = null;
      } else {
        corta(e, bestTid, bestIdx, bestT, res, ctx);
        e.terrenos[bestTid].libre = bestT + ctx.ritmo;
      }
    }
    integraContinuo(tCursor, fin);
    e.t = fin;
    for (const tid of activos) {
      e.terrenos[tid].parcelas.forEach((_, i) => gotea(e, tid, i, res, ctx));
    }
    if (!e.visita && e.proximaVisita === null && visitan.length && e.vida >= REGLAS.visitasDesde) citaVisita(e, fin, azar);
    if (res.topado) desplaza(e, ahora - fin);
    return res;
  }

  function toca(e, tid, i) {
    const ter = e.terrenos[tid];
    const p = ter?.parcelas[i];
    if (!p) return null;
    const res = resumenVacio();
    const ctx = contexto(e);
    if (ctx.fijaTotal <= 0) {
      suma(e, 1 * ctx.mg * ctx.toque, res, "campo");
      if (!p.viva) mudaTerreno(e, tid, ctx, () => siembra(e, tid, i, e.t, ctx));
      return res;
    }
    if (!p.viva) {
      mudaTerreno(e, tid, ctx, () => siembra(e, tid, i, e.t, ctx));
      return res;
    }
    if (p.lista <= e.t) {
      mudaTerreno(e, tid, ctx, () => corta(e, tid, i, e.t, res, ctx, ctx.toque));
      return res;
    }
    if (cfg.facciones[p.c].min < REGLAS.toqueCorto) {
      p.lista = Math.max(e.t, p.lista - REGLAS.toqueMs * ctx.toque);
      return res;
    }
    const baseToque = Math.max(cfg.facciones.G.gpm * ctx.mg, ctx.fijaTotal);
    const valor = ((baseToque * REGLAS.toqueMs) / MIN) * ctx.toque;
    suma(e, valor, res, "campo");
    return res;
  }

  function costePlanta(e, c, n = e.plantas[c] ?? 0) {
    const f = cfg.facciones[c];
    const cond = condActiva(e);
    return Math.ceil(f.costeBase * (cond?.costeEdificioMult ?? 1) * f.sube ** n * efecto(e, "ahorro"));
  }

  function costeCampo(e, id, n = nivelDe(e, id)) {
    const m = MEJORAS_CAMPO_CC[id];
    if (m.moneda) return m.coste * (n + 1);
    const cond = condActiva(e);
    const encarece = id === "rango" ? cfg.rangoFormaEncarece ** e.formas * (cond?.costeRangoMult ?? 1) : 1;
    const multParc = id === "parcela" ? multAceroCosteTerreno(e) : 1;
    return Math.ceil(m.coste * m.sube ** n * encarece * multParc);
  }

  function costeTerreno(e, tid) {
    return Math.ceil(cfg.terrenos[tid].coste * multAceroCosteTerreno(e));
  }

  function costeParcelaTerreno(e, tid) {
    const tCfg = cfg.terrenos[tid];
    const compradas = e.terrenos[tid].parcelas.length - tCfg.parcelasInicio;
    return Math.ceil(tCfg.costeParcelaBase * tCfg.subeParcela ** compradas * multAceroCosteTerreno(e));
  }

  function asomaCampo(e, id) {
    const m = MEJORAS_CAMPO_CC[id];
    if (nivelDe(e, id) >= m.tope) return false;
    if (nivelDe(e, id) > 0) return true;
    const vidaMin = id === "mezcla" || id === "lindes" ? cfg.facciones.C.desbloqueo : 0;
    if (e.vida < vidaMin) return false;
    if (m.pide && !Object.entries(m.pide).every(([otra, n]) => nivelDe(e, otra) >= n)) return false;
    if (m.moneda === "sellos") return e.pedidos > 0;
    if (m.moneda === "puntos") return e.formas > 0;
    return e.vida >= m.coste * 0.5;
  }

  function asomaPlanta(e, c) {
    return e.vida >= cfg.facciones[c].desbloqueo;
  }

  function asomaPacto(e, id) {
    if (condActiva(e)?.sinPactos) return false;
    if (e.pactos[id]) return false;
    const p = pactos[id];
    return p.facciones.every((c) => (e.plantas[c] ?? 0) >= cfg.pactoPidePlantas);
  }

  function asomaTerreno(e, tid) {
    if (tid === "casa" || e.terrenos[tid]) return false;
    const tCfg = cfg.terrenos[tid];
    if (tCfg.pide && !e.terrenos[tCfg.pide]) return false;
    if (tCfg.pideForma && e.formas < tCfg.pideForma) return false;
    return e.vida >= costeTerreno(e, tid) * 0.4;
  }

  function asomaParcelaTerreno(e, tid) {
    if (tid === "casa" || !e.terrenos[tid]) return false;
    const tCfg = cfg.terrenos[tid];
    return e.terrenos[tid].parcelas.length < tCfg.parcelasMax;
  }

  function opcionesGrano(e) {
    const out = [];
    for (const c of ORDEN_CULTIVOS) {
      if (asomaPlanta(e, c)) out.push({ tipo: "planta", id: `planta_${c}`, c, coste: costePlanta(e, c) });
      const n = e.plantas[c] ?? 0;
      if (n > 0) {
        for (const u of umbralesParaCantidad(cfg, n)) {
          const id = `mej_${c}_${u}`;
          if (!e.mejorasUnicas[id]) {
            out.push({ tipo: "unica", id, faccion: c, umbral: u, coste: costeMejoraUnicaDe(cfg, c, u) });
          }
        }
      }
    }
    for (const id of listaPactos) {
      if (asomaPacto(e, id)) out.push({ tipo: "pacto", id, coste: pactos[id].coste });
    }
    for (const tid of listaTerrenos) {
      if (asomaTerreno(e, tid)) out.push({ tipo: "terreno", id: `terreno_${tid}`, tid, coste: costeTerreno(e, tid) });
      if (asomaParcelaTerreno(e, tid)) out.push({ tipo: "parcela_terreno", id: `parcela_${tid}`, tid, coste: costeParcelaTerreno(e, tid) });
    }
    for (const id of listaCampo) {
      const m = MEJORAS_CAMPO_CC[id];
      if (m.moneda) continue;
      if (asomaCampo(e, id)) out.push({ tipo: "campo", id, coste: costeCampo(e, id) });
    }
    return out;
  }

  function compraOpcion(e, op) {
    if (!op || e.grano < op.coste) return false;
    e.grano -= op.coste;
    if (op.tipo === "planta") {
      e.plantas[op.c] = (e.plantas[op.c] ?? 0) + 1;
      return true;
    }
    if (op.tipo === "unica") {
      e.mejorasUnicas[op.id] = 1;
      e.unicasPorFaccion[op.faccion] = (e.unicasPorFaccion[op.faccion] ?? 0) + 1;
      if (op.umbral >= umbralEscala) {
        e.unicasEscalaPorFaccion[op.faccion] = (e.unicasEscalaPorFaccion[op.faccion] ?? 0) + 1;
      }
      e.totalUnicasCompradas++;
      return true;
    }
    if (op.tipo === "pacto") {
      e.pactos[op.id] = 1;
      return true;
    }
    if (op.tipo === "terreno") {
      e.terrenos[op.tid] = creaTerrenoEstado(op.tid, "G", e.t);
      return true;
    }
    if (op.tipo === "parcela_terreno") {
      e.terrenos[op.tid].parcelas.push(parcelaVacia("G", e.t));
      return true;
    }
    if (op.id === "parcela") {
      e.terrenos.casa.parcelas.push(parcelaVacia(e.mano, e.t));
      return true;
    }
    if (op.id === "rango") {
      e.rango++;
      return true;
    }
    if (op.id === "voidy" && !nivelDe(e, "voidy")) {
      for (const tid of terrenosActivos(e)) e.terrenos[tid].libre = e.t;
    }
    e.mejoras[op.id] = nivelDe(e, op.id) + 1;
    return true;
  }

  function compraOtraMoneda(e, id) {
    const m = MEJORAS_CAMPO_CC[id];
    if (!m?.moneda || !asomaCampo(e, id)) return false;
    const coste = costeCampo(e, id);
    if (e[m.moneda] < coste) return false;
    e[m.moneda] -= coste;
    e.mejoras[id] = nivelDe(e, id) + 1;
    return true;
  }

  function plantaEnTerreno(e, tid, cambios) {
    const res = resumenVacio();
    const ctx = contexto(e);
    const hay = plantables(e);
    const ter = e.terrenos[tid];
    if (!ter) return res;
    mudaTerreno(e, tid, ctx, () => {
      for (const [i, c] of cambios) {
        const p = ter.parcelas[i];
        if (!p || !hay.includes(c) || (p.viva && p.c === c)) continue;
        if (p.viva && p.lista <= e.t) corta(e, tid, i, e.t, res, ctx, ctx.toque);
        p.c = c;
        e.mano = c;
        siembra(e, tid, i, e.t, ctx);
      }
    });
    return res;
  }

  function eligePedido(e, c) {
    if (!e.pedido?.lados.includes(c) || e.pedido.elegido) return false;
    e.pedido.elegido = c;
    return true;
  }

  function golpeaVisita(e) {
    if (!e.visita) return null;
    const res = { ...resumenVacio(), vencida: false };
    if (--e.visita.golpes > 0) return res;
    const premio = premioVisita(e);
    e.visitasVencidas++;
    e.visitasHistoricas++;
    e.visita = null;
    res.vencida = true;
    suma(e, premio, res, "visitas");
    return res;
  }

  function ponForma(e, tid, i) {
    const ter = e.terrenos[tid];
    const p = ter?.parcelas[i];
    if (e.rango < RANGO_MAXIMO || !p) return false;
    const todosConPolo = terrenosActivos(e).every((t) => e.terrenos[t].parcelas.every((x) => x.polo));
    if (p.polo && !todosConPolo) return false;
    const cond = condActiva(e);
    e.rango = efecto(e, "recuerdo");
    e.grano = 0;
    e.formas++;
    e.puntos += 1 + (cond?.puntosFormaExtra ?? 0);
    p.polo = true;
    return true;
  }

  function clona(e) {
    const terrenos = {};
    for (const tid of terrenosActivos(e)) {
      terrenos[tid] = {
        libre: e.terrenos[tid].libre,
        parcelas: e.terrenos[tid].parcelas.map((p) => ({ ...p })),
      };
    }
    return {
      ...e,
      mejoras: { ...e.mejoras },
      plantas: { ...e.plantas },
      mejorasUnicas: { ...e.mejorasUnicas },
      unicasPorFaccion: { ...e.unicasPorFaccion },
      unicasEscalaPorFaccion: { ...e.unicasEscalaPorFaccion },
      pactos: { ...e.pactos },
      logros: { ...e.logros },
      mejorasAcero: { ...e.mejorasAcero },
      terrenos,
    };
  }

  function evaluaTerreno(e, tid, listaCultivos, ctxBase) {
    const parcelas = e.terrenos[tid].parcelas.map((p, i) => ({ ...p, c: listaCultivos[i], viva: true }));
    const campo = pasivasTerreno(parcelas, ctxBase.fuerza, tid);
    const fakeE = { ...e, terrenos: { ...e.terrenos, [tid]: { ...e.terrenos[tid], parcelas } } };
    const fakeCtx = { ...ctxBase, campos: { ...ctxBase.campos, [tid]: campo } };
    return mideTerreno(fakeE, tid, fakeCtx).total;
  }

  function optimizaTerreno(e, tid, modo) {
    if (modo === "notocar") return null;
    const ter = e.terrenos[tid];
    if (!ter) return null;
    const hay = plantables(e);
    const N = ter.parcelas.length;
    if (hay.length === 1) return Array.from({ length: N }, (_, i) => [i, hay[0]]);

    const ctxBase = contexto(e);
    if (ctxBase.ritmo === Infinity) {
      let bestC = hay[0], bestScore = -1;
      for (const c of hay) {
        const s = ctxBase.porFaccion[c] * (cfg.facciones[c].x / cfg.facciones[c].min);
        if (s > bestScore) { bestScore = s; bestC = c; }
      }
      return Array.from({ length: N }, (_, i) => [i, bestC]);
    }

    if (modo === "mono") {
      let bestC = hay[0], bestV = -1;
      for (const c of hay) {
        const v = evaluaTerreno(e, tid, new Array(N).fill(c), ctxBase);
        if (v > bestV) { bestV = v; bestC = c; }
      }
      return Array.from({ length: N }, (_, i) => [i, bestC]);
    }

    const tCfg = cfg.terrenos[tid];
    const destKeys = tCfg.destaca ? Object.keys(tCfg.destaca) : [];
    const rateOf = (c) => {
      const mD = tCfg.destaca?.[c] ?? 1;
      return ctxBase.porFaccion[c] * (cfg.facciones[c].x / cfg.facciones[c].min) * mD;
    };
    const orden = [...hay].sort((a, b) => rateOf(b) - rateOf(a));
    const top = orden.slice(0, Math.min(3, orden.length));
    for (const df of destKeys) {
      if (hay.includes(df) && !top.includes(df)) top.push(df);
    }

    let mejor = new Array(N).fill(orden[0]);
    let bestV = evaluaTerreno(e, tid, mejor, ctxBase);

    const candidatas = [];
    for (const c of top) candidatas.push(new Array(N).fill(c));
    candidatas.push(ter.parcelas.map((p) => (hay.includes(p.c) ? p.c : orden[0])));

    const apoyos = ["G", "N", "M", "R", "O", "C", "S", "L", "I"].filter((c) => hay.includes(c));
    for (const a of top.slice(0, 2)) {
      for (const b of apoyos.slice(0, 6)) {
        if (a === b) continue;
        candidatas.push(Array.from({ length: N }, (_, i) => ((POSICIONES[i][0] + POSICIONES[i][1]) % 2 === 0 ? a : b)));
      }
    }

    if (tCfg.topologia === "toro" && hay.includes("S") && hay.length >= 3) {
      const pool = ["G", "N", "M", "R", ...orden].filter((c, k, arr) => c !== "S" && hay.includes(c) && arr.indexOf(c) === k);
      candidatas.push(
        Array.from({ length: N }, (_, i) => {
          const [x, y] = POSICIONES[i];
          return (x + y) % 2 === 0 ? "S" : pool[(x + 2 * y) % Math.min(4, pool.length)];
        })
      );
    }

    if (tCfg.topologia === "orbe" && hay.includes("C")) {
      for (const b of ["R", "G", "N", "M", ...orden].filter((c) => c !== "C" && hay.includes(c)).slice(0, 4)) {
        candidatas.push(Array.from({ length: N }, (_, i) => (POSICIONES[i][0] % 2 === 0 ? "C" : b)));
        candidatas.push(Array.from({ length: N }, (_, i) => (POSICIONES[i][0] === 0 ? b : "C")));
      }
    }

    if (tCfg.topologia === "deimos" && hay.includes("I")) {
      candidatas.push(new Array(N).fill("I"));
      if (hay.includes("G")) {
        candidatas.push(Array.from({ length: N }, (_, i) => (POSICIONES[i][0] === 0 && POSICIONES[i][1] === 0 ? "G" : "I")));
      }
    }

    if (tCfg.topologia === "hollvania") {
      const plaza = esPlazaDe(N);
      const carries = destKeys.filter((c) => hay.includes(c));
      const cA = carries[0] ?? orden[0];
      const cB = carries[1] ?? carries[0] ?? orden[0];
      const bordePool = ["G", "R", "M", "N"].filter((c) => hay.includes(c) && c !== cA);
      const bordeEsq = hay.includes("M") ? "M" : bordePool[0] ?? orden[1] ?? cA;
      const bordeFila = hay.includes("R") ? "R" : bordePool[0] ?? orden[1] ?? cA;
      const bordeLado = hay.includes("G") ? "G" : bordePool[0] ?? orden[1] ?? cA;
      candidatas.push(
        Array.from({ length: N }, (_, i) => {
          const [x, y] = POSICIONES[i];
          if (plaza[i]) return (x + y) % 2 === 0 ? cA : cB;
          if ((x === 0 || x === 3) && (y === 0 || y === 3)) return bordeEsq;
          if (y === 1 || y === 2) return bordeFila;
          return bordeLado;
        })
      );
    }

    for (const cand of candidatas) {
      const v = evaluaTerreno(e, tid, cand, ctxBase);
      if (v > bestV) {
        bestV = v;
        mejor = cand;
      }
    }

    const cur = [...mejor];
    let curV = bestV;
    for (let ronda = 0; ronda < 2; ronda++) {
      let cambio = false;
      for (let i = 0; i < N; i++) {
        const orig = cur[i];
        let bestC = orig;
        for (const c of hay) {
          if (c === orig) continue;
          cur[i] = c;
          const v = evaluaTerreno(e, tid, cur, ctxBase);
          if (v > curV * 1.001) {
            curV = v;
            bestC = c;
            cambio = true;
          }
        }
        cur[i] = bestC;
      }
      if (!cambio) break;
    }

    return cur.map((c, i) => [i, c]);
  }

  return {
    cfg,
    pactos,
    MEJORAS_CAMPO_CC,
    listaTerrenos,
    listaMejorasAcero,
    terrenosActivos,
    todosTerrenosAbiertos,
    nivelDe,
    nivelAcero,
    efecto,
    desbloqueados,
    plantables,
    totalEdificios,
    totalParcelas,
    multGlobal,
    multLogros,
    multMejorasFaccion,
    multPactosFaccion,
    gpmUnaPlanta,
    prodFaccion,
    prodFijaDetalle,
    mideProduccion,
    partidaNueva,
    avanza,
    toca,
    costePlanta,
    costeCampo,
    costeTerreno,
    costeParcelaTerreno,
    costeMejoraAcero,
    compraMejoraAcero,
    metaVidaAcero,
    esenciaAlReiniciar,
    reiniciaAcero,
    compruebaLogros,
    asomaCampo,
    asomaPlanta,
    asomaPacto,
    asomaTerreno,
    asomaParcelaTerreno,
    opcionesGrano,
    compraOpcion,
    compraOtraMoneda,
    plantaEnTerreno,
    eligePedido,
    golpeaVisita,
    ponForma,
    clona,
    optimizaTerreno,
  };
}

const ORDEN_FORMA_PUNTOS_CC = [
  "recuerdo", "vecindad", "alianza", "ahorro", "polaridad", "manos", "aspas", "regalos",
  "recuerdo", "alianza", "ahorro", "polaridad", "aspas", "regalos",
  "recuerdo", "alianza", "aspas",
];

const ORDEN_MEJORAS_ACERO = [
  "forja", "velocidad_acero", "suelo", "atajo", "temple", "cosecha_acero",
];

export function simulaV4({
  config,
  perfilNombre = "normal",
  estrategia = "normal",
  campoModo = "optimo",
  dias = 180,
  semilla = 101,
  capturarTimeline = false,
} = {}) {
  const M = creaMotorV4(config);
  const perfil = PERFILES[perfilNombre];
  const azar = creaAzar(semilla);
  const e = M.partidaNueva(0);
  const sesiones = iteraSesiones(perfil, dias);

  const metricas = {
    primeraCompra: null,
    desbloqueos: { G: 0 },
    pactosDesbloqueados: {},
    pactosComprados: {},
    terrenosComprados: { casa: 0 },
    terrenosPrimeraVez: { casa: 0 },
    mejorasUnicasCompradas: {},
    novedadesTiempos: [0],
    formas: [],
    formasPrimeraVuelta: [],
    aceroVueltas: [],
    logrosTiempos: {},
    comprasPorDia: new Array(dias).fill(0),
    granoPorOrigen: { fija: 0, campo: 0, molino: 0, visitas: 0, pedidos: 0 },
    pctFacciones: {},
    snapshots: {},
    camposPreAcero: null,
    timeline: [],
    hayNaN: false,
    maxNumero: 0,
  };

  let ultimoPlantables = 1;

  const vigilaNumeros = () => {
    const vals = [e.grano, e.vida, e.vidaHistorica];
    for (const v of vals) {
      if (!Number.isFinite(v) || Number.isNaN(v)) metricas.hayNaN = true;
      else if (v > metricas.maxNumero) metricas.maxNumero = v;
    }
  };

  const anotaTimeline = (t, evento) => {
    if (capturarTimeline) metricas.timeline.push({ t, dia: Number((t / DIA).toFixed(2)), evento });
  };

  const registraNovedades = (t) => {
    for (const c of M.desbloqueados(e.vida)) {
      if (metricas.desbloqueos[c] === undefined) {
        metricas.desbloqueos[c] = t;
        metricas.novedadesTiempos.push(t);
        anotaTimeline(t, `Desbloqueo facción ${c} (${config.facciones[c].id})`);
      }
    }
    for (const id of Object.keys(M.pactos)) {
      if (metricas.pactosDesbloqueados[id] === undefined && M.asomaPacto(e, id)) {
        metricas.pactosDesbloqueados[id] = t;
      }
    }
    const nuevosLogros = M.compruebaLogros(e);
    for (const lid of nuevosLogros) {
      metricas.logrosTiempos[lid] = t;
      metricas.novedadesTiempos.push(t);
      const lCfg = config.logros.find((x) => x.id === lid);
      anotaTimeline(t, `Logro: ${lCfg?.nombre ?? lid}`);
    }
  };

  const acumulaOrigen = (res) => {
    if (!res?.porOrigen) return;
    for (const k of Object.keys(res.porOrigen)) {
      metricas.granoPorOrigen[k] += res.porOrigen[k];
    }
  };

  const recolocaTerreno = (tid) => {
    if (campoModo === "notocar") return;
    const cambios = M.optimizaTerreno(e, tid, campoModo);
    if (cambios) {
      const res = M.plantaEnTerreno(e, tid, cambios);
      acumulaOrigen(res);
    }
  };

  const recolocaTodos = () => {
    if (campoModo === "notocar") return;
    for (const tid of M.terrenosActivos(e)) recolocaTerreno(tid);
  };

  const evalDeltaOpcion = (op, prodActual, baseProd) => {
    const tocaTerreno = op.id === "parcela" || op.tipo === "parcela_terreno" || op.tipo === "terreno";
    const cambiaCampo = tocaTerreno || op.id === "lindes" || op.id === "riego" || op.id === "voidy";
    const copia = tocaTerreno
      ? M.clona(e)
      : {
          ...e,
          mejoras: op.tipo === "campo" ? { ...e.mejoras } : e.mejoras,
          plantas: op.tipo === "planta" ? { ...e.plantas } : e.plantas,
          mejorasUnicas: op.tipo === "unica" ? { ...e.mejorasUnicas } : e.mejorasUnicas,
          unicasPorFaccion: op.tipo === "unica" ? { ...e.unicasPorFaccion } : e.unicasPorFaccion,
          unicasEscalaPorFaccion: op.tipo === "unica" ? { ...e.unicasEscalaPorFaccion } : e.unicasEscalaPorFaccion,
          pactos: op.tipo === "pacto" ? { ...e.pactos } : e.pactos,
        };
    copia.grano = Math.max(copia.grano, op.coste);
    M.compraOpcion(copia, op);
    if (op.id === "parcela") {
      const ps = copia.terrenos.casa.parcelas;
      ps[ps.length - 1].viva = true;
      ps[ps.length - 1].c = ps[0].c;
    } else if (op.tipo === "parcela_terreno") {
      const ps = copia.terrenos[op.tid].parcelas;
      ps[ps.length - 1].viva = true;
      ps[ps.length - 1].c = ps[0].c;
    } else if (op.tipo === "terreno") {
      const tCfg = config.terrenos[op.tid];
      const hay = M.plantables(copia);
      const destKeys = tCfg.destaca ? Object.keys(tCfg.destaca) : [];
      const bestC = destKeys.find((c) => hay.includes(c)) ?? hay[hay.length - 1];
      for (const p of copia.terrenos[op.tid].parcelas) {
        p.c = bestC;
        p.viva = true;
      }
    }

    const nuevaProd = M.mideProduccion(copia, cambiaCampo ? null : prodActual.campos).total;
    let delta = nuevaProd - baseProd;
    if (op.tipo === "terreno") delta = Math.max(delta * 2.0, baseProd * 0.20);
    if (op.id === "farolillos") delta = baseProd * 0.015;
    if (op.tipo === "planta") {
      const nNuevo = (e.plantas[op.c] ?? 0) + 1;
      if (esUmbralMejora(config, nNuevo)) {
        const idM = `mej_${op.c}_${nNuevo}`;
        if (!e.mejorasUnicas[idM]) {
          delta += M.prodFaccion(copia, op.c) * 0.5;
        }
      }
    }
    return delta;
  };

  const eligeCompra = () => {
    const ops = M.opcionesGrano(e);
    if (!ops.length) return null;

    if (estrategia === "barata" || estrategia === "barato") {
      let best = ops[0];
      for (const op of ops) if (op.coste < best.coste) best = op;
      return e.grano >= best.coste ? best : null;
    }

    const opRes = ops.find((o) => o.id === "resiembra");
    if (opRes) return e.grano >= opRes.coste ? opRes : null;
    if ((e.plantas.G ?? 0) === 0) {
      const opG = ops.find((o) => o.id === "planta_G");
      if (opG) return e.grano >= opG.coste ? opG : null;
    }
    const opV = ops.find((o) => o.id === "voidy" && M.nivelDe(e, "voidy") === 0);
    if (opV) return e.grano >= opV.coste ? opV : null;

    const prodActual = M.mideProduccion(e);
    const baseProd = Math.max(1e-6, prodActual.total);

    if (estrategia === "normal") {
      // Estrategia normal (jugador humano equilibrado):
      // Compra terrenos/unicas/pactos/parcelas si se pagan pronto; entre lo asequible o alcanzable en <=20 min elige mejor payback.
      const candidatas = [];
      for (const op of ops) {
        if (op.id === "toque") continue;
        if (op.id === "arrastre" || op.id === "mezcla" || op.id === "silo") {
          if (e.grano >= op.coste && op.coste <= baseProd * 2) return op;
          continue;
        }
        const espera = Math.max(0, op.coste - e.grano) / baseProd;
        const maxEsperaBase = op.tipo === "terreno" ? 90 : op.tipo === "unica" || op.tipo === "pacto" ? 30 : 12;
        const maxEspera = e.t < HORA ? Math.min(maxEsperaBase, 3) : maxEsperaBase;
        if (espera > maxEspera) continue;
        const delta = evalDeltaOpcion(op, prodActual, baseProd);
        if (delta <= 1e-9) continue;
        const amort = op.coste / delta;
        const peso = op.tipo === "terreno" ? 0.5 : op.tipo === "unica" || op.tipo === "pacto" ? 0.7 : 1;
        candidatas.push({ op, espera, amort, score: (espera + amort) * peso });
      }
      if (!candidatas.length) {
        const pag = ops.filter((o) => e.grano >= o.coste);
        if (!pag.length) return null;
        pag.sort((a, b) => a.coste - b.coste);
        return pag[0];
      }
      candidatas.sort((a, b) => a.score - b.score);
      const top = candidatas[0];
      if (e.grano >= top.op.coste) return top.op;
      const pagables = candidatas.filter((x) => e.grano >= x.op.coste && x.op.coste <= top.op.coste * 0.25);
      if (pagables.length) return pagables[0].op;
      return null;
    }

    // Estrategia renta (optimiza espera + amortizacion, compra gangas mientras ahorra)
    const evaluadas = [];
    for (const op of ops) {
      if (op.id === "arrastre" || op.id === "mezcla" || op.id === "silo" || op.id === "toque") continue;
      const delta = evalDeltaOpcion(op, prodActual, baseProd);
      if (delta <= 1e-9) continue;
      const espera = Math.max(0, op.coste - e.grano) / baseProd;
      const amort = op.coste / delta;
      evaluadas.push({ op, espera, amort, score: espera + amort });
    }
    if (!evaluadas.length) return null;
    evaluadas.sort((a, b) => a.score - b.score);
    const mejor = evaluadas[0];
    if (e.grano >= mejor.op.coste) return mejor.op;
    const pagables = evaluadas.filter(
      (x) => e.grano >= x.op.coste && (x.amort < mejor.espera * 0.8 || x.op.coste <= mejor.op.coste * 0.03)
    );
    if (pagables.length) {
      pagables.sort((a, b) => a.amort - b.amort);
      return pagables[0].op;
    }
    return null;
  };

  const gastaOtrasMonedas = () => {
    while (e.sellos > 0) {
      const ids = ["ofrenda", "trato", "campana"].filter((id) => M.asomaCampo(e, id) && e.sellos >= M.costeCampo(e, id));
      if (!ids.length) break;
      ids.sort((a, b) => M.costeCampo(e, a) - M.costeCampo(e, b));
      if (!M.compraOtraMoneda(e, ids[0])) break;
    }
    while (e.puntos > 0) {
      let ok = false;
      for (const id of ORDEN_FORMA_PUNTOS_CC) {
        if (M.asomaCampo(e, id) && e.puntos >= M.costeCampo(e, id)) {
          if (M.compraOtraMoneda(e, id)) {
            ok = true;
            break;
          }
        }
      }
      if (!ok) break;
    }
  };

  const gastaEsenciaAcero = () => {
    for (let k = 0; k < 30; k++) {
      const disp = ORDEN_MEJORAS_ACERO.filter(
        (id) => M.nivelAcero(e, id) < config.acero.mejoras[id].tope && e.esencia >= M.costeMejoraAcero(e, id)
      );
      if (!disp.length) break;
      // Prioriza forja si es asequible, si no la mas barata
      const forjaDisp = disp.includes("forja") && M.nivelAcero(e, "forja") <= e.vueltasAcero + 1;
      const elegido = forjaDisp
        ? "forja"
        : disp.sort((a, b) => M.costeMejoraAcero(e, a) - M.costeMejoraAcero(e, b))[0];
      if (!M.compraMejoraAcero(e, elegido)) break;
      metricas.novedadesTiempos.push(e.t);
      anotaTimeline(e.t, `Mejora de Acero: ${config.acero.mejoras[elegido].nombre} nv.${M.nivelAcero(e, elegido)}`);
    }
  };

  const intentaForma = () => {
    if (e.rango < RANGO_MAXIMO) return false;
    const activos = M.terrenosActivos(e);
    const libres = [];
    for (const tid of activos) {
      e.terrenos[tid].parcelas.forEach((p, i) => {
        if (!p.polo) libres.push([tid, i]);
      });
    }
    if (!libres.length) return false;
    let best = libres[0];
    let bestVal = -1;
    const baseProd = M.mideProduccion(e);
    for (const [tid, i] of libres) {
      const copia = M.clona(e);
      copia.terrenos[tid].parcelas[i].polo = true;
      const v = M.mideProduccion(copia, baseProd.campos).total;
      if (v > bestVal) {
        bestVal = v;
        best = [tid, i];
      }
    }
    return M.ponForma(e, best[0], best[1]);
  };

  const intentaAcero = () => {
    const ganancia = M.esenciaAlReiniciar(e);
    if (ganancia <= 0) return false;
    if (!metricas.camposPreAcero) {
      metricas.camposPreAcero = {};
      for (const tid of M.terrenosActivos(e)) {
        metricas.camposPreAcero[tid] = e.terrenos[tid].parcelas.map((p) => p.c);
      }
    }
    const conds = config.acero.condiciones;
    const nextCond = conds[e.vueltasAcero % conds.length];
    const vueltaAntes = e.vueltasAcero;
    const ganado = M.reiniciaAcero(e, nextCond.id);
    if (!ganado) return false;
    metricas.aceroVueltas.push({
      vuelta: e.vueltasAcero,
      t: e.t,
      esenciaGanada: ganado,
      condicionElegida: nextCond.id,
      condicionNombre: nextCond.nombre,
    });
    metricas.novedadesTiempos.push(e.t);
    anotaTimeline(
      e.t,
      `Camino de Acero #${e.vueltasAcero} (+${ganado} Esencia, nueva condición: ${nextCond.nombre})`
    );
    ultimoPlantables = 1;
    gastaEsenciaAcero();
    registraNovedades(e.t);
    if (vueltaAntes === 0) {
      // Tras 1er Acero registramos la fecha
    }
    return true;
  };

  const pctDias = [14, 30, 60, 120, 180];
  let pctIdx = 0;
  const snapDias = [14, 30, 45, 60, 120, 180];
  let snapIdx = 0;

  const guardaSnaps = (t) => {
    vigilaNumeros();
    while (pctIdx < pctDias.length && t >= pctDias[pctIdx] * DIA) {
      const d = pctDias[pctIdx];
      const prod = M.mideProduccion(e);
      const sumaFija = prod.fija || 1;
      const sumaTot = Object.values(prod.totalPorFaccion).reduce((a, b) => a + b, 0) || 1;
      metricas.pctFacciones[d] = {
        plantas: { ...e.plantas },
        fija: Object.fromEntries(ORDEN_CULTIVOS.map((c) => [c, prod.fijaPorFaccion[c] / sumaFija])),
        total: Object.fromEntries(ORDEN_CULTIVOS.map((c) => [c, prod.totalPorFaccion[c] / sumaTot])),
        prodTotal: prod.total,
        prodFija: prod.fija,
        prodCampo: prod.campo,
        vueltasAcero: e.vueltasAcero,
        terrenos: Object.fromEntries(M.terrenosActivos(e).map((tid) => [tid, e.terrenos[tid].parcelas.map((p) => p.c)])),
      };
      pctIdx++;
    }
    while (snapIdx < snapDias.length && t >= snapDias[snapIdx] * DIA) {
      const d = snapDias[snapIdx];
      const prod = M.mideProduccion(e);
      metricas.snapshots[d] = {
        vida: e.vida,
        vidaHistorica: e.vidaHistorica,
        grano: e.grano,
        formas: e.formas,
        rango: e.rango,
        vueltasAcero: e.vueltasAcero,
        esencia: e.esencia,
        logros: Object.keys(e.logros).length,
        prodTotal: prod.total,
        prodFija: prod.fija,
        prodCampo: prod.campo,
        prodMolino: prod.molino,
      };
      snapIdx++;
    }
  };

  const avanzaYRegistra = (hasta, rapido = true) => {
    if (hasta <= e.t) return;
    const res = M.avanza(e, hasta, { azar, visitan: ORDEN_CULTIVOS, rapido });
    acumulaOrigen(res);
    registraNovedades(e.t);
  };

  for (const { ini, fin } of sesiones) {
    avanzaYRegistra(ini);
    guardaSnaps(e.t);

    while (e.t < fin) {
      const enArranque = !M.nivelDe(e, "voidy") || M.prodFijaDetalle(e).total <= 0;
      const paso = enArranque ? 1000 : e.t < HORA ? 15000 : e.t < 2 * DIA ? 60000 : 300000;
      const sig = Math.min(fin, e.t + paso);
      avanzaYRegistra(sig);

      if (!M.nivelDe(e, "voidy") || M.prodFijaDetalle(e).total <= 0) {
        const parcelas = e.terrenos.casa.parcelas;
        for (let i = 0; i < parcelas.length; i++) {
          const p = parcelas[i];
          if (M.prodFijaDetalle(e).total <= 0 || !p.viva || p.lista <= e.t) {
            const res = M.toca(e, "casa", i);
            acumulaOrigen(res);
            if (M.prodFijaDetalle(e).total <= 0) break;
          }
        }
        registraNovedades(e.t);
      }

      if (e.visita) {
        while (e.visita) {
          const r = M.golpeaVisita(e);
          acumulaOrigen(r);
        }
        registraNovedades(e.t);
      }

      if (e.pedido && !e.pedido.elegido) {
        const counts = {};
        for (const tid of M.terrenosActivos(e)) {
          for (const p of e.terrenos[tid].parcelas) counts[p.c] = (counts[p.c] ?? 0) + 1;
        }
        const [a, b] = e.pedido.lados;
        M.eligePedido(e, (counts[a] ?? 0) >= (counts[b] ?? 0) ? a : b);
      }

      gastaOtrasMonedas();
      if (e.esencia > 0) gastaEsenciaAcero();

      let recolocaAll = false;
      const terrenosARecolocar = new Set();
      for (let k = 0; k < 80; k++) {
        const op = eligeCompra();
        if (!op) break;
        const antesPlantas = op.tipo === "planta" ? e.plantas[op.c] ?? 0 : 0;
        if (!M.compraOpcion(e, op)) break;
        if (metricas.primeraCompra === null) metricas.primeraCompra = e.t;
        const diaIdx = Math.min(dias - 1, Math.floor(e.t / DIA));
        metricas.comprasPorDia[diaIdx]++;
        if (op.tipo === "planta") {
          if (antesPlantas === 0) recolocaAll = true;
        } else if (op.tipo === "unica") {
          const primeraVez = metricas.mejorasUnicasCompradas[op.id] === undefined;
          if (primeraVez) metricas.mejorasUnicasCompradas[op.id] = e.t;
          metricas.novedadesTiempos.push(e.t);
          if (primeraVez && op.umbral >= 100 && e.vueltasAcero === 0) {
            anotaTimeline(e.t, `Mejora única ${op.faccion} (${op.umbral} edif.)`);
          }
          recolocaAll = true;
        } else if (op.tipo === "pacto") {
          if (metricas.pactosComprados[op.id] === undefined) {
            metricas.pactosComprados[op.id] = e.t;
            anotaTimeline(e.t, `Pacto ${op.id}`);
          }
          metricas.novedadesTiempos.push(e.t);
          recolocaAll = true;
        } else if (op.tipo === "terreno") {
          metricas.terrenosComprados[op.tid] = e.t;
          if (metricas.terrenosPrimeraVez[op.tid] === undefined) {
            metricas.terrenosPrimeraVez[op.tid] = e.t;
            anotaTimeline(e.t, `Terreno abierto: ${config.terrenos[op.tid].nombre}`);
          }
          metricas.novedadesTiempos.push(e.t);
          terrenosARecolocar.add(op.tid);
        } else if (op.tipo === "parcela_terreno") {
          terrenosARecolocar.add(op.tid);
        } else if (op.id === "parcela") {
          terrenosARecolocar.add("casa");
        } else if (op.id === "lindes" || op.id === "voidy") {
          recolocaAll = true;
        }
      }

      const numPlantables = M.plantables(e).length;
      if (recolocaAll || numPlantables > ultimoPlantables) {
        recolocaTodos();
        ultimoPlantables = numPlantables;
      } else if (terrenosARecolocar.size) {
        for (const tid of terrenosARecolocar) recolocaTerreno(tid);
      }

      if (e.rango >= RANGO_MAXIMO && e.formas < 30) {
        if (intentaForma()) {
          metricas.formas.push(e.t);
          if (e.vueltasAcero === 0) {
            metricas.formasPrimeraVuelta.push(e.t);
            if (metricas.formasPrimeraVuelta.length <= 5 || metricas.formasPrimeraVuelta.length % 5 === 0) {
              anotaTimeline(e.t, `Forma #${metricas.formasPrimeraVuelta.length}`);
            }
          }
          metricas.novedadesTiempos.push(e.t);
          gastaOtrasMonedas();
          recolocaTodos();
        }
      }

      registraNovedades(e.t);

      if (M.todosTerrenosAbiertos(e) && M.esenciaAlReiniciar(e) > 0) {
        intentaAcero();
      }

      guardaSnaps(e.t);
    }
  }

  avanzaYRegistra(dias * DIA);
  guardaSnaps(dias * DIA);

  // Hueco maximo sin novedades hasta dia 120
  const limite120 = Math.min(dias, 120) * DIA;
  const nov120 = metricas.novedadesTiempos.filter((t) => t <= limite120).sort((a, b) => a - b);
  nov120.push(limite120);
  let huecoMax120 = 0;
  for (let i = 1; i < nov120.length; i++) huecoMax120 = Math.max(huecoMax120, nov120[i] - nov120[i - 1]);
  metricas.huecoMax120 = huecoMax120;

  return { e, metricas, M };
}
