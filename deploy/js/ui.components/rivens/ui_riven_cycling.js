import { RIVEN_STATS, TEXTS, canBeNegative } from "../../config.js";
import { escapeHTML } from "../../utils/escape_html.js";
import { fmtNumero } from "../../utils/formato.js";
import { plantilla } from "../../utils/inventory/reward_labels.js";
import { opcionesDeCartas } from "../../utils/rivens/riven_objetivo_fusion.js";
import { calculateRivenGrade } from "../../utils/rivens/riven_logic.js";
import { calidadStatEnArma } from "../../utils/rivens/riven_tasacion_visual.js";
import { statsSinDatoPropio } from "../../utils/rivens/riven_weights.js";
import {
    claveStat, consejoDeCiclo, poolDeStats, costeCiclo, tipoDeArma,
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
    return kuva >= 10000 ? `~${Math.round(kuva / 1000)}k` : `~${fmtNumero(Math.round(kuva), { useGrouping: "always" }, isEs ? "es" : "en")}`;
}

export function textoCiclos(p, isEs) {
    if (!(p > 0)) return tx(isEs, "nunca sale", "never happens");
    const n = Math.max(1, Math.round(1 / p));
    return tx(isEs, `~${n} ${n === 1 ? "ciclo" : "ciclos"}`, `~${n} ${n === 1 ? "cycle" : "cycles"}`);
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
    const n = (c) => escapeHTML(nombreStat(c, typeIdx, isEs));
    const cuanto = (o) => `${textoCiclos(o.p, isEs)} · ${textoKuva(o.kuva, isEs)} kuva`;
    const filas = planes.slice(0, 2).map(({ resultado, receta: r, recetas, fuentes: f, cumple, despues: d, total, sinCombinar, compensa }) => {
        const falta = f && escapeHTML(unaDe(f.faltan, typeIdx, isEs));
        const lineas = [f
            ? tx(isEs, `Bloquea +${n(f.bloquea)} hasta que salga ${falta}: ${cuanto(f)}`,
                `Lock +${n(f.bloquea)} until ${falta} rolls: ${cuanto(f)}`)
            : tx(isEs, `Ya tienes ${n(r.a)} y ${n(r.b)}: combínalos.`, `You already have ${n(r.a)} and ${n(r.b)}: splice them.`)];
        if (cumple) lineas.push(tx(isEs, "Al combinar ya cumple el objetivo.", "Once spliced it meets the goal."));
        else if (d.bloquea) {
            lineas.push(tx(isEs, `Luego ${n(resultado)} se queda; bloquea además +${n(d.bloquea)}: ${cuanto(d)}`,
                `Then ${n(resultado)} stays; also lock +${n(d.bloquea)}: ${cuanto(d)}`));
        } else {
            lineas.push(tx(isEs, `Luego ${n(resultado)} se queda al ciclar: ${cuanto(d)}; si sale un stat buscado, bloquéalo.`,
                `Then ${n(resultado)} stays when cycling: ${cuanto(d)}; lock a wanted stat when one rolls.`));
        }
        const veredicto = compensa
            ? tx(isEs, `${textoKuva(total, isEs)} kuva, menos que sin combinar (${textoKuva(sinCombinar, isEs)})`,
                `${textoKuva(total, isEs)} kuva, less than without splicing (${textoKuva(sinCombinar, isEs)})`)
            : tx(isEs, `${textoKuva(total, isEs)} kuva; sin combinar, ${textoKuva(sinCombinar, isEs)}`,
                `${textoKuva(total, isEs)} kuva; without splicing, ${textoKuva(sinCombinar, isEs)}`);
        return `<div class="riven-ciclo-receta"><strong>${n(resultado)}</strong> = ${viasHtml(recetas, typeIdx, isEs)} · ${veredicto}${lineas.map((l) => `<small>${l}</small>`).join("")}</div>`;
    }).join("");
    return `
      <div class="riven-ciclo-combinar">
        <div class="riven-ciclo-sub">${escapeHTML(textos(isEs).apuntar)}</div>
        ${filas}
        ${parrafo(textos(isEs).apuntarNota)}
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
    const paso = plan.estado === "falta"
        ? tx(isEs, `Bloquea +${n(plan.bloquea)} hasta ${falta}`, `Lock +${n(plan.bloquea)} until ${falta}`)
        : tx(isEs, `Cicla hasta ${falta}`, `Cycle until ${falta}`);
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
    const positivos = conSigno.filter((s) => s.isPositive).length;
    return {
        ...objetivo, tipo, rolls,
        stats: conSigno.map((s) => ({
            ...s,
            nivel: nivelDe(s.name, s.isPositive),
            calidad: calculateRivenGrade({ t: tipo }, s.name, s.projected ?? s.value, !s.isPositive, positivos, positivos < conSigno.length)?.pct,
        })),
    };
}

export function cicloRivenHtml({ stats, arma, weaponName, tipo, rolls, isEs }) {
    if (!stats?.length) return "";
    return consejoCicloHtml({ ...datosDeCiclo({ stats, arma, weaponName, tipo, rolls }), isEs });
}

const ETIQUETA_POSITIVO = { top: "fueraDeLosMejores", medio: "medio", sindato: "sinDatos" };
const ETIQUETA_NEGATIVO = { ruinosa: "danino", media: "aceptable", sindato: "sinDatos", inofensiva: "noMolesta" };

function etiquetaDeStat(stat, clave, consejo) {
    if (consejo.accion === "bloquea" && clave === consejo.stat) return ["fijo", "bloquealo"];
    if (stat.isPositive) {
        const clase = consejo.buenos.includes(clave) ? "bueno" : "";
        if (clave === consejo.fusionado) return [clase, "seQueda"];
        return [clase, clase || ETIQUETA_POSITIVO[stat.nivel] || "flojo"];
    }
    const etiqueta = ETIQUETA_NEGATIVO[stat.nivel] ?? (consejo.arma.negOk.includes(clave) ? "noMolesta" : "danino");
    return [etiqueta === "danino" ? "malo" : "", etiqueta];
}

function statsHtml(stats, consejo, typeIdx, isEs) {
    const t = textos(isEs);
    const filas = stats.map((s) => {
        const clave = claveStat(s.name, typeIdx);
        const [clase, etiqueta] = etiquetaDeStat(s, clave, consejo);
        return `<li${clase ? ` class="${clase}"` : ""}><span>${s.isPositive ? "+" : "-"}${escapeHTML(nombreStat(clave, typeIdx, isEs))}</span><small>${escapeHTML(t[etiqueta])}</small></li>`;
    }).join("");
    return `<ul class="riven-ciclo-stats">${filas}</ul>`;
}

function tarjetaHtml({ titulo, etiqueta, opcion, ciclosHechos, bloqueado, isEs }) {
    const t = textos(isEs);
    const n = Math.round(1 / opcion.p);
    const porCiclo = costeCiclo(ciclosHechos, bloqueado);
    const frenteAlPrecio = opcion.p > 0 ? opcion.kuva * opcion.p / porCiclo : 1;
    const lineas = [
        opcion.p > 0 ? (n > 1 ? plantilla(t.unoDeCada, { n }) : t.casiSiempre) : "",
        plantilla(t.porCiclo, { n: fmtNumero(porCiclo, { useGrouping: "always" }, isEs ? "es" : "en") }),
        frenteAlPrecio < 0.9 ? t.mediaMenor : frenteAlPrecio > 1.1 ? t.mediaMayor : "",
    ].filter(Boolean);
    return `<div class="riven-ciclo-opcion${etiqueta ? " gana" : ""}">${etiqueta ? `<em>${escapeHTML(etiqueta)}</em>` : ""}<b>${escapeHTML(titulo)}</b><strong>${escapeHTML(plantilla(t.kuva, { kuva: textoKuva(opcion.kuva, isEs) }))}</strong>${lineas.map((l) => `<small>${escapeHTML(l)}</small>`).join("")}</div>`;
}

function opcionesHtml(consejo, typeIdx, ciclosHechos, isEs) {
    const t = textos(isEs);
    if (consejo.accion === "quedatelo") return `<div class="riven-ciclo-opciones"><div class="riven-ciclo-opcion gana"><b>${escapeHTML(t.quedatelo)}</b></div></div>`;
    const { sinBloqueo, bloqueo } = consejo.opciones;
    const gana = consejo.motivo === "casiIgual" ? t.casiIgual : t.mejorOpcion;
    const bloquea = consejo.accion === "bloquea";
    const tarjetas = [tarjetaHtml({ titulo: t.cicla, etiqueta: bloquea ? "" : gana, opcion: sinBloqueo, ciclosHechos, bloqueado: false, isEs })];
    if (bloqueo) {
        const titulo = plantilla(t.bloquea, { stat: nombreStat(consejo.stat, typeIdx, isEs) });
        tarjetas.push(tarjetaHtml({ titulo, etiqueta: bloquea ? gana : "", opcion: bloqueo, ciclosHechos, bloqueado: true, isEs }));
    }
    if (bloquea) tarjetas.reverse();
    return `${parrafo(mediaTexto(consejo.meta, t), "riven-ciclo-intro")}<div class="riven-ciclo-opciones">${tarjetas.join("")}</div>`;
}

const mediaTexto = (meta, t) => (meta === 1 ? t.mediaUno : plantilla(t.media, { n: meta }));

function razonDelConsejo({ motivo, aciertos, meta, config, arma }, stats, t) {
    if (motivo === "faltaUno") return plantilla(t.motivoBloquea, { n: config.pos });
    if (motivo === "negativo") return aciertos === 1 ? t.motivoNegativoUno : plantilla(t.motivoNegativo, { n: aciertos });
    if (motivo === "cumple") {
        const sinDatos = stats.some((s) => !s.isPositive && s.nivel === "sindato") ? "SinDatos" : "";
        return plantilla(t[`motivoQuedatelo${meta === 1 ? "Uno" : ""}${sinDatos}`], { n: aciertos });
    }
    if (motivo === "nada" && stats.some((s) => s.isPositive && s.nivel === "top")) return plantilla(t.motivoFuera, { n: arma.buscados.length });
    return t[{ nada: "motivoNada", dosPositivos: "motivoDosPositivos", noCompensa: "motivoNoCompensa", casiIgual: "motivoCasiIgual", soloCombinado: "motivoSoloCombinado" }[motivo]];
}

function comoSeCalculaHtml(buenos, typeIdx, isEs) {
    const t = textos(isEs);
    return plegable(t.comoSeCalcula, [plantilla(t.buenos, { stats: lista(buenos, typeIdx, isEs) }), t.queEsBueno, t.esMedia, t.sinConfirmar].map((x) => parrafo(x)).join(""));
}

const combinarPlegado = (html, t) => plegable(t.combinar, html && parrafo(t.combinarIntro, "riven-ciclo-intro") + html);

const CLASE_ACCION = { bloquea: "es-bloquea", cicla: "es-cicla", quedatelo: "es-quedatelo" };

export function consejoCicloHtml({ stats, rolls, tipo, buscados, negOk, isEs, rotulo = "", pesos = null, breve = false }) {
    const typeIdx = tipoDeArma(tipo);
    const t = textos(isEs);
    const ciclosHechos = Number.isFinite(rolls) ? rolls : CICLOS_SI_NO_SE_SABE;
    const c = consejoDeCiclo({ stats, typeIdx, buscados, negOk, ciclosHechos, pesos });
    const partes = [`<h4 class="riven-ciclo-titulo">${escapeHTML(rotulo ? `${t.titulo} · ${rotulo}` : t.titulo)}</h4>`];
    if (!c.accion) partes.push(parrafo(t[c.motivo], "riven-ciclo-razon"));
    else {
        const avisos = [
            c.siguiente ? plantilla(t.siguiente, { kuva: textoKuva(c.siguiente, isEs) }) : "",
            c.fusionado && c.motivo !== "soloCombinado" && !c.cumple ? plantilla(t.combinadoSeQueda, { stat: nombreStat(c.fusionado, typeIdx, isEs) }) : "",
            c.cumple || breve ? "" : t.rechaza,
            Number.isFinite(rolls) || (c.cumple && !c.siguiente) ? "" : t.sinContador,
        ];
        partes.push(breve ? "" : statsHtml(stats, c, typeIdx, isEs), opcionesHtml(c, typeIdx, ciclosHechos, isEs),
            parrafo(razonDelConsejo(c, stats, t), "riven-ciclo-razon"), ...avisos.map((x) => parrafo(x)),
            breve ? "" : comoSeCalculaHtml(c.buenos, typeIdx, isEs));
    }
    if (!breve) partes.push(combinarPlegado(combinarDelRoll({ stats, typeIdx, pesos, buscados, negOk, isEs, ciclosHechos }), t));
    return `
      <section class="riven-ciclo ${CLASE_ACCION[c.accion] ?? "sin-consejo"}">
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
        ? [["nada", riven(0, 3)], danino && ["unoNegativo", riven(1, 3, danino)], ["uno", riven(1, 3)]]
        : [["nada", riven(0, 3)], ["unoTres", riven(1, 3)], ["unoDos", riven(1, 2)], danino && ["dosNegativo", riven(2, 3, danino)], ["dos", riven(2, 3)]];
    return filas.filter(Boolean);
}

export function tablaCicloHtml({ tipo, buscados, negOk, pesos = null, isEs }) {
    const typeIdx = tipoDeArma(tipo);
    const t = textos(isEs);
    const consejo = (stats) => consejoDeCiclo({ stats, typeIdx, buscados, negOk, pesos, ciclosHechos: CICLOS_SI_NO_SE_SABE });
    const { buenos } = consejo([]);
    if (buenos.length === 0) return "";
    const inofensivos = negOk.map((s) => claveStat(s, typeIdx));
    const filas = filasDeFicha(buenos, typeIdx, inofensivos).map(([nombre, stats]) => {
        const c = consejo(stats);
        const opcion = c.accion === "bloquea" ? c.opciones.bloqueo : c.opciones?.sinBloqueo;
        const cuanto = opcion ? `<small>${escapeHTML(plantilla(t.kuva, { kuva: textoKuva(opcion.kuva, isEs) }))}</small>` : "";
        const que = c.accion === "bloquea" ? t.bloqueaBueno : t[c.accion];
        return `<div class="${CLASE_ACCION[c.accion]}"><dt>${escapeHTML(t.filas[nombre])}</dt><dd><b>${escapeHTML(que)}</b>${cuanto}</dd></div>`;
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
          <div class="cab"><dt>${escapeHTML(t.siTiene)}</dt><dd>${escapeHTML(t.hazEsto)}</dd></div>
          ${filas}
        </dl>
        ${comoSeCalculaHtml(buenos, typeIdx, isEs)}
        ${combinarPlegado(combinarHtml(recetas, typeIdx, isEs, tx(isEs, "Con esta arma puedes fundir:", "On this weapon you can fuse:")), t)}
      </section>`;
}
