import { DIA, fmtTiempo } from "./comun.mjs";
import { CONFIG_V5 } from "./config_v5.mjs";
import { simulaV5 } from "./economia_v5.mjs";

const TARDIOS = {
  juntos: { C2: [2e16, 4e10], I2: [5e17, 4e11], R2: [1.5e19, 4.5e12], L2: [6e20, 6e13] },
  medios: { C2: [2e16, 3e10], I2: [7e17, 2.4e11], R2: [3e19, 2.4e12], L2: [2e21, 2.6e13] },
  lejos: { C2: [2e16, 3e10], I2: [1e18, 2.4e11], R2: [8e19, 2.2e12], L2: [1e22, 2.2e13] },
};
for (const [nombre, tardios] of Object.entries(TARDIOS)) {
  for (const [raiz, divide] of [[3, 5e12], [4, 4e10], [5, 4e8]]) {
    const config = structuredClone(CONFIG_V5);
    for (const [c, [coste, gpm]] of Object.entries(tardios)) Object.assign(config.edificios[c], { coste, gpm });
    config.acero.raiz = raiz;
    config.acero.divide = divide;
    const { r } = simulaV5({ config, dias: 365 });
    console.log(`\n${nombre} raíz ${raiz}`);
    console.log(["C2", "I2", "R2", "L2"].map((c) => `${c} ${fmtTiempo(r.hitos[c])}`).join(" | "), "holl", fmtTiempo(r.hitos.terreno_hollvania));
    console.log("aceros", r.aceros.map((a) => `${(a.t / DIA).toFixed(0)}+${a.gana}`).join(" "));
    console.log("hueco compra", fmtTiempo(r.huecoCompra), "nov120", fmtTiempo(r.huecoNovedad120), "resto", fmtTiempo(r.huecoNovedadResto), `vacías ${r.sesionesVacias}/${r.sesiones}`, "hist365", r.fotos[365].historico.toExponential(1));
  }
}
