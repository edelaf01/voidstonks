import { getWeaponImagePath, getWeaponDetails, DEFAULT_WEAPON_DATA_URL } from "../../utils/rivens/weapon_image.js";
import { getNakedName } from "../../utils/rivens/riven_family.js";

const normalizaBusqueda = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function vinculaScrollBorde(el) {
  if (el.dataset.hoverScrollInit) return;
  el.dataset.hoverScrollInit = "true";
  let rafId = null;
  let speed = 0;

  const stop = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    speed = 0;
  };

  const start = (nextSpeed) => {
    speed = nextSpeed;
    if (rafId) return;
    const step = () => {
      if (speed === 0 || !el.isConnected) {
        stop();
        return;
      }
      el.scrollLeft += speed;
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
  };

  el.addEventListener("mousemove", (e) => {
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const edge = 55;
    if (x < edge) {
      const intensity = (edge - x) / edge;
      start(-Math.round(2 + intensity * 6));
      el.style.cursor = "w-resize";
    } else if (x > rect.width - edge) {
      const intensity = (x - (rect.width - edge)) / edge;
      start(Math.round(2 + intensity * 6));
      el.style.cursor = "e-resize";
    } else {
      stop();
      el.style.cursor = "default";
    }
  });

  el.addEventListener("mouseleave", () => {
    stop();
    el.style.cursor = "default";
  });
}

export function creaSelectorArma({ raiz, idPrefijo, textos, alElegir, detalle, aliasDe, imagenDe }) {
  const searchBox = document.createElement("div");
  searchBox.className = "custom-search-container wp-search";

  const input = document.createElement("input");
  input.type = "text";
  input.id = `${idPrefijo}-input`;
  input.className = "wf-input wp-input";
  input.setAttribute("role", "combobox");
  input.setAttribute("autocomplete", "off");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("aria-controls", `${idPrefijo}-list`);
  input.setAttribute("aria-label", textos?.aria || "");
  input.placeholder = textos?.placeholder || "";

  const list = document.createElement("div");
  list.id = `${idPrefijo}-list`;
  list.className = "custom-dropdown hidden";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", textos?.listAria || "");

  searchBox.append(input, list);

  const variants = document.createElement("div");
  variants.id = `${idPrefijo}-variants`;
  variants.className = "wp-variants hidden";

  const carousel = document.createElement("div");
  carousel.id = `${idPrefijo}-carousel`;
  carousel.className = "variants-carousel-scroll";
  variants.appendChild(carousel);

  raiz.replaceChildren(searchBox, variants);
  vinculaScrollBorde(carousel);

  let nombres = [];
  let seleccionado = "";
  let activeIdx = -1;
  let matches = [];
  let open = false;
  let debounceTimer = null;
  let enabled = true;

  const srcImagen = (name) =>
    (typeof imagenDe === "function" && imagenDe(name)) || getWeaponImagePath(name, getWeaponDetails(name));

  function centraTarjeta(card) {
    setTimeout(() => {
      if (!carousel.isConnected) return;
      carousel.scrollTo?.({
        left: card.offsetLeft - carousel.offsetWidth / 2 + card.offsetWidth / 2,
        behavior: "smooth",
      });
    }, 50);
  }

  function filtra(rawVal) {
    const raw = String(rawVal || "").trim();
    const seen = new Set();
    const out = [];
    if (!raw) {
      for (const n of nombres) {
        if (seen.has(n)) continue;
        seen.add(n);
        out.push(n);
        if (out.length === 10) break;
      }
      return out;
    }
    const normVal = normalizaBusqueda(raw);
    if (!normVal) return out;
    const nakedVal = getNakedName(normVal);
    for (const n of nombres) {
      if (seen.has(n)) continue;
      const normName = normalizaBusqueda(n);
      if (normName.includes(normVal) || (nakedVal.length >= 3 && getNakedName(normName).includes(nakedVal))) {
        seen.add(n);
        out.push(n);
        if (out.length === 10) break;
      }
    }
    if (out.length === 10 || typeof aliasDe !== "function") return out;
    for (const n of nombres) {
      if (seen.has(n)) continue;
      const extra = aliasDe(n);
      const terms = Array.isArray(extra) ? extra : extra ? [extra] : [];
      if (terms.some((t) => typeof t === "string" && normalizaBusqueda(t).includes(normVal))) {
        seen.add(n);
        out.push(n);
        if (out.length === 10) break;
      }
    }
    return out;
  }

  function cierraLista() {
    clearTimeout(debounceTimer);
    open = false;
    activeIdx = -1;
    list.classList.add("hidden");
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }

  function pintaActivo() {
    const items = list.querySelectorAll(".dropdown-item[data-idx]");
    items.forEach((el, i) => {
      const on = i === activeIdx;
      el.classList.toggle("is-active", on);
      el.setAttribute("aria-selected", String(on));
      if (on) el.scrollIntoView?.({ block: "nearest" });
    });
    if (activeIdx >= 0 && items[activeIdx]) {
      input.setAttribute("aria-activedescendant", items[activeIdx].id);
    } else {
      input.removeAttribute("aria-activedescendant");
    }
  }

  function creaOpcion(name, i) {
    const item = document.createElement("div");
    item.id = `${idPrefijo}-opt-${i}`;
    item.className = "dropdown-item";
    item.setAttribute("role", "option");
    item.setAttribute("aria-selected", String(i === activeIdx));
    item.dataset.idx = String(i);
    item.setAttribute("style", "display: flex; justify-content: space-between; align-items: center; gap: 15px; padding: 8px 12px;");

    const textWrap = document.createElement("span");
    textWrap.className = "wp-opt-text";
    const nameEl = document.createElement("span");
    nameEl.className = "wp-opt-name";
    nameEl.textContent = name;
    textWrap.appendChild(nameEl);

    if (typeof detalle === "function") {
      const detailText = detalle(name);
      if (detailText) {
        const detailEl = document.createElement("span");
        detailEl.className = "wp-opt-detail";
        detailEl.textContent = detailText;
        textWrap.appendChild(detailEl);
      }
    }

    const img = document.createElement("img");
    img.alt = "";
    img.loading = "lazy";
    img.src = srcImagen(name);
    img.setAttribute("style", "width: 40px; height: 24px; object-fit: contain; border-radius: 2px; background: rgba(0,0,0,0.1);");
    img.onerror = () => {
      img.onerror = null;
      img.src = DEFAULT_WEAPON_DATA_URL;
    };

    item.append(textWrap, img);
    item.addEventListener("mousedown", (e) => { e.preventDefault(); });
    item.addEventListener("click", () => { selecciona(name); });
    return item;
  }

  function abreLista(query) {
    if (!enabled) return;
    matches = filtra(query);
    open = true;
    activeIdx = matches.length ? 0 : -1;
    if (matches.length) {
      list.replaceChildren(...matches.map((name, i) => creaOpcion(name, i)));
    } else {
      const empty = document.createElement("div");
      empty.className = "dropdown-item wp-empty";
      empty.setAttribute("role", "status");
      empty.textContent = textos?.noResults || "";
      list.replaceChildren(empty);
    }
    list.classList.remove("hidden");
    input.setAttribute("aria-expanded", "true");
    pintaActivo();
  }

  function pintaCarrusel() {
    if (!seleccionado || !enabled) {
      variants.classList.add("hidden");
      carousel.replaceChildren();
      carousel.dataset.baseWeapon = "";
      return;
    }
    const naked = getNakedName(seleccionado);
    const siblings = naked
      ? [...new Set(nombres.filter((n) => getNakedName(n) === naked))].sort((a, b) => a.localeCompare(b))
      : [];
    if (siblings.length <= 1) {
      variants.classList.add("hidden");
      carousel.replaceChildren();
      carousel.dataset.baseWeapon = "";
      return;
    }
    variants.classList.remove("hidden");
    if (carousel.dataset.baseWeapon === naked) {
      carousel.querySelectorAll(".variant-card").forEach((card) => {
        const isSel = card.title.toUpperCase() === seleccionado.toUpperCase();
        card.classList.toggle("active", isSel);
        if (isSel) centraTarjeta(card);
      });
      return;
    }
    carousel.dataset.baseWeapon = naked;
    const frag = document.createDocumentFragment();
    let activeCard = null;
    for (const name of siblings) {
      const isSel = name.toUpperCase() === seleccionado.toUpperCase();
      const card = document.createElement("div");
      card.className = isSel ? "variant-card active" : "variant-card";
      card.title = name;
      card.addEventListener("click", () => { selecciona(name); });

      const img = document.createElement("img");
      img.alt = "";
      img.loading = "lazy";
      img.src = srcImagen(name);
      img.onerror = () => {
        img.onerror = null;
        img.src = DEFAULT_WEAPON_DATA_URL;
      };

      const label = document.createElement("span");
      label.className = "v-name-small";
      label.textContent = name.toUpperCase().replace(naked.toUpperCase(), "").trim() || "Base";

      card.append(img, label);
      if (isSel) activeCard = card;
      frag.appendChild(card);
    }
    carousel.replaceChildren(frag);
    if (activeCard) centraTarjeta(activeCard);
  }

  function selecciona(name) {
    seleccionado = name;
    input.value = name;
    cierraLista();
    pintaCarrusel();
    if (typeof alElegir === "function") alElegir(name);
  }

  input.addEventListener("focus", () => {
    if (!enabled) return;
    const cur = input.value.trim();
    if (cur && cur !== seleccionado) abreLista(input.value);
  });

  input.addEventListener("input", () => {
    clearTimeout(debounceTimer);
    if (!enabled) return;
    const trimmed = input.value.trim();
    if (!trimmed || trimmed === seleccionado) {
      cierraLista();
      return;
    }
    debounceTimer = setTimeout(() => {
      if (!enabled) return;
      const cur = input.value.trim();
      if (!cur || cur === seleccionado) {
        cierraLista();
        return;
      }
      abreLista(input.value);
    }, 150);
  });

  input.addEventListener("keydown", (e) => {
    if (!enabled) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      clearTimeout(debounceTimer);
      if (!open) {
        abreLista(input.value);
      } else if (matches.length) {
        activeIdx = (activeIdx + (e.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length;
        pintaActivo();
      }
    } else if (e.key === "Enter") {
      if (open && matches.length) {
        e.preventDefault();
        selecciona(matches[activeIdx >= 0 ? activeIdx : 0]);
      }
    } else if (e.key === "Escape") {
      clearTimeout(debounceTimer);
      if (open) {
        e.preventDefault();
        cierraLista();
      }
      input.value = seleccionado;
    } else if (e.key === "Tab") {
      clearTimeout(debounceTimer);
      if (open) cierraLista();
      if (input.value !== seleccionado) input.value = seleccionado;
    }
  });

  function onDocClick(e) {
    if (!raiz.isConnected) {
      document.removeEventListener("click", onDocClick);
      return;
    }
    if (!raiz.contains(e.target)) {
      clearTimeout(debounceTimer);
      if (open) cierraLista();
      if (input.value !== seleccionado) input.value = seleccionado;
    }
  }
  document.addEventListener("click", onDocClick);

  return {
    fija(nombre) {
      seleccionado = nombre ? String(nombre) : "";
      input.value = seleccionado;
      cierraLista();
      pintaCarrusel();
    },
    habilita(bool) {
      enabled = Boolean(bool);
      input.disabled = !enabled;
      if (!enabled) cierraLista();
      pintaCarrusel();
    },
    refresca(lista) {
      nombres = Array.isArray(lista) ? lista.slice() : [];
      carousel.dataset.baseWeapon = "";
      pintaCarrusel();
    },
    valor() {
      return input.value;
    },
    destruye() {
      clearTimeout(debounceTimer);
      document.removeEventListener("click", onDocClick);
    },
  };
}
