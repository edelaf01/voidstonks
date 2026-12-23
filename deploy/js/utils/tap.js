// tap activation on pointerup for clickable non-button elements on mobile

const TAP_SLOP = 10;
const DEDUPE_MS = 700;

export function onTap(el, handler, opts = {}) {
  let startX = 0;
  let startY = 0;
  let lastTap = 0;

  el.addEventListener("pointerdown", (e) => {
    startX = e.clientX;
    startY = e.clientY;
    if (opts.preventDown) e.preventDefault();
  });

  el.addEventListener("pointerup", (e) => {
    if (Math.hypot(e.clientX - startX, e.clientY - startY) > TAP_SLOP) return;
    lastTap = Date.now();
    handler(e);
  });

  el.addEventListener("click", (e) => {
    if (Date.now() - lastTap < DEDUPE_MS) return;
    handler(e);
  });
}

export function initKeyboardClicks() {
  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented) return;
    const target = e.target;
    const box = target.closest?.("[data-key-list]");
    const inputId = box?.querySelector("input")?.id;
    if ((e.key === "Enter" || e.key === " ") && target.matches?.("[data-key-click]")) {
      e.preventDefault();
      if (e.repeat) return;
      target.click();
      const field = inputId && document.getElementById(inputId);
      if (!field) return;
      field.focus();
      field.closest("[data-key-list]").querySelector('[role="listbox"]').classList.add("hidden");
      return;
    }
    if (!box) return;
    const input = box.querySelector("input");
    const list = box.querySelector('[role="listbox"]');
    const backToInput = () => {
      const shown = [...list.children].map((item) => item.style.display);
      input.focus();
      [...list.children].forEach((item, i) => { item.style.display = shown[i] ?? item.style.display; });
    };
    if (e.key === "Escape" && !list.classList.contains("hidden")) {
      e.preventDefault();
      backToInput();
      list.classList.add("hidden");
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      list.classList.remove("hidden");
      const items = [...list.querySelectorAll("[data-key-click]")].filter((item) => item.offsetParent !== null);
      const next = items.indexOf(target) + (e.key === "ArrowDown" ? 1 : -1);
      if (next < 0) backToInput();
      else items[Math.min(next, items.length - 1)]?.focus();
    }
  });
}

// checks hover capability not screen width: a wide tablet is touch and a narrow laptop is not
export function isTouchPointer() {
  return globalThis.matchMedia?.("(hover: none)").matches ?? false;
}
