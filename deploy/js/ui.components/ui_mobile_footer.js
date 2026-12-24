// moves site-content and footer inside the scrolling container on mobile

const MOBILE_BREAKPOINT = 768;
const SELECTORS = [".site-content", ".site-footer"];

let blocks = [];
let movedToScroll = false;

function moveIntoScroll() {
  const contentArea = document.querySelector(".content-area");
  if (!contentArea || movedToScroll || !blocks.length) return;
  for (const b of blocks) {
    contentArea.appendChild(b.el);
    b.el.classList.add("in-scroll");
  }
  movedToScroll = true;
}

function restore() {
  if (!movedToScroll || !blocks.length) return;
  for (const b of blocks) {
    b.anchor.parentNode?.insertBefore(b.el, b.anchor);
    b.el.classList.remove("in-scroll");
  }
  movedToScroll = false;
}

function apply() {
  if (globalThis.innerWidth <= MOBILE_BREAKPOINT) moveIntoScroll();
  else restore();
}

export function initMobileFooter() {
  // fixed anchor comment node: the next sibling can move and insertBefore threw NotFoundError
  blocks = SELECTORS.map((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const anchor = document.createComment(`vs-anchor:${sel}`);
    el.parentElement.insertBefore(anchor, el);
    return { el, anchor };
  }).filter(Boolean);
  if (!blocks.length) return;

  apply();
  globalThis.addEventListener("resize", apply);
}

export function initFooterVisibility() {
  const contentArea = document.querySelector(".content-area");
  const footerRelic = document.getElementById("footer-relic");

  if (!contentArea || !footerRelic) return;

  function checkFooterVisibility() {
    if (footerRelic.style.display === "none") {
      footerRelic.classList.remove("footer-visible");
      return;
    }

    if (contentArea.scrollHeight <= contentArea.clientHeight) {
      footerRelic.classList.add("footer-visible");
      return;
    }

    const scrollBottom = contentArea.scrollTop + contentArea.clientHeight;
    const distanceToBottom = contentArea.scrollHeight - scrollBottom;

    if (distanceToBottom < 80) {
      footerRelic.classList.add("footer-visible");
    } else {
      footerRelic.classList.remove("footer-visible");
    }
  }

  const root = document.documentElement;
  const header = document.querySelector(".site-header");
  let pending = false;

  function ponAlto(variable, alto) {
    const valor = alto + "px";
    if (alto > 0 && root.style.getPropertyValue(variable) !== valor) root.style.setProperty(variable, valor);
  }

  function refresh() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      const alto = footerRelic.offsetHeight;
      const altoCabecera = header?.offsetHeight || 0;
      ponAlto("--footer-relic-h", alto);
      ponAlto("--mobile-header-h", altoCabecera);
      checkFooterVisibility();
    });
  }

  contentArea.addEventListener("scroll", checkFooterVisibility, { passive: true });
  window.addEventListener("resize", refresh);

  if (typeof ResizeObserver === "function") {
    const ro = new ResizeObserver(refresh);
    ro.observe(contentArea);
    ro.observe(footerRelic);
    if (header) ro.observe(header);
  }

  new MutationObserver(refresh).observe(contentArea, { childList: true, subtree: true });
  new MutationObserver(refresh).observe(footerRelic, { attributes: true, attributeFilter: ["style"] });

  refresh();
}
