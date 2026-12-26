(() => {
  "use strict";

  const PROD_API_URL = "https://api.voidstonks.com/";
  const SAVE_KEY = "voidStonks_save";
  const FALLBACK_POPULAR_PRIMES = [
    "Saryn Prime Set",
    "Wisp Prime Set",
    "Glaive Prime Set",
    "Gauss Prime Set",
    "Mesa Prime Set",
    "Volt Prime Set",
    "Revenant Prime Set",
    "Protea Prime Set",
  ];
  const FALLBACK_POPULAR_RIVENS = [
    "Torid",
    "Burston",
    "Magistar",
    "Glaive",
    "Dual Toxocyst",
    "Laetum",
    "Phenmor",
    "Ocucor",
    "Latron",
    "Strun",
  ];

  const EXTRA_POS_STATS = [
    "Critical Chance",
    "Critical Damage",
    "Multishot",
    "Base Damage / Melee Damage",
    "Fire Rate / Attack Speed",
    "Status Chance",
    "Toxin Damage",
    "Heat Damage",
    "Reload Speed",
    "Zoom",
  ];

  const EXTRA_NEG_STATS = [
    "Zoom",
    "Impact Damage",
    "Puncture Damage",
    "Ammo Maximum",
    "Damage Vs Infested",
    "Critical Chance",
    "Multishot",
  ];

  const FEATURE_MEDIA = {
    scanner: [
      { file: "scanner-inventory.webp" },
      { file: "relicrun-poster.webp", video: "/assets/about/relicrun.webm" },
      { file: "liverelicrewards.webp" },
      { file: "mobile-poster.webp", video: "/assets/about/mobile.webm" },
    ],
    rivens: [
      { file: "tour-rivens-poster.webp", video: "/assets/about/tour-rivens.webm" },
      { file: "riven1.webp" },
      { file: "riven2.webp" },
      { file: "riven-curiosities-poster.jpg", video: "/assets/about/riven-curiosities.webm" },
      { file: "rivengrader1.webp" },
      { file: "rivengrader2.webp" },
    ],
    relics: [
      { file: "tour-primes-poster.webp", video: "/assets/about/tour-primes.webm" },
      { file: "setsrelics-poster.webp", video: "/assets/about/setsrelics.webm" },
      { file: "sethistory.webp" },
      { file: "sellnow.webp" },
    ],
    inventory: [
      { file: "tour-inventory-poster.webp", video: "/assets/about/tour-inventory.webm" },
      { file: "invmanagement-poster.webp", video: "/assets/about/invmanagement.webm" },
      { file: "invmanagement-relics-poster.webp", video: "/assets/about/invmanagement-relics.webm" },
    ],
    farms: [
      { file: "tour-farms-poster.webp", video: "/assets/about/tour-farms.webm" },
      { file: "farmstab-alarms-poster.webp", video: "/assets/about/farmstab-alarms.webm" },
      { file: "farms-traders.webp" },
    ],
    tools: [
      { file: "tour-lfg-poster.webp", video: "/assets/about/tour-lfg.webm" },
      { file: "vosfor-poster.webp", video: "/assets/about/vosfor.webm" },
      { file: "ducats-poster.webp", video: "/assets/about/ducats.webm" },
      { file: "lfg.webp" },
    ],
  };

  const TRANSLATIONS = {
    en: {
      pageTitle: "VoidStonks: Warframe prices, rivens and relics",
      pageDesc: "Free Warframe tool for web and desktop. Look up prime prices, estimate rivens, pick relics, scan your screen, calculate Vosfor and ducats, and track farms.",
      skipLink: "Skip to content",
      navAria: "Main navigation",
      navFeatures: "What it does",
      navDemos: "Try it",
      navCompare: "Web or desktop",
      navDownload: "Download",
      navFaq: "FAQ",
      langAria: "Language",
      ctaWeb: "Use in browser",
      ctaDesktop: "Download desktop app",
      heroBadge: "Free Warframe tool, web and desktop",
      heroTitle: "Warframe prime prices, rivens and relics",
      heroSubtitle: "Look up warframe.market prices, get an estimate on a riven roll, figure out which relic to crack next, or scan your screen for prime parts and fissure rewards.",
      metricsAria: "Live data counts",
      metricPricesLabel: "Items with prices",
      metricSetsLabel: "Prime sets",
      metricRivensLabel: "Weapons with riven stats",
      metricFissuresLabel: "Active fissures",
      statusLoading: "Loading",
      statusLive: "Live",
      statusFallback: "Cached",
      featuresEyebrow: "Inside the app",
      featuresTitle: "What VoidStonks does",
      featuresLead: "Here is what each tab looks like. VoidStonks does not hook into Warframe or read game memory, and it only sees the screen you share with it.",
      featuresTabsAria: "App sections",
      tabScanner: "Scanner",
      tabRivens: "Rivens",
      tabRelics: "Relics & sets",
      tabInventory: "Inventory",
      tabFarms: "Farms & traders",
      tabTools: "Vosfor, ducats, LFG & Melee Duplicate",
      carouselSelect: "Screenshots in this tab",
      carouselAria: "Screenshots",
      prevCapture: "Previous screenshot",
      nextCapture: "Next screenshot",
      missingMediaHint: "Image not available.",
      modules: {
        scanner: {
          heading: "Screen scanner for PC and console",
          desc: "Share your Warframe window and the scanner picks up which screen you have open. On console, you can point your phone camera at the TV during fissure rewards instead.",
          bullets: [
            "Walk through your prime inventory page by page to log parts and copy counts.",
            "Equipped relics get detected before the mission starts and removed once rewards pop up.",
            "On the fissure reward screen, it marks the best plat or ducat pick while you still have time to choose.",
          ],
          slides: [
            { label: "Inventory scan", alt: "Scanner reading the prime parts inventory screen", caption: "Page-by-page prime inventory scan with counts and live prices." },
            { label: "Relic tracking", alt: "Equipping an Axi relic while VoidStonks detects it", caption: "Picks up the relic you equip before a run and updates your inventory afterwards." },
            { label: "Fissure rewards", alt: "Void fissure rewards with the top pick marked", caption: "Plat, ducats and copies you already own while you pick a fissure reward." },
            { label: "Phone camera", alt: "Scanning the reward screen with a phone camera", caption: "Console players can open the web scanner on a phone and aim it at the TV." },
          ],
        },
        rivens: {
          heading: "Riven pricing and reroll check",
          desc: "See which stats players actually want on a weapon and how high your numbers rolled. Prices are rough estimates built from Digital Extremes weekly trade stats and warframe.market listings.",
          bullets: [
            "Unrolled and rolled medians sit right next to live warframe.market listings for the weapon.",
            "Each stat gets a roll grade, and you can see how much Kuva rerolling costs with and without a lock.",
            "While rerolling, the scanner reads the new roll so you can compare it with the old one before choosing.",
          ],
          slides: [
            { label: "Tour", alt: "Video tour of this section", caption: "A quick look at this part of the app." },
            { label: "Weapon stats", alt: "Riven prices and wanted stats for a weapon", caption: "Median prices and which positives or harmless negatives matter on each weapon." },
            { label: "Roll estimate", alt: "Riven estimate with price range and stat grades", caption: "Estimated price range and stat grades next to similar listings." },
            { label: "Daily picks", alt: "Daily riven market curiosities", caption: "Daily look at weapons and stats moving on the riven market." },
            { label: "Reroll scan", alt: "Riven scanned on the reroll screen", caption: "Reads your riven right off the reroll screen and estimates its price." },
            { label: "Roll comparison", alt: "New riven roll shown next to the current roll", caption: "Old roll and new roll side by side before you commit to one." },
          ],
        },
        relics: {
          heading: "Relic math and prime set history",
          desc: "Check expected plat for any relic by refinement and squad size. You can also track missing parts for prime sets and pull up past price charts before selling spares.",
          bullets: [
            "Average plat per run for Intact, Exceptional, Flawless and Radiant relics.",
            "Rough run count to finish a prime set from the pieces you still need.",
            "Price history charts for prime sets, plus a Sell Now list for duplicate parts.",
          ],
          slides: [
            { label: "Tour", alt: "Video tour of this section", caption: "A quick look at this part of the app." },
            { label: "Relics & sets", alt: "Relic drop odds and prime set progress", caption: "Drop odds and part prices, so you can see whether to crack a relic or sell it intact." },
            { label: "Price history", alt: "Saryn Prime set price history graph", caption: "Past set price charts so you can see vaulted price spikes and Prime Resurgence drops." },
            { label: "Sell now", alt: "Spare parts worth selling grouped by set", caption: "Extra prime parts grouped by set with a plat total." },
          ],
        },
        inventory: {
          heading: "Prime inventory and which relics to crack",
          desc: "Track the prime parts and relics you own with live prices. Sort your relics by plat per run or by which prime set you are closest to finishing.",
          bullets: [
            "Total plat value for your prime parts, with up or down trends on each set.",
            "Sort your relics by plat per run or by how few runs are left to finish a set.",
            "Your inventory updates after missions via the reward screen scanner, or automatically from EE.log on desktop.",
          ],
          slides: [
            { label: "Tour", alt: "Video tour of this section", caption: "A quick look at this part of the app." },
            { label: "Prime parts", alt: "Prime parts list with prices and set trends", caption: "Owned prime parts with live prices and set trends." },
            { label: "Relic priority", alt: "Relics sorted by runs to finish a set", caption: "Relics ranked by plat per run or by the set you are closest to finishing." },
          ],
        },
        farms: {
          heading: "Active farms, rotations, Baro and alerts",
          desc: "See what Void Fissures, bounties, Arbitrations, and Coda or Tenet rotations are up right now. Baro Ki'Teer and Varzia are in the same tab, with alerts when something you want pops up. Goals tracks the sets you want to finish, and Weekly lets you tick off the vendors you have visited.",
          bullets: [
            "Live timers for active Void Fissures and Arbitrations.",
            "Baro Ki'Teer's stock and Varzia's Prime Resurgence rotation.",
            "Custom alerts ping you when a fast fissure or a weapon rotation you want appears.",
          ],
          slides: [
            { label: "Tour", alt: "Video tour of this section", caption: "A quick look at this part of the app." },
            { label: "Farms & alerts", alt: "Weapon rotations, custom alerts and active bounties", caption: "Active fissures, bounties, and weapon rotations with custom alerts." },
            { label: "Traders", alt: "Varzia and Baro Ki'Teer in the traders tab", caption: "Varzia's Prime Resurgence schedule and Baro Ki'Teer's stock in one tab." },
          ],
        },
        tools: {
          heading: "Vosfor, ducats and LFG builder",
          desc: "For dissolving arcanes with Loid, picking parts to trade for Baro's ducats, writing recruitment messages and working out your Melee Duplicate mods.",
          bullets: [
            "Vosfor checks whether selling an arcane beats dissolving it, and ranks Loid's packs by average plat.",
            "Ducats sorts your prime parts by ducats per plat so you do not accidentally melt an expensive piece for Baro.",
            "The LFG builder writes the recruitment message for you to copy and paste into chat.",
          ],
          slides: [
            { label: "Tour", alt: "Video tour of this section", caption: "A quick look at this part of the app." },
            { label: "Vosfor packs", alt: "Loid arcane packs and target arcane odds", caption: "Loid's arcane packs ranked by average plat, plus dissolve vs sell checks." },
            { label: "Ducats vs plat", alt: "Prime parts sorted by ducats against plat value", caption: "See which prime parts to turn into ducats for Baro and which to sell for plat." },
            { label: "LFG builder", alt: "Building a recruitment message for an Eidolon hunt", caption: "Build a recruitment message and copy it into chat." },
          ],
        },
      },
      demosEyebrow: "Try it",
      demosTitle: "Test the price and riven lookups",
      demosLead: "These two boxes pull from the same warframe.market prices and weapon data the app uses.",
      demoPrimeTag: "warframe.market prices",
      demoPrimeTitle: "Prime price lookup",
      demoPrimeSub: "Look up a prime set or part and compare the full set price against the parts on their own.",
      demoPrimeInputLabel: "Prime set or part",
      demoPrimePlaceholder: "Saryn Prime Set, Wisp Prime...",
      clearSearch: "Clear search",
      quickExamples: "Examples",
      demoPrimeEmpty: "Pick one above or type a prime name to see current plat prices.",
      demoPrimeLoading: "Loading prices...",
      demoPrimeUnavailable: "No current price found for this item.",
      demoPrimeSetLabel: "Set price",
      demoPrimePartsSumLabel: "Parts total",
      demoPrimeDiffLabel: "Set vs parts",
      demoPrimePartPriceLabel: "Part price",
      demoPrimeParentSetLabel: "Full set",
      demoPrimeBreakdown: "Parts",
      demoPrimeOpenApp: "Open set details",
      demoPrimeNoData: "No data",
      demoPrimePartKind: "Part",
      demoPrimeSetKind: "Set",
      demoRivenTag: "Warframe.market and Digital Extremes data",
      demoRivenTitle: "Riven stat check",
      demoRivenSub: "Check unrolled and rolled medians for a weapon and test which stats players actually want on it.",
      demoRivenInputLabel: "Weapon",
      demoRivenPlaceholder: "Torid, Burston, Magistar...",
      popularWeapons: "Common weapons",
      demoRivenEmpty: "Pick a weapon to check median prices and wanted stats.",
      demoRivenLoading: "Loading weapon data...",
      demoRivenUnrolled: "Unrolled median (WFM)",
      demoRivenRolled: "Rolled median (WFM)",
      demoRivenDeMedian: "DE trade median",
      demoRivenSamples: "listings",
      demoRivenWanted: "Stats players look for",
      demoRivenPosPick: "Pick up to 3 positive stats",
      demoRivenNegPick: "Optional negative stat",
      demoRivenMetaSummaryNone: "Click stats above to see if a roll matches what players usually look for on this weapon.",
      demoRivenMetaSummary: "{posHit} of {posTotal} selected positives are wanted stats for {weapon}{negNote}.",
      demoRivenMetaSummaryNegOnly: "Negative on {weapon}: {negOnly}.",
      demoRivenNegGood: ", and the negative is harmless",
      demoRivenNegBad: ", and the negative hurts a useful stat",
      demoRivenNegOnlyGood: "usually harmless",
      demoRivenNegOnlyBad: "hurts a stat players want",
      demoRivenGuideBtn: "Full guide for {weapon}",
      demoRivenAppBtn: "Open riven tool",
      demoRivenNoWeaponData: "No cached snapshot for this weapon right now. You can still check it in the full guide or riven tool.",
      platUnit: "p",
      compareEyebrow: "Versions",
      compareTitle: "Web vs desktop",
      compareLead: "Use voidstonks.com in any browser on PC, console or phone. The desktop app adds the in-game overlay, EE.log reading and warframe.market login for your orders.",
      cmpColFeature: "Feature",
      cmpColWeb: "Web (voidstonks.com)",
      cmpColDesktop: "Desktop app",
      cmpYes: "Yes",
      cmpNo: "Desktop only",
      cmpWip: "Under construction",
      compareRows: [
        { name: "Prices, relics and prime sets", note: "warframe.market prices, set price history, ducats and Sell Now", web: "yes", desktop: "yes" },
        { name: "Riven prices and roll check", note: "Wanted stats per weapon, roll grades, price estimates and daily picks", web: "yes", desktop: "yes" },
        { name: "Farms, traders, Vosfor and LFG", note: "Active fissures, bounties, Arbitrations, alerts, Loid packs and recruitment messages", web: "yes", desktop: "yes" },
        { name: "Manual inventory and browser or phone scanner", note: "Track parts and relics by hand, or scan via screen share or phone camera", web: "yes", desktop: "yes" },
        { name: "Automatic screen scanner", note: "Watches your screen for prime inventory pages, equipped relics and fissure rewards", web: "yes", desktop: "yes" },
        { name: "In-game HUD overlay", note: "Transparent click-through panels drawn on top of Warframe", web: "no", desktop: "yes" },
        { name: "warframe.market login and Orders", note: "On desktop, the app talks directly to warframe.market without VoidStonks servers so you can see and manage your orders. Under construction on web.", web: "wip", desktop: "yes" },
        { name: "Automatic EE.log reading", note: "Reads mission progress, equipped relics and end-of-mission rewards from EE.log", web: "no", desktop: "yes" },
        { name: "Auto inventory updates and background copy", note: "Updates your inventory without rescanning and copies chat messages while Warframe is focused", web: "no", desktop: "yes" },
      ],
      dlEyebrow: "Desktop app",
      dlTitle: "Use it as an overlay while you play",
      dlDesc: "It has everything from the website, plus the in-game overlay. You can also log in to warframe.market from the app to see and manage your orders. The app talks to warframe.market directly, so your login never goes through VoidStonks servers.",
      dlBtn: "Download on GitHub",
      dlRepoBtn: "Source code on GitHub",
      dlSourceNote: "The releases page has the Windows installer and, for Linux, AppImage, .deb and .rpm files.",
      reqWinTitle: "Windows",
      reqWin1: "Windows 10 or 11 (64-bit) with the .exe installer",
      reqWin2: "Set Warframe to Borderless Fullscreen so the overlay shows on top of the game",
      reqWin3: "Finds EE.log automatically and copies chat messages while Warframe is in focus",
      reqLinuxTitle: "Linux (X11 / XWayland)",
      reqLinux1: "AppImage, .deb or .rpm file",
      reqLinux2: "Needs X11 or XWayland to track the Warframe window and draw the overlay",
      reqLinux3: "Works with Warframe on Steam and Proton",
      storyEyebrow: "About",
      storyTitle: "Why I built this",
      storyP1: "VoidStonks is a free side project I built for my own Warframe sessions. It started as a quick helper for recruitment chat messages, then snowballed into the trading and farming tabs you see now.",
      storyP2: "Warframe trading usually means juggling five browser tabs at once, and it gets old fast. It is even worse when you are new and have no idea what a prime part or a riven roll is worth. I wanted one place to look that stuff up.",
      trustEyebrow: "Data & privacy",
      trustTitle: "Your data and where prices come from",
      trustP1: "On the web you do not need an account, and your inventory stays in your browser unless you turn on the copy in your own Google Drive. Screen scanning runs locally on your machine and never uploads screenshots. In the desktop app, logging in to warframe.market connects straight to warframe.market so your login never touches VoidStonks servers.",
      trustP2: "Prime and arcane prices come from warframe.market snapshots, and relic math uses the game's drop tables. Riven numbers are estimates based on Digital Extremes weekly trade stats and warframe.market listings. Markets move fast in Warframe, so still check live listings before a big trade.",
      faqEyebrow: "FAQ",
      faqTitle: "Common questions",
      faqs: [
        {
          q: "Is VoidStonks free?",
          a: "Yes. Both the web version and the desktop app on GitHub are free.",
        },
        {
          q: "Is the scanner or overlay safe to use with Warframe?",
          a: "It does not touch game memory or modify Warframe files. The scanner only looks at the screen you share with it, and on desktop it can also read Warframe's plain-text EE.log if you turn that on.",
        },
        {
          q: "Where do prime and riven prices come from?",
          a: "Prime parts and arcanes come from periodic warframe.market snapshots. For rivens, the app combines Digital Extremes weekly trade data and warframe.market listings in a local pricing model. Treat riven prices as a rough estimate, especially for niche rolls or weapons with few listings, and check live listings before you buy or sell.",
        },
        {
          q: "Can I log into warframe.market and manage my orders?",
          a: "Right now, only in the desktop app. You log in from the app itself, and it talks to warframe.market directly without sending your login through VoidStonks servers. From there you can see and manage your orders. On the web, warframe.market login and Orders are still under construction.",
        },
        {
          q: "Does it work on Linux and consoles?",
          a: "Yes. On Linux there are AppImage, .deb and .rpm files on the GitHub releases page. The overlay works with Steam and Proton under X11 or XWayland. If you play on console, open voidstonks.com in a browser and use your phone camera to scan fissure rewards.",
        },
        {
          q: "Is VoidStonks made by Digital Extremes?",
          a: "No. I build and maintain it on my own as a fan project, with no connection to Digital Extremes.",
        },
      ],
      footerNavAria: "Footer links",
      footerApp: "Web app",
      footerReleases: "Releases",
      footerGuide: "Guide",
      footerRivenGuide: "How rivens are priced",
      footerScanner: "Browser scanner",
      footerPrivacy: "Privacy",
      footerTerms: "Terms",
      footerContact: "Contact",
      footerDisclaimer: "VoidStonks is not affiliated with, endorsed or sponsored by Digital Extremes Ltd. Warframe™ is a trademark of Digital Extremes Ltd.",
    },
    es: {
      pageTitle: "VoidStonks: precios, rivens y reliquias de Warframe",
      pageDesc: "Herramienta gratis de Warframe para web y escritorio. Consulta precios de primes, estima el valor de rivens, elige qué reliquia abrir, escanea la pantalla, calcula Vosfor y ducados y sigue farms.",
      skipLink: "Saltar al contenido",
      navAria: "Navegación principal",
      navFeatures: "Qué hace",
      navDemos: "Pruébalo",
      navCompare: "Web o escritorio",
      navDownload: "Descargar",
      navFaq: "Dudas",
      langAria: "Idioma",
      ctaWeb: "Usar en la web",
      ctaDesktop: "Descargar app de escritorio",
      heroBadge: "Herramienta gratis de Warframe, web y escritorio",
      heroTitle: "Precios de primes, rivens y reliquias de Warframe",
      heroSubtitle: "Mira precios de warframe.market, estima cuánto puede valer un riven, ve qué reliquia te renta más abrir o escanea tu pantalla para leer piezas prime y recompensas de fisura.",
      metricsAria: "Datos cargados",
      metricPricesLabel: "Objetos con precio",
      metricSetsLabel: "Sets prime",
      metricRivensLabel: "Armas con datos de riven",
      metricFissuresLabel: "Fisuras activas",
      statusLoading: "Cargando",
      statusLive: "En vivo",
      statusFallback: "En caché",
      featuresEyebrow: "Qué incluye",
      featuresTitle: "Qué puedes hacer con VoidStonks",
      featuresLead: "Aquí tienes capturas de cada pestaña. VoidStonks no toca el juego ni lee su memoria. Solo mira la pantalla que le compartes.",
      featuresTabsAria: "Secciones de la app",
      tabScanner: "Escáner",
      tabRivens: "Rivens",
      tabRelics: "Reliquias y sets",
      tabInventory: "Inventario",
      tabFarms: "Farms y mercaderes",
      tabTools: "Vosfor, ducados, LFG y Melee Duplicate",
      carouselSelect: "Capturas de esta pestaña",
      carouselAria: "Capturas",
      prevCapture: "Captura anterior",
      nextCapture: "Siguiente captura",
      missingMediaHint: "Imagen no disponible.",
      modules: {
        scanner: {
          heading: "Escáner de pantalla para PC y consola",
          desc: "Comparte la ventana de Warframe y el escáner detecta qué pantalla tienes abierta. Si juegas en consola, puedes apuntar con la cámara del móvil a la tele cuando salgan las recompensas de fisura.",
          bullets: [
            "Vas pasando páginas de tu inventario de primes y te apunta cada pieza con sus copias.",
            "Detecta sola la reliquia que equipas antes de entrar en misión y la descuenta cuando salen las recompensas.",
            "En la pantalla de recompensas te marca al momento qué opción da más platino o más ducados.",
          ],
          slides: [
            { label: "Escanear inventario", alt: "Escáner leyendo el inventario de piezas prime", caption: "Lectura página a página de tus piezas prime con cantidades y precios." },
            { label: "Reliquia equipada", alt: "Equipando una reliquia Axi mientras VoidStonks la detecta", caption: "Detecta la reliquia que equipas antes de salir y la descuenta de tu inventario." },
            { label: "Recompensas de fisura", alt: "Recompensas de fisura con la mejor opción marcada", caption: "Platino, ducados y cuántas copias tienes ya mientras eliges recompensa." },
            { label: "Cámara del móvil", alt: "Escaneando las recompensas con la cámara del móvil", caption: "En consola abres el escáner en el móvil y apuntas a la tele en las recompensas." },
          ],
        },
        rivens: {
          heading: "Precio de rivens y comparador al ciclar",
          desc: "Comprueba qué stats busca la gente en cada arma y lo altos que han salido tus números. El precio es una estimación hecha con los datos semanales de Digital Extremes y anuncios de warframe.market.",
          bullets: [
            "Tienes las medianas sin ciclar y ciclado junto a los anuncios actuales de warframe.market.",
            "Puntúa el rango de cada stat y te dice cuánta Kuva cuesta ciclar con bloqueo y sin él.",
            "En la pantalla de ciclado lee la tirada nueva para compararla con la anterior antes de decidir.",
          ],
          slides: [
            { label: "Recorrido", alt: "Recorrido en vídeo por esta sección", caption: "Un recorrido rápido por esta parte de la app." },
            { label: "Stats del arma", alt: "Precios de riven y stats buscadas de un arma", caption: "Precios medianos y qué positivos o negativos inofensivos importan en cada arma." },
            { label: "Estimación", alt: "Estimación de riven con rango de precio y notas por stat", caption: "Rango de precio estimado y nota por stat junto a anuncios parecidos." },
            { label: "Curiosidades", alt: "Curiosidades diarias del mercado de rivens", caption: "Repaso diario de armas y stats que se están moviendo en el mercado de rivens." },
            { label: "Lectura al ciclar", alt: "Riven leído en la pantalla de ciclado", caption: "Lee tu riven directo en la pantalla de ciclado y estima cuánto puede valer." },
            { label: "Comparar tiradas", alt: "Tirada nueva comparada con la tirada actual", caption: "La tirada vieja y la nueva lado a lado antes de quedarte con una." },
          ],
        },
        relics: {
          heading: "Cálculo de reliquias e historial de sets prime",
          desc: "Mira el platino medio de cualquier reliquia según el refinamiento y el tamaño de la escuadra. También puedes ver qué piezas te faltan para cerrar sets y revisar gráficas de precio antes de vender sobras.",
          bullets: [
            "Platino medio por run en Intacta, Excepcional, Impecable y Radiante.",
            "Estimación de cuántas runs te va a llevar completar un set con lo que te falta.",
            "Gráficas de historial por set y una lista de Vender ahora para tus piezas repetidas.",
          ],
          slides: [
            { label: "Recorrido", alt: "Recorrido en vídeo por esta sección", caption: "Un recorrido rápido por esta parte de la app." },
            { label: "Reliquias y sets", alt: "Probabilidades de reliquia y progreso de sets prime", caption: "Probabilidades y precios de cada pieza para ver si renta abrir la reliquia o venderla intacta." },
            { label: "Historial", alt: "Gráfica histórica del set de Saryn Prime", caption: "Gráficas de precio para ver cuándo suben en bóveda y cuándo bajan con Resurgencia Prime." },
            { label: "Vender ahora", alt: "Piezas sobrantes para vender agrupadas por set", caption: "Tus piezas repetidas agrupadas por set con el total en platino." },
          ],
        },
        inventory: {
          heading: "Inventario prime y qué reliquias abrir",
          desc: "Lleva la cuenta de tus piezas prime y reliquias con precios al día. Puedes ordenar tus reliquias por platino por misión o por el set que tengas más cerca de terminar.",
          bullets: [
            "Te suma cuánto valen tus piezas prime y marca si cada set está subiendo o bajando.",
            "Ordena tus reliquias por platino medio o por las runs que te quedan para cerrar un set.",
            "El inventario se actualiza al acabar la misión escaneando las recompensas, o de forma automática con EE.log en escritorio.",
          ],
          slides: [
            { label: "Recorrido", alt: "Recorrido en vídeo por esta sección", caption: "Un recorrido rápido por esta parte de la app." },
            { label: "Piezas prime", alt: "Lista de piezas prime con precios y tendencias", caption: "Tus piezas prime con precio actual y tendencia de cada set." },
            { label: "Prioridad de reliquias", alt: "Reliquias ordenadas por runs para cerrar un set", caption: "Reliquias ordenadas por platino por run o por los sets que casi tienes completos." },
          ],
        },
        farms: {
          heading: "Farms activos, rotaciones, Baro y alarmas",
          desc: "Mira qué fisuras, contratos, arbitración y rotaciones de armas Coda o Tenet hay ahora mismo. También tienes a Baro Ki'Teer y a Varzia en la misma pestaña, con alarmas para lo que estés buscando. En Metas sigues los sets que quieres terminar y en Semanales marcas los vendedores que ya has visitado.",
          bullets: [
            "Fisuras y arbitración activas con cuenta atrás en directo.",
            "Lo que trae Baro Ki'Teer y el calendario de Resurgencia Prime de Varzia.",
            "Alarmas que te avisan cuando sale una fisura rápida o el arma que buscas.",
          ],
          slides: [
            { label: "Recorrido", alt: "Recorrido en vídeo por esta sección", caption: "Un recorrido rápido por esta parte de la app." },
            { label: "Farms y alarmas", alt: "Rotación de armas, alarmas y contratos activos", caption: "Fisuras activas, contratos y rotaciones de armas con tus alarmas." },
            { label: "Vendedores", alt: "Varzia y Baro Ki'Teer en la sección Vendedores", caption: "Calendario de Varzia y stock de Baro Ki'Teer en la misma pestaña." },
          ],
        },
        tools: {
          heading: "Vosfor, ducados y generador LFG",
          desc: "Para disolver arcanos con Loid, elegir qué cambiar por ducados con Baro, montar mensajes de reclutamiento y calcular los mods de Melee Duplicate.",
          bullets: [
            "Vosfor mira si sale mejor vender un arcano o disolverlo, y ordena los packs de Loid por platino medio.",
            "Ducados ordena tus piezas prime por ducados por platino para no cambiar nada caro para Baro sin querer.",
            "El generador LFG te monta el mensaje de reclutamiento para copiarlo y pegarlo en el chat.",
          ],
          slides: [
            { label: "Recorrido", alt: "Recorrido en vídeo por esta sección", caption: "Un recorrido rápido por esta parte de la app." },
            { label: "Packs de Vosfor", alt: "Packs de Loid y probabilidad del arcano buscado", caption: "Packs de Loid ordenados por platino medio y si renta más disolver o vender." },
            { label: "Ducados o platino", alt: "Piezas prime ordenadas por ducados frente a platino", caption: "Mira qué piezas conviene cambiar por ducados para Baro y cuáles vender por platino." },
            { label: "Generador LFG", alt: "Montando un mensaje de reclutamiento para caza de Eidolon", caption: "Prepara el mensaje de reclutamiento y cópialo al chat." },
          ],
        },
      },
      demosEyebrow: "Pruébalo",
      demosTitle: "Busca un prime o un riven",
      demosLead: "Estos dos buscadores tiran de los mismos precios de warframe.market y los mismos datos de armas que la app.",
      demoPrimeTag: "Precios de warframe.market",
      demoPrimeTitle: "Buscar precios prime",
      demoPrimeSub: "Busca un set o una pieza prime y compara cuánto cuesta el set entero frente a las piezas sueltas.",
      demoPrimeInputLabel: "Set o pieza prime",
      demoPrimePlaceholder: "Saryn Prime Set, Wisp Prime...",
      clearSearch: "Borrar búsqueda",
      quickExamples: "Ejemplos",
      demoPrimeEmpty: "Elige uno arriba o escribe un nombre para ver los precios en platino.",
      demoPrimeLoading: "Cargando precios...",
      demoPrimeUnavailable: "No hay precio disponible ahora mismo para esto.",
      demoPrimeSetLabel: "Precio del set",
      demoPrimePartsSumLabel: "Suma de piezas",
      demoPrimeDiffLabel: "Set vs piezas",
      demoPrimePartPriceLabel: "Precio pieza",
      demoPrimeParentSetLabel: "Set completo",
      demoPrimeBreakdown: "Piezas",
      demoPrimeOpenApp: "Ver set en la app",
      demoPrimeNoData: "Sin dato",
      demoPrimePartKind: "Pieza",
      demoPrimeSetKind: "Set",
      demoRivenTag: "Datos de Warframe.market y Digital Extremes",
      demoRivenTitle: "Comprobar stats de riven",
      demoRivenSub: "Mira la mediana sin ciclar y ciclado de un arma y comprueba qué stats suele buscar la gente.",
      demoRivenInputLabel: "Arma",
      demoRivenPlaceholder: "Torid, Burston, Magistar...",
      popularWeapons: "Armas frecuentes",
      demoRivenEmpty: "Elige un arma para ver sus medianas de precio y qué stats busca la gente.",
      demoRivenLoading: "Cargando datos del arma...",
      demoRivenUnrolled: "Sin ciclar (WFM)",
      demoRivenRolled: "Ciclado (WFM)",
      demoRivenDeMedian: "Mediana oficial DE",
      demoRivenSamples: "anuncios",
      demoRivenWanted: "Stats que busca la gente",
      demoRivenPosPick: "Elige hasta 3 stats positivas",
      demoRivenNegPick: "Stat negativa opcional",
      demoRivenMetaSummaryNone: "Marca stats arriba para ver si tu tirada encaja con lo que se suele buscar en esta arma.",
      demoRivenMetaSummary: "{posHit} de {posTotal} positivas son de las buscadas en {weapon}{negNote}.",
      demoRivenMetaSummaryNegOnly: "Negativa en {weapon}: {negOnly}.",
      demoRivenNegGood: ", y esa negativa no molesta",
      demoRivenNegBad: ", pero esa negativa fastidia una stat útil",
      demoRivenNegOnlyGood: "suele ser inofensiva",
      demoRivenNegOnlyBad: "fastidia una stat que interesa",
      demoRivenGuideBtn: "Guía de {weapon}",
      demoRivenAppBtn: "Abrir tasador",
      demoRivenNoWeaponData: "Ahora mismo no hay datos guardados para esta arma, pero puedes mirarla en la guía o en el tasador.",
      platUnit: "p",
      compareEyebrow: "Versiones",
      compareTitle: "Web vs escritorio",
      compareLead: "En voidstonks.com puedes entrar desde cualquier navegador en PC, consola o móvil. La app de escritorio añade el overlay en el juego, la lectura de EE.log y el login de warframe.market para tus órdenes.",
      cmpColFeature: "Función",
      cmpColWeb: "Web (voidstonks.com)",
      cmpColDesktop: "App de escritorio",
      cmpYes: "Sí",
      cmpNo: "Solo escritorio",
      cmpWip: "En construcción",
      compareRows: [
        { name: "Precios, reliquias y sets prime", note: "Precios de warframe.market, historial de sets, ducados y Vender ahora", web: "yes", desktop: "yes" },
        { name: "Precios y tasador de rivens", note: "Stats buscadas por arma, notas por tirada, precios estimados y curiosidades", web: "yes", desktop: "yes" },
        { name: "Farms, mercaderes, Vosfor y LFG", note: "Fisuras activas, contratos, arbitración, alarmas, packs de Loid y mensajes LFG", web: "yes", desktop: "yes" },
        { name: "Inventario a mano y escáner en navegador o móvil", note: "Apunta piezas y reliquias a mano o escanea compartiendo pantalla o con el móvil", web: "yes", desktop: "yes" },
        { name: "Escáner automático de pantalla", note: "Detecta automáticamente las páginas del inventario prime, la reliquia equipada y las recompensas", web: "yes", desktop: "yes" },
        { name: "Overlay dentro del juego", note: "Paneles transparentes sobre Warframe que no bloquean el ratón", web: "no", desktop: "yes" },
        { name: "Login de warframe.market y Órdenes", note: "En escritorio inicias sesión directo en warframe.market sin pasar por servidores de VoidStonks para ver y gestionar tus órdenes. En la web está en construcción.", web: "wip", desktop: "yes" },
        { name: "Lectura automática de EE.log", note: "Sigue la misión, las reliquias equipadas y las recompensas leyendo EE.log", web: "no", desktop: "yes" },
        { name: "Inventario automático y copiar sin minimizar", note: "Actualiza tu inventario sin reescanear y copia mensajes al portapapeles sin salir del juego", web: "no", desktop: "yes" },
      ],
      dlEyebrow: "App de escritorio",
      dlTitle: "Úsala como overlay mientras juegas",
      dlDesc: "Trae todo lo de la web, más el overlay sobre el juego. También puedes iniciar sesión en warframe.market desde la propia app para ver y gestionar tus órdenes. Esa conexión va directa a warframe.market, así que tu login nunca pasa por los servidores de VoidStonks.",
      dlBtn: "Descargar en GitHub",
      dlRepoBtn: "Ver código en GitHub",
      dlSourceNote: "En la página de versiones tienes el instalador de Windows y, para Linux, AppImage, .deb y .rpm.",
      reqWinTitle: "Windows",
      reqWin1: "Windows 10 u 11 (64 bits) con el instalador .exe",
      reqWin2: "Pon Warframe en pantalla completa sin bordes para que el overlay salga encima",
      reqWin3: "Encuentra EE.log automáticamente y copia mensajes al portapapeles mientras Warframe tiene el foco",
      reqLinuxTitle: "Linux (X11 / XWayland)",
      reqLinux1: "Archivo AppImage, .deb o .rpm",
      reqLinux2: "Necesita X11 o XWayland para seguir la ventana de Warframe y dibujar el overlay",
      reqLinux3: "Funciona con Warframe en Steam y Proton",
      storyEyebrow: "El proyecto",
      storyTitle: "Por qué hice esto",
      storyP1: "VoidStonks es un proyecto gratis que monté para mis propias partidas de Warframe. Al principio era solo una herramienta rápida para el chat de reclutamiento, y con el tiempo fue creciendo hasta juntar todas estas pestañas de trading y farmeo.",
      storyP2: "Tradear en Warframe suele acabar con cinco pestañas abiertas a la vez, y cansa bastante. Peor todavía si llevas poco tiempo y no tienes ni idea de cuánto vale una pieza prime o si un riven merece la pena. Quería un solo sitio donde mirarlo todo.",
      trustEyebrow: "Datos y privacidad",
      trustTitle: "Tus datos y de dónde salen los precios",
      trustP1: "En la web no hace falta cuenta y tu inventario se queda guardado en tu navegador, salvo que actives la copia en tu propio Google Drive. El escáner funciona en tu equipo y no sube ninguna captura. En la app de escritorio, el login de warframe.market conecta directo con warframe.market y nunca pasa por los servidores de VoidStonks.",
      trustP2: "Los precios de primes y arcanos salen de copias periódicas de warframe.market, y el cálculo de reliquias usa las tablas de drops del juego. Lo de los rivens es una estimación con los datos semanales de Digital Extremes y anuncios de warframe.market. En Warframe los precios cambian rápido, así que echa un ojo en vivo antes de cerrar un trade grande.",
      faqEyebrow: "Dudas",
      faqTitle: "Preguntas frecuentes",
      faqs: [
        {
          q: "¿VoidStonks es gratis?",
          a: "Sí. Tanto la web como la app de escritorio en GitHub son gratis.",
        },
        {
          q: "¿Es seguro usar el escáner y el overlay con Warframe?",
          a: "VoidStonks no toca la memoria del juego ni modifica archivos de Warframe. El escáner solo mira la pantalla que compartes y, en escritorio, también puede leer el archivo de texto EE.log si activas esa opción.",
        },
        {
          q: "¿De dónde salen los precios de primes y rivens?",
          a: "Las piezas prime y los arcanos salen de copias periódicas de warframe.market. Para los rivens, la app cruza los datos semanales de Digital Extremes con anuncios de warframe.market en un modelo local. Tómalo siempre como una estimación, sobre todo con tiradas raras o armas con pocos anuncios, y revisa los precios en vivo antes de comprar o vender.",
        },
        {
          q: "¿Puedo iniciar sesión en warframe.market y gestionar mis órdenes?",
          a: "De momento solo en la app de escritorio. Inicias sesión en warframe.market desde la propia app, que conecta directamente con warframe.market sin pasar tu login por los servidores de VoidStonks. Desde ahí ves y gestionas tus órdenes. En la web, el login de warframe.market y Órdenes siguen en construcción.",
        },
        {
          q: "¿Funciona en Linux y en consolas?",
          a: "Sí. Para Linux hay AppImage, .deb y .rpm en la página de versiones de GitHub, y el overlay funciona con Steam y Proton en X11 o XWayland. Si juegas en consola, entra en voidstonks.com desde cualquier navegador y usa la cámara del móvil para escanear recompensas de fisura.",
        },
        {
          q: "¿Tiene algo que ver con Digital Extremes?",
          a: "No. Lo hago y mantengo por mi cuenta como proyecto de fan, sin ninguna relación con Digital Extremes.",
        },
      ],
      footerNavAria: "Enlaces del pie",
      footerApp: "App web",
      footerReleases: "Versiones",
      footerGuide: "Guía",
      footerRivenGuide: "Cómo se calculan los rivens",
      footerScanner: "Escáner web",
      footerPrivacy: "Privacidad",
      footerTerms: "Términos",
      footerContact: "Contacto",
      footerDisclaimer: "VoidStonks no está afiliado, respaldado ni patrocinado por Digital Extremes Ltd. Warframe™ es una marca registrada de Digital Extremes Ltd.",
    },
  };

  function resolveApiBase() {
    const loc = globalThis.location;
    if (!loc || typeof globalThis.localStorage === "undefined") return PROD_API_URL;
    if (!["localhost", "127.0.0.1", "[::1]"].includes(loc.hostname)) return PROD_API_URL;
    try {
      const custom = globalThis.localStorage.getItem("vs_worker_url");
      if (custom && /^https?:\/\//.test(custom)) {
        return custom.endsWith("/") ? custom : `${custom}/`;
      }
    } catch {}
    return PROD_API_URL;
  }

  const API_BASE = resolveApiBase();
  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  const appState = {
    lang: "en",
    activeTab: "scanner",
    slideByTab: { scanner: 0, rivens: 0, relics: 0, inventory: 0, farms: 0, tools: 0 },
    counters: {
      prices: { value: 1600, suffix: "+", mode: "loading" },
      sets: { value: 170, suffix: "+", mode: "loading" },
      rivens: { value: 420, suffix: "+", mode: "loading" },
      fissures: { value: 12, suffix: "+", mode: "loading" },
    },
    pricesMap: {},
    primeSets: {},
    primeItems: [],
    primeCatalogLoaded: false,
    primeSelected: null,
    primeMatches: [],
    primeHighlight: -1,
    rivenMeta: null,
    rivenWfm: null,
    rivenWeapons: [],
    rivenSelected: null,
    rivenPosPicked: [],
    rivenNegPicked: null,
    rivenMatches: [],
    rivenHighlight: -1,
    openFaq: new Set([0]),
    compareAnimated: false,
  };

  let videoObserver = null;

  function detectLang() {
    try {
      const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}");
      if (saved && (saved.lang === "es" || saved.lang === "en")) return saved.lang;
    } catch {}
    const list = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
    for (let i = 0; i < list.length; i++) {
      const code = String(list[i] || "").toLowerCase();
      if (code.startsWith("es")) return "es";
      if (code.startsWith("en")) return "en";
    }
    return "en";
  }

  function saveLang(lang) {
    let saved = {};
    try {
      const parsed = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return;
      saved = parsed;
    } catch { return; }
    saved.lang = lang;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(saved));
    } catch {}
  }

  function t() {
    return TRANSLATIONS[appState.lang] || TRANSLATIONS.en;
  }

  function formatNumber(n) {
    const locale = appState.lang === "es" ? "es-ES" : "en-US";
    return new Intl.NumberFormat(locale).format(Math.round(n));
  }

  async function fetchJson(url, timeoutMs = 8000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(String(res.status));
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  function getPrimeSlug(itemName) {
    if (!itemName) return "";
    const slug = String(itemName)
      .trim()
      .replaceAll("&", "and")
      .toLowerCase()
      .replaceAll(/[^a-z0-9 ]/g, "")
      .trim()
      .replaceAll(/\s+/g, "_");
    const fixes = {
      kavasa_prime_set: "kavasa_prime_kubrow_collar_set",
      kavasa_prime_blueprint: "kavasa_prime_kubrow_collar_blueprint",
      kavasa_prime_buckle: "kavasa_prime_kubrow_collar_buckle",
      kavasa_prime_band: "kavasa_prime_kubrow_collar_band",
    };
    return fixes[slug] || slug;
  }

  function getRivenSlug(name) {
    if (!name) return "";
    let clean = String(name)
      .toLowerCase()
      .trim()
      .replaceAll("&", "and")
      .replaceAll("-", "_")
      .replaceAll(/\s+/g, "_")
      .replaceAll(/[^a-z0-9_]/g, "")
      .replaceAll(/_+/g, "_");
    if (clean === "dex_furis" || clean === "dex_afuris") return "afuris";
    const overrides = {
      pangolin_prime: "pangolin_sword",
      prime_laser_rifle: "laser_rifle",
      prime_burst_laser: "burst_laser",
      prime_robo_deth: "robo_deth",
      prime_deth_machine_rifle: "deth_machine_rifle",
      vaykor_marelok: "marelok",
      vaykor_hek: "hek",
    };
    if (overrides[clean]) return overrides[clean];
    if (appState.rivenWfm && appState.rivenWfm[clean]) return clean;
    const prefixes = [
      "coda_", "kuva_", "tenet_", "mk1_", "mk_1_", "prisma_", "dex_", "carmine_",
      "telos_", "synoid_", "secura_", "rakta_", "sancti_", "mara_",
      "vaykor_", "dragon_", "prime_",
    ];
    const suffixes = ["_prime", "_vandal", "_wraith", "_coda"];
    let base = clean;
    let changed = true;
    while (changed) {
      changed = false;
      for (const pre of prefixes) {
        if (base.startsWith(pre)) {
          base = base.slice(pre.length);
          changed = true;
        }
      }
      for (const suf of suffixes) {
        if (base.endsWith(suf)) {
          base = base.slice(0, -suf.length);
          changed = true;
        }
      }
    }
    if (base === "pangolin") base = "pangolin_sword";
    if (appState.rivenWfm && appState.rivenWfm[base]) return base;
    return clean;
  }

  function createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function primeIconPath(itemName) {
    if (!itemName) return "";
    const originalName = String(itemName)
      .toLowerCase()
      .trim()
      .replace(/^\d+x\s+/, "");

    if (originalName === "forma blueprint") {
      return "/assets/relic_contents/forma.webp";
    }
    if (originalName === "silva & aegis prime") {
      return "/assets/relic_contents/silva__aegis_prime.webp";
    }
    if (originalName === "kavasa prime" || originalName === "kavasa prime collar") {
      return "/assets/relic_contents/kavasa_prime_kubrow_collar.webp";
    }

    const baseSlug = originalName
      .replace(" set", "")
      .replaceAll(/\s+&\s+/g, "__")
      .replaceAll(/[\s-]+/g, "_")
      .replaceAll(/[^a-z0-9_]/g, "");

    const pPrefix = originalName.includes("prime") ? "prime_" : "";
    const basePath = `/assets/relic_contents/${pPrefix}`;

    if (originalName.includes("systems")) {
      const isArchwing = ["amesha", "odonata", "elytron", "itzal"].some((aw) => originalName.includes(aw));
      return `${basePath}systems${isArchwing ? "_archwing" : ""}.webp`;
    }

    if (/limb(?!o)/.test(originalName)) {
      return `${basePath}blade.webp`;
    }

    if (originalName.includes("string")) {
      return `${basePath}stock.webp`;
    }

    if (
      originalName.includes("grip") ||
      originalName.includes("pouch") ||
      originalName.includes("band")
    ) {
      return `${basePath}grip.webp`;
    }

    const partMappings = [
      ["neuroptics", ["neuroptics"]],
      ["cerebrum", ["cerebrum"]],
      ["carapace", ["carapace"]],
      ["harness", ["harness"]],
      ["wings", ["wings"]],
      ["barrel", ["barrel"]],
      ["receiver", ["receiver"]],
      ["stock", ["stock", "motor"]],
      ["link", ["link", "chain", "buckle"]],
      ["blade", ["blade", "stars"]],
      ["hilt", ["hilt", "handle", "ornament", "tip", "guard"]],
      ["disc", ["disc"]],
      ["boot", ["boot"]],
      ["gauntlet", ["gauntlet"]],
      ["head", ["head"]],
      ["chassis", ["chassis"]],
    ];

    const match = partMappings.find(([, keywords]) => keywords.some((k) => originalName.includes(k)));
    if (match) {
      return `${basePath}${match[0]}.webp`;
    }

    if (originalName.includes("blueprint") || originalName.endsWith(" bp")) {
      const setSlug = baseSlug.replace(/(_blueprint|_bp)$/, "");
      return `/assets/relic_contents/${setSlug}.webp`;
    }

    return `/assets/relic_contents/${baseSlug}.webp`;
  }

  function weaponIconPath(name) {
    if (!name) return "";
    const raw = String(name);
    if (raw.toUpperCase().includes("PRIME")) {
      return primeIconPath(raw);
    }
    const baseName = raw.replace(/\s*\([^)]*\)\s*$/, "").trim();
    let slug = baseName.toLowerCase();
    if (slug.includes("&")) {
      slug = slug.replace(/\s*&\s*/g, "__");
    }
    slug = slug
      .replaceAll(/[\s-]+/g, "_")
      .replaceAll(/[^a-z0-9_]/g, "");
    if (!baseName.includes("&")) {
      slug = slug.replaceAll(/_+/g, "_");
    }
    return slug ? `/assets/relic_contents/${slug}.webp` : "";
  }

  function createThumb(src, className) {
    const img = createEl("img", className || "demo-thumb");
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    if (!src) {
      img.classList.add("is-missing");
      return img;
    }
    img.onerror = () => {
      img.onerror = null;
      img.classList.add("is-missing");
    };
    img.src = src;
    return img;
  }

  function animateCounter(el, target, suffix) {
    if (!el) return;
    if (reducedMotionQuery.matches) {
      el.textContent = `${formatNumber(target)}${suffix}`;
      return;
    }
    const start = performance.now();
    const duration = 700;
    function step(now) {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      el.textContent = `${formatNumber(target * eased)}${suffix}`;
      if (progress < 1) requestAnimationFrame(step);
      else el.textContent = `${formatNumber(target)}${suffix}`;
    }
    requestAnimationFrame(step);
  }

  function renderCounter(key, animate = false) {
    const item = appState.counters[key];
    const valueEl = document.getElementById(`counter-${key}`);
    const statusEl = document.getElementById(`status-${key}`);
    const dict = t();
    if (statusEl) {
      statusEl.classList.remove("is-live", "is-fallback");
      if (item.mode === "live") {
        statusEl.textContent = dict.statusLive;
        statusEl.classList.add("is-live");
      } else if (item.mode === "fallback") {
        statusEl.textContent = dict.statusFallback;
        statusEl.classList.add("is-fallback");
      } else {
        statusEl.textContent = dict.statusLoading;
      }
    }
    if (!valueEl) return;
    if (animate) animateCounter(valueEl, item.value, item.suffix);
    else valueEl.textContent = `${formatNumber(item.value)}${item.suffix}`;
  }

  function initHeroCanvas() {
    const canvas = document.getElementById("hero-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const theme = getComputedStyle(document.documentElement);
    const goldColor = theme.getPropertyValue("--accent").trim();
    const violetColor = theme.getPropertyValue("--accent-alt").trim();
    let width = 0;
    let height = 0;
    let particles = [];
    let rafId = 0;
    let visible = true;

    function buildParticles() {
      const count = width < 640 ? 18 : 34;
      particles = Array.from({ length: count }, (_, idx) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.34,
        vy: (Math.random() - 0.5) * 0.28,
        r: 1.2 + Math.random() * 2.1,
        gold: idx % 4 === 0,
      }));
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildParticles();
      drawFrame(false);
    }

    function drawFrame(step) {
      ctx.clearRect(0, 0, width, height);
      const maxDist = width < 640 ? 95 : 135;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (step) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.x < 0 || p.x > width) p.vx *= -1;
          if (p.y < 0 || p.y > height) p.vy *= -1;
        }

        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j];
          const dx = p.x - q.x;
          const dy = p.y - q.y;
          const dist = Math.hypot(dx, dy);
          if (dist < maxDist) {
            ctx.globalAlpha = (1 - dist / maxDist) * 0.14;
            ctx.strokeStyle = p.gold || q.gold ? goldColor : violetColor;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.stroke();
          }
        }

        ctx.globalAlpha = 0.72;
        ctx.fillStyle = p.gold ? goldColor : violetColor;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function stop() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    function loop() {
      drawFrame(true);
      rafId = requestAnimationFrame(loop);
    }

    function syncRun() {
      stop();
      if (reducedMotionQuery.matches || !visible || document.hidden) {
        drawFrame(false);
        return;
      }
      rafId = requestAnimationFrame(loop);
    }

    let resizeTimer = 0;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        resize();
        syncRun();
      }, 140);
    });

    document.addEventListener("visibilitychange", syncRun);
    if (reducedMotionQuery.addEventListener) reducedMotionQuery.addEventListener("change", syncRun);

    if ("IntersectionObserver" in window) {
      const heroObs = new IntersectionObserver(
        (entries) => {
          visible = entries.some((e) => e.isIntersecting);
          syncRun();
        },
        { threshold: 0.05 }
      );
      heroObs.observe(canvas);
    }

    resize();
    syncRun();
  }

  function initReveals() {
    const targets = document.querySelectorAll(".reveal");
    if (reducedMotionQuery.matches || !("IntersectionObserver" in window)) {
      targets.forEach((el) => el.classList.add("is-visible"));
      appState.compareAnimated = true;
      document.getElementById("compare-table")?.classList.add("is-animated");
      return;
    }

    const obs = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          if (entry.target.id === "compare") {
            appState.compareAnimated = true;
            document.getElementById("compare-table")?.classList.add("is-animated");
          }
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.12 }
    );

    targets.forEach((el) => obs.observe(el));
  }

  function ensureVideoObserver() {
    if (videoObserver || !("IntersectionObserver" in window)) return;
    videoObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const video = entry.target;
          const slide = video.closest(".media-slide");
          const isSlideActive = !slide || slide.classList.contains("is-active");
          if (entry.isIntersecting && isSlideActive && !reducedMotionQuery.matches) {
            video.play().catch(() => {});
          } else {
            video.pause();
          }
        });
      },
      { threshold: 0.2 }
    );
  }

  function hydrateVideoSlide(slide) {
    const videoSrc = slide.getAttribute("data-video");
    if (!videoSrc || slide.querySelector("video")) return;
    const poster = slide.getAttribute("data-poster") || "";
    const video = document.createElement("video");
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = "none";
    if (poster) video.poster = poster;
    if (reducedMotionQuery.matches) video.controls = true;
    else video.autoplay = true;

    const source = document.createElement("source");
    source.src = videoSrc;
    source.type = "video/webm";
    video.appendChild(source);

    const img = slide.querySelector("img");
    const fallbackToImg = () => {
      if (videoObserver) videoObserver.unobserve(video);
      video.remove();
      if (img) img.hidden = false;
    };
    source.addEventListener("error", fallbackToImg);
    video.addEventListener("error", fallbackToImg);

    if (img) img.hidden = true;
    slide.prepend(video);
    ensureVideoObserver();
    if (videoObserver) videoObserver.observe(video);
  }

  function syncCarouselVideos() {
    const viewport = document.getElementById("carousel-viewport");
    if (!viewport) return;
    viewport.querySelectorAll(".media-slide").forEach((slide) => {
      const video = slide.querySelector("video");
      if (slide.classList.contains("is-active")) {
        const img = slide.querySelector("img[data-src]");
        if (img) {
          img.src = img.dataset.src;
          delete img.dataset.src;
        }
        hydrateVideoSlide(slide);
        const activeVideo = slide.querySelector("video");
        if (activeVideo && !reducedMotionQuery.matches) {
          activeVideo.play().catch(() => {});
        }
      } else if (video) {
        video.pause();
      }
    });
  }

  function renderFeatureStage() {
    const tab = appState.activeTab;
    const mod = t().modules[tab];
    const mediaList = FEATURE_MEDIA[tab] || [];
    let activeIdx = appState.slideByTab[tab] || 0;
    if (activeIdx < 0 || activeIdx >= mediaList.length) activeIdx = 0;
    appState.slideByTab[tab] = activeIdx;

    const panel = document.getElementById("panel-feature");
    const heading = document.getElementById("feature-heading");
    const desc = document.getElementById("feature-desc");
    const bullets = document.getElementById("feature-bullets");
    const picker = document.getElementById("slide-picker");
    const viewport = document.getElementById("carousel-viewport");
    const caption = document.getElementById("carousel-caption");
    const counter = document.getElementById("carousel-counter");

    if (panel) panel.setAttribute("aria-labelledby", `tab-${tab}`);
    if (heading) heading.textContent = mod.heading;
    if (desc) desc.textContent = mod.desc;

    if (bullets) {
      bullets.textContent = "";
      mod.bullets.forEach((line) => {
        bullets.appendChild(createEl("li", "", line));
      });
    }

    if (picker) {
      picker.textContent = "";
      mediaList.forEach((_, idx) => {
        const slideText = mod.slides[idx] || { label: String(idx + 1) };
        const btn = createEl("button", `slide-pill${idx === activeIdx ? " is-active" : ""}`, slideText.label);
        btn.type = "button";
        btn.setAttribute("aria-pressed", String(idx === activeIdx));
        btn.addEventListener("click", () => {
          appState.slideByTab[tab] = idx;
          updateCarouselSlide();
        });
        picker.appendChild(btn);
      });
    }

    if (viewport) {
      viewport.querySelectorAll("video").forEach((v) => {
        if (videoObserver) videoObserver.unobserve(v);
        v.pause();
      });
      viewport.textContent = "";
      mediaList.forEach((media, idx) => {
        const slideText = mod.slides[idx] || { alt: media.file, caption: "" };
        const slide = createEl("div", `media-slide${idx === activeIdx ? " is-active" : ""}`);
        const assetPath = `/assets/about/${media.file}`;
        if (typeof media.video === "string") {
          slide.setAttribute("data-video", media.video);
          slide.setAttribute("data-poster", assetPath);
        }

        const img = document.createElement("img");
        img.alt = slideText.alt;
        img.loading = "lazy";
        img.decoding = "async";
        img.dataset.src = assetPath;
        img.addEventListener("error", () => {
          slide.classList.add("is-missing");
        });

        const fallback = createEl("div", "media-fallback");
        fallback.appendChild(createEl("span", "", slideText.caption || slideText.alt));
        fallback.appendChild(createEl("span", "", t().missingMediaHint));

        slide.appendChild(img);
        slide.appendChild(fallback);
        viewport.appendChild(slide);
      });
    }

    if (caption) caption.textContent = (mod.slides[activeIdx] || {}).caption || "";
    if (counter) counter.textContent = `${activeIdx + 1} / ${mediaList.length}`;
    syncCarouselVideos();
  }

  function updateCarouselSlide() {
    const tab = appState.activeTab;
    const mod = t().modules[tab];
    const mediaList = FEATURE_MEDIA[tab] || [];
    const idx = appState.slideByTab[tab] || 0;

    document.querySelectorAll("#carousel-viewport .media-slide").forEach((slide, i) => {
      slide.classList.toggle("is-active", i === idx);
    });
    document.querySelectorAll("#slide-picker .slide-pill").forEach((pill, i) => {
      const on = i === idx;
      pill.classList.toggle("is-active", on);
      pill.setAttribute("aria-pressed", String(on));
    });

    const caption = document.getElementById("carousel-caption");
    const counter = document.getElementById("carousel-counter");
    if (caption) caption.textContent = (mod.slides[idx] || {}).caption || "";
    if (counter) counter.textContent = `${idx + 1} / ${mediaList.length}`;
    syncCarouselVideos();
  }

  function stepCarousel(delta) {
    const tab = appState.activeTab;
    const len = (FEATURE_MEDIA[tab] || []).length;
    if (!len) return;
    appState.slideByTab[tab] = ((appState.slideByTab[tab] || 0) + delta + len) % len;
    updateCarouselSlide();
  }

  function initFeatureControls() {
    const tabButtons = Array.from(document.querySelectorAll(".feature-tabs .tab-btn"));

    function activateTab(tabName) {
      appState.activeTab = tabName;
      tabButtons.forEach((btn) => {
        const on = btn.dataset.tab === tabName;
        btn.classList.toggle("is-active", on);
        btn.setAttribute("aria-selected", String(on));
      });
      renderFeatureStage();
    }

    tabButtons.forEach((btn, idx) => {
      btn.addEventListener("click", () => activateTab(btn.dataset.tab));
      btn.addEventListener("keydown", (e) => {
        let next = -1;
        if (e.key === "ArrowRight") next = (idx + 1) % tabButtons.length;
        else if (e.key === "ArrowLeft") next = (idx - 1 + tabButtons.length) % tabButtons.length;
        else if (e.key === "Home") next = 0;
        else if (e.key === "End") next = tabButtons.length - 1;
        if (next >= 0) {
          e.preventDefault();
          tabButtons[next].focus();
          activateTab(tabButtons[next].dataset.tab);
        }
      });
    });

    document.getElementById("carousel-prev")?.addEventListener("click", () => stepCarousel(-1));
    document.getElementById("carousel-next")?.addEventListener("click", () => stepCarousel(1));

    const shell = document.querySelector(".carousel-shell");
    if (shell) {
      shell.addEventListener("keydown", (e) => {
        if (e.key === "ArrowLeft") stepCarousel(-1);
        else if (e.key === "ArrowRight") stepCarousel(1);
      });
      let touchStartX = 0;
      shell.addEventListener("touchstart", (e) => {
        touchStartX = e.changedTouches[0]?.clientX || 0;
      }, { passive: true });
      shell.addEventListener("touchend", (e) => {
        const endX = e.changedTouches[0]?.clientX || 0;
        const diff = endX - touchStartX;
        if (Math.abs(diff) > 40) stepCarousel(diff < 0 ? 1 : -1);
      }, { passive: true });
    }
  }

  function makeCheckSvg() {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("class", "check-svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2.4");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(svgNS, "path");
    path.setAttribute("d", "M5 13l4 4L19 7");
    svg.appendChild(path);
    return svg;
  }

  function makeDashSvg() {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("class", "icon");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("aria-hidden", "true");
    const line = document.createElementNS(svgNS, "line");
    line.setAttribute("x1", "6");
    line.setAttribute("y1", "12");
    line.setAttribute("x2", "18");
    line.setAttribute("y2", "12");
    svg.appendChild(line);
    return svg;
  }

  function buildCompareCell(status) {
    const td = document.createElement("td");
    const dict = t();
    if (status === "yes") {
      const wrap = createEl("span", "cmp-cell cmp-yes");
      wrap.appendChild(makeCheckSvg());
      wrap.appendChild(createEl("span", "", dict.cmpYes));
      td.appendChild(wrap);
    } else if (status === "wip") {
      td.appendChild(createEl("span", "pill-badge pill-wip", dict.cmpWip));
    } else {
      const wrap = createEl("span", "cmp-cell cmp-no");
      wrap.appendChild(makeDashSvg());
      wrap.appendChild(createEl("span", "", dict.cmpNo));
      td.appendChild(wrap);
    }
    return td;
  }

  function renderCompareTable() {
    const tbody = document.getElementById("compare-tbody");
    const table = document.getElementById("compare-table");
    if (!tbody) return;
    tbody.textContent = "";
    t().compareRows.forEach((row) => {
      const tr = document.createElement("tr");
      const nameCell = document.createElement("td");
      nameCell.appendChild(createEl("span", "cmp-feature-name", row.name));
      nameCell.appendChild(createEl("span", "cmp-feature-note", row.note));
      tr.appendChild(nameCell);
      tr.appendChild(buildCompareCell(row.web));
      tr.appendChild(buildCompareCell(row.desktop));
      tbody.appendChild(tr);
    });
    if (table && appState.compareAnimated) {
      table.classList.add("is-animated");
    }
  }

  function renderFaq() {
    const list = document.getElementById("faq-list");
    if (!list) return;
    list.textContent = "";
    const svgNS = "http://www.w3.org/2000/svg";

    t().faqs.forEach((entry, idx) => {
      const isOpen = appState.openFaq.has(idx);
      const item = createEl("article", "faq-item");
      const btn = createEl("button", "faq-trigger");
      btn.type = "button";
      btn.id = `faq-btn-${idx}`;
      btn.setAttribute("aria-expanded", String(isOpen));
      btn.setAttribute("aria-controls", `faq-panel-${idx}`);
      btn.appendChild(createEl("span", "", entry.q));

      const chev = document.createElementNS(svgNS, "svg");
      chev.setAttribute("class", "faq-chevron");
      chev.setAttribute("viewBox", "0 0 24 24");
      chev.setAttribute("fill", "none");
      chev.setAttribute("stroke", "currentColor");
      chev.setAttribute("stroke-width", "2");
      chev.setAttribute("stroke-linecap", "round");
      chev.setAttribute("stroke-linejoin", "round");
      chev.setAttribute("aria-hidden", "true");
      const poly = document.createElementNS(svgNS, "polyline");
      poly.setAttribute("points", "6 9 12 15 18 9");
      chev.appendChild(poly);
      btn.appendChild(chev);

      const panel = createEl("div", `faq-panel${isOpen ? " is-open" : ""}`);
      panel.id = `faq-panel-${idx}`;
      panel.setAttribute("role", "region");
      panel.setAttribute("aria-labelledby", btn.id);
      const inner = createEl("div", "faq-panel-inner");
      inner.appendChild(createEl("p", "", entry.a));
      panel.appendChild(inner);

      btn.addEventListener("click", () => {
        const nowOpen = !appState.openFaq.has(idx);
        if (nowOpen) appState.openFaq.add(idx);
        else appState.openFaq.delete(idx);
        btn.setAttribute("aria-expanded", String(nowOpen));
        panel.classList.toggle("is-open", nowOpen);
      });

      item.appendChild(btn);
      item.appendChild(panel);
      list.appendChild(item);
    });
  }

  async function loadFallbackPrimeCatalog() {
    try {
      const [entities, weapons] = await Promise.all([
        fetchJson("/assets/json/cleaned_entities.json", 6000),
        fetchJson("/assets/json/cleaned_weapons.json", 6000).catch(() => []),
      ]);
      const sets = {};
      const items = [];
      const bpCats = new Set(["Warframes", "Archwing"]);
      const bpParts = new Set(["Chassis", "Neuroptics", "Systems", "Harness", "Wings"]);

      const all = [...(Array.isArray(entities) ? entities : []), ...(Array.isArray(weapons) ? weapons : [])];
      all.forEach((entry) => {
        if (!entry?.name || (!entry.isPrime && !/ Prime$/.test(entry.name))) return;
        const setName = `${entry.name} Set`;
        const parts = (entry.components || [])
          .filter((c) => c.ducats > 0 || (Array.isArray(c.drops) && c.drops.length > 0))
          .map((c) => {
            const base = /\bPrime\b/.test(c.name) ? c.name : `${entry.name} ${c.name}`;
            const needsBp = bpCats.has(entry.category) && bpParts.has(c.name);
            return needsBp ? `${base} Blueprint` : base;
          });
        if (parts.length) {
          sets[setName] = parts;
          parts.forEach((p) => items.push(p));
        }
      });
      return { sets, items };
    } catch {
      return null;
    }
  }

  function buildPrimeSearchList() {
    const entries = [];
    const seen = new Set();
    Object.keys(appState.primeSets).sort().forEach((setName) => {
      if (seen.has(setName)) return;
      seen.add(setName);
      entries.push({ name: setName, isSet: true });
    });
    appState.primeItems.forEach((itemName) => {
      if (seen.has(itemName)) return;
      seen.add(itemName);
      entries.push({ name: itemName, isSet: false });
    });
    if (!entries.length) {
      FALLBACK_POPULAR_PRIMES.forEach((name) => entries.push({ name, isSet: true }));
    }
    return entries;
  }

  async function fetchBatchPrices(slugs) {
    const missing = slugs.filter((s) => s && appState.pricesMap[s] === undefined);
    if (!missing.length) return;
    try {
      const data = await fetchJson(`${API_BASE}?type=prices_batch&q=${encodeURIComponent(missing.join(","))}`, 9000);
      if (data && typeof data === "object") {
        missing.forEach((s) => {
          if (typeof data[s] === "number" && Number.isFinite(data[s])) {
            appState.pricesMap[s] = data[s];
          }
        });
      }
    } catch {}
  }

  function findParentSet(partName) {
    for (const [setName, parts] of Object.entries(appState.primeSets)) {
      if (Array.isArray(parts) && parts.includes(partName)) return setName;
    }
    return null;
  }

  async function selectPrimeItem(itemName) {
    appState.primeSelected = itemName;
    const input = document.getElementById("prime-search-input");
    const clearBtn = document.getElementById("prime-clear-btn");
    const listbox = document.getElementById("prime-listbox");
    if (input) {
      input.value = itemName;
      input.setAttribute("aria-expanded", "false");
    }
    if (clearBtn) clearBtn.hidden = false;
    if (listbox) listbox.hidden = true;

    document.querySelectorAll("#prime-quick-chips .chip").forEach((chip) => {
      chip.classList.toggle("is-selected", chip.dataset.primePick === itemName);
    });

    const box = document.getElementById("prime-result");
    if (box) {
      box.textContent = "";
      box.appendChild(createEl("p", "demo-empty", t().demoPrimeLoading));
    }

    const isSet = Boolean(appState.primeSets[itemName]) || /\sSet$/i.test(itemName);
    const parts = isSet ? (appState.primeSets[itemName] || []) : [];
    const parentSet = isSet ? null : findParentSet(itemName);
    const slugs = [getPrimeSlug(itemName)];
    parts.forEach((p) => slugs.push(getPrimeSlug(p)));
    if (parentSet) slugs.push(getPrimeSlug(parentSet));

    await fetchBatchPrices([...new Set(slugs)]);
    if (appState.primeSelected === itemName) renderPrimeResult();
  }

  function formatPlat(val) {
    if (typeof val === "number" && Number.isFinite(val) && val > 0) {
      return `${formatNumber(val)} ${t().platUnit}`;
    }
    return t().demoPrimeNoData;
  }

  function renderPrimeResult() {
    const box = document.getElementById("prime-result");
    if (!box) return;
    const dict = t();
    const itemName = appState.primeSelected;
    box.textContent = "";

    if (!itemName) {
      box.appendChild(createEl("p", "demo-empty", dict.demoPrimeEmpty));
      return;
    }

    const isSet = Boolean(appState.primeSets[itemName]) || /\sSet$/i.test(itemName);
    const slug = getPrimeSlug(itemName);
    const mainPrice = appState.pricesMap[slug];
    const parts = isSet ? (appState.primeSets[itemName] || []) : [];
    const parentSet = isSet ? null : findParentSet(itemName);
    const baseName = (parentSet || itemName).replace(/\s+Set$/i, "");

    const top = createEl("div", "result-top");
    const head = createEl("div", "result-head");
    head.appendChild(createThumb(primeIconPath(itemName), "demo-thumb"));
    const info = createEl("div");
    info.appendChild(createEl("h4", "result-name", itemName));
    info.appendChild(createEl("p", "result-sub", isSet ? dict.demoPrimeSetKind : dict.demoPrimePartKind));
    head.appendChild(info);
    top.appendChild(head);

    const badge = createEl("div", "price-badge");
    if (typeof mainPrice === "number" && mainPrice > 0) {
      badge.appendChild(createEl("span", "", formatNumber(mainPrice)));
      badge.appendChild(createEl("span", "price-unit", dict.platUnit));
    } else {
      badge.appendChild(createEl("span", "price-unit", dict.demoPrimeNoData));
    }
    top.appendChild(badge);
    box.appendChild(top);

    if (isSet && parts.length) {
      let partsSum = 0;
      let pricedCount = 0;
      parts.forEach((p) => {
        const val = appState.pricesMap[getPrimeSlug(p)];
        if (typeof val === "number" && val > 0) {
          partsSum += val;
          pricedCount++;
        }
      });

      const kpi = createEl("div", "kpi-row");
      const k1 = createEl("div", "kpi-box");
      k1.appendChild(createEl("span", "kpi-box-label", dict.demoPrimeSetLabel));
      k1.appendChild(createEl("span", "kpi-box-val", formatPlat(mainPrice)));
      const k2 = createEl("div", "kpi-box");
      k2.appendChild(createEl("span", "kpi-box-label", dict.demoPrimePartsSumLabel));
      k2.appendChild(createEl("span", "kpi-box-val", pricedCount ? formatPlat(partsSum) : dict.demoPrimeNoData));
      const k3 = createEl("div", "kpi-box");
      k3.appendChild(createEl("span", "kpi-box-label", dict.demoPrimeDiffLabel));
      if (typeof mainPrice === "number" && mainPrice > 0 && pricedCount) {
        const diff = mainPrice - partsSum;
        k3.appendChild(createEl("span", "kpi-box-val", `${diff >= 0 ? "+" : ""}${formatNumber(diff)} ${dict.platUnit}`));
      } else {
        k3.appendChild(createEl("span", "kpi-box-val", dict.demoPrimeNoData));
      }
      kpi.append(k1, k2, k3);
      box.appendChild(kpi);

      box.appendChild(createEl("span", "stat-section-label", dict.demoPrimeBreakdown));
      const ul = createEl("ul", "parts-list");
      parts.forEach((part) => {
        const li = createEl("li", "parts-row");
        li.appendChild(createThumb(primeIconPath(part), "demo-thumb demo-thumb-sm"));
        li.appendChild(createEl("span", "parts-name", part));
        li.appendChild(createEl("span", "parts-price", formatPlat(appState.pricesMap[getPrimeSlug(part)])));
        ul.appendChild(li);
      });
      box.appendChild(ul);
    } else if (parentSet) {
      const kpi = createEl("div", "kpi-row");
      const k1 = createEl("div", "kpi-box");
      k1.appendChild(createEl("span", "kpi-box-label", dict.demoPrimePartPriceLabel));
      k1.appendChild(createEl("span", "kpi-box-val", formatPlat(mainPrice)));
      const k2 = createEl("div", "kpi-box");
      k2.appendChild(createEl("span", "kpi-box-label", dict.demoPrimeParentSetLabel));
      k2.appendChild(createEl("span", "kpi-box-val", formatPlat(appState.pricesMap[getPrimeSlug(parentSet)])));
      kpi.append(k1, k2);
      box.appendChild(kpi);
    } else if (!(typeof mainPrice === "number" && mainPrice > 0)) {
      box.appendChild(createEl("p", "demo-empty", dict.demoPrimeUnavailable));
    }

    const actions = createEl("div", "result-actions");
    const openLink = createEl("a", "btn btn-sm btn-primary", dict.demoPrimeOpenApp);
    openLink.href = `/#set/${encodeURIComponent(baseName)}`;
    actions.appendChild(openLink);
    box.appendChild(actions);
  }

  function listaDeDemo(input, listbox, resaltado) {
    return {
      closeList() {
        listbox.hidden = true;
        input.setAttribute("aria-expanded", "false");
        input.removeAttribute("aria-activedescendant");
        appState[resaltado] = -1;
      },
      updateHighlight() {
        listbox.querySelectorAll(".listbox-item").forEach((li, idx) => {
          const activo = idx === appState[resaltado];
          li.setAttribute("aria-selected", String(activo));
          if (!activo) return;
          input.setAttribute("aria-activedescendant", li.id);
          li.scrollIntoView({ block: "nearest" });
        });
      },
    };
  }

  function initPrimeDemo() {
    const input = document.getElementById("prime-search-input");
    const listbox = document.getElementById("prime-listbox");
    const clearBtn = document.getElementById("prime-clear-btn");
    if (!input || !listbox) return;

    const { closeList, updateHighlight } = listaDeDemo(input, listbox, "primeHighlight");

    function renderMatches(query) {
      const q = String(query || "").trim().toLowerCase();
      const all = buildPrimeSearchList();
      const scored = [];
      for (const entry of all) {
        const low = entry.name.toLowerCase();
        if (q && !low.includes(q)) continue;
        const rank = (low.startsWith(q) ? 0 : 2) + (entry.isSet ? 0 : 1);
        scored.push({ entry, rank });
      }
      scored.sort((a, b) => a.rank - b.rank || a.entry.name.localeCompare(b.entry.name));
      appState.primeMatches = scored.slice(0, 10).map((s) => s.entry);
      appState.primeHighlight = appState.primeMatches.length ? 0 : -1;

      listbox.textContent = "";
      if (!appState.primeMatches.length) {
        closeList();
        return;
      }

      appState.primeMatches.forEach((entry, idx) => {
        const li = createEl("li", "listbox-item");
        li.setAttribute("role", "option");
        li.id = `prime-opt-${idx}`;
        li.setAttribute("aria-selected", String(idx === appState.primeHighlight));
        li.appendChild(createEl("span", "", entry.name));
        const liveVal = appState.pricesMap[getPrimeSlug(entry.name)];
        li.appendChild(createEl("span", "listbox-meta", typeof liveVal === "number" && liveVal > 0 ? `${formatNumber(liveVal)} ${t().platUnit}` : (entry.isSet ? t().demoPrimeSetKind : t().demoPrimePartKind)));
        li.addEventListener("mousedown", (e) => {
          e.preventDefault();
          selectPrimeItem(entry.name);
        });
        listbox.appendChild(li);
      });

      listbox.hidden = false;
      input.setAttribute("aria-expanded", "true");
      if (appState.primeHighlight >= 0) input.setAttribute("aria-activedescendant", `prime-opt-${appState.primeHighlight}`);
    }

    input.addEventListener("input", () => {
      if (clearBtn) clearBtn.hidden = !input.value.trim();
      renderMatches(input.value);
    });

    input.addEventListener("focus", () => {
      renderMatches(input.value);
    });

    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (listbox.hidden) renderMatches(input.value);
        else if (appState.primeMatches.length) {
          appState.primeHighlight = (appState.primeHighlight + 1) % appState.primeMatches.length;
          updateHighlight();
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (!listbox.hidden && appState.primeMatches.length) {
          appState.primeHighlight = (appState.primeHighlight - 1 + appState.primeMatches.length) % appState.primeMatches.length;
          updateHighlight();
        }
      } else if (e.key === "Enter") {
        if (!listbox.hidden && appState.primeHighlight >= 0 && appState.primeMatches[appState.primeHighlight]) {
          e.preventDefault();
          selectPrimeItem(appState.primeMatches[appState.primeHighlight].name);
        }
      } else if (e.key === "Escape") {
        closeList();
      }
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".demo-card-prime .combo-wrap")) closeList();
    });

    clearBtn?.addEventListener("click", () => {
      input.value = "";
      clearBtn.hidden = true;
      appState.primeSelected = null;
      document.querySelectorAll("#prime-quick-chips .chip").forEach((c) => c.classList.remove("is-selected"));
      renderPrimeResult();
      closeList();
      input.focus();
    });

    document.querySelectorAll("#prime-quick-chips .chip").forEach((chip) => {
      chip.addEventListener("click", () => selectPrimeItem(chip.dataset.primePick));
    });
  }

  let rivenDataPromise = null;

  function ensureRivenDatasets() {
    if (rivenDataPromise) return rivenDataPromise;
    rivenDataPromise = Promise.all([
      fetchJson("/metastats.json", 7000).catch(() => null),
      appState.rivenWfm ? Promise.resolve({ armas: appState.rivenWfm }) : fetchJson("/assets/ml/wfm_mercado.json", 7000).catch(() => null),
    ]).then(([meta, wfm]) => {
      if (meta && typeof meta === "object") appState.rivenMeta = meta;
      if (wfm && wfm.armas && typeof wfm.armas === "object") appState.rivenWfm = wfm.armas;
      const names = new Set();
      if (appState.rivenMeta) Object.keys(appState.rivenMeta).forEach((k) => names.add(k));
      if (!names.size && appState.rivenWfm) {
        Object.keys(appState.rivenWfm).forEach((slug) => {
          const pretty = slug.split("_").map((w) => w ? w[0].toUpperCase() + w.slice(1) : "").join(" ");
          names.add(pretty);
        });
      }
      if (!names.size) FALLBACK_POPULAR_RIVENS.forEach((n) => names.add(n));
      appState.rivenWeapons = Array.from(names).sort((a, b) => a.localeCompare(b));
    });
    return rivenDataPromise;
  }

  function findWeaponMeta(weaponName) {
    if (!appState.rivenMeta) return null;
    if (appState.rivenMeta[weaponName]) return appState.rivenMeta[weaponName];
    const target = weaponName.toLowerCase();
    const key = Object.keys(appState.rivenMeta).find((k) => k.toLowerCase() === target);
    return key ? appState.rivenMeta[key] : null;
  }

  async function selectRivenWeapon(weaponName) {
    appState.rivenSelected = weaponName;
    appState.rivenPosPicked = [];
    appState.rivenNegPicked = null;

    const input = document.getElementById("riven-search-input");
    const clearBtn = document.getElementById("riven-clear-btn");
    const listbox = document.getElementById("riven-listbox");
    if (input) {
      input.value = weaponName;
      input.setAttribute("aria-expanded", "false");
    }
    if (clearBtn) clearBtn.hidden = false;
    if (listbox) listbox.hidden = true;

    document.querySelectorAll("#riven-quick-chips .chip").forEach((chip) => {
      chip.classList.toggle("is-selected", chip.dataset.rivenPick === weaponName);
    });

    const box = document.getElementById("riven-result");
    if (box && !appState.rivenMeta) {
      box.textContent = "";
      box.appendChild(createEl("p", "demo-empty", t().demoRivenLoading));
    }

    await ensureRivenDatasets();
    if (appState.rivenSelected === weaponName) renderRivenResult();
  }

  function renderRivenResult() {
    const box = document.getElementById("riven-result");
    if (!box) return;
    const dict = t();
    const weapon = appState.rivenSelected;
    box.textContent = "";

    if (!weapon) {
      box.appendChild(createEl("p", "demo-empty", dict.demoRivenEmpty));
      return;
    }

    const meta = findWeaponMeta(weapon);
    const wfmEntry = appState.rivenWfm ? appState.rivenWfm[getRivenSlug(weapon)] : null;
    const unrolled = Array.isArray(wfmEntry?.sin_tirar) ? wfmEntry.sin_tirar : null;
    const rolled = Array.isArray(wfmEntry?.tirado) ? wfmEntry.tirado : null;

    const top = createEl("div", "result-top");
    const head = createEl("div", "result-head");
    head.appendChild(createThumb(weaponIconPath(weapon), "demo-thumb"));
    const info = createEl("div");
    info.appendChild(createEl("h4", "result-name", weapon));
    if (unrolled || rolled) {
      const totalN = (unrolled?.[0] || 0) + (rolled?.[0] || 0);
      info.appendChild(createEl("p", "result-sub", `${formatNumber(totalN)} ${dict.demoRivenSamples}`));
    }
    head.appendChild(info);
    top.appendChild(head);
    box.appendChild(top);

    if (meta || wfmEntry) {
      const kpi = createEl("div", "kpi-row");
      const k1 = createEl("div", "kpi-box");
      k1.appendChild(createEl("span", "kpi-box-label", dict.demoRivenUnrolled));
      k1.appendChild(createEl("span", "kpi-box-val", unrolled ? `${formatNumber(unrolled[2])} ${dict.platUnit}` : dict.demoPrimeNoData));

      const k2 = createEl("div", "kpi-box");
      k2.appendChild(createEl("span", "kpi-box-label", dict.demoRivenRolled));
      k2.appendChild(createEl("span", "kpi-box-val", rolled ? `${formatNumber(rolled[2])} ${dict.platUnit}` : dict.demoPrimeNoData));

      const k3 = createEl("div", "kpi-box");
      k3.appendChild(createEl("span", "kpi-box-label", dict.demoRivenDeMedian));
      k3.appendChild(createEl("span", "kpi-box-val", typeof meta?.official_median === "number" ? `${formatNumber(meta.official_median)} ${dict.platUnit}` : dict.demoPrimeNoData));

      kpi.append(k1, k2, k3);
      box.appendChild(kpi);

      const metaPos = Array.isArray(meta?.pos) ? meta.pos : [];
      const metaNeg = Array.isArray(meta?.neg) ? meta.neg : [];
      const posChoices = Array.from(new Set([...metaPos, ...EXTRA_POS_STATS])).slice(0, 8);
      const negChoices = Array.from(new Set([...metaNeg, ...EXTRA_NEG_STATS])).slice(0, 6);

      if (metaPos.length) {
        box.appendChild(createEl("span", "stat-section-label", dict.demoRivenWanted));
        const wantWrap = createEl("div", "want-chips");
        metaPos.forEach((stat) => {
          wantWrap.appendChild(createEl("span", "want-chip", stat));
        });
        box.appendChild(wantWrap);
      }

      box.appendChild(createEl("span", "stat-section-label", dict.demoRivenPosPick));
      const posWrap = createEl("div", "stat-chips");
      posChoices.forEach((stat) => {
        const picked = appState.rivenPosPicked.includes(stat);
        const btn = createEl("button", `stat-chip${picked ? " is-pos" : ""}`, `+ ${stat}`);
        btn.type = "button";
        btn.setAttribute("aria-pressed", String(picked));
        btn.addEventListener("click", () => {
          if (appState.rivenPosPicked.includes(stat)) {
            appState.rivenPosPicked = appState.rivenPosPicked.filter((s) => s !== stat);
          } else if (appState.rivenPosPicked.length < 3) {
            appState.rivenPosPicked = [...appState.rivenPosPicked, stat];
          } else {
            appState.rivenPosPicked = [...appState.rivenPosPicked.slice(1), stat];
          }
          renderRivenResult();
        });
        posWrap.appendChild(btn);
      });
      box.appendChild(posWrap);

      box.appendChild(createEl("span", "stat-section-label", dict.demoRivenNegPick));
      const negWrap = createEl("div", "stat-chips");
      negChoices.forEach((stat) => {
        const picked = appState.rivenNegPicked === stat;
        const btn = createEl("button", `stat-chip${picked ? " is-neg" : ""}`, `- ${stat}`);
        btn.type = "button";
        btn.setAttribute("aria-pressed", String(picked));
        btn.addEventListener("click", () => {
          appState.rivenNegPicked = picked ? null : stat;
          renderRivenResult();
        });
        negWrap.appendChild(btn);
      });
      box.appendChild(negWrap);

      const summary = createEl("p", "stat-summary");
      if (!appState.rivenPosPicked.length && !appState.rivenNegPicked) {
        summary.textContent = dict.demoRivenMetaSummaryNone;
      } else {
        const metaPosLower = new Set(metaPos.map((s) => s.toLowerCase()));
        const metaNegLower = new Set(metaNeg.map((s) => s.toLowerCase()));
        const posHit = appState.rivenPosPicked.filter((s) => metaPosLower.has(s.toLowerCase())).length;
        const lowNeg = appState.rivenNegPicked ? appState.rivenNegPicked.toLowerCase() : "";
        const harmlessNeg = Boolean(
          lowNeg &&
          (metaNegLower.has(lowNeg) || lowNeg === "zoom" || lowNeg === "ammo maximum" || lowNeg.includes("infested")) &&
          !metaPosLower.has(lowNeg)
        );
        if (appState.rivenPosPicked.length) {
          const negNote = lowNeg ? (harmlessNeg ? dict.demoRivenNegGood : dict.demoRivenNegBad) : "";
          summary.textContent = dict.demoRivenMetaSummary
            .replace("{posHit}", String(posHit))
            .replace("{posTotal}", String(appState.rivenPosPicked.length))
            .replace("{weapon}", weapon)
            .replace("{negNote}", negNote);
        } else {
          const negOnly = harmlessNeg ? dict.demoRivenNegOnlyGood : dict.demoRivenNegOnlyBad;
          summary.textContent = dict.demoRivenMetaSummaryNegOnly
            .replace("{weapon}", weapon)
            .replace("{negOnly}", negOnly);
        }
      }
      box.appendChild(summary);
    } else {
      box.appendChild(createEl("p", "demo-empty", dict.demoRivenNoWeaponData));
    }

    const actions = createEl("div", "result-actions");
    const guideLink = createEl("a", "btn btn-sm btn-riven", dict.demoRivenGuideBtn.replace("{weapon}", weapon));
    guideLink.href = `/#riven/${encodeURIComponent(weapon)}`;
    const appLink = createEl("a", "btn btn-sm btn-ghost", dict.demoRivenAppBtn);
    appLink.href = `/#riven/${encodeURIComponent(weapon)}`;
    actions.append(guideLink, appLink);
    box.appendChild(actions);
  }

  function initRivenDemo() {
    const input = document.getElementById("riven-search-input");
    const listbox = document.getElementById("riven-listbox");
    const clearBtn = document.getElementById("riven-clear-btn");
    if (!input || !listbox) return;

    const { closeList, updateHighlight } = listaDeDemo(input, listbox, "rivenHighlight");

    async function renderMatches(query) {
      await ensureRivenDatasets();
      const q = String(query || "").trim().toLowerCase();
      const scored = [];
      for (const name of appState.rivenWeapons) {
        const low = name.toLowerCase();
        if (q && !low.includes(q)) continue;
        scored.push({ name, rank: low.startsWith(q) ? 0 : 1 });
      }
      scored.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
      appState.rivenMatches = scored.slice(0, 10).map((s) => s.name);
      appState.rivenHighlight = appState.rivenMatches.length ? 0 : -1;

      listbox.textContent = "";
      if (!appState.rivenMatches.length) {
        closeList();
        return;
      }

      appState.rivenMatches.forEach((name, idx) => {
        const li = createEl("li", "listbox-item");
        li.setAttribute("role", "option");
        li.id = `riven-opt-${idx}`;
        li.setAttribute("aria-selected", String(idx === appState.rivenHighlight));
        li.appendChild(createEl("span", "", name));
        const wfmEntry = appState.rivenWfm ? appState.rivenWfm[getRivenSlug(name)] : null;
        const p50 = Array.isArray(wfmEntry?.sin_tirar) ? wfmEntry.sin_tirar[2] : null;
        li.appendChild(createEl("span", "listbox-meta", typeof p50 === "number" ? `${formatNumber(p50)} ${t().platUnit}` : ""));
        li.addEventListener("mousedown", (e) => {
          e.preventDefault();
          selectRivenWeapon(name);
        });
        listbox.appendChild(li);
      });

      listbox.hidden = false;
      input.setAttribute("aria-expanded", "true");
      if (appState.rivenHighlight >= 0) input.setAttribute("aria-activedescendant", `riven-opt-${appState.rivenHighlight}`);
    }

    input.addEventListener("input", () => {
      if (clearBtn) clearBtn.hidden = !input.value.trim();
      renderMatches(input.value);
    });

    input.addEventListener("focus", () => {
      renderMatches(input.value);
    });

    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (listbox.hidden) renderMatches(input.value);
        else if (appState.rivenMatches.length) {
          appState.rivenHighlight = (appState.rivenHighlight + 1) % appState.rivenMatches.length;
          updateHighlight();
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (!listbox.hidden && appState.rivenMatches.length) {
          appState.rivenHighlight = (appState.rivenHighlight - 1 + appState.rivenMatches.length) % appState.rivenMatches.length;
          updateHighlight();
        }
      } else if (e.key === "Enter") {
        if (!listbox.hidden && appState.rivenHighlight >= 0 && appState.rivenMatches[appState.rivenHighlight]) {
          e.preventDefault();
          selectRivenWeapon(appState.rivenMatches[appState.rivenHighlight]);
        }
      } else if (e.key === "Escape") {
        closeList();
      }
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".demo-card-riven .combo-wrap")) closeList();
    });

    clearBtn?.addEventListener("click", () => {
      input.value = "";
      clearBtn.hidden = true;
      appState.rivenSelected = null;
      appState.rivenPosPicked = [];
      appState.rivenNegPicked = null;
      document.querySelectorAll("#riven-quick-chips .chip").forEach((c) => c.classList.remove("is-selected"));
      renderRivenResult();
      closeList();
      input.focus();
    });

    document.querySelectorAll("#riven-quick-chips .chip").forEach((chip) => {
      chip.addEventListener("click", () => selectRivenWeapon(chip.dataset.rivenPick));
    });
  }

  async function hydrateLiveData() {
    const bucket = Math.floor(Date.now() / 300000);

    const pricesTask = fetchJson(`${API_BASE}?type=prices_snapshot&b=${bucket}`, 10000)
      .then((doc) => {
        if (doc && doc.p && typeof doc.p === "object") {
          const count = Object.keys(doc.p).length;
          if (count > 0) {
            appState.pricesMap = { ...doc.p, ...appState.pricesMap };
            appState.counters.prices = { value: count, suffix: "", mode: "live" };
            renderCounter("prices", true);
            if (appState.primeSelected) renderPrimeResult();
            return;
          }
        }
        throw new Error("empty");
      })
      .catch(() => {
        appState.counters.prices.mode = "fallback";
        renderCounter("prices", true);
      });

    const setsTask = fetchJson(`${API_BASE}?type=prime_items_list`, 9000)
      .then((data) => {
        if (data && data.sets && typeof data.sets === "object") {
          const count = Object.keys(data.sets).length;
          if (count > 0) {
            appState.primeSets = data.sets;
            appState.primeItems = Array.isArray(data.items) ? data.items : [];
            appState.primeCatalogLoaded = true;
            appState.counters.sets = { value: count, suffix: "", mode: "live" };
            renderCounter("sets", true);
            if (appState.primeSelected) selectPrimeItem(appState.primeSelected);
            return;
          }
        }
        throw new Error("empty");
      })
      .catch(async () => {
        const local = await loadFallbackPrimeCatalog();
        if (local && Object.keys(local.sets).length) {
          appState.primeSets = local.sets;
          appState.primeItems = local.items;
          appState.primeCatalogLoaded = true;
          appState.counters.sets = { value: Object.keys(local.sets).length, suffix: "", mode: "fallback" };
          renderCounter("sets", true);
          if (appState.primeSelected) selectPrimeItem(appState.primeSelected);
        } else {
          appState.counters.sets.mode = "fallback";
          renderCounter("sets", true);
        }
      });

    const rivensTask = fetchJson("/assets/ml/wfm_mercado.json", 7000)
      .then((data) => {
        if (data && data.armas && typeof data.armas === "object") {
          const count = Object.keys(data.armas).length;
          if (count > 0) {
            appState.rivenWfm = data.armas;
            appState.counters.rivens = { value: count, suffix: "", mode: "live" };
            renderCounter("rivens", true);
            return;
          }
        }
        throw new Error("empty");
      })
      .catch(() => {
        appState.counters.rivens.mode = "fallback";
        renderCounter("rivens", true);
      });

    const fissuresTask = fetchJson(`${API_BASE}?type=fissures&v=2`, 9000)
      .then((raw) => {
        let list = raw;
        if (typeof list === "string") list = JSON.parse(list);
        if (list && !Array.isArray(list) && Array.isArray(list.data)) list = list.data;
        if (Array.isArray(list) && list.length > 0) {
          const now = Date.now();
          const active = list.filter((f) => !f.expiry || new Date(f.expiry).getTime() > now);
          const count = active.length || list.length;
          appState.counters.fissures = { value: count, suffix: "", mode: "live" };
          renderCounter("fissures", true);
          return;
        }
        throw new Error("empty");
      })
      .catch(() => {
        appState.counters.fissures.mode = "fallback";
        renderCounter("fissures", true);
      });

    await Promise.allSettled([pricesTask, setsTask, rivensTask, fissuresTask]);
  }

  function applyLanguage(lang) {
    appState.lang = lang === "es" ? "es" : "en";
    const dict = t();

    document.documentElement.lang = appState.lang;
    document.title = dict.pageTitle;
    const descMeta = document.querySelector('meta[name="description"]');
    if (descMeta) descMeta.setAttribute("content", dict.pageDesc);

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (key && typeof dict[key] === "string") {
        el.textContent = dict[key];
      }
    });

    document.querySelectorAll("[data-i18n-attr]").forEach((el) => {
      const spec = el.getAttribute("data-i18n-attr");
      if (!spec) return;
      spec.split(",").forEach((pair) => {
        const [attr, key] = pair.split(":").map((s) => s.trim());
        if (attr && key && typeof dict[key] === "string") {
          el.setAttribute(attr, dict[key]);
        }
      });
    });

    document.querySelectorAll("[data-set-lang]").forEach((btn) => {
      const active = btn.getAttribute("data-set-lang") === appState.lang;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    Object.keys(appState.counters).forEach((key) => renderCounter(key, false));
    renderFeatureStage();
    renderCompareTable();
    renderFaq();
    renderPrimeResult();
    renderRivenResult();
  }

  function initLangToggle() {
    document.querySelectorAll("[data-set-lang]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextLang = btn.getAttribute("data-set-lang");
        if (nextLang !== "en" && nextLang !== "es") return;
        saveLang(nextLang);
        applyLanguage(nextLang);
      });
    });
  }

  function init() {
    initLangToggle();
    initFeatureControls();
    initPrimeDemo();
    initRivenDemo();
    applyLanguage(detectLang());
    initHeroCanvas();
    initReveals();
    hydrateLiveData();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
