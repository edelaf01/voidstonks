export function creaEconomia(N, calidadCampo) {
  const { orden } = N;
  const indice = Object.fromEntries(orden.map((c, i) => [c, i]));
  const base = N.edificios.base;
  const terrenos = Object.keys(N.terrenos);
  const cero = () => Object.fromEntries(orden.map((c) => [c, 0]));
  const apoyo = N.manos.edificio;

  const pares = N.pactos.pares.map((par) => par.map((c) => indice[c]));
  const porNivel = [1, ...N.niveles.pide].map((_, i) => N.niveles.mult ** i);
  const porMano = [0];
  N.manos.mult.reduce((mano, x) => (porMano.push(mano * x), mano * x), N.manos.porOtro);
  const p = new Float64Array(orden.length);
  const unidades = new Float64Array(orden.length);

  const nueva = () => ({
    grano: 0,
    vida: 0,
    historico: 0,
    n: cero(),
    nivel: cero(),
    maximos: cero(),
    manos: 0,
    cuadrilla: {},
    pacto: {},
    abonos: 0,
    rango: 0,
    formas: 0,
    terrenos: { casa: N.campo.parcelas },
    esencia: 0,
    esenciaLibre: 0,
    acero: {},
    vueltas: 0,
    logros: {},
    casillas: 0,
    fisuras: 0,
    invasiones: 0,
    pedidos: 0,
  });

  const cuenta = (e) => orden.reduce((s, c) => s + e.n[c], 0);

  const calcula = (e) => {
    const jefas = e.n[N.cuadrillas.edificio] * N.cuadrillas.porUnidad;
    let cuadrillas = 1;
    let vecinos = 0;
    for (let i = 0; i < orden.length; i++) {
      const c = orden[i];
      unidades[i] = e.n[c];
      vecinos += e.n[c];
      p[i] = base[c].porMinuto * porNivel[e.nivel[c]];
      if (!e.cuadrilla[c]) continue;
      p[i] *= 1 + jefas / i;
      cuadrillas *= N.cuadrillas.mult;
    }
    p[indice[N.cuadrillas.edificio]] *= cuadrillas;
    p[indice[apoyo]] += porMano[e.manos] * (vecinos - e.n[apoyo]);
    for (let i = 0; i < pares.length; i++) {
      const [menor, mayor] = pares[i];
      for (let grado = e.pacto[i] ?? 0; grado > 0; grado--) {
        p[menor] *= 1 + N.pactos.alMenor * unidades[mayor];
        p[mayor] *= 1 + N.pactos.alMayor * unidades[menor];
      }
    }
    for (let i = 0; i < orden.length; i++) p[i] *= unidades[i];
  };

  const campo = (e, modo) => {
    const aprendidos = Math.max(1, orden.filter((c) => e.maximos[c] > 0 || e.n[c] > 0).length);
    const abiertos = Object.keys(e.terrenos);
    const total = abiertos.reduce((s, t) => s + e.terrenos[t], 0);
    const polo = 1 + (N.forma.polo * Math.min(e.formas, total)) / total;
    return abiertos.reduce((s, t) => s + N.terrenos[t].parte * (e.terrenos[t] / N.campo.tope) * calidadCampo(t, e.terrenos[t], aprendidos, modo, N.campo.peso), 0) * polo;
  };

  const luz = (e) => 1 + N.luz.porLogro * Object.keys(e.logros).length + N.luz.porCasilla * e.casillas;

  const general = (e) => {
    const acero = N.acero.mejoras.reduce((m, x) => (x.mult && e.acero[x.id] ? m * x.mult : m), 1 + N.acero.porNivel * e.esencia);
    return (1 + N.rango.suma * e.rango + N.forma.suma * e.formas) * (1 + N.abonos.suma) ** e.abonos * luz(e) * acero;
  };

  const porEdificio = (e) => {
    calcula(e);
    return Object.fromEntries(orden.map((c, i) => [c, p[i]]));
  };
  const suma = (e) => {
    calcula(e);
    let s = 0;
    for (let i = 0; i < orden.length; i++) s += p[i];
    return s;
  };
  const produccion = (e, modo) => suma(e) * general(e) * (1 + campo(e, modo));

  const opciones = (e) => {
    const ops = [];
    const pon = (o) => ops.push(o);
    for (const c of orden) {
      const b = base[c];
      if (c !== orden[0] && !e.n[c] && e.vida < b.coste * N.edificios.asoma) break;
      pon({ id: c, tipo: "edificio", c, coste: b.coste * N.edificios.sube ** e.n[c], pon: () => e.n[c]++, quita: () => e.n[c]-- });
      const s = e.nivel[c];
      if (e.n[c] >= (N.niveles.pide[s] ?? Infinity)) pon({ id: `nivel_${c}_${s}`, tipo: "unica", coste: b.coste * N.niveles.precio[s], pon: () => e.nivel[c]++, quita: () => e.nivel[c]-- });
      if (c !== N.cuadrillas.edificio && !e.cuadrilla[c] && e.n[c] >= N.cuadrillas.pide) pon({ id: `cuadrilla_${c}`, tipo: "unica", coste: b.coste * N.cuadrillas.precio, pon: () => (e.cuadrilla[c] = 1), quita: () => delete e.cuadrilla[c] });
    }
    if (e.n[apoyo] >= (N.manos.pide[e.manos] ?? Infinity)) pon({ id: `manos_${e.manos}`, tipo: "unica", coste: N.manos.precio[e.manos], pon: () => e.manos++, quita: () => e.manos-- });
    N.pactos.pares.forEach(([a, b], i) => {
      const grado = e.pacto[i] ?? 0;
      if (Math.min(e.n[a], e.n[b]) < (N.pactos.pide[grado] ?? Infinity)) return;
      pon({ id: `pacto_${a}${b}_${grado}`, tipo: "unica", coste: (base[a].coste * N.pactos.pesoMenor + base[b].coste) * N.pactos.precio[grado], pon: () => (e.pacto[i] = grado + 1), quita: () => (e.pacto[i] = grado) });
    });
    const abono = N.abonos.precio * N.abonos.sube ** e.abonos;
    if (e.abonos < N.abonos.tope && e.vida >= abono * N.abonos.asoma) pon({ id: `abono_${e.abonos}`, tipo: "unica", coste: abono, pon: () => e.abonos++, quita: () => e.abonos-- });
    pon({ id: "rango", tipo: "rango", coste: N.rango.coste * N.rango.sube ** e.rango * N.rango.encareceForma ** e.formas, pon: () => e.rango++, quita: () => e.rango-- });
    for (const t of terrenos) {
      const b = N.terrenos[t];
      const hay = e.terrenos[t];
      if (hay) {
        if (hay < N.campo.tope) pon({ id: `parcela_${t}`, tipo: "parcela", coste: b.parcela * b.sube ** (hay - N.campo.parcelas), pon: () => e.terrenos[t]++, quita: () => e.terrenos[t]-- });
      } else if (e.formas >= (b.formas ?? 0) && (!b.antes || e.terrenos[b.antes])) {
        pon({ id: `terreno_${t}`, tipo: "terreno", coste: b.coste, pon: () => (e.terrenos[t] = N.campo.parcelas), quita: () => delete e.terrenos[t] });
      }
    }
    return ops;
  };

  const compra = (e, o) => {
    e.grano -= o.coste;
    o.pon();
    if (o.c) e.maximos[o.c] = Math.max(e.maximos[o.c], e.n[o.c]);
    if (e.rango < N.rango.tope) return false;
    e.rango = 0;
    e.formas++;
    return true;
  };

  const esenciaTotal = (e) => Math.floor((e.historico / N.acero.divide) ** (1 / N.acero.raiz) + 1e-9);

  const reinicia = (e) => {
    const gana = esenciaTotal(e) - e.esencia;
    e.esencia += gana;
    e.esenciaLibre += gana;
    e.vueltas++;
    for (const x of N.acero.mejoras) {
      if (e.acero[x.id] || e.esenciaLibre < x.coste) continue;
      e.esenciaLibre -= x.coste;
      e.acero[x.id] = 1;
    }
    const mias = N.acero.mejoras.filter((x) => e.acero[x.id]);
    const guarda = mias.reduce((s, x) => s + (x.guarda ?? 0), 0);
    const nivel = cero();
    for (const c of [...orden].sort((a, b) => e.nivel[b] - e.nivel[a]).slice(0, guarda)) nivel[c] = Math.min(N.acero.nivelesGuardados, e.nivel[c]);
    const n = Object.assign(cero(), ...mias.map((x) => x.regala ?? {}));
    Object.assign(e, { grano: 0, vida: 0, n, nivel, manos: 0, cuadrilla: {}, pacto: {}, abonos: 0, rango: 0, formas: 0, terrenos: { casa: N.campo.parcelas } });
    return gana;
  };

  const medidas = {
    edificios: (e) => cuenta(e),
    edificio: (e, de) => e.maximos[de],
    terreno: (e, de) => (e.terrenos[de] ? 1 : 0),
    pactos: (e) => Object.values(e.pacto).reduce((s, x) => s + x, 0),
    formas: (e) => e.formas,
    fisuras: (e) => e.fisuras,
    invasiones: (e) => e.invasiones,
    vueltas: (e) => e.vueltas,
  };

  const miraLogros = (e) => {
    let nuevos = 0;
    N.logros.forEach(({ mide, de, meta }, i) => {
      if (e.logros[i] || medidas[mide](e, de) < meta) return;
      e.logros[i] = 1;
      nuevos++;
    });
    return nuevos;
  };

  return { nueva, cuenta, porEdificio, campo, luz, general, suma, produccion, opciones, compra, esenciaTotal, reinicia, miraLogros };
}
