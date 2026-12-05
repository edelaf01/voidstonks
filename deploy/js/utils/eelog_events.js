const RE_TIEMPO = /^(\d+\.\d+) /;
const RE_PANTALLA = /Created \/Lotus\/Interface\/(\w+)\.swf/;
const RE_DIALOGO = /Dialog::Create\w*\(description=(.*?), title=/;
const RE_RELIQUIA = /equip (\w+ \w+) Relic(?: \[(\w+)\])? for this mission/;
const RE_REFINA = /^Refine (\w+ \w+) Relic to (\w+)\?/;
const RE_CICLO_RIVEN = /^Are you sure you want to cycle (.+) for ([\d,]+)\?/;
const RE_RELIQUIA_REFINA = /refine and equip (\w+ \w+) Relic\? It will cost (\d+) Void Traces/;
const POR_COSTE = { 25: "EXCEPTIONAL", 50: "FLAWLESS", 100: "RADIANT" };
const RE_MISION = /MissionIntro\.lua: MissionName: (.+)$/;
const RE_FIN_MISION = /EndOfMatch\.lua: Skip ReturnedToShip|GameRulesImpl - changing state from \w+ to SS_ENDED|EOM missionLocationUnlocked=/;
const RE_NIVEL = /GameRulesImpl - changing state from (\w+) to (\w+)/;
const RE_RECOMPENSAS = /(?:ProjectionRewardChoice\.lua|VoidProjections): (Got rewards|Relic reward screen shut down|Missing icon data!|CloseVoidProjectionRewardScreen)/;
const RE_PROPIA = /VoidProjections: \w+ gets reward (\/Lotus\/\S+)/;
const RE_MENU = /(\w+)\.lua: DBG: HudVis ([01])\s*$/;
const RE_MODO_INVENTARIO = /InventoryTest - CurrMode: (.+?)\s*$/;
const RE_REJILLA = /InventoryTest\.lua: PopulateGrid(\(\)| complete)/;
const RE_RESULTADO = /Dialog::SendResult\((\d+)\)/;
const RE_CONSTRUIR = /^Are you sure you want to build '(.+)'\?$/;
const RE_VENDER = /^Are you sure you want to sell (\d+) Items? for ([\d,]+)\?/;
const RE_VENTA_HECHA = /OnSellCompleted\(result=(\w+)/;

export const PANTALLAS = {
  ProjectionRewardChoice: { es: "Elegir recompensa de fisura", en: "Fissure reward choice", contexto: "REWARD" },
  ThemedProjectionManager: { es: "Elegir reliquia", en: "Relic selection" },
  SurvivalReward: { es: "Recompensa de rotación", en: "Rotation reward" },
  InventoryTest: { es: "Inventario", en: "Inventory", contexto: "INVENTORY" },
  TopMenu: { es: "Menú", en: "Menu" },
  LoadOutRedux: { es: "Arsenal", en: "Arsenal" },
  StoreLite: { es: "Mercado", en: "Market" },
  Dialog: { es: "Diálogo", en: "Dialog" },
};

const RUIDO = new Set([
  "FocusGainMessage", "Transmission", "Notifications", "ToolTip", "ChallengePopUp", "ContextAction",
  "UICommonResources", "ProjectionsCountdown", "PortTimerStatus", "RailjackText", "ThemedButtonBar",
  "ThemedContextMenu",
]);

export function parseLinea(linea) {
  const t = Number(RE_TIEMPO.exec(linea)?.[1] ?? NaN);
  const rec = RE_RECOMPENSAS.exec(linea);
  if (rec) {
    if (rec[1] === "Missing icon data!") return { tipo: "tarjeta", t };
    return { tipo: "recompensas", fase: rec[1] === "Got rewards" ? "llenas" : "cerradas", t };
  }
  const modo = RE_MODO_INVENTARIO.exec(linea);
  if (modo) return { tipo: "inventario", modo: modo[1], kiosco: modo[1] === "Selling Prime Parts", t };
  const rejilla = RE_REJILLA.exec(linea);
  if (rejilla) return { tipo: "rejilla", lista: rejilla[1] === " complete", t };
  const resultado = RE_RESULTADO.exec(linea);
  if (resultado) return { tipo: "resultadoDialogo", ok: resultado[1] === "4", t };
  const vendida = RE_VENTA_HECHA.exec(linea);
  if (vendida) return { tipo: "ventaHecha", ok: vendida[1] === "true", t };
  const menu = RE_MENU.exec(linea);
  if (menu) return { tipo: "menu", modulo: menu[1], visible: menu[2] === "1", t };
  const mision = RE_MISION.exec(linea);
  if (mision) return { tipo: "mision", fase: "empieza", nombre: mision[1].trim(), t };
  if (RE_FIN_MISION.test(linea)) return { tipo: "mision", fase: "acaba", t };
  const nivel = RE_NIVEL.exec(linea);
  if (nivel && (nivel[1] === "SS_INVALID" || nivel[2] === "SS_STARTED")) {
    return { tipo: "nivel", nuevo: nivel[1] === "SS_INVALID", empieza: nivel[2] === "SS_STARTED", t };
  }
  const propia = RE_PROPIA.exec(linea);
  if (propia) return { tipo: "propia", ruta: propia[1], t };
  const pantalla = RE_PANTALLA.exec(linea);
  if (pantalla) {
    const swf = pantalla[1];
    if (RUIDO.has(swf)) return null;
    return { tipo: "pantalla", swf, contexto: PANTALLAS[swf]?.contexto || null, t };
  }
  const dialogo = RE_DIALOGO.exec(linea);
  if (!dialogo) return null;
  const reliquia = RE_RELIQUIA.exec(dialogo[1]);
  if (reliquia) return { tipo: "reliquia", nombre: reliquia[1], refinamiento: reliquia[2] || "INTACT", t };
  const refina = RE_REFINA.exec(dialogo[1]);
  if (refina) return { tipo: "refino", nombre: refina[1], refinamiento: refina[2], t };
  const ciclo = RE_CICLO_RIVEN.exec(dialogo[1]);
  if (ciclo) {
    const partes = ciclo[1].trim().split(/\s+/);
    return { tipo: "rivenCiclo", arma: partes.slice(0, -1).join(" "), riven: partes.at(-1), kuva: Number(ciclo[2].replace(/,/g, "")), t };
  }
  const refinada = RE_RELIQUIA_REFINA.exec(dialogo[1]);
  if (refinada) return { tipo: "reliquia", nombre: refinada[1], refinamiento: POR_COSTE[refinada[2]] || "?", t };
  const construir = RE_CONSTRUIR.exec(dialogo[1]);
  if (construir) return { tipo: "construir", nombre: construir[1], t };
  const venta = RE_VENDER.exec(dialogo[1]);
  if (venta) return { tipo: "ventaKiosco", piezas: Number(venta[1]), ducados: Number(venta[2].replace(/,/g, "")), t };
  if (dialogo[1].startsWith("/Lotus/")) return null;
  return { tipo: "dialogo", texto: dialogo[1], t };
}

export function nombrePantalla(swf, lang) {
  return PANTALLAS[swf]?.[lang === "en" ? "en" : "es"] || swf;
}

export function nombreInterno(ruta) {
  return (ruta?.split("/").pop() || "").replace(/([a-z])([A-Z])/g, "$1 $2");
}
