import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const atajosSrc = readFileSync(
  new URL("../deploy/js/ui.components/ui_palette_atajos.js", import.meta.url),
  "utf8",
);

function extraeBloque(src, firma) {
  const ini = src.indexOf(firma);
  assert.notEqual(ini, -1, `no se encuentra ${firma}`);
  let profundidad = 0;
  let i = src.indexOf("{", ini);
  while (i < src.length) {
    if (src[i] === "{") profundidad++;
    else if (src[i] === "}") {
      profundidad--;
      if (!profundidad) return src.slice(ini, i + 1);
    }
    i++;
  }
  assert.fail(`bloque sin cerrar para ${firma}`);
}

function creaEntorno() {
  const body = {
    children: [],
    appendChild(el) {
      el.isConnected = true;
      this.children.push(el);
      return el;
    },
  };

  const creaElemento = (tag) => {
    const attrs = new Map();
    const listeners = new Map();
    const el = {
      tagName: tag.toUpperCase(),
      className: "",
      type: "",
      autocomplete: "",
      value: "",
      isConnected: false,
      focusOpts: null,
      setAttribute(k, v) { attrs.set(k, v); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      addEventListener(tipo, fn) {
        if (!listeners.has(tipo)) listeners.set(tipo, []);
        listeners.get(tipo).push(fn);
      },
      dispara(tipo, evento) {
        for (const fn of listeners.get(tipo) || []) fn(evento);
      },
      focus(opts) {
        el.focusOpts = opts;
        document.activeElement = el;
      },
      remove() {
        body.children = body.children.filter((n) => n !== el);
        el.isConnected = false;
        if (document.activeElement === el) document.activeElement = body;
      },
    };
    return el;
  };

  const previo = creaElemento("button");
  previo.isConnected = true;

  const document = {
    body,
    activeElement: previo,
    createElement: creaElemento,
  };

  const creaNodo = (tag, className, text) => {
    const nodo = document.createElement(tag);
    if (className) nodo.className = className;
    if (text !== undefined) nodo.textContent = text;
    return nodo;
  };

  let resuelve;
  const importarPaleta = () => new Promise((resolve) => {
    resuelve = resolve;
  });

  const cargaPaletaSrc = extraeBloque(atajosSrc, "function cargaPaleta()");
  assert.ok(cargaPaletaSrc.includes('import("./ui_palette.js")'));
  const cargaReemplazada = cargaPaletaSrc.replace('import("./ui_palette.js")', "importarPaleta()");
  const openPaletteSrc = extraeBloque(atajosSrc, "export function openPalette()").replace(/^export\s+/, "");

  const avisos = [];
  const warns = [];
  const llamadas = [];
  const modulo = {
    abrePaleta: (...args) => llamadas.push(args),
  };

  const { openPalette } = new Function(
    "document",
    "TEXTS",
    "state",
    "creaNodo",
    "showToast",
    "console",
    "importarPaleta",
    `let paleta = null;
     let moduloPaleta = null;
     let campoEspera = null;
     const t = () => (TEXTS[state.currentLang] || TEXTS.es).palette || TEXTS.es.palette;
     ${cargaReemplazada}
     ${openPaletteSrc}
     return { openPalette };`,
  )(
    document,
    { es: { errFetch: "Error", palette: { title: "Buscar" } } },
    { currentLang: "es" },
    creaNodo,
    (msg) => avisos.push(msg),
    { warn: (...args) => warns.push(args) },
    importarPaleta,
  );

  return {
    document,
    body,
    previo,
    openPalette,
    llamadas,
    resuelve: () => resuelve(modulo),
  };
}

test("buscador primera carga: el texto tecleado durante la carga llega a abrePaleta", async () => {
  const { document, body, previo, openPalette, llamadas, resuelve } = creaEntorno();

  const carga = openPalette();
  assert.equal(body.children.length, 1);
  const campo = body.children[0];
  assert.equal(campo.className, "palette-espera");
  assert.equal(campo.type, "text");
  assert.equal(campo.autocomplete, "off");
  assert.equal(campo.getAttribute("aria-label"), "Buscar");
  assert.equal(document.activeElement, campo);
  assert.deepEqual(campo.focusOpts, { preventScroll: true });

  campo.value = "relíquia";
  openPalette();
  assert.equal(body.children.length, 1);

  resuelve();
  await carga;

  assert.equal(body.children.length, 0);
  assert.equal(llamadas.length, 1);
  assert.deepEqual(llamadas[0], ["relíquia", previo]);

  openPalette({ type: "click" });
  assert.equal(body.children.length, 0);
  assert.equal(llamadas.length, 2);
  assert.deepEqual(llamadas[1], []);
});

test("buscador primera carga: Escape en el campo provisional cancela la apertura", async () => {
  const { document, body, previo, openPalette, llamadas, resuelve } = creaEntorno();

  const carga = openPalette();
  const campo = body.children[0];
  assert.equal(document.activeElement, campo);
  campo.value = "volt";

  let prevenido = false;
  campo.dispara("keydown", { key: "Escape", preventDefault() { prevenido = true; } });
  assert.equal(prevenido, true);
  assert.equal(body.children.length, 0);
  assert.equal(document.activeElement, previo);

  resuelve();
  await carga;

  assert.equal(llamadas.length, 0);
  assert.equal(document.activeElement, previo);
});
