import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

let tiendas = null;
globalThis.fetch = async (url) => {
  const ruta = String(url);
  if (tiendas && ruta.includes("lich_weapons")) return { ok: true, status: 200, headers: new Headers(), json: async () => tiendas, text: async () => JSON.stringify(tiendas) };
  if (!ruta.startsWith("assets/")) return { ok: false, status: 404, headers: new Headers(), json: async () => null, text: async () => "" };
  const texto = fs.readFileSync(new URL(`../deploy/${ruta.split("?")[0]}`, import.meta.url), "utf8");
  return { ok: true, status: 200, headers: new Headers(), json: async () => JSON.parse(texto), text: async () => texto };
};

const { state } = await import("../deploy/js/state.js");
const { FRASES_ENLACE, OBJETOS_TEXTS } = await import("../deploy/js/assets/objetos_texts.js");
const { FARMEO_TEXTS } = await import("../deploy/js/assets/farmeo_texts.js");
const { ORIGENES, RELACIONADOS } = await import("../deploy/js/utils/preguntas/adversarios_datos.js");
const { creaEnlazador } = await import("../deploy/js/services/enlaces.service.js");
const { objetoDe, preguntaVisible, preparaPreguntas, respondePregunta, textosPreguntas, tieneRespuesta } = await import("../deploy/js/services/preguntas.service.js");
const { sugiere } = await import("../deploy/js/services/sugerencias.service.js");

state.allRelicNames = ["Requiem ETERNA", "Axi A24"];
state.setsDatabase = { "Rhino Prime": ["Rhino Prime Blueprint", "Rhino Prime Chassis Blueprint"] };
state.itemsDatabase = { "Rhino Prime Chassis Blueprint": [{ relic: "Axi A24" }] };
const motor = await preparaPreguntas();
const { recursos } = JSON.parse(fs.readFileSync(new URL("../deploy/assets/json/fuentes_objetos.json", import.meta.url)));

async function enlacesDe(q, o) {
  const r = await respondePregunta(q, o);
  const enlaza = creaEnlazador(q, o);
  const trozos = [
    ...r.lineas.flatMap((l) => enlaza(l)),
    ...r.bloques.flatMap((b) => b.filas.flatMap((f) => [...enlaza(f.n, { fila: true, familia: f.familia, objeto: f.objeto }), ...(f.v ? enlaza(f.v, { fila: true }) : [])])),
    ...(r.nota ? enlaza(r.nota) : []),
  ];
  return trozos.filter((x) => x.texto);
}

const preguntas = () => [
  ...Object.keys(RELACIONADOS).map((n) => [n, { n, k: "tema" }]),
  ...[...Object.keys(ORIGENES), ...Object.keys(OBJETOS_TEXTS.es), ...Object.keys(recursos)].map(objetoDe).filter(Boolean).map((o) => [preguntaVisible("donde", o), o]),
  ["recursos", { n: "Rhino", k: "warframe" }],
  ["faltan", { n: "Rhino Prime", k: "set" }],
].filter(([q, o]) => tieneRespuesta(q, o));

function conDatos(r, aviso) {
  const t = textosPreguntas();
  const vacias = [t.sinFuente, t.sinPrecio, FARMEO_TEXTS[state.currentLang].sinReceta, t.sinReliquia, t.nadie, t.sinVendedor];
  const filas = r.bloques.flatMap((b) => b.filas);
  const dichos = [...r.lineas, ...filas.flatMap((f) => [f.n, f.v, f.nota])].filter(Boolean);
  assert.equal(r.sinDato, false, aviso);
  assert.ok(filas.length || r.lineas.length, `${aviso}: vacía`);
  assert.ok(dichos.some((x) => !vacias.includes(x)), `${aviso}: solo dice que no hay datos`);
}

async function primeraRespuesta(texto) {
  const [primera] = sugiere(motor, texto).preguntas;
  assert.ok(primera, `${texto}: sin sugerencia`);
  return { ...primera, r: await respondePregunta(primera.q, primera.o) };
}

const ADVERSARIO = Object.keys(ORIGENES).filter((n) => /\b(Tenet|Kuva|Coda) /.test(n));
const FORMAS = {
  es: ["{n}", "como consigo {n}", "que es {n}", "cuanto vale {n}", "que recursos pide {n}", "como fabrico {n}"],
  en: ["{n}", "how do i get {n}", "what is {n}", "how much is {n}", "{n} price", "{n} resources"],
};

test("Tenet Grigori dice quién la vende y el bonus de la tanda, y calla la tanda caducada", async () => {
  const tanda = (end) => ({ vendors: [{ key: "glast", end, weapons: [{ name: "Tenet Grigori", bonus: { element: "Cold", percent: 27.5 } }] }] });
  state.currentLang = "es";
  try {
    for (const texto of ["grigori", "cuanto vale grigori", ...FORMAS.es.map((f) => f.replace("{n}", "tenet grigori"))]) {
      tiendas = tanda(Date.now() + 86400000);
      const { o, r } = await primeraRespuesta(texto);
      assert.equal(o.n, "Tenet Grigori", texto);
      assert.deepEqual(r.bloques[0].filas, [{ n: "Ergo Glast, en cualquier repetidor", v: "40 Holollaves Corruptas" }], texto);
      assert.match(r.bloques[1].filas[0].v, /27,5 %/);
    }
    tiendas = tanda(Date.now() - 3600000);
    assert.equal((await respondePregunta("como", objetoDe("Tenet Grigori"))).bloques.length, 1);
  } finally {
    tiendas = null;
  }
});

test("todas las armas Tenet, Kuva y Coda responden con datos se pregunte como se pregunte", async () => {
  assert.equal(ADVERSARIO.length, 51);
  for (const [idioma, formas] of Object.entries(FORMAS)) {
    state.currentLang = idioma;
    for (const n of ADVERSARIO) {
      for (const forma of formas) {
        const texto = forma.replace("{n}", n);
        const { o, r } = await primeraRespuesta(texto);
        assert.equal(o.n, n, texto);
        conDatos(r, texto);
      }
      const { cerca } = motor.entiende(`${n} riven`);
      assert.ok(cerca.some((x) => x.n === n), `${n} riven`);
    }
  }
});

test("la respuesta de la Hermana enlaza la corona y las armas Tenet en los dos idiomas", async () => {
  const o = { n: "hermana", k: "tema" };
  for (const [idioma, corona] of [["es", "Corona Granum Zenith"], ["en", "Zenith Granum Crown"]]) {
    state.currentLang = idioma;
    const enlaces = await enlacesDe("hermana", o);
    assert.deepEqual(enlaces.find((x) => x.texto === corona), { texto: corona, q: "como", o: { n: "Zenith Granum Crown", k: "recurso" } });
    assert.equal(enlaces.find((x) => x.texto === "Exec").o.n, "Tenet Exec");
  }
});

test("todo lo enlazado tiene respuesta y nada se enlaza a sí mismo", async () => {
  for (const idioma of ["es", "en"]) {
    state.currentLang = idioma;
    for (const [q, o] of preguntas()) {
      for (const x of await enlacesDe(q, o)) {
        assert.ok(x.q !== q || x.o.n !== o.n, `${q} ${o.n} se enlaza a sí mismo`);
        if (x.q !== "precio") conDatos(await respondePregunta(x.q, x.o), `${o.n}: ${x.texto}`);
      }
    }
  }
});

test("cada frase con enlace lleva a algo que existe", () => {
  for (const { objetos, temas } of Object.values(FRASES_ENLACE)) {
    for (const [frase, n] of Object.entries(objetos)) assert.ok(objetoDe(n) && tieneRespuesta("donde", objetoDe(n)), frase);
    for (const [frase, n] of Object.entries(temas)) assert.ok(n in RELACIONADOS, frase);
  }
});

test("una palabra suelta dentro de otra no se enlaza, y escribir la corona lleva a la corona", () => {
  state.currentLang = "en";
  const enlaza = creaEnlazador("lich", { n: "lich", k: "tema" });
  assert.deepEqual(enlaza("Railjacks, Formation"), ["Railjacks, Formation"]);
  for (const texto of ["how do i get a zenith granum crown", "corona granum zenith"]) assert.equal(motor.entiende(texto).objs[0].n, "Zenith Granum Crown");
});
