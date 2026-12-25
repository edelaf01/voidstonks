const conFuente = (familia, nombres, ...fuentes) => nombres.map((n) => [`${familia} ${n}`, fuentes]);
const deBaro = (nombre, creditos, ducados, ...otras) => [nombre, [["baro", creditos, ducados], ...otras]];

export const ORIGENES = Object.fromEntries([
  ...conFuente("Kuva", ["Ayanga", "Brakk", "Bramma", "Chakkhurr", "Drakgoon", "Ghoulsaw", "Grattler", "Hek", "Hind", "Karak", "Kohm", "Kraken", "Nukor", "Ogris", "Quartakk", "Seer", "Shildeg", "Sobek", "Tonkor", "Twin Stubbas", "Zarr"], ["lich"]),
  ...conFuente("Tenet", ["Arca Plasmor", "Cycron", "Detron", "Diplos", "Envoy", "Flux Rifle", "Glaxion", "Plinx", "Quanta", "Spirex", "Tetra"], ["hermana"]),
  ...conFuente("Tenet", ["Agendus", "Exec", "Ferrox", "Grigori", "Livia"], ["glast"]),
  ...conFuente("Coda", ["Bassocyst", "Bubonico", "Catabolyst", "Caustacyst", "Hema", "Hirudo", "Mire", "Motovore", "Pathocyst", "Pox", "Sporothrix", "Synapse", "Tysis"], ["eleanor"]),
  ["Dual Coda Torxica", [["eleanor"]]],
  deBaro("Prisma Angstrum", 210000, 475),
  ["Prisma Burst Laser", [["shade", 300000, 500]]],
  deBaro("Prisma Dual Cleavers", 200000, 490),
  deBaro("Prisma Dual Decurions", 175000, 525),
  deBaro("Prisma Gorgon", 50000, 600),
  deBaro("Prisma Grakata", 100000, 610),
  deBaro("Prisma Grinlok", 220000, 500),
  deBaro("Prisma Lenz", 200000, 575),
  deBaro("Prisma Machete", 200000, 400),
  deBaro("Prisma Obex", 175000, 500),
  deBaro("Prisma Ohma", 175000, 450),
  deBaro("Prisma Skana", 175000, 510),
  deBaro("Prisma Tetra", 50000, 400),
  deBaro("Prisma Twin Gremlins", 220000, 500),
  deBaro("Glaxion Vandal", 250000, 475),
  deBaro("Opticor Vandal", 550000, 650, ["termia"]),
  deBaro("Prova Vandal", 250000, 410),
  deBaro("Quanta Vandal", 300000, 450),
  deBaro("Supra Vandal", 275000, 500),
  deBaro("Halikar Wraith", 350000, 450),
  deBaro("Machete Wraith", 250000, 410),
  deBaro("Viper Wraith", 75000, 400),
  deBaro("Vulkar Wraith", 300000, 450),
  deBaro("Ignis Wraith", 250000, 550, ["dojo"], ["alijos"], ["stardays"]),
  ["Braton Vandal", [["embestida"]]],
  ["Lato Vandal", [["embestida"]]],
  ["Imperator Vandal", [["fomoriano"]]],
  ["Spectra Vandal", [["alijos"]]],
  ["Gorgon Wraith", [["razorback"]]],
  ["Furax Wraith", [["cetus"], ["dogdays"]]],
  ...["Dera Vandal", "Snipetron Vandal", "Karak Wraith", "Latron Wraith", "Strun Wraith", "Twin Vipers Wraith"].map((n) => [n, [["invasion"]]]),
]);

export const TEMAS_DE_FUENTE = { lich: ["lich", "progenitor", "valencia"], hermana: ["hermana", "progenitor", "valencia"], glast: ["valencia"], eleanor: ["coda", "valencia"], invasion: ["invasiones"] };
export const FUENTES_FIJAS = ["embestida", "alijos", "cetus", "dojo"];
export const RELACIONADOS = {
  lich: ["progenitor", "murmullos", "requiem", "final"],
  hermana: ["progenitor", "murmullos", "requiem", "final"],
  coda: ["antivirus", "valencia", "final"],
  progenitor: ["valencia", "lich", "hermana"],
  valencia: ["progenitor"],
  requiem: ["orden", "murmullos", "oull"],
  murmullos: ["orden", "requiem"],
  orden: ["murmullos", "oull", "requiem"],
  oull: ["orden", "requiem"],
  antivirus: ["coda", "final"],
  final: ["orden", "antivirus", "valencia"],
  wraith: ["invasiones", "vandal"],
  vandal: ["invasiones", "wraith"],
  invasiones: ["wraith", "vandal"],
};

export const PROGENITORES = {
  impact: ["Baruuk", "Dante", "Gauss", "Grendel", "Rhino", "Sevagoth", "Sirius & Orion", "Wukong", "Zephyr"],
  heat: ["Chroma", "Ember", "Inaros", "Jade", "Kullervo", "Nezha", "Protea", "Temple", "Uriel", "Vauban", "Wisp"],
  cold: ["Frost", "Gara", "Hildryn", "Koumei", "Narin", "Revenant", "Styanax", "Titania", "Trinity"],
  electricity: ["Banshee", "Brysko", "Caliban", "Excalibur", "Follie", "Gyre", "Limbo", "Nova", "Valkyr", "Volt"],
  toxin: ["Atlas", "Dagath", "Ivara", "Khora", "Nekros", "Nidus", "Nokko", "Oberon", "Oraxia", "Saryn"],
  magnetic: ["Citrine", "Cyte-09", "Harrow", "Hydroid", "Lavos", "Mag", "Mesa", "Xaku", "Yareli"],
  radiation: ["Ash", "Equinox", "Garuda", "Loki", "Mirage", "Nyx", "Octavia", "Qorvex", "Voruna"],
};

const ELEMENTOS = "elemento element elemental impacto impact calor heat fuego fire frio cold hielo electricidad electricity electrico electric toxina toxin veneno magnetico magnetic radiacion radiation";
export const CLAVES_TEMA = {
  lich: "lich liches lichs larva larvas larvling larvlings kuva",
  hermana: "hermana hermanas sister sisters parvos tenet candidata candidate",
  coda: "coda codas technocyte tecnocito mixtape",
  progenitor: "progenitor progenitora progenitores",
  valencia: "valencia valence fusion",
  requiem: "requiem requiems lohk xata jahu vome ris fass netra khra",
  murmullos: "murmullo murmullos murmurs esbirro esbirros thrall thralls sabueso sabuesos hound hounds",
  orden: "orden order combinacion combination secuencia sequence",
  oull: "oull comodin wildcard",
  antivirus: "antivirus",
  final: "vencer convertir vanquish convert",
  wraith: "wraith",
  vandal: "vandal",
  invasiones: "invasion invasiones invasions",
};
export const PALABRAS_TEMA = `${ELEMENTOS} adversario adversary nemesis corona coronas crown crowns granum zenith tesorero treasurer mods mod bonus bono porcentaje
  convierto convertirlo vencerlo venzo mato matar matarlo kill derrotar derroto defeat beat final intento intentos attempts tries try menos fewest less averiguar averiguo descubrir adivinar guess figure out know sabe se siguiente
  subir subo sube aumentar aumento raise increase fusionar fusiono fuse elegir elijo choose pick cambiar cambio change uso usar use usa rapido rapida rapidos fast fastest quick quickly faster facil easy
  mejor mejores best nodo nodos node nodes planeta planet hacer hace hago son funciona funcionan work works does spawn spawnear aparece aparecer aparezca appear generar cuanto cuantos cuanta cuantas many much
  no sin me bueno correcto right correct poner pongo put comprar compro buy quien who vende vendedor sells vendor empezar empiezo start or o si if cada each every give todos all mas more su sus lo le mejorar mejoro necesita need requisito requisitos requirements hay que grineer corpus truco trucos tip tips consejo consejos guia guide optimizar optimize
  nivel niveles level levels solo alone maximo max maximum tope cap limite limit 25 60 100 llego llegar llega reach llevo llevar llevarme bring take tener tienen tienes tendria falta faltan hacen
  pasa pasaria happens happen abro abrir open crack revelo revelar reveal desbloqueo desbloquear unlock activo activar buscar buscando probar pruebo test acierto acertar fallo fallar fail
  sirve sirven significa means mean diferencia difference entre between tipo type siempre always otra otro another nuevo nueva new primer primera first despues after antes before mientras while cuando when vez time
  tarda long mucho poco lot misma mismo same conviene debo deberia should me va queda quedan left rango rank arma armas weapon weapons vs contra against he him her them they will would not cant isnt dont no
  larga corta short eficiente efficient manera way forma ways conseguirlos conseguirlas sacarlo sacarla sacarlos conseguirlo conseguirla recibir recibo gano ganar earn aqui gasta gastan
  cassini telesto hydra tierra earth marte mars ceres sedna saturno saturn venus fobos phobos jupiter neptuno neptune pluton pluto fortaleza fortress hollvania railjack proxima
  cetus dojo evento eventos event events baro disponible disponibles available currently right alguna algunas alguno algunos any todavia lista list cuales which consiguen conseguirse farmean salir from puede pueden hoy today`;
const PIDE_MEJOR_ARMA = /\b(?:mejore?|best)\b.*\b(?:arma|weapon)\b|\b(?:arma|weapon)\b.*\b(?:mejore?|best)\b/;
const PIDE_CON_QUE = /\b(?:nodo|node|planeta|planet|warframe|frame|elemento|element)\b/;
const PIDE_MEJOR_FAMILIA = /\b(?:mejore?|best)\s+(?:arma\s+|weapon\s+)?(?:wraith|vandal)\b/;
const RIVAL = /\b(?:lich|liche|kuva|hermana|sister|parvo|tenet|coda|adversario|adversary|nemesi|requiem|murmullo|murmur|mod)\b/;
const DE_ELEMENTO = new RegExp(`\\b(?:${ELEMENTOS.split(" ").join("|")})\\b`);
const REGLAS = [
  ["invasiones", (s) => /\binvasione?\b/.test(s) && /\b(?:wraith|vandal|arma|weapon)\b/.test(s)],
  ["valencia", (s) => /\bvalenc(?:ia|e)\b/.test(s) || (/\b(?:bonu|bono|porcentaje|fusion|fusionar|fusiono|fuse|60)\b/.test(s) && RIVAL.test(s))],
  ["oull", (s) => /\boull\b/.test(s) || (/\b(?:comodin|wildcard)\b/.test(s) && RIVAL.test(s))],
  ["antivirus", (s) => /\bantiviru?s?\b/.test(s)],
  ["orden", (s) => /\b(?:orden|order|combinacion|combination|secuencia|sequence|intento|attempt|trie)\b/.test(s) && RIVAL.test(s)],
  ["coda", (s) => /\bcoda\b/.test(s) && DE_ELEMENTO.test(s)],
  ["progenitor", (s) => /\bprogenitora?e?\b/.test(s) || (DE_ELEMENTO.test(s) && (RIVAL.test(s) || /\b(?:warframe|frame)\b/.test(s)))],
  ["murmullos", (s) => /\b(?:murmullo|murmur|esbirro|thrall|sabueso|hound)\b/.test(s)],
  ["final", (s) => /\b(?:vencer|vencerlo|venzo|convertir|convertirlo|convierto|vanquish|convert|mato|matar|matarlo|kill|derrotar|derroto|defeat|beat|final)\b/.test(s) && /\b(?:liche?|hermana|sister|coda|adversario|adversary|nemesi)\b/.test(s)],
  ["coda", (s) => /\b(?:coda|technocyte|tecnocito|mixtape)\b/.test(s)],
  ["hermana", (s) => /\b(?:hermana|sister|tenet|parvo|candidata|candidate)\b/.test(s)],
  ["lich", (s) => /\b(?:liche?|larva|larvling)\b/.test(s) || (/\bkuva\b/.test(s) && /\b(?:arma|weapon)\b/.test(s))],
  ["requiem", (s) => /\b(?:requiem|lohk|xata|jahu|vome|ris|fass|netra|khra)\b/.test(s)],
  ["wraith", (s) => /\bwraith\b/.test(s)],
  ["vandal", (s) => /\bvandal\b/.test(s)],
];

export function temaDe(frase) {
  if (PIDE_MEJOR_FAMILIA.test(frase)) return "no_se";
  if (PIDE_MEJOR_ARMA.test(frase) && !PIDE_CON_QUE.test(frase)) return RIVAL.test(frase) ? "no_se" : "";
  return REGLAS.find(([, cumple]) => cumple(frase))?.[0] || "";
}
