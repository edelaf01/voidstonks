import { TEXTS } from "../config.js";
import { state } from "../state.js";
import { escapeHTML } from "../ui.components/ui_components.js";
import { esPiezaGuardable } from "../utils/inventory/pieza_guardable.js";
import { selectRewardToInventory } from "./reward_sync.js";
import { quitaResultados } from "./scan_sheet.js";

export function abreSelectorPieza(itemName, t, alGuardar) {
  let picker = document.getElementById("mobile-part-picker");
  if (picker) picker.remove();

  picker = document.createElement("div");
  picker.id = "mobile-part-picker";
  picker.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.9); backdrop-filter:blur(10px); z-index:3000015; display:flex; flex-direction:column; padding:20px;";
  picker.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px;">
           <span style="color:#00e5ff; font-weight:900;">${escapeHTML(t.pickerTitle)}</span>
           <button type="button" aria-label="${escapeHTML((TEXTS[state.currentLang] || TEXTS.en).toastClose)}" onclick="this.closest('#mobile-part-picker').remove()" style="background:none; border:none; color:#fff; font-size:24px;">✕</button>
        </div>
        <input type="text" id="picker-search" placeholder="${escapeHTML(t.pickerSearch)}" style="width:100%; background:rgba(255,255,255,0.1); border:1px solid #333; border-radius:10px; padding:12px; color:#fff; font-size:16px;">
        <div id="picker-results" style="flex:1; overflow-y:auto; margin-top:15px; display:flex; flex-direction:column; gap:10px;"></div>
    `;
  document.body.appendChild(picker);

  const input = document.getElementById("picker-search");
  const resultsDiv = document.getElementById("picker-results");
  const dbItems = Object.keys(state.itemsDatabase || {});

  const updateResults = (q) => {
    resultsDiv.innerHTML = "";
    if (!q || q.length < 2) return;
    const query = q.toUpperCase();
    dbItems.filter(n => n.toUpperCase().includes(query)).slice(0, 20).forEach(name => {
      const btn = document.createElement("div");
      btn.style.cssText = "background:rgba(255,255,255,0.05); padding:12px; border-radius:8px; color:#ccc;";
      btn.innerText = name;
      btn.onclick = () => {
        selectRewardToInventory(name);
        picker.remove();
        if (!esPiezaGuardable(name)) return;
        quitaResultados();
        alGuardar();
      };
      resultsDiv.appendChild(btn);
    });
  };
  input.oninput = (e) => updateResults(e.target.value);
  input.focus();
  updateResults(itemName.split(" ")[0]);
}
