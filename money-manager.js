/* MONEY MANAGER V1 - martingala automática + meta de ganancia */
import { botEngine } from "./bot-engine.js?v=FIX14-1-DIRECTION-TIMING";
import { derivTrade } from "./deriv-trade.js";

const KEY = "MR_MONEY_MANAGER_V1";
const MIN_STAKE = 0.35;

const CFG = {
  base: 0.35,
  maxMartingalas: 3,
  meta: 2,
  stopLoss: 6,
  payout: 0.9,
  ...JSON.parse(localStorage.getItem(KEY + "_CFG") || "{}")
};

const S = {
  nivel: 0,
  perdidaCiclo: 0,
  sesion: 0,
  ultimoId: derivTrade.ultimoResultado?.contractId ?? null,
  pausado: false,
  motivo: "",
  ...JSON.parse(localStorage.getItem(KEY + "_S") || "{}")
};

const guardar = () => {
  localStorage.setItem(KEY + "_CFG", JSON.stringify(CFG));
  localStorage.setItem(KEY + "_S", JSON.stringify(S));
};

const r2 = n => Math.ceil(n * 100 - 1e-9) / 100;

function montoActual() {
  if (S.nivel === 0) return Math.max(MIN_STAKE, r2(CFG.base));
  const m = S.perdidaCiclo / CFG.payout + CFG.base;
  return Math.max(MIN_STAKE, r2(m));
}

function aplicarMonto() {
  const m = montoActual();
  if (botEngine.configuracion.monto !== m) {
    botEngine.configuracion.monto = m;
  }
  pintar();
}

function evaluarPausa() {
  if (S.nivel === 0 && S.sesion >= CFG.meta) {
    S.pausado = true;
    S.motivo = "META ALCANZADA +" + S.sesion.toFixed(2);
  } else if (S.sesion <= -CFG.stopLoss) {
    S.pausado = true;
    S.motivo = "STOP-LOSS " + S.sesion.toFixed(2);
  }
}

function procesar(r) {
  const profit = Number(r.profit) || 0;
  const compra = Number(r.buyPrice) || 0;
  S.sesion += profit;

  if (r.status === "WON") {
    if (compra > 0 && profit > 0) {
      CFG.payout = Math.min(1.5, Math.max(0.3, profit / compra));
    }
    S.nivel = 0;
    S.perdidaCiclo = 0;
  } else {
    S.perdidaCiclo += Math.abs(profit) || compra;
    S.nivel += 1;
    if (S.nivel > CFG.maxMartingalas) {
      S.nivel = 0;
      S.perdidaCiclo = 0;
    }
  }
  evaluarPausa();
  guardar();
  aplicarMonto();
}

/* Bloquea nuevas compras cuando está pausado */
const puedeComprarOriginal = derivTrade.puedeComprar.bind(derivTrade);
derivTrade.puedeComprar = (...args) =>
  S.pausado
    ? { ok: false, motivo: "MONEY MANAGER: " + S.motivo }
    : puedeComprarOriginal(...args);

/* Detecta cada resultado nuevo */
setInterval(() => {
  const r = derivTrade.ultimoResultado;
  if (r && r.contractId && r.contractId !== S.ultimoId) {
    S.ultimoId = r.contractId;
    procesar(r);
  } else {
    aplicarMonto();
  }
}, 400);

/* Panel */
const box = document.createElement("div");
box.style.cssText =
  "position:fixed;left:6px;right:6px;bottom:6px;z-index:99999;" +
  "background:#0d1117ee;color:#fff;font:12px sans-serif;" +
  "padding:8px;border-radius:10px;border:1px solid #2f81f7";
box.innerHTML = `
<div id="mmInfo" style="margin-bottom:6px"></div>
<div style="display:flex;gap:4px;flex-wrap:wrap">
 <label>Base <input id="mmBase" type="number" step="0.01" style="width:60px"></label>
 <label>Meta <input id="mmMeta" type="number" step="0.5" style="width:60px"></label>
 <label>Stop <input id="mmStop" type="number" step="0.5" style="width:60px"></label>
 <button id="mmOk">Aplicar</button>
 <button id="mmReset">Nueva sesión</button>
</div>`;
document.body.appendChild(box);

const $ = id => box.querySelector("#" + id);
$("mmBase").value = CFG.base;
$("mmMeta").value = CFG.meta;
$("mmStop").value = CFG.stopLoss;

function pintar() {
  $("mmInfo").textContent =
    "Monto: " + montoActual().toFixed(2) +
    " | Martingala " + S.nivel + "/" + CFG.maxMartingalas +
    " | Sesión: " + S.sesion.toFixed(2) + "/" + CFG.meta +
    (S.pausado ? " | PAUSADO: " + S.motivo : "");
}

$("mmOk").onclick = () => {
  CFG.base = Math.max(MIN_STAKE, Number($("mmBase").value) || MIN_STAKE);
  CFG.meta = Number($("mmMeta").value) || CFG.meta;
  CFG.stopLoss = Number($("mmStop").value) || CFG.stopLoss;
  guardar();
  aplicarMonto();
};

$("mmReset").onclick = () => {
  S.nivel = 0;
  S.perdidaCiclo = 0;
  S.sesion = 0;
  S.pausado = false;
  S.motivo = "";
  guardar();
  aplicarMonto();
};

aplicarMonto();
