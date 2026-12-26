import { posix } from "node:path";

const HOJA = /[ \t]*<link rel="stylesheet" href="([^"?#:]+\.css)(?:\?v=[^"]*)?"\s*\/?>\s*?\n/g;
const URL_CSS = /url\(\s*(["']?)(?![a-z][a-z\d+.-]*:|\/|#)([^"')]+)\1\s*\)/gi;
const IMPORT_ESTATICO = /(?:^|[;}\s])(?:import|export)(?:[^"'();]*?from)?\s*["']([^"'?]+)(?:\?v=[^"']*)?["']/g;

export function juntaHojas(html, hojas, salida) {
    const enlaces = [...html.matchAll(HOJA)];
    if (enlaces.length < 2) return null;
    const inicio = enlaces[0].index;
    const ultimo = enlaces.at(-1);
    const fin = ultimo.index + ultimo[0].length;
    if (enlaces.map((m) => m[0]).join("") !== html.slice(inicio, fin)) {
        throw new Error("hay algo entre las hojas de estilo: juntarlas cambiaría el orden");
    }
    const css = enlaces.map(([, ruta]) => {
        const texto = hojas.get(ruta);
        if (texto === undefined) throw new Error(`falta la hoja ${ruta}`);
        return texto.replace(URL_CSS, (_, comilla, destino) => {
            const desdeRaiz = posix.join(posix.dirname(ruta), destino);
            return `url(${comilla}${posix.relative(posix.dirname(salida), desdeRaiz)}${comilla})`;
        });
    }).join("");
    return { css, rutas: enlaces.map(([, ruta]) => ruta), html: `${html.slice(0, inicio)}  <link rel="stylesheet" href="${salida}" />\n${html.slice(fin)}` };
}

export function grafoEstatico(entrada, modulos) {
    const vistos = new Set([entrada]);
    for (const ruta of vistos) {
        for (const [, ref] of (modulos.get(ruta) ?? "").matchAll(IMPORT_ESTATICO)) {
            const destino = posix.join(posix.dirname(ruta), ref);
            if (modulos.has(destino)) vistos.add(destino);
        }
    }
    vistos.delete(entrada);
    return [...vistos];
}

export function ponPrecargas(html, rutas, entrada) {
    const marca = html.lastIndexOf(`<script type="module" src="${entrada}`);
    if (marca < 0) throw new Error(`index.html no carga ${entrada} como módulo`);
    if (!rutas.length) return html;
    const guion = `<script>for(const h of ${JSON.stringify(rutas)}){const l=document.createElement("link");l.rel="modulepreload";l.href=h;document.head.append(l)}</script>`;
    return `${html.slice(0, marca)}${guion}\n  ${html.slice(marca)}`;
}
