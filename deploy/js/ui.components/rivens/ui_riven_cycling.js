import { RIVEN_STATS, TEXTS, canBeNegative } from "../../config.js";
import { escapeHTML } from "../../utils/escape_html.js";
import { fmtNumero } from "../../utils/formato.js";
import { plantilla } from "../../utils/inventory/reward_labels.js";
import { opcionesDeCartas } from "../../utils/rivens/riven_objetivo_fusion.js";
import { calidadStatEnArma } from "../../utils/rivens/riven_tasacion_visual.js";
import { statsSinDatoPropio } from "../../utils/rivens/riven_weights.js";
import {
    claveStat, costesDelRiven, poolDeStats, costeCiclo, tipoDeArma,
    recetasDelTipo, combinacionesDe, evaluarCombinaciones, planesDeFusion,
    RECETAS_COMBINAR, posiblesFusiones, planDeResultado, esFusionado, recetasPorResultado, indiceDeResultado
} from "../../utils/rivens/riven_cycling.js";

// same NEG OK list as the scanner HUD, or the card and the cycling target disagree
export const NEG_INOFENSIVOS = ["Zoom", "Recoil", "Impact Damage", "Puncture Damage",
    "Ammo Maximum", "Magazine Capacity", "Reload Speed", "Projectile Speed", "Slash Damage",
    "Finisher Damage", "Heavy Attack Efficiency"];

// unknown cycles count as already cycled: most are past the tenth where price is fixed
const CICLOS_SI_NO_SE_SABE = 9;

const NEGATIVOS_DANINOS = ["ruinosa"];

const tx = (isEs, es, en) => (isEs ? es : en);
const textos = (isEs) => TEXTS[isEs ? "es" : "en"].rivenBloqueo;
const parrafo = (texto, clase = "riven-ciclo-nota") => (texto ? `<p class="${clase}">${escapeHTML(texto)}</p>` : "");
const plegable = (titulo, html) => (html ? `<details class="riven-ciclo-mas"><summary>${escapeHTML(titulo)}</summary>${html}</details>` : "");

function nombreStat(clave, typeIdx, isEs) {
    const e = RIVEN_STATS.find((s) => claveStat(s.name_en, typeIdx) === clave);
    return e ? (isEs ? e.name_es : e.label_en || e.name_en) : clave;
}

function lista(claves, typeIdx, isEs) {
    return claves.map((c) => nombreStat(c, typeIdx, isEs)).join(", ");
}

const sumaDe = (claves, typeIdx, isEs) => claves.map((c) => nombreStat(c, typeIdx, isEs)).join(" + ");
const unaDe = (grupos, typeIdx, isEs) => grupos.map((g) => (grupos.length > 1 && g.length > 1 ? `(${sumaDe(g, typeIdx, isEs)})` : sumaDe(g, typeIdx, isEs))).join(` ${textos(isEs).o} `);
const viasHtml = (recetas, typeIdx, isEs) => recetas.map((r) => `<span class="riven-ciclo-via">${escapeHTML(sumaDe([r.a, r.b], typeIdx, isEs))}</span>`).join(` ${escapeHTML(textos(isEs).o)} `);

const textoFalta = (falta, isEs) => tx(isEs, `falta ${falta}`, `needs ${falta}`);

export function textoKuva(kuva, isEs) {
    if (!Number.isFinite(kuva)) return tx(isEs, "imposible", "impossible");
    const numero = (n) => fmtNumero(Math.round(n), { useGrouping: "always" }, isEs ? "es" : "en");
    return kuva >= 10000 ? `~${numero(kuva / 1000)}k` : `~${numero(kuva)}`;
}

export function textoCiclos(p, isEs) {
    if (!(p > 0)) return tx(isEs, "nunca sale", "never happens");
    const n = Math.max(1, Math.round(1 / p));
    return tx(isEs, `~${n} ${n === 1 ? "ciclo" : "ciclos"}`, `~${n} ${n === 1 ? "reroll" : "rerolls"}`);
}

function envolverCombinar(filas, isEs, intro) {
    if (!filas) return "";
    return `
      <div class="riven-ciclo-combinar">
        <div class="riven-ciclo-intro">${escapeHTML(intro)}</div>
        ${filas}
      </div>`;
}

function combinarHtml(recetas, typeIdx, isEs, intro) {
    if (!recetas.length) return "";
    const grupos = recetasPorResultado(recetas);
    const filas = grupos.map((g) => `
        <div class="riven-ciclo-receta">
          <strong>${escapeHTML(nombreStat(g.resultado, typeIdx, isEs))}</strong> = ${viasHtml(g.recetas, typeIdx, isEs)}
        </div>`).join("");
    const nota = grupos.some((g) => g.recetas.length > 1) ? parrafo(textos(isEs).variasCombinaciones) : "";
    return envolverCombinar(filas + nota, isEs, intro);
}

function combinarEvaluadoHtml(evaluaciones, typeIdx, isEs) {
    if (!evaluaciones.length) return "";
    const filas = evaluaciones.map((e) => {
        let riesgo;
        if (e.quitaNegativo) {
            const pct = Math.round(e.probPeor * 100);
            const n = nombreStat(e.quitaNegativo, typeIdx, isEs);
            riesgo = tx(isEs, `quita el -${n}; ${pct}% de sacar un negativo peor`, `removes the -${n}; ${pct}% chance of a worse negative`);
        } else {
            const pct = Math.round(e.probBuscado * 100);
            riesgo = tx(isEs, `${pct}% de que el stat nuevo sea uno buscado`, `${pct}% chance the new stat is a wanted one`);
        }
        const r = escapeHTML(nombreStat(e.receta.resultado, typeIdx, isEs));
        return `<div class="riven-ciclo-receta"><strong>${r}</strong> = ${viasHtml([e.receta], typeIdx, isEs)}<small>${escapeHTML(riesgo)}</small></div>`;
    }).join("");
    return envolverCombinar(filas, isEs, textos(isEs).combinadosPosibles);
}

function planesHtml(planes, typeIdx, isEs) {
    if (!planes.length) return "";
    const t = textos(isEs);
    const n = (c) => nombreStat(c, typeIdx, isEs);
    const cuanto = (o) => `${textoCiclos(o.p, isEs)} · ${plantilla(t.kuva, { kuva: textoKuva(o.kuva, isEs) })}`;
    const filas = planes.slice(0, 2).map(({ resultado, receta: r, recetas, fuentes: f, cumple, despues: d, total, sinCombinar }) => {
        const stat = n(resultado);
        const lineas = [f
            ? plantilla(t.planSacar, { bloqueado: n(f.bloquea), falta: unaDe(f.faltan, typeIdx, isEs), cuanto: cuanto(f) })
            : plantilla(t.planYaTiene, { a: n(r.a), b: n(r.b) })];
        if (cumple) lineas.push(t.planCumple);
        else lineas.push(plantilla(d.bloquea ? t.planSigueBloqueado : t.planSigue, { stat, bloqueado: d.bloquea && n(d.bloquea), cuanto: cuanto(d) }));
        const comparado = plantilla(t.planTotal, { kuva: textoKuva(total, isEs), sin: textoKuva(sinCombinar, isEs) });
        return `<div class="riven-ciclo-receta"><strong>${escapeHTML(stat)}</strong> = ${viasHtml(recetas, typeIdx, isEs)} · ${escapeHTML(comparado)}${lineas.map((l) => `<small>${escapeHTML(l)}</small>`).join("")}</div>`;
    }).join("");
    return `
      <div class="riven-ciclo-combinar">
        <div class="riven-ciclo-sub">${escapeHTML(t.apuntar)}</div>
        ${filas}
        ${parrafo(t.apuntarNota)}
      </div>`;
}

function combinarDelRoll({ stats, typeIdx, pesos, buscados, negOk, isEs, ciclosHechos }) {
    const evaluaciones = evaluarCombinaciones({ stats, typeIdx, pesos, buscados, negOk });
    const planes = planesDeFusion({ stats, typeIdx, pesos, buscados, negOk, ciclosHechos });
    const pasos = planesHtml(planes, typeIdx, isEs);
    if (evaluaciones.length) return combinarEvaluadoHtml(evaluaciones, typeIdx, isEs) + pasos;
    return combinarHtml(combinacionesDe(stats, typeIdx), typeIdx, isEs, textos(isEs).combinadosPosibles) + pasos;
}

function pasoDelObjetivo(plan, resultado, typeIdx, isEs) {
    const n = (c) => nombreStat(c, typeIdx, isEs);
    if (plan.estado === "fusionado") {
        return [plan.fusionado === resultado
            ? { texto: tx(isEs, `Objetivo cumplido: ya tiene ${n(plan.fusionado)}`, `Goal met: already has ${n(plan.fusionado)}`), tono: "verde" }
            : { texto: tx(isEs, `ya tiene ${n(plan.fusionado)}`, `already has ${n(plan.fusionado)}`), tono: "naranja" }];
    }
    const falta = unaDe(plan.faltan, typeIdx, isEs);
    const t = textos(isEs);
    const paso = plan.estado === "falta" ? plantilla(t.pasoConBloqueo, { falta, bloqueado: n(plan.bloquea) }) : plantilla(t.pasoSinBloqueo, { falta });
    return [{ texto: paso, tono: "blanco" }, { texto: textoCiclos(plan.p, isEs), tono: "gris" }, { texto: `${textoKuva(plan.kuva, isEs)} kuva`, tono: "gris" }];
}

export function combinarOverlay({ stats, rolls, tipo, isEs, objetivo = null }) {
    const typeIdx = tipoDeArma(tipo);
    const n = (c) => nombreStat(c, typeIdx, isEs);
    const ciclosHechos = Number.isFinite(rolls) ? rolls : CICLOS_SI_NO_SE_SABE;
    const t = textos(isEs);
    const delTipo = recetasPorResultado(recetasDelTipo(typeIdx));
    const meta = delTipo.find((g) => g.resultado === RECETAS_COMBINAR[objetivo]?.resultado)?.resultado ?? null;
    const vias = (recetas) => recetas.map((r) => sumaDe([r.a, r.b], typeIdx, isEs));
    const texto = (resultado, recetas) => (recetas.length > 1 ? `${n(resultado)} · ${plantilla(t.numCombinaciones, { n: recetas.length })}` : `${n(resultado)} = ${vias(recetas)[0]}`);
    const listas = recetasPorResultado(combinacionesDe(stats, typeIdx)).map(({ resultado, recetas }) => ({
        indice: indiceDeResultado(resultado), texto: plantilla(t.sePuedeHacer, { stat: n(resultado) }),
        veredicto: resultado === meta ? { texto: tx(isEs, "tu objetivo", "your goal"), tono: "verde" } : null,
        vias: vias(recetas),
    }));
    const alcance = posiblesFusiones(stats, typeIdx);
    const opciones = delTipo.map(({ resultado, recetas }) => {
        const cerca = alcance.filter((x) => x.receta.resultado === resultado);
        const estado = !cerca.length ? "otra" : cerca.some((x) => !x.faltan.length) ? "lista" : "falta";
        const faltan = estado === "falta" ? [...new Set(cerca.map((x) => x.faltan[0]))] : [];
        return {
            indice: indiceDeResultado(resultado), nombre: n(resultado), texto: texto(resultado, recetas), vias: vias(recetas), estado,
            falta: faltan.length ? unaDe(faltan.map((c) => [c]), typeIdx, isEs) : null,
        };
    });
    const plan = meta ? planDeResultado({ stats, typeIdx, resultado: meta, ciclosHechos }) : null;
    const fusionado = stats.find((s) => esFusionado(s.name, typeIdx));
    const aUnStat = opciones.filter((o) => o.estado === "falta").map((o) => `${o.nombre} (${textoFalta(o.falta, isEs)})`).join(", ");
    return {
        rotulo: tx(isEs, "PUEDES COMBINAR", "YOU CAN SPLICE"),
        rotuloElige: tx(isEs, "Toca un combinado para buscarlo", "Tap a splice to aim for it"),
        titulo: meta ? tx(isEs, `Buscas: ${n(meta)}`, `Aiming for: ${n(meta)}`) : null,
        objetivo: meta ? indiceDeResultado(meta) : null,
        listas, opciones,
        paso: plan && plan.estado !== "lista" ? pasoDelObjetivo(plan, meta, typeIdx, isEs) : null,
        cerca: fusionado ? [{ texto: tx(isEs, `Ya tiene ${n(claveStat(fusionado.name, typeIdx))}`, `Already has ${n(claveStat(fusionado.name, typeIdx))}`), tono: "gris" }]
            : aUnStat ? [{ texto: tx(isEs, `Nada listo · a un stat: ${aUnStat}`, `Nothing ready · one stat away: ${aUnStat}`), tono: "gris" }]
            : [{ texto: tx(isEs, "Nada que combinar", "Nothing to splice"), tono: "gris" }],
    };
}

const TONO_WEB = { verde: "ok", naranja: "mal", gris: "tenue" };
const claseTono = (tono) => (TONO_WEB[tono] ? ` class="${TONO_WEB[tono]}"` : "");

const filaPasoHtml = (fila) => {
    const resto = fila.slice(1).map((c) => c.texto).join(" · ");
    return `<div class="riven-combinar-paso"><span${claseTono(fila[0].tono)}>${escapeHTML(fila[0].texto)}</span>${resto ? `<strong>${escapeHTML(resto)}</strong>` : ""}</div>`;
};

export function combinarCartaHtml(combinar) {
    if (!combinar) return "";
    const listas = combinar.listas.map((l) => `<div class="riven-combinar-lista"><span>${escapeHTML(l.texto)}</span>${l.veredicto
        ? `<strong${claseTono(l.veredicto.tono)}>${escapeHTML(l.veredicto.texto)}</strong>` : ""}</div>${l.vias.map((v) => filaPasoHtml([{ texto: v }])).join("")}`).join("");
    const paso = combinar.paso ? filaPasoHtml(combinar.paso) : "";
    const cerca = !listas && !paso && combinar.cerca ? filaPasoHtml(combinar.cerca) : "";
    return listas || paso || cerca ? `<div class="riven-combinar-carta">${listas}${paso}${cerca}</div>` : "";
}

export function objetivoFusionHtml(combinados, isEs) {
    const cartas = (Array.isArray(combinados) ? combinados : [combinados]).filter((c) => c?.opciones?.length);
    if (!cartas.length) return "";
    const opciones = opcionesDeCartas(cartas);
    const grupos = [
        ["lista", tx(isEs, "YA PUEDES COMBINAR", "READY TO SPLICE")],
        ["falta", tx(isEs, "TE FALTA UN STAT", "ONE STAT AWAY")],
        ["otra", tx(isEs, "RESTO", "OTHERS")],
    ];
    const opcion = (o) => {
        const extra = [o.falta ? textoFalta(o.falta, isEs) : "", o.segunRiven ? textos(isEs).segunRiven : ""].filter(Boolean).join(", ");
        return `<option class="${o.estado}" value="${o.indice}"${o.activo ? " selected" : ""}>${o.estado === "lista" ? "✓ " : ""}${escapeHTML(o.texto)}${extra ? ` · ${escapeHTML(extra)}` : ""}</option>`;
    };
    const html = grupos.map(([estado, rotulo]) => {
        const del = opciones.filter((o) => o.estado === estado);
        return del.length ? `<optgroup label="${rotulo}">${del.map(opcion).join("")}</optgroup>` : "";
    }).join("");
    const vias = opciones.find((o) => o.activo)?.vias ?? [];
    const viasDelObjetivo = vias.length > 1
        ? `${parrafo(textos(isEs).sirveCualquiera)}<ul class="riven-ciclo-vias">${vias.map((v) => `<li>${escapeHTML(v)}</li>`).join("")}</ul>` : "";
    return `
      <div class="riven-ciclo riven-ciclo-objetivo">
        <div class="riven-ciclo-sub">${tx(isEs, "STAT COMBINADO QUE BUSCAS", "SPLICED STAT YOU WANT")}</div>
        <select class="riven-ciclo-select" onchange="globalThis.RivenScannerHUD.fijaFusion(this.value)">
          <option value="">${tx(isEs, "Ninguno", "None")}</option>${html}
        </select>${viasDelObjetivo}
      </div>`;
}

export function objetivoDelArma({ niveles, pesos, generico }, weaponName, typeIdx) {
    const sinDato = { pos: statsSinDatoPropio(weaponName), neg: statsSinDatoPropio(weaponName, "neg") };
    const nivelDe = (nombre, isPositive) => calidadStatEnArma({
        nombre, isPositive, typeIdx, niveles, pesos, generico, sinDato: isPositive ? sinDato.pos : sinDato.neg,
    }).nivel;
    return {
        buscados: niveles?.best ?? [],
        negOk: poolDeStats(typeIdx).filter((s) => !NEGATIVOS_DANINOS.includes(nivelDe(s, false))),
        pesos, nivelDe,
    };
}

export function datosDeCiclo({ stats, arma, weaponName, tipo, rolls }) {
    const { nivelDe, ...objetivo } = objetivoDelArma(arma, weaponName, tipoDeArma(tipo));
    const conSigno = stats.map((s) => ({ ...s, isPositive: s.isPositive ?? s.value > 0 }));
    return {
        ...objetivo, tipo, rolls,
        stats: conSigno.map((s) => ({ ...s, nivel: nivelDe(s.name, s.isPositive) })),
    };
}

export function cicloRivenHtml({ stats, arma, weaponName, tipo, rolls, isEs }) {
    if (!stats?.length) return "";
    return costesCicloHtml({ ...datosDeCiclo({ stats, arma, weaponName, tipo, rolls }), isEs });
}

const ETIQUETA_POSITIVO = { top: "fueraDeLosMejores", medio: "medio", sindato: "sinDatos" };
const ETIQUETA_NEGATIVO = { ruinosa: "danino", media: "aceptable", sindato: "sinDatos", inofensiva: "noMolesta" };

const etiquetaNegativo = (stat, clave, negOk) => ETIQUETA_NEGATIVO[stat.nivel] ?? (negOk.includes(clave) ? "noMolesta" : "danino");

function etiquetaDeStat(stat, clave, datos) {
    if (stat.isPositive) {
        const clase = datos.buenos.includes(clave) ? "bueno" : "";
        if (clave === datos.fusionado) return [clase, "seQueda"];
        return [clase, clase || ETIQUETA_POSITIVO[stat.nivel] || "flojo"];
    }
    const etiqueta = etiquetaNegativo(stat, clave, datos.arma.negOk);
    return [etiqueta === "danino" ? "malo" : "", etiqueta];
}

function statsHtml(stats, datos, typeIdx, isEs) {
    const t = textos(isEs);
    const filas = stats.map((s) => {
        const clave = claveStat(s.name, typeIdx);
        const [clase, etiqueta] = etiquetaDeStat(s, clave, datos);
        return `<li${clase ? ` class="${clase}"` : ""}><span>${s.isPositive ? "+" : "-"}${escapeHTML(nombreStat(clave, typeIdx, isEs))}</span><small>${escapeHTML(t[etiqueta])}</small></li>`;
    }).join("");
    return `<ul class="riven-ciclo-stats">${filas}</ul>`;
}

function tarjetaHtml({ titulo, opcion, ciclosHechos, bloqueado, isEs }) {
    const t = textos(isEs);
    const n = Math.round(1 / opcion.p);
    const porCiclo = costeCiclo(ciclosHechos, bloqueado);
    const frenteAlPrecio = opcion.p > 0 ? opcion.kuva * opcion.p / porCiclo : 1;
    const lineas = Number.isFinite(opcion.kuva) ? [
        opcion.p > 0 ? (n > 1 ? plantilla(t.unoDeCada, { n }) : t.casiSiempre) : "",
        plantilla(t.porCiclo, { n: fmtNumero(porCiclo, { useGrouping: "always" }, isEs ? "es" : "en") }),
        frenteAlPrecio < 0.9 ? t.mediaMenor : frenteAlPrecio > 1.1 ? t.mediaMayor : "",
    ].filter(Boolean) : [];
    return `<div class="riven-ciclo-opcion"><b>${escapeHTML(titulo)}</b><strong>${escapeHTML(kuvaDe(opcion, isEs))}</strong>${lineas.map((l) => `<small>${escapeHTML(l)}</small>`).join("")}</div>`;
}

const kuvaDe = ({ kuva }, isEs) => (Number.isFinite(kuva) ? plantilla(textos(isEs).kuva, { kuva: textoKuva(kuva, isEs) }) : textoKuva(kuva, isEs));

function opcionesHtml({ opciones, objetivo }, ciclosHechos, isEs) {
    if (!opciones) return "";
    const t = textos(isEs);
    const { sinBloqueo, bloqueo } = opciones;
    const tarjetas = [tarjetaHtml({ titulo: t.sinBloqueo, opcion: sinBloqueo, ciclosHechos, bloqueado: false, isEs })];
    if (bloqueo) tarjetas.push(tarjetaHtml({ titulo: t.conBloqueo, opcion: bloqueo, ciclosHechos, bloqueado: true, isEs }));
    return `${parrafo(mediaTexto(objetivo, t), "riven-ciclo-intro")}<div class="riven-ciclo-opciones">${tarjetas.join("")}</div>`;
}

const mediaTexto = (objetivo, t) => (objetivo === 1 ? t.mediaUno : plantilla(t.media, { n: objetivo }));

function resumenDelRiven({ aciertos, buenos, arma }, stats, typeIdx, t) {
    const negativo = stats.find((s) => !s.isPositive);
    const etiqueta = negativo && etiquetaNegativo(negativo, claveStat(negativo.name, typeIdx), arma.negOk);
    const tiene = aciertos === 0
        ? (stats.some((s) => s.isPositive && s.nivel === "top") ? plantilla(t.fueraDeTodos, { n: arma.buscados.length }) : t.tieneNinguno)
        : buenos.length === 1 ? t.tieneElUnico : plantilla(t.tiene, { n: aciertos });
    return [tiene, { danino: t.negativoBaja, sinDatos: t.negativoSinDatos }[etiqueta]].filter(Boolean).join(" ");
}

function comoSeCalculaHtml(buenos, typeIdx, isEs) {
    const t = textos(isEs);
    return plegable(t.comoSeCalcula, [plantilla(t.buenos, { stats: lista(buenos, typeIdx, isEs) }), t.queEsBueno, t.esMedia, t.sinConfirmar].map((x) => parrafo(x)).join(""));
}

const combinarPlegado = (html, t) => plegable(t.combinar, html && parrafo(t.combinarIntro, "riven-ciclo-intro") + html);

export function costesCicloHtml({ stats, rolls, tipo, buscados, negOk, isEs, rotulo = "", pesos = null, breve = false }) {
    const typeIdx = tipoDeArma(tipo);
    const t = textos(isEs);
    const ciclosHechos = Number.isFinite(rolls) ? rolls : CICLOS_SI_NO_SE_SABE;
    const c = costesDelRiven({ stats, typeIdx, buscados, negOk, ciclosHechos, pesos });
    const partes = [`<h4 class="riven-ciclo-titulo">${escapeHTML(rotulo ? `${t.titulo} · ${rotulo}` : t.titulo)}</h4>`];
    if (c.falta) partes.push(parrafo(t[c.falta], "riven-ciclo-razon"));
    else {
        const notas = c.opciones ? [
            c.opciones.bloqueo && c.config.pos === 2 ? t.conDosPositivos : "",
            c.fusionado ? plantilla(t.combinadoSeQueda, { stat: nombreStat(c.fusionado, typeIdx, isEs) }) : "",
            Number.isFinite(rolls) ? "" : t.sinContador,
        ] : [];
        partes.push(breve ? "" : statsHtml(stats, c, typeIdx, isEs), parrafo(resumenDelRiven(c, stats, typeIdx, t), "riven-ciclo-razon"),
            opcionesHtml(c, ciclosHechos, isEs), ...notas.map((x) => parrafo(x)),
            breve ? "" : comoSeCalculaHtml(c.buenos, typeIdx, isEs));
    }
    if (!breve) partes.push(combinarPlegado(combinarDelRoll({ stats, typeIdx, pesos, buscados, negOk, isEs, ciclosHechos }), t));
    return `
      <section class="riven-ciclo">
        ${partes.filter(Boolean).join("\n        ")}
      </section>`;
}

function filasDeFicha(buenos, typeIdx, negOk) {
    const pool = poolDeStats(typeIdx);
    const relleno = pool.filter((s) => !buenos.includes(s));
    const danino = pool.find((s) => !negOk.includes(s) && !buenos.slice(0, 2).includes(s) && canBeNegative(s, typeIdx));
    const riven = (aciertos, positivos, negativo = null) => [
        ...[...buenos.slice(0, aciertos), ...relleno.filter((s) => s !== negativo)].slice(0, positivos).map((name) => ({ name, isPositive: true })),
        ...(negativo ? [{ name: negativo, isPositive: false }] : []),
    ];
    const filas = buenos.length === 1
        ? [["nada", riven(0, 3)], danino && ["unoNegativo", riven(1, 3, danino)]]
        : [["nada", riven(0, 3)], ["unoTres", riven(1, 3)], ["unoDos", riven(1, 2)], danino && ["dosNegativo", riven(2, 3, danino)], ["dos", riven(2, 3)]];
    return filas.filter(Boolean);
}

export function tablaCicloHtml({ tipo, buscados, negOk, pesos = null, isEs }) {
    const typeIdx = tipoDeArma(tipo);
    const t = textos(isEs);
    const costes = (stats) => costesDelRiven({ stats, typeIdx, buscados, negOk, pesos, ciclosHechos: CICLOS_SI_NO_SE_SABE });
    const { buenos } = costes([]);
    if (buenos.length === 0) return "";
    const inofensivos = negOk.map((s) => claveStat(s, typeIdx));
    const celda = (opcion) => `<dd>${escapeHTML(opcion ? textoKuva(opcion.kuva, isEs) : "-")}</dd>`;
    const filas = filasDeFicha(buenos, typeIdx, inofensivos).map(([nombre, stats]) => {
        const { opciones } = costes(stats);
        return opciones ? `<div><dt>${escapeHTML(t.filas[nombre])}</dt>${celda(opciones.sinBloqueo)}${celda(opciones.bloqueo)}</div>` : "";
    }).join("");
    const queridos = buscados.map((s) => claveStat(s, typeIdx));
    const utiles = new Set([...queridos, ...NEG_INOFENSIVOS.map((s) => claveStat(s, typeIdx))]);
    const interesa = (r) => (queridos.includes(r.a) || queridos.includes(r.b)) && utiles.has(r.a) && utiles.has(r.b);
    const recetas = recetasPorResultado(recetasDelTipo(typeIdx)).filter((g) => g.recetas.some(interesa)).flatMap((g) => g.recetas);
    return `
      <section class="riven-ciclo ficha">
        <h4 class="riven-ciclo-titulo">${escapeHTML(t.tituloArma)}</h4>
        ${parrafo(mediaTexto(Math.min(2, buenos.length), t), "riven-ciclo-intro")}
        <dl class="riven-ciclo-casos">
          <div class="cab"><dt>${escapeHTML(t.siTiene)}</dt><dd>${escapeHTML(t.sinBloqueo)}</dd><dd>${escapeHTML(t.conBloqueo)}</dd></div>
          ${filas}
        </dl>
        ${comoSeCalculaHtml(buenos, typeIdx, isEs)}
        ${combinarPlegado(combinarHtml(recetas, typeIdx, isEs, tx(isEs, "Con esta arma puedes fundir:", "On this weapon you can fuse:")), t)}
      </section>`;
}
