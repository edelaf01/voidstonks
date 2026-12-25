import { limpiaPregunta } from "./preguntas/motor_preguntas.js";
import { LADO } from "./voidy_paseo.js";

export const PANELES = {
  inventario: { raiz: "#inventory-container", boton: "#inv-toggle-btn", abierto: ".open", lado: "izquierda" },
  fisuras: { raiz: "#best-missions-container", boton: "#mission-toggle-btn", abierto: ".open", lado: "derecha" },
  metas: { raiz: "#goals-panel-container", boton: "#goals-toggle-btn", abierto: ".open", lado: "derecha" },
};

export const RECORRIDOS = {
  relic: [
    { id: "busca", senal: "#relicInput", hueco: 280, hecho: { de: "#relic-contents", es: ":not(.hidden)" } },
    { id: "precio", senal: "#relic-profit-display", espera: { de: "#relic-profit-display", es: ":not(.loading)" } },
    { id: "suma", senal: "#btn-relic-inv-add", pulsa: "#btn-relic-inv-add" },
    {
      id: "fisuras",
      senal: "#mission-toggle-btn",
      hecho: { de: "#best-missions-container", es: ".open" },
      siHecho: { id: "fisurasAbiertas", senal: "#best-missions-container" },
    },
    { id: "pregunta", senal: "#btn-palette-trigger", hecho: { de: "body", es: ".palette-open" } },
  ],
  set: [
    { id: "setBusca", senal: "#setItemInput", hecho: { de: "#setResults", es: ":has(.set-container)" } },
    { id: "setPiezas", senal: "#setResults .component-row" },
    { id: "setReliquias", senal: "#setResults .relic-chip" },
  ],
  riven: [
    { id: "rivenArma", senal: "#rivenWeaponInput", hueco: 280, hecho: { de: "#riven-avg-box", es: '[style*="block"]' } },
    { id: "rivenPrecios", senal: "#riven-avg-box" },
    { id: "rivenTasar", senal: "#btn-riven-grade" },
    { id: "rivenGrafica", senal: "#riven-history-chart-container" },
    { id: "rivenIndice", senal: "#indexSearchInput" },
  ],
  lfg: [
    { id: "lfgActividad", senal: "#lfgActivityInput", hueco: 260 },
    { id: "lfgOpciones", senal: "#lfg-dynamic-options" },
    { id: "lfgJugadores", senal: "#mode-lfg .counter-inline:has(#lfgCountDisplay)" },
    { id: "lfgExtra", senal: "#lfgExtra" },
    { id: "lfgCopiar", senal: "#btn-copy", pulsa: "#btn-copy" },
  ],
  bounties: [
    { id: "farmsMetas", senal: '#mode-bounties .farms-sub-btn[data-subview="goals"]' },
    { id: "farmsContratos", senal: '#mode-bounties .farms-sub-btn[data-subview="bounties"]' },
    { id: "farmsArmas", senal: '#mode-bounties .farms-sub-btn[data-subview="weapons"]' },
    { id: "farmsVendedores", senal: '#mode-bounties .farms-sub-btn[data-subview="traders"]' },
    { id: "farmsSemanales", senal: '#mode-bounties .farms-sub-btn[data-subview="weekly"]' },
  ],
  vosfor: [
    { id: "vosforPacks", senal: "#vos-tab-packs" },
    { id: "vosforBuscar", senal: "#arcaneInput" },
    { id: "vosforColeccion", senal: "#vosfor-packs .vos-pack-head" },
    { id: "vosforCalc", senal: "#vos-tab-calc" },
    { id: "vosforRank", senal: "#vos-tab-rank" },
  ],
  ducat: [
    { id: "ducatBusca", senal: "#ducat-search" },
    { id: "ducatTengo", senal: "#ducat-owned-chip" },
    { id: "ducatSets", senal: "#ducat-sets-chip" },
    { id: "ducatLista", senal: "#ducat-content .duc-summary:not([hidden]), #ducat-content .duc-empty" },
  ],
  tools: [
    { id: "toolsArma", senal: "#md-weapon-picker-host", hueco: 240, pulsa: "#md-weapon-list .dropdown-item" },
    { id: "toolsCritico", senal: "#tools-content .md-params-row" },
    { id: "toolsBonos", senal: "#md-buffs" },
    { id: "toolsResultado", senal: "#md-result" },
  ],
  inventario: [
    { id: "invVista", senal: "#inventory-container .inv-view-selector" },
    { id: "invFiltros", senal: '#relic-inv-controls:not([style*="none"]), #prime-inv-controls:not([style*="none"])' },
    { id: "invLista", senal: '#inventory-list:not([style*="none"]), #inventory-list-parts:not([style*="none"])' },
    { id: "invCopia", senal: "#inventory-container .panel-main-header-refined" },
    { id: "invEscaner", senal: "#scanner-toggle" },
  ],
  fisuras: [
    { id: "fisurasFiltros", senal: "#fissure-filters-toggle" },
    { id: "fisurasArbi", senal: "#fissure-arby-bar" },
    { id: "fisurasLista", senal: "#fissures-list-area" },
    { id: "fisurasRefresca", senal: "#fissure-panel-header" },
  ],
  metas: [
    { id: "metasAnadir", senal: "#gp-search-input", hueco: 240, pulsa: "#gp-search-list .dropdown-item" },
    { id: "metasLista", senal: "#goals-panel-list" },
    { id: "metasVerTodo", senal: "#goals-panel-viewall" },
  ],
  buscador: [
    { id: "buscadorPregunta", senal: "#btn-palette-trigger" },
    { id: "buscadorLfg", senal: "#btn-palette-trigger" },
    { id: "buscadorVoidy", senal: "#btn-palette-trigger" },
    { id: "buscadorAbrir", senal: "#btn-palette-trigger", hecho: { de: "body", es: ".palette-open" } },
  ],
};

const NOMBRES_RECORRIDO = {
  relic: ["reliquia", "reliquias", "relic", "relics"],
  set: ["set", "sets"],
  riven: ["riven", "rivens"],
  lfg: ["lfg"],
  bounties: ["farms"],
  vosfor: ["vosfor"],
  ducat: ["ducados", "ducats"],
  tools: ["herramientas", "tools"],
  inventario: ["inventario", "inventory"],
  fisuras: ["fisuras", "fissures"],
  metas: ["metas", "goals"],
  buscador: ["buscador", "search"],
};

const DESTINO_PATRONES = [
  /^(?:(?:quiero|ver|el|un|una|a|the) )*(?:tutorial|recorrido|tour) (?:(?:de|del|sobre|for|of|about) )?(.+)$/,
  /^(.+) (?:tutorial|recorrido|tour)$/,
  /^(?:(?:me )?(?:ensename|ensenas|ensena|muestrame) (?:a usar|como se usa|como funciona)|como (?:se usa|funciona|uso)|(?:can you )?(?:show|teach) me (?:how to use|to use|how)|how (?:do i |to )?use|how does) (.+?)(?: works?)?$/,
  /^(?:(?:me )?(?:ensename|ensenas|ensena|muestrame)|(?:can you )?(?:show|teach) me) ((?:.+ )?(?:pestana|panel|tab|apartado|seccion)(?: .+)?)$/,
];

function buscaNombre(trozo) {
  const nombre = trozo
    .replace(/^(?:(?:el|la|los|las|un|una|a|the) )?(?:(?:pestana|panel|tab|apartado|seccion) (?:(?:de|del|of) )?(?:(?:el|la|los|las|the) )?)?/, "")
    .replace(/ (?:pestana|panel|tab)$/, "")
    .trim();
  if (nombre.length < 3 || nombre.includes(" ")) return null;
  return Object.entries(NOMBRES_RECORRIDO).find(([, nombres]) => nombres.some((n) => n.startsWith(nombre)))?.[0] || null;
}

export function destinoRecorrido(texto) {
  const limpio = limpiaPregunta(texto);
  if (!limpio) return null;
  for (const patron of DESTINO_PATRONES) {
    const hallado = patron.exec(limpio);
    if (!hallado) continue;
    const destino = buscaNombre(hallado[1]);
    if (destino) return destino;
  }
  return null;
}

const PETICION = new RegExp(
  "^((quiero |ver |el |un |a |the )*(tutorial|recorrido|tour)|ensename|muestrame" +
    "|(me )?(ensename|ensenas|ensena|muestrame) (a usar (esto|la app|la pagina|voidstonks)|como (se usa|funciona)( esto)?|esto|esta pestana|la app|la pagina)" +
    "|como (se usa|funciona|uso) (esto|la app|la pagina|voidstonks|esta pestana)" +
    "|(can you )?(show|teach) me( around|( how)? to use (this|voidstonks)| how (this|it) works| this( tab)?)?" +
    "|how (do i|to) use (this|voidstonks|this tab)|how does this work)$",
);

const PETICION_ROPA = new RegExp(
  "^((quiero|puedo|como|how do i|how to|how can i|can i|i want to) )*(personalizar?|vestir|viste|visto|vestidor|ropa|disfra(z|ces|zar)|sombreros?|accesorios" +
    "|(cambia|cambiar|cambio|poner|pon) (de |la |el )?(ropa|sombrero)|customi[sz]e|wardrobe|outfits?|clothes|hats?|accessories|dress( up)?|change (the )?(clothes|outfit|hat))" +
    "( (a|de|del|para|for|of|to))?( voidys?)?$|^voidys? (ropa|outfits?|clothes|hats?|wardrobe)$",
);

const PALABRAS_RECORRIDO = [["tutorial", 3], ["tour", 3], ["recorrido", 4]];

export function completaRecorrido(texto) {
  const limpio = limpiaPregunta(texto);
  return PALABRAS_RECORRIDO.find(([palabra, minimo]) => limpio.length >= minimo && palabra.startsWith(limpio))?.[0];
}

export const pideRecorrido = (texto) => PETICION.test(limpiaPregunta(texto));

export const pideRopa = (texto) => PETICION_ROPA.test(limpiaPregunta(texto));

export function creaRecorrido(pasos, { seVe, cumple, escucha, aguarda, pinta, celebra, acaba }) {
  let i = -1;
  let turno = 0;
  let olvida = null;

  function sale() {
    turno += 1;
    olvida?.();
    olvida = null;
  }

  function elige(paso) {
    const queda = paso.hecho && cumple(paso.hecho) ? paso.siHecho : paso;
    return queda && seVe(queda.senal) ? queda : null;
  }

  async function logra() {
    sale();
    const mio = turno;
    await celebra();
    if (mio !== turno) return;
    const { espera, senal } = pasos[i + 1] || {};
    const listo = () => cumple(espera) && seVe(senal);
    if (!espera || listo()) sigue();
    else olvida = aguarda(listo, sigue);
  }

  function sigue() {
    sale();
    while (++i < pasos.length) {
      const paso = elige(pasos[i]);
      if (!paso) continue;
      olvida = escucha(paso, logra);
      pinta(paso, { n: i + 1, m: pasos.length });
      return;
    }
    acaba();
  }

  return { sigue, sale };
}

export function sitiosJunto(r, { ancho, techo, suelo }) {
  const abajo = [0.5, 0.3, 0.7, 0.1, 0.9].map((parte) => ({ x: ancho * parte - LADO / 2, y: suelo - LADO }));
  const centro = r && (r.left + r.right - LADO) / 2;
  const cerca = r ? [
    { x: r.left - LADO - 4, y: Math.min(r.bottom, suelo) - LADO },
    { x: r.right + 4, y: Math.min(r.bottom, suelo) - LADO },
    { x: centro, y: r.top - LADO },
    { x: centro, y: r.bottom + 4 },
  ] : [];
  return [...cerca.map((p) => ({ ...p, junto: true })), ...abajo.map((p) => ({ ...p, junto: false }))]
    .map(({ x, y, junto }) => ({ x: Math.round(x), y: Math.round(y), junto }))
    .filter(({ x, y }) => x >= 0 && x + LADO <= ancho && y >= techo && y + LADO <= suelo);
}

export const seTocan = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
