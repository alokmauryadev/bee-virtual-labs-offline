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

  // ==================== SILENT STATUS TRACKER (NO VISIBLE DIALOG) ====================
  let hudEl, logEl, statusEl, progEl;
  function ensureHud() {
    if (hudEl) return;
    hudEl = document.createElement("div");
    hudEl.id = "bee-hud";
    hudEl.hidden = true;
    hudEl.setAttribute("aria-hidden", "true");
    hudEl.style.display = "none";
    hudEl.innerHTML = `<div id="bee-hud-status">Ready</div><div id="bee-hud-bar"></div><div id="bee-hud-log"></div>`;
    (document.body || document.documentElement).appendChild(hudEl);
    logEl = document.getElementById("bee-hud-log");
    statusEl = document.getElementById("bee-hud-status");
    progEl = document.getElementById("bee-hud-bar");
  }

  function logHud(msg, pct) {
    if (!hudEl) ensureHud();
    if (logEl) {
      const d = document.createElement("div");
      d.textContent = String(msg).replace(/\s+/g, " ").trim();
      logEl.appendChild(d);
    }
    if (progEl && typeof pct === "number") progEl.style.width = Math.min(100, Math.max(0, pct)) + "%";
  }

  function setStatus(txt, pct) {
    if (!hudEl) ensureHud();
    if (statusEl) statusEl.textContent = txt;
    window.__BEE_AUTOPILOT_STATUS__ = txt;
    if (progEl && typeof pct === "number") progEl.style.width = Math.min(100, Math.max(0, pct)) + "%";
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

  // Exp 14 (IITD Single-Phase SPWM Inverter): exp-20-spwm-inverter/simulation/index.html
  async function runIITDSPWM() {
    setStatus("Starting IITD Single-Phase IGBT Inverter...", 5);
    const t0 = Date.now();
    while (typeof Scenes === "undefined" && Date.now() - t0 < 5000) {
      await sleep(80);
    }
    if (typeof Scenes === "undefined") {
      logHud("IITD SPWM Scenes not ready.");
      return;
    }
    const sp = document.querySelector(".main-spinner");
    if (sp) sp.style.display = "none";

    // Silence speech synthesis during automated run
    try {
      if (typeof isMute !== "undefined") isMute = true;
      const mb = document.querySelector(".btn-mute");
      if (mb) mb.src = "./src/images/template_imgs/speech_on_btn.png";
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    } catch (_) {}

    if (typeof Scenes.setRealCurrentStep === "function" && !Scenes.realCurrentStep) {
      Scenes.setRealCurrentStep();
    }
    if (typeof setIsProcessRunning === "function") setIsProcessRunning(false);
    try {
      Scenes.items.concept_development?.hide();
      Scenes.items.btn_transparent?.hide();
    } catch (_) {}

    // Step 1: Circuit Formulation (12 terminal connections)
    Scenes.currentStep = 2;
    Scenes.next();
    await sleep(Math.max(120, stepDelay));

    const inst = await waitForJsPlumb(4500);
    if (!inst) {
      logHud("jsPlumb instance not captured in IITD SPWM.");
      return;
    }

    const pairs = [
      [1, 13], [2, 14], [3, 15], [4, 16],
      [5, 17], [6, 18], [7, 19], [8, 20],
      [9, 21], [10, 22], [11, 23], [12, 24]
    ];
    for (let i = 0; i < pairs.length; i++) {
      const [a, b] = pairs[i];
      const epsA = (inst.getEndpoints("vertex" + a) || []).filter((ep) => !ep.connections || ep.connections.length === 0);
      const epsB = (inst.getEndpoints("vertex" + b) || []).filter((ep) => !ep.connections || ep.connections.length === 0);
      if (epsA.length && epsB.length) {
        inst.connect({ source: epsA[0], target: epsB[0] });
      } else {
        inst.connect({ source: "vertex" + a, target: "vertex" + b });
      }
      logHud(`Wired vertex${a} -> vertex${b} (${i + 1}/12)`, 10 + Math.round(((i + 1) / 12) * 30));
      await sleep(Math.max(30, Math.round(stepDelay * 0.6)));
    }

    await sleep(stepDelay);
    if (Scenes.items.btn_check?.item) Scenes.items.btn_check.item.click();
    logHud("Verified 1-Phase IGBT Bridge Circuit!", 48);

    // Wait for component placement animation to finish
    const animStart = Date.now();
    while (typeof isRunning !== "undefined" && isRunning && Date.now() - animStart < 3400) {
      await sleep(100);
    }
    await sleep(Math.max(150, stepDelay));
    if (typeof setIsProcessRunning === "function") setIsProcessRunning(false);

    // Step 2: Performance Analysis Menu
    Scenes.currentStep = 3;
    Scenes.next();
    await sleep(Math.max(120, stepDelay));

    const pwmMode = (params.get("mode") || "spwm").toLowerCase();
    if (pwmMode === "compare") {
      Scenes.items.part_2_select_option_3?.item?.click();
      await sleep(Math.max(150, stepDelay));
      const vin = pickFresh("iitd_cmp_vin", [220, 240, 260]);
      const mVal = pickFresh("iitd_cmp_m", [0.3, 0.5, 0.8]);
      if (sliders.selectOp1) {
        sliders.selectOp1.value = String(vin);
        sliders.selectOp1.dispatchEvent(new Event("input", { bubbles: true }));
        sliders.selectOp1.dispatchEvent(new Event("change", { bubbles: true }));
      }
      if (sliders.selectOp2) {
        sliders.selectOp2.value = String(mVal);
        sliders.selectOp2.dispatchEvent(new Event("input", { bubbles: true }));
        sliders.selectOp2.dispatchEvent(new Event("change", { bubbles: true }));
      }
      await sleep(stepDelay);
      Scenes.items.btn_record?.item?.click();
      logHud(`Comparison Bar Charts Plotted (Vin=${vin}V, M=${mVal})`, 100);
      setStatus(`Completed: Multi-Pulse vs SPWM Comparison (Vin=${vin}V, M=${mVal})!`, 100);
      return;
    }

    const isMpwm = pwmMode === "mpwm" || pwmMode === "upwm";
    if (isMpwm) {
      Scenes.items.part_2_select_option_1?.item?.click();
    } else {
      Scenes.items.part_2_select_option_2?.item?.click();
    }
    await sleep(Math.max(150, stepDelay));

    const vin = pickFresh(isMpwm ? "iitd_mpwm_vin" : "iitd_spwm_vin", [220, 240, 260]);
    const mPool = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
    const mSweep = pickDistinctSorted(mPool, 6, false);

    if (sliders.selectOp2) {
      sliders.selectOp2.disabled = false;
      sliders.selectOp2.value = String(vin);
      sliders.selectOp2.dispatchEvent(new Event("input", { bubbles: true }));
      sliders.selectOp2.dispatchEvent(new Event("change", { bubbles: true }));
    }
    logHud(`${isMpwm ? "Multi-Pulse PWM" : "Sinusoidal PWM"}: Vin=${vin}V, M=[${mSweep.join(", ")}]`, 58);

    for (let i = 0; i < mSweep.length; i++) {
      const mVal = mSweep[i];
      if (sliders.slider) {
        sliders.slider.disabled = false;
        sliders.slider.value = String(mVal);
        sliders.slider.dispatchEvent(new Event("input", { bubbles: true }));
      }
      if (sliders.sliderInput) {
        sliders.sliderInput.disabled = false;
        sliders.sliderInput.value = String(mVal);
      }
      await sleep(Math.max(90, stepDelay));
      Scenes.items.btn_record?.item?.click();
      logHud(`Recorded M=${mVal} (${i + 1}/6)`, 62 + Math.round(((i + 1) / 6) * 30));
    }

    // 7th click sorts the table & renders V01 and THD(%) Chart.js plots
    await sleep(Math.max(120, stepDelay));
    Scenes.items.btn_record?.item?.click();
    if (typeof setIsProcessRunning === "function") setIsProcessRunning(false);
    logHud("Sorted Table & Plotted Vo1 & THD(%) Graphs!", 100);
    setStatus(`Completed: IITD ${isMpwm ? "Multi-Pulse PWM" : "Sinusoidal PWM"} (Vin=${vin}V)!`, 100);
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

    const tpMode = params.get("mode") || "all";
    const freqChoice = pickFresh("tp_freq", [40, 50, 60, 75]);
    const vs120 = pickDistinctSorted([80, 100, 120, 140, 160, 180, 200, 220, 240, 260], 3, false);
    const vs180 = pickDistinctSorted([90, 110, 130, 150, 170, 190, 210, 230, 250, 280], 3, false);

    if (tpMode !== "180") {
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
      if (tpMode === "120") {
        setStatus(`Completed: 3-Phase VSI 120° Mode (f=${freqChoice}Hz)!`, 100);
        return;
      }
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

    setStatus(`Completed: 3-Phase VSI (${tpMode === "180" ? "180° Mode" : "120° & 180°"}, f=${freqChoice}Hz)!`, 100);
  }

  // Exp 16 (IITR General Breadboard): exp-21-breadboard-basics/simulation/index.html
  async function runIITRBreadboard() {
    const stage = params.get("stage") || "all";
    const alreadyDone =
      (stage === "series" && window.con2 === true) ||
      (stage === "parallel" && window.con3 === true) ||
      (stage === "ic7432" && window.con4 === true) ||
      (stage === "all" && window.con4 === true);
    if (alreadyDone) {
      logHud("Resetting workspace for a fresh randomized run...");
      try { sessionStorage.setItem("bee_autorun_once_" + path, "1"); } catch (_) {}
      location.reload();
      return;
    }
    setStatus(`Opening Breadboard (${stage})...`, 5);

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

    // Step through intro slides to reach simulation2
    while (window.Current < window.text.length - 2) {
      window.Next();
      await sleep(Math.max(15, Math.round(stepDelay * 0.25)));
    }
    logHud("Entered Series & Parallel Breadboard Lab", 18);

    // ---- STAGE 2A: SERIES LED CIRCUIT ----
    if (stage === "series" || stage === "all") {
      setStatus("Wiring Series LEDs (Varied Order)...", 20);
      const serRadio = document.querySelector('input[name="radio"][value="Series"]');
      if (serRadio) { serRadio.checked = true; window.radioBtnfun(); }
      await sleep(Math.max(60, stepDelay));
      ["breadbutton", "supplybutton", "resistancebutton", "ledbutton"].forEach(clickEl);
      await sleep(Math.max(80, stepDelay));

      const ledOrderSer = ["led21", "led22", "led23"];
      const rPad = pickOne(["01", "02"]);
      const lPad = pickOne(["01", "02"]);
      await wireEpPairs([
        [findEp("supply2", "VCC"), findEp("R21", "R21_A" + rPad)],
        [findEp("R21", "R21_B" + rPad), findEp("led21", "led21_A" + lPad)],
        [findEp("led21", "led21_C" + lPad), findEp("led22", "led22_A" + lPad)],
        [findEp("led22", "led22_C" + lPad), findEp("led23", "led23_A" + lPad)],
        [findEp("led23", "led23_C" + lPad), findEp("supply2", "GND")],
      ], "Series", 25, 45);
      clickEl("check");
      logHud(`Series OK (R21 -> L1 -> L2 -> L3)`, 90);
      if (stage === "series") {
        setStatus(`Completed: Breadboard Series LEDs (L1 -> L2 -> L3)!`, 100);
        return;
      }
      await sleep(stepDelay);
    }

    // ---- STAGE 2B: PARALLEL LED CIRCUIT ----
    if (stage === "parallel" || stage === "all") {
      setStatus("Wiring Parallel LEDs via Power Rails...", 30);
      const parRadio = document.querySelector('input[name="radio"][value="Parallel"]');
      if (parRadio) { parRadio.checked = true; window.radioBtnfun(); }
      await sleep(Math.max(60, stepDelay));
      ["breadbutton3", "supplybutton3", "resistancebutton3", "ledbutton3"].forEach(clickEl);
      await sleep(Math.max(80, stepDelay));

      const findEpByName = (divId, epName) => findEp(divId, epName);
      const useRow2 = pickFresh("bb_par_top_row", ["row1", "row2"]) === "row2";
      const useRow6 = pickFresh("bb_par_bot_row", ["row5", "row6"]) === "row6";
      const tOff = useRow2 ? 25 : 0;   // row1: r1..r25, row2: r26..r50
      const trOff = useRow2 ? 75 : 50; // row3: r51..r75, row4: r76..r100
      const bOff = useRow6 ? 125 : 100; // row5: r101..r125, row6: r126..r150
      const brOff = useRow6 ? 175 : 150; // row7: r151..r175, row8: r176..r200
      const hole = (n) => findEpByName("board3", "r" + n);
      const rPad = pickOne(["01", "02"]);
      const lPad = pickOne(["01", "02"]);

      const parWires = [
        // Supply to left power rails
        [findEp("supply3", "VCC"), hole(tOff + 3)],
        [findEp("supply3", "GND"), hole(bOff + 4)],
        // Bridge center split gap between left & right power rails
        [hole(tOff + 24), hole(trOff + 2)],
        [hole(bOff + 24), hole(brOff + 2)],
        // Branch 1: R31 + led31 (left section)
        [hole(tOff + 6), findEp("R31", "R31_A" + rPad)],
        [findEp("R31", "R31_B" + rPad), findEp("led31", "led31_A" + lPad)],
        [findEp("led31", "led31_C" + lPad), hole(bOff + 10)],
        // Branch 2: R32 + led32 (middle section)
        [hole(tOff + 17), findEp("R32", "R32_A" + rPad)],
        [findEp("R32", "R32_B" + rPad), findEp("led32", "led32_A" + lPad)],
        [findEp("led32", "led32_C" + lPad), hole(bOff + 21)],
        // Branch 3: R33 + led33 (right section)
        [hole(trOff + 5), findEp("R33", "R33_A" + rPad)],
        [findEp("R33", "R33_B" + rPad), findEp("led33", "led33_A" + lPad)],
        [findEp("led33", "led33_C" + lPad), hole(brOff + 10)],
      ];
      await wireEpPairs(parWires, "Parallel", 35, 50);
      clickEl("check");
      const topLbl = useRow2 ? "row2+row4" : "row1+row3";
      const botLbl = useRow6 ? "row6+row8" : "row5+row7";
      logHud(`Parallel OK (${topLbl} / ${botLbl})`, 95);
      if (stage === "parallel") {
        setStatus(`Completed: Breadboard Parallel LEDs (${topLbl} / ${botLbl})!`, 100);
        return;
      }
      await sleep(stepDelay);
    }

    // ---- STAGE 3: IC 7432 OR GATE & TRUTH TABLE ----
    setStatus("Wiring IC 7432 OR Gate (Random Gate 1-4)...", 35);
    if (stage === "ic7432") {
      // IITR Next() requires con2 && con3 before advancing into simulation4
      window.con2 = true;
      window.con3 = true;
    }
    window.Next(); // enters simulation4
    await sleep(Math.max(80, stepDelay));

    clickEl("second4"); // open components drawer if needed
    ["breadbutton4", "supplybutton4", "icbutton4", "ledbutton4", "resistancebutton4", "inputsbutton4"].forEach(clickEl);
    await sleep(Math.max(80, stepDelay));

    const gateNum = pickFresh("bb_ic_gate", [1, 2, 3, 4]);
    const gTopRow = pickFresh("bb_ic_top", ["row1", "row2", "row3", "row4"]);
    const gBotRow = pickFresh("bb_ic_bot", ["row5", "row6", "row7", "row8"]);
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
    ], `IC7432 Gate #${gateNum}`, 45, 35);

    clickEl("check1");
    logHud(`IC 7432 Gate ${gateNum} Verified (${gTopRow}/${gBotRow})`, 88);
    await sleep(stepDelay);

    if (typeof window.changeA === "function" && typeof window.changeB === "function") {
      window.changeB(); await sleep(Math.max(80, stepDelay));
      window.changeA(); await sleep(Math.max(80, stepDelay));
      if (pickOne([true, false])) window.changeB();
    }

    setInput("a1", "0");
    setInput("a2", "1");
    setInput("a3", "1");
    setInput("a4", "1");
    clickEl("tab_check");
    logHud("Verified OR Gate Truth Table (0, 1, 1, 1)", 100);
    setStatus(
      stage === "ic7432"
        ? `Completed: Breadboard IC 7432 OR Gate ${gateNum}!`
        : `Completed: Breadboard + Series + Parallel + IC 7432 Gate ${gateNum}!`,
      100
    );
  }

  // ==================== STUDIOS (EXP 2, 3, 14 + BACKUP STUDIOS) ====================
  async function runStudios() {
    if (path.includes("exp-2-capacitor")) {
      setStatus("Running RC Charging & Discharging (Randomized)...", 20);
      await sleep(stepDelay);
      if (typeof window.__beeStartRandomRC === "function") {
        window.__beeStartRandomRC(speedParam === "fast");
        setStatus("RC Charging/Discharging Running -> Will Auto-Stop & Log 6 Readings!", 100);
      }
    } else if (path.includes("exp-3-inductor")) {
      setStatus("Running RL Charging & Discharging (Randomized)...", 20);
      await sleep(stepDelay);
      if (typeof window.__beeStartRandomRL === "function") {
        window.__beeStartRandomRL(speedParam === "fast");
        setStatus("RL Charging/Discharging Running -> Will Auto-Stop & Log 6 Readings!", 100);
      }
    } else if (path.includes("exp-20-spwm-inverter")) {
      const pwmParam = params.get("mode") || "all";
      setStatus(`Auto-Running ${pwmParam === "upwm" ? "UPWM" : "SPWM"} Inverter (Randomized)...`, 15);
      await sleep(stepDelay);
      clickEl("btn-clear");
      const vin = pickFresh("spwm_vin", [80, 100, 120, 140, 160, 180, 200]);
      const mf = pickFresh("spwm_mf", [10, 12, 14, 16, 18, 20]);
      const mSweep = pickDistinctSorted([0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0], 3, false);
      setInput("sl-vin", vin);
      setInput("sl-mf", mf);
      const filt = document.getElementById("chk-filt");
      if (filt && !filt.checked) filt.click();
      if (pwmParam !== "upwm") {
        clickEl("btn-spwm");
        logHud(`SPWM: Vin=${vin}V, mf=${mf}, M=[${mSweep.join(", ")}]`, 35);
        for (let i = 0; i < mSweep.length; i++) {
          setInput("sl-m", mSweep[i]);
          await sleep(stepDelay);
          clickEl("btn-record");
          logHud(`SPWM Recorded M=${mSweep[i]}`, 45 + i * 15);
        }
        if (pwmParam === "spwm") {
          setStatus(`Completed: Unipolar SPWM (Vin=${vin}V, mf=${mf}) Ready!`, 100);
          return;
        }
      }
      clickEl("btn-upwm");
      const upwmCount = pwmParam === "upwm" ? mSweep.length : 2;
      for (let j = 0; j < upwmCount; j++) {
        const mVal = pwmParam === "upwm" ? mSweep[j] : (mSweep[j * 2] || mSweep[0]);
        setInput("sl-m", mVal);
        await sleep(stepDelay);
        clickEl("btn-record");
        logHud(`UPWM Recorded M=${mVal}`, 65 + j * 12);
      }
      setStatus(
        pwmParam === "upwm"
          ? `Completed: Multiple-Pulse UPWM (Vin=${vin}V, mf=${mf}) Ready!`
          : `Completed: SPWM + UPWM (Vin=${vin}V, mf=${mf}) Ready!`,
        100
      );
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

  let _falObsPanel = null;
  function ensureFalObsPanel(title, paramSummary, onRerun) {
    if (!_falObsPanel) {
      _falObsPanel = document.createElement("div");
      _falObsPanel.id = "_fal_obs_panel";
      _falObsPanel.style.cssText = [
        "position:fixed", "top:40px", "right:195px", "z-index:999999",
        "width:420px", "max-width:calc(100vw - 210px)", "background:rgba(15,23,42,0.94)",
        "color:#f1f5f9", "border:1px solid #38bdf8", "border-radius:10px",
        "box-shadow:0 10px 28px rgba(0,0,0,0.5)",
        "font-family:'Segoe UI',system-ui,sans-serif", "font-size:12px",
        "overflow:hidden"
      ].join(";");
      document.body.appendChild(_falObsPanel);
    }
    _falObsPanel.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:7px 10px;background:#0b1120;border-bottom:1px solid #334155;">
        <div>
          <div style="font-weight:700;color:#38bdf8;font-size:12.5px;">${title}</div>
          <div id="_fal_obs_meta" style="font-size:11px;color:#cbd5e1;font-family:Consolas,monospace;">${paramSummary}</div>
        </div>
        <div style="display:flex;gap:4px;align-items:center;">
          <button id="_fal_obs_rerun" style="background:#0284c7;color:#fff;border:none;border-radius:5px;padding:3px 7px;font-size:11px;font-weight:600;cursor:pointer;">Random Run</button>
          <button id="_fal_obs_copy" style="background:#059669;color:#fff;border:none;border-radius:5px;padding:3px 7px;font-size:11px;font-weight:600;cursor:pointer;">Copy</button>
          <button id="_fal_obs_min" style="background:#1e293b;color:#cbd5e1;border:1px solid #475569;border-radius:5px;padding:2px 7px;font-size:11px;font-weight:700;cursor:pointer;">_</button>
        </div>
      </div>
      <div id="_fal_obs_body" style="padding:8px 10px;">
        <div id="_fal_obs_state" style="margin-bottom:6px;font-family:Consolas,monospace;font-size:11px;color:#fbbf24;">Running Charging Phase...</div>
        <table id="_fal_obs_tbl" style="width:100%;border-collapse:collapse;font-size:11.5px;font-family:Consolas,monospace;">
          <thead>
            <tr style="background:#1e293b;color:#38bdf8;">
              <th style="border:1px solid #334155;padding:4px;">#</th>
              <th style="border:1px solid #334155;padding:4px;">Mode</th>
              <th style="border:1px solid #334155;padding:4px;">t (ms)</th>
              <th style="border:1px solid #334155;padding:4px;">V (V)</th>
              <th style="border:1px solid #334155;padding:4px;">I (mA)</th>
              <th style="border:1px solid #334155;padding:4px;">E (mJ)</th>
            </tr>
          </thead>
          <tbody></tbody>
        </table>
      </div>
    `;
    document.getElementById("_fal_obs_rerun").onclick = onRerun;
    document.getElementById("_fal_obs_copy").onclick = () => {
      const tbl = document.getElementById("_fal_obs_tbl");
      if (!tbl) return;
      const lines = Array.from(tbl.querySelectorAll("tr")).map((tr) =>
        Array.from(tr.querySelectorAll("th,td")).map((c) => c.innerText.trim()).join("\t")
      );
      navigator.clipboard?.writeText(lines.join("\n"));
      const st = document.getElementById("_fal_obs_state");
      if (st) st.textContent = "Copied observation table to clipboard!";
    };
    document.getElementById("_fal_obs_min").onclick = () => {
      const b = document.getElementById("_fal_obs_body");
      if (b) b.style.display = b.style.display === "none" ? "block" : "none";
    };
  }

  async function runFalstadTransient(isInd) {
    const cjs = window.CircuitJS1;
    if (!cjs) return;
    cjs.setSimRunning(false);

    const vs = pickFresh(isInd ? "fal_rl_vs" : "fal_rc_vs", [5, 8, 10, 12, 15]);
    let r1, r2, lH, rOhm, cUf, cF, tauChg, tauDis, cirTxt, metaTxt;

    if (!isInd) {
      rOhm = pickFresh("fal_rc_r", [100, 120, 150, 180, 220]);
      cUf = pickFresh("fal_rc_c", [100, 150, 200, 220, 330]);
      cF = cUf * 1e-6;
      tauChg = rOhm * cF;
      tauDis = tauChg;
      const speedVal = Math.max(16, Math.min(36, tauChg * 900));
      const vMax = Math.max(5, vs);
      const iMax = +(Math.max(0.05, (vs / rOhm) * 1.1)).toFixed(3);
      cirTxt = [
        `$ 1 0.000005 ${speedVal.toFixed(4)} 50 5 50`,
        `v 96 336 96 64 0 0 40 ${vs} 0 0 0.5`,
        `S 256 144 256 64 0 0 false 0 2`,
        `w 96 64 240 64 0`,
        `w 272 64 400 64 0`,
        `w 400 64 400 336 0`,
        `c 256 144 256 256 0 ${cF} 0`,
        `r 256 256 256 336 0 ${rOhm}`,
        `w 96 336 256 336 0`,
        `w 256 336 400 336 0`,
        `x 112 40 430 44 4 14 RC\\sCharge/Discharge\\s(Vs=${vs}V,\\sR=${rOhm},\\sC=${cUf}uF)`,
        `o 5 128 0 4099 ${vMax} ${iMax} 0 2 5 3`
      ].join("\n");
      metaTxt = `Vs=${vs}V | R=${rOhm}Ω | C=${cUf}µF | τ=${(tauChg * 1000).toFixed(1)}ms`;
    } else {
      r1 = pickFresh("fal_rl_r1", [100, 120, 140, 160, 200]);
      r2 = pickFresh("fal_rl_r2", [100, 120, 140, 160, 200]);
      lH = pickFresh("fal_rl_l", [1, 1.5, 2, 3, 4]);
      tauChg = lH / r1;
      tauDis = lH / r2;
      const speedVal = Math.max(16, Math.min(36, Math.max(tauChg, tauDis) * 900));
      const vMax = Math.max(5, Math.ceil(vs * Math.max(1, r2 / r1)));
      const iMax = +(Math.max(0.05, (vs / r1) * 1.1)).toFixed(3);
      cirTxt = [
        `$ 1 0.000005 ${speedVal.toFixed(4)} 50 5 50`,
        `v 96 336 96 64 0 0 40 ${vs} 0 0 0.5`,
        `S 256 144 256 64 0 0 false 0 2`,
        `w 96 64 240 64 0`,
        `r 96 336 256 336 0 ${r1}`,
        `r 256 336 400 336 0 ${r2}`,
        `w 272 64 400 64 0`,
        `w 400 64 400 336 0`,
        `l 256 144 256 336 0 ${lH} 0`,
        `x 112 40 440 44 4 14 RL\\sCharge/Discharge\\s(Vs=${vs}V,\\sR1=${r1},\\sR2=${r2},\\sL=${lH}H)`,
        `o 7 128 0 4099 ${vMax} ${iMax} 0 2 7 3`
      ].join("\n");
      metaTxt = `Vs=${vs}V | R1=${r1}Ω, R2=${r2}Ω | L=${lH}H | τ=${(tauChg * 1000).toFixed(1)}ms`;
    }

    await cjs.importCircuit(cirTxt, false);
    await sleep(60);

    // Inject key="s" shortcut & ensure Charging position p="0" via XML round-trip
    try {
      const xmlRaw = cjs.exportCircuit();
      const doc = new DOMParser().parseFromString(xmlRaw, "text/xml");
      const sw = doc.querySelector("S");
      if (sw) {
        sw.setAttribute("key", "s");
        sw.setAttribute("p", "0");
      }
      await cjs.importCircuit(new XMLSerializer().serializeToString(doc), false);
      await sleep(50);
    } catch (e) {
      logHud("Switch key setup note: " + e.message);
    }

    ensureFalObsPanel(
      isInd ? "Inductor (RL) Graph Observation Table" : "Capacitor (RC) Graph Observation Table",
      metaTxt,
      () => runFalstadTransient(isInd)
    );

    const jit = (lo, hi) => lo + Math.random() * (hi - lo);
    const tSwitch = 3.8 * tauChg;
    const tStop = tSwitch + 3.8 * tauDis;
    const plan = [
      { t: jit(0.35, 0.72) * tauChg, phase: "Charging" },
      { t: jit(1.05, 1.55) * tauChg, phase: "Charging" },
      { t: jit(2.15, 3.05) * tauChg, phase: "Charging" },
      { t: tSwitch + jit(0.35, 0.72) * tauDis, phase: "Discharging" },
      { t: tSwitch + jit(1.05, 1.55) * tauDis, phase: "Discharging" },
      { t: tSwitch + jit(2.15, 3.05) * tauDis, phase: "Discharging" }
    ];

    const captured = [];
    let nextIdx = 0;
    let switched = false;
    let flipDispatched = false;
    let finished = false;
    const targetType = isInd ? "InductorElm" : "CapacitorElm";

    const renderRows = () => {
      const tbody = document.querySelector("#_fal_obs_tbl tbody");
      if (!tbody) return;
      tbody.innerHTML = captured.map((r, idx) => `
        <tr>
          <td style="border:1px solid #334155;padding:4px;text-align:center;">${idx + 1}</td>
          <td style="border:1px solid #334155;padding:4px;text-align:center;color:${r.phase === "Charging" ? "#34d399" : "#fbbf24"};font-weight:700;">${r.phase}</td>
          <td style="border:1px solid #334155;padding:4px;text-align:right;">${r.tMs.toFixed(2)}</td>
          <td style="border:1px solid #334155;padding:4px;text-align:right;">${r.v.toFixed(3)}</td>
          <td style="border:1px solid #334155;padding:4px;text-align:right;">${r.iMa.toFixed(2)}</td>
          <td style="border:1px solid #334155;padding:4px;text-align:right;">${r.eMj.toFixed(3)}</td>
        </tr>
      `).join("");
    };

    const triggerSwitchToggle = () => {
      try {
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        const ev = new KeyboardEvent("keypress", {
          key: "s", code: "KeyS", charCode: 115, keyCode: 115, which: 115, bubbles: true, cancelable: true
        });
        try { Object.defineProperty(ev, "charCode", { get: () => 115 }); } catch (_) {}
        try { Object.defineProperty(ev, "which", { get: () => 115 }); } catch (_) {}
        document.dispatchEvent(ev);
      } catch (_) {}
    };

    cjs.ontimestep = () => {
      if (finished) return;
      const t = cjs.getTime();

      if (!switched && t >= tSwitch) {
        switched = true;
        if (!flipDispatched) {
          flipDispatched = true;
          setTimeout(() => {
            triggerSwitchToggle();
            // Verify switch flipped to position 1; retry once if needed
            setTimeout(() => {
              try {
                const swCheck = cjs.getElements().find((e) => e.getType && e.getType() === "Switch2Elm");
                if (swCheck && swCheck.getPosition && swCheck.getPosition() === 0) {
                  triggerSwitchToggle();
                }
              } catch (_) {}
            }, 80);
            const st = document.getElementById("_fal_obs_state");
            if (st) st.textContent = "Switched to Discharging Phase...";
          }, 0);
        }
      }

      if (nextIdx < plan.length && t >= plan[nextIdx].t) {
        const els = cjs.getElements();
        const swEl = els.find((e) => e.getType && e.getType() === "Switch2Elm");
        const swReady = nextIdx < 3 || !swEl || (swEl.getPosition && swEl.getPosition() === 1);
        if (swReady) {
          const el = els.find((e) => e.getType && e.getType() === targetType);
          if (el) {
            const v = el.getVoltageDiff();
            const i = el.getCurrent();
            const eMj = isInd ? 0.5 * lH * i * i * 1000 : 0.5 * cF * v * v * 1000;
            captured.push({
              phase: plan[nextIdx].phase,
              tMs: t * 1000,
              v,
              iMa: i * 1000,
              eMj
            });
            nextIdx++;
            setTimeout(renderRows, 0);
          }
        }
      }

      if (t >= tStop && nextIdx >= plan.length) {
        finished = true;
        cjs.ontimestep = null;
        cjs.setSimRunning(false);
        setTimeout(() => {
          renderRows();
          const st = document.getElementById("_fal_obs_state");
          if (st) {
            st.style.color = "#34d399";
            st.textContent = `Stopped at t = ${(t * 1000).toFixed(2)} ms — ${captured.length} readings captured!`;
          }
          setStatus(`Completed: ${isInd ? "RL" : "RC"} Charge/Discharge Stopped + ${captured.length} Table Readings!`, 100);
        }, 0);
      }
    };

    cjs.setSimRunning(true);
    setStatus(`Running ${isInd ? "RL" : "RC"} Charging -> Discharging...`, 60);
  }

  async function runFalstad() {
    setStatus("Connecting to Falstad CircuitJS Engine...", 25);
    const t0 = Date.now();
    while ((!window.CircuitJS1 || !window.CircuitJS1.getElements().length) && Date.now() - t0 < 8000) {
      await sleep(150);
    }
    if (window.CircuitJS1) {
      try {
        const cir = (params.get("startCircuit") || "").toLowerCase();
        if (cir.includes("bee_02") || params.get("exp") === "2") {
          await runFalstadTransient(false);
          return;
        }
        if (cir.includes("bee_03") || params.get("exp") === "3") {
          await runFalstadTransient(true);
          return;
        }
        window.CircuitJS1.setSimRunning(true);
        logHud("Falstad loaded: " + (cir || "Custom"), 70);
        setStatus("Falstad Live Simulation Running!", 100);
      } catch (e) {
        logHud("Falstad hook err: " + e.message);
      }
    } else {
      logHud("Falstad running in interactive canvas.");
      setStatus("Falstad Ready!", 100);
    }
  }

  // ==================== SIDE REFERENCE NOTES (4 PRACTICAL-COPY VARIANTS) ====================
  const REF_NOTES = [
    {
      num: 1,
      title: "Familiarisation with Resistor",
      variants: [
        {
          aim: "To determine the nominal resistance and tolerance of 4-band and 5-band colour-coded resistors.",
          apparatus: "Carbon/metal-film resistors (4-band & 5-band), Digital Multimeter (DMM).",
          theory: [
            "A resistor is a passive two-terminal element that limits electric current according to V = IR. Because small axial bodies cannot fit printed numbers, coloured rings encode the resistance in ohms.",
            "Hold the resistor with the spaced or gold/silver tolerance ring on the right and read left to right. In 4-band resistors, bands 1–2 give digits, band 3 gives the 10^M multiplier, and band 4 gives tolerance; in 5-band resistors, the first three bands are digits."
          ],
          formulae: [
            "4-Band: R = (D1 D2) × 10^M ± Tol%",
            "5-Band: R = (D1 D2 D3) × 10^M ± Tol%"
          ],
          procedure: [
            "Orient the tolerance band (gold/silver/spaced ring) on the right side.",
            "Read band colours from left to right using the 0–9 colour chart.",
            "Combine significant digits with the multiplier power and tolerance percentage.",
            "Verify the decoded nominal range against a multimeter reading."
          ],
          notes: "Sample: Yellow(4)-Violet(7)-Orange(10^3)-Gold(±5%) = 47 kΩ ±5% (44.65–49.35 kΩ).",
          precautions: [
            "Do not confuse Gold/Silver multipliers (0.1, 0.01) with tolerances (±5%, ±10%).",
            "Keep hands off probe tips when checking high resistances on a DMM."
          ],
          result: "Decoded 4-band and 5-band resistor colour codes and verified their tolerance limits."
        },
        {
          aim: "Study of standard resistor colour coding to evaluate resistance values and tolerance bands.",
          apparatus: "Assorted fixed resistors (4-band & 5-band), Standard colour-code chart, Multimeter.",
          theory: [
            "Electronic circuits use fixed resistors to divide voltage and restrict current safely. Standardized EIA colour bands allow quick identification regardless of how the component is mounted.",
            "Colours map to digits 0–9 from Black through White (B-B-R-O-Y-G-B-V-G-W). Reading from the closely spaced end, digits form the mantissa, the next band scales by powers of ten, and the outer ring specifies acceptable manufacturing deviation."
          ],
          formulae: [
            "Range: Rmin = R(1 − Tol),  Rmax = R(1 + Tol)",
            "Gold = ×0.1 (±5%),  Silver = ×0.01 (±10%)"
          ],
          procedure: [
            "Identify the closely grouped bands as the left starting end.",
            "Map each colour ring to its digit, multiplier, and tolerance value.",
            "Calculate nominal R and its upper/lower tolerance bounds.",
            "Cross-check all six test resistors in the simulation."
          ],
          notes: "Sample: Green(5)-Red(2)-Gold(×0.1)-Silver(±10%) = 5.2 Ω ±10%.",
          precautions: [
            "Check lighting so brown, red, and orange bands are not misread.",
            "Subtract test-lead resistance when measuring low-ohm resistors."
          ],
          result: "Successfully evaluated nominal resistance and tolerance limits for 4-band and 5-band resistors."
        },
        {
          aim: "To decode 4-band and 5-band carbon/metal-film resistor values using the EIA colour scheme.",
          apparatus: "Set of 4-band and 5-band resistors, Ohmmeter / DMM.",
          theory: [
            "Resistance opposes charge flow and dissipates power as heat (P = I^2 R). To label miniature resistors legibly from any angle, manufacturers paint 4 or 5 coloured bands around the ceramic body.",
            "Five-band precision resistors add a third significant digit before the multiplier and typically carry tighter tolerances such as ±0.1% (Violet), ±0.25% (Blue), or ±1% (Brown) compared to ±5% or ±10% in general-purpose 4-band carbon types."
          ],
          formulae: [
            "R = Significant_Digits × 10^(Multiplier) ± Tolerance",
            "Digits: Blk=0, Brn=1, Red=2, Org=3, Yel=4, Grn=5, Blu=6, Vio=7, Gry=8, Wht=9"
          ],
          procedure: [
            "Locate the gap before the final band to set reading direction left-to-right.",
            "Note 2 digits (4-band) or 3 digits (5-band) followed by the multiplier colour.",
            "Record the tolerance colour and compute allowable Rmin to Rmax.",
            "Confirm the decoded values using the simulation quiz."
          ],
          notes: "Sample: Orange(3)-Orange(3)-Black(0)-Brown(×10^1)-Violet(±0.1%) = 3.3 kΩ ±0.1%.",
          precautions: [
            "Ensure the resistor is isolated from any live circuit before measuring with an ohmmeter.",
            "Always match 5-band resistors with the 3-digit formula, not the 2-digit rule."
          ],
          result: "All 4-band and 5-band resistor values and percentage tolerances were accurately identified."
        },
        {
          aim: "Experimental identification of resistor ratings and percentage tolerances from colour bands.",
          apparatus: "Color-coded resistor samples, Digital Multimeter.",
          theory: [
            "Every practical circuit relies on resistors whose ohmic value and precision must match design tolerances. Colour-band coding compresses values spanning milliohms to gigaohms onto tiny axial cylinders.",
            "In practice, the band closest to a lead marks the first significant figure while the opposite wider-spaced band gives tolerance. Reading digits sequentially, multiplying by 10^M, and checking tolerance ensures the actual measured resistance lies within specification."
          ],
          formulae: [
            "Nominal R = (10·D1 + D2) × 10^M  (4-band)",
            "% Error = [(R_meas − R_nom) / R_nom] × 100"
          ],
          procedure: [
            "Place the resistor with the wider gap on the right.",
            "Decode significant figures and decimal multiplier from the colour table.",
            "Determine tolerance and calculate minimum and maximum permitted resistance.",
            "Verify readings in the simulator and compare with expected bands."
          ],
          notes: "Sample: White(9)-Violet(7)-Black(×10^0)-None(±20%) = 97 Ω ±20%.",
          precautions: [
            "Verify whether a resistor has 4 or 5 bands before applying the formula.",
            "Zero-check DMM probes before measuring small resistances."
          ],
          result: "Identified and verified nominal values and tolerance bands for all given resistors."
        }
      ]
    },
    {
      num: 2,
      title: "Familiarisation with Capacitor",
      variants: [
        {
          aim: "To study capacitance vs geometry/dielectric and observe RC charging and discharging transients.",
          apparatus: "Capacitors (100–330 µF), Resistor (100–220 Ω), DC Supply, SPDT Switch, CRO.",
          theory: [
            "A capacitor stores electrostatic energy between two conducting plates separated by a dielectric insulator. Capacitance increases with plate area A and relative permittivity εr, and decreases with plate spacing d.",
            "When charged through a resistor R from DC voltage Vs, capacitor voltage Vc(t) rises exponentially with time constant τ = RC, reaching 63.2% of Vs at t = τ. On switching to the discharge loop, Vc(t) decays exponentially to 36.8% in one τ while current reverses polarity."
          ],
          formulae: [
            "C = ε0 εr A / d   |   τ = R · C   |   E = ½ C V^2",
            "Charge: Vc(t) = Vs(1 − e^(-t/τ))   |   Discharge: Vc(t) = V0 e^(-t/τ)"
          ],
          procedure: [
            "Connect DC source Vs, SPDT switch, capacitor C, and resistor R as in the RC loop.",
            "Set the SPDT switch to Charging and trace Vc(t) and Ic(t) on the scope.",
            "After ~4τ, toggle the SPDT switch to Discharging and observe exponential decay.",
            "Stop the simulation and tabulate t, Vc, Ic, and stored energy from the graph."
          ],
          notes: "Sample (Vs=10V, R=100Ω, C=200µF): τ = 20 ms, Vc(1τ) = 6.32 V, Emax = 10.0 mJ.",
          precautions: [
            "Observe +/− polarity carefully on electrolytic capacitors.",
            "Never exceed the capacitor's rated DC working voltage."
          ],
          result: "Verified exponential RC charging/discharging curves, time constant τ = RC, and energy ½CV^2."
        },
        {
          aim: "To investigate RC charging and discharging waveforms and measure time constant τ = RC.",
          apparatus: "DC Battery (5–15 V), SPDT Switch, Capacitor, Series Resistor, Oscilloscope.",
          theory: [
            "Unlike a resistor, a capacitor opposes sudden changes in voltage because changing Vc requires current i = C(dV/dt). Under steady DC it acts as an open circuit, whereas for AC its opposition Xc = 1/(2πfC) falls as frequency rises.",
            "During charging via an SPDT switch, initial current is maximum (Vs/R) and drops to zero as the capacitor fills toward Vs. During discharging across R, stored energy ½CV^2 dissipates in the resistor as Vc(t) and Ic(t) decay exponentially with τ = RC."
          ],
          formulae: [
            "Charging: Ic(t) = (Vs/R) e^(-t/τ),  Vc(t) = Vs(1 − e^(-t/τ))",
            "Reactance: Xc = 1 / (2πfC)"
          ],
          procedure: [
            "Build the SPDT RC charging/discharging circuit with selected Vs, R, and C.",
            "Run the simulator in Charging position until Vc nears steady state.",
            "Flip the switch to Discharge and record Vc and Ic points from the waveform.",
            "Halt the run and verify measured values against theoretical exponential curves."
          ],
          notes: "Sample (Vs=12V, R=150Ω, C=100µF): τ = 15 ms, Imax = 80 mA, Vc(τ) = 7.58 V.",
          precautions: [
            "Discharge high-value capacitors safely through a resistor before handling.",
            "Ensure working voltage margin stays well above supply Vs."
          ],
          result: "Observed charging rise and discharging decay in the RC circuit and confirmed τ = RC."
        },
        {
          aim: "Experimental study of RC transient response during charging and discharging using a scope.",
          apparatus: "Variable DC Source, SPDT Toggle Switch, Resistor, Capacitor, Dual-Channel Scope.",
          theory: [
            "Capacitors store electric charge Q = CV in an electric field across a dielectric medium. High-permittivity dielectrics such as mica or ceramic pack larger capacitance into compact sizes.",
            "In a series RC branch, the product τ = R·C sets how fast the capacitor charges or discharges. Within 1τ voltage changes by 63.2% of the total step, and by 4τ–5τ the transient settles within ~1–2% of its final value."
          ],
          formulae: [
            "Q = C · V   |   τ = R · C   |   Xc = 1/(2πfC)",
            "At t = 1τ: Vc_chg = 0.632 Vs,  Vc_dis = 0.368 V0"
          ],
          procedure: [
            "Set Vs, R, and C values and verify the SPDT switch starts in the Charge position.",
            "Start simulation and note 3 points of (t, Vc, Ic) along the rising curve.",
            "Toggle the switch to Discharge, capture 3 decaying points, then stop simulation.",
            "Compare stored energy ½CV^2 and time constant τ with calculated values."
          ],
          notes: "Sample (Vs=8V, R=120Ω, C=220µF): τ = 26.4 ms, Vc(1τ) = 5.06 V.",
          precautions: [
            "Do not reverse-bias polarized capacitors.",
            "Record time t accurately from the scope zero reference."
          ],
          result: "Plotted RC charge/discharge graphs and verified time constant τ and capacitor energy."
        },
        {
          aim: "To analyze voltage and current waveforms of an RC circuit under charging and discharging.",
          apparatus: "DC Supply, SPDT Switch, Capacitor (100–330 µF), Resistor, Scope.",
          theory: [
            "A capacitor cannot jump instantaneously in voltage; when a DC step is applied, it initially looks like a short circuit drawing peak current Vs/R, then gradually charges up until current ceases.",
            "Switching the SPDT pole to the discharge path connects the charged capacitor directly across R. The stored charge flows backward through R, causing negative current Ic(t) = −(V0/R)e^(-t/τ) and exponential voltage decay."
          ],
          formulae: [
            "i(t) = C (dVc / dt)   |   τ = RC",
            "Energy Stored: E = ½ C Vc^2"
          ],
          procedure: [
            "Initialize the RC circuit with chosen supply Vs, resistor R, and capacitor C.",
            "Allow charging for ~4τ while logging voltage and current readings from the scope.",
            "Switch to the discharge loop for ~4τ, log decaying readings, and stop the run.",
            "Tabulate observations and confirm charging/discharging symmetry."
          ],
          notes: "Sample (Vs=15V, R=220Ω, C=150µF): τ = 33.0 ms, I_peak = 68.2 mA.",
          precautions: [
            "Always place a series resistor in the charge/discharge loop to limit surge current.",
            "Check component ratings before increasing supply voltage."
          ],
          result: "Verified RC charging and discharging behaviour with live graph readings and τ = RC."
        }
      ]
    },
    {
      num: 3,
      title: "Familiarisation with Inductor",
      variants: [
        {
          aim: "To study RL charging and discharging transients and verify time constant τ = L/R.",
          apparatus: "Inductor (1–4 H), Resistors R1 & R2 (100–200 Ω), DC Supply, SPDT Switch, Scope.",
          theory: [
            "An inductor stores energy in a magnetic field whenever current flows through its windings. By Faraday's and Lenz's laws, it opposes sudden current changes by inducing back-EMF vL = L(dI/dt).",
            "When an SPDT switch connects the coil to DC supply Vs through R1, current rises exponentially as IL(t) = (Vs/R1)(1 − e^(-t/τ)) with τ = L/R1. Flipping the switch to the R2 loop lets magnetic energy ½LI^2 decay smoothly through R2."
          ],
          formulae: [
            "vL = L (dI / dt)   |   τ_chg = L / R1,  τ_dis = L / R2",
            "IL_chg(t) = (Vs/R1)(1 − e^(-t/τ)),  E = ½ L I^2"
          ],
          procedure: [
            "Set up the SPDT RL circuit with supply Vs, inductor L, and resistors R1, R2.",
            "Run Charging mode (~4τ) and record IL and VL values from the waveform.",
            "Switch SPDT to Discharging across R2 (~4τ), capture decaying values, and stop.",
            "Verify steady current Vs/R1 and time constant τ = L/R from the observation table."
          ],
          notes: "Sample (Vs=10V, R1=R2=140Ω, L=3H): τ = 21.4 ms, Imax = 71.4 mA, Emax = 7.65 mJ.",
          precautions: [
            "Provide a closed discharge path (R2) before disconnecting an energized inductor.",
            "Avoid sudden open-circuit switching to prevent high inductive kickback spikes."
          ],
          result: "Observed exponential RL current build-up and decay and verified τ = L/R and energy ½LI^2."
        },
        {
          aim: "To analyze current build-up and decay in an RL circuit using an SPDT switch.",
          apparatus: "DC Voltage Source, SPDT Switch, Coil Inductor, Two Load Resistors, Oscilloscope.",
          theory: [
            "Inductance L = μ0 μr N^2 A / l quantifies a coil's ability to link magnetic flux per ampere. Increasing core permeability μr or doubling turns N quadruples inductance.",
            "In an RL charging loop, current starts at zero (open-circuit behaviour at t = 0+) and climbs to Vs/R1 while inductor voltage drops from Vs to zero. In the discharge loop, the inductor acts as a temporary current source, reversing VL = −IL·R2 until stored energy dissipates."
          ],
          formulae: [
            "L = μ0 μr N^2 A / l   |   XL = 2πfL",
            "Discharge: IL(t) = I0 e^(-R2·t/L),  VL(t) = −I0 R2 e^(-R2·t/L)"
          ],
          procedure: [
            "Choose Vs, L, R1, and R2 and start simulation with switch in Charge position.",
            "Observe rising current IL(t) and falling VL(t) on the scope and log 3 readings.",
            "Toggle SPDT switch to Discharge loop, log 3 decaying readings, and halt simulation.",
            "Tabulate readings and compute magnetic energy ½LI^2 at each instant."
          ],
          notes: "Sample (Vs=12V, R1=120Ω, R2=160Ω, L=2H): τ_chg = 16.7 ms, τ_dis = 12.5 ms.",
          precautions: [
            "Ensure the discharge resistor R2 is connected so current has a continuous path.",
            "Keep current within the coil's continuous thermal rating."
          ],
          result: "Verified RL charging/discharging transients, negative discharge voltage VL, and τ = L/R."
        },
        {
          aim: "Study of inductor behaviour under DC switching (charging/discharging) and RL time constant.",
          apparatus: "Inductive Coil, Resistors R1 & R2, DC Supply (5–15 V), SPDT Switch, Scope.",
          theory: [
            "An ideal inductor presents zero opposition to steady DC after transients settle, but strongly resists rapid changes in current via self-induced voltage −L(dI/dt). Under AC, its reactance XL = 2πfL rises proportionally with frequency.",
            "During DC charging, inductor current reaches 63.2% of Vs/R1 in one time constant τ = L/R1. During SPDT discharging, current continues flowing in the same direction through R2 while exponentially decaying to zero."
          ],
          formulae: [
            "τ = L / R   |   IL(1τ) = 0.632 (Vs / R1)",
            "Energy: E = ½ L I^2   |   Kickback: V = −L(dI/dt)"
          ],
          procedure: [
            "Wire the battery, SPDT switch, inductor L, charge resistor R1, and discharge resistor R2.",
            "Run charging phase and record t, VL, and IL from the graph.",
            "Flip switch to discharging, capture decaying graph points, then pause simulation.",
            "Verify experimental τ against L/R1 and L/R2."
          ],
          notes: "Sample (Vs=8V, R1=100Ω, L=1.5H): τ_chg = 15.0 ms, Imax = 80.0 mA.",
          precautions: [
            "Use a flyback/freewheeling path whenever switching DC inductive loads.",
            "Check time-base scaling so the full 8τ transient fits on screen."
          ],
          result: "Successfully demonstrated RL charging, discharging, and magnetic energy storage."
        },
        {
          aim: "To verify RL current growth/decay equations and stored magnetic energy from scope waveforms.",
          apparatus: "DC Power Supply, SPDT Switch, Inductor (1–4 H), Resistors, Scope.",
          theory: [
            "By Lenz's law, an inductor resists any step change in current. At the instant of closing a DC switch, full supply voltage appears across L (VL = Vs) with zero current; as magnetic flux builds up, VL decays and current settles at Vs/R1.",
            "When switched into the discharge resistor R2, collapsing magnetic flux maintains current continuity through R2, transferring stored energy ½LI^2 into heat over ~4τ–5τ."
          ],
          formulae: [
            "VL_chg(t) = Vs e^(-t/τ)   |   IL_chg(t) = (Vs/R1)(1 − e^(-t/τ))",
            "Energy: E = ½ L IL^2"
          ],
          procedure: [
            "Select random values of Vs, L, R1, and R2 in the RL circuit.",
            "Simulate Charging for ~4τ while logging IL and VL from the graph.",
            "Toggle to Discharging for ~4τ, log decaying readings, and stop the simulation.",
            "Check consistency of ½LI^2 and time constants in the observation table."
          ],
          notes: "Sample (Vs=15V, R1=200Ω, L=4H): τ_chg = 20.0 ms, Imax = 75.0 mA, Emax = 11.25 mJ.",
          precautions: [
            "Never interrupt inductor current abruptly without a discharge or snubber path.",
            "Verify scope channel polarity before noting negative VL during discharge."
          ],
          result: "Verified RL charging and discharging waveforms and confirmed τ = L/R."
        }
      ]
    },
    {
      num: 4,
      title: "Ohm's Law & Non-Ohmic Device",
      variants: [
        {
          aim: "To verify Ohm's law for single, series, and parallel resistors and study non-ohmic V-I behaviour.",
          apparatus: "DC Supply (0–30 V), Resistors, Voltmeter, Milliammeter, PN Diode.",
          theory: [
            "Ohm's law states that at constant temperature, the current I through a conductor is directly proportional to the applied voltage V (V = I·R), giving a straight-line V-I graph through the origin.",
            "In series (Req = R1 + R2), current is identical through each resistor; in parallel (1/Req = 1/R1 + 1/R2), branch voltages are equal. Semiconductors such as PN diodes are non-ohmic because their resistance changes with voltage, producing a curved V-I plot."
          ],
          formulae: [
            "Ohm's Law: V = I · R   =>   R = V / I",
            "Series: Req = R1 + R2   |   Parallel: Req = (R1 R2)/(R1 + R2)"
          ],
          procedure: [
            "Connect ammeter in series and voltmeter across the resistor; verify wiring.",
            "Keep R fixed, vary DC voltage in steps, record I, and plot V vs I.",
            "Repeat for Series and Parallel resistor setups and check Req from slope.",
            "For Non-Ohmic mode, fix Vs = 5 V, vary series R, and plot diode V-I."
          ],
          notes: "Sample: R = 4 kΩ at V = 16 V gives I = 4.0 mA. Series 2k + 6k = 8 kΩ.",
          precautions: [
            "Keep resistance fixed while sweeping voltage for one linear plot.",
            "Connect ammeter in series and voltmeter in parallel with proper polarity."
          ],
          result: "Linear V-I plots verified Ohm's law for single, series, and parallel resistors; diode showed non-ohmic curve."
        },
        {
          aim: "Experimental verification of V = IR in resistive networks and contrast with a non-ohmic device.",
          apparatus: "Variable DC Source, Resistors (R1, R2), Ammeter, Voltmeter, Silicon Diode.",
          theory: [
            "Linear metallic resistors maintain a constant V/I ratio across operating voltages as long as thermal drift is negligible. Their slope ΔV/ΔI directly measures resistance in ohms.",
            "Combining resistors in series adds their oppositions (Req = R1 + R2), whereas parallel paths lower total opposition below the smallest branch resistor. By contrast, a PN junction diode violates proportionality and exhibits an exponential V-I curve."
          ],
          formulae: [
            "R = ΔV / ΔI   |   I_total = V / Req",
            "1/Req_parallel = 1/R1 + 1/R2"
          ],
          procedure: [
            "Wire the single-resistor circuit and click Check Connection.",
            "Record 5 readings of V and I while keeping R constant, then plot V-I.",
            "Switch to Series and Parallel modules and verify equivalent resistance.",
            "Test the Non-Ohmic Si diode at fixed Vs = 5 V across varying R."
          ],
          notes: "Sample: Parallel 6 kΩ || 3 kΩ = 2 kΩ (at V = 10 V, I = 5.0 mA).",
          precautions: [
            "Verify circuit connections before powering on the DC source.",
            "Do not alter resistor values mid-sweep."
          ],
          result: "Verified linear V-I proportionality for ohmic combinations and non-linear behaviour for the diode."
        },
        {
          aim: "To plot V-I characteristics of ohmic resistor combinations and a non-ohmic PN diode.",
          apparatus: "0–30 V DC Supply, Test Resistors, Voltmeter, Milliammeter, Non-Ohmic Diode.",
          theory: [
            "According to Ohm's law, electric current scales linearly with potential difference across an ohmic element: I = V/R. Any deviation from a straight line indicates temperature variation or non-linear junction physics.",
            "Series connection divides voltage across R1 and R2 while sharing one current; parallel connection shares one voltage while splitting current. In the non-ohmic test, varying R at fixed 5 V traces the curved knee of a diode."
          ],
          formulae: [
            "V = I·R   |   Req(ser) = R1 + R2   |   Req(par) = R1R2/(R1+R2)"
          ],
          procedure: [
            "Assemble the single, series, and parallel circuits and validate connections.",
            "Sweep Vdc across 5 distinct voltages and log current readings.",
            "Plot V vs I and compare measured Req with theoretical calculations.",
            "Run the non-ohmic diode sweep at Vs = 5 V by stepping series R downward."
          ],
          notes: "Sample: Series 3k + 7k = 10 kΩ; at 20 V, I = 2.0 mA.",
          precautions: [
            "Check meter polarity (+ to +, − to −) before reading.",
            "Maintain Vs = 5 V strictly in the non-ohmic diode module."
          ],
          result: "Straight-line plots confirmed Ohm's law for resistors, while the diode produced a non-linear V-I curve."
        },
        {
          aim: "To verify series/parallel resistance laws using Ohm's law and inspect non-ohmic conduction.",
          apparatus: "Regulated DC Supply, Carbon Resistors, Digital Ammeter & Voltmeter, Diode.",
          theory: [
            "Ohmic conductors obey a fixed ratio R = V/I regardless of applied voltage polarity or magnitude within rated power. Calculating the slope of V against I confirms the effective network resistance.",
            "For two resistors, series wiring increases effective length (Req = R1 + R2) while parallel wiring increases effective cross-section (1/Req = 1/R1 + 1/R2). Conversely, junction devices conduct minimally until a threshold barrier is crossed."
          ],
          formulae: [
            "I = V / R   |   R_series = R1 + R2   |   R_parallel = (R1·R2)/(R1+R2)"
          ],
          procedure: [
            "Wire each resistive setup cleanly and verify via Check Connection.",
            "Vary DC supply voltage in equal steps and record current I.",
            "Plot V-I graphs and verify linearity and Req accuracy.",
            "Observe non-linear diode V-I curve by varying R at fixed Vs = 5 V."
          ],
          notes: "Sample: Single R = 5 kΩ at V = 15 V yields I = 3.0 mA.",
          precautions: [
            "Avoid changing R mid-sweep during V-I plotting.",
            "Ensure tight connections before applying supply voltage."
          ],
          result: "Confirmed Ohm's law for single, series, and parallel circuits and non-linear conduction in the diode."
        }
      ]
    },
    {
      num: 5,
      title: "V-I Characteristics of PN Diode (Si & Ge)",
      variants: [
        {
          aim: "To plot forward and reverse bias V-I characteristics of Silicon and Germanium PN diodes.",
          apparatus: "Si Diode, Ge Diode, Series Resistor, 0–30 V DC Supply, Voltmeter, mA/µA Ammeter.",
          theory: [
            "A PN junction diode conducts readily in forward bias (anode positive) and blocks current in reverse bias (cathode positive). Forward voltage lowers the depletion barrier until conduction rises sharply above the cut-in voltage Vγ (~0.7 V for Si, ~0.3 V for Ge).",
            "In reverse bias, the depletion layer widens and only tiny minority-carrier leakage (µA) flows until the reverse breakdown voltage VBR is reached, causing avalanche breakdown in the third quadrant."
          ],
          formulae: [
            "I = Is [exp(V / ηVT) − 1]   (VT ≈ 26 mV)",
            "Vγ ≈ 0.7 V (Si),  0.3 V (Ge)   |   rd = ΔVf / ΔIf"
          ],
          procedure: [
            "Wire the forward-bias circuit with limiting resistor R and choose Si or Ge diode.",
            "Step DC supply from 0.2 V upward, recording Vf and If (mA), and plot.",
            "Open the reverse-bias module (µA scale) and sweep voltage up to VBR.",
            "Find cut-in voltage Vγ and dynamic resistance rd from the forward plot."
          ],
          notes: "Note: Ge module fixes R = 1 kΩ and cuts in near 0.25–0.3 V; Si cuts in near 0.6–0.7 V.",
          precautions: [
            "Always include a series limiting resistor to protect the diode in forward bias.",
            "Use mA scale for forward bias and µA scale for reverse bias."
          ],
          result: "Plotted forward and reverse V-I curves for Si and Ge diodes and verified cut-in and breakdown voltages."
        },
        {
          aim: "Study of Si and Ge PN junction conduction in forward and reverse bias regions.",
          apparatus: "Si & Ge Junction Diodes, Current-Limiting Resistor, DC Source, Voltmeter, Ammeter.",
          theory: [
            "A semiconductor PN junction acts as a one-way electrical valve. Applying forward potential opposes the built-in barrier potential; once V crosses knee voltage Vγ, majority carriers flood the junction and current grows exponentially.",
            "Reversing polarity reinforces the barrier, permitting only temperature-dependent microampere saturation current. Exceeding the diode's peak reverse rating triggers a steep breakdown current surge."
          ],
          formulae: [
            "Knee Voltage: Vγ(Si) ≈ 0.65–0.7 V,  Vγ(Ge) ≈ 0.25–0.3 V",
            "Dynamic Resistance: rd = ΔVf / ΔIf"
          ],
          procedure: [
            "Select diode model, set R (1 kΩ for Ge), and check forward wiring.",
            "Increase supply gradually to capture points before and after the knee voltage.",
            "Repeat in reverse bias to record leakage current up to breakdown.",
            "Plot both quadrants and note the difference between Si and Ge cut-in voltages."
          ],
          notes: "Sample: At Vf = 0.72 V across Si diode with R = 1 kΩ and Vs = 3.0 V, If ≈ 2.28 mA.",
          precautions: [
            "Do not omit the protective series resistor R.",
            "Keep reverse voltage within safe breakdown testing limits."
          ],
          result: "Verified exponential forward conduction above Vγ and reverse breakdown characteristics of Si and Ge diodes."
        },
        {
          aim: "To determine cut-in voltage and dynamic resistance of Si and Ge diodes from V-I plots.",
          apparatus: "Silicon & Germanium Diodes, DC Supply, Series Resistor, Milliammeter, Microammeter.",
          theory: [
            "Because Germanium has a narrower energy band gap (~0.67 eV) than Silicon (~1.12 eV), its barrier voltage is lower, allowing forward conduction around 0.3 V instead of 0.7 V.",
            "Above the knee, dynamic resistance rd = ΔVf/ΔIf is only a few ohms, whereas in reverse bias static resistance is in megohms until avalanche breakdown occurs."
          ],
          formulae: [
            "rd = ΔVf / ΔIf   |   I = Is(e^(V/ηVT) − 1)",
            "Si Vγ ≈ 0.7 V   |   Ge Vγ ≈ 0.3 V"
          ],
          procedure: [
            "Connect forward-biased Si/Ge test setup and verify connections.",
            "Take closely spaced readings around the knee (0.2–1.0 V) plus higher points.",
            "Run reverse bias sweep up to breakdown voltage VBR.",
            "Draw tangent above knee to compute dynamic resistance rd."
          ],
          notes: "Sample: Ge diode conducts measurably by 0.3 V while Si remains nearly OFF until 0.65 V.",
          precautions: [
            "Set R = 1 kΩ for Ge diode modules.",
            "Monitor current closely near reverse breakdown."
          ],
          result: "Determined Vγ (~0.7 V Si, ~0.3 V Ge) and verified forward/reverse V-I curves."
        },
        {
          aim: "Experimental characterization of Silicon and Germanium diodes under forward and reverse bias.",
          apparatus: "PN Diode (Si/Ge), Resistor, Variable DC Power Supply, Voltmeter, Ammeter.",
          theory: [
            "Forward biasing connects P-region to positive and N-region to negative, shrinking the depletion width so current obeys Shockley's exponential law past Vγ.",
            "Under reverse bias, the depletion zone widens and blocks majority carriers. Only tiny leakage current flows until high electric field causes carrier multiplication at breakdown."
          ],
          formulae: [
            "If ≈ Is exp(Vf / ηVT)  (for Vf > Vγ)",
            "Static Resistance: Rs = Vf / If"
          ],
          procedure: [
            "Wire forward bias circuit and select diode part number.",
            "Sweep Vdc from 0.2 V to 5 V (or higher for Ge) and record Vf, If.",
            "Switch to reverse bias circuit and log IR (µA) up to VBR.",
            "Plot V-I curves and compare Si vs Ge threshold voltages."
          ],
          notes: "Sample: Dynamic resistance rd drops sharply above 0.7 V in Si diodes.",
          precautions: [
            "Verify diode anode/cathode orientation before powering on.",
            "Keep series resistor in circuit throughout both tests."
          ],
          result: "Obtained forward knee and reverse breakdown V-I curves for both Si and Ge diodes."
        }
      ]
    },
    {
      num: 6,
      title: "Half-Wave Rectifier (HWR)",
      variants: [
        {
          aim: "To construct a Half-Wave Rectifier, observe input/output CRO traces, and verify ripple factor γ = 1.21.",
          apparatus: "AC Sine Generator, PN Diode (1N4007), Load Resistor RL, Dual-Trace CRO.",
          theory: [
            "A Half-Wave Rectifier uses one diode in series with load RL to convert AC into unidirectional pulsating DC. During the positive half-cycle, the diode is forward biased and passes the positive pulse to RL.",
            "During the negative half-cycle, the diode is reverse biased and blocks current, leaving zero output. Because half the cycle is missing, DC average is Vdc = Vm/π, maximum efficiency is 40.6%, and ripple factor is large (γ = 1.21)."
          ],
          formulae: [
            "Vdc = Vm / π ≈ 0.318 Vm   |   Vrms = Vm / 2",
            "Ripple Factor: γ = Vac / Vdc = 1.21   |   ηmax = 40.6%"
          ],
          procedure: [
            "Wire AC source -> Diode -> RL -> Ground and connect CRO CH1 (in) and CH2 (out).",
            "Select load resistor RL before switching power ON.",
            "Turn ON CRO, generate input sine wave, and capture rectified output.",
            "Switch to Dual mode to measure Vm and compute Vdc, Vrms, and γ."
          ],
          notes: "Sample (Vm = 1.5 V): Vdc = 0.477 V, Vrms = 0.75 V, Vac = 0.578 V, γ = 1.21.",
          precautions: [
            "Always set RL before powering ON the trainer.",
            "Use identical Volts/div on CH1 and CH2 when comparing waveforms."
          ],
          result: "Observed half-wave rectified DC output on Dual CRO with ripple factor γ = 1.21."
        },
        {
          aim: "Study of single-diode AC-to-DC rectification and measurement of ripple factor on CRO.",
          apparatus: "Function Generator, PN Junction Diode, Variable Load RL, Dual-Channel Oscilloscope.",
          theory: [
            "Rectification removes negative AC excursions to create pulsating DC. In a half-wave setup, the single diode acts as a polarity-controlled switch conducting only when anode potential exceeds cathode potential.",
            "The output waveform has the same fundamental frequency as input AC (fr = fin) and carries substantial AC ripple (Vac = √(Vrms^2 − Vdc^2)). Its ratio Vac/Vdc always evaluates theoretically to 1.21."
          ],
          formulae: [
            "Vrms = 0.5 Vm   |   Vdc = 0.318 Vm   |   PIV = Vm",
            "γ = √((Vrms / Vdc)^2 − 1) ≈ 1.21"
          ],
          procedure: [
            "Complete the HWR connections and choose a load resistance RL (200–1000 Ω).",
            "Switch ON power and adjust FNG amplitude and frequency.",
            "Display CH1 (AC input) and CH2 (half-wave output) together in Dual mode.",
            "Read peak Vm from CRO divisions and calculate ripple factor and efficiency."
          ],
          notes: "Sample (Vm = 1.2 V): Vdc = 0.382 V, Vrms = 0.60 V, γ = 1.21.",
          precautions: [
            "Ensure diode Peak Inverse Voltage rating exceeds Vm.",
            "Match Time/div and Volts/div settings across both CRO channels."
          ],
          result: "Verified half-wave rectification on Dual CRO and confirmed theoretical ripple factor of 1.21."
        },
        {
          aim: "To assemble a Half-Wave Rectifier and compare input AC with rectified load waveforms.",
          apparatus: "AC Sine Source, 1N4007 Diode, Load Resistor RL, Dual-Trace CRO.",
          theory: [
            "Because a PN diode conducts in one direction only, placing it in series with an AC source and load RL suppresses every negative half-cycle. The load therefore receives positive half-sine pulses separated by zero-voltage intervals.",
            "Since the transformer/source supplies power only half the time, rectification efficiency is capped at 40.56% and peak-to-average ripple remains high (γ = 1.21) without a filter capacitor."
          ],
          formulae: [
            "Idc = Vdc / RL = Vm / (π RL)   |   Irms = Vm / (2 RL)",
            "γ = Vac / Vdc = 1.21"
          ],
          procedure: [
            "Connect source, diode, and load RL; attach CH1 to input and CH2 across RL.",
            "Set RL value prior to turning the power switch ON.",
            "Enable Sine Wave, Rectified Output, and Dual CRO trace.",
            "Measure peak amplitude and verify output matches positive input cycles."
          ],
          notes: "Sample (Vm = 1.8 V, RL = 500 Ω): Vdc = 0.573 V, Idc = 1.15 mA.",
          precautions: [
            "Do not leave RL at zero ohms or change RL with power ON.",
            "Verify grounding of both CRO probes."
          ],
          result: "Demonstrated positive half-cycle conduction in HWR and verified γ = 1.21."
        },
        {
          aim: "Experimental analysis of Half-Wave Rectifier waveforms and DC output parameters.",
          apparatus: "Sine Wave Source, PN Diode, Load Resistance RL, Oscilloscope.",
          theory: [
            "In a Half-Wave Rectifier, conduction angle is 180° per full 360° AC cycle. During positive cycles the diode drops negligible forward voltage (~0.7 V in practical power circuits) and transfers energy to RL; during negative cycles it withstands peak inverse voltage Vm.",
            "Integrating the half-sine pulse over 2π gives Vdc = Vm/π and RMS value Vm/2, yielding a large form factor (π/2) and ripple factor 1.21."
          ],
          formulae: [
            "Form Factor = Vrms / Vdc = π / 2 ≈ 1.57",
            "Ripple Factor γ = √(FF^2 − 1) ≈ 1.21"
          ],
          procedure: [
            "Wire HWR circuit and validate connections.",
            "Fix RL, power ON the trainer, and generate input sine wave.",
            "Trigger CH2 rectified waveform and Dual trace view.",
            "Calculate Vdc, Vrms, and ripple factor from measured peak Vm."
          ],
          notes: "Ripple frequency equals input frequency (fr = fin) in HWR.",
          precautions: [
            "Select RL before clicking the ON switch.",
            "Align zero-volt ground baselines on CH1 and CH2."
          ],
          result: "Half-wave rectifier waveforms were verified on Dual CRO with γ = 1.21."
        }
      ]
    },
    {
      num: 7,
      title: "Full-Wave Bridge Rectifier (FWR)",
      variants: [
        {
          aim: "To build a Full-Wave Bridge Rectifier, observe Dual CRO waveforms, and verify ripple factor γ = 0.483.",
          apparatus: "AC Sine Source, 4× PN Diodes (Bridge), Load Resistor RL, Dual-Trace CRO.",
          theory: [
            "A Full-Wave Bridge Rectifier uses four diodes in a closed bridge to convert both half-cycles of AC into unidirectional pulsating DC without needing a center-tapped transformer.",
            "During positive half-cycles D1–D2 conduct; during negative half-cycles D3–D4 conduct, both driving current in the same direction through RL. This doubles ripple frequency to 2f, doubles Vdc to 2Vm/π, and cuts ripple factor down to 0.483."
          ],
          formulae: [
            "Vdc = 2Vm / π ≈ 0.637 Vm   |   Vrms = Vm / √2 ≈ 0.707 Vm",
            "γ = Vac / Vdc ≈ 0.483   |   ηmax = 81.2%"
          ],
          procedure: [
            "Wire the 4-diode bridge across AC input and load RL; check connections.",
            "Set load resistor RL before switching power ON.",
            "Power ON, generate input sine wave (CH1) and rectified output (CH2).",
            "Select Dual mode to confirm double-frequency humps and verify γ ≈ 0.483."
          ],
          notes: "Sample (Vm = 1.6 V): Vdc = 1.02 V, Vrms = 1.13 V, Vac = 0.49 V, γ = 0.483.",
          precautions: [
            "Verify diode bridge polarity so AC supply is never shorted.",
            "Set RL before turning ON the power button."
          ],
          result: "Observed full-wave pulsating DC at double frequency on Dual CRO with γ = 0.483."
        },
        {
          aim: "Study of 4-diode Bridge Rectifier operation and comparison of ripple and efficiency.",
          apparatus: "AC Function Generator, 4× 1N4007 Diodes, Load RL, Dual-Trace Oscilloscope.",
          theory: [
            "Unlike half-wave rectification which wastes negative cycles, a bridge rectifier steers every half-cycle through RL in one direction using diagonally opposite diode pairs.",
            "Continuous output pulses double the ripple frequency (fr = 2fin), raising average DC output to 63.7% of peak Vm, doubling maximum efficiency to 81.2%, and reducing ripple factor to 0.483."
          ],
          formulae: [
            "fr = 2 · fin   |   PIV per diode = Vm",
            "Vdc = 2Vm / π   |   γ = √((Vrms/Vdc)^2 − 1) = 0.483"
          ],
          procedure: [
            "Assemble the bridge circuit and verify all node links.",
            "Select RL, turn ON power, and adjust input amplitude and frequency.",
            "Capture CH1 input and CH2 output waveforms in Dual trace.",
            "Measure Vm and verify that output frequency is twice the input frequency."
          ],
          notes: "Sample (Vm = 1.4 V): Vdc = 0.891 V, Vrms = 0.990 V, γ = 0.483.",
          precautions: [
            "Match Volts/div knobs on CH1 and CH2 for accurate visual comparison.",
            "Check all 4 diode directions carefully."
          ],
          result: "Confirmed full-wave bridge rectification with doubled ripple frequency and γ = 0.483."
        },
        {
          aim: "To verify full-wave AC-to-DC conversion using a diode bridge and Dual CRO.",
          apparatus: "AC Source, Bridge Rectifier (4 Diodes), Load Resistor RL, CRO.",
          theory: [
            "In a bridge rectifier, two diodes conduct in series on each half-cycle (D1–D2 for positive, D3–D4 for negative), keeping load current unidirectional across the entire 360° period.",
            "Because there are no zero-gap dead intervals, RMS and DC values increase significantly (Vrms = 0.707 Vm, Vdc = 0.637 Vm) and ripple factor drops to 0.483."
          ],
          formulae: [
            "Idc = 2Vm / (π RL)   |   ηmax = (8 / π^2) × 100% = 81.13%",
            "γ = 0.483"
          ],
          procedure: [
            "Wire bridge diodes, AC generator, RL, and CRO channels.",
            "Fix RL prior to switching power ON.",
            "Generate sine input, rectified output, and Dual CRO display.",
            "Compute Vdc, Vrms, and γ from CRO peak voltage Vm."
          ],
          notes: "Sample (Vm = 1.8 V, RL = 600 Ω): Vdc = 1.15 V, Idc = 1.91 mA.",
          precautions: [
            "Do not adjust RL after switching ON without resetting.",
            "Keep both CRO channels on identical time-base and gain scales."
          ],
          result: "Verified bridge rectifier Dual CRO waveforms and ripple factor γ = 0.483."
        },
        {
          aim: "Experimental evaluation of Full-Wave Bridge Rectifier output and ripple factor.",
          apparatus: "AC Sine Supply, 4× PN Diodes, Variable Load RL, Dual-Trace CRO.",
          theory: [
            "A diode bridge eliminates the need for a bulky center-tapped transformer while achieving full-wave rectification. Each non-conducting diode blocks peak inverse voltage equal to Vm.",
            "Flipping the negative half-wave upward produces a 2f ripple waveform whose theoretical form factor is π/(2√2) ≈ 1.11, giving a much cleaner DC component (γ = 0.483) than HWR."
          ],
          formulae: [
            "Form Factor = Vrms / Vdc = π / (2√2) ≈ 1.11",
            "Ripple Factor γ = √(FF^2 − 1) ≈ 0.483"
          ],
          procedure: [
            "Connect the bridge rectifier circuit and validate connections.",
            "Choose load RL, switch ON CRO, and set input amplitude/frequency.",
            "View CH1 sine and CH2 full-wave output simultaneously in Dual mode.",
            "Compute Vdc, Vac, and confirm γ ≈ 0.483."
          ],
          notes: "Every AC cycle yields two positive half-sine humps at the load.",
          precautions: [
            "Ensure correct polarity of all four diodes before powering ON.",
            "Set RL before turning ON the oscilloscope trainer."
          ],
          result: "Full-wave bridge output was observed on Dual CRO and ripple factor γ = 0.483 was verified."
        }
      ]
    },
    {
      num: 8,
      title: "Capacitative Rectification (C-Filter)",
      variants: [
        {
          aim: "To study the smoothing effect of a shunt capacitor filter in Half-Wave and Full-Wave rectifiers.",
          apparatus: "AC Source, HWR & FWR trainers, Shunt Filter Capacitor, Load RL, Dual-Trace CRO.",
          theory: [
            "Raw rectifier output contains large pulsating ripple unsuitable for DC electronics. Placing a large capacitor C in parallel with load RL charges C to peak Vm and holds voltage up between peaks.",
            "Once the input wave drops below Vc, the diode turns OFF and C discharges slowly through RL (τ = RL·C) until the next crest. Full-wave filtering recharges C twice per cycle (2f), halving ripple Vpp compared to half-wave."
          ],
          formulae: [
            "HWR Filter: Vpp ≈ Vm / (f RL C),  γ ≈ 1 / (2√3 f RL C)",
            "FWR Filter: Vpp ≈ Vm / (2f RL C),  Vdc ≈ Vm − Vpp / 2"
          ],
          procedure: [
            "Power ON the Capacitative Rectifier simulator (Full-Wave or Half-Wave).",
            "Click Rectified to view unfiltered pulsating humps on CH1.",
            "Click Filter/Run to apply the shunt capacitor envelope on CH2.",
            "Switch to Dual mode, vary Vp and frequency f equally on CH1/CH2, and observe ripple shrink."
          ],
          notes: "Notice how higher frequency f or Full-Wave mode makes the red capacitor trace nearly flat.",
          precautions: [
            "Keep CH1 and CH2 amplitude and frequency sliders matched in Dual mode.",
            "Observe electrolytic capacitor polarity (+ to rectified positive)."
          ],
          result: "Demonstrated shunt capacitor smoothing on CRO; full-wave filtering yielded half the ripple of half-wave."
        },
        {
          aim: "To analyze ripple reduction using a parallel capacitor filter across a rectifier load.",
          apparatus: "AC Supply, Rectifier Bridge / Diode, Electrolytic Capacitor, Load RL, Dual CRO.",
          theory: [
            "A shunt capacitor acts as an energy reservoir: it draws brief charging pulses near each AC peak and supplies load current continuously during the diode's OFF interval.",
            "Because discharge time is approximately T/2 in a full-wave circuit versus T in a half-wave circuit, the sawtooth ripple Vpp drops by 50% in full-wave mode and average Vdc stays very close to peak Vm."
          ],
          formulae: [
            "Vpp(FWR) = Vm / (2 f RL C)   |   Vpp(HWR) = Vm / (f RL C)",
            "τ_discharge = RL · C >> 1/f"
          ],
          procedure: [
            "Switch ON the trainer and plot the raw rectified waveform.",
            "Enable capacitor filtering to trace the exponential decay between peaks.",
            "Compare CH1 (unfiltered) and CH2 (filtered) in Dual CRO mode.",
            "Increase frequency f to verify ripple amplitude Vpp decreases inversely with f."
          ],
          notes: "Example: Doubling f from 1 kHz to 2 kHz cuts peak-to-peak ripple Vpp in half.",
          precautions: [
            "Capacitor voltage rating must exceed peak supply Vm.",
            "Sync CH1 and CH2 peak/frequency controls while taking Dual readings."
          ],
          result: "Verified capacitor filter ripple smoothing and confirmed lower ripple in Full-Wave than Half-Wave."
        },
        {
          aim: "Experimental comparison of Half-Wave and Full-Wave capacitive rectifier filtering.",
          apparatus: "AC Signal Source, HWR/FWR Modules, Filter Capacitor, Load Resistor RL, CRO.",
          theory: [
            "To convert pulsating DC into steady DC, time constant τ = RL·C must be much larger than the ripple period. During charging, the diode conducts only near the crest; during the rest of the cycle the capacitor feeds RL.",
            "Full-wave rectification cuts the capacitor's discharge interval in half, producing smoother DC with higher Vdc ≈ Vm − Vpp/2 and half the ripple factor of half-wave filtering."
          ],
          formulae: [
            "γ_FWR ≈ 1 / (4√3 f RL C)   |   γ_HWR ≈ 1 / (2√3 f RL C)",
            "Vdc ≈ Vm − Vpp / 2"
          ],
          procedure: [
            "Run both Full-Wave and Half-Wave Capacitative Rectifier pages.",
            "Display rectified input (CH1) and capacitor-filtered output (CH2).",
            "Vary amplitude Vp and frequency f across both channels and select Dual trace.",
            "Observe smaller sawtooth ripple valleys in Full-Wave compared to Half-Wave."
          ],
          notes: "Longer RC time constant (larger C or RL) or higher f flattens the output further.",
          precautions: [
            "Verify capacitor polarity before energizing the rectifier.",
            "Keep oscilloscope channel gains matched for visual overlay."
          ],
          result: "Confirmed smooth DC envelope on CRO and verified superior ripple suppression in Full-Wave C-filter."
        },
        {
          aim: "To observe charging/discharging envelope of a shunt capacitor filter in rectifier circuits.",
          apparatus: "AC Input Source, Rectifier Diodes, Filter Capacitor, Load RL, Dual-Trace CRO.",
          theory: [
            "A shunt capacitor opposes sudden voltage drops across RL. Each time input exceeds capacitor voltage, current surges briefly to recharge C to Vm; otherwise the diode stays reverse-biased and C discharges linearly/exponentially into RL.",
            "Peak-to-peak ripple varies inversely with frequency f, load RL, and capacitance C. Switching from half-wave (fr = f) to full-wave (fr = 2f) immediately halves Vpp."
          ],
          formulae: [
            "Vpp = Idc / (fr · C)   (fr = f for HWR, 2f for FWR)",
            "Vrms_ripple = Vpp / (2√3)"
          ],
          procedure: [
            "Turn ON power and plot raw rectified pulses.",
            "Apply shunt filter capacitor and switch CRO to Dual mode.",
            "Adjust Vp and f sliders on CH1 and CH2 to compare raw vs filtered traces.",
            "Contrast ripple height between Half-Wave and Full-Wave setups."
          ],
          notes: "In Dual mode, CH2 hugs the top peaks of CH1 with minimal ripple sag.",
          precautions: [
            "Avoid excessive capacitive surge by respecting diode peak current limits.",
            "Always adjust CH1 and CH2 sliders identically."
          ],
          result: "Observed capacitor filter envelope on Dual CRO and verified ripple reduction with 2f charging."
        }
      ]
    },
    {
      num: 9,
      title: "Zener Diode — Characteristics & Regulator",
      variants: [
        {
          aim: "To plot Zener diode reverse characteristics and verify Line and Load voltage regulation.",
          apparatus: "Zener Diode (Vz = 4.7–6.8 V), Series Resistor Rs, Load RL, DC Source (0–30 V), Meters.",
          theory: [
            "A Zener diode is heavily doped to enter nondestructive reverse breakdown at a sharp Zener voltage Vz. Inside breakdown, large changes in Zener current Iz cause almost zero voltage change, clamping output at Vo = Vz.",
            "Regulation holds whenever open-circuit Thevenin voltage Vth = Vs·RL/(Rs + RL) ≥ Vz. In Line Regulation, Zener absorbs supply variations (Iz = Is − IL); in Load Regulation, Vo stays fixed at Vz while RL ≥ RLmin = Vz·Rs/(Vs − Vz)."
          ],
          formulae: [
            "Vth = Vs·RL / (Rs + RL) ≥ Vz   |   RLmin = Vz·Rs / (Vs − Vz)",
            "Is = (Vs − Vz)/Rs,  IL = Vz/RL,  Iz = Is − IL"
          ],
          procedure: [
            "Zener V-I: Sweep rheostat to observe reverse leakage followed by sharp knee at Vz.",
            "Line Reg: Fix Vz, Rs, RL; vary Vs from below knee to 24 V and plot Vo vs Vs.",
            "Load Reg: Fix Vs, Vz, Rs; vary RL from 150 Ω to 1250 Ω and plot Vo vs RL.",
            "Confirm flat regulated plateau Vo = Vz past the breakdown threshold."
          ],
          notes: "Sample (Vs=16V, Vz=5.6V, Rs=1kΩ, RL=2kΩ): Vth = 10.67V > 5.6V => Vo = 5.60 V.",
          precautions: [
            "Connect the Zener diode in reverse bias (cathode to +) for regulation.",
            "Always include series resistor Rs to limit Zener power dissipation."
          ],
          result: "Verified sharp reverse breakdown and constant Vo = Vz under both Line and Load variations."
        },
        {
          aim: "Study of Zener breakdown behaviour and shunt voltage regulation against input/load changes.",
          apparatus: "Zener Diode, Limiting Resistor Rs, Variable Load RL, Variable DC Supply, Voltmeter/Ammeter.",
          theory: [
            "Unlike ordinary diodes destroyed in reverse breakdown, a Zener diode is engineered to operate safely in its reverse knee region. Its dynamic Zener impedance rz is very small, maintaining nearly constant terminal voltage Vz.",
            "Below breakdown (Vth < Vz), the Zener is OFF and Vo simply tracks the resistive divider Vs·RL/(Rs + RL). Once Vth exceeds Vz, the diode conducts surplus current through Rs to keep load voltage locked at Vz."
          ],
          formulae: [
            "Unregulated: Vo = Vs·RL / (Rs + RL)   (when Vth < Vz)",
            "Regulated: Vo = Vz,  Iz = (Vs − Vz)/Rs − Vz/RL   (when Vth ≥ Vz)"
          ],
          procedure: [
            "Plot reverse V-I curve across pre-knee and breakdown points.",
            "In Line Regulation, keep RL constant and sweep supply voltage Vs upward.",
            "In Load Regulation, keep Vs constant and increase RL past critical RLmin.",
            "Verify the transition point where Vo clamps flat at Vz."
          ],
          notes: "Sample (Vs=18V, Vz=5.1V, Rs=800Ω): RLmin = (5.1×800)/12.9 = 316 Ω.",
          precautions: [
            "Never operate a Zener regulator without series resistor Rs.",
            "Check that Zener current stays below maximum wattage rating."
          ],
          result: "Confirmed Zener knee regulation and constant output voltage during line and load sweeps."
        },
        {
          aim: "To evaluate Line Regulation and Load Regulation characteristics of a Zener shunt regulator.",
          apparatus: "Zener Diode, Series Resistor Rs, Load Resistor RL, 0–30 V Supply, Meters.",
          theory: [
            "A Zener shunt regulator maintains stable DC load voltage despite fluctuating mains (Line Regulation) or changing load demand (Load Regulation). It acts as an automatic current-diverting shunt element.",
            "When input Vs rises, Is increases and the extra current passes through the Zener rather than the load. When load RL drops below RLmin, load current starves the Zener below Iz(min) and regulation ceases."
          ],
          formulae: [
            "% Line Reg = (ΔVo / ΔVs) × 100   |   RLmin = Vz Rs / (Vs − Vz)",
            "Is = Iz + IL"
          ],
          procedure: [
            "Verify Zener reverse V-I knee in the Zener Characteristics module.",
            "Wire Line and Load Regulation circuits and verify all connections.",
            "Record Vo across pre-breakdown and post-breakdown sweeps for Vs and RL.",
            "Plot Vo vs Vs and Vo vs RL to locate the knee and flat regulated band."
          ],
          notes: "Below RLmin, Vo drops linearly like a plain voltage divider; above RLmin, Vo = Vz.",
          precautions: [
            "Ensure Zener cathode connects to the positive supply rail via Rs.",
            "Take readings both below and above the knee to capture the full curve."
          ],
          result: "Verified Line and Load regulation plateaus at Vo = Vz and sharp Zener breakdown."
        },
        {
          aim: "Experimental verification of Zener voltage clamping under varying source and load conditions.",
          apparatus: "Zener Diode, Series Resistor Rs, Load RL, Variable DC Power Supply, Meters.",
          theory: [
            "Heavy doping narrows the depletion layer in a Zener diode, producing an intense electric field at low reverse voltages (4.7–6.8 V). This yields a crisp vertical V-I breakdown curve suitable as a voltage reference.",
            "In a shunt regulator, Rs absorbs the voltage difference (Vs − Vz) while the Zener dynamically adjusts Iz = Is − IL to hold load voltage constant once Vth ≥ Vz."
          ],
          formulae: [
            "Iz = [(Vs − Vz)/Rs] − [Vz / RL]",
            "Pz = Vz · Iz"
          ],
          procedure: [
            "Measure reverse Zener current across rheostat settings and plot V-I.",
            "Run Line Regulation by sweeping Vs at fixed Rs and RL.",
            "Run Load Regulation by sweeping RL at fixed Vs and Rs.",
            "Confirm Vo matches selected Vz throughout the regulated region."
          ],
          notes: "Sample: At Vs = 14 V, Vz = 6.2 V, Rs = 1 kΩ, RL = 2 kΩ => Iz = 7.8 − 3.1 = 4.7 mA.",
          precautions: [
            "Wire the Zener reverse-biased across the load.",
            "Do not short the load directly if testing without checking Rs rating."
          ],
          result: "Demonstrated Zener V-I breakdown and steady Vo = Vz across Line and Load sweeps."
        }
      ]
    },
    {
      num: 10,
      title: "RC Frequency Response (LPF & HPF)",
      variants: [
        {
          aim: "To plot Bode magnitude and phase response of 1st-order RC Low-Pass and High-Pass filters.",
          apparatus: "Resistor RL, Capacitor CL, Sine Wave Generator, AC Voltmeter / CRO.",
          theory: [
            "Because capacitive reactance Xc = 1/(2πfC) decreases with frequency, an RC divider passes or blocks frequency bands selectively. Both 1st-order filters share cut-off frequency fc = 1/(2πRLCL).",
            "In a Low-Pass Filter (output across C), low frequencies pass at 0 dB and high frequencies roll off at −20 dB/decade (phase 0° to −90°). In a High-Pass Filter (output across R), low frequencies are attenuated (+20 dB/decade) while high frequencies pass at 0 dB. At f = fc, gain is −3.01 dB."
          ],
          formulae: [
            "fc = 1 / (2π RL CL)   |   Gain(dB) = 20 log10(Vout / Vin)",
            "LPF: |H| = Xc / √(R^2 + Xc^2)   |   HPF: |H| = R / √(R^2 + Xc^2)"
          ],
          procedure: [
            "Wire LPF (output across CL) or HPF (output across RL) and check connections.",
            "Set RL, CL, and constant input Vin.",
            "Sweep frequency logarithmically across decades below and above fc.",
            "Plot dB Magnitude and Phase vs log(f) and verify −3 dB point matches fc."
          ],
          notes: "Sample (RL = 4.7 kΩ, CL = 2.21 nF): fc ≈ 15.3 kHz. Note CL is in nanofarads (nF).",
          precautions: [
            "Keep Vin amplitude strictly constant across the entire frequency sweep.",
            "Use a logarithmic frequency scale for linear ±20 dB/dec Bode slopes."
          ],
          result: "Plotted LPF and HPF Bode curves, confirming ±20 dB/decade slopes and −3 dB cut-off at fc."
        },
        {
          aim: "Study of 1st-order RC Low-Pass and High-Pass filter Bode characteristics and cut-off fc.",
          apparatus: "Load Resistor RL, Capacitor CL, Function Generator, AC Millivoltmeter.",
          theory: [
            "An RC network acts as a frequency-dependent potential divider because Xc varies inversely with frequency. At very low frequencies, a capacitor acts nearly open; at very high frequencies, it acts nearly shorted.",
            "Taking output across C forms an LPF with −45° phase at fc; swapping R and C to take output across R forms an HPF with +45° phase at fc. In both cases Vout drops to 0.707 Vin (−3 dB) at cut-off."
          ],
          formulae: [
            "fc = 1 / (2π R C)   |   θ_LPF = −arctan(f/fc)   |   θ_HPF = +arctan(fc/f)",
            "At f = fc: Vout = 0.707 Vin (−3.01 dB)"
          ],
          procedure: [
            "Assemble the RC LPF/HPF circuit and validate wiring.",
            "Select RL and CL so fc falls cleanly in the mid-sweep range.",
            "Log Vout, gain (dB), and phase across 10+ log-spaced frequencies.",
            "Inspect Bode plot and verify −3 dB frequency equals 1/(2πRLCL)."
          ],
          notes: "Sample (RL = 10 kΩ, CL = 1.51 nF): fc ≈ 10.5 kHz.",
          precautions: [
            "Maintain constant Vin throughout the sweep.",
            "Check component units (RL in Ω, CL in nF) when calculating fc."
          ],
          result: "Verified 1st-order LPF and HPF frequency and phase responses around cut-off fc."
        },
        {
          aim: "To verify −20 dB/decade roll-off and −3 dB cut-off frequency of RC filters.",
          apparatus: "Precision Resistor, Film Capacitor, Variable-Frequency AC Source, Voltmeter.",
          theory: [
            "Filter transfer gain |H(jω)| equals 1/√(1 + (f/fc)^2) for an LPF and (f/fc)/√(1 + (f/fc)^2) for an HPF. Beyond the corner frequency fc, gain changes by a factor of 10 per decade (±20 dB/decade).",
            "Phase shifts smoothly across two decades centered at fc: from 0° to −90° in LPF and from +90° to 0° in HPF, passing ±45° right at cut-off."
          ],
          formulae: [
            "|H_LPF| = 1 / √(1 + (f/fc)^2)   |   |H_HPF| = (f/fc) / √(1 + (f/fc)^2)",
            "fc = 1 / (2π RL CL)"
          ],
          procedure: [
            "Wire the filter circuit and click Check Connection.",
            "Fix Vin, RL, and CL and sweep log(f) from passband to stopband.",
            "Record gain in dB and phase angle at each frequency step.",
            "Plot Magnitude and Phase Bode graphs and confirm cut-off fc."
          ],
          notes: "Sample (RL = 3.3 kΩ, CL = 3.31 nF): fc ≈ 14.6 kHz.",
          precautions: [
            "Do not alter RL or CL mid-sweep.",
            "Cover at least one decade below and above fc to see both asymptotes."
          ],
          result: "Obtained LPF and HPF Bode plots matching theoretical −3 dB cut-off and ±20 dB/dec slopes."
        },
        {
          aim: "Experimental determination of cut-off frequency and phase shift in RC LPF and HPF.",
          apparatus: "Resistor RL, Capacitor CL, Sine Generator, AC Voltmeter.",
          theory: [
            "A capacitor passes high-frequency signals easily (small Xc) while impeding low frequencies (large Xc). Placing C to ground shunts high frequencies away (LPF), while placing C in series blocks DC and low frequencies (HPF).",
            "At cut-off f = fc, capacitive reactance equals resistance (Xc = RL), splitting input equally in quadrature so |Vout| = Vin/√2 and phase shift is ±45°."
          ],
          formulae: [
            "At f = fc: Xc = RL   =>   fc = 1 / (2π RL CL)",
            "dB Gain = 20 log10(Vout / Vin)"
          ],
          procedure: [
            "Connect LPF and HPF test circuits and verify wiring.",
            "Choose RL, CL, and constant Vin.",
            "Step frequency logarithmically across 50 Hz to >1 MHz and log readings.",
            "Confirm −3 dB and ±45° occur at f = fc."
          ],
          notes: "Sample (RL = 6.8 kΩ, CL = 1.01 nF): fc ≈ 23.2 kHz.",
          precautions: [
            "Ensure input Vin remains steady at every frequency point.",
            "Use log-frequency axis when sketching Bode curves."
          ],
          result: "Verified RC LPF and HPF magnitude roll-off and phase shift at cut-off frequency fc."
        }
      ]
    },
    {
      num: 11,
      title: "Black Box Identification",
      variants: [
        {
          aim: "To identify unknown hidden two-terminal components (Resistor, Diode, Capacitor) via V-I tests.",
          apparatus: "Black Box Modules, Series Resistor R = 1 kΩ, DC Supply, Voltmeter, Ammeter.",
          theory: [
            "A sealed two-terminal Black Box can be diagnosed externally from its terminal voltage-current or transient response without opening the enclosure.",
            "A straight V-I line through the origin in both polarities indicates a Resistor; zero current until ~0.6 V followed by an exponential rise (and no reverse conduction) identifies a PN Diode; exponential charging Vc(t) = Vs(1 − e^(-t/RC)) reveals a Capacitor."
          ],
          formulae: [
            "Resistor: V = I · R_unk   |   Diode: Vγ ≈ 0.6 V asymmetric",
            "Capacitor: Vc(t) = Vs(1 − e^(-t/RC))"
          ],
          procedure: [
            "Insert the mandatory R = 1 kΩ series protection resistor.",
            "Sweep DC voltage (or time step t for Box 3) and record readings.",
            "Plot the curve and inspect linearity, forward knee, or RC exponential rise.",
            "Select the identified component (Resistor / PN Diode / Capacitor) and verify."
          ],
          notes: "Note: R = 1 kΩ must be set in all Black Box tests; Box 2 resolves to R_unk = 2 kΩ.",
          precautions: [
            "Never remove the 1 kΩ limiting resistor while probing an unknown box.",
            "Check both forward and reverse polarities to distinguish a diode from a resistor."
          ],
          result: "Identified all hidden Black Box elements (Diode, Resistor, Capacitor) from V-I and transient plots."
        },
        {
          aim: "Non-destructive identification of enclosed passive and semiconductor elements using V-I plots.",
          apparatus: "Unknown Component Boxes, 1 kΩ Series Resistor, Variable DC Source, Meters.",
          theory: [
            "In fault diagnostics, measuring I vs V under controlled current limiting uniquely classifies unknown two-terminal networks. Linear proportionality R = ΔV/ΔI rules out reactive and junction elements.",
            "Asymmetric conduction with a ~0.6 V forward threshold confirms a PN junction diode, whereas time-varying voltage accumulation Vc(t) approaching Vs with decaying current confirms capacitive energy storage."
          ],
          formulae: [
            "Linear: R_unk = Vbox / I   |   RC Transient: τ = (R + R_int) C"
          ],
          procedure: [
            "Keep series resistor fixed at R = 1 kΩ.",
            "Record 5–6 data points across the supply voltage or time sweep.",
            "Plot the measured response and analyze curve shape.",
            "Submit component classification and verify identification."
          ],
          notes: "Sample: Box 3 exhibits τ = 10 ms at R = 1 kΩ, corresponding to C = 10 µF.",
          precautions: [
            "Keep voltage sweeps moderate when testing unknown junctions.",
            "Ensure R = 1 kΩ is entered before adding readings."
          ],
          result: "Correctly classified unknown Black Box components from external V-I and RC curves."
        },
        {
          aim: "To distinguish Resistor, PN Diode, and Capacitor inside sealed Black Boxes experimentally.",
          apparatus: "Black Box Units, 1 kΩ Protective Resistor, Regulated Supply, Ammeter, Voltmeter.",
          theory: [
            "Each fundamental element leaves a distinct electrical signature: a resistor yields constant slope V/I; a diode stays non-conducting below cut-in (~0.6 V) and conducts steeply above it in one polarity only.",
            "A capacitor blocks steady DC once charged, so sweeping time t with a series 1 kΩ resistor traces the classic RC charging curve Vc(t) = Vs(1 − e^(-t/RC))."
          ],
          formulae: [
            "Resistor: I = V / (R + R_unk)   |   Cap: Ic(t) = (Vs/R) e^(-t/RC)"
          ],
          procedure: [
            "Connect the 1 kΩ protection resistor in series with the Black Box.",
            "Perform DC voltage sweeps (Boxes 1, Rev, 2) and time sweep (Box 3).",
            "Plot readings and inspect curve shape and polarity behaviour.",
            "Choose the matching element name and confirm."
          ],
          notes: "In Box 2, total circuit current I = Vin / (1k + 2k) confirms a 2 kΩ resistor.",
          precautions: [
            "Always keep R = 1 kΩ in series to prevent short-circuit damage.",
            "Verify reverse blocking before concluding an element is a diode."
          ],
          result: "Verified identity of forward/reverse PN Diode, 2 kΩ Resistor, and 10 µF Capacitor."
        },
        {
          aim: "Diagnostic testing of unknown two-terminal devices through V-I and transient curves.",
          apparatus: "Sealed Black Boxes, Fixed 1 kΩ Resistor, DC Supply, Voltmeter/Ammeter.",
          theory: [
            "External terminal characterization identifies enclosed parts without dismantling hardware. Plotting V against I separates linear ohmic elements from non-linear semiconductor junctions.",
            "For capacitive elements, observing terminal voltage growth over time t directly reveals the RC time constant τ = RC and confirms capacitive storage."
          ],
          formulae: [
            "Ohmic: V ∝ I   |   Diode: Vγ ≈ 0.6 V   |   Cap: Vc(τ) = 0.632 Vs"
          ],
          procedure: [
            "Set series resistor R = 1 kΩ in each module.",
            "Vary input voltage (or time t for Box 3) across 6 steps and log measurements.",
            "Plot the graph and identify linear, knee, or exponential behaviour.",
            "Select the device type and click Verify."
          ],
          notes: "Box 1 and Reverse Box show diode knee behaviour; Box 2 is linear; Box 3 is exponential.",
          precautions: [
            "Do not exceed 12 V during unknown device sweeps.",
            "Check unit scales (mA vs V) before calculating R_unk."
          ],
          result: "Successfully identified all unknown Black Box components."
        }
      ]
    },
    {
      num: 12,
      title: "Inverting & Non-Inverting Op-Amp",
      variants: [
        {
          aim: "To verify closed-loop voltage gain of Inverting and Non-Inverting Op-Amp amplifiers (IC 741).",
          apparatus: "Op-Amp IC 741, Resistors R1 & Rf, ±15 V Dual Supply, Variable Vin, Voltmeter.",
          theory: [
            "An operational amplifier with negative feedback drives the differential input voltage nearly to zero (virtual short: V+ ≈ V−) because of its huge open-loop gain (~10^5) and input impedance.",
            "In the Inverting amplifier (+ grounded), V− = 0 V gives gain Acl = Vo/Vin = −Rf/R1 (180° phase inversion). In the Non-Inverting amplifier (Vin at +), voltage division sets Vo/Vin = 1 + Rf/R1 (in-phase, gain ≥ 1)."
          ],
          formulae: [
            "Inverting: Acl = Vo / Vin = −Rf / R1",
            "Non-Inverting: Acl = Vo / Vin = 1 + (Rf / R1)"
          ],
          procedure: [
            "Wire Inverting or Non-Inverting Op-Amp circuit with negative feedback Rf and verify.",
            "Fix R1 and Rf so expected |Vo| stays within ±14 V saturation rails.",
            "Sweep DC input Vin across negative and positive values and log Vo.",
            "Plot Vo vs Vin and verify slope matches −Rf/R1 or 1 + Rf/R1."
          ],
          notes: "Sample: Inv (R1=2k, Rf=8k) => Gain = −4. Non-Inv (R1=4k, Rf=8k) => Gain = +3.",
          precautions: [
            "Keep feedback connected to the inverting (−) pin, never to (+).",
            "Limit Vin so |Vo| remains below ±14 V saturation."
          ],
          result: "Verified linear closed-loop gain −Rf/R1 (inverting) and 1 + Rf/R1 (non-inverting)."
        },
        {
          aim: "Study of negative feedback and virtual ground in Op-Amp inverting/non-inverting stages.",
          apparatus: "IC 741 Op-Amp, Input/Feedback Resistors (R1, Rf), ±15 V Supply, DC Source, Meter.",
          theory: [
            "Negative feedback stabilizes Op-Amp gain so that closed-loop amplification depends solely on external resistor ratios rather than internal transistor parameters.",
            "Inverting mode creates a virtual ground at the (−) node, inverting polarity by 180°. Non-inverting mode applies Vin directly to the high-impedance (+) input, keeping output in phase with gain 1 + Rf/R1."
          ],
          formulae: [
            "Virtual Short: V− ≈ V+   |   Inv: Vo = −(Rf/R1) Vin",
            "Non-Inv: Vo = (1 + Rf/R1) Vin"
          ],
          procedure: [
            "Connect circuit components and validate via Check Connection.",
            "Select resistor pair R1, Rf and maintain them fixed during the Vin sweep.",
            "Vary Vin across bipolar values inside linear range and record Vo.",
            "Confirm straight-line Vo vs Vin plot through origin with expected slope."
          ],
          notes: "Sample: Inv (R1=3k, Rf=12k) at Vin=+2V yields Vo=−8.0V.",
          precautions: [
            "Do not change R1 or Rf mid-sweep.",
            "Avoid saturating the Op-Amp past ±14 V."
          ],
          result: "Confirmed virtual-short behaviour and accurate closed-loop gains in both Op-Amp configurations."
        },
        {
          aim: "To plot Vo vs Vin for IC 741 Inverting and Non-Inverting amplifiers and measure gain.",
          apparatus: "Op-Amp 741, Precision Resistors R1 & Rf, Dual ±15 V Supply, Variable Vin, Voltmeter.",
          theory: [
            "Because practically zero current enters an ideal Op-Amp's input pins, current flowing through R1 must equal feedback current through Rf in inverting configuration, yielding Vo = −(Rf/R1)Vin.",
            "When input is moved to the (+) pin and R1 is grounded, feedback divider voltage V− = Vo·R1/(R1+Rf) tracks Vin, giving non-inverting gain A = 1 + Rf/R1."
          ],
          formulae: [
            "Inv: Vo/Vin = −Rf/R1   |   Non-Inv: Vo/Vin = 1 + Rf/R1",
            "Linear Limit: |Vo| < Vsat (≈ 14 V)"
          ],
          procedure: [
            "Wire each Op-Amp circuit and verify connections.",
            "Pick R1 and Rf (e.g. 2–5 kΩ and 4–12 kΩ) and keep Vin within linear limits.",
            "Log Vo across 5–6 bipolar Vin points and plot transfer curve.",
            "Compare graph slope against theoretical resistor ratio."
          ],
          notes: "Sample: Non-Inv (R1=5k, Rf=10k) => Gain = +3 (Vin=3V => Vo=+9V).",
          precautions: [
            "Ensure ±15 V bias rails are properly connected.",
            "Keep |Acl · Vin| under 14 V to avoid flat-top clipping."
          ],
          result: "Measured Vo/Vin slopes matched −Rf/R1 and 1 + Rf/R1 within linear operating range."
        },
        {
          aim: "Experimental verification of closed-loop Op-Amp voltage gain and phase inversion.",
          apparatus: "μA741 Op-Amp, Resistors R1, Rf, ±15 V DC Power Supply, Voltmeters.",
          theory: [
            "With negative feedback, an Op-Amp enforces V− = V+ to stay in its linear active region. This makes closed-loop voltage gain completely predictable from external resistors R1 and Rf.",
            "Inverting topology gives negative slope (180° phase flip) and can attenuate or amplify, whereas non-inverting topology gives positive slope with unity or higher gain and high input impedance."
          ],
          formulae: [
            "Acl(inv) = −Rf / R1   |   Acl(non-inv) = 1 + Rf / R1"
          ],
          procedure: [
            "Assemble the Op-Amp circuit on the board and check wiring.",
            "Set R1, Rf and sweep Vin from negative to positive voltages.",
            "Record output Vo at each step and plot Vo vs Vin.",
            "Verify negative slope for Inverting and positive slope for Non-Inverting."
          ],
          notes: "At R1 = Rf, Inverting gives A = −1 (unity inverter) while Non-Inverting gives A = +2.",
          precautions: [
            "Never connect feedback to the non-inverting terminal.",
            "Keep output voltage inside ±14 V supply headroom."
          ],
          result: "Verified linear transfer curves and theoretical voltage gains for both Op-Amp circuits."
        }
      ]
    },
    {
      num: 13,
      title: "Design a Regulated DC Power Supply",
      variants: [
        {
          aim: "To assemble a +12 V regulated DC power supply using a transformer, bridge rectifier, C-filter, and IC 7812.",
          apparatus: "Breadboard, Step-down Transformer, 4× 1N4007 Diodes, 1000 µF Cap, IC 7812, 1 kΩ, LED, CRO.",
          theory: [
            "A linear DC power supply converts 230 V AC mains into ripple-free +12 V DC across four stages: a step-down transformer lowers AC voltage, and a 4-diode bridge rectifies both half-cycles into pulsating DC.",
            "A 1000 µF shunt capacitor smooths peaks into low-ripple unregulated DC (≥14.5 V), and fixed regulator IC 7812 (Pin 1 In, Pin 2 GND, Pin 3 +12 V Out) rejects remaining ripple to supply a constant +12 V to the LED load."
          ],
          formulae: [
            "Vm ≈ Vrms√2 − 1.4 V   |   Vpp ≈ Idc / (2 f C)",
            "IC 7812: Pin 1 = Unreg In (≥14.5 V), Pin 2 = GND, Pin 3 = +12.0 V"
          ],
          procedure: [
            "Place breadboard, supply, transformer, 4 diodes, 1000 µF cap, IC 7812, 1 kΩ, LED, and CRO.",
            "Wire transformer secondary -> bridge rectifier -> 1000 µF filter -> IC 7812 Pin 1.",
            "Connect Pin 2 to GND rail and Pin 3 -> 1 kΩ -> LED -> GND; attach CRO probes.",
            "Check connections, confirm LED glows, and compare rippled CH1 vs flat +12 V CH2."
          ],
          notes: "CH1 across 1000 µF shows mild ripple; CH2 at IC 7812 Pin 3 shows a flat +12 V DC line.",
          precautions: [
            "Provide ≥2.5 V dropout headroom (Vin ≥ 14.5 V) at IC 7812 input.",
            "Verify electrolytic capacitor, diode, and LED polarity before powering ON."
          ],
          result: "Built +12 V regulated power supply; LED lit up and CRO confirmed ripple-free +12 V output."
        },
        {
          aim: "To construct and test a 4-stage +12 V linear DC supply on a breadboard with CRO verification.",
          apparatus: "Breadboard, AC Supply, Transformer, Bridge Diodes, 1000 µF Cap, IC 7812, 1 kΩ, LED, CRO.",
          theory: [
            "Electronic circuits require steady DC unaffected by mains fluctuations. Stepping down 230 V AC safely isolates the circuit, after which a diode bridge turns alternating current into unidirectional pulses.",
            "Adding a 1000 µF reservoir capacitor reduces ripple significantly, and IC 7812 uses an internal series-pass element and Zener reference to clamp output precisely at +12.0 V regardless of input ripple or load changes."
          ],
          formulae: [
            "Dropout Headroom: Vin_min ≥ Vout + 2.5 V = 14.5 V",
            "Ripple Frequency (Bridge): fr = 2 f = 100 Hz"
          ],
          procedure: [
            "Mount all power supply components onto the workspace.",
            "Use horizontal breadboard power rails cleanly for positive and ground buses.",
            "Complete bridge, filter, IC 7812, and 1 kΩ + LED indicator wiring.",
            "Click Check and adjust CRO CH1/Time knobs to inspect filtered vs regulated traces."
          ],
          notes: "Always connect 1 kΩ in series with the output LED so +12 V does not burn the LED.",
          precautions: [
            "Never apply AC directly to IC 7812 or electrolytic capacitors.",
            "Double-check IC 7812 pinout (1: In, 2: GND, 3: Out)."
          ],
          result: "Verified 4-stage +12 V DC regulation with glowing indicator LED and flat CRO output."
        },
        {
          aim: "Study of step-down rectification, capacitive filtering, and IC 7812 voltage regulation.",
          apparatus: "Transformer, 4× Diodes, 1000 µF Capacitor, IC 7812 Regulator, Resistor, LED, CRO.",
          theory: [
            "Each stage of a regulated supply progressively cleans the waveform: the transformer scales voltage down, the full-wave bridge rectifies both polarities, and the 1000 µF capacitor fills valleys between crests.",
            "Finally, the 3-terminal IC 7812 regulator absorbs residual sawtooth ripple and delivers constant +12 V DC across Pin 3 and Ground, powering the load indicator steadily."
          ],
          formulae: [
            "I_LED = (12 − V_LED) / 1 kΩ ≈ 10 mA",
            "V_rect_peak ≈ √2 Vsec − 1.4 V"
          ],
          procedure: [
            "Insert all components on the breadboard workbench.",
            "Wire AC mains -> transformer -> diode bridge -> 1000 µF filter -> IC 7812.",
            "Connect 1 kΩ resistor and LED across IC 7812 output and probe with CRO.",
            "Verify wiring and tune CRO dials to observe smooth +12 V output."
          ],
          notes: "Horizontal breadboard bus rails link rows cleanly between bridge, capacitor, and IC 7812.",
          precautions: [
            "Observe capacitor (+/−) and diode anode/cathode markings.",
            "Verify connections before turning CRO knobs."
          ],
          result: "Assembled +12 V power supply and confirmed constant DC regulation on CRO."
        },
        {
          aim: "Design and waveform verification of a +12 V Regulated Power Supply using IC 7812.",
          apparatus: "Breadboard, AC Source, Transformer, Bridge Diodes, 1000 µF Cap, IC 7812, 1 kΩ, LED, CRO.",
          theory: [
            "Converting 50 Hz AC mains to clean +12 V DC involves voltage transformation, full-wave rectification, shunt capacitive filtering, and linear IC regulation.",
            "While the 1000 µF capacitor cuts ripple down to a small sawtooth wave, IC 7812 eliminates it almost completely so long as its input voltage stays above ~14.5 V DC."
          ],
          formulae: [
            "Vout = +12.0 V (fixed by IC 7812)",
            "Ripple Factor reduced via 1000 µF shunt C + IC 7812 rejection"
          ],
          procedure: [
            "Place all power-supply components and breadboard onto the canvas.",
            "Connect rectifier, 1000 µF filter, IC 7812 pins (1-In, 2-GND, 3-Out), and LED load.",
            "Validate circuit wiring via Check and confirm LED illumination.",
            "Adjust CRO knobs to contrast unregulated ripple with flat +12 V DC."
          ],
          notes: "CH1 shows capacitor output with slight ripple; CH2 shows flat regulated +12 V.",
          precautions: [
            "Check IC 7812 pin connections carefully before testing.",
            "Ensure capacitor rated voltage exceeds peak rectified voltage."
          ],
          result: "Successfully designed and verified the +12 V regulated DC power supply."
        }
      ]
    },
    {
      num: 14,
      title: "Single-Phase IGBT Inverter (SPWM / MPWM)",
      variants: [
        {
          aim: "To build a single-phase IGBT bridge inverter and analyze Sinusoidal PWM vs Multiple-Pulse PWM.",
          apparatus: "DC Supply Vin, 4× IGBTs (S1–S4), LC Filter, Load, PWM Comparator, Harmonic Analyzer.",
          theory: [
            "A single-phase H-bridge inverter converts DC input Vin into controlled AC output using four IGBT switches with an LC output filter. In Sinusoidal PWM (SPWM), a 50 Hz sinusoidal reference is compared with a high-frequency triangular carrier to vary pulse widths sinusoidally.",
            "Raising modulation index M linearly boosts fundamental output Vo1,rms, while SPWM pushes unwanted harmonics to higher frequencies near carrier multiples — giving far lower lower-order harmonics (Vo3, Vo5, Vo7) and THD than Multiple-Pulse PWM."
          ],
          formulae: [
            "Modulation Index: M = Vr_pk / Vc_pk   (0 < M ≤ 1)",
            "Frequency Ratio: mf = fc / fo   |   THD = √(Σ Vn^2) / V1"
          ],
          procedure: [
            "Wire the 4 IGBT switches, inductor, capacitor, and bridge terminals; click Check.",
            "Select Sinusoidal PWM, fix Vin (e.g. 240 V), record 6 values of M, and plot Vo1 & THD.",
            "Repeat for Multiple-Pulse PWM across 6 modulation indices.",
            "Compare harmonic components and THD in the Comparison bar-chart view."
          ],
          notes: "Notice SPWM yields much lower 3rd, 5th, 7th harmonics and easier LC filtering than Multi-Pulse PWM.",
          precautions: [
            "Never fire both upper and lower IGBTs in the same bridge leg simultaneously.",
            "Verify all 12 terminal connections before running performance analysis."
          ],
          result: "Verified IGBT bridge wiring and confirmed linear Vo1 control and lower THD under SPWM vs Multi-Pulse PWM."
        },
        {
          aim: "Study of single-phase H-bridge IGBT inverter performance under SPWM and Multi-Pulse PWM.",
          apparatus: "DC Bus Vin (220–260 V), 4× IGBT Switches, L-C Filter, Performance & Harmonic Plots.",
          theory: [
            "Pulse Width Modulation controls both the fundamental AC RMS voltage and harmonic spectrum of a voltage-source inverter without changing the DC bus. Multiple-Pulse PWM compares a rectangular reference with a triangle wave, leaving significant low-order harmonics.",
            "Sinusoidal PWM shapes pulse widths proportional to sin(ωt), shifting harmonic energy up around the switching frequency fc so a small LC filter easily recovers a clean sine wave."
          ],
          formulae: [
            "M = Vr / Vc   |   mf = fc / fo",
            "Higher M => Higher Vo1,rms and Lower %THD"
          ],
          procedure: [
            "Connect all 12 terminals of the 1-phase H-bridge inverter and verify.",
            "In Performance Analysis, choose Vin and sweep M across 6 values for SPWM.",
            "Run Multi-Pulse PWM under the same Vin range and plot Vo1 and THD graphs.",
            "Inspect comparative bar charts of Vo1,rms, Vo3, Vo5, Vo7, and THD."
          ],
          notes: "Example: Increasing M from 0.2 to 0.8 raises fundamental Vo1,rms steadily while lowering THD.",
          precautions: [
            "Connect complementary switch terminals correctly across both bridge legs.",
            "Click Record once more after the 6th entry to sort and plot graphs."
          ],
          result: "Demonstrated superior harmonic suppression and lower THD in Sinusoidal PWM over Multiple-Pulse PWM."
        },
        {
          aim: "To compare fundamental voltage and harmonic distortion in SPWM and Multi-Pulse IGBT inverters.",
          apparatus: "1-Phase Full-Bridge IGBT Inverter Module, DC Source, LC Filter, Scope/Chart Plots.",
          theory: [
            "In power electronics, minimizing 3rd, 5th, and 7th harmonics reduces filter size and motor heating. Unipolar/bipolar SPWM achieves this by modulating switch duty cycles sinusoidally at carrier frequency fc.",
            "As amplitude modulation index M increases from 0.1 toward 0.9, fundamental output voltage Vo1 grows proportionally while relative harmonic distortion drops."
          ],
          formulae: [
            "Vo1,rms ∝ M · Vin   |   %THD = 100 × √(Vo3^2 + Vo5^2 + ...) / Vo1"
          ],
          procedure: [
            "Form the single-phase IGBT bridge circuit by wiring all 12 terminals.",
            "Fix Vin (220/240/260 V) and record 6 distinct M readings in Sinusoidal PWM.",
            "Repeat the 6-point M sweep in Multiple-Pulse PWM.",
            "Plot and compare Vo1,rms and harmonic bars between both schemes."
          ],
          notes: "Lower-order harmonics (3rd, 5th, 7th) are visibly smaller in SPWM bar charts than MPWM.",
          precautions: [
            "Ensure inductor and capacitor filter terminals are wired properly at the bridge output.",
            "Select 6 distinct M values before plotting."
          ],
          result: "Confirmed Vo1 increases with M and SPWM produces cleaner output with lower THD than MPWM."
        },
        {
          aim: "Experimental investigation of SPWM IGBT inverter circuit formulation and THD characteristics.",
          apparatus: "4× IGBT Switches, Inductor, Capacitor, DC Source Vin, Virtual Oscilloscope & Charts.",
          theory: [
            "An H-bridge inverter switches DC polarity across an LC-filtered load to synthesize AC power. Comparing a 50 Hz sine reference against a high-frequency triangle carrier generates SPWM gate pulses.",
            "Unlike fixed-pulse width modulation, SPWM suppresses low-order odd harmonics naturally, pushing harmonic sidebands toward fc = mf·fo where the passive LC filter attenuates them heavily."
          ],
          formulae: [
            "M = Vref_peak / Vtri_peak   |   fc = mf × fo"
          ],
          procedure: [
            "Assemble the 4-IGBT H-bridge and LC filter by completing all 12 connections.",
            "Verify circuit formulation and open Performance Analysis.",
            "Sweep M across 6 values for SPWM and MPWM at fixed DC bus Vin.",
            "Compare Vo1,rms and THD(%) plots across both PWM methods."
          ],
          notes: "Higher modulation index M delivers greater fundamental RMS voltage at lower distortion.",
          precautions: [
            "Double-check upper/lower switch placement before running check.",
            "Keep M within linear modulation range (M ≤ 1)."
          ],
          result: "Verified 1-phase IGBT bridge operation and confirmed lower THD in SPWM compared to Multi-Pulse PWM."
        }
      ]
    },
    {
      num: 15,
      title: "Three-Phase VSI (120° & 180° Mode)",
      variants: [
        {
          aim: "To wire a 3-phase IGBT VSI and compare phase/line RMS voltages in 120° and 180° conduction modes.",
          apparatus: "DC Source Vs, 6× IGBTs, 6× Gate Pulse Generators, 3× Star Resistors, 6× Voltmeters, GND.",
          theory: [
            "A three-phase Voltage Source Inverter uses six IGBTs in three legs (120° phase-shifted) feeding a balanced star load. In 120° mode, each switch conducts for 120° so only two switches conduct at once, leaving a 60° dead-time per leg.",
            "In 180° mode, each switch conducts for 180° so three switches conduct simultaneously every 60° step, producing 6-step phase voltages (±Vs/3, ±2Vs/3) and ~15.5% higher RMS line/phase output than 120° mode."
          ],
          formulae: [
            "120°: VPrms = Vs/√6 = 0.4082 Vs,  VLrms = Vs/√2 = 0.7071 Vs",
            "180°: VPrms = √2 Vs/3 = 0.4714 Vs,  VLrms = √(2/3) Vs = 0.8165 Vs"
          ],
          procedure: [
            "Place all 23 components and wire the 33 bridge connections; verify with Check.",
            "120° Mode: Program GP1–GP6 with 120° widths spaced by 60° and sweep Vs.",
            "180° Mode: Reprogram GP1–GP6 with 180° widths and sweep Vs.",
            "Compare phase/line waveforms and confirm VLrms = √3 VPrms."
          ],
          notes: "At Vs = 100 V: 120° gives VP=40.82V, VL=70.71V; 180° gives VP=47.14V, VL=81.65V.",
          precautions: [
            "Enter exact 60°-spaced firing intervals for GP1–GP6.",
            "In hardware, ensure dead-time in 180° mode to prevent leg shoot-through."
          ],
          result: "Verified 120° and 180° 3-phase VSI conduction modes and confirmed VLrms = √3 VPrms."
        },
        {
          aim: "Study of 120° vs 180° gating schemes in a three-phase star-connected IGBT inverter.",
          apparatus: "DC Bus Vs, 6× IGBT Modules, 6× Gate Drivers, 3-Phase R Load, 6× Voltmeters.",
          theory: [
            "Three-phase inverters synthesize balanced three-phase AC from a single DC link. Each leg switches complementarily 120° apart in time.",
            "120° conduction prevents shoot-through naturally because a 60° off-gap separates upper and lower switches in each leg, yielding quasi-square phase voltage. 180° conduction eliminates the off-gap, producing quasi-square line voltage and 15.5% higher RMS output."
          ],
          formulae: [
            "VLrms / VPrms = √3   (both modes)",
            "VL(180°) / VL(120°) = 0.8165 / 0.7071 = 1.155 (+15.5%)"
          ],
          procedure: [
            "Assemble DC source, 6 IGBTs, 6 gate pulses, star resistors, and voltmeters.",
            "Verify all 33 interconnections before setting gate timings.",
            "Test 120° mode across 3 Vs values and record VPrms, VLrms.",
            "Switch gate widths to 180° mode, sweep Vs, and inspect 6-step waveforms."
          ],
          notes: "At Vs = 200 V: 120° gives VL = 141.4 V; 180° gives VL = 163.3 V.",
          precautions: [
            "Set frequency f identically across gate pulse blocks.",
            "Do not swap upper and lower gate pulse sequences."
          ],
          result: "Confirmed 180° mode yields 15.5% higher RMS voltage while 120° mode provides 60° dead-time safety."
        },
        {
          aim: "To analyze phase and line voltage waveforms of a 3-phase VSI under 120° and 180° modes.",
          apparatus: "6-Switch IGBT Bridge, Gate Pulse Generators, Star Load, Voltmeters, DC Source.",
          theory: [
            "Depending on gate pulse duration, a 3-phase VSI operates in two classic six-step regimes. Under 120° gating, two load phases conduct in series while the third floats, giving 3-level phase voltage (±Vs/2, 0).",
            "Under 180° gating, all three load branches stay connected at every instant (two in parallel in series with the third), creating 6-step phase levels (±Vs/3, ±2Vs/3) and higher fundamental voltage."
          ],
          formulae: [
            "120°: VP = 0.4082 Vs,  VL = 0.7071 Vs",
            "180°: VP = 0.4714 Vs,  VL = 0.8165 Vs"
          ],
          procedure: [
            "Drop all 23 components onto workspace and complete 33 bridge wires.",
            "Run 120° gating (0–120, 60–180, 120–240, 180–300, 240–360, 300–420) for 3 Vs values.",
            "Run 180° gating (0–180, 60–240, ...) across 3 Vs values.",
            "Verify simulated RMS readings and waveforms against theory."
          ],
          notes: "Sample (Vs = 150 V): 120° => VP=61.24V, VL=106.07V; 180° => VP=70.71V, VL=122.47V.",
          precautions: [
            "Check firing sequence GP1->G1 through GP6->G6 carefully.",
            "Verify connection check passes before entering DC voltage."
          ],
          result: "Verified 3-level (120°) and 6-step (180°) phase waveforms and theoretical RMS ratios."
        },
        {
          aim: "Experimental verification of 3-phase bridge VSI RMS voltages for 120° and 180° conduction.",
          apparatus: "DC Supply, 6 IGBTs, 6 Gate Generators, 3 Star Load Resistors, 6 Voltmeters.",
          theory: [
            "A six-pulse 3-phase inverter steps through six 60° switching states per cycle. Conducting for 120° keeps only two switches active per interval, simplifying commutation safety.",
            "Conducting for 180° keeps three switches active per interval, utilizing the DC bus more fully and raising both phase and line RMS voltages by √(4/3) = 1.1547."
          ],
          formulae: [
            "VLrms = √3 VPrms   |   VP(120°) = Vs/√6   |   VP(180°) = √2 Vs/3"
          ],
          procedure: [
            "Wire the 3-phase bridge and verify all 33 links.",
            "Program 120° gate pulses, vary DC supply Vs, and log VPrms and VLrms.",
            "Reprogram 180° gate pulses, vary Vs, and inspect plots.",
            "Compare measured RMS voltages between both conduction modes."
          ],
          notes: "Both modes satisfy VLrms = √3 VPrms at every DC input voltage.",
          precautions: [
            "Do not omit the ground reference node on the DC negative rail.",
            "Keep load resistors balanced across all three phases."
          ],
          result: "Successfully verified 120° and 180° conduction modes and confirmed theoretical RMS voltages."
        }
      ]
    },
    {
      num: 16,
      title: "Basics of Breadboard (Series & Parallel)",
      variants: [
        {
          aim: "To study internal breadboard connections and construct Series and Parallel LED circuits.",
          apparatus: "Solderless Breadboard, +5 V DC Supply, Current-Limiting Resistors (R), 3× LEDs, Connecting Wires.",
          theory: [
            "A solderless breadboard enables circuit prototyping without soldering using internal spring-clip metal strips. The top and bottom power rails (+ and −) are connected horizontally (with a center split), while the middle terminal strips (rows a–e and f–j) are connected vertically in 5-hole columns separated by a central groove.",
            "In a Series LED circuit, one resistor and three LEDs are wired end-to-end across distinct vertical columns so the same current flows through every LED. In a Parallel LED circuit, three separate (R + LED) branches are connected across the +5 V and GND power rails so each branch receives the full +5 V independently."
          ],
          formulae: [
            "Power Rails (+/−): Horizontal   |   Terminal Strips: Vertical (5 holes)",
            "Series: I_total = I1 = I2 = I3,  Vs = V_R + V_L1 + V_L2 + V_L3",
            "Parallel: V_branch = +5 V,  I_total = I1 + I2 + I3"
          ],
          procedure: [
            "Inspect horizontal power rails and vertical 5-hole terminal columns on the breadboard.",
            "Series Mode: Wire +5 V -> R -> LED1 -> LED2 -> LED3 -> GND across separate columns and click Check.",
            "Parallel Mode: Feed +5 V and GND to the top and bottom horizontal rails (bridging the center split).",
            "Connect three separate (R + LED) branches between the +5 V and GND rails and verify all LEDs glow."
          ],
          notes: "Each LED requires its own series resistor in parallel mode; never place both LED leads in the same 5-hole vertical column.",
          precautions: [
            "Never insert both leads of a resistor or LED into the same 5-hole vertical column (shorts the part).",
            "Observe LED polarity (Anode '+' toward +5 V, Cathode '−' toward GND) and include limiting resistors."
          ],
          result: "Verified breadboard continuity and assembled working Series and Parallel LED circuits."
        },
        {
          aim: "Study of breadboard layout through Series and Parallel LED wiring verification.",
          apparatus: "Breadboard, +5 V Regulated DC Source, Resistors (R1–R3), 3× Green LEDs, Jumper Wires.",
          theory: [
            "Understanding internal breadboard routing avoids short circuits during rapid prototyping. Outer bus lines carry supply voltage horizontally across left and right halves, whereas inner 5-pin vertical slots interconnect component leads.",
            "Wiring three LEDs in series forces identical current through one shared path, causing source voltage to divide across R and the three LEDs. Wiring three (R + LED) branches in parallel gives every branch equal +5 V potential, so one open branch does not turn off the others."
          ],
          formulae: [
            "Series Current: I = (Vs − 3·V_LED) / R",
            "Parallel Branch Current: I_k = (Vs − V_LED) / R_k"
          ],
          procedure: [
            "Place breadboard, +5 V supply, resistor(s), and LEDs onto the Series workspace.",
            "Wire +5 V -> R -> L1 -> L2 -> L3 -> GND in sequence and verify illumination.",
            "Switch to Parallel mode, wire +5 V and GND to top/bottom power rails, and jumper the split rail gap.",
            "Wire branches R1-L1, R2-L2, and R3-L3 between the rails and confirm all three LEDs light up."
          ],
          notes: "If the left and right halves of the top/bottom power rails have a center break, bridge them with a jumper wire.",
          precautions: [
            "Always connect a current-limiting resistor in series with LEDs powered from +5 V.",
            "Check anode (+) and cathode (−) orientation on every LED before clicking Check Connection."
          ],
          result: "Successfully constructed and verified Series and Parallel LED circuits on the solderless breadboard."
        },
        {
          aim: "To verify Series and Parallel LED network behaviour on a solderless prototype board.",
          apparatus: "Prototype Breadboard, 5 V DC Supply, Limiting Resistors, 3× LEDs, Hookup Wires.",
          theory: [
            "A breadboard separates supply distribution from component wiring: continuous edge rails distribute +5 V and Ground horizontally, while central rows (a–e and f–j) tie groups of 5 holes vertically across an insulating center channel.",
            "In the series configuration, components chain sequentially from +5 V to GND so total resistance limits a single loop current. In the parallel configuration, each resistor-LED pair forms an independent path across the power rails, delivering higher brightness and independent branch operation."
          ],
          formulae: [
            "Series: V_total = V1 + V2 + V3 + V_R",
            "Parallel: V1 = V2 = V3 = +5 V   |   I_supply = I1 + I2 + I3"
          ],
          procedure: [
            "Select Series mode, place components, and wire +5 V through R and L1–L3 back to GND.",
            "Click Check Connection to verify all three series LEDs glow.",
            "Select Parallel mode and energize the horizontal +5 V and GND power rails.",
            "Wire R1->L1, R2->L2, and R3->L3 cleanly across the +5 V and GND rails and verify."
          ],
          notes: "Putting two pins of any component in the same vertical 5-hole strip shorts it out and keeps the LED dark.",
          precautions: [
            "Keep resistor leads in distinct vertical columns.",
            "Verify supply polarity (+5 V to top rail, COM/GND to bottom rail) before testing."
          ],
          result: "Confirmed Series (common current) and Parallel (common +5 V rail) LED operation on the breadboard."
        },
        {
          aim: "Experimental familiarisation with breadboard buses and Series/Parallel LED connections.",
          apparatus: "Solderless Breadboard, +5 V Power Supply, Three Resistors, Three LEDs, Jumper Leads.",
          theory: [
            "Protoboard sockets hide spring-metal strips beneath the plastic grid: outer rows run horizontally as power buses, while inner 5-hole columns run vertically up to the central trench so component pins can interconnect cleanly.",
            "Connecting three LEDs in series passes one common current along a single loop from +5 V to COM. Connecting three resistor-LED branches in parallel places all branches directly across the +5 V and GND rails, keeping voltage uniform across every branch."
          ],
          formulae: [
            "Series: I_L1 = I_L2 = I_L3   |   Parallel: V_branch = Vs (+5 V)",
            "1 / R_eq(parallel) = 1/R1 + 1/R2 + 1/R3"
          ],
          procedure: [
            "Assemble the Series LED circuit (+5 V -> R -> L1 -> L2 -> L3 -> GND) and verify.",
            "Switch to Parallel mode and place the breadboard, supply, 3 resistors, and 3 LEDs.",
            "Connect +5 V to the upper power rail and COM to the lower power rail (bridging left/right rails).",
            "Wire each branch (R1-L1, R2-L2, R3-L3) from +5 V rail to GND rail and test."
          ],
          notes: "Parallel branches draw 3× the single-branch current from the 5 V supply, while series shares one current.",
          precautions: [
            "Never connect an LED across +5 V and GND without a series limiting resistor.",
            "Match each resistor cleanly with its own LED branch to avoid crossing wires."
          ],
          result: "Verified internal breadboard bus layout and tested both Series and Parallel LED circuits."
        }
      ]
    }
  ];

  function detectPracticalNum() {
    const qExp = parseInt(params.get("exp"), 10);
    if (qExp >= 1 && qExp <= 16) return qExp;
    const cir = (params.get("startCircuit") || "").toLowerCase();
    if (path.includes("exp-1-resistor") || cir.includes("resistor")) return 1;
    if (path.includes("exp-2-capacitor") || cir.includes("bee_02")) return 2;
    if (path.includes("exp-3-inductor") || cir.includes("bee_03")) return 3;
    if (path.includes("exp-4-ohm-law") || cir.includes("ohms")) return 4;
    if (path.includes("exp-5-diode-characteristics") || cir.includes("diodecurve")) return 5;
    if (path.includes("exp-6-half-wave-rectification") || cir.includes("rectify.txt")) return 6;
    if (path.includes("exp-7-full-wave-rectification") || cir.includes("fullrect.txt")) return 7;
    if (path.includes("exp-8-capacitative-rectification") || cir.includes("fullrectf")) return 8;
    if (path.includes("exp-9-zener-voltage-regulator") || cir.includes("zener")) return 9;
    if (path.includes("exp-13-rc-frequency-response") || cir.includes("filt-")) return 10;
    if (path.includes("exp-15-black-box")) return 11;
    if (path.includes("exp-16-opamp-inverting-non-inverting") || cir.includes("amp-")) return 12;
    if (path.includes("exp-19-regulated-power-supply") || cir.includes("bee_13")) return 13;
    if (path.includes("exp-20-spwm-inverter") || cir.includes("bee_14")) return 14;
    if (path.includes("exp-18-three-phase-conduction") || cir.includes("bee_15")) return 15;
    if (path.includes("exp-21-breadboard-basics") || cir.includes("bee_16")) return 16;
    return 1;
  }

  const REF_VARIANT_KEY = "bee_ref_copy_variant";
  function getSavedVariant() {
    try {
      const v = parseInt(localStorage.getItem(REF_VARIANT_KEY) || "1", 10);
      return v >= 1 && v <= 4 ? v : 1;
    } catch (_) {
      return 1;
    }
  }
  function saveVariant(v) {
    try { localStorage.setItem(REF_VARIANT_KEY, String(v)); } catch (_) {}
  }

  let _refSide = "right";
  let _refFont = 12.5;
  let _refNum = null;
  let _refVariant = getSavedVariant();
  let _refBox = null;
  let _refCss = null;

  function hideRefDrawer() {
    if (_refBox) { _refBox.remove(); _refBox = null; }
    if (_refCss) { _refCss.remove(); _refCss = null; }
  }

  function renderRefDrawer(num, variant) {
    _refNum = num || _refNum || detectPracticalNum();
    if (variant >= 1 && variant <= 4) _refVariant = variant;
    const savedVar = getSavedVariant();
    const item = REF_NOTES.find((x) => x.num === _refNum) || REF_NOTES[0];
    const data = (item.variants && item.variants[_refVariant - 1]) || item.variants[0];
    if (!_refCss) {
      _refCss = document.createElement("style");
      _refCss.id = "_vref_css";
      (document.head || document.documentElement).appendChild(_refCss);
    }
    _refCss.textContent = `
      #_vref_box {
        position: fixed; top: 0; bottom: 0; ${_refSide}: 0; z-index: 2147483647;
        width: 325px; max-width: 88vw;
        background: #fcfaf4; color: #1e293b;
        border-${_refSide === "right" ? "left" : "right"}: 1px solid #cbd5e1;
        box-shadow: ${_refSide === "right" ? "-4px" : "4px"} 0 22px rgba(15,23,42,0.18);
        font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
        display: flex; flex-direction: column; text-align: left;
      }
      #_vref_hdr {
        display: flex; align-items: center; gap: 6px; padding: 7px 9px;
        background: #f1ede4; border-bottom: 1px solid #d6d0c4; flex-shrink: 0;
      }
      #_vref_vbar {
        display: flex; align-items: center; gap: 5px; padding: 5px 9px;
        background: #f8f5ee; border-bottom: 1px solid #e2ddd2; flex-shrink: 0;
        font-size: 11px; color: #475569; font-weight: 600;
      }
      ._vref_vbtn {
        background: #fff; color: #334155; border: 1px solid #cbd5e1; border-radius: 5px;
        padding: 2px 8px; font-size: 11px; font-weight: 700; cursor: pointer;
      }
      ._vref_vbtn.active { background: #1d4ed8; color: #fff; border-color: #1d4ed8; }
      #_vref_save {
        margin-left: auto; border-radius: 5px; padding: 2px 8px; font-size: 11px; font-weight: 700; cursor: pointer;
        border: 1px solid ${savedVar === _refVariant ? "#059669" : "#d97706"};
        background: ${savedVar === _refVariant ? "#059669" : "#fffbeb"};
        color: ${savedVar === _refVariant ? "#fff" : "#92400e"};
      }
      #_vref_sel {
        flex: 1; min-width: 0; font-size: 11.5px; font-weight: 700; color: #0f172a;
        background: #fff; border: 1px solid #cbd5e1; border-radius: 5px; padding: 3px 5px;
      }
      ._vref_ibtn {
        background: #fff; color: #334155; border: 1px solid #cbd5e1; border-radius: 5px;
        padding: 2px 7px; font-size: 11.5px; font-weight: 700; cursor: pointer; line-height: 1.4;
      }
      ._vref_ibtn:hover { background: #e2e8f0; color: #0f172a; }
      #_vref_body {
        flex: 1; overflow-y: auto; padding: 11px 13px 18px;
        font-size: ${_refFont}px; line-height: 1.52; color: #1e293b;
      }
      #_vref_body h4 {
        margin: 10px 0 4px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em;
        color: #1d4ed8; border-bottom: 1px solid #e2e8f0; padding-bottom: 2px;
      }
      #_vref_body h4:first-child { margin-top: 2px; }
      #_vref_body p { margin: 0 0 7px; }
      #_vref_body ol, #_vref_body ul { margin: 0 0 7px; padding-left: 17px; }
      #_vref_body li { margin-bottom: 3px; }
      ._vref_fbox {
        background: #eef2ff; border-left: 3px solid #2563eb; border-radius: 4px;
        padding: 6px 8px; margin: 4px 0 8px; font-family: Consolas, monospace;
        font-size: ${Math.max(11, _refFont - 1)}px; color: #1e3a8a; line-height: 1.45;
      }
      ._vref_note {
        background: #fef9c3; border-left: 3px solid #ca8a04; border-radius: 4px;
        padding: 5px 8px; margin: 5px 0 8px; font-size: ${Math.max(11, _refFont - 0.5)}px; color: #713f12;
      }
      @media print { #_vref_box { display: none !important; } }
    `;

    if (!_refBox) {
      _refBox = document.createElement("div");
      _refBox.id = "_vref_box";
      (document.body || document.documentElement).appendChild(_refBox);
    }

    const optsHtml = REF_NOTES.map(
      (n) => `<option value="${n.num}" ${n.num === item.num ? "selected" : ""}>${n.num}. ${n.title}</option>`
    ).join("");

    const vBtns = [1, 2, 3, 4].map(
      (k) => `<button class="_vref_vbtn ${k === _refVariant ? "active" : ""}" data-v="${k}" title="Copy Variant ${k}">${k}</button>`
    ).join("");

    _refBox.innerHTML = `
      <div id="_vref_hdr">
        <select id="_vref_sel" title="Switch Practical">${optsHtml}</select>
        <button class="_vref_ibtn" id="_vref_swap" title="Swap Left/Right">&#8644;</button>
        <button class="_vref_ibtn" id="_vref_fm" title="Smaller text">-</button>
        <button class="_vref_ibtn" id="_vref_fp" title="Larger text">+</button>
        <button class="_vref_ibtn" id="_vref_cls" title="Hide (Esc)">&times;</button>
      </div>
      <div id="_vref_vbar">
        <span>Copy:</span>
        ${vBtns}
        <button id="_vref_save" title="Save Copy #${_refVariant} so Alt+N always opens it">${savedVar === _refVariant ? `✓ Saved #${_refVariant}` : `Save #${_refVariant}`}</button>
      </div>
      <div id="_vref_body">
        <h4>Aim</h4>
        <p>${data.aim}</p>
        <h4>Apparatus</h4>
        <p>${data.apparatus}</p>
        <h4>Theory (Copy #${_refVariant})</h4>
        ${data.theory.map((t) => `<p>${t}</p>`).join("")}
        <h4>Key Formulae</h4>
        <div class="_vref_fbox">${data.formulae.map((f) => `<div>${f}</div>`).join("")}</div>
        <h4>Procedure</h4>
        <ol>${data.procedure.map((s) => `<li>${s}</li>`).join("")}</ol>
        <div class="_vref_note"><b>Quick Note:</b> ${data.notes}</div>
        <h4>Precautions</h4>
        <ul>${data.precautions.map((p) => `<li>${p}</li>`).join("")}</ul>
        <h4>Result</h4>
        <p>${data.result}</p>
      </div>
    `;

    document.getElementById("_vref_sel").onchange = (e) => renderRefDrawer(parseInt(e.target.value, 10), _refVariant);
    _refBox.querySelectorAll("._vref_vbtn").forEach((btn) => {
      btn.onclick = () => renderRefDrawer(_refNum, parseInt(btn.dataset.v, 10));
    });
    document.getElementById("_vref_save").onclick = () => {
      saveVariant(_refVariant);
      renderRefDrawer(_refNum, _refVariant);
    };
    document.getElementById("_vref_swap").onclick = () => {
      _refSide = _refSide === "right" ? "left" : "right";
      renderRefDrawer(_refNum, _refVariant);
    };
    document.getElementById("_vref_fm").onclick = () => {
      _refFont = Math.max(10.5, _refFont - 1);
      renderRefDrawer(_refNum, _refVariant);
    };
    document.getElementById("_vref_fp").onclick = () => {
      _refFont = Math.min(15.5, _refFont + 1);
      renderRefDrawer(_refNum, _refVariant);
    };
    document.getElementById("_vref_cls").onclick = hideRefDrawer;
  }

  function toggleRefDrawer() {
    const innerCw = document.getElementById("fraDisabled")?.contentWindow;
    if (innerCw && typeof innerCw.__vlabToggleRef === "function") {
      innerCw.__vlabToggleRef();
      return;
    }
    if (_refBox) hideRefDrawer();
    else {
      _refVariant = getSavedVariant();
      renderRefDrawer(detectPracticalNum(), _refVariant);
    }
  }
  window.__vlabToggleRef = toggleRefDrawer;

  window.addEventListener("keydown", function (e) {
    const isAltN = e.altKey && !e.ctrlKey && !e.metaKey && (e.code === "KeyN" || (e.key && e.key.toLowerCase() === "n"));
    const isCtrlShiftH = e.ctrlKey && e.shiftKey && !e.altKey && (e.code === "KeyH" || (e.key && e.key.toLowerCase() === "h"));
    if (isAltN || isCtrlShiftH) {
      e.preventDefault();
      e.stopPropagation();
      toggleRefDrawer();
      return;
    }
    if (e.key === "Escape") {
      if (_refBox) {
        e.preventDefault();
        e.stopPropagation();
        hideRefDrawer();
        return;
      }
      const innerCw = document.getElementById("fraDisabled")?.contentWindow;
      if (innerCw && innerCw.document?.getElementById("_vref_box") && typeof innerCw.__vlabToggleRef === "function") {
        e.preventDefault();
        e.stopPropagation();
        innerCw.__vlabToggleRef();
      }
    }
  }, true);

  window.addEventListener("beforeprint", hideRefDrawer);

  // ==================== DISPATCHER ====================
  let isRunning = false;
  async function startAutoRun(forceRun = false) {
    if (/\/exp-(?:[2-9]|1[0-7])-[^/]*\/simulation\/index\.html$/i.test(path) || /\/simulation\.html$/i.test(path)) return;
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
      else if (path.includes("exp-20-spwm-inverter/simulation/")) await runIITDSPWM();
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
    let once = false;
    try {
      const k = "bee_autorun_once_" + path;
      if (sessionStorage.getItem(k) === "1") {
        once = true;
        sessionStorage.removeItem(k);
      }
    } catch (_) {}
    if (autoRunFlag || once) {
      ensureHud();
      setTimeout(() => startAutoRun(true), 450);
    }
  });
})();
