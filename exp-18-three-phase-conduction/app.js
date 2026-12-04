/**
 * Application Controller — Three-Phase VSI Conduction Studio
 */
import { computeMetrics, evaluateState, getStepIndex } from './sim-engine.js';
import { renderBridgeSchematic, renderEquivalentCircuit } from './schematic.js';
import { renderOscilloscope } from './scope.js';
import { createWiringController } from './wiring.js';

const STEP_NAMES = ['I', 'II', 'III', 'IV', 'V', 'VI'];

const state = {
  mode: 120,
  vs: 220,
  freq: 50,
  rLoad: 100,
  angleDeg: 30,
  playing: true,
  speedMultiplier: 0.5,
  compare: false,
  scopeMode: 'all',
  hoverX: null,
  animTick: 0,
  tables: {
    120: [],
    180: [],
  },
};

// DOM References
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const schematicContainer = $('#schematic-container');
const eqMiniSvg = $('#eq-mini-svg');
const scopeCanvas = $('#scope-canvas');
const toastStack = $('#toast-stack');

function showToast(message, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  toastStack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, 3400);
}

function fmtSignedV(v) {
  const sign = v > 0.05 ? '+' : v < -0.05 ? '−' : '';
  return `${sign}${Math.abs(v).toFixed(1)} V`;
}

// ==================== VIEW NAVIGATION ====================
$$('.nav-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    const view = btn.dataset.view;
    $$('.nav-tab').forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
    $$('.view-panel').forEach((p) => p.classList.remove('active'));
    $(`#view-${view}`).classList.add('active');
    if (view === 'sim') {
      drawAll();
    }
  });
});

// ==================== CONTROL DECK BINDINGS ====================
function setMode(newMode) {
  state.mode = newMode;
  $$('.seg-btn[data-mode]').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.mode) === newMode);
  });
  drawAll();
}

$$('.seg-btn[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => setMode(Number(btn.dataset.mode)));
});

function bindParamPair(sliderSel, numSel, key, min, max) {
  const slider = $(sliderSel);
  const num = $(numSel);
  const update = (raw) => {
    let val = Number(raw);
    if (!Number.isFinite(val)) return;
    val = Math.min(max, Math.max(min, val));
    state[key] = val;
    slider.value = String(val);
    num.value = String(val);
    drawAll();
  };
  slider.addEventListener('input', (e) => update(e.target.value));
  num.addEventListener('change', (e) => update(e.target.value));
}

bindParamPair('#slider-vs', '#num-vs', 'vs', 20, 300);
bindParamPair('#slider-freq', '#num-freq', 'freq', 5, 100);
bindParamPair('#slider-r', '#num-r', 'rLoad', 10, 500);

$('#chk-compare').addEventListener('change', (e) => {
  state.compare = e.target.checked;
  drawAll();
});

// Play / Pause & Speed
const btnPlay = $('#btn-play');
btnPlay.addEventListener('click', () => {
  state.playing = !state.playing;
  btnPlay.textContent = state.playing ? 'Pause' : 'Play';
  btnPlay.classList.toggle('btn-emerald', state.playing);
});

const SPEEDS = [0.25, 0.5, 1.0];
$('#btn-speed').addEventListener('click', (e) => {
  const nextIdx = (SPEEDS.indexOf(state.speedMultiplier) + 1) % SPEEDS.length;
  state.speedMultiplier = SPEEDS[nextIdx];
  e.target.textContent = `${state.speedMultiplier}×`;
});

// Stepper Pills & Angle Scrubber
$$('.step-pill[data-step]').forEach((pill) => {
  pill.addEventListener('click', () => {
    const stepIdx = Number(pill.dataset.step);
    state.playing = false;
    btnPlay.textContent = 'Play';
    btnPlay.classList.remove('btn-emerald');
    state.angleDeg = stepIdx * 60 + 30;
    $('#slider-angle').value = String(state.angleDeg);
    drawAll();
  });
});

$('#slider-angle').addEventListener('input', (e) => {
  state.playing = false;
  btnPlay.textContent = 'Play';
  btnPlay.classList.remove('btn-emerald');
  state.angleDeg = Number(e.target.value);
  drawAll();
});

// Scope Channel Tabs
$$('.scope-tab[data-scope]').forEach((tab) => {
  tab.addEventListener('click', () => {
    state.scopeMode = tab.dataset.scope;
    $$('.scope-tab').forEach((t) => t.classList.toggle('active', t === tab));
    drawScopeOnly();
  });
});

// Oscilloscope Hover Cursor
scopeCanvas.addEventListener('mousemove', (e) => {
  const rect = scopeCanvas.getBoundingClientRect();
  state.hoverX = e.clientX - rect.left;
  const info = renderOscilloscope(scopeCanvas, state, state.scopeMode, state.hoverX);
  updateCursorReadout(info);
});

scopeCanvas.addEventListener('mouseleave', () => {
  state.hoverX = null;
  renderOscilloscope(scopeCanvas, state, state.scopeMode, null);
  $('#scope-hover-values').textContent = '—';
});

function updateCursorReadout(info) {
  if (!info) {
    $('#scope-hover-values').textContent = '—';
    return;
  }
  $('#scope-hover-values').textContent =
    `θ=${info.deg.toFixed(0)}° (${info.timeMs.toFixed(2)} ms) · VR=${fmtSignedV(info.vrn)} · VRY=${fmtSignedV(info.vry)} · VYB=${fmtSignedV(info.vyb)} · VRB=${fmtSignedV(info.vrb)}`;
}

// ==================== CLICK-TO-EDIT SCHEMATIC MODAL ====================
const modal = $('#comp-modal');
let activeModalType = null;

function openEditModal(type) {
  activeModalType = type;
  const body = $('#modal-body');
  if (type === 'dc') {
    $('#modal-title').textContent = 'Configure DC Bus Source (Vs)';
    body.innerHTML = `
      <div class="modal-field">
        <label for="m-vs">DC Voltage (20 – 300 V)</label>
        <input id="m-vs" type="number" min="20" max="300" step="5" value="${state.vs}" />
      </div>
    `;
  } else if (type === 'gates') {
    $('#modal-title').textContent = 'Configure Gate Pulses & Conduction Mode';
    body.innerHTML = `
      <div class="modal-field">
        <label for="m-mode">Conduction Mode</label>
        <select id="m-mode" style="width:100%;background:#090b10;color:#fff;border:1px solid rgba(255,255,255,0.2);border-radius:8px;padding:0.5rem;">
          <option value="120" ${state.mode === 120 ? 'selected' : ''}>120° Conduction Mode (2 switches ON, 60° dead-time)</option>
          <option value="180" ${state.mode === 180 ? 'selected' : ''}>180° Conduction Mode (3 switches ON, 0° dead-time)</option>
        </select>
      </div>
      <div class="modal-field">
        <label for="m-freq">Gate Pulse Frequency (5 – 100 Hz)</label>
        <input id="m-freq" type="number" min="5" max="100" step="5" value="${state.freq}" />
      </div>
    `;
  } else if (type === 'load') {
    $('#modal-title').textContent = 'Configure Star-Connected Load Resistors';
    body.innerHTML = `
      <div class="modal-field">
        <label for="m-r">Per-Phase Resistance R (10 – 500 Ω)</label>
        <input id="m-r" type="number" min="10" max="500" step="10" value="${state.rLoad}" />
      </div>
    `;
  }
  modal.classList.add('open');
}

function closeEditModal() {
  modal.classList.remove('open');
  activeModalType = null;
}

$('#modal-close').addEventListener('click', closeEditModal);
$('#modal-cancel').addEventListener('click', closeEditModal);
modal.addEventListener('click', (e) => {
  if (e.target === modal) closeEditModal();
});

$('#modal-save').addEventListener('click', () => {
  if (activeModalType === 'dc') {
    const v = Math.min(300, Math.max(20, Number($('#m-vs').value) || 220));
    state.vs = v;
    $('#slider-vs').value = String(v);
    $('#num-vs').value = String(v);
  } else if (activeModalType === 'gates') {
    const f = Math.min(100, Math.max(5, Number($('#m-freq').value) || 50));
    const m = Number($('#m-mode').value) === 180 ? 180 : 120;
    state.freq = f;
    $('#slider-freq').value = String(f);
    $('#num-freq').value = String(f);
    setMode(m);
  } else if (activeModalType === 'load') {
    const r = Math.min(500, Math.max(10, Number($('#m-r').value) || 100));
    state.rLoad = r;
    $('#slider-r').value = String(r);
    $('#num-r').value = String(r);
  }
  closeEditModal();
  drawAll();
  showToast('Simulation parameters updated.', 'ok');
});

schematicContainer.addEventListener('click', (e) => {
  const target = e.target.closest('[data-edit]');
  if (target) {
    openEditModal(target.dataset.edit);
  }
});

// ==================== OBSERVATION TABLES ====================
function renderTables() {
  [120, 180].forEach((m) => {
    const rows = state.tables[m];
    const tbody = $(`#tbl-${m} tbody`);
    $(`#count-${m}`).textContent = `${rows.length} / 6 rows`;

    if (rows.length === 0) {
      tbody.innerHTML = `<tr class="empty-row"><td colspan="6">${
        m === 120
          ? 'Click "+ Add Current Reading to Table" in 120° Mode'
          : 'Switch to 180° Mode and click "+ Add Current Reading"'
      }</td></tr>`;
      return;
    }

    tbody.innerHTML = rows
      .map(
        (r, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${r.vs}</td>
        <td>${r.freq}</td>
        <td>${r.vpRms.toFixed(2)}</td>
        <td>${r.vlRms.toFixed(2)}</td>
        <td>${r.ipRms.toFixed(2)}</td>
      </tr>`
      )
      .join('');
  });
}

function addCurrentReading(customVs = null) {
  const m = state.mode;
  const vs = customVs ?? state.vs;
  const rows = state.tables[m];

  if (rows.length >= 6) {
    showToast(`${m}° Conduction Mode table is full (max 6 rows). Clear tables or switch mode.`, 'err');
    return false;
  }

  const duplicate = rows.some(
    (r) => r.vs === vs && r.freq === state.freq && r.rLoad === state.rLoad
  );
  if (duplicate) {
    showToast(`Reading for Vs=${vs} V, f=${state.freq} Hz, R=${state.rLoad} Ω is already logged. Change Vs to add a new row.`, 'err');
    return false;
  }

  const met = computeMetrics(m, vs, state.rLoad);
  rows.push({
    vs,
    freq: state.freq,
    rLoad: state.rLoad,
    vpRms: met.vpRms,
    vlRms: met.vlRms,
    ipRms: met.ipRms,
  });
  renderTables();
  if (customVs === null) {
    showToast(`Added ${m}° Mode row #${rows.length}: VPrms=${met.vpRms.toFixed(2)} V, VLrms=${met.vlRms.toFixed(2)} V`, 'ok');
  }
  return true;
}

$('#btn-add-reading').addEventListener('click', () => addCurrentReading());

$('#btn-add-preset').addEventListener('click', () => {
  const samples = [100, 160, 220];
  let added = 0;
  for (const s of samples) {
    if (addCurrentReading(s)) added++;
  }
  if (added > 0) {
    showToast(`Populated ${added} sample row(s) in ${state.mode}° Mode table.`, 'ok');
  } else {
    showToast(`Sample rows already present or ${state.mode}° Mode table is full.`, 'info');
  }
});

$('#btn-clear-tables').addEventListener('click', () => {
  state.tables[120] = [];
  state.tables[180] = [];
  renderTables();
  showToast('Cleared observation tables.', 'info');
});

$('#btn-export-csv').addEventListener('click', () => {
  const lines = ['Mode,S.No,Vdc (V),Freq (Hz),R (Ohm),VP_rms (V),VL_rms (V),IP_rms (A)'];
  [120, 180].forEach((m) => {
    state.tables[m].forEach((r, idx) => {
      lines.push(
        `${m} deg,${idx + 1},${r.vs},${r.freq},${r.rLoad},${r.vpRms.toFixed(2)},${r.vlRms.toFixed(2)},${r.ipRms.toFixed(2)}`
      );
    });
  });
  if (lines.length === 1) {
    showToast('Add at least one reading before exporting CSV.', 'err');
    return;
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'three-phase-vsi-observation-tables.csv';
  a.click();
  URL.revokeObjectURL(url);
  showToast('Exported observation tables as CSV.', 'ok');
});

$('#btn-print').addEventListener('click', () => window.print());

$('#btn-reset-all').addEventListener('click', () => {
  state.mode = 120;
  state.vs = 220;
  state.freq = 50;
  state.rLoad = 100;
  state.angleDeg = 30;
  state.compare = false;
  state.tables[120] = [];
  state.tables[180] = [];
  $('#slider-vs').value = '220';
  $('#num-vs').value = '220';
  $('#slider-freq').value = '50';
  $('#num-freq').value = '50';
  $('#slider-r').value = '100';
  $('#num-r').value = '100';
  $('#slider-angle').value = '30';
  $('#chk-compare').checked = false;
  setMode(120);
  renderTables();
  showToast('Workspace reset to default 220 V, 50 Hz, 100 Ω.', 'info');
});

// ==================== WIRING LAB CONTROLLER ====================
const wiringCtrl = createWiringController({
  boardEl: $('#wiring-board'),
  checklistEl: $('#wire-groups-list'),
  progressLabelEl: $('#wire-progress-label'),
  progressFillEl: $('#wire-progress-fill'),
  statusTagEl: $('#wiring-status-tag'),
  onVerified: (ok) => {
    $('#wiring-badge-text').textContent = ok ? '33/33 Wired & Verified' : 'Circuit Active';
  },
  onToast: showToast,
});

$('#btn-check-wiring').addEventListener('click', () => wiringCtrl.checkCircuit());
$('#btn-hint-wire').addEventListener('click', () => wiringCtrl.highlightNext());
$('#btn-autowire').addEventListener('click', () => wiringCtrl.autoWireAll());
$('#btn-clear-wiring').addEventListener('click', () => wiringCtrl.clearAll());
$('#btn-launch-sim-from-wiring').addEventListener('click', () => {
  if (!wiringCtrl.isVerified()) {
    const ok = wiringCtrl.checkCircuit();
    if (!ok) return;
  }
  $$('.nav-tab').forEach((b) =>
    b.setAttribute('aria-selected', String(b.dataset.view === 'sim'))
  );
  $$('.view-panel').forEach((p) => p.classList.remove('active'));
  $('#view-sim').classList.add('active');
  drawAll();
});

// ==================== RENDER LOOP & SYNC ====================
function drawScopeOnly() {
  renderOscilloscope(scopeCanvas, state, state.scopeMode, state.hoverX);
}

function drawAll() {
  const sim = evaluateState({
    mode: state.mode,
    angleDeg: state.angleDeg,
    vs: state.vs,
    rLoad: state.rLoad,
  });
  const metrics = computeMetrics(state.mode, state.vs, state.rLoad);

  // Stepper & Angle Readout
  const roundedDeg = Math.round(state.angleDeg) % 360;
  $('#angle-readout').textContent = `${roundedDeg}° (Step ${sim.stepLabel})`;
  $('#slider-angle').value = String(roundedDeg);
  const stepIdx = getStepIndex(state.angleDeg);
  $$('.step-pill[data-step]').forEach((pill) => {
    pill.classList.toggle('active', Number(pill.dataset.step) === stepIdx);
  });

  // Schematic & Equivalent Network
  renderBridgeSchematic(schematicContainer, sim, state, state.animTick);
  renderEquivalentCircuit(eqMiniSvg, sim);

  // Step Explainer
  $('#exp-step-badge').textContent = `STEP ${sim.stepLabel} · ${sim.stepRange}`;
  $('#exp-switches').textContent = `Active (${metrics.conductingCount} ON): ${sim.activeList.join(', ')}`;
  $('#exp-topo').textContent = sim.eqTopology;
  $('#exp-kvl').textContent = sim.kvlText;

  // Instantaneous Meters
  $('#m-vr').textContent = fmtSignedV(sim.vrn);
  $('#m-vy').textContent = fmtSignedV(sim.vyn);
  $('#m-vb').textContent = fmtSignedV(sim.vbn);
  $('#m-vry').textContent = fmtSignedV(sim.vry);
  $('#m-vyb').textContent = fmtSignedV(sim.vyb);
  $('#m-vrb').textContent = fmtSignedV(sim.vrb);

  // RMS KPI Cards
  $('#kpi-vp').textContent = `${metrics.vpRms.toFixed(2)} V`;
  $('#kpi-vp-sub').textContent =
    state.mode === 180 ? '(√2 / 3) Vs = 0.4714 Vs' : 'Vs / √6 = 0.4082 Vs';
  $('#kpi-vl').textContent = `${metrics.vlRms.toFixed(2)} V`;
  $('#kpi-vl-sub').textContent =
    state.mode === 180 ? '√(2/3) Vs = 0.8165 Vs' : 'Vs / √2 = 0.7071 Vs';
  $('#kpi-ip').textContent = `${metrics.ipRms.toFixed(2)} A`;
  $('#kpi-power').textContent = `P₃φ = ${metrics.power3Ph.toFixed(1)} W (Req = ${metrics.reqLabel})`;
  $('#kpi-thd').textContent = `${metrics.thdPercent.toFixed(1)}%`;
  $('#kpi-safety').textContent =
    state.mode === 120
      ? '60° natural dead-time (Safe)'
      : '0° gap (Needs dead-time)';

  drawScopeOnly();
}

let lastFrameTime = performance.now();
function tick(now) {
  const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
  lastFrameTime = now;

  if (state.playing) {
    // Smooth educational sweep (~72°/s at 1× so students can observe each 60° step)
    state.angleDeg = (state.angleDeg + dt * 72 * state.speedMultiplier) % 360;
    state.animTick += dt * 42 * state.speedMultiplier;
    if ($('#view-sim').classList.contains('active')) {
      drawAll();
    }
  }
  requestAnimationFrame(tick);
}

window.addEventListener('resize', () => {
  if ($('#view-sim').classList.contains('active')) {
    drawScopeOnly();
  }
});

renderTables();
drawAll();
requestAnimationFrame(tick);
