import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const {
    costeCiclo, kuvaEsperada, poolDeStats, claveStat, costesDelRiven,
    recetasDelTipo, combinacionesDe, RECETAS_COMBINAR, planesDeFusion, planDeResultado,
} = await import("../deploy/js/utils/rivens/riven_cycling.js");
const { costesCicloHtml, cicloRivenHtml, tablaCicloHtml, textoKuva, textoCiclos, combinarOverlay, objetivoFusionHtml, combinarCartaHtml } =
    await import("../deploy/js/ui.components/rivens/ui_riven_cycling.js");
const { nivelesDelArma } = await import("../deploy/js/ui.components/rivens/ui_riven_appraisal.js");

const cerca = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} != ${b}`);

test("el ciclo cuesta según los que lleva el riven, con tope en 3.500 y el doble bloqueando", () => {
    assert.equal(costeCiclo(0), 900);
    assert.equal(costeCiclo(8), 3150);
    assert.equal(costeCiclo(9), 3500);
    assert.equal(costeCiclo(40), 3500);
    assert.equal(costeCiclo(9, true), 7000);
    assert.equal(costeCiclo(-2), 900);
    const nueve = [0, 1, 2, 3, 4, 5, 6, 7, 8].reduce((s, n) => s + costeCiclo(n), 0);
    assert.equal(nueve, 16450, "los nueve primeros ciclos suman 16.450");
});

test("la kuva esperada suma cada ciclo por la probabilidad de llegar a pagarlo", () => {
    assert.equal(kuvaEsperada(0.5, 9), 7000, "ya en el tope: 3.500 / 0,5");
    assert.equal(kuvaEsperada(0.5, 9, true), 14000);
    assert.equal(kuvaEsperada(1, 3), 1400, "acierto seguro: solo se paga el siguiente");
    assert.equal(kuvaEsperada(0.5, 0), 2128);
    assert.equal(kuvaEsperada(0, 9), Infinity);
});

test("el pool sale de los stats con valor base en ese tipo de arma", () => {
    const rifle = poolDeStats(0);
    assert.equal(rifle.length, 24);
    assert.ok(rifle.includes("Zoom") && !rifle.includes("Range"));
    const melee = poolDeStats(3);
    assert.ok(melee.includes("Attack Speed") && melee.includes("Range"));
    assert.ok(!melee.includes("Multishot") && !melee.includes("Fire Rate"));
    assert.ok(poolDeStats(1).includes("Zoom"), "las escopetas sí sacan Zoom");
    for (let t = 0; t <= 4; t++) {
        const pool = poolDeStats(t);
        assert.ok(!RECETAS_COMBINAR.some((r) => pool.includes(r.resultado)), "un stat fusionado nunca sale al ciclar");
    }
});

test("cada fuente llama a los stats a su manera y todas acaban en la misma clave", () => {
    assert.equal(claveStat("Crit Chance", 0), "Critical Chance");
    assert.equal(claveStat("Critical Damage", 0), "Critical Damage");
    assert.equal(claveStat("Base Damage / Melee Damage", 0), "Damage");
    assert.equal(claveStat("Fire Rate / Attack Speed", 3), "Attack Speed");
    assert.equal(claveStat("Fire Rate / Attack Speed", 0), "Fire Rate");
    assert.equal(claveStat("Damage Vs Grineer", 0), "Damage to Grineer");
    assert.equal(claveStat("Toxin Damage", 0), "Toxin");
    assert.equal(claveStat("Finisher Damage", 3), "Finisher Damage");
    assert.equal(claveStat("Channeling Efficiency", 3), "Heavy Attack Efficiency");
    assert.equal(claveStat("Weapon Recoil", 0), "Recoil");
    assert.equal(claveStat("Algo raro", 0), null);
});

const RIFLE = {
    typeIdx: 0, ciclosHechos: 9,
    buscados: ["Critical Damage", "Critical Chance", "Multishot", "Base Damage / Melee Damage"],
    negOk: poolDeStats(0).filter((s) => s !== "Status Chance"),
    pesos: { "Critical Damage": 0.95, "Critical Chance": 0.9, Multishot: 0.8, Damage: 0.72 },
};
const pos = (name, calidad) => ({ name, isPositive: true, calidad });
const neg = (name) => ({ name, isPositive: false });
const P_SIN_RIFLE = 0.0244020;

const Z = pos("Zoom"), R = pos("Recoil"), P = pos("Punch Through"), T = pos("Toxin");
const CD = pos("Crit Damage"), CC = pos("Crit Chance"), MS = pos("Multishot");
const MALO = neg("Status Chance");
const costes = (stats, extra) => costesDelRiven({ ...RIFLE, ...extra, stats });
const enMiles = ({ opciones }) => [opciones.sinBloqueo, opciones.bloqueo].map((o) => o && Math.round(o.kuva / 1000));

test("con stats buenos salen los dos costes, con bloqueo y sin él", () => {
    assert.deepEqual(enMiles(costes([CD, Z, R, MALO])), [47, 34]);
    const dosPositivos = costes([CD, Z]);
    assert.ok(dosPositivos.opciones.bloqueo.kuva > dosPositivos.opciones.sinBloqueo.kuva);
});

test("sin stats buenos no hay coste con bloqueo", () => {
    const c = costes([R, P, T, neg("Zoom")]);
    assert.equal(c.aciertos, 0);
    assert.equal(c.opciones.bloqueo, undefined);
});

test("el objetivo son dos stats buenos, y con dos ya puestos el tercero", () => {
    assert.equal(costes([CD, Z, R]).objetivo, 2);
    const dos = costes([CD, CC, Z]);
    assert.deepEqual([dos.cumple, dos.objetivo], [true, 3]);
    assert.ok(dos.opciones.bloqueo.kuva > 500000);
    assert.equal(costes([CD, CC, MS, neg("Zoom")]).opciones, null, "con tres no queda más que sacar");
    assert.equal(costes([CD, CC, Z, MALO]).objetivo, 2, "con negativo dañino aún no cumple");
});

test("en un arma con un solo stat bueno el objetivo es ese stat", () => {
    const uno = { buscados: ["Critical Damage"] };
    assert.equal(costes([Z, R, P], uno).objetivo, 1);
    assert.equal(costes([CD, Z, R], uno).opciones, null);
});

test("sin datos para calcular no se inventa un coste y se dice por qué", () => {
    const falta = (stats, extra) => { const c = costes(stats, extra); assert.equal(c.opciones, null); return c.falta; };
    assert.equal(falta([CC, pos("Algo raro")]), "statsIncompletos");
    assert.equal(falta([CC, Z, MS, R]), "statsIncompletos");
    assert.equal(falta([pos("Range"), CC], { typeIdx: 3, buscados: ["Multishot"] }), "sinDatosArma");
    assert.equal(falta([pos("Gas"), pos("Viral"), CC]), "dosCombinados");
    const html = costesCicloHtml({ ...RIFLE, tipo: "Rifle", isEs: true, stats: [pos("Algo raro"), Z] });
    assert.match(html, /Faltan stats o alguno no se reconoce/);
    assert.doesNotMatch(html, /kuva/);
});

test("las recetas de combinar dependen del tipo de arma", () => {
    assert.equal(RECETAS_COMBINAR.length, 22);
    assert.equal(recetasDelTipo(0).length, 18);
    assert.equal(recetasDelTipo(1).length, 18);
    assert.equal(recetasDelTipo(2).length, 18);
    assert.equal(recetasDelTipo(4).length, 16);
    const melee = recetasDelTipo(3);
    assert.equal(melee.length, 14);
    assert.ok(melee.some((r) => r.resultado === "Parry Angle"));
    assert.ok(!melee.some((r) => r.b === "Multishot"));
});

test("un riven puede combinar dos de sus stats, sean positivos o negativos", () => {
    const r = combinacionesDe([pos("Crit Chance"), pos("Multishot"), neg("Zoom")], 0);
    assert.deepEqual(r.map((x) => `${x.a}+${x.b}`).sort(), ["Critical Chance+Multishot", "Critical Chance+Zoom"]);
    assert.ok(r.every((x) => x.resultado === "Weak Point Critical Chance"));
});

test("un riven con un stat fusionado no puede fundir más stats", () => {
    const r = combinacionesDe([pos("Gas"), pos("Toxin"), pos("Heat")], 0);
    assert.deepEqual(r, []);
});

test("los textos de kuva y de ciclos de media", () => {
    assert.equal(textoKuva(143431, true), "~143k");
    assert.equal(textoKuva(7000, false), "~7,000");
    assert.equal(textoKuva(7000, true), "~7.000", "en español también con punto de miles");
    assert.equal(textoKuva(Infinity, true), "imposible");
    assert.equal(textoCiclos(1 / 41, true), "~41 ciclos");
    assert.equal(textoCiclos(1, true), "~1 ciclo");
    assert.equal(textoCiclos(0, false), "never happens");
});

const bloque = (stats, extra) => costesCicloHtml({ ...RIFLE, rolls: 9, tipo: "Rifle", isEs: true, stats, ...extra });

test("el bloque pone los dos costes lado a lado, siempre en el mismo orden y sin señalar uno", () => {
    const html = bloque([CD, Z, R, MALO]);
    assert.match(html, /<section class="riven-ciclo">/);
    assert.match(html, /<li class="bueno"><span>\+Daño Crítico<\/span><small>bueno<\/small>/);
    assert.match(html, /<li class="malo"><span>-Prob\. Estado<\/span><small>dañino<\/small>/);
    assert.match(html, /Tiene 1 de los stats que suben el precio en esta arma\. Su negativo lo baja\./);
    assert.match(html, /opcion"><b>Sin bloqueo<\/b><strong>~47k de kuva<\/strong>[\s\S]*opcion"><b>Con bloqueo<\/b><strong>~34k de kuva<\/strong><small>sale en 1 de cada 5<\/small><small>7\.000 por ciclo/);
    const en = bloque([CD, Z], { isEs: false, rolls: 2 });
    assert.match(en, /Without a lock[\s\S]*1,200 per reroll[\s\S]*With a lock[\s\S]*2,400 per reroll/);
});

test("sin el número de ciclos se cuenta a 3.500 y se avisa", () => {
    assert.match(bloque([CD, Z, R], { rolls: null }), /No sabemos cuántos ciclos lleva/);
    assert.doesNotMatch(bloque([CD, Z, R]), /No sabemos/);
    assert.match(bloque([CD, Z, R], { rolls: null }), /7\.000 por ciclo/);
});

test("la carta y el bloque llaman igual al negativo de facción", () => {
    const meta = { name: "Braton", t: "Rifle", pos: [], midPos: [], neg: ["Zoom"],
        dynamic_weights: { "Critical Damage": 0.95, "Critical Chance": 0.9, Multishot: 0.8, Zoom: 0.05 } };
    const args = { arma: nivelesDelArma(meta, "Braton", "Rifle"), weaponName: "Braton", tipo: "Rifle", rolls: 9, isEs: true };
    const con = (negativo) => cicloRivenHtml({ ...args, stats: [{ name: "Critical Damage", value: 120 }, { name: "Critical Chance", value: 150 },
        { name: "Zoom", value: 50 }, { name: negativo, value: -40 }] });
    assert.match(con("Damage to Corpus"), /<small>aceptable<\/small>/);
    assert.match(con("Multishot"), /<small>dañino<\/small>/);
    assert.equal(cicloRivenHtml({ ...args, stats: [] }), "");
});

test("la tarjeta explica la media cuando no cuadra con el precio por ciclo", () => {
    assert.doesNotMatch(bloque([Z, R, pos("Punch Through")], { rolls: 0 }), /la media es menor/);
    const conBloqueo = (rolls) => bloque([CD, CC, neg("Multishot"), Z], { rolls });
    assert.match(conBloqueo(0), /1\.800 por ciclo<\/small><small>la media es mayor porque el precio por ciclo va subiendo</);
    assert.doesNotMatch(conBloqueo(9), /la media es mayor/);
    assert.match(bloque([Z, R, pos("Punch Through")]), /<b>Sin bloqueo<\/b>[\s\S]*?<small>la media es menor porque te quedas con cada mejora<\/small>/);
});

test("del negativo se dice si baja el precio o si no hay datos", () => {
    const html = (nivel) => bloque([CD, CC, Z, { ...neg("Projectile Speed"), nivel }], { negOk: ["Projectile Speed"] });
    assert.match(html("sindato"), /<li><span>-[^<]+<\/span><small>sin datos<\/small>[\s\S]*Tiene 2 de los stats que suben el precio en esta arma\. De su negativo no hay datos\./);
    assert.match(html("ruinosa"), /<li class="malo">[\s\S]*Su negativo lo baja\./);
    assert.match(html("inofensiva"), /en esta arma\.<\/p>/);
    assert.match(bloque([CD, Z], { buscados: ["Critical Damage"] }), /Tiene el stat que sube el precio en esta arma\./);
});

test("la ficha ofrece los combinados de todos los stats buscados, no solo de los mejores", () => {
    const ficha = tablaCicloHtml({ tipo: "Melee", negOk: [], isEs: false,
        buscados: ["Critical Chance", "Critical Damage", "Combo Duration", "Attack Speed", "Range", "Damage"] });
    assert.match(ficha, /Parry Angle/);
    assert.match(ficha, /Slam Attack Damage/);
});

test("la ficha del arma pone el coste sin bloqueo y con él", () => {
    const html = tablaCicloHtml({ ...RIFLE, tipo: "Rifle", isEs: true });
    const filas = [...html.matchAll(/<dt>([^<]+)<\/dt><dd>([^<]+)<\/dd><dd>([^<]+)<\/dd>/g)].map((m) => m.slice(1));
    assert.deepEqual(filas, [
        ["Si tu riven tiene", "Sin bloqueo", "Con bloqueo"],
        ["Ningún stat bueno", "~41k", "-"],
        ["1 bueno y 3 positivos", "~93k", "~28k"],
        ["1 bueno y 2 positivos", "~41k", "~54k"],
        ["2 buenos, 3 positivos y negativo dañino", "~47k", "~34k"],
        ["2 buenos sin negativo dañino, para llegar a 3", "~3.778k", "~590k"],
    ]);
    assert.match(html, /Daño a Punto Débil/);
    assert.equal(tablaCicloHtml({ tipo: "Melee", buscados: ["Multishot"], negOk: [], isEs: true }), "");
});

test("el combinado se queda sin bloquearlo ni doblar el coste, y cuenta si vale como un bueno", () => {
    const extra = { buscados: ["Critical Chance", "Critical Damage"], pesos: { Toxin: 0.9, Heat: 0.9, "Critical Chance": 0.8, "Critical Damage": 0.8 } };
    const gas = pos("Gas");
    assert.ok(costes([gas, Z, R], extra).opciones.sinBloqueo.kuva < costes([Z, R, P], extra).opciones.sinBloqueo.kuva);
    assert.equal(costes([gas, CC, neg("Zoom")], extra).cumple, true);
    assert.equal(costes([gas, CC, neg("Zoom")], { ...extra, pesos: null }).cumple, false);
    const otro = bloque([gas, CC, R, MALO], extra);
    assert.match(otro, /Gas es un stat combinado: se queda al ciclar, con o sin bloqueo/);
});

const PESOS_FUSION = { Toxin: 0.7, Heat: 0.7, "Critical Chance": 0.9, "Critical Damage": 0.9, Multishot: 0.6 };
const OBJ_FUSION = { typeIdx: 0, pesos: PESOS_FUSION, buscados: ["Critical Chance", "Critical Damage", "Multishot"], negOk: ["Zoom"], ciclosHechos: 9 };

test("con las dos fuentes en el riven, combinar ya cumple el objetivo", () => {
    const planes = planesDeFusion({ ...OBJ_FUSION, stats: [pos("Toxin"), pos("Heat"), pos("Crit Chance")] });
    assert.equal(planes[0].resultado, "Gas");
    assert.equal(planes[0].fuentes, null);
    assert.equal(planes[0].cumple, true);
    assert.equal(planes[0].total, 0);
});

test("con una fuente se bloquea hasta que salga la otra y luego se cicla con el combinado fijo", () => {
    const n = poolDeStats(0).length;
    const planes = planesDeFusion({ ...OBJ_FUSION, stats: [pos("Toxin"), pos("Crit Chance")] });
    const gas = planes.find((p) => p.resultado === "Gas");
    assert.equal(gas.fuentes.bloquea, "Toxin");
    assert.deepEqual(gas.fuentes.faltan, [["Heat"]]);
    cerca(gas.fuentes.p, 1 / (n - 1), "2 positivos con Toxin fijo: el otro sale de n-1");
    assert.equal(gas.fuentes.kuva, kuvaEsperada(gas.fuentes.p, 9, true));
    assert.equal(gas.despues.bloquea, null);
    assert.equal(gas.total, gas.fuentes.kuva + gas.despues.kuva);
    assert.equal(gas.cumple, false);
    assert.deepEqual(planesDeFusion({ ...OBJ_FUSION, stats: [pos("Gas"), pos("Toxin")] }), []);
});

const PUNTO_DEBIL = { ...OBJ_FUSION, pesos: { ...PESOS_FUSION, Damage: 0.9, Zoom: 0.1 } };

test("si un combinado sale de dos combinaciones la probabilidad cuenta las dos", () => {
    const n = poolDeStats(0).length;
    const plan = planDeResultado({ typeIdx: 0, ciclosHechos: 9, resultado: "Weak Point Damage", stats: [pos("Damage"), pos("Toxin")] });
    assert.equal(plan.bloquea, "Damage");
    assert.deepEqual(plan.faltan, [["Zoom"], ["Multishot"]]);
    cerca(plan.p, 2 / (n - 1), "con Daño fijo valen Zoom y Multidisparo");
    const dano = planesDeFusion({ ...PUNTO_DEBIL, stats: [pos("Damage"), pos("Toxin")] }).filter((p) => p.resultado === "Weak Point Damage");
    assert.equal(dano.length, 1);
    cerca(dano[0].fuentes.p, 2 / (n - 1), "el plan usa la misma cuenta");
    const municion = planDeResultado({ typeIdx: 0, ciclosHechos: 9, resultado: "Ammo Efficiency", stats: [pos("Magazine Capacity"), pos("Toxin"), pos("Cold")] });
    assert.deepEqual(municion.faltan, [["Reload Speed"], ["Recoil", "Ammo Maximum"]]);
});

test("con las dos combinaciones listas salen las dos debajo del stat, sin señalar una", () => {
    const stats = [pos("Damage"), pos("Multishot"), pos("Zoom")];
    const c = (isEs) => combinarOverlay({ ...PUNTO_DEBIL, buscados: ["Multishot", "Critical Damage", "Damage"], rolls: 9, tipo: "Rifle", isEs, stats })
        .listas.find((l) => l.indice === 9);
    assert.equal(c(true).texto, "Se puede hacer Daño a Punto Débil");
    assert.deepEqual(c(true).vias, ["Daño Base + Zoom", "Daño Base + Multidisparo"]);
    assert.equal(c(false).texto, "You can make Weak Point Damage");
    assert.equal(c(false).vias.length, 2);
});

test("la pantalla separa las dos combinaciones de un mismo stat", () => {
    const c = combinarOverlay({ ...PUNTO_DEBIL, rolls: 9, tipo: "Rifle", isEs: true, objetivo: 10, stats: [pos("Damage"), pos("Toxin")] });
    assert.equal(c.objetivo, 9, "un objetivo guardado con la segunda combinación sigue valiendo");
    assert.equal(c.opciones.filter((o) => o.nombre === "Daño a Punto Débil").length, 1);
    assert.equal(c.paso[0].texto, "Falta Zoom o Multidisparo (con +Daño Base bloqueado)");
    const html = objetivoFusionHtml(c, true);
    assert.match(html, /selected>Daño a Punto Débil · 2 combinaciones · [^<]*falta Zoom o Multidisparo<\/option>/);
    assert.match(html, /<li>Daño Base \+ Zoom<\/li><li>Daño Base \+ Multidisparo<\/li>/);
    const municion = combinarOverlay({ ...PUNTO_DEBIL, rolls: 9, tipo: "Rifle", isEs: true, stats: [pos("Magazine Capacity"), pos("Toxin"), pos("Cold")],
        objetivo: RECETAS_COMBINAR.findIndex((r) => r.resultado === "Ammo Efficiency") });
    assert.equal(municion.paso[0].texto, "Falta Vel. Recarga o (Retroceso + Munición Máxima) (con +Capacidad Cargador bloqueado)");
    const ficha = tablaCicloHtml({ ...RIFLE, negOk: ["Zoom"], buscados: ["Damage", "Critical Damage"], tipo: "Rifle", isEs: true });
    assert.match(ficha, /Daño a Punto Débil<\/strong> = <span[^>]*>Daño Base \+ Zoom<\/span> o <span[^>]*>Daño Base \+ Multidisparo<\/span>/);
});

test("la ficha del riven pinta los costes y los planes de combinar", () => {
    const stats = [pos("Toxin"), pos("Crit Chance")];
    const html = costesCicloHtml({ ...OBJ_FUSION, rolls: 9, tipo: "Rifle", isEs: true, stats });
    assert.match(html, /<summary>Combinar stats<\/summary>[\s\S]*Coste de llegar con un stat combinado/);
    assert.match(html, /Con \+Toxina bloqueado, sacar Calor/);
});

test("el overlay avisa cuando los stats actuales se pueden combinar", () => {
    const c = combinarOverlay({ ...OBJ_FUSION, rolls: 9, tipo: "Rifle", isEs: true,
        stats: [pos("Toxin"), pos("Heat"), pos("Crit Chance")] });
    assert.equal(c.rotulo, "PUEDES COMBINAR");
    assert.deepEqual(c.listas, [{ indice: 0, texto: "Se puede hacer Gas", veredicto: null,
        vias: ["Toxina + Calor"] }]);
    assert.equal(c.titulo, null);
    assert.equal(c.paso, null);
    assert.equal(c.opciones.find((o) => o.indice === 0).estado, "lista");
});

test("con una sola fuente se dicen todos los combinados que quedan a un stat", () => {
    const c = combinarOverlay({ ...OBJ_FUSION, rolls: 9, tipo: "Rifle", isEs: false,
        stats: [pos("Toxin"), pos("Crit Chance")] });
    assert.equal(c.rotulo, "YOU CAN SPLICE");
    assert.deepEqual(c.listas, []);
    const gas = c.opciones.find((o) => o.indice === 0);
    assert.equal(gas.estado, "falta");
    assert.equal(gas.falta, "Heat");
    assert.equal(c.opciones.find((o) => o.indice === 6).estado, "otra");
    assert.deepEqual(c.cerca, [{ texto: "Nothing ready · one stat away: Gas (needs Heat), Corrosive (needs Electric), Viral (needs Cold), Weak Point Critical Chance (needs Zoom or Multishot)", tono: "gris" }]);
});

test("sin nada listo la carta dice lo que tiene a un stat, o que ya lleva un combinado", () => {
    const cerca = (stats) => combinarOverlay({ ...OBJ_FUSION, rolls: 9, tipo: "Rifle", isEs: true, stats }).cerca;
    assert.deepEqual(cerca([pos("Crit Damage"), pos("Damage")]), [{ texto: "Nada listo · a un stat: Daño a Punto Débil (falta Zoom o Multidisparo), Daño de Estado (falta Prob. Estado)", tono: "gris" }]);
    assert.deepEqual(cerca([pos("Puncture"), pos("Punch Through")]), [{ texto: "Nada que combinar", tono: "gris" }]);
    assert.deepEqual(cerca([pos("Gas"), pos("Damage")]), [{ texto: "Ya tiene Gas", tono: "gris" }]);
});

test("con un objetivo elegido cada carta dice qué le falta para llegar", () => {
    const base = { ...OBJ_FUSION, rolls: 9, tipo: "Rifle", isEs: true, objetivo: 3 };
    const falta = combinarOverlay({ ...base, stats: [pos("Electric"), pos("Damage"), pos("Multishot")] });
    assert.equal(falta.titulo, "Buscas: Radiación");
    assert.equal(falta.objetivo, 3);
    assert.equal(falta.paso[0].texto, "Falta Calor (con +Electricidad bloqueado)");
    assert.match(falta.paso[1].texto, /^~\d+ ciclos$/);
    assert.match(falta.paso[2].texto, / kuva$/);

    const lista = combinarOverlay({ ...base, stats: [pos("Heat"), pos("Electric"), pos("Damage")] });
    assert.deepEqual(lista.listas.find((l) => l.indice === 3).veredicto, { texto: "tu objetivo", tono: "verde" });
    assert.equal(lista.paso, null);

    const otra = combinarOverlay({ ...base, stats: [pos("Gas"), pos("Damage")] });
    assert.deepEqual(otra.paso, [{ texto: "ya tiene Gas", tono: "naranja" }]);
    const hecha = combinarOverlay({ ...base, objetivo: 0, stats: [pos("Gas"), pos("Damage")] });
    assert.deepEqual(hecha.paso, [{ texto: "Objetivo cumplido: ya tiene Gas", tono: "verde" }]);

    const lejos = combinarOverlay({ ...base, objetivo: 6, stats: [pos("Electric"), pos("Damage")] });
    assert.equal(lejos.paso[0].texto, "Falta Daño a Corpus + Daño a Grineer");
});

test("un objetivo de otro tipo de arma se ignora", () => {
    const c = combinarOverlay({ ...OBJ_FUSION, rolls: 9, tipo: "Rifle", isEs: true, objetivo: 18,
        stats: [pos("Electric"), pos("Damage")] });
    assert.equal(c.objetivo, null);
    assert.equal(c.titulo, null);
    assert.equal(c.paso, null);
});

test("el selector agrupa los combinados por lo cerca que están y marca el elegido", () => {
    const c = combinarOverlay({ ...OBJ_FUSION, rolls: 9, tipo: "Rifle", isEs: true, objetivo: 3,
        stats: [pos("Toxin"), pos("Electric"), pos("Damage")] });
    const html = objetivoFusionHtml(c, true);
    const grupos = [...html.matchAll(/<optgroup label="([^"]+)">/g)].map((m) => m[1]);
    assert.deepEqual(grupos, ["YA PUEDES COMBINAR", "TE FALTA UN STAT", "RESTO"]);
    assert.match(html, /<option value="">Ninguno<\/option>/);
    assert.match(html, /<option class="lista" value="1">✓ Corrosivo = Toxina \+ Electricidad/);
    assert.match(html, /<option class="falta" value="3" selected>Radiación = Calor \+ Electricidad · falta Calor<\/option>/);
    assert.equal(objetivoFusionHtml(null, true), "");
    assert.equal(objetivoFusionHtml([], false), "");
});

test("con dos cartas el selector toma lo mejor de cada una y dice qué le falta a cada una", () => {
    const base = { ...OBJ_FUSION, rolls: 9, tipo: "Rifle", isEs: true };
    const a = combinarOverlay({ ...base, stats: [pos("Toxin"), pos("Electric"), pos("Damage")] });
    const b = combinarOverlay({ ...base, stats: [pos("Heat"), pos("Damage"), pos("Crit Chance")] });
    const html = objetivoFusionHtml([a, b], true);
    assert.match(html, /<option class="lista" value="1">✓ Corrosivo/);
    assert.match(html, /<option class="falta" value="3">Radiación = Calor \+ Electricidad · falta Calor \/ Electricidad, según el riven<\/option>/);
    assert.match(html, /<option class="falta" value="2">Viral = Toxina \+ Frío · falta Frío<\/option>/);
});

test("cada carta enseña sus combinados listos y su paso hacia el objetivo", () => {
    const c = combinarOverlay({ ...OBJ_FUSION, rolls: 9, tipo: "Rifle", isEs: true, objetivo: 3,
        stats: [pos("Toxin"), pos("Electric"), pos("Damage")] });
    const html = combinarCartaHtml(c);
    assert.match(html, /<div class="riven-combinar-lista"><span>Se puede hacer Corrosivo<\/span><\/div><div class="riven-combinar-paso"><span>Toxina \+ Electricidad<\/span><\/div>/);
    assert.match(html, /<div class="riven-combinar-paso"><span>Falta Calor \(con \+Electricidad bloqueado\)<\/span><strong>~\d+ ciclos · ~[\d.k]+ kuva<\/strong>/);
    const hecha = combinarOverlay({ ...OBJ_FUSION, rolls: 9, tipo: "Rifle", isEs: true, objetivo: 0, stats: [pos("Gas"), pos("Damage")] });
    assert.equal(combinarCartaHtml(hecha), '<div class="riven-combinar-carta"><div class="riven-combinar-paso"><span class="ok">Objetivo cumplido: ya tiene Gas</span></div></div>');
    assert.equal(combinarCartaHtml(null), "");
    assert.equal(combinarCartaHtml(combinarOverlay({ ...OBJ_FUSION, rolls: 9, tipo: "Rifle", isEs: true, stats: [pos("Crit Damage"), pos("Damage")] })),
        '<div class="riven-combinar-carta"><div class="riven-combinar-paso"><span class="tenue">Nada listo · a un stat: Daño a Punto Débil (falta Zoom o Multidisparo), Daño de Estado (falta Prob. Estado)</span></div></div>');
    assert.doesNotMatch(html, /Nada listo/, "con algo listo o un paso no se enseña lo que queda a un stat");
    assert.equal(combinarCartaHtml({ listas: [], paso: null, cerca: null }), "");
});

test("la versión breve del escáner da los costes sin lista de stats ni plegables", () => {
    const html = bloque([CD, Z, R], { breve: true, rotulo: "Nueva" });
    assert.match(html, /Stats y coste de ciclar · Nueva/);
    assert.match(html, /Con bloqueo/);
    assert.doesNotMatch(html, /<details|riven-ciclo-stats/);
});
