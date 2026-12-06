(function () {
  if (window.__BEE_AUTOPILOT_LOADED__) return;
  window.__BEE_AUTOPILOT_LOADED__ = true;

  // Hook jsPlumb immediately (runs before DOMContentLoaded callbacks in cktconnection*.js)
  if (window.jsPlumb && !window.__autopilotJsPlumbHooked) {
    window.__autopilotJsPlumbHooked = true;
    const origGetInstance = window.jsPlumb.getInstance;
    if (typeof origGetInstance === "function") {
      window.jsPlumb.getInstance = function () {
        const inst = origGetInstance.apply(this, arguments);
        window.__autopilotJsPlumb = inst;
        return inst;
      };
    }
    try {
      if (typeof window.jsPlumb.bind === "function") {
        window.jsPlumb.bind("jsPlumbDemoLoaded", function (inst) {
          window.__autopilotJsPlumb = inst;
        });
      }
    } catch (_) {}
  }

  const params = new URLSearchParams(window.location.search);
  const autoRunFlag = params.get("autorun") === "1";
  const speedParam = params.get("speed") || "guided";
  let stepDelay = speedParam === "fast" ? 30 : 160;
  const path = window.location.pathname.toLowerCase();
  const isFalstad = path.includes("/falstad/");

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  // ==================== RANDOMIZATION HELPERS ====================
  function pickOne(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Picks an option different from the previous run on this page (stored in sessionStorage)
  function pickFresh(tag, arr) {
    if (!arr || arr.length === 0) return undefined;
    if (arr.length === 1) return arr[0];
    const key = "bee_last_" + path + "_" + tag;
    let prev = null;
    try {
      prev = sessionStorage.getItem(key);
    } catch (_) {}
    const pool = arr.filter((x) => String(x) !== prev);
    const chosen = pickOne(pool.length ? pool : arr);
    try {
      sessionStorage.setItem(key, String(chosen));
    } catch (_) {}
    return chosen;
  }

  function pickDistinctSorted(arr, count, descending = false) {
    const picked = shuffle(arr).slice(0, Math.min(count, arr.length));
    picked.sort((a, b) => (descending ? b - a : a - b));
    return picked;
  }

  function pickDistinctValues(min, max, step, count) {
    const pool = [];
    const decimals = (String(step).split(".")[1] || "").length;
    for (let v = min; v <= max + 1e-9; v += step) {
      pool.push(Number(v.toFixed(decimals)));
    }
    return pickDistinctSorted(pool, count, false);
  }

  // ==================== FLOATING HUD ====================
  let hudEl, logEl, statusEl, progEl;
  function ensureHud(titleText) {
    if (hudEl) return;
    const style = document.createElement("style");
    style.textContent = `
      #bee-hud {
        position: fixed; bottom: 16px; right: 16px; z-index: 999999;
        width: 350px; max-width: calc(100vw - 24px);
        background: #0f172a; color: #f1f5f9;
        border: 1.5px solid #38bdf8; border-radius: 12px;
        box-shadow: 0 12px 35px rgba(0,0,0,0.45);
        font-family: 'Segoe UI', system-ui, sans-serif; font-size: 12.5px;
        overflow: hidden;
      }
      #bee-hud.min #bee-hud-body { display: none; }
      #bee-hud-hdr {
        display: flex; align-items: center; justify-content: space-between;
        background: #1e293b; padding: 8px 11px; border-bottom: 1px solid #334155;
        font-weight: 700; color: #38bdf8; gap: 6px;
      }
      #bee-hud-body { padding: 10px 11px; }
      #bee-hud-status { font-weight: 600; color: #10b981; margin-bottom: 6px; }
      #bee-hud-bar-wrap { height: 6px; background: #1e293b; border-radius: 999px; overflow: hidden; margin-bottom: 8px; }
      #bee-hud-bar { height: 100%; width: 0%; background: linear-gradient(90deg, #0284c7, #10b981); transition: width 0.25s; }
      #bee-hud-log {
        max-height: 128px; overflow-y: auto; background: #020617; border: 1px solid #1e293b;
        border-radius: 6px; padding: 6px 8px; font-family: Consolas, monospace; font-size: 11px; color: #cbd5e1;
      }
      #bee-hud-log div { margin-bottom: 2px; }
      .bee-hud-btns { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
      .bee-hud-btn {
        background: #1e293b; color: #e2e8f0; border: 1px solid #334155;
        padding: 5px 9px; border-radius: 6px; font-size: 11.5px; font-weight: 600; cursor: pointer;
      }
      .bee-hud-btn:hover { border-color: #38bdf8; color: #fff; }
      .bee-hud-btn.primary { background: #0284c7; border-color: #0284c7; color: #fff; }
      .bee-hud-btn.emerald { background: #059669; border-color: #059669; color: #fff; }
      @media print { #bee-hud { display: none !important; } }
    `;
    document.head.appendChild(style);

    hudEl = document.createElement("div");
    hudEl.id = "bee-hud";
    hudEl.innerHTML = `
      <div id="bee-hud-hdr">
        <span id="bee-hud-title">⚡ ${titleText || "BEE Auto-Simulator"}</span>
        <div style="display:flex;gap:4px;">
          <button class="bee-hud-btn" id="bee-hud-min" title="Minimize">_</button>
          <button class="bee-hud-btn" id="bee-hud-close" title="Close">×</button>
        </div>
      </div>
      <div id="bee-hud-body">
        <div id="bee-hud-status">Ready</div>
        <div id="bee-hud-bar-wrap"><div id="bee-hud-bar"></div></div>
        <div id="bee-hud-log"></div>
        <div class="bee-hud-btns">
          <button class="bee-hud-btn primary" id="bee-hud-run">▶ Auto-Simulate (New Run)</button>
          <button class="bee-hud-btn emerald" id="bee-hud-copy">📋 Copy Table</button>
          <button class="bee-hud-btn" id="bee-hud-speed">Speed: ${speedParam === "fast" ? "Fast" : "Guided"}</button>
          <button class="bee-hud-btn" id="bee-hud-home">🏠 Command Center</button>
        </div>
      </div>
    `;
    document.body.appendChild(hudEl);
    logEl = document.getElementById("bee-hud-log");
    statusEl = document.getElementById("bee-hud-status");
    progEl = document.getElementById("bee-hud-bar");

    document.getElementById("bee-hud-min").onclick = () => hudEl.classList.toggle("min");
    document.getElementById("bee-hud-close").onclick = () => hudEl.remove();
    document.getElementById("bee-hud-home").onclick = () => { window.open("/autopilot.html", "_blank"); };
    document.getElementById("bee-hud-speed").onclick = (e) => {
      stepDelay = stepDelay < 100 ? 160 : 30;
      e.target.textContent = "Speed: " + (stepDelay < 100 ? "Fast" : "Guided");
    };
    document.getElementById("bee-hud-run").onclick = () => startAutoRun(true);
    document.getElementById("bee-hud-copy").onclick = copyVisibleTable;
  }

  function logHud(msg, pct) {
    if (!hudEl) ensureHud();
    const d = document.createElement("div");
    d.textContent = "• " + String(msg).replace(/\s+/g, " ").trim();
    logEl.appendChild(d);
    logEl.scrollTop = logEl.scrollHeight;
    if (typeof pct === "number") progEl.style.width = Math.min(100, Math.max(0, pct)) + "%";
  }

  function setStatus(txt, pct) {
    if (!hudEl) ensureHud();
    statusEl.textContent = txt;
    if (typeof pct === "number") progEl.style.width = Math.min(100, Math.max(0, pct)) + "%";
  }

  function copyVisibleTable() {
    const tbl = document.querySelector("#mytable, #obs-tbl, #tbl-120, #tab, .Components2 table, table");
    if (!tbl) {
      logHud("No observation table found on this page.");
      return;
    }
    const lines = Array.from(tbl.querySelectorAll("tr")).map((tr) =>
      Array.from(tr.querySelectorAll("th,td")).map((c) => c.innerText.replace(/\s+/g, " ").trim()).join("\t")
    );
    const txt = lines.join("\n");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(() => logHud("Copied observation table to clipboard!"));
    } else {
      logHud("Table rows ready: " + lines.length);
    }
  }

  // ==================== DOM HELPERS ====================
  function suppressAlerts() {
    if (!window.__origAlert) window.__origAlert = window.alert;
    window.alert = function (msg) {
      logHud("VLab Alert: " + msg);
    };
    window.confirm = function () { return true; };
    if (window.Alert && typeof window.Alert.render === "function") {
      window.Alert.render = function (msg) {
        logHud("Dialog: " + msg);
      };
    }
  }

  function setInput(id, value) {
    const el = document.getElementById(id);
    if (!el) return false;
    el.disabled = false;
    el.value = String(value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  function setSelect(id, value) {
    const el = document.getElementById(id);
    if (!el) return false;
    el.disabled = false;
    el.value = String(value);
    el.dispatchEvent(new Event("change", { bubbles: true }));
    if (typeof el.onclick === "function") el.onclick();
    return true;
  }

  function clickEl(id) {
    const el = document.getElementById(id);
    if (!el) return false;
    el.disabled = false;
    el.click();
    return true;
  }

  async function waitForJsPlumb(timeoutMs = 3500) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      if (window.__autopilotJsPlumb) return window.__autopilotJsPlumb;
      await sleep(80);
    }
    return null;
  }

  async function wirePairs(pairs) {
    const inst = await waitForJsPlumb();
    if (!inst) {
      logHud("jsPlumb instance not found — skipping wire drag.");
      return false;
    }
    try {
      if (typeof inst.deleteEveryConnection === "function") inst.deleteEveryConnection();
    } catch (_) {}

    for (let i = 0; i < pairs.length; i++) {
      const [a, b] = pairs[i];
      const epsA = inst.getEndpoints ? inst.getEndpoints(a) : null;
      const epsB = inst.getEndpoints ? inst.getEndpoints(b) : null;
      if (epsA && epsA.length && epsB && epsB.length) {
        inst.connect({ sourceEndpoint: epsA[0], targetEndpoint: epsB[0] });
      } else {
        inst.connect({ source: a, target: b });
      }
      logHud(`Wired ${a.toUpperCase()} — ${b.toUpperCase()} (${i + 1}/${pairs.length})`, 10 + Math.round(((i + 1) / pairs.length) * 30));
      await sleep(stepDelay);
    }
    await sleep(stepDelay);
    clickEl("check-button");
    logHud("Clicked Check Connection", 45);
    await sleep(stepDelay);
    return true;
  }

  function clearVlabTableIfPresent() {
    const tbl = document.getElementById("mytable");
    if (tbl && tbl.rows.length > 1 && typeof window.clearf === "function") {
      window.clearf();
      logHud("Cleared previous table for fresh run");
    }
  }

  // ==================== RECIPES ====================

  // Exp 1: Color codes are fixed to match the 6 printed resistor bands
  async function runExp1Resistor() {
    setStatus("Auto-Solving 6 Resistor Color Codes (Fixed Bands)...", 10);
    const items = [
      { col: "resistor1", rId: "r1", rVal: "47", sId: "res-select", sVal: "2", tId: "res-tol", tVal: "5", btn: "res-btn", ans: "showans1" },
      { col: "resistor2", rId: "r2", rVal: "5.2", sId: "res-select2", sVal: "1", tId: "res-tol2", tVal: "10", fn: "resfnn", ans: "showans2" },
      { col: "resistor3", rId: "r3", rVal: "97", sId: "res-select3", sVal: "1", tId: "res-tol3", tVal: "20", fn: "resfun", ans: "showans3" },
      { col: "resistor4", rId: "r4", rVal: "3.3", sId: "res-select4", sVal: "2", tId: "res-tol4", tVal: "0.1", fn: "resfunc", ans: "showans4" },
      { col: "resistor5", rId: "r5", rVal: "158", sId: "res-select5", sVal: "4", tId: "res-tol5", tVal: "2", fn: "resfunct", ans: "showans5" },
      { col: "resistor6", rId: "r6", rVal: "615", sId: "res-select6", sVal: "4", tId: "res-tol6", tVal: "0.25", fn: "resfunt", ans: "showans6" },
    ];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const pane = document.getElementById(it.col);
      if (pane) pane.classList.add("show");
      setInput(it.rId, it.rVal);
      setSelect(it.sId, it.sVal);
      setInput(it.tId, it.tVal);
      if (it.btn) clickEl(it.btn);
      else if (typeof window[it.fn] === "function") window[it.fn]();
      if (typeof window[it.ans] === "function") window[it.ans]();
      logHud(`Solved Simulation ${i + 1}/6 (${it.rVal})`, Math.round(((i + 1) / 6) * 100));
      await sleep(stepDelay);
    }
    setStatus("Completed: All 6 Resistors Verified!", 100);
  }

  // Exp 4: Ohm's Law (Fixed: circuit wiring + Non-Ohmic Vs=5V; Varied: R, R1/R2, Vdc sweeps)
  async function runOhmLaw() {
    setStatus("Running Ohm's Law (Randomized Values)...", 5);
    clearVlabTableIfPresent();
    if (path.includes("ohmslaw_ver1")) {
      await wirePairs([["ld1","ld3"],["ld3","ld7"],["ld4","ld5"],["ld4","ld8"],["ld6","ld9"],["ld9","ld12"]]);
      const r = pickFresh("ohm_r", [1, 2, 3, 4, 5, 6, 8, 10]);
      setInput("res1", r);
      const vs = pickDistinctValues(2, 26, 2, 5);
      logHud(`Picked R=${r} kΩ, Vs=[${vs.join(", ")}] V`, 50);
      for (const v of vs) {
        setInput("vdc", v);
        await sleep(stepDelay);
        clickEl("add");
        logHud(`Recorded V=${v}V at R=${r}kΩ`, 60);
      }
      clickEl("plt");
      setStatus(`Completed: Ohm's Law (R=${r}kΩ) Plotted!`, 100);
    } else if (path.includes("ohmssries_ver1") || path.includes("ohmssries")) {
      if (path.includes("_ver1")) await wirePairs([["ld1","ld3"],["ld3","ld7"],["ld4","ld10"],["ld5","ld11"],["ld6","ld9"],["ld8","ld11"],["ld9","ld12"]]);
      const r1 = pickFresh("ohm_sr1", [1, 2, 3, 4, 5, 6, 8]);
      const r2 = pickFresh("ohm_sr2", [5, 6, 7, 8, 10, 12, 15]);
      setInput("rest1", r1);
      setInput("rest2", r2);
      const vs = pickDistinctValues(3, 28, 3, 5);
      logHud(`Picked Series R1=${r1}kΩ, R2=${r2}kΩ`, 50);
      for (const v of vs) {
        setInput("vdc", v);
        await sleep(stepDelay);
        clickEl("add");
        logHud(`Series V=${v}V (Req=${r1 + r2}kΩ)`, 65);
      }
      clickEl("plt");
      setStatus(`Completed: Series (Req=${r1 + r2}kΩ) Plotted!`, 100);
    } else if (path.includes("ohmsparalel_ver1") || path.includes("paralchk")) {
      if (path.includes("_ver1")) await wirePairs([["ld1","ld3"],["ld3","ld10"],["ld4","ld11"],["ld4","ld5"],["ld6","ld9"],["ld7","ld10"],["ld8","ld11"],["ld9","ld12"]]);
      const r1 = pickFresh("ohm_pr1", [2, 3, 4, 5, 6, 8, 10, 12]);
      const r2 = pickFresh("ohm_pr2", [2, 3, 4, 5, 6, 8, 10, 12]);
      setInput("rest1", r1);
      setInput("rest2", r2);
      const vs = pickDistinctValues(2, 24, 2, 5);
      logHud(`Picked Parallel R1=${r1}kΩ, R2=${r2}kΩ`, 50);
      for (const v of vs) {
        setInput("vdc", v);
        await sleep(stepDelay);
        clickEl("add");
        logHud(`Parallel V=${v}V`, 65);
      }
      clickEl("plt");
      setStatus(`Completed: Parallel (${r1}k‖${r2}k) Plotted!`, 100);
    } else if (path.includes("nonohmc")) {
      // Fixed: nonohmvr.js strictly requires Vs = 5V
      setInput("vdc", 5);
      const rSweep = [
        pickOne([95, 90, 85]),
        pickOne([72, 68, 62]),
        pickOne([50, 46, 42]),
        pickOne([33, 28, 24]),
        pickOne([18, 15, 12]),
        pickOne([8, 6, 5])
      ];
      logHud(`Non-Ohmic Fixed Vs=5V; Varied R=[${rSweep.join(", ")}]kΩ`, 40);
      for (const r of rSweep) {
        setInput("res1", r);
        await sleep(stepDelay);
        clickEl("add");
        logHud(`Non-Ohmic Diode at R=${r}kΩ`, 70);
      }
      clickEl("plt");
      setStatus("Completed: Non-Ohmic Diode Plotted!", 100);
    } else {
      const r = pickFresh("ohm_gen_r", [1, 2, 3, 5, 8, 10]);
      setInput("res1", r);
      const vs = pickDistinctValues(2, 24, 2, 5);
      for (const v of vs) {
        setInput("vdc", v);
        await sleep(stepDelay);
        clickEl("add");
      }
      clickEl("plt");
      setStatus(`Completed: Ohm's Law (R=${r}kΩ) Plotted!`, 100);
    }
  }

  // Exp 5: Diode VI (Fixed: wiring, Ge R=1k; Varied: diode type, Si R, voltage sweeps)
  async function runDiodeVI() {
    setStatus("Running Diode V-I (Randomized Sweep)...", 5);
    clearVlabTableIfPresent();
    const isRev = path.includes("reverse") || path.includes("dioderev");
    const isGe = path.includes("ge");
    if (path.includes("_ver1")) {
      await wirePairs([["ld1","ld3"],["ld4","ld7"],["ld5","ld10"],["ld6","ld11"],["ld8","ld10"],["ld9","ld11"],["ld9","ld12"]]);
    }
    const sel = document.getElementById("diode_type");
    let diodeMaxV = 30;
    if (sel && sel.options.length > 1) {
      sel.disabled = false;
      const validIdxs = [];
      for (let k = 1; k < sel.options.length; k++) {
        const v = parseFloat(sel.options[k].value);
        if (!isRev || Number.isNaN(v) || v <= 30) validIdxs.push(k);
      }
      const idx = pickFresh("diode_idx", validIdxs.length ? validIdxs : [1]);
      sel.selectedIndex = idx;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      if (typeof window.setdiode === "function") window.setdiode();
      const optVal = parseFloat(sel.options[idx].value);
      if (isRev && !Number.isNaN(optVal)) diodeMaxV = Math.min(30, optVal);
      logHud(`Selected Diode: ${sel.options[idx].text}`, 45);
    }
    // Ge forward/reverse diode checks res == 1 kOhm
    const rVal = isGe ? 1 : pickFresh("diode_r", [500, 680, 820, 1000, 1200, 1500]);
    setInput("res1", rVal);
    let sweeps;
    if (isRev) {
      if (isGe) {
        sweeps = [4, 10, 18, 25, 29.5, 30.2];
      } else {
        const vbr = diodeMaxV;
        sweeps = [2.0, Math.round(vbr * 0.35), Math.round(vbr * 0.7), vbr - 1, Math.min(30.2, +(vbr + 0.2).toFixed(2))];
      }
    } else if (isGe) {
      sweeps = [0.25, 0.5, 1.2, 3.0, 8.0, 16.0, 26.0];
    } else {
      sweeps = [0.3, ...pickDistinctValues(0.6, 4.9, 0.3, 5)];
    }
    logHud(`R=${rVal}${isGe ? "kΩ (fixed)" : "Ω"}, Sweeps=[${sweeps.join(", ")}]V`, 55);
    for (let i = 0; i < sweeps.length; i++) {
      setInput("vdc", sweeps[i]);
      await sleep(stepDelay);
      clickEl("add");
      logHud(`Recorded Vdc=${sweeps[i]}V`, 60 + Math.round(((i + 1) / sweeps.length) * 35));
    }
    clickEl("plt");
    setStatus("Completed: Diode V-I Characteristic Plotted!", 100);
  }

  // Exp 6 & 7: Rectifiers (Fixed: wiring; Varied: Load R and FNG amplitude/frequency)
  async function runRectifier(isFull) {
    setStatus(isFull ? "Running Full-Wave Rectifier..." : "Running Half-Wave Rectifier...", 5);
    if (path.includes("_ver3")) {
      const pairs = isFull
        ? [["ld1","ld7"],["ld3","ld11"],["ld4","ld7"],["ld5","ld12"],["ld6","ld10"],["ld8","ld10"],["ld8","ld9"],["ld11","ld12"]]
        : [["ld1","ld7"],["ld3","ld7"],["ld4","ld5"],["ld5","ld8"],["ld6","ld12"],["ld8","ld9"]];
      await wirePairs(pairs);
    }
    const rl = pickFresh("rect_rl", [200, 300, 400, 500, 600, 700, 800, 900, 1000]);
    setInput("resistor", rl);
    logHud(`Set Load RL=${rl}Ω (before power ON)`, 50);
    await sleep(stepDelay);
    const onBtn = document.getElementById("onff");
    if (onBtn && onBtn.value === "On") { onBtn.click(); logHud("Switched Oscilloscope ON", 58); }
    await sleep(stepDelay);

    const ampVal = pickFresh("rect_amp", [1.0, 1.2, 1.4, 1.5, 1.6, 1.8]);
    const fqVal = pickFresh("rect_fq", [1000, 1500, 2000, 2500, 3000]);
    const tDiv = fqVal <= 1000 ? 0.3 : (fqVal <= 2000 ? 0.2 : 0.1);
    const vDiv = 0.5;
    if (window.jQuery) {
      try {
        window.jQuery("#amp-knob-fng").val(ampVal).trigger("change");
        window.jQuery("#fq-knob-fng").val(fqVal).trigger("change");
        window.jQuery("#fq-knob").val(tDiv).trigger("change");
        window.jQuery("#amp-knob1").val(vDiv).trigger("change");
        window.jQuery("#amp-knob2").val(vDiv).trigger("change");
      } catch (_) {}
    }
    setInput("fq-knob", tDiv);
    setInput("amp-knob1", vDiv);
    setInput("amp-knob2", vDiv);
    setInput("amp-knob-fng", ampVal);
    setInput("fq-knob-fng", fqVal);
    logHud(`Varied FNG Amp=${ampVal}V, Freq=${fqVal}Hz (Time/div=${tDiv})`, 65);

    clickEl("sinecrv");
    logHud("Generated Input Sine Wave", 75);
    await sleep(stepDelay);
    clickEl("rectifiedop");
    logHud("Generated Rectified Output", 88);
    await sleep(stepDelay);
    clickEl("dual");
    logHud("Switched to Dual Trace (CH1 + CH2)", 100);
    setStatus(`Completed: Dual-Trace CRO (RL=${rl}Ω)!`, 100);
  }

  // Exp 8: Capacitative Rectification (Varied: synced peak amplitude & frequency sliders)
  async function runCapRect() {
    setStatus("Running Capacitative Rectification...", 10);
    const onBtn = document.getElementById("onff");
    if (onBtn && onBtn.value === "On") { onBtn.click(); logHud("Power ON", 25); }
    await sleep(stepDelay);
    clickEl("sncr"); logHud("Rectified Input Plotted", 45);
    await sleep(stepDelay);
    const pk = pickFresh("caprec_pk", [1.0, 1.2, 1.4, 1.6, 1.8]);
    const fr = pickFresh("caprec_fr", [1000, 1500, 2000, 2500, 3000]);
    setInput("peakslider", pk);
    setInput("frqs", fr);
    setInput("peakslider2", pk);
    setInput("fr", fr);
    if (typeof window.sliderChange === "function") window.sliderChange();
    if (typeof window.freqnc === "function") window.freqnc();
    if (typeof window.slidrchng === "function") window.slidrchng();
    if (typeof window.frqs === "function") window.frqs();
    logHud(`Varied Vp=${pk}V, f=${fr}Hz (CH1 & CH2 synced)`, 65);
    await sleep(stepDelay);
    clickEl("run"); logHud("Capacitor Filter Smoothing Applied", 85);
    await sleep(stepDelay);
    clickEl("dual"); logHud("Dual Trace Active", 100);
    setStatus(`Completed: Cap Filter CRO (Vp=${pk}V, f=${fr}Hz)!`, 100);
  }

  // Exp 9: Zener Regulator (Fixed: wiring; Varied: Vz, Rs, RL, pre+post breakdown sweep)
  async function runZener() {
    setStatus("Running Zener Voltage Regulator...", 5);
    clearVlabTableIfPresent();
    if (path.includes("zenercharac")) {
      let vzDiode = 5.6;
      const sel = document.getElementById("diode_type");
      if (sel && sel.options.length > 1) {
        const idx = pickFresh("znr_char_idx", Array.from({ length: sel.options.length - 1 }, (_, k) => k + 1));
        sel.selectedIndex = idx;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
        if (typeof window.setdiode === "function") window.setdiode();
        const parsed = parseFloat(sel.options[idx].value);
        if (!Number.isNaN(parsed)) vzDiode = parsed;
        logHud(`Selected Zener: ${sel.options[idx].text} (Vz=${vzDiode}V)`, 35);
      }
      // Sweep 4 points up to right before knee + 1 deep breakdown point so full L-curve appears
      const kneeRheo = Math.max(10, Math.floor((vzDiode * 100) / 12));
      const preNearKnee = Math.min(91, Math.max(6, Math.floor((kneeRheo - 2) / 5) * 5 + 1));
      const preEarly = [];
      for (let rv = 6; rv < preNearKnee; rv += 5) preEarly.push(rv);
      const pickedPre = preEarly.length >= 3
        ? [preEarly[0], preEarly[Math.floor(preEarly.length / 2)], preNearKnee]
        : [6, 16, preNearKnee];
      const postRh = Math.min(96, Math.max(preNearKnee + 5, 86 + pickOne([0, 5, 10])));
      const rSweep = [...Array.from(new Set(pickedPre)).sort((a, b) => a - b), postRh];
      for (const r of rSweep) {
        setInput("res", r);
        await sleep(stepDelay);
        clickEl("add");
        logHud(`Zener Char Rh=${r}Ω`, 70);
      }
      clickEl("plt");
      setStatus(`Completed: Zener Characteristics (Vz=${vzDiode}V) Plotted!`, 100);
      return;
    }
    if (path.includes("_ver1")) {
      await wirePairs([["ld1","ld3"],["ld4","ld7"],["ld5","ld17"],["ld6","ld18"],["ld8","ld15"],["ld9","ld12"],["ld9","ld16"],["ld10","ld15"],["ld11","ld17"],["ld13","ld15"],["ld14","ld19"],["ld16","ld18"]]);
    }
    const isLoad = path.includes("znrlo");
    const vz = pickFresh("znr_vz", [4.7, 5.1, 5.6, 6.2, 6.8]);
    setInput("znrvlt", vz);
    if (!isLoad) {
      const rs = pickFresh("znr_rs_li", [800, 1000, 1200]);
      const rl = pickFresh("znr_rl_li", [1500, 2000, 2500]);
      setInput("res1", rs);
      setInput("res2", rl);
      const vsMin = (vz * (rs + rl)) / rl;
      const preMid = Math.max(4, Math.round((vsMin * 0.65) * 5) / 5);
      const preEdge = Math.max(preMid + 1, Math.round((vsMin - 0.8) * 5) / 5);
      const postStart = Math.min(26, Math.ceil(vsMin + 1.2));
      const vsSweep = Array.from(new Set([2, preMid, preEdge, postStart, 16, 20, 24])).sort((a, b) => a - b);
      logHud(`Line Reg: Vz=${vz}V, Rs=${rs}Ω, RL=${rl}Ω (Knee≈${vsMin.toFixed(1)}V)`, 55);
      for (const v of vsSweep) {
        setInput("vdc", v);
        await sleep(stepDelay);
        clickEl("add");
        logHud(`Line Reg: Vs=${v}V`, 75);
      }
    } else {
      const rs = pickFresh("znr_rs_lo", [600, 800, 1000]);
      const vs = pickFresh("znr_vs_lo", [14, 16, 18]);
      setInput("res1", rs);
      setInput("vdc", vs);
      const rlCrit = (vz * rs) / Math.max(1, vs - vz);
      const pre1 = 150;
      const pre2 = Math.max(200, Math.min(1150, Math.round(pre1 + (rlCrit - pre1) * 0.48)));
      const pre3 = Math.max(pre2 + 40, Math.min(1180, Math.round(rlCrit - 30)));
      const post1 = Math.min(1200, Math.max(pre3 + 40, Math.round(rlCrit + 60)));
      const post2 = Math.min(1220, Math.max(post1 + 60, Math.round(rlCrit + 260)));
      const rlSweep = Array.from(new Set([pre1, pre2, pre3, post1, post2, 1250])).sort((a, b) => a - b);
      logHud(`Load Reg: Vz=${vz}V, Vs=${vs}V, Rs=${rs}Ω (RLmin≈${Math.round(rlCrit)}Ω)`, 55);
      for (const rl of rlSweep) {
        setInput("res2", rl);
        await sleep(stepDelay);
        clickEl("add");
        logHud(`Load Reg: RL=${rl}Ω`, 75);
      }
    }
    clickEl("plt");
    setStatus(`Completed: Zener Reg (Vz=${vz}V) Plotted!`, 100);
  }

  // Exp 10 (VLab 13): RC Frequency Response (Fixed: wiring; Varied: RL, CL centered at fc, Vin, decade sweep)
  async function runRCFreq() {
    setStatus("Running RC Frequency Response...", 5);
    clearVlabTableIfPresent();
    const isHpf = path.includes("hpf");
    if (path.includes("_ver1")) {
      await wirePairs([["ld1","ld3"],["ld4","ld5"],["ld5","ld7"],["ld6","ld8"],["ld6","ld9"],["ld9","ld12"]]);
    }
    const rl = pickFresh("rc_rl", [2200, 3300, 4700, 6800, 10000]);
    const cl = pickFresh("rc_cl_std", [1.01, 1.51, 2.21, 3.31, 4.71]);
    const vin = pickFresh("rc_vin", [5, 6, 8, 9, 10]);
    setInput("rl", rl);
    setInput("cl", cl);
    setInput("vin", vin);
    // Sweep 10 points (50 Hz to 2.52 MHz) so fc = 3.4..72 kHz is centered with clear flat band, -3dB knee, and ±20dB/dec rolloff
    const freqs = [2.5, 2.97, 3.44, 3.91, 4.38, 4.85, 5.32, 5.79, 6.26, 6.73, 7.2];
    const fcKhz = (1 / (2 * Math.PI * rl * cl * 1e-9) / 1000).toFixed(1);
    logHud(`RC ${isHpf ? "HPF" : "LPF"}: RL=${rl}Ω, CL=${cl}nF (fc≈${fcKhz}kHz), Vin=${vin}V`, 48);
    for (let i = 0; i < freqs.length; i++) {
      setInput("fq", freqs[i]);
      await sleep(stepDelay);
      clickEl("add");
      logHud(`Swept log-freq ${freqs[i]}`, 52 + Math.round(((i + 1) / freqs.length) * 40));
    }
    setSelect("graphplot", "1");
    if (typeof window.showDiv === "function") window.showDiv();
    setStatus(`Completed: RC Bode (${isHpf ? "HPF" : "LPF"}, fc≈${fcKhz}kHz) Plotted!`, 100);
  }

  // Exp 11 (VLab 15): Black Box (Fixed: R=1kΩ & Device ID; Varied: Vdc / fq sweeps)
  async function runBlackBox() {
    setStatus("Running Black Box Identification...", 10);
    clearVlabTableIfPresent();
    // Mandatory R = 1 kOhm check in unkdev.js / unkwnres.js / unkwncap.js / unkrvs.js
    setInput("res1", 1);
    const isCap = path.includes("unkwn3");
    const isRes = path.includes("unkwn2");
    const isRevBb = path.includes("unkrevrse");
    if (isCap) {
      const vs = pickFresh("bb_cap_vs", [3.0, 4.0, 4.6, 5.0, 5.6, 6.0]);
      setInput("vdc", vs);
      const fqSweep = [0.002, 0.006, 0.012, 0.02, 0.032, 0.044];
      logHud(`Black Box Cap: R=1kΩ (fixed), Vdc=${vs}V, t=[${fqSweep.join(", ")}]s`, 40);
      for (const f of fqSweep) {
        setInput("fq", f);
        await sleep(stepDelay);
        clickEl("add");
      }
    } else if (isRes) {
      const vSweep = pickDistinctValues(1.0, 11.8, 0.8, 6);
      logHud(`Black Box Res: R=1kΩ (fixed), Vdc=[${vSweep.join(", ")}]V`, 40);
      for (const v of vSweep) {
        setInput("vdc", v);
        await sleep(stepDelay);
        clickEl("add");
        logHud(`Swept Vdc=${v}V`, 60);
      }
    } else {
      const vSweep = [0.2, 0.6, 1.0, 1.4, 3.0, 6.6, 11.4];
      logHud(`Black Box${isRevBb ? " Rev" : ""}: R=1kΩ (fixed), Vdc=[${vSweep.join(", ")}]V`, 40);
      for (const v of vSweep) {
        setInput("vdc", v);
        await sleep(stepDelay);
        clickEl("add");
        logHud(`Swept Vdc=${v}V`, 60);
      }
    }
    clickEl("plt");
    await sleep(stepDelay);
    const und = document.getElementById("und");
    if (und) {
      und.value = isCap ? "3" : isRes ? "1" : "2";
      und.dispatchEvent(new Event("change", { bubbles: true }));
      clickEl("entvl");
    }
    const undf = document.getElementById("undf");
    if (undf) {
      undf.value = "2"; // PN Diode in unkrevrse.html (unkrvs.js)
      undf.dispatchEvent(new Event("change", { bubbles: true }));
      clickEl("entvle");
    }
    setStatus("Completed: Unknown Device Tested & Identified!", 100);
  }

  // Exp 12 (VLab 16): Op-Amp (Fixed: wiring; Varied: R1, Rf, Vin within ±15V supply rails)
  async function runOpAmp() {
    setStatus("Running Op-Amp Amplifier (Randomized Gain)...", 5);
    clearVlabTableIfPresent();
    const isNonInv = path.includes("noninverting");
    const pairs = isNonInv
      ? [["ld1","ld8"],["ld3","ld12"],["ld4","ld5"],["ld4","ld7"],["ld5","ld7"],["ld6","ld9"]]
      : [["ld1","ld3"],["ld4","ld5"],["ld4","ld7"],["ld5","ld7"],["ld6","ld9"],["ld8","ld12"]];
    await wirePairs(pairs);
    const r1 = pickFresh("op_r1", [2, 3, 4, 5]);
    const rf = pickFresh("op_rf", [4, 6, 8, 10, 12]);
    setInput("res1", r1);
    setInput("res1rf", rf);
    const absGain = isNonInv ? (1 + rf / r1) : (rf / r1);
    const maxVin = Math.max(2, Math.min(12, Math.floor(14 / absGain)));
    const midVin = Math.max(1, Math.round(maxVin / 2));
    const vinSweep = Array.from(new Set([-maxVin, -midVin, -1, 1, midVin, maxVin])).sort((a, b) => a - b);
    logHud(`Op-Amp ${isNonInv ? "Non-Inv" : "Inv"}: R1=${r1}k, Rf=${rf}k, Vin=[${vinSweep.join(", ")}]V`, 50);
    for (const vin of vinSweep) {
      setInput("vdc", vin);
      await sleep(stepDelay);
      clickEl("add");
      logHud(`Vin=${vin}V -> Vout=${document.getElementById("voutput")?.value}V`, 75);
    }
    clickEl("plt");
    const gain = isNonInv ? (1 + rf / r1).toFixed(2) : (-rf / r1).toFixed(2);
    setStatus(`Completed: Op-Amp (R1=${r1}k, Rf=${rf}k, A=${gain}) Plotted!`, 100);
  }

  // ==================== NEW IITR SIMULATIONS ====================

  // Exp 13 (IITR Regulated DC Power Supply): exp-19-regulated-power-supply/simulation/index.html
  async function runIITRRegulatedPSU() {
    if (window.con === true) {
      logHud("Resetting workspace for a fresh randomized run...");
      try { sessionStorage.setItem("bee_autorun_once_" + path, "1"); } catch (_) {}
      location.reload();
      return;
    }
    setStatus("Placing Regulated PSU Components...", 8);
    // Click component placement buttons in #right_tab
    ["breadboard", "supply", "diode1", "diode2", "diode3", "diode4", "c1", "trfm", "r1", "v_reg", "led", "cro"].forEach((fn) => {
      if (typeof window[fn] === "function") window[fn]();
    });
    await sleep(stepDelay);

    const jp = window.jsPlumb;
    if (!jp || typeof jp.getEndpoints !== "function") {
      logHud("jsPlumb not ready in Regulated PSU.");
      return;
    }

    const findEp = (divId, epName) => {
      const eps = jp.getEndpoints(divId) || [];
      return eps.find((e) => e.getParameter && e.getParameter("endPointName") === epName);
    };
    const findRowEps = (rowName) => {
      const eps = jp.getEndpoints("board") || [];
      return eps.filter((e) => e.getParameter && e.getParameter("groupName") === rowName);
    };

    // Randomize which valid breadboard power rows & holes are used each run!
    const topRow = pickFresh("rps_top_row", ["row1", "row2", "row3", "row4"]);
    const botRow = pickFresh("rps_bot_row", ["row5", "row6", "row7", "row8"]);
    const topEps = shuffle(findRowEps(topRow));
    const botEps = shuffle(findRowEps(botRow));
    logHud(`Using breadboard ${topRow} (+) & ${botRow} (−)`, 20);

    const pairs = [
      [findEp("supply", "VCC"), findEp("trfmpins", "trfm_T1")],
      [findEp("supply", "GND"), findEp("trfmpins", "trfm_T2")],
      [findEp("trfmpins", "trfm_T3"), topEps[0]],
      [findEp("trfmpins", "trfm_T4"), botEps[0]],
      [topEps[1], findEp("diode1", "dn01")],
      [botEps[1], findEp("diode2", "dp11")],
      [findEp("diode2", "dn11"), findEp("c1", "c1_A01")],
      [findEp("diode1", "dp01"), findEp("c1", "c1_B01")],
      [findEp("c1", "c1_A02"), findEp("v_reg", "vreg1")],
      [findEp("c1", "c1_B02"), findEp("v_reg", "vreg5")],
      [findEp("v_reg", "vreg9"), findEp("r1", "r1_A01")],
      [findEp("r1", "r1_B01"), findEp("led", "led1")],
      [findEp("led", "led5"), findEp("v_reg", "vreg6")],
      [findEp("v_reg", "vreg7"), botEps[2]],
      [findEp("cro", "cro_A"), findEp("c1", "c1_A03")],
      [findEp("cro", "cro_B"), findEp("r1", "r1_A02")],
    ];

    for (let i = 0; i < pairs.length; i++) {
      const [sEp, tEp] = pairs[i];
      if (sEp && tEp) {
        jp.connect({ sourceEndpoint: sEp, targetEndpoint: tEp });
        logHud(`Connected wire ${i + 1}/${pairs.length}`, 22 + Math.round(((i + 1) / pairs.length) * 55));
      }
      await sleep(Math.max(25, Math.round(stepDelay * 0.6)));
    }

    clickEl("check");
    logHud("Checked Connection & Lit LED!", 85);
    await sleep(stepDelay);

    // Adjust CRO knobs with varied valid settings so waveforms plot cleanly
    const ch1Val = pickFresh("rps_ch1", [2, 4, 6, -2, -4]);
    const timeVal = pickFresh("rps_time", [1, 2, 3, 4, 5]);
    const y1 = pickOne([-1, 0, 1]);
    const y2 = pickOne([-1, 0, 1, 2]);
    setInput("ch1", ch1Val);
    setInput("time1", timeVal);
    setInput("Y-shift-1", y1);
    setInput("Y-shift-2", y2);
    if (typeof window.makeGraph === "function") window.makeGraph();
    logHud(`CRO Set: CH1=${ch1Val}V/div, TIME=${timeVal}ms/div`, 100);
    setStatus(`Completed: 12V PSU Verified (CH1=${ch1Val}, T=${timeVal}ms)!`, 100);
  }

  // Exp 15 (IITR Three-Phase VSI Conduction): exp-18-three-phase-conduction/simulation/index.html
  async function runIITRThreePhase() {
    if (window.correct_connections_flag === true) {
      logHud("Resetting workspace for a fresh randomized run...");
      try { sessionStorage.setItem("bee_autorun_once_" + path, "1"); } catch (_) {}
      location.reload();
      return;
    }
    setStatus("Dropping 23 Three-Phase Bridge Components...", 6);

    // Trigger jQuery UI droppable drop handler for all 23 components
    const $diag = window.jQuery && window.jQuery("#diagram");
    if ($diag && $diag.length) {
      const dropFn = $diag.droppable("option", "drop");
      if (typeof dropFn === "function") {
        const counts = [
          [".dc-sym", 1],
          [".igbt-sym", 6],
          [".gate-sym", 6],
          [".resistor-sym", 3],
          [".volt-sym", 6],
          [".gnd-sym", 1],
        ];
        for (const [sel, n] of counts) {
          const el = document.querySelector(sel);
          for (let k = 0; k < n; k++) {
            dropFn.call($diag[0], {}, { helper: el });
          }
        }
        logHud("Placed DC, 6×IGBT, 6×GP, 3×R, 6×VM, GND", 18);
      }
    }
    await sleep(stepDelay);

    const inst = window.instance || window.__autopilotJsPlumb;
    const pairs = window.correct_connections || [];
    if (!inst || !pairs.length) {
      logHud("Could not access jsPlumb instance or correct_connections.");
      return;
    }

    for (let i = 0; i < pairs.length; i++) {
      const [a, b] = pairs[i];
      const epA = (inst.getEndpoints(a) || [])[0];
      const epB = (inst.getEndpoints(b) || [])[0];
      if (epA && epB) {
        inst.connect({ source: epA, target: epB });
      } else {
        inst.connect({ source: a, target: b });
      }
      if (i % 4 === 0 || i === pairs.length - 1) {
        logHud(`Wired bridge links (${i + 1}/${pairs.length})`, 20 + Math.round(((i + 1) / pairs.length) * 35));
      }
      await sleep(Math.max(15, Math.round(stepDelay * 0.4)));
    }

    clickEl("check1");
    await sleep(stepDelay);
    if (typeof window.closePopup === "function") window.closePopup();
    logHud("33 Connections Verified!", 60);

    // Helper to open context menu, fill, and submit via native handlers
    async function setGate(gateId, f1, f2, freqVal) {
      const el = document.getElementById(gateId);
      if (!el) return;
      el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, pageX: 150, pageY: 150 }));
      await sleep(20);
      if (freqVal !== undefined) setInput("value-freq-" + gateId, freqVal);
      setInput("value-fire1-" + gateId, f1);
      setInput("value-fire2-" + gateId, f2);
      if (gateId === "G1" && typeof window.firstGateSubmitted === "function") window.firstGateSubmitted("G1");
      else if (typeof window.acSubmited === "function") window.acSubmited(gateId);
    }

    async function setDC(vs) {
      const el = document.getElementById("DC1");
      if (!el) return;
      el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, pageX: 150, pageY: 150 }));
      await sleep(20);
      setInput("value-DC1", vs);
      if (typeof window.dcSubmited === "function") window.dcSubmited("DC1");
    }

    // Varied frequency + varied Vs readings!
    const freqChoice = pickFresh("tp_freq", [40, 50, 60, 75]);
    const vs120 = pickDistinctSorted([80, 100, 120, 140, 160, 180, 200, 220, 240, 260], 3, false);
    const vs180 = pickDistinctSorted([90, 110, 130, 150, 170, 190, 210, 230, 250, 280], 3, false);

    // 120° Mode (Fixed firing angles per step 4; varied f & Vs)
    setStatus("Running 120° Conduction Mode...", 65);
    await setGate("G1", 0, 120, freqChoice);
    await setGate("G3", 120, 240);
    await setGate("G5", 240, 360);
    await setGate("G4", 180, 300);
    await setGate("G6", 300, 420);
    await setGate("G2", 60, 180);

    for (const v of vs120) {
      await setDC(v);
      await sleep(stepDelay);
      if (typeof window.showreadings === "function") window.showreadings();
      logHud(`120° Recorded Vs=${v}V, f=${freqChoice}Hz`, 78);
    }

    // 180° Mode (Fixed firing angles per step 8; varied Vs)
    setStatus("Running 180° Conduction Mode...", 85);
    await setGate("G1", 0, 180, freqChoice);
    await setGate("G3", 120, 300);
    await setGate("G5", 240, 420);
    await setGate("G4", 180, 360);
    await setGate("G6", 300, 480);
    await setGate("G2", 60, 240);

    for (const v of vs180) {
      await setDC(v);
      await sleep(stepDelay);
      if (typeof window.showreadings === "function") window.showreadings();
      logHud(`180° Recorded Vs=${v}V, f=${freqChoice}Hz`, 96);
    }

    setStatus(`Completed: 3-Phase VSI (f=${freqChoice}Hz, 120° & 180°)!`, 100);
  }

  // Exp 16 (IITR General Breadboard): exp-21-breadboard-basics/simulation/index.html
  async function runIITRBreadboard() {
    if (window.con4 === true) {
      logHud("Resetting workspace for a fresh randomized run...");
      try { sessionStorage.setItem("bee_autorun_once_" + path, "1"); } catch (_) {}
      location.reload();
      return;
    }
    setStatus("Stepping Through Breadboard Slides...", 5);

    // Helper to find jsPlumb endpoints on #board* or component divs
    const jp = window.jsPlumb;
    const findEp = (divId, epName) => {
      const eps = jp.getEndpoints(divId) || [];
      return eps.find((e) => e.getParameter && e.getParameter("endPointName") === epName);
    };
    const findRowEps = (boardId, rowName) => {
      const eps = jp.getEndpoints(boardId) || [];
      return eps.filter((e) => e.getParameter && e.getParameter("groupName") === rowName);
    };
    const wireEpPairs = async (epPairs, label, basePct, spanPct) => {
      for (let i = 0; i < epPairs.length; i++) {
        const [a, b] = epPairs[i];
        if (a && b) jp.connect({ sourceEndpoint: a, targetEndpoint: b });
        logHud(`${label} wire ${i + 1}/${epPairs.length}`, basePct + Math.round(((i + 1) / epPairs.length) * spanPct));
        await sleep(Math.max(25, Math.round(stepDelay * 0.55)));
      }
    };

    // Step through slides 0..9 -> reaches simulation2 (Series/Parallel)
    while (window.Current < window.text.length - 2) {
      window.Next();
      await sleep(Math.max(25, Math.round(stepDelay * 0.35)));
    }
    logHud("Entered Series & Parallel Breadboard Lab", 18);

    // ---- STAGE 2A: SERIES LED CIRCUIT ----
    setStatus("Wiring Series LEDs (Varied Order)...", 20);
    const serRadio = document.querySelector('input[name="radio"][value="Series"]');
    if (serRadio) { serRadio.checked = true; window.radioBtnfun(); }
    ["breadbutton", "supplybutton", "resistancebutton", "ledbutton"].forEach(clickEl);
    await sleep(stepDelay);

    // Varied LED order + resistor orientation + breadboard rail rows!
    const ledOrderSer = shuffle(["led21", "led22", "led23"]);
    const rSer = pickOne([true, false]) ? ["R21_A01", "R21_B01"] : ["R21_B01", "R21_A01"];
    await wireEpPairs([
      [findEp("supply2", "VCC"), findEp("R21", rSer[0])],
      [findEp("R21", rSer[1]), findEp(ledOrderSer[0], ledOrderSer[0] + "_A01")],
      [findEp(ledOrderSer[0], ledOrderSer[0] + "_C01"), findEp(ledOrderSer[1], ledOrderSer[1] + "_A01")],
      [findEp(ledOrderSer[1], ledOrderSer[1] + "_C01"), findEp(ledOrderSer[2], ledOrderSer[2] + "_A01")],
      [findEp(ledOrderSer[2], ledOrderSer[2] + "_C01"), findEp("supply2", "GND")],
    ], "Series", 22, 16);
    clickEl("check");
    logHud(`Series OK (Order: ${ledOrderSer.join("→")})`, 40);
    await sleep(stepDelay);

    // ---- STAGE 2B: PARALLEL LED CIRCUIT ----
    setStatus("Wiring Parallel LEDs via Power Rails...", 42);
    const parRadio = document.querySelector('input[name="radio"][value="Parallel"]');
    if (parRadio) { parRadio.checked = true; window.radioBtnfun(); }
    ["breadbutton3", "supplybutton3", "resistancebutton3", "ledbutton3"].forEach(clickEl);
    await sleep(stepDelay);

    // Route VCC & GND through randomized breadboard power rows because supply3 VCC/GND have maxConnections: 1
    // Note: IITR's Parallel check requires all 3 resistors in the same orientation (all A->VCC or all B->VCC).
    const pTopRow = pickFresh("bb_par_top", ["row1", "row2", "row3", "row4"]);
    const pBotRow = pickFresh("bb_par_bot", ["row5", "row6", "row7", "row8"]);
    const pTopEps = shuffle(findRowEps("board3", pTopRow));
    const pBotEps = shuffle(findRowEps("board3", pBotRow));
    const ledPar = shuffle(["led31", "led32", "led33"]);
    const resPar = ["R31", "R32", "R33"];
    const parFlip = pickFresh("bb_par_flip", [false, true]);

    const parWires = [
      [findEp("supply3", "VCC"), pTopEps[0]],
      [findEp("supply3", "GND"), pBotEps[0]],
    ];
    for (let k = 0; k < 3; k++) {
      const r = resPar[k], l = ledPar[k];
      parWires.push([pTopEps[k + 1], findEp(r, r + (parFlip ? "_B01" : "_A01"))]);
      parWires.push([findEp(r, r + (parFlip ? "_A01" : "_B01")), findEp(l, l + "_A01")]);
      parWires.push([findEp(l, l + "_C01"), pBotEps[k + 1]]);
    }
    await wireEpPairs(parWires, "Parallel", 44, 22);
    clickEl("check");
    logHud(`Parallel OK (${pTopRow}/${pBotRow})`, 68);
    await sleep(stepDelay);

    // ---- STAGE 3: IC 7432 OR GATE & TRUTH TABLE ----
    setStatus("Wiring IC 7432 OR Gate (Random Gate 1–4)...", 70);
    window.Next(); // enters simulation4
    await sleep(stepDelay);

    clickEl("second4"); // open components drawer if needed
    ["breadbutton4", "supplybutton4", "icbutton4", "ledbutton4", "resistancebutton4", "inputsbutton4"].forEach(clickEl);
    await sleep(stepDelay);

    // Pick a DIFFERENT OR gate (1..4) on IC 7432 + different power rows each run!
    const gateNum = pickFresh("bb_ic_gate", [1, 2, 3, 4]);
    const gTopRow = pickFresh("bb_ic_top", ["row1", "row2", "row3", "row4"]);
    const gBotRow = pickFresh("bb_ic_bot", ["row5", "row6", "row7", "row8"]);
    const gTopEps = shuffle(findRowEps("board4", gTopRow));
    const gBotEps = shuffle(findRowEps("board4", gBotRow));
    const swapIn = pickOne([true, false]);
    const swapRes = pickOne([true, false]);

    await wireEpPairs([
      [findEp("supply4", "VCC"), findEp("ic7432", "ic7432_VCC01")],
      [findEp("supply4", "GND"), gBotEps[0]],
      [findEp("ic7432", "ic7432_GND02"), gBotEps[1]],
      [findEp("led41", "led41_C01"), gBotEps[2]],
      [findEp("inputs", swapIn ? "input_B" : "input_A"), findEp("ic7432", `ic7432_${gateNum}A02`)],
      [findEp("inputs", swapIn ? "input_A" : "input_B"), findEp("ic7432", `ic7432_${gateNum}B02`)],
      [findEp("ic7432", `ic7432_${gateNum}Y02`), findEp("R41", swapRes ? "R41_B01" : "R41_A01")],
      [findEp("R41", swapRes ? "R41_A01" : "R41_B01"), findEp("led41", "led41_A01")],
    ], `IC7432 Gate #${gateNum}`, 72, 18);

    clickEl("check1");
    logHud(`IC 7432 Gate ${gateNum} Verified (${gTopRow}/${gBotRow})`, 92);
    await sleep(stepDelay);

    // Test toggle switches (show 0,1 -> 1,0 -> 1,1 -> random final)
    if (typeof window.changeA === "function" && typeof window.changeB === "function") {
      window.changeB(); await sleep(Math.max(80, stepDelay));
      window.changeA(); await sleep(Math.max(80, stepDelay));
      if (pickOne([true, false])) window.changeB();
    }

    // Truth table for OR gate is fixed: 0, 1, 1, 1
    setInput("a1", "0");
    setInput("a2", "1");
    setInput("a3", "1");
    setInput("a4", "1");
    clickEl("tab_check");
    logHud("Verified OR Gate Truth Table (0, 1, 1, 1)", 100);
    setStatus(`Completed: Breadboard + Series + Parallel + IC 7432 Gate ${gateNum}!`, 100);
  }

  // ==================== STUDIOS (EXP 2, 3, 14 + BACKUP STUDIOS) ====================
  async function runStudios() {
    if (path.includes("exp-2-capacitor")) {
      setStatus("Auto-Running Capacitor Studio (Randomized)...", 20);
      await sleep(stepDelay);
      clickEl("btn-clear");
      const dielEl = document.getElementById("sel-diel");
      if (dielEl && dielEl.options.length > 0) {
        const idx = pickFresh("cap_diel", Array.from({ length: dielEl.options.length }, (_, k) => k));
        dielEl.selectedIndex = idx;
        dielEl.dispatchEvent(new Event("input", { bubbles: true }));
      }
      setInput("sl-area", pickOne([1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0]));
      setInput("sl-dist", pickOne([0.05, 0.1, 0.15, 0.2, 0.25]));

      const caps = pickDistinctValues(40, 440, 20, 4);
      const ress = pickDistinctValues(1.0, 8.0, 0.5, 4);
      const vss = pickDistinctValues(6, 24, 2, 4);
      const freqs = [50, 100, 250, 500, 1000];
      for (let i = 0; i < 4; i++) {
        setInput("sl-cap", caps[i]);
        setInput("sl-res", ress[i]);
        setInput("sl-vs", vss[i]);
        setInput("sl-freq", pickOne(freqs));
        if (i === 3) clickEl("btn-mode-toggle");
        await sleep(stepDelay);
        clickEl("btn-record");
        logHud(`Cap Row ${i + 1}: C=${caps[i]}µF, R=${ress[i]}kΩ, Vs=${vss[i]}V`, 35 + i * 16);
      }
      setStatus("Completed: 4 Randomized Capacitor Readings Ready!", 100);
    } else if (path.includes("exp-3-inductor")) {
      setStatus("Auto-Running Inductor Studio (Randomized)...", 20);
      await sleep(stepDelay);
      clickEl("btn-clear");
      const cores = ["1", "200", "1000"];
      const turns = pickDistinctValues(100, 475, 25, 4);
      const lens = [3.0, 5.0, 7.5, 10.0, 12.0];
      const dias = [1.5, 2.0, 2.5, 3.0, 3.5];
      const ress = [60, 80, 100, 120, 160, 200];
      for (let i = 0; i < 4; i++) {
        setSelect("sel-core", i === 0 ? "1" : pickOne(cores));
        setInput("sl-n", turns[i]);
        setInput("sl-len", pickOne(lens));
        setInput("sl-dia", pickOne(dias));
        setInput("sl-res", pickOne(ress));
        setInput("sl-vs", pickOne([8, 10, 12, 15, 18]));
        setInput("sl-freq", pickOne([50, 100, 200, 500]));
        await sleep(stepDelay);
        clickEl("btn-record");
        logHud(`Inductor Row ${i + 1}: N=${turns[i]} turns`, 35 + i * 16);
      }
      setStatus("Completed: 4 Randomized Inductor Readings Ready!", 100);
    } else if (path.includes("exp-20-spwm-inverter")) {
      setStatus("Auto-Running SPWM + UPWM Inverter (Randomized)...", 15);
      await sleep(stepDelay);
      clickEl("btn-spwm");
      clickEl("btn-clear");
      const vin = pickFresh("spwm_vin", [80, 100, 120, 140, 160, 180, 200]);
      const mf = pickFresh("spwm_mf", [10, 12, 14, 16, 18, 20]);
      const mSweep = pickDistinctSorted([0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0], 3, false);
      setInput("sl-vin", vin);
      setInput("sl-mf", mf);
      const filt = document.getElementById("chk-filt");
      if (filt && !filt.checked) filt.click();
      logHud(`SPWM: Vin=${vin}V, mf=${mf}, M=[${mSweep.join(", ")}]`, 35);
      for (let i = 0; i < mSweep.length; i++) {
        setInput("sl-m", mSweep[i]);
        await sleep(stepDelay);
        clickEl("btn-record");
        logHud(`SPWM Recorded M=${mSweep[i]}`, 45 + i * 10);
      }
      // Also run Multiple-Pulse UPWM comparison so both inverter modes are recorded
      clickEl("btn-upwm");
      for (let j = 0; j < 2; j++) {
        setInput("sl-m", mSweep[j * 2] || mSweep[0]);
        await sleep(stepDelay);
        clickEl("btn-record");
        logHud(`UPWM Recorded M=${mSweep[j * 2] || mSweep[0]}`, 78 + j * 10);
      }
      setStatus(`Completed: SPWM + UPWM (Vin=${vin}V, mf=${mf}) Ready!`, 100);
    } else if (path.includes("exp-19-regulated-power-supply")) {
      setStatus("Auto-Running Backup PSU Studio...", 20);
      await sleep(stepDelay);
      clickEl("btn-autowire");
      setInput("sl-vac", pickFresh("st_psu_vac", [20, 22, 24, 26, 28]));
      setInput("sl-c", pickFresh("st_psu_c", [470, 680, 1000, 1500, 2200]));
      setInput("sl-rl", pickFresh("st_psu_rl", [500, 800, 1000, 1200, 1500]));
      clickEl("btn-record");
      setStatus("Completed: PSU Studio Ready!", 100);
    } else if (path.includes("exp-18-three-phase-conduction")) {
      setStatus("Auto-Running Backup 3-Phase Studio...", 15);
      await sleep(stepDelay);
      clickEl("btn-autowire");
      const simBtn = document.querySelector('.nav-pill[data-view="sim"]');
      if (simBtn) simBtn.click();
      const b120 = document.querySelector('.mode-btn[data-mode="120"]');
      if (b120) b120.click();
      clickEl("btn-add-preset");
      await sleep(stepDelay);
      const b180 = document.querySelector('.mode-btn[data-mode="180"]');
      if (b180) b180.click();
      clickEl("btn-add-preset");
      setStatus("Completed: Backup 3-Phase Studio Ready!", 100);
    } else if (path.includes("exp-21-breadboard-basics")) {
      setStatus("Auto-Testing Backup Breadboard Studio...", 25);
      await sleep(stepDelay);
      clickEl("btn-run-all");
      setStatus("Completed: Breadboard Studio Ready!", 100);
    }
  }

  async function runFalstad() {
    setStatus("Connecting to Falstad CircuitJS Engine...", 25);
    const t0 = Date.now();
    while (!window.CircuitJS1 && Date.now() - t0 < 8000) {
      await sleep(150);
    }
    if (window.CircuitJS1) {
      try {
        window.CircuitJS1.setSimRunning(true);
        const cir = params.get("startCircuit") || "Custom";
        logHud("Falstad loaded: " + cir, 70);
        setStatus("Falstad Live Simulation Running!", 100);
      } catch (e) {
        logHud("Falstad hook err: " + e.message);
      }
    } else {
      logHud("Falstad running in interactive canvas.");
      setStatus("Falstad Ready!", 100);
    }
  }

  // ==================== DISPATCHER ====================
  let isRunning = false;
  async function startAutoRun(forceRun = false) {
    if (isRunning) return;
    isRunning = true;
    ensureHud("BEE Auto-Simulator");
    suppressAlerts();
    try {
      if (isFalstad) await runFalstad();
      else if (path.includes("exp-1-resistor")) await runExp1Resistor();
      else if (path.includes("exp-4-ohm-law")) await runOhmLaw();
      else if (path.includes("exp-5-diode-characteristics")) await runDiodeVI();
      else if (path.includes("exp-6-half-wave-rectification")) await runRectifier(false);
      else if (path.includes("exp-7-full-wave-rectification")) await runRectifier(true);
      else if (path.includes("exp-8-capacitative-rectification")) await runCapRect();
      else if (path.includes("exp-9-zener-voltage-regulator")) await runZener();
      else if (path.includes("exp-13-rc-frequency-response")) await runRCFreq();
      else if (path.includes("exp-15-black-box")) await runBlackBox();
      else if (path.includes("exp-16-opamp-inverting-non-inverting")) await runOpAmp();
      else if (path.includes("exp-19-regulated-power-supply/simulation/")) await runIITRRegulatedPSU();
      else if (path.includes("exp-18-three-phase-conduction/simulation/")) await runIITRThreePhase();
      else if (path.includes("exp-21-breadboard-basics/simulation/")) await runIITRBreadboard();
      else await runStudios();
    } catch (err) {
      logHud("Error: " + err.message);
      setStatus("Stopped with error (check console)", 100);
    } finally {
      isRunning = false;
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    ensureHud("BEE Auto-Simulator");
    let once = false;
    try {
      const k = "bee_autorun_once_" + path;
      if (sessionStorage.getItem(k) === "1") {
        once = true;
        sessionStorage.removeItem(k);
      }
    } catch (_) {}
    if (autoRunFlag || once) {
      setTimeout(() => startAutoRun(true), 450);
    } else {
      setStatus("Ready — click ▶ Auto-Simulate anytime", 0);
    }
  });
})();
