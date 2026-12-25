import { limpiaPregunta } from "../utils/preguntas/motor_preguntas.js";
import { NODOS_DE } from "../utils/preguntas/farmeo_datos.js";
import { esTema } from "./adversarios.service.js";
import { preguntaVisible, preguntasDe, textosPreguntas, tieneRespuesta } from "./preguntas.service.js";

const MAX_SUGERENCIAS = 6;
const MIN_LETRAS = 2;

function empiezanPor(texto) {
  const escrito = limpiaPregunta(texto);
  return textosPreguntas().montadas.filter((m) => {
    const inicio = limpiaPregunta(m.texto);
    return inicio !== escrito && (inicio.startsWith(escrito) || limpiaPregunta(m.rotulo).startsWith(escrito));
  });
}

export function sugiere(motor, texto, r = motor.entiende(texto)) {
  if (limpiaPregunta(texto).length < MIN_LETRAS) return { preguntas: [], montadas: [] };
  const preguntas = [];
  const pon = (q, o, siempre = false) => {
    if (preguntas.length >= MAX_SUGERENCIAS || preguntas.some((x) => x.q === q && (x.o.n === o.n || esTema(q)))) return;
    if (siempre || tieneRespuesta(q, o)) preguntas.push({ q, o });
  };
  if (r.estado === "ok" && r.pregunta) pon(preguntaVisible(r.tipo, r.objs[0]), r.objs[0], true);
  const { tipo, objs } = r.tipo === "fisuras" || r.tipo === "lfg" ? r : motor.completa(texto);
  const todos = [...r.objs, ...objs.filter((o) => !r.objs.some((x) => x.n === o.n))];
  const pedida = r.objs.length ? r.tipo : tipo;
  if (r.pregunta && r.estado !== "ok") for (const o of r.objs.length ? r.objs : todos) pon(preguntaVisible(pedida, o), o);
  for (const o of todos.slice(0, r.pregunta ? 1 : 2)) for (const q of preguntasDe(o)) if (!esTema(q) || q === o.n) pon(q, o);
  for (const o of todos.slice(1)) pon(preguntaVisible(r.pregunta ? pedida : "donde", o), o);
  if (todos.length) for (const q of preguntasDe(todos[0])) pon(q, todos[0]);
  if (preguntas.length) return { preguntas, montadas: [] };
  const montadas = empiezanPor(texto);
  if (r.motivo === "sin_objeto" && tipo === "donde") for (const n of Object.keys(NODOS_DE)) pon("hay", { n, k: "recurso" });
  return { preguntas, montadas };
}
