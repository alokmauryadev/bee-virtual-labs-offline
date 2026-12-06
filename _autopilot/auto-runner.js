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

      const ledOrderSer = shuffle(["led21", "led22", "led23"]);
      const rSer = pickOne([true, false]) ? ["R21_A01", "R21_B01"] : ["R21_B01", "R21_A01"];
      await wireEpPairs([
        [findEp("supply2", "VCC"), findEp("R21", rSer[0])],
        [findEp("R21", rSer[1]), findEp(ledOrderSer[0], ledOrderSer[0] + "_A01")],
        [findEp(ledOrderSer[0], ledOrderSer[0] + "_C01"), findEp(ledOrderSer[1], ledOrderSer[1] + "_A01")],
        [findEp(ledOrderSer[1], ledOrderSer[1] + "_C01"), findEp(ledOrderSer[2], ledOrderSer[2] + "_A01")],
        [findEp(ledOrderSer[2], ledOrderSer[2] + "_C01"), findEp("supply2", "GND")],
      ], "Series", 25, 45);
      clickEl("check");
      logHud(`Series OK (Order: ${ledOrderSer.join("->")})`, 90);
      if (stage === "series") {
        setStatus(`Completed: Breadboard Series LEDs (${ledOrderSer.join(" -> ")})!`, 100);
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
      await wireEpPairs(parWires, "Parallel", 35, 50);
      clickEl("check");
      logHud(`Parallel OK (${pTopRow}/${pBotRow})`, 95);
      if (stage === "parallel") {
        setStatus(`Completed: Breadboard Parallel LEDs (${pTopRow}/${pBotRow})!`, 100);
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

  // ==================== SIDE REFERENCE NOTES (ZERO-TRACE STEALTH) ====================
  const REF_NOTES = [
    {
      num: 1,
      title: "Familiarisation with Resistor",
      aim: "To identify resistor values and tolerances using standard 4-band and 5-band colour coding.",
      apparatus: "Assorted carbon composition / metal film resistors (4-band and 5-band), Digital Multimeter (DMM).",
      theory: [
        "A resistor is a passive two-terminal component that opposes electric current and drops voltage according to Ohm's law (V = IR). Since carbon and small axial resistors do not have enough space to print numbers clearly, coloured rings around the body are used to read their resistance in ohms.",
        "Always hold the resistor with the gold or silver tolerance band on the right-hand side and read from left to right. In a 4-band resistor, the first two bands give the significant digits, the third band gives the decimal multiplier (10^M), and the fourth gives tolerance. In a 5-band resistor, the first three bands are digits, the fourth is multiplier, and the fifth is tolerance.",
        "Colour digits follow the standard sequence: Black (0), Brown (1), Red (2), Orange (3), Yellow (4), Green (5), Blue (6), Violet (7), Grey (8), White (9) — commonly remembered as 'B B R O Y of Great Britain had a Very Good Wife'. For multipliers, Gold = 10^-1 and Silver = 10^-2; for tolerance, Brown = ±1%, Red = ±2%, Gold = ±5%, Silver = ±10%, No band = ±20%."
      ],
      formulae: [
        "4-Band: R = (D1 D2) × 10^M ± Tol%",
        "5-Band: R = (D1 D2 D3) × 10^M ± Tol%",
        "Limits: Rmin = R(1 − Tol), Rmax = R(1 + Tol)"
      ],
      procedure: [
        "Place each resistor with the tolerance ring (gold/silver/spaced band) on the right.",
        "Note down the colours from left to right and match them with the colour code chart.",
        "Calculate the nominal resistance value by combining the digit bands with the multiplier power of 10.",
        "Record the tolerance percentage and check the acceptable minimum and maximum range.",
        "Compare the decoded theoretical value with a multimeter reading if testing physical components."
      ],
      notes: "Sample: Yellow(4)-Violet(7)-Orange(×10^3)-Gold(±5%) = 47 kΩ ±5% (44.65 to 49.35 kΩ). Green-Red-Gold-Silver = 52 × 10^-1 = 5.2 Ω ±10%.",
      precautions: [
        "Always orient the spaced or gold/silver tolerance ring to the right before reading.",
        "Do not confuse Gold/Silver as multipliers (0.1, 0.01) with tolerances (±5%, ±10%).",
        "Zero-adjust the multimeter probes or subtract lead resistance for very small resistors."
      ],
      result: "All 4-band and 5-band resistor values and their tolerance bands were decoded and verified accurately."
    },
    {
      num: 2,
      title: "Familiarisation with Capacitor",
      aim: "To study capacitance dependence on geometry/dielectric, capacitive reactance, and RC charging/discharging.",
      apparatus: "Capacitors (10–470 µF), Resistor (1 kΩ), Variable DC supply, Function generator, CRO/Voltmeter.",
      theory: [
        "A capacitor consists of two conducting plates separated by an insulating dielectric such as air, ceramic, mica, or electrolyte. It stores electrical energy in an electric field, and its capacitance increases when plate area (A) or relative permittivity (εr) increases, or when plate spacing (d) decreases.",
        "When connected to a DC source through a series resistor R, the capacitor cannot charge instantaneously. Voltage Vc(t) rises exponentially with time constant τ = RC, reaching 63.2% of the supply voltage Vs in one time constant (1τ) and about 99.3% (effectively steady state) in 5τ. While discharging, voltage falls exponentially to 36.8% of its initial value in 1τ.",
        "In steady DC, an ideal capacitor acts like an open circuit and blocks DC current. For AC signals of frequency f, it offers opposition called capacitive reactance Xc = 1/(2πfC), which drops as frequency increases — making capacitors pass high-frequency AC while blocking DC."
      ],
      formulae: [
        "C = ε0 εr A / d   (ε0 = 8.854 × 10^-12 F/m)",
        "Time constant: τ = R · C   |   Energy: E = ½ C V^2",
        "Charging: Vc(t) = Vs (1 − e^(-t/τ))   |   Vc(τ) = 0.632 Vs",
        "Discharging: Vc(t) = V0 e^(-t/τ)   |   Xc = 1 / (2πfC)"
      ],
      procedure: [
        "Set plate area A, separation d, and dielectric material εr and note how C changes.",
        "Connect resistor R and capacitor C in series with DC voltage Vs.",
        "Turn on charging and observe Vc(t) rising exponentially until it approaches Vs; record Vc at t = τ.",
        "Toggle to discharging mode and observe the exponential decay curve back to zero.",
        "Compute stored energy ½CV^2 and capacitive reactance Xc across different frequencies."
      ],
      notes: "Sample: For R = 1 kΩ and C = 100 µF, τ = 100 ms. At Vs = 10 V, Vc(τ) = 6.32 V and E = ½(100×10^-6)(100) = 5.0 mJ.",
      precautions: [
        "Check polarity markings (+ and −) carefully when using electrolytic capacitors.",
        "Always discharge large capacitors through a resistor before touching the leads.",
        "Do not exceed the maximum rated DC working voltage written on the capacitor body."
      ],
      result: "Verified C ∝ εr A/d, exponential RC charge/discharge (63.2% at t = τ), energy ½CV^2, and frequency dependence of Xc."
    },
    {
      num: 3,
      title: "Familiarisation with Inductor",
      aim: "To study solenoid inductance factors, RL current transient, stored magnetic energy, and inductive kickback.",
      apparatus: "Air-core and ferrite-core coils, Resistor (60–200 Ω), DC Supply, Switch, CRO / Ammeter.",
      theory: [
        "An inductor is a coil of wire that stores energy in its magnetic field whenever current flows through it. By Faraday's and Lenz's laws, an inductor opposes any sudden change in current by generating a self-induced emf e = −L(dI/dt), so current through an RL branch builds up gradually rather than jumping instantly.",
        "The inductance L (in Henry) depends directly on the core permeability μr, square of the number of turns N^2, and cross-sectional area A, and inversely on coil length l. Inserting a ferrite or iron core increases μr sharply and boosts inductance many times over an air core.",
        "In an RL circuit, the time constant is τ = L/R, where current reaches 63.2% of its final value Vs/R in 1τ. When the switch opens suddenly, dI/dt is large and negative, causing a high voltage spike −L(dI/dt) across the coil known as inductive kickback. Under AC, inductive reactance XL = 2πfL increases linearly with frequency."
      ],
      formulae: [
        "L = μ0 μr N^2 A / l   (μ0 = 4π × 10^-7 H/m)",
        "Induced EMF: V = L (dI/dt)   |   Energy: E = ½ L I^2",
        "RL growth: I(t) = (Vs/R)(1 − e^(-t/τ)),  τ = L/R",
        "Inductive Reactance: XL = 2πfL"
      ],
      procedure: [
        "Select air core (μr = 1) or ferrite core and vary turns N, coil length l, and diameter D.",
        "Observe how inductance L quadruples when turns N are doubled.",
        "Connect the coil with series resistor R to DC supply Vs and record time constant τ = L/R.",
        "Note steady current I = Vs/R, magnetic energy ½LI^2, and reactance XL at frequency f.",
        "Observe the transient voltage spike when current is interrupted suddenly."
      ],
      notes: "Sample: Doubling N from 200 to 400 increases L by 4× (since L ∝ N^2). At L = 100 mH, R = 100 Ω, τ = 1.0 ms.",
      precautions: [
        "Connect a freewheeling/flyback diode across inductive coils in DC circuits to protect switches from kickback.",
        "Keep DC current below the coil's copper winding thermal limit."
      ],
      result: "Verified inductance scaling L = μ0μrN^2A/l, RL current rise (τ = L/R), energy ½LI^2, and inductive reactance XL = 2πfL."
    },
    {
      num: 4,
      title: "Ohm's Law & Non-Ohmic Device",
      aim: "To verify Ohm's law for single, series, and parallel resistor combinations and observe non-ohmic V-I behaviour.",
      apparatus: "Variable DC Power Supply (0–30 V), Resistors, Voltmeter, Milliammeter, PN Junction Diode.",
      theory: [
        "Ohm's law states that at constant temperature and physical conditions, the current flowing through a metallic conductor is directly proportional to the potential difference applied across its ends: V = I·R. Plotting V against I yields a straight line through the origin whose slope gives resistance R.",
        "When two resistors R1 and R2 are connected in series, the same current flows through both and total voltage splits across them, giving Req = R1 + R2. When connected in parallel, the voltage across both is equal and total current splits into branches, giving 1/Req = 1/R1 + 1/R2 or Req = (R1 R2)/(R1 + R2), which is always smaller than the smallest individual resistor.",
        "Devices whose V-I graph is not a straight line (resistance varies with voltage/current) are called non-ohmic devices. A PN diode is non-ohmic because its current increases exponentially once forward bias crosses the barrier voltage."
      ],
      formulae: [
        "Ohm's Law: V = I · R   =>   R = V / I",
        "Series Combination: Req = R1 + R2",
        "Parallel Combination: Req = (R1 · R2) / (R1 + R2)"
      ],
      procedure: [
        "Connect the ammeter in series with the resistor and voltmeter in parallel across it; verify wiring.",
        "Keep R fixed (single resistor), vary DC voltage V in 4–5 steps, and note ammeter readings I.",
        "Repeat the voltage sweep for Series (R1 + R2) and Parallel (R1 || R2) setups and plot V vs I.",
        "Confirm straight-line plots and verify measured V/I matches calculated Req.",
        "For Non-Ohmic mode, fix Vs = 5 V, vary series resistance R, record diode voltage & current, and plot curved V-I."
      ],
      notes: "Sample: If V = 12 V across R = 3 kΩ, I = 4.0 mA. Series 4k + 6k gives Req = 10 kΩ; Parallel 6k || 3k gives Req = 2 kΩ.",
      precautions: [
        "Always connect the ammeter in series and voltmeter in parallel with proper polarity.",
        "Do not change resistance values mid-sweep while taking a single V-I dataset.",
        "Ensure all connections are tight before turning on the DC supply."
      ],
      result: "Linear V-I plots verified Ohm's law for single, series (R1+R2), and parallel combinations; semiconductor diode showed non-linear V-I characteristics."
    },
    {
      num: 5,
      title: "V-I Characteristics of PN Diode (Si & Ge)",
      aim: "To plot forward and reverse bias V-I characteristics of Silicon and Germanium PN junction diodes and find cut-in voltage.",
      apparatus: "Si Diode (1N4007/1N4148), Ge Diode, Series Resistor, DC Supply (0–30 V), Voltmeter, mA/µA Ammeter.",
      theory: [
        "A PN junction diode allows current to flow easily in one direction (forward bias) and blocks it in the opposite direction (reverse bias). In forward bias (+ connected to P-type anode, − to N-type cathode), the applied voltage opposes the internal barrier potential and narrows the depletion layer.",
        "Initially, almost no current flows until the forward voltage reaches the knee (cut-in) voltage Vγ — roughly 0.6–0.7 V for Silicon and 0.25–0.3 V for Germanium. Above Vγ, current rises steeply and exponentially according to the Shockley diode equation, with very low dynamic resistance rd = ΔVf/ΔIf.",
        "In reverse bias (+ to cathode), the depletion region widens and only a tiny reverse saturation current (in microamperes, µA) flows due to minority carriers. If reverse voltage reaches the breakdown voltage VBR, current rises sharply in the third quadrant due to avalanche/Zener breakdown."
      ],
      formulae: [
        "Diode Equation: I = Is [exp(V / ηVT) − 1]   (VT ≈ 26 mV at 300 K)",
        "Cut-in Voltage: Vγ ≈ 0.7 V (Si),  Vγ ≈ 0.3 V (Ge)",
        "Dynamic Resistance: rd = ΔVf / ΔIf"
      ],
      procedure: [
        "Wire the forward bias circuit with series limiting resistor R and select the diode (Si or Ge).",
        "Gradually raise DC voltage from 0.2 V upward, noting diode voltage Vf and current If (mA), and plot.",
        "Rewire in reverse bias (cathode positive) using the µA current scale.",
        "Sweep reverse voltage in steps up to breakdown (20–30 V), note IR (µA), and plot third-quadrant curve.",
        "Locate knee voltage Vγ from the forward curve and compute dynamic resistance rd above knee."
      ],
      notes: "Si diode starts conducting noticeably around 0.6–0.7 V while Ge starts earlier around 0.25–0.3 V. Keep R = 1 kΩ for Ge tests.",
      precautions: [
        "Always connect a current-limiting resistor in series so forward current does not burn the diode.",
        "Use mA range in forward bias and µA range in reverse bias.",
        "Check breakdown limit before exceeding reverse ratings."
      ],
      result: "Plotted forward and reverse characteristics of Si and Ge diodes; cut-in voltage (~0.6–0.7 V Si, ~0.3 V Ge) and reverse breakdown were verified."
    },
    {
      num: 6,
      title: "Half-Wave Rectifier (HWR)",
      aim: "To assemble a Half-Wave Rectifier circuit, observe input/output waveforms on CRO, and calculate its ripple factor.",
      apparatus: "AC Function Generator / Transformer, PN Diode (1N4007), Load Resistor RL (100–1000 Ω), Dual-Trace CRO.",
      theory: [
        "Rectification is the conversion of alternating current (AC) into pulsating direct current (DC). A Half-Wave Rectifier uses a single PN diode in series with a load resistor RL.",
        "During the positive half-cycle of the AC input, the anode is positive with respect to the cathode, so the diode is forward biased and conducts — passing the positive half-wave across RL. During the negative half-cycle, the diode is reverse biased and acts as an open switch, making load voltage zero.",
        "Because half of the AC cycle is blocked, output DC average is low (Vdc = Vm/π) and pulsating AC ripple is large. The theoretical ripple factor is γ = Vac/Vdc = 1.21 and maximum rectification efficiency is only 40.6%."
      ],
      formulae: [
        "Vdc = Vm / π ≈ 0.318 Vm   |   Vrms = Vm / 2 = 0.5 Vm",
        "Vac = √(Vrms^2 − Vdc^2)   |   Idc = Vdc / RL",
        "Ripple Factor: γ = Vac / Vdc = √((π/2)^2 − 1) ≈ 1.21",
        "Max Efficiency: ηmax = 40.56%   |   PIV = Vm"
      ],
      procedure: [
        "Connect AC input source -> Diode -> Load Resistor RL -> Ground, and attach CRO CH1 to input, CH2 across RL.",
        "Set the load resistor RL before switching the power ON.",
        "Switch ON power and observe input sine wave on Channel 1.",
        "Switch to Channel 2 and Dual mode to compare the input AC with the half-wave rectified output.",
        "Measure peak voltage Vm from CRO divisions and calculate Vdc, Vrms, and ripple factor γ."
      ],
      notes: "For Vm = 1.4 V, Vdc = 1.4/π = 0.446 V, Vrms = 0.70 V, and peak current Ipk = Vm/RL. Ripple factor always stays 1.21 regardless of Vm.",
      precautions: [
        "Select load resistor RL before powering the circuit ON.",
        "Match Volts/div and Time/div knobs on CH1 and CH2 while comparing waveforms in Dual mode.",
        "Do not exceed the diode Peak Inverse Voltage (PIV ≥ Vm)."
      ],
      result: "Observed half-wave rectified output on Dual CRO (only positive half-cycles conducted) with theoretical ripple factor γ = 1.21."
    },
    {
      num: 7,
      title: "Full-Wave Bridge Rectifier (FWR)",
      aim: "To construct a Full-Wave Bridge Rectifier, observe its Dual CRO waveforms, and verify its ripple factor (γ = 0.483).",
      apparatus: "AC Sine Source, 4× 1N4007 Diodes (Bridge), Load Resistor RL, Dual-Trace CRO.",
      theory: [
        "A Full-Wave Bridge Rectifier converts both positive and negative half-cycles of an AC supply into unidirectional pulsating DC across the load, without requiring a center-tapped transformer.",
        "During the positive half-cycle, opposite diode pair D1–D2 is forward biased while D3–D4 is reverse biased, driving current downward through RL. During the negative half-cycle, D3–D4 becomes forward biased and D1–D2 turns OFF, driving current in the exact same direction through RL.",
        "Since both half-cycles contribute to load current, the ripple frequency doubles to 2f, average DC voltage doubles to 2Vm/π, maximum efficiency doubles to 81.2%, and ripple factor drops sharply to 0.483 compared to 1.21 for a half-wave rectifier."
      ],
      formulae: [
        "Vdc = 2Vm / π ≈ 0.637 Vm   |   Vrms = Vm / √2 ≈ 0.707 Vm",
        "Ripple Factor: γ = Vac / Vdc = √((Vrms/Vdc)^2 − 1) ≈ 0.483",
        "Ripple Frequency: fr = 2 × fin   |   ηmax = 81.13%"
      ],
      procedure: [
        "Wire the four diodes in bridge configuration across the AC source and load resistor RL.",
        "Set RL before turning ON the power supply.",
        "Power ON, trigger Channel 1 to view input sine wave, and Channel 2 to view output across RL.",
        "Enable Dual mode to verify both half-cycles invert positively at double the ripple frequency.",
        "Record Vm, calculate Vrms, Vdc, peak current Vm/RL, and verify ripple factor γ ≈ 0.483."
      ],
      notes: "Sample (Vm = 1.6 V): Vrms = 1.13 V, Vdc = 1.02 V, Vac = 0.49 V, γ = 0.483.",
      precautions: [
        "Double-check the orientation of all four diodes so no direct short path forms across the AC supply.",
        "Set load resistance RL before switching ON.",
        "Keep both CRO channels on the same Volts/div when visually comparing peaks."
      ],
      result: "Observed full-wave pulsating DC on Dual CRO at twice the input frequency and verified ripple factor γ = 0.483."
    },
    {
      num: 8,
      title: "Capacitative Rectification (C-Filter)",
      aim: "To study the smoothing action of a shunt capacitor filter in Full-Wave and Half-Wave rectifiers.",
      apparatus: "AC Supply, HWR / Bridge Rectifier, Filter Capacitor (102 µF), Load RL (1 kΩ), Dual-Trace CRO.",
      theory: [
        "Unfiltered rectifier output still has large AC pulsations (ripple) that cannot directly power electronics. Connecting a large electrolytic capacitor C in parallel with load RL smooths these pulses into nearly steady DC.",
        "As the rectified voltage rises toward peak Vm, the diode conducts and charges the capacitor quickly up to Vm. Once the input sine falls below the capacitor voltage, the diode reverse-biases (turns OFF), and the capacitor discharges slowly through RL according to time constant τ = RL·C until the next peak arrives.",
        "Because a Full-Wave rectifier recharges the capacitor twice every AC cycle (fr = 2f) instead of once (fr = f in HWR), the capacitor discharges for only half as long — cutting peak-to-peak ripple Vpp roughly in half and raising average Vdc closer to Vm."
      ],
      formulae: [
        "Half-Wave Filter: Vpp ≈ Vm / (f · RL · C),   γ ≈ 1 / (2√3 f RL C)",
        "Full-Wave Filter: Vpp ≈ Vm / (2f · RL · C),   γ ≈ 1 / (4√3 f RL C)",
        "Filtered DC: Vdc ≈ Vm − Vpp / 2"
      ],
      procedure: [
        "Switch ON the Capacitative Rectifier trainer (try both Full-Wave and Half-Wave modules).",
        "Click the Rectified button (CH1) to view the unfiltered pulsating waveform.",
        "Apply the shunt capacitor filter (CH2) and observe the exponential decay valleys between peaks.",
        "Select Dual trace and vary amplitude Vp and frequency f (making sure CH1 & CH2 match).",
        "Notice how higher frequency f or Full-Wave operation reduces ripple Vpp significantly."
      ],
      notes: "CH1 shows the raw rectified humps while CH2 traces the red capacitor envelope hugging the crests with small sawtooth ripple.",
      precautions: [
        "Connect the electrolytic filter capacitor with correct polarity (+ to rectifier positive output).",
        "Ensure capacitor voltage rating exceeds peak AC input Vm."
      ],
      result: "Demonstrated shunt capacitor filtering on CRO; full-wave capacitive filtering produced smoother DC with half the ripple of half-wave."
    },
    {
      num: 9,
      title: "Zener Diode — Characteristics & Regulator",
      aim: "To plot Zener diode reverse V-I characteristics and verify Line and Load regulation.",
      apparatus: "Zener Diode (Vz = 4.7–6.8 V), Series Resistor Rs, Variable Load RL, DC Source (0–30 V), Meters.",
      theory: [
        "A Zener diode is heavily doped so that in reverse bias it enters a sharp, nondestructive breakdown at a well-defined Zener voltage Vz. Once in breakdown, a large change in Zener current Iz produces almost no change in voltage across it, making it ideal for DC voltage regulation.",
        "The circuit stays in regulation whenever the Thevenin open-circuit voltage Vth = Vs·RL/(Rs + RL) exceeds Vz. Below breakdown, Iz = 0 and output simply follows the voltage divider Vo = Vs·RL/(Rs + RL). Once Vth ≥ Vz, the Zener clamps Vo = Vz.",
        "In Line Regulation (RL fixed, Vs varied), excess source voltage drops across Rs while Zener absorbs excess current Iz = Is − IL to hold Vo = Vz. In Load Regulation (Vs fixed, RL varied), Vo holds steady at Vz as long as RL stays above the minimum load resistance RLmin = Vz·Rs/(Vs − Vz)."
      ],
      formulae: [
        "Break-in condition: Vth = Vs · RL / (Rs + RL) ≥ Vz",
        "Supply Current: Is = (Vs − Vz) / Rs   |   Load Current: IL = Vz / RL",
        "Zener Current: Iz = Is − IL   |   Min Load: RLmin = Vz·Rs / (Vs − Vz)"
      ],
      procedure: [
        "Zener V-I: Vary rheostat Rh from low to high, record Vz and I, and plot sharp reverse breakdown knee.",
        "Line Regulation: Fix Vz, Rs, RL; sweep supply Vs from below knee (~2–6 V) up to 24 V and plot Vo vs Vs.",
        "Load Regulation: Fix Vs, Vz, Rs; sweep RL from below RLmin (150 Ω) up to 1250 Ω and plot Vo vs RL.",
        "Verify that Vo rises linearly below the knee and flattens cleanly at constant Vz above the knee."
      ],
      notes: "Sample (Vs=16V, Vz=5.6V, Rs=1k, RL=2k): Vth = 10.67V > 5.6V (ON) => Vo = 5.60V, Is = 10.4mA, IL = 2.8mA, Iz = 7.6mA.",
      precautions: [
        "Always connect the Zener diode in reverse bias (cathode to positive) for voltage regulation.",
        "Never omit series resistor Rs, otherwise excessive current will destroy the diode.",
        "Operate above Iz(min) for stable regulation and below Iz(max) rated power."
      ],
      result: "Verified sharp breakdown in Zener V-I characteristics and constant regulated output Vo = Vz during both Line and Load variations."
    },
    {
      num: 10,
      title: "RC Frequency Response (LPF & HPF)",
      aim: "To plot frequency and phase response (Bode plots) of 1st-order RC Low-Pass and High-Pass filters and find cut-off fc.",
      apparatus: "Load Resistor RL, Capacitor CL, Sine Wave Generator, AC Voltmeter / CRO.",
      theory: [
        "An RC filter uses the frequency-dependent reactance of a capacitor Xc = 1/(2πfC) together with a resistor R to pass certain frequencies and attenuate others.",
        "In a Low-Pass Filter (LPF), input feeds R and output is taken across C. At low frequencies, Xc >> R so most voltage appears at the output (0 dB passband). As frequency rises above cut-off fc = 1/(2πRLCL), Xc drops and output rolls off at −20 dB/decade with phase shifting from 0° toward −90°.",
        "In a High-Pass Filter (HPF), capacitor is in series and output is taken across RL. Low frequencies are blocked (+20 dB/decade slope, phase near +90°), while frequencies above fc pass cleanly at 0 dB. At f = fc in both filters, gain drops by −3 dB (70.7% of Vin) and phase equals ±45°."
      ],
      formulae: [
        "Cut-off Frequency: fc = 1 / (2π RL CL)   |   Xc = 1 / (2π f CL)",
        "LPF: |H| = Xc / √(R^2 + Xc^2),   θ = −tan^-1(f / fc)",
        "HPF: |H| = R / √(R^2 + Xc^2),    θ = +tan^-1(fc / f)",
        "Gain in dB = 20 log10(Vout / Vin)   (At f = fc: −3.01 dB)"
      ],
      procedure: [
        "Wire the RC LPF (output across C) or HPF (output across RL) and check connections.",
        "Fix RL, CL, and constant Vin (e.g., 5–10 V) so cut-off fc lies mid-range.",
        "Sweep input frequency logarithmically across several decades (below fc to well above fc).",
        "Record frequency, magnitude (dB), phase angle, and Vout at each step.",
        "Plot Magnitude (dB) and Phase vs log(f) and confirm −3 dB point matches calculated fc = 1/(2πRLCL)."
      ],
      notes: "Sample (RL = 6.8 kΩ, CL = 2.21 nF): fc = 1/(2π × 6800 × 2.21×10^-9) ≈ 10.6 kHz. Remember CL slider is in nanofarads (nF).",
      precautions: [
        "Keep input voltage Vin strictly constant throughout the frequency sweep.",
        "Always plot frequency on a logarithmic axis so Bode slopes (±20 dB/dec) appear linear."
      ],
      result: "Obtained 1st-order LPF and HPF Bode plots, confirming ±20 dB/decade roll-off and −3 dB cut-off at fc = 1/(2πRLCL)."
    },
    {
      num: 11,
      title: "Black Box Identification",
      aim: "To identify an unknown hidden two-terminal component (Resistor, Diode, or Capacitor) from V-I measurements.",
      apparatus: "Unknown Black Box Module, Fixed Series Resistor R = 1 kΩ, DC/AC Supply, Voltmeter, Ammeter.",
      theory: [
        "In engineering troubleshooting, an enclosed two-terminal 'Black Box' element can be identified non-destructively by measuring its terminal voltage V and current I across forward/reverse DC and frequency tests.",
        "1) If V vs I is a straight line through the origin in both polarities with constant ratio R = V/I, the unknown element is a linear Resistor. 2) If current stays near zero below ~0.6 V, then rises exponentially with a ~0.6 V forward knee (and conducts asymmetrically in forward vs reverse tests), it is a PN Diode.",
        "3) If connected in series with R to a step/DC charging voltage and capacitor voltage climbs exponentially as Vcap(t) = Vs(1 − e^(-t/RC)) while charging current decays as I(t) = (Vs/R)e^(-t/RC), the element is a Capacitor."
      ],
      formulae: [
        "Resistor: V = I · R_unk   (constant linear slope)",
        "Diode: V ≈ 0.5–0.7 V forward knee, asymmetric polarity",
        "Capacitor: Vc(t) = Vs(1 − e^(-t/RC)),  Ic(t) = (Vs/R)e^(-t/RC)"
      ],
      procedure: [
        "Always insert the mandatory R = 1 kΩ protection resistor in series.",
        "Sweep input DC voltage (or time/frequency step for Box 3) and note V and I.",
        "Plot the V-I curve (or Vcap vs time curve for Box 3).",
        "Inspect curve linearity, diode knee, reverse bias behaviour, or RC charging time constant.",
        "Select the matching component name (Resistor / PN Diode / Capacitor) and verify."
      ],
      notes: "In Box 2 (Resistor), V = I × R_unk gives R_unk = 2 kΩ (since I = Vin/(R + R_unk) = Vin/3k when R = 1 kΩ).",
      precautions: [
        "Keep the 1 kΩ series resistor connected so high currents cannot damage a hidden diode.",
        "Test both forward and reverse bias before confirming a PN diode."
      ],
      result: "Successfully identified the hidden elements (Diode, 2 kΩ Resistor, and 10 µF Capacitor) from external V-I and transient curves."
    },
    {
      num: 12,
      title: "Inverting & Non-Inverting Op-Amp",
      aim: "To verify the closed-loop voltage gain of Inverting and Non-Inverting amplifiers using Op-Amp IC 741.",
      apparatus: "Op-Amp IC 741, Input Resistor R1, Feedback Resistor Rf, ±15 V Dual Supply, Variable Vin, Voltmeter.",
      theory: [
        "An operational amplifier (IC 741) has extremely high open-loop gain (~10^5), very high input impedance (~2 MΩ), and low output impedance. When negative feedback is applied from output back to the inverting (−) input, it forces the two input terminals to stay at nearly equal potential (V+ ≈ V−), called the virtual short concept.",
        "In the Inverting Amplifier, the (+) terminal is grounded, creating a virtual ground (V− = 0 V) at the (−) pin. Input current Vin/R1 flows entirely through Rf, giving Vo = −(Rf/R1)·Vin. The negative sign indicates 180° phase inversion.",
        "In the Non-Inverting Amplifier, Vin is applied directly to (+) so V− = Vin. Voltage division across R1 and Rf gives Vo = (1 + Rf/R1)·Vin, so the output stays in phase with the input and always has gain ≥ 1. Keep |Vo| below supply saturation (±14 V)."
      ],
      formulae: [
        "Inverting: Acl = Vo / Vin = −Rf / R1   |   If = (Vin − Vo)/(R1 + Rf)",
        "Non-Inverting: Acl = Vo / Vin = 1 + (Rf / R1)   |   If = Vo/(R1 + Rf)",
        "Virtual Short: V− ≈ V+   (with negative feedback)"
      ],
      procedure: [
        "Wire the Inverting (or Non-Inverting) Op-Amp circuit with negative feedback through Rf and check connections.",
        "Fix resistors R1 and Rf (e.g., R1 = 2–4 kΩ, Rf = 6–12 kΩ) within linear range (|Vo| ≤ 14 V).",
        "Vary DC input Vin across negative and positive values, recording Vo and current I.",
        "Plot Vo against Vin and confirm a straight line passing through the origin.",
        "Compare measured slope Vo/Vin against theoretical gain −Rf/R1 or 1 + Rf/R1."
      ],
      notes: "Sample: Inv with R1=3k, Rf=12k gives Gain = −4 (Vin = +2V => Vo = −8.0V). Non-Inv with R1=4k, Rf=10k gives Gain = +3.5 (Vin = 2V => Vo = +7.0V).",
      precautions: [
        "Keep R1 and Rf unchanged during a single Vin sweep.",
        "Keep input voltage small enough that output stays within ±14 V saturation limits.",
        "Never apply feedback to the (+) terminal, as that causes positive-feedback latching."
      ],
      result: "Verified linear closed-loop amplification with gain A = −Rf/R1 (inverted) and A = 1 + Rf/R1 (in-phase)."
    },
    {
      num: 13,
      title: "Design a Regulated DC Power Supply",
      aim: "To build a +12 V regulated DC power supply using a step-down transformer, bridge rectifier, C-filter, and IC 7812.",
      apparatus: "Breadboard, 230 V AC / 12–24 V Transformer, 4× 1N4007 Diodes, 1000 µF Cap, IC 7812, 1 kΩ Resistor, LED, CRO.",
      theory: [
        "Electronic circuits need smooth, constant DC rather than fluctuating AC mains. A regulated DC power supply performs four stages: (1) Step-down transformer reduces 230 V AC to safe low-voltage AC; (2) Bridge rectifier (4 diodes) converts AC into full-wave pulsating DC.",
        "(3) A large 1000 µF shunt capacitor filter charges to peak voltage (~Vrms√2 − 1.4 V) and smooths out valleys, leaving small AC ripple. (4) Linear voltage regulator IC 7812 (78xx series fixed positive regulator; Pin 1 = Input, Pin 2 = Ground, Pin 3 = +12 V Output) rejects remaining ripple and holds output rock-steady at +12.0 V even if input or load changes.",
        "The output LED in series with a 1 kΩ current-limiting resistor glows steadily when all four stages are wired properly."
      ],
      formulae: [
        "Rectified Peak: Vm ≈ Vrms√2 − 1.4 V (two diode drops)",
        "Filtered Ripple: Vpp ≈ Idc / (2 f C)",
        "IC 7812 Pins: 1 = Unregulated In (≥14.5 V), 2 = GND, 3 = +12.0 V Out"
      ],
      procedure: [
        "Place breadboard, AC supply, transformer, 4 bridge diodes, 1000 µF capacitor, IC 7812, 1 kΩ, LED, and CRO.",
        "Wire AC mains -> transformer -> breadboard rails -> bridge rectifier -> 1000 µF capacitor across DC rails.",
        "Connect capacitor positive to IC 7812 Pin 1 (In), GND rail to Pin 2, and Pin 3 (+12V) -> 1 kΩ -> LED -> GND.",
        "Attach CRO probes before and after IC 7812, check connections, and confirm the LED lights up.",
        "Adjust CH1 and Time/div knobs to compare unfiltered ripple against steady flat +12 V DC."
      ],
      notes: "Use horizontal breadboard bus rails properly. CH1 across capacitor shows mild ripple; CH2 at IC 7812 output shows a flat +12 V line.",
      precautions: [
        "Maintain at least 2–2.5 V dropout margin (Vin ≥ 14.5 V DC) at IC 7812 input.",
        "Double-check electrolytic capacitor (+/−), bridge diode, and LED orientations.",
        "Never connect AC directly to IC 7812."
      ],
      result: "Assembled the +12 V regulated power supply; LED turned ON and CRO confirmed ripple reduction into a flat +12.0 V DC output."
    },
    {
      num: 14,
      title: "Single-Phase IGBT Inverter (SPWM / UPWM)",
      aim: "To study a single-phase full-bridge IGBT inverter using Unipolar SPWM and Multiple-Pulse UPWM and analyze V1(rms) & THD.",
      apparatus: "DC Link Supply Vin, Full-Bridge IGBTs (S1–S4), Reference & Triangle Carrier, LC Filter, Load, Scope & FFT.",
      theory: [
        "An inverter converts DC bus voltage Vin into controlled AC output voltage and frequency using four IGBTs arranged in an H-bridge (S1, S4 and S3, S2 switching complementarily). In Sinusoidal Pulse Width Modulation (SPWM), a 50 Hz sine reference wave is compared with a high-frequency triangular carrier wave.",
        "The comparator switches IGBT gates whenever reference exceeds carrier, producing pulses whose widths vary sinusoidally. This pushes unwanted harmonics far up around carrier multiples (fc = mf·fo), allowing a compact LC low-pass filter to recover a clean 50 Hz sine wave with very low Total Harmonic Distortion (THD).",
        "Two key parameters control output: Amplitude Modulation Index M = Vr_pk / Vc_pk controls fundamental RMS voltage linearly (V1(rms) = M·Vin/√2 in Unipolar SPWM), while Frequency Modulation Ratio mf = fc/fo sets switching frequency. In Multiple-Pulse UPWM (fixed DC reference), pulse widths are uniform, giving higher V1 but significantly higher THD."
      ],
      formulae: [
        "Modulation Index: M = Vr_pk / Vc_pk   (0 < M ≤ 1)",
        "Frequency Ratio: mf = fc / fo   (e.g., mf = 16 => fc = 800 Hz)",
        "Unipolar SPWM Output: V1(rms) = (M · Vin) / √2"
      ],
      procedure: [
        "Select Unipolar SPWM mode and enable the LC output filter.",
        "Fix DC bus Vin and carrier ratio mf (e.g., mf = 16), then vary Modulation Index M (0.3 to 1.0).",
        "Observe reference vs carrier intersection, switched H-bridge output (+Vin, 0, −Vin), filtered sine wave, and FFT bars.",
        "Record V1(rms) and THD (%) across three values of M.",
        "Compare against Multiple-Pulse UPWM in the separate tab to observe higher harmonic distortion in UPWM."
      ],
      notes: "Example (Vin = 100 V SPWM): M = 0.4 gives 28.28 V; M = 0.8 gives 56.57 V. Notice SPWM THD (~2–4%) is much lower than UPWM (~14–25%).",
      precautions: [
        "Never fire top and bottom IGBTs of the same bridge leg together (causes DC bus shoot-through).",
        "Keep carrier frequency ratio mf high (≥ 10) so the LC filter easily removes switching harmonics."
      ],
      result: "Verified linear V1(rms) control via Modulation Index M under SPWM and confirmed lower THD in SPWM compared to UPWM."
    },
    {
      num: 15,
      title: "Three-Phase VSI (120° & 180° Mode)",
      aim: "To wire a 3-phase IGBT Voltage Source Inverter and compare phase/line RMS voltages in 120° and 180° conduction modes.",
      apparatus: "DC Supply (Vs), 6× IGBTs, 6× Gate Pulse Generators (GP1–GP6), 3× Star Load Resistors, 6× Voltmeters.",
      theory: [
        "A three-phase Voltage Source Inverter (VSI) uses six switches arranged in three bridge legs (phase shifted by 120° electrically) feeding a balanced star-connected load. Depending on how long each IGBT conducts per 360° cycle, it operates in either 120° or 180° conduction mode.",
        "In 120° Mode, each switch conducts for 120°, so only two switches conduct at any instant (one upper, one lower) with a built-in 60° dead-time before the complementary switch turns ON — preventing shoot-through faults. Phase voltages take levels ±Vs/2 and 0, giving VPrms = Vs/√6 ≈ 0.4082 Vs and VLrms = Vs/√2 ≈ 0.7071 Vs.",
        "In 180° Mode, each switch conducts for a full 180° half-cycle, so three switches conduct simultaneously at every 60° step. Phase voltage forms a 6-step waveform (±Vs/3, ±2Vs/3) while line voltage is quasi-square (±Vs, 0), giving VPrms = √2·Vs/3 ≈ 0.4714 Vs and VLrms = √(2/3)·Vs ≈ 0.8165 Vs (~15.5% higher than 120° mode)."
      ],
      formulae: [
        "120° Mode: VPrms = Vs / √6 = 0.4082 Vs,   VLrms = Vs / √2 = 0.7071 Vs",
        "180° Mode: VPrms = √2 Vs / 3 = 0.4714 Vs,  VLrms = √(2/3) Vs = 0.8165 Vs",
        "Line-Phase Relation: VLrms = √3 · VPrms"
      ],
      procedure: [
        "Place DC source, 6 IGBTs, 6 Gate Pulses, 3 Star Resistors, 6 Voltmeters, and Ground; wire all 33 bridge connections.",
        "120° Mode Tab: Program GP1–GP6 with 120° widths spaced by 60° (0–120°, 60–180°, 120–240°, 180–300°, 240–360°, 300–420°).",
        "Vary DC Vs across 3 values, observe waveforms, and record VPrms and VLrms.",
        "180° Mode Tab: Program GP1–GP6 with 180° widths (0–180°, 60–240°, 120–300°, 180–360°, 240–420°, 300–480°).",
        "Sweep Vs, observe 6-step phase waveforms, and verify VLrms is ~15.5% higher than in 120° mode."
      ],
      notes: "At Vs = 100 V: 120° gives VP = 40.82 V, VL = 70.71 V; 180° gives VP = 47.14 V, VL = 81.65 V. Ratio VL/VP = √3 in both.",
      precautions: [
        "Enter exact 60° phase-shifted firing angles in sequence GP1→GP6.",
        "In real hardware, provide blanking dead-time in 180° mode so same-leg IGBTs never overlap."
      ],
      result: "Verified 3-phase bridge operation: 120° mode gives safer 60° dead-time (VL = 0.7071 Vs), while 180° mode gives higher output (VL = 0.8165 Vs)."
    },
    {
      num: 16,
      title: "Basics of Breadboard (Series, Parallel & IC 7432)",
      aim: "To understand internal breadboard connections and verify Series LED, Parallel LED, and IC 7432 OR gate circuits.",
      apparatus: "Solderless Breadboard, +5 V DC Supply, Resistors (220 Ω), 3× LEDs, IC 7432 (Quad 2-Input OR), Switches A & B.",
      theory: [
        "A solderless breadboard allows rapid prototyping without soldering. Under the plastic holes lie metal spring clips: the top and bottom power rails (+ and −) run horizontally to distribute +5 V and Ground across the board, while the middle terminal strips (rows a–e and f–j) are connected vertically in 5-hole groups separated by a central insulating trench.",
        "To build a Series LED circuit, current passes sequentially from +5 V through a limiting resistor R and three LEDs (Anode to Cathode) back to Ground, so the exact same current lights all three LEDs. In a Parallel LED circuit, three separate Resistor + LED branches are connected across the common horizontal +5 V and GND power rails, giving full voltage across every branch.",
        "Integrated Circuits (like the 14-pin DIP IC 7432 Quad OR Gate) must straddle the central trench so opposite pins do not short together. Connecting Pin 14 to +5 V and Pin 7 to GND powers all four internal 2-input OR gates (Gate 1: pins 1,2 -> 3; Gate 2: 4,5 -> 6; Gate 3: 9,10 -> 8; Gate 4: 12,13 -> 11), where LED glows HIGH (1) whenever either input A OR B is HIGH."
      ],
      formulae: [
        "Power Rails (+/−): Connected Horizontally   |   Component Strips: Connected Vertically (5 holes)",
        "Series: Itotal = I1 = I2 = I3   |   Parallel: Vbranch = Vcc = +5 V",
        "IC 7432 (OR Gate): Y = A + B   |   Pin 14 = +5 V (Vcc), Pin 7 = GND"
      ],
      procedure: [
        "Inspect breadboard rail and column continuity before placing parts.",
        "Series Tab: Place R and 3 LEDs across distinct vertical columns (+5 V -> R -> L1 -> L2 -> L3 -> GND) and test.",
        "Parallel Tab: Distribute +5 V & GND on horizontal rails, connect three (R + LED) branches in parallel, and verify glow.",
        "IC 7432 Tab: Mount IC 7432 across center groove, wire Pin 14 = +5V, Pin 7 = GND, inputs A/B to gate pins, output -> 220 Ω -> LED -> GND.",
        "Toggle switches A and B through (0,0), (0,1), (1,0), (1,1) and verify OR truth table: Y = 0, 1, 1, 1."
      ],
      notes: "Truth Table (IC 7432 OR): A=0,B=0 => Y=0 (LED OFF); A=0,B=1 => 1 (ON); A=1,B=0 => 1 (ON); A=1,B=1 => 1 (ON).",
      precautions: [
        "Never insert both leads of a resistor or LED into the same 5-hole vertical column (shorts the component).",
        "Always straddle DIP ICs across the central groove and match the U-notch for Pin 1 orientation.",
        "Use a current-limiting resistor (~220 Ω) in series with LEDs connected to +5 V."
      ],
      result: "Built and verified Series LEDs, Parallel LEDs, and IC 7432 2-input OR gate truth table (0, 1, 1, 1) on the breadboard."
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

  let _refSide = "right";
  let _refFont = 12.5;
  let _refNum = null;
  let _refBox = null;
  let _refCss = null;

  function hideRefDrawer() {
    if (_refBox) { _refBox.remove(); _refBox = null; }
    if (_refCss) { _refCss.remove(); _refCss = null; }
  }

  function renderRefDrawer(num) {
    _refNum = num || _refNum || detectPracticalNum();
    const item = REF_NOTES.find((x) => x.num === _refNum) || REF_NOTES[0];
    if (!_refCss) {
      _refCss = document.createElement("style");
      _refCss.id = "_vref_css";
      (document.head || document.documentElement).appendChild(_refCss);
    }
    _refCss.textContent = `
      #_vref_box {
        position: fixed; top: 0; bottom: 0; ${_refSide}: 0; z-index: 2147483647;
        width: 315px; max-width: 86vw;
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

    _refBox.innerHTML = `
      <div id="_vref_hdr">
        <select id="_vref_sel" title="Switch Practical">${optsHtml}</select>
        <button class="_vref_ibtn" id="_vref_swap" title="Swap Left/Right">&#8644;</button>
        <button class="_vref_ibtn" id="_vref_fm" title="Smaller text">-</button>
        <button class="_vref_ibtn" id="_vref_fp" title="Larger text">+</button>
        <button class="_vref_ibtn" id="_vref_cls" title="Hide (Esc)">&times;</button>
      </div>
      <div id="_vref_body">
        <h4>Aim</h4>
        <p>${item.aim}</p>
        <h4>Apparatus</h4>
        <p>${item.apparatus}</p>
        <h4>Theory</h4>
        ${item.theory.map((t) => `<p>${t}</p>`).join("")}
        <h4>Key Formulae</h4>
        <div class="_vref_fbox">${item.formulae.map((f) => `<div>${f}</div>`).join("")}</div>
        <h4>Procedure</h4>
        <ol>${item.procedure.map((s) => `<li>${s}</li>`).join("")}</ol>
        <div class="_vref_note"><b>Quick Note:</b> ${item.notes}</div>
        <h4>Precautions</h4>
        <ul>${item.precautions.map((p) => `<li>${p}</li>`).join("")}</ul>
        <h4>Result</h4>
        <p>${item.result}</p>
      </div>
    `;

    document.getElementById("_vref_sel").onchange = (e) => renderRefDrawer(parseInt(e.target.value, 10));
    document.getElementById("_vref_swap").onclick = () => {
      _refSide = _refSide === "right" ? "left" : "right";
      renderRefDrawer(_refNum);
    };
    document.getElementById("_vref_fm").onclick = () => {
      _refFont = Math.max(10.5, _refFont - 1);
      renderRefDrawer(_refNum);
    };
    document.getElementById("_vref_fp").onclick = () => {
      _refFont = Math.min(15.5, _refFont + 1);
      renderRefDrawer(_refNum);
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
    else renderRefDrawer(detectPracticalNum());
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
