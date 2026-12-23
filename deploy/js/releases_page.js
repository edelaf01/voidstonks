(() => {
  "use strict";

  const RELEASES_API = "https://api.github.com/repos/edelaf01/voidstonks/releases?per_page=20";
  const RELEASES_WEB = "https://github.com/edelaf01/voidstonks/releases";
  const SAVE_KEY = "voidStonks_save";

  const TRANSLATIONS = {
    en: {
      pageTitle: "Releases - VoidStonks",
      pageDesc: "Download VoidStonks desktop releases for Windows (.exe) and Linux (.AppImage, .deb, .rpm) and view release notes.",
      skipLink: "Skip to content",
      navAria: "Main navigation",
      navApp: "Web app",
      navAbout: "About",
      navGuide: "Guide",
      langAria: "Language",
      ctaWeb: "Use in browser",
      heroEyebrow: "Desktop app",
      heroTitle: "Desktop Releases",
      heroSubtitle: "Download the latest VoidStonks desktop builds for Windows (.exe) and Linux (.AppImage, .deb, .rpm), or review previous versions and release notes.",
      loading: "Loading releases...",
      latestBadge: "Latest",
      prereleaseBadge: "Pre-release",
      downloadWin: "Download Windows (.exe)",
      downloadLinux: "Download Linux (.AppImage)",
      downloadDeb: "Download Debian / Ubuntu (.deb)",
      downloadRpm: "Download Fedora / openSUSE (.rpm)",
      assetWinShort: "Windows (.exe)",
      assetLinuxShort: "Linux (.AppImage)",
      viewOnGithub: "View on GitHub",
      noAssets: "Installer assets are not attached to this release yet.",
      noNotes: "No release notes provided.",
      olderHeading: "Previous releases",
      emptyTitle: "No releases yet",
      emptyDesc: "No desktop releases have been published yet. Check back soon or visit the GitHub repository.",
      githubReleasesBtn: "Open GitHub releases",
      errorTitle: "Could not load releases",
      errorDesc: "Unable to fetch release data from GitHub right now. You can retry or open the releases page on GitHub directly.",
      retryBtn: "Retry",
      footerNavAria: "Footer links",
      footerApp: "Web app",
      footerAbout: "About",
      footerGuide: "Guide",
      footerRivenGuide: "How rivens are priced",
      footerScanner: "Browser scanner",
      footerPrivacy: "Privacy",
      footerTerms: "Terms",
      footerContact: "Contact",
      footerDisclaimer: "VoidStonks is not affiliated with, endorsed or sponsored by Digital Extremes Ltd. Warframe™ is a trademark of Digital Extremes Ltd.",
    },
    es: {
      pageTitle: "Versiones - VoidStonks",
      pageDesc: "Descarga las versiones de escritorio de VoidStonks para Windows (.exe) y Linux (.AppImage, .deb, .rpm) y consulta las notas de cada versión.",
      skipLink: "Saltar al contenido",
      navAria: "Navegación principal",
      navApp: "App web",
      navAbout: "Sobre nosotros",
      navGuide: "Guía",
      langAria: "Idioma",
      ctaWeb: "Usar en el navegador",
      heroEyebrow: "App de escritorio",
      heroTitle: "Versiones de escritorio",
      heroSubtitle: "Descarga las últimas versiones de escritorio de VoidStonks para Windows (.exe) y Linux (.AppImage, .deb, .rpm), o consulta el historial de versiones y cambios.",
      loading: "Cargando versiones...",
      latestBadge: "Última",
      prereleaseBadge: "Prelanzamiento",
      downloadWin: "Descargar Windows (.exe)",
      downloadLinux: "Descargar Linux (.AppImage)",
      downloadDeb: "Descargar Debian / Ubuntu (.deb)",
      downloadRpm: "Descargar Fedora / openSUSE (.rpm)",
      assetWinShort: "Windows (.exe)",
      assetLinuxShort: "Linux (.AppImage)",
      viewOnGithub: "Ver en GitHub",
      noAssets: "Esta versión todavía no tiene instalables adjuntos.",
      noNotes: "Sin notas de versión.",
      olderHeading: "Versiones anteriores",
      emptyTitle: "Todavía no hay versiones",
      emptyDesc: "Aún no se ha publicado ninguna versión de escritorio. Vuelve pronto o revisa el repositorio en GitHub.",
      githubReleasesBtn: "Abrir releases en GitHub",
      errorTitle: "No se pudieron cargar las versiones",
      errorDesc: "No se pudo consultar GitHub en este momento. Puedes reintentar o abrir directamente la página de releases en GitHub.",
      retryBtn: "Reintentar",
      footerNavAria: "Enlaces del pie",
      footerApp: "App web",
      footerAbout: "Sobre nosotros",
      footerGuide: "Guía",
      footerRivenGuide: "Cómo se calculan los rivens",
      footerScanner: "Escáner web",
      footerPrivacy: "Privacidad",
      footerTerms: "Términos",
      footerContact: "Contacto",
      footerDisclaimer: "VoidStonks no está afiliado, respaldado ni patrocinado por Digital Extremes Ltd. Warframe™ es una marca registrada de Digital Extremes Ltd.",
    },
  };

  const viewState = {
    lang: "en",
    status: "loading",
    releases: [],
  };

  const dict = () => TRANSLATIONS[viewState.lang] || TRANSLATIONS.en;

  function detectLang() {
    try {
      const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}");
      if (saved && (saved.lang === "es" || saved.lang === "en")) return saved.lang;
    } catch {}
    const list = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
    for (const item of list) {
      const code = String(item || "").toLowerCase();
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
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(saved)); } catch {}
  }

  function safeHttpUrl(raw) {
    if (typeof raw !== "string") return null;
    try {
      const url = new URL(raw);
      if (url.protocol === "https:" || url.protocol === "http:") return url.href;
    } catch {}
    return null;
  }

  function formatDate(iso, lang) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    try {
      return new Intl.DateTimeFormat(lang === "es" ? "es-ES" : "en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      }).format(d);
    } catch {
      return iso.slice(0, 10);
    }
  }

  function formatSize(bytes) {
    if (typeof bytes !== "number" || bytes <= 0) return "";
    const mb = bytes / (1024 * 1024);
    if (mb >= 1) return `${mb.toFixed(1)} MB`;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  function appendInline(parent, text) {
    const tokenRe = /`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|(https?:\/\/[^\s<>]+)/g;
    let last = 0;
    let m;
    while ((m = tokenRe.exec(text)) !== null) {
      if (m.index > last) parent.appendChild(document.createTextNode(text.slice(last, m.index)));
      if (m[1] !== undefined) {
        const code = document.createElement("code");
        code.textContent = m[1];
        parent.appendChild(code);
      } else if (m[2] !== undefined && m[3] !== undefined) {
        const href = safeHttpUrl(m[3]);
        if (href) {
          const a = document.createElement("a");
          a.href = href;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.textContent = m[2];
          parent.appendChild(a);
        } else {
          parent.appendChild(document.createTextNode(m[2]));
        }
      } else if (m[4] !== undefined) {
        const strong = document.createElement("strong");
        strong.textContent = m[4];
        parent.appendChild(strong);
      } else if (m[5] !== undefined) {
        const rawUrl = m[5];
        const trimmed = rawUrl.replace(/[.,;:!?)]+$/, "");
        const trailing = rawUrl.slice(trimmed.length);
        const href = safeHttpUrl(trimmed);
        if (href) {
          const a = document.createElement("a");
          a.href = href;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.textContent = trimmed;
          parent.appendChild(a);
          if (trailing) parent.appendChild(document.createTextNode(trailing));
        } else {
          parent.appendChild(document.createTextNode(rawUrl));
        }
      }
      last = tokenRe.lastIndex;
    }
    if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
  }

  function renderMarkdown(raw) {
    const frag = document.createDocumentFragment();
    const text = typeof raw === "string" ? raw.trim() : "";
    if (!text) {
      const empty = document.createElement("p");
      empty.className = "release-muted";
      empty.textContent = dict().noNotes;
      frag.appendChild(empty);
      return frag;
    }

    const lines = text.split(/\r?\n/);
    let list = null;
    let para = [];
    let inCode = false;
    let codeLines = [];

    const flushPara = () => {
      if (!para.length) return;
      const p = document.createElement("p");
      appendInline(p, para.join(" "));
      frag.appendChild(p);
      para = [];
    };

    const flushList = () => {
      if (!list) return;
      frag.appendChild(list);
      list = null;
    };

    const flushCode = () => {
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      code.textContent = codeLines.join("\n");
      pre.appendChild(code);
      frag.appendChild(pre);
      codeLines = [];
    };

    for (const line of lines) {
      if (/^\s*```/.test(line)) {
        flushPara();
        flushList();
        if (inCode) {
          flushCode();
          inCode = false;
        } else {
          inCode = true;
        }
        continue;
      }

      if (inCode) {
        codeLines.push(line);
        continue;
      }

      if (!line.trim()) {
        flushPara();
        flushList();
        continue;
      }

      const headingMatch = /^(#{1,6})\s+(.+)$/.exec(line.trim());
      if (headingMatch) {
        flushPara();
        flushList();
        const h = document.createElement(headingMatch[1].length <= 2 ? "h3" : "h4");
        appendInline(h, headingMatch[2].trim());
        frag.appendChild(h);
        continue;
      }

      const bulletMatch = /^\s*[-*+]\s+(.+)$/.exec(line);
      if (bulletMatch) {
        flushPara();
        if (!list) list = document.createElement("ul");
        const li = document.createElement("li");
        appendInline(li, bulletMatch[1].trim());
        list.appendChild(li);
        continue;
      }

      flushList();
      para.push(line.trim());
    }

    if (inCode) flushCode();
    flushPara();
    flushList();
    return frag;
  }

  function findAssets(release) {
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const win = assets.find((a) => /\.exe$/i.test(a?.name || "") && safeHttpUrl(a?.browser_download_url));
    const linux = assets.find((a) => /\.appimage$/i.test(a?.name || "") && safeHttpUrl(a?.browser_download_url));
    const deb = assets.find((a) => /\.deb$/i.test(a?.name || "") && safeHttpUrl(a?.browser_download_url));
    const rpm = assets.find((a) => /\.rpm$/i.test(a?.name || "") && safeHttpUrl(a?.browser_download_url));
    return { win: win || null, linux: linux || null, deb: deb || null, rpm: rpm || null };
  }

  function makeExternalLink(href, className, label, sizeBytes) {
    const a = document.createElement("a");
    a.className = className;
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    const main = document.createElement("span");
    main.textContent = label;
    a.appendChild(main);
    const sizeTxt = formatSize(sizeBytes);
    if (sizeTxt) {
      const size = document.createElement("span");
      size.className = "release-size";
      size.textContent = `(${sizeTxt})`;
      a.appendChild(size);
    }
    return a;
  }

  function releaseHeadingText(release) {
    const tag = String(release.tag_name || "").trim();
    const name = String(release.name || "").trim();
    if (!name || name === tag) return tag || name;
    if (tag && name.includes(tag)) return name;
    return tag ? `${tag} — ${name}` : name;
  }

  function buildReleaseCard(release, isLatest) {
    const t = dict();
    const article = document.createElement("article");
    article.className = isLatest ? "release-latest" : "release-card";

    const head = document.createElement("div");
    head.className = "release-head";

    const titleGroup = document.createElement("div");
    titleGroup.className = "release-title-group";

    if (isLatest || release.prerelease) {
      const badges = document.createElement("div");
      badges.className = "release-badges";
      if (isLatest) {
        const badge = document.createElement("span");
        badge.className = "release-badge release-badge-latest";
        badge.textContent = t.latestBadge;
        badges.appendChild(badge);
      }
      if (release.prerelease) {
        const pre = document.createElement("span");
        pre.className = "release-badge release-badge-pre";
        pre.textContent = t.prereleaseBadge;
        badges.appendChild(pre);
      }
      titleGroup.appendChild(badges);
    }

    const heading = document.createElement(isLatest ? "h2" : "h3");
    heading.className = "release-version";
    heading.textContent = releaseHeadingText(release);
    titleGroup.appendChild(heading);
    head.appendChild(titleGroup);

    const dateStr = formatDate(release.published_at || release.created_at, viewState.lang);
    if (dateStr) {
      const time = document.createElement("time");
      time.className = "release-date";
      time.dateTime = release.published_at || release.created_at;
      time.textContent = dateStr;
      head.appendChild(time);
    }

    article.appendChild(head);

    const { win, linux, deb, rpm } = findAssets(release);
    const ghUrl = safeHttpUrl(release.html_url) || RELEASES_WEB;
    const downloads = document.createElement("div");
    downloads.className = isLatest ? "release-downloads" : "release-card-links";

    if (win) {
      downloads.appendChild(
        makeExternalLink(
          safeHttpUrl(win.browser_download_url),
          isLatest ? "btn btn-gold btn-lg" : "btn btn-sm btn-gold",
          isLatest ? t.downloadWin : t.assetWinShort,
          win.size,
        ),
      );
    }
    if (linux) {
      downloads.appendChild(
        makeExternalLink(
          safeHttpUrl(linux.browser_download_url),
          isLatest ? "btn btn-primary btn-lg" : "btn btn-sm btn-primary",
          isLatest ? t.downloadLinux : t.assetLinuxShort,
          linux.size,
        ),
      );
    }
    for (const [asset, largo, corto] of [[deb, t.downloadDeb, "Debian / Ubuntu (.deb)"], [rpm, t.downloadRpm, "Fedora / openSUSE (.rpm)"]]) {
      if (!asset) continue;
      downloads.appendChild(
        makeExternalLink(
          safeHttpUrl(asset.browser_download_url),
          isLatest ? "btn btn-primary btn-lg" : "btn btn-sm btn-primary",
          isLatest ? largo : corto,
          asset.size,
        ),
      );
    }
    downloads.appendChild(
      makeExternalLink(
        ghUrl,
        isLatest ? "btn btn-ghost btn-lg" : "btn btn-sm btn-ghost",
        t.viewOnGithub,
        0,
      ),
    );
    article.appendChild(downloads);

    if (isLatest && !win && !linux && !deb && !rpm) {
      const note = document.createElement("p");
      note.className = "release-muted";
      note.textContent = t.noAssets;
      article.appendChild(note);
    }

    const notes = document.createElement("div");
    notes.className = "release-notes";
    notes.appendChild(renderMarkdown(release.body));
    article.appendChild(notes);

    return article;
  }

  function renderStateBox(titleText, descText, { withRetry = false } = {}) {
    const t = dict();
    const box = document.createElement("div");
    box.className = "release-state";

    const h2 = document.createElement("h2");
    h2.textContent = titleText;
    box.appendChild(h2);

    if (descText) {
      const p = document.createElement("p");
      p.textContent = descText;
      box.appendChild(p);
    }

    const actions = document.createElement("div");
    actions.className = "release-state-actions";

    if (withRetry) {
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "btn btn-primary";
      retry.textContent = t.retryBtn;
      retry.addEventListener("click", loadReleases);
      actions.appendChild(retry);
    }

    actions.appendChild(makeExternalLink(RELEASES_WEB, "btn btn-ghost", t.githubReleasesBtn, 0));
    box.appendChild(actions);
    return box;
  }

  function renderReleases() {
    const root = document.getElementById("releases-root");
    if (!root) return;
    root.textContent = "";
    const t = dict();

    if (viewState.status === "loading") {
      const box = document.createElement("div");
      box.className = "release-state";
      const p = document.createElement("p");
      p.textContent = t.loading;
      p.style.marginBottom = "0";
      box.appendChild(p);
      root.appendChild(box);
      return;
    }

    if (viewState.status === "error") {
      root.appendChild(renderStateBox(t.errorTitle, t.errorDesc, { withRetry: true }));
      return;
    }

    if (!viewState.releases.length) {
      root.appendChild(renderStateBox(t.emptyTitle, t.emptyDesc));
      return;
    }

    const latest = viewState.releases.find((r) => !r.prerelease) || viewState.releases[0];
    root.appendChild(buildReleaseCard(latest, true));

    const older = viewState.releases.filter((r) => r !== latest);
    if (older.length) {
      const h2 = document.createElement("h2");
      h2.className = "older-heading";
      h2.textContent = t.olderHeading;
      root.appendChild(h2);

      const list = document.createElement("div");
      list.className = "older-list";
      for (const rel of older) list.appendChild(buildReleaseCard(rel, false));
      root.appendChild(list);
    }
  }

  async function loadReleases() {
    viewState.status = "loading";
    renderReleases();
    try {
      const res = await fetch(RELEASES_API, {
        headers: { Accept: "application/vnd.github+json" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!Array.isArray(data)) throw new Error("Invalid payload");
      viewState.releases = data.filter((r) => r && !r.draft);
      viewState.status = "ready";
    } catch {
      viewState.status = "error";
    }
    renderReleases();
  }

  function applyLanguage(lang) {
    viewState.lang = lang === "es" ? "es" : "en";
    const t = dict();

    document.documentElement.lang = viewState.lang;
    document.title = t.pageTitle;
    const descMeta = document.querySelector('meta[name="description"]');
    if (descMeta) descMeta.setAttribute("content", t.pageDesc);

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (key && typeof t[key] === "string") el.textContent = t[key];
    });

    document.querySelectorAll("[data-i18n-attr]").forEach((el) => {
      const spec = el.getAttribute("data-i18n-attr");
      if (!spec) return;
      spec.split(",").forEach((pair) => {
        const [attr, key] = pair.split(":").map((s) => s.trim());
        if (attr && key && typeof t[key] === "string") el.setAttribute(attr, t[key]);
      });
    });

    document.querySelectorAll("[data-set-lang]").forEach((btn) => {
      const active = btn.getAttribute("data-set-lang") === viewState.lang;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    renderReleases();
  }

  function init() {
    document.querySelectorAll("[data-set-lang]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextLang = btn.getAttribute("data-set-lang");
        if (nextLang !== "en" && nextLang !== "es") return;
        saveLang(nextLang);
        applyLanguage(nextLang);
      });
    });
    applyLanguage(detectLang());
    loadReleases();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
