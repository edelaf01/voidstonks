import { TEXTS } from "../config.js";
import { state } from "../state.js";
import { showToast } from "./ui_components.js";
import { chatLine } from "../utils/chat_link.js";
import { ClipboardService } from "../services/clipboard.service.js";

export function setupPriceBadgeCopy() {
  document.addEventListener("click", (e) => {
    const badge = e.target?.closest?.(".price-badge[data-item]");
    if (!badge || badge.classList.contains("untradable")) return;
    const item = badge.dataset.item;
    if (!item) return;
    e.stopPropagation();
    const price = Number.parseInt(badge.dataset.price || badge.textContent, 10) || 0;
    const line = chatLine(item, price);
    if (!line) return;
    const t = TEXTS[state.currentLang] || TEXTS.es;
    ClipboardService.copy(line).then((via) => {
      if (via === "queued") {
        showToast(t.clipboard.queued, { type: "info", tag: "price-copy" });
        return;
      }
      showToast((t.priceBadgeCopied || "Copied: {line}").replace("{line}", line), { duration: 2000, tag: "price-copy" });
    });
  }, true);
}
