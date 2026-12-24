import { RIVEN_BASE_STATS, WEAPON_TYPE_IDX, canBeNegative, RIVEN_SPLICED_BASE_STATS } from "../../config.js";

// kuva per cycle flat from the tenth; a locked stat (Update 44) doubles it
const COSTE_CICLO = [900, 1000, 1200, 1400, 1700, 2000, 2350, 2750, 3150, 3500];

export function costeCiclo(ciclosHechos, bloqueado = false) {
    const i = Math.min(Math.max(0, Math.floor(Number(ciclosHechos) || 0)), COSTE_CICLO.length - 1);
    return COSTE_CICLO[i] * (bloqueado ? 2 : 1);
}

export function kuvaEsperada(p, ciclosHechos, bloqueado = false) {
    if (!(p > 0)) return Infinity;
    let n = Math.max(0, Math.floor(Number(ciclosHechos) || 0));
    let total = 0, sigue = 1;
    while (n < COSTE_CICLO.length - 1 && p < 1) {
        total += sigue * costeCiclo(n, bloqueado);
        sigue *= 1 - p;
        n++;
    }
    return Math.round(total + sigue * costeCiclo(n, bloqueado) / p);
}

export function tipoDeArma(tipo) {
    return WEAPON_TYPE_IDX[tipo] ?? 0;
}

export function poolDeStats(typeIdx) {
    return Object.keys(RIVEN_BASE_STATS).filter((k) => RIVEN_BASE_STATS[k][typeIdx] && !(k in RIVEN_SPLICED_BASE_STATS));
}

const ALIAS = {
    "crit chance": "Critical Chance", "crit damage": "Critical Damage",
    "base damage / melee damage": "Damage", "base damage": "Damage", "melee damage": "Damage",
    "weapon recoil": "Recoil", "projectile flight speed": "Projectile Speed",
    "critical chance on slide attack": "Slide Attack Critical Chance",
    "chance to gain extra combo count": "Chance not to gain Combo",
    "chance to gain combo count": "Chance not to gain Combo",
    "additional combo count": "Chance not to gain Combo",
    "channeling efficiency": "Heavy Attack Efficiency", "channeling damage": "Initial Combo",
    "melee damage on heavy attack": "Heavy Attack Damage",
    "magazine reloaded/s when holstered": "Magazine Reload when Holstered",
    "weakpoint damage": "Weak Point Damage",
    "weakpoint critical chance": "Weak Point Critical Chance",
    "magazine reload while holstered": "Magazine Reload when Holstered",
    "heavy attack windup speed": "Heavy Attack Wind Up Speed",
    "slam damage": "Slam Attack Damage",
};
const CLAVES = Object.fromEntries(Object.keys(RIVEN_BASE_STATS).map((k) => [k.toLowerCase(), k]));

export function claveStat(nombre, typeIdx) {
    const l = String(nombre || "").trim().toLowerCase().replace(/\s+/g, " ");
    if (["fire rate / attack speed", "fire rate", "attack speed"].includes(l)) {
        return typeIdx === 3 ? "Attack Speed" : "Fire Rate";
    }
    if (ALIAS[l]) return ALIAS[l];
    const faccion = l.match(/^damage (?:vs\.?|to) (grineer|corpus|infested|orokin|techrot|scaldra)$/);
    if (faccion) return `Damage to ${faccion[1][0].toUpperCase()}${faccion[1].slice(1)}`;
    return CLAVES[l.replace(/ damage$/, "")] || CLAVES[l] || null;
}

function* combinaciones(lista, n, desde = 0, elegidos = []) {
    if (elegidos.length === n) {
        yield elegidos;
        return;
    }
    for (let i = desde; i <= lista.length - (n - elegidos.length); i++) {
        yield* combinaciones(lista, n, i + 1, [...elegidos, lista[i]]);
    }
}

// unlocked: 2 or 3 positives, with or without negative, 25% each
const CONFIGS = [[2, false], [2, true], [3, false], [3, true]];

const BUENOS_QUE_CUENTAN = 4;
const BUENOS_OBJETIVO = 2;
const EMPATE = 0.05;
const MARGEN = 1e-6;
const CICLO_TOPE = COSTE_CICLO.length - 1;

const claveEstado = (pos, neg, buenos) => `${pos}${neg}${buenos}`;
const estadoNegativo = (hayNegativo, inofensivo) => (!hayNegativo ? 0 : inofensivo ? 1 : 2);

function repartoDeCiclo({ pool, buscados, negOk, typeIdx, fusionado, fusionCuenta }, [nPos, conNeg], bloqueado) {
    const libres = pool.filter((s) => s !== bloqueado);
    const buenos = new Set(buscados);
    const elegibles = new Set(libres.filter((s) => canBeNegative(s, typeIdx)));
    const inofensivos = new Set(negOk.filter((s) => elegibles.has(s)));
    const cuantos = (lista, conjunto) => lista.filter((s) => conjunto.has(s)).length;
    const fijos = (fusionado ? 1 : 0) + (bloqueado ? 1 : 0);
    const aciertosFijos = (fusionCuenta ? 1 : 0) + (bloqueado ? 1 : 0);
    const reparto = {};
    const suma = (clave, p) => { if (p > 0) reparto[clave] = (reparto[clave] ?? 0) + p; };
    let casos = 0;
    for (const c of combinaciones(libres, nPos - fijos)) {
        casos++;
        const aciertos = aciertosFijos + cuantos(c, buenos);
        if (!conNeg) {
            suma(claveEstado(nPos, 0, aciertos), 1);
            continue;
        }
        const ok = (inofensivos.size - cuantos(c, inofensivos)) / (elegibles.size - cuantos(c, elegibles));
        suma(claveEstado(nPos, 1, aciertos), ok);
        suma(claveEstado(nPos, 2, aciertos), 1 - ok);
    }
    for (const k of Object.keys(reparto)) reparto[k] /= casos;
    return reparto;
}

const repartosHechos = new Map();

function repartosDelArma(arma) {
    const id = JSON.stringify([arma.typeIdx, arma.buscados, arma.negOk, arma.fusionado, arma.fusionCuenta]);
    if (!repartosHechos.has(id)) {
        if (repartosHechos.size > 50) repartosHechos.clear();
        const ejemplo = arma.buscados.find((s) => canBeNegative(s, arma.typeIdx)) ?? arma.buscados[0];
        const libre = {};
        const bloqueado = {};
        for (const config of CONFIGS) {
            for (const [k, p] of Object.entries(repartoDeCiclo(arma, config, null))) libre[k] = (libre[k] ?? 0) + p / CONFIGS.length;
            bloqueado[config.join()] = repartoDeCiclo(arma, config, ejemplo);
        }
        repartosHechos.set(id, { libre, bloqueado, costes: new Map() });
    }
    return repartosHechos.get(id);
}

function costesPorEstado(acciones, cumple, ciclosHechos) {
    const estados = [2, 3].flatMap((p) => [0, 1, 2].flatMap((neg) => [0, 1, 2, 3].map((b) => claveEstado(p, neg, b))));
    const minimo = (o) => Math.min(...Object.values(o));
    let valor = Object.fromEntries(estados.map((e) => [e, cumple(e) ? 0 : 1e9]));
    const mejora = (e, reparto, destino, referencia) => Object.entries(reparto)
        .filter(([t]) => referencia[t] < referencia[e] - MARGEN)
        .reduce((a, [t, p]) => ({ q: a.q + p, s: a.s + p * destino[t] }), { q: 0, s: 0 });
    const paso = (e, calcula) => Object.fromEntries(Object.entries(acciones(e)).map(([a, reparto]) => [a, calcula(a, reparto)]));

    let costes = {};
    for (let cambia = true; cambia;) {
        cambia = false;
        for (const e of estados) {
            costes[e] = paso(e, (a, reparto) => {
                const { q, s } = mejora(e, reparto, valor, valor);
                return q > 0 ? (costeCiclo(CICLO_TOPE, a === "bloqueo") + s) / q : Infinity;
            });
            const v = minimo(costes[e]);
            if (v < valor[e] - MARGEN) {
                valor[e] = v;
                cambia = true;
            }
        }
    }
    const referencia = valor;
    for (let n = CICLO_TOPE - 1; n >= ciclosHechos; n--) {
        const siguientes = costes, destino = valor;
        costes = Object.fromEntries(estados.map((e) => [e, paso(e, (a, reparto) => {
            const { q, s } = mejora(e, reparto, destino, referencia);
            return q > 0 ? costeCiclo(n, a === "bloqueo") + s + (1 - q) * siguientes[e][a] : Infinity;
        })]));
        valor = Object.fromEntries(estados.map((e) => [e, cumple(e) ? 0 : minimo(costes[e])]));
    }
    return costes;
}

function opcionesDeCiclo(arma, k, estado, ciclosHechos) {
    const { libre, bloqueado, costes } = repartosDelArma(arma);
    const n = Math.min(CICLO_TOPE, Math.max(0, Math.floor(Number(ciclosHechos) || 0)));
    const cumple = (e) => Number(e[2]) >= k && e[1] !== "2";
    const acciones = (e) => {
        const conBloqueo = Number(e[2]) - (arma.fusionCuenta ? 1 : 0) > 0;
        return { sinBloqueo: libre, ...(conBloqueo && { bloqueo: bloqueado[[e[0], e[1] !== "0"].join()] }) };
    };
    const id = `${k}|${n}`;
    if (!costes.has(id)) costes.set(id, costesPorEstado(acciones, cumple, n));
    const kuva = costes.get(id)[estado];
    return Object.fromEntries(Object.entries(acciones(estado)).map(([accion, reparto]) => [accion, {
        kuva: kuva[accion],
        p: Object.entries(reparto).reduce((s, [e, p]) => s + (cumple(e) ? p : 0), 0),
    }]));
}

const mejorKuva = (opciones) => Math.min(...Object.values(opciones).map((o) => o.kuva));

function objetivoDeCiclo({ typeIdx, buscados, negOk, k = BUENOS_OBJETIVO, pesos, fusionado = null }) {
    const pool = poolDeStats(typeIdx);
    const tabla = tablaDePesos(pesos, typeIdx);
    const enPool = (lista) => [...new Set((lista || []).map((b) => claveStat(b, typeIdx)))].filter((b) => pool.includes(b));
    const busc = enPool(buscados).sort((a, b) => (tabla[b] ?? 0) - (tabla[a] ?? 0)).slice(0, BUENOS_QUE_CUENTAN);
    const ok = enPool(negOk).filter((b) => !busc.includes(b));
    const fusionCuenta = !!fusionado && busc.length > 0 && fusionDeseada(fusionado, tabla, busc, typeIdx);
    const buenos = fusionCuenta ? [...busc, fusionado] : busc;
    return { arma: { pool, typeIdx, buscados: busc, negOk: ok, fusionado, fusionCuenta }, buenos, tabla, meta: Math.min(k, buenos.length) };
}

export function consejoDeCiclo({ stats, typeIdx, buscados, negOk, k, ciclosHechos = 0, pesos = null }) {
    const leidos = (stats || []).map((s) => ({ ...s, clave: claveStat(s.name, typeIdx) }));
    const fusion = leidos.filter((s) => s.clave in RIVEN_SPLICED_BASE_STATS);
    const fusionado = fusion[0]?.clave ?? null;
    const { arma, buenos, tabla, meta } = objetivoDeCiclo({ typeIdx, buscados, negOk, k, pesos, fusionado });
    const positivos = leidos.filter((s) => s.isPositive);
    const negativos = leidos.filter((s) => !s.isPositive);
    const sinConsejo = (motivo) => ({ accion: null, motivo, buenos, fusionado });
    if (arma.buscados.length === 0) return sinConsejo("sinDatosArma");
    if (fusion.length > 1) return sinConsejo("dosCombinados");
    if (leidos.some((s) => !s.clave || (s.clave === fusionado ? !s.isPositive : !arma.pool.includes(s.clave)))
        || positivos.length < 2 || positivos.length > 3 || negativos.length > 1) return sinConsejo("statsIncompletos");

    const config = { pos: positivos.length, neg: negativos.length === 1 };
    const negInofensivo = config.neg && arma.negOk.includes(negativos[0].clave);
    const aciertos = positivos.filter((s) => buenos.includes(s.clave)).length;
    const cumple = aciertos >= meta && (!config.neg || negInofensivo);
    const estado = claveEstado(config.pos, estadoNegativo(config.neg, negInofensivo), aciertos);
    const comun = { config, arma, meta, buenos, aciertos, cumple, fusionado, siguiente: null };

    if (cumple) {
        const hayOtro = aciertos === meta && meta < 3 && buenos.length > meta;
        const siguiente = hayOtro ? mejorKuva(opcionesDeCiclo(arma, meta + 1, estado, ciclosHechos)) : null;
        return { ...comun, accion: "quedatelo", motivo: "cumple", stat: null, opciones: null, siguiente };
    }

    const opciones = opcionesDeCiclo(arma, meta, estado, ciclosHechos);
    const { sinBloqueo, bloqueo } = opciones;
    const valor = (s) => (tabla[s.clave] ?? 1) * (0.9 + 0.2 * parseFloat(s.calidad ?? 50) / 100);
    const candidatos = positivos.filter((s) => arma.buscados.includes(s.clave)).sort((a, b) => valor(b) - valor(a));
    const stat = candidatos[0]?.clave ?? null;
    const empate = !!bloqueo && Math.abs(sinBloqueo.kuva - bloqueo.kuva) < EMPATE * Math.max(sinBloqueo.kuva, bloqueo.kuva);
    if (bloqueo && !empate && bloqueo.kuva < sinBloqueo.kuva) {
        return { ...comun, accion: "bloquea", motivo: aciertos >= meta ? "negativo" : "faltaUno", stat, opciones };
    }
    const motivo = empate ? "casiIgual" : !bloqueo ? (aciertos ? "soloCombinado" : "nada") : config.pos === 2 ? "dosPositivos" : "noCompensa";
    return { ...comun, accion: "cicla", motivo, stat, opciones };
}

export const RECETAS_COMBINAR = [
    { a: "Toxin", b: "Heat", resultado: "Gas" },
    { a: "Toxin", b: "Electric", resultado: "Corrosive" },
    { a: "Toxin", b: "Cold", resultado: "Viral" },
    { a: "Heat", b: "Electric", resultado: "Radiation" },
    { a: "Heat", b: "Cold", resultado: "Blast" },
    { a: "Electric", b: "Cold", resultado: "Magnetic" },
    { a: "Damage to Corpus", b: "Damage to Grineer", resultado: "Damage to Orokin" },
    { a: "Damage to Corpus", b: "Damage to Infested", resultado: "Damage to Techrot" },
    { a: "Damage to Infested", b: "Damage to Grineer", resultado: "Damage to Scaldra" },
    { a: "Damage", b: "Zoom", resultado: "Weak Point Damage" },
    { a: "Damage", b: "Multishot", resultado: "Weak Point Damage" },
    { a: "Critical Chance", b: "Zoom", resultado: "Weak Point Critical Chance" },
    { a: "Critical Chance", b: "Multishot", resultado: "Weak Point Critical Chance" },
    { a: "Magazine Capacity", b: "Reload Speed", resultado: "Ammo Efficiency" },
    { a: "Recoil", b: "Ammo Maximum", resultado: "Ammo Efficiency" },
    { a: "Ammo Maximum", b: "Reload Speed", resultado: "Magazine Reload when Holstered" },
    { a: "Ammo Maximum", b: "Magazine Capacity", resultado: "Magazine Reload when Holstered" },
    { a: "Damage", b: "Status Chance", resultado: "Status Damage" },
    { a: "Heavy Attack Efficiency", b: "Chance not to gain Combo", resultado: "Heavy Attack Damage" },
    { a: "Heavy Attack Efficiency", b: "Combo Duration", resultado: "Heavy Attack Wind Up Speed" },
    { a: "Attack Speed", b: "Range", resultado: "Parry Angle" },
    { a: "Damage", b: "Attack Speed", resultado: "Slam Attack Damage" },
];

export function recetasDelTipo(typeIdx) {
    const pool = poolDeStats(typeIdx);
    return RECETAS_COMBINAR.filter((r) => pool.includes(r.a) && pool.includes(r.b)
        && RIVEN_SPLICED_BASE_STATS[r.resultado][typeIdx] > 0);
}

export function indiceDeResultado(resultado) {
    return RECETAS_COMBINAR.findIndex((r) => r.resultado === resultado);
}

export function recetasPorResultado(recetas) {
    return [...new Set(recetas.map((r) => r.resultado))].map((resultado) => ({ resultado, recetas: recetas.filter((r) => r.resultado === resultado) }));
}

export function combinacionesDe(stats, typeIdx) {
    const claves = new Set((stats || []).map((s) => claveStat(s.name, typeIdx)));
    if ([...claves].some((c) => c in RIVEN_SPLICED_BASE_STATS)) return [];
    return recetasDelTipo(typeIdx).filter((r) => claves.has(r.a) && claves.has(r.b));
}

export function esFusionado(nombre, typeIdx) {
    const c = claveStat(nombre, typeIdx);
    return !!c && c in RIVEN_SPLICED_BASE_STATS;
}

export function pesoFusionado(nombre, tabla, typeIdx = 0) {
    const clave = claveStat(nombre, typeIdx);
    if (!clave || !(clave in RIVEN_SPLICED_BASE_STATS) || !tabla || typeof tabla !== "object") return null;
    const pesos = {};
    for (const [k, v] of Object.entries(tabla)) {
        const c = claveStat(String(k).replace(/_/g, " "), typeIdx);
        const p = parseFloat(v);
        if (c && !(c in pesos) && Number.isFinite(p)) pesos[c] = p;
    }
    const medias = recetasDelTipo(typeIdx)
        .filter((r) => r.resultado === clave && r.a in pesos && r.b in pesos)
        .map((r) => (pesos[r.a] + pesos[r.b]) / 2);
    if (medias.length) return Math.max(...medias);
    return clave in pesos ? pesos[clave] : null;
}

export const UMBRAL_COMBINAR = 0.15;

function tablaDePesos(pesos, typeIdx) {
    const tabla = {};
    if (!pesos || typeof pesos !== "object") return tabla;
    for (const [k, v] of Object.entries(pesos)) {
        const c = claveStat(String(k).replace(/_/g, " "), typeIdx);
        const p = parseFloat(v);
        if (c && !(c in tabla) && Number.isFinite(p)) tabla[c] = p;
    }
    return tabla;
}

function fusionDeseada(resultado, tabla, busc, typeIdx) {
    const conPeso = busc.map((c) => tabla[c]).filter(Number.isFinite);
    if (!conPeso.length) {
        return recetasDelTipo(typeIdx).some((r) => r.resultado === resultado && busc.includes(r.a) && busc.includes(r.b));
    }
    const peso = pesoFusionado(resultado, tabla, typeIdx) ?? 0;
    return peso > 0 && peso >= Math.min(...conPeso);
}

function probCombinar({ pool, typeIdx, recetas, configs = CONFIGS, bloqueado = null }) {
    const libres = pool.filter((s) => s !== bloqueado);
    const elegibles = libres.filter((s) => canBeNegative(s, typeIdx));
    const sale = (tiene) => recetas.some((r) => tiene(r.a) && tiene(r.b));
    let total = 0;
    for (const [nPos, conNeg] of configs) {
        let suma = 0, casos = 0;
        for (const c of combinaciones(libres, nPos - (bloqueado ? 1 : 0))) {
            casos++;
            const tiene = (s) => s === bloqueado || c.includes(s);
            if (sale(tiene)) suma += 1;
            else if (conNeg) {
                const cand = elegibles.filter((s) => !c.includes(s));
                suma += cand.filter((x) => sale((s) => s === x || tiene(s))).length / cand.length;
            }
        }
        total += casos ? suma / casos : 0;
    }
    return total / configs.length;
}

function planConBloqueo({ pool, typeIdx, recetas, config, bloquea, ciclosHechos }) {
    const p = probCombinar({ pool, typeIdx, recetas, configs: [[config.pos, config.neg]], bloqueado: bloquea });
    const huecos = config.pos - 1 + (config.neg ? 1 : 0);
    const faltas = recetas.map((r) => [r.a, r.b].filter((s) => s !== bloquea)).filter((f) => f.length <= huecos);
    const faltan = faltas.filter((f) => !faltas.some((g) => g.length < f.length && g.every((s) => f.includes(s))));
    return { bloquea, faltan, p, kuva: kuvaEsperada(p, ciclosHechos, true) };
}

const masBarato = (planes) => planes.reduce((a, b) => (b.kuva < a.kuva ? b : a));

export function posiblesFusiones(stats, typeIdx) {
    const leidos = (stats || []).map((s) => claveStat(s.name, typeIdx));
    if (leidos.some((c) => c in RIVEN_SPLICED_BASE_STATS)) return [];
    return recetasDelTipo(typeIdx)
        .map((r) => ({ receta: r, indice: RECETAS_COMBINAR.indexOf(r), faltan: [r.a, r.b].filter((c) => !leidos.includes(c)) }))
        .filter((x) => x.faltan.length < 2)
        .sort((x, y) => x.faltan.length - y.faltan.length);
}

export function planDeResultado({ stats, typeIdx, resultado, ciclosHechos = 0 }) {
    const pool = poolDeStats(typeIdx);
    const recetas = recetasDelTipo(typeIdx).filter((r) => r.resultado === resultado);
    const leidos = (stats || []).map((s) => ({ clave: claveStat(s.name, typeIdx), negativo: !s.isPositive }));
    const fusion = leidos.find((s) => s.clave in RIVEN_SPLICED_BASE_STATS);
    if (fusion) return { estado: "fusionado", fusionado: fusion.clave };
    if (combinacionesDe(stats, typeIdx).some((r) => r.resultado === resultado)) return { estado: "lista" };
    const p = probCombinar({ pool, typeIdx, recetas });
    const sinBloqueo = { estado: "faltan", p, kuva: kuvaEsperada(p, ciclosHechos), bloquea: null, faltan: recetas.map((r) => [r.a, r.b]) };
    const config = { pos: leidos.filter((s) => !s.negativo).length, neg: leidos.some((s) => s.negativo) };
    if (leidos.some((s) => !s.clave || !pool.includes(s.clave)) || config.pos < 2 || config.pos > 3) return sinBloqueo;
    const conBloqueo = leidos.filter((s) => !s.negativo && recetas.some((r) => r.a === s.clave || r.b === s.clave))
        .map((s) => ({ estado: "falta", ...planConBloqueo({ pool, typeIdx, recetas, config, bloquea: s.clave, ciclosHechos }) }));
    return masBarato([sinBloqueo, ...conBloqueo]);
}

export function planesDeFusion({ stats, typeIdx, pesos, buscados, negOk, k, ciclosHechos = 0 }) {
    const actual = consejoDeCiclo({ stats, typeIdx, buscados, negOk, k, ciclosHechos, pesos });
    if (!actual.accion || actual.fusionado || actual.cumple) return [];
    const { config, arma: { pool, buscados: busc, negOk: ok } } = actual;
    const tabla = tablaDePesos(pesos, typeIdx);
    const leidos = stats.map((s) => ({ clave: claveStat(s.name, typeIdx), negativo: !s.isPositive }));
    const sinCombinar = mejorKuva(actual.opciones);
    const listas = combinacionesDe(stats, typeIdx);
    const planes = [];
    for (const { resultado, recetas } of recetasPorResultado(recetasDelTipo(typeIdx))) {
        if (!fusionDeseada(resultado, tabla, busc, typeIdx)) continue;
        const { arma, meta } = objetivoDeCiclo({ typeIdx, buscados, negOk, k, pesos, fusionado: resultado });
        const anade = (receta, fuentes) => {
            const quedan = fuentes ? [] : leidos.filter((s) => s.clave !== receta.a && s.clave !== receta.b);
            const buenos = quedan.filter((s) => !s.negativo && busc.includes(s.clave));
            const negInofensivo = quedan.some((s) => s.negativo && ok.includes(s.clave));
            const cumple = !fuentes && 1 + buenos.length >= meta && (!config.neg || negInofensivo);
            let despues = { p: 1, kuva: 0, bloquea: null };
            if (!cumple) {
                const estado = claveEstado(config.pos, estadoNegativo(config.neg, negInofensivo), 1 + buenos.length);
                const { sinBloqueo, bloqueo } = opcionesDeCiclo(arma, meta, estado, ciclosHechos + (fuentes ? Math.round(1 / fuentes.p) : 0));
                despues = bloqueo?.kuva < sinBloqueo.kuva ? { ...bloqueo, bloquea: buenos[0].clave } : { ...sinBloqueo, bloquea: null };
            }
            const total = (fuentes?.kuva ?? 0) + despues.kuva;
            planes.push({ resultado, receta, recetas: receta ? [receta] : recetas, fuentes, cumple, despues, total, sinCombinar, compensa: total < sinCombinar });
        };
        const yaListas = listas.filter((r) => r.resultado === resultado);
        if (yaListas.length) {
            for (const r of yaListas) anade(r, null);
            continue;
        }
        const fuentes = leidos.filter((s) => !s.negativo && recetas.some((r) => r.a === s.clave || r.b === s.clave))
            .map((s) => planConBloqueo({ pool, typeIdx, recetas, config, bloquea: s.clave, ciclosHechos })).filter((f) => f.p > 0);
        if (fuentes.length) anade(null, masBarato(fuentes));
    }
    return planes.sort((a, b) => a.total - b.total);
}

export function evaluarCombinaciones({ stats, typeIdx, pesos, buscados = [], negOk = [] }) {
    const tabla = tablaDePesos(pesos, typeIdx);
    if (Object.keys(tabla).length === 0) return [];
    const recetas = combinacionesDe(stats, typeIdx);
    if (!recetas.length) return [];
    const leidos = (stats || []).map((s) => ({ clave: claveStat(s.name, typeIdx), negativo: !s.isPositive }));
    const enRiven = new Set(leidos.map((s) => s.clave));
    const peso = (c) => tabla[c] ?? 0;
    const buscSet = new Set((buscados || []).map((x) => claveStat(x, typeIdx)).filter(Boolean));
    const okSet = new Set((negOk || []).map((x) => claveStat(x, typeIdx)).filter(Boolean));
    const dano = (c) => (okSet.has(c) ? 0 : peso(c));
    const media = (xs) => xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0;
    const libres = poolDeStats(typeIdx).filter((c) => !enRiven.has(c));
    const resultados = [];
    for (const r of recetas) {
        const sa = leidos.find((s) => s.clave === r.a);
        const sb = leidos.find((s) => s.clave === r.b);
        const antes = (sa.negativo ? -dano(sa.clave) : peso(sa.clave)) + (sb.negativo ? -dano(sb.clave) : peso(sb.clave));
        const combinado = pesoFusionado(r.resultado, tabla, typeIdx) ?? 0;
        let quitaNegativo = null, probPeor = 0, probBuscado = 0, despues = 0;
        if (sa.negativo || sb.negativo) {
            const neg = sa.negativo ? sa : sb;
            const cand = libres.filter((c) => canBeNegative(c, typeIdx));
            despues = combinado - media(cand.map(dano));
            probPeor = cand.length ? cand.filter((c) => dano(c) > dano(neg.clave)).length / cand.length : 0;
            quitaNegativo = neg.clave;
        } else {
            despues = combinado + media(libres.map(peso));
            probBuscado = libres.length ? libres.filter((c) => buscSet.has(c)).length / libres.length : 0;
        }
        resultados.push({ receta: r, quitaNegativo, antes, despues, delta: despues - antes, probPeor, probBuscado });
    }
    return resultados.sort((a, b) => b.delta - a.delta);
}
