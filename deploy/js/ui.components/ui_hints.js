export function createTip({ text, icon = "👆", storageKey = "", variant = "" } = {}) {
  if (!text) return null;
  if (storageKey && localStorage.getItem(storageKey) === "1") return null;

  const tip = document.createElement("div");
  tip.className = `vs-tip${variant ? ` vs-tip-${variant}` : ""}`;
  tip.setAttribute("role", "note");

  const ico = document.createElement("span");
  ico.className = "vs-tip-icon";
  ico.textContent = icon;
  ico.setAttribute("aria-hidden", "true");

  const txt = document.createElement("span");
  txt.className = "vs-tip-text";
  txt.textContent = text;

  tip.appendChild(ico);
  tip.appendChild(txt);

  if (storageKey) {
    const close = document.createElement("button");
    close.type = "button";
    close.className = "vs-tip-close";
    close.textContent = "×";
    close.setAttribute("aria-label", "OK");
    close.addEventListener("click", (e) => {
      e.stopPropagation();
      localStorage.setItem(storageKey, "1");
      tip.remove();
    });
    tip.appendChild(close);
  }

  return tip;
}

const GUIDE_SECTION = {
  relic: "relic", set: "set", riven: "riven",
  bounties: "farms", lfg: "farms",
  vosfor: "vosfor", ducat: "ducat",
  orders: "orders", tools: "tools",
};

export function updateGuideLink(tab, lang) {
  const cta = document.getElementById("txt-header-guide-cta");
  if (!cta) return;
  const seccion = GUIDE_SECTION[tab] || "context";
  cta.href = `guide.html#${lang === "es" ? "e" : "g"}-${seccion}`;
}
