import fs from "node:fs";
import { DIA, fmtTiempo, HORA, iteraSesiones, MIN, PERFILES } from "./comun.mjs";

const fuente = fs.readFileSync(process.argv[2], "utf8");
const galletas = [];
for (const linea of fuente.split("\n")) {
  const m = linea.match(/NewUpgradeCookie\(\{.*?power:\s*([\d.]+),\s*price:\s*([\d*]+)\}/);
  if (!m || /locked:1|require:/.test(linea)) continue;
  const precio = m[2].split("*").reduce((a, b) => a * Number(b), 1);
  if (precio >= 1e5) galletas.push({ precio, mult: 1 + Number(m[1]) / 100 });
}
galletas.sort((a, b) => a.precio - b.precio);

const NOMBRES = ["Cursor", "Abuela", "Granja", "Mina", "Fábrica", "Banco", "Templo", "Torre", "Envío", "Alquimia", "Portal", "Máquina del tiempo", "Antimateria", "Prisma", "Azar", "Fractal", "Consola", "Universo", "Córtex", "Tú"];
const COSTE = [15, 100, 1100, 12000, 130000, 1.4e6, 2e7, 3.3e8, 5.1e9, 7.5e10, 1e12, 1.4e13, 1.7e14, 2.1e15, 2.6e16, 3.1e17, 7.1e19, 1.2e22, 1.9e24, 5.4e26];
const CPS = [0.1, 1, 8, 47, 260, 1400, 7800, 44000, 2.6e5, 1.6e6, 1e7, 6.5e7, 4.3e8, 2.9e9, 2.1e10, 1.5e11, 1.1e12, 8.3e12, 6.4e13, 5.1e14];
const PIDE = [1, 5, 25, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600];
const PRECIO_NIVEL = [10, 50, 500, 5e4, 5e6, 5e8, 5e11, 5e14, 5e17, 5e20, 5e24, 5e28, 5e32, 5e36, 5e40];
const GATITOS = [[9e6, 0.1, 13], [9e9, 0.125, 25], [9e13, 0.15, 50], [9e16, 0.175, 75], [9e20, 0.2, 100], [9e23, 0.2, 125], [9e26, 0.2, 150], [9e29, 0.2, 175], [9e32, 0.2, 200]];

function simula({ sesiones, dias, bonoPresente }) {
  const n = NOMBRES.map(() => 0);
  const nivel = NOMBRES.map(() => 0);
  const abuelas = new Set();
  let galletasCompradas = 0;
  let gatitos = 0;
  let banco = 0;
  let vida = 0;
  let t = 0;
  let ultima = 0;
  const hitos = {};
  const novedades = [];
  const huecos = { compra: 0 };
  const anota = (id) => {
    if (hitos[id] === undefined) hitos[id] = t;
  };

  const logros = (cps) => {
    let a = 0;
    for (const x of n) a += x >= 1 ? 1 + Math.floor(x / 50) : 0;
    return a + Math.max(0, Math.floor(Math.log10(vida + 1))) + Math.max(0, Math.floor(Math.log10(cps + 1)));
  };
  let ultimoCps = 0;
  const cps = () => {
    let total = 0;
    for (let i = 0; i < n.length; i++) {
      let u = CPS[i] * 2 ** nivel[i];
      if (i === 0) {
        const otros = n.reduce((a, b) => a + b, 0) - n[0];
        const dedos = [0, 0, 0, 0, 0.1, 0.5, 5, 50, 100, 500, 1000, 1e4, 1e5, 1e6, 1e7];
        u = 0.1 * 2 ** Math.min(3, nivel[0]) + otros * dedos.slice(0, nivel[0] + 1).reduce((a, b) => a + b, 0) * 0.5;
      }
      if (i === 1) u *= 2 ** abuelas.size;
      if (i > 1 && abuelas.has(i)) u *= 1 + (n[1] * 0.01) / (i - 1);
      total += n[i] * u;
    }
    let m = 1;
    for (let k = 0; k < galletasCompradas; k++) m *= galletas[k].mult;
    const leche = logros(ultimoCps) * 0.04;
    for (let k = 0; k < gatitos; k++) m *= 1 + leche * GATITOS[k][1];
    return total * m;
  };

  const opciones = () => {
    const ops = [];
    for (let i = 0; i < n.length; i++) {
      if (i > 1 && vida < COSTE[i] * 0.5) break;
      ops.push({ coste: COSTE[i] * 1.15 ** n[i], hace: () => n[i]++, deshace: () => n[i]--, id: `edificio${i}`, i });
      const s = nivel[i];
      if (s < PIDE.length && n[i] >= PIDE[s]) {
        const coste = i === 0 ? [100, 500, 1e4, 1e5, 1e7, 1e8, 1e9, 1e10, 1e13, 1e16, 1e19, 1e22, 1e25, 1e28, 1e31][s] : COSTE[i] * PRECIO_NIVEL[s];
        ops.push({ coste, hace: () => nivel[i]++, deshace: () => nivel[i]--, id: "mejora" });
      }
      if (i > 1 && !abuelas.has(i) && n[i] >= 15 && n[1] >= 1) ops.push({ coste: COSTE[i] * 50, hace: () => abuelas.add(i), deshace: () => abuelas.delete(i), id: "mejora" });
    }
    const g = galletas[galletasCompradas];
    if (g && vida >= g.precio / 20) ops.push({ coste: g.precio, hace: () => galletasCompradas++, deshace: () => galletasCompradas--, id: "mejora" });
    const k = GATITOS[gatitos];
    if (k && logros(ultimoCps) >= k[2]) ops.push({ coste: k[0], hace: () => gatitos++, deshace: () => gatitos--, id: "mejora" });
    return ops;
  };

  const clics = () => (t < 15 * MIN ? 6 * Math.max(1, 2 ** Math.min(3, nivel[0])) : 0);
  const avanza = (ms, presente) => {
    const r = (ultimoCps * (presente ? 1 + (t > 10 * MIN ? bonoPresente : 0) : 1) + (presente ? clics() : 0)) * (ms / 1000);
    banco += r;
    vida += r;
    t += ms;
    for (const [id, x] of [["1e6 galletas", 1e6], ["1e9 galletas", 1e9], ["1e12 galletas", 1e12], ["prestigio 1", 1e12], ["prestigio 10", 1e15], ["prestigio 100", 1e18], ["prestigio 365", 4.86e19], ["prestigio 1000", 1e21]]) if (vida >= x) anota(id);
  };

  for (const { ini, fin } of sesiones) {
    while (t < ini) avanza(Math.min(ini - t, 10 * MIN), false);
    while (t < fin) {
      ultimoCps = cps();
      const ritmo = ultimoCps + clics() + 1e-9;
      let mejor = null;
      for (const op of opciones()) {
        op.hace();
        const d = cps() - ultimoCps;
        op.deshace();
        if (d <= 0) continue;
        op.nota = Math.max(0, op.coste - banco) / ritmo + op.coste / d;
        if (!mejor || op.nota < mejor.nota) mejor = op;
      }
      if (mejor && banco >= mejor.coste) {
        banco -= mejor.coste;
        mejor.hace();
        if (mejor.i !== undefined && n[mejor.i] === 1) {
          anota(NOMBRES[mejor.i]);
          novedades.push(t);
        }
        if (mejor.id === "mejora") novedades.push(t);
        huecos.compra = Math.max(huecos.compra, t - ultima);
        ultima = t;
        ultimoCps = cps();
        continue;
      }
      const espera = mejor ? ((mejor.coste - banco) / ritmo) * 1000 : MIN;
      avanza(Math.max(200, Math.min(espera, MIN, fin - t)), true);
    }
  }
  void dias;
  return { hitos, unidades: Object.fromEntries(NOMBRES.map((x, i) => [x, n[i]])), novedades: novedades.length, huecoCompra: huecos.compra, vida };
}

const casos = {
  "siempre delante, con doradas": { sesiones: [{ ini: 0, fin: 14 * DIA }], dias: 14, bonoPresente: 0.7 },
  "siempre delante, sin doradas": { sesiones: [{ ini: 0, fin: 14 * DIA }], dias: 14, bonoPresente: 0 },
  "abierto siempre, compra en 3 ratos": { sesiones: iteraSesiones({ ...PERFILES.normal, primera: 60 }, 60), dias: 60, bonoPresente: 0.7 },
};
const salida = {};
for (const [id, c] of Object.entries(casos)) {
  const r = simula(c);
  salida[id] = r;
  console.log(`\n${id}: hueco máximo entre compras ${fmtTiempo(r.huecoCompra)}, vida ${r.vida.toExponential(2)}`);
  console.log(Object.entries(r.hitos).map(([k, v]) => `${k} ${fmtTiempo(v)}`).join(" | "));
  console.log(JSON.stringify(r.unidades));
}
void HORA;
console.log("galletas leídas", galletas.length);
fs.writeFileSync(new URL("referencia_cc.json", import.meta.url), JSON.stringify(salida, null, 1));
