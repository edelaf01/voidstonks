const SITIOS = ["/#relic", "/#set", "/#riven", "/#bounties", "/#vosfor", "/#ducat", "/#tools"];

const enlaza = (nombres) => nombres.map((nombre, i) => ({ nombre, href: SITIOS[i] }));

export const VOIDY_ENTRADA_TEXTS = {
  es: {
    boton: "Pregunta a Voidy",
    saludo: "¡Hola! Soy Voidy. Púlsame si te pierdes.",
    titulo: "Soy Voidy",
    que: "VoidStonks es una web gratuita para Warframe, con precios, reliquias, rivens y farmeo. También hay programa de escritorio.",
    preguntas: "Pregúntame",
    lista: [
      { pregunta: "¿Cuánto vale una pieza prime?", respuesta: "Escribe el set y verás el precio de cada pieza en warframe.market.", ir: "Abrir Sets", href: "/#set" },
      { pregunta: "¿Dónde sale una reliquia?", respuesta: "Escribe su nombre y verás qué contiene y en qué misiones sale.", ir: "Abrir Reliquias", href: "/#relic" },
      { pregunta: "¿Cuánto vale mi riven?", respuesta: "Elige el arma y sus estadísticas y verás un precio estimado.", ir: "Abrir Rivens", href: "/#riven" },
      { pregunta: "¿Qué se vende esta semana?", respuesta: "En Farms está lo que trae cada vendedor semanal.", ir: "Abrir vendedores", href: "/#bounties/weekly" },
      { pregunta: "¿Puede leer mi pantalla?", respuesta: "Sí, si compartes la ventana del juego. Solo ve lo que compartes.", ir: "Ver el escáner", href: "/scanner.html" },
      { pregunta: "Otra pregunta", respuesta: "En la app, pulsa la lupa o Ctrl+K y escríbemela.", ir: "Abrir la app", href: "/" },
    ],
    sitios: "Ir a",
    enlaces: enlaza(["Reliquias", "Sets", "Rivens", "Farms", "Vosfor", "Ducados", "Herramientas"]),
    cierra: "Cerrar",
    esconde: "Esconder a Voidy",
    muestra: "Mostrar a Voidy",
  },
  en: {
    boton: "Ask Voidy",
    saludo: "Hi! I'm Voidy. Click me if you get lost.",
    titulo: "I'm Voidy",
    que: "VoidStonks is a free Warframe site with prices, relics, rivens and farming. There is a desktop app too.",
    preguntas: "Ask me",
    lista: [
      { pregunta: "How much is a prime part worth?", respuesta: "Type the set and you'll see the warframe.market price of each part.", ir: "Open Sets", href: "/#set" },
      { pregunta: "Where does a relic drop?", respuesta: "Type its name to see what it contains and which missions drop it.", ir: "Open Relics", href: "/#relic" },
      { pregunta: "How much is my riven worth?", respuesta: "Pick the weapon and its stats to see an estimated price.", ir: "Open Rivens", href: "/#riven" },
      { pregunta: "What is on sale this week?", respuesta: "Farms lists what each weekly vendor has.", ir: "Open vendors", href: "/#bounties/weekly" },
      { pregunta: "Can it read my screen?", respuesta: "Yes, if you share the game window. It only sees what you share.", ir: "See the scanner", href: "/scanner.html" },
      { pregunta: "Something else", respuesta: "In the app, use the search button or Ctrl+K and type it.", ir: "Open the app", href: "/" },
    ],
    sitios: "Go to",
    enlaces: enlaza(["Relics", "Sets", "Rivens", "Farms", "Vosfor", "Ducats", "Tools"]),
    cierra: "Close",
    esconde: "Hide Voidy",
    muestra: "Show Voidy",
  },
};
