/**
 * Clean Application Controller — Three-Phase Inverter Lab
 */
import { computeMetrics, evaluateState, getStepIndex } from './sim-engine.js';
import { renderBridgeSchematic, renderEquivalentCircuit } from './schematic.js';
import { renderOscilloscope } from './scope.js';
import { createWiringController } from './wiring.js';

const state = {
  mode: 120,
  vs: 220,
  freq: 50,
  rLoad: 100,
  angleDeg: 30,
  playing: true,
  compare: false,
  scopeMode: 'split',
  hoverX: null,
  animTick: 0,
  tables: { 120: [], 180: [] },
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const schematicContainer = $('#schematic-container');
const eqMiniSvg = $('#eq-mini-svg');
const scopeCanvas = $('#scope-canvas');
const toastStack = $('#toast-stack');

function showToast(msg, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  toastStack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.22s ease';
    setTimeout(() => el.remove(), 240);
  }, 3200);
}

function fmtSigned(v) {
  const sign = v > 0.05 ? '+' : v < -0.05 ? '−' : '';
  return `${sign}${Math.abs(v).toFixed(1)} V`;
}

function buildStepStory(sim) {
  const vs = state.vs;
  const swText = sim.activeList.join(', ');
  const upNames = sim.upperPhases.map((p) => `Phase ${p}`).join(' & ');
  const lowNames = sim.lowerPhases.map((p) => `Phase ${p}`).join(' & ');

  if (state.mode === 120) {
    const fl = sim.floatingPhases[0];
    return `Switches ${swText} are ON: ${upNames} connects to +${vs} V and ${lowNames} connects to 0 V. Phase ${fl} floats open (0 A), so the two active resistors split ${vs} V equally (+${(vs / 2).toFixed(0)} V / −${(vs / 2).toFixed(0)} V).`;
  }
  return `Three switches (${swText}) are ON: ${upNames} connects to +${vs} V and ${lowNames} connects to 0 V. All three star resistors carry current in a 2-parallel + 1-series divider (Req = 3R/2).`;
}

// ==================== NAVIGATION ====================
$$('.nav-pill[data-view]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const view = btn.dataset.view;
    $$('.nav-pill[data-view]').forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
    $$('.view-panel').forEach((p) => p.classList.remove('active'));
    $(`#view-${view}`).classList.add('active');
    if (view === 'sim') drawAll();
  });
});

// ==================== CONTROLS ====================
function setMode(newMode) {
  state.mode = newMode;
  $$('.mode-btn[data-mode]').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.mode) === newMode);
  });
  $('#other-mode-lbl').textContent = newMode === 120 ? '180°' : '120°';
  drawAll();
}

$$('.mode-btn[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => setMode(Number(btn.dataset.mode)));
});

$('#slider-vs').addEventListener('input', (e) => {
  state.vs = Number(e.target.value);
  $('#lbl-vs').textContent = `${state.vs} V`;
  drawAll();
});

$('#slider-freq').addEventListener('input', (e) => {
  state.freq = Number(e.target.value);
  $('#lbl-freq').textContent = `${state.freq} Hz`;
  drawAll();
});

$('#slider-r').addEventListener('input', (e) => {
  state.rLoad = Number(e.target.value);
  $('#lbl-r').textContent = `${state.rLoad} Ω`;
  drawAll();
});

$('#chk-compare').addEventListener('change', (e) => {
  state.compare = e.target.checked;
  drawAll();
});

const btnPlay = $('#btn-play');
btnPlay.addEventListener('click', () => {
  state.playing = !state.playing;
  btnPlay.textContent = state.playing ? 'Pause' : 'Play';
  btnPlay.classList.toggle('btn-emerald', state.playing);
});

$$('.step-chip[data-step]').forEach((chip) => {
  chip.addEventListener('click', () => {
    const idx = Number(chip.dataset.step);
    state.playing = false;
    btnPlay.textContent = 'Play';
    btnPlay.classList.remove('btn-emerald');
    state.angleDeg = idx * 60 + 30;
    drawAll();
  });
});

// Scope channel pills
$$('.scope-pill[data-scope]').forEach((pill) => {
  pill.addEventListener('click', () => {
    state.scopeMode = pill.dataset.scope;
    $$('.scope-pill').forEach((p) => p.classList.toggle('active', p === pill));
    renderOscilloscope(scopeCanvas, state, state.scopeMode, state.hoverX);
  });
});

scopeCanvas.addEventListener('mousemove', (e) => {
  const rect = scopeCanvas.getBoundingClientRect();
  state.hoverX = e.clientX - rect.left;
  const info = renderOscilloscope(scopeCanvas, state, state.scopeMode, state.hoverX);
  if (info) {
    $('#scope-hover-bar').textContent =
      `θ = ${info.deg.toFixed(0)}° (${info.timeMs.toFixed(2)} ms)  |  VR=${fmtSigned(info.vrn)}  VY=${fmtSigned(info.vyn)}  VB=${fmtSigned(info.vbn)}  |  VRY=${fmtSigned(info.vry)}  VYB=${fmtSigned(info.vyb)}  VRB=${fmtSigned(info.vrb)}`;
  }
});

scopeCanvas.addEventListener('mouseleave', () => {
  state.hoverX = null;
  renderOscilloscope(scopeCanvas, state, state.scopeMode, null);
  $('#scope-hover-bar').textContent = 'Hover anywhere on the graph to read exact voltage & time.';
});

// ==================== QUICK CLICK-TO-EDIT MODAL ====================
const modal = $('#comp-modal');
let activeModal = null;

function openModal(type) {
  activeModal = type;
  const body = $('#modal-body');
  if (type === 'dc') {
    $('#modal-title').textContent = 'Set DC Bus Voltage (Vs)';
    body.innerHTML = `<div class="modal-field"><label for="m-vs">Voltage (20 – 300 V)</label><input id="m-vs" type="number" min="20" max="300" step="5" value="${state.vs}"/></div>`;
  } else if (type === 'gates') {
    $('#modal-title').textContent = 'Set Mode & Gate Frequency';
    body.innerHTML = `
      <div class="modal-field">
        <label for="m-mode">Conduction Mode</label>
        <select id="m-mode">
          <option value="120" ${state.mode === 120 ? 'selected' : ''}>120° Mode (2 switches ON, 60° dead-time)</option>
          <option value="180" ${state.mode === 180 ? 'selected' : ''}>180° Mode (3 switches ON, higher voltage)</option>
        </select>
      </div>
      <div class="modal-field"><label for="m-freq">Frequency (5 – 100 Hz)</label><input id="m-freq" type="number" min="5" max="100" step="5" value="${state.freq}"/></div>
    `;
  } else {
    $('#modal-title').textContent = 'Set Star Load Resistance (R)';
    body.innerHTML = `<div class="modal-field"><label for="m-r">Resistance per phase (20 – 300 Ω)</label><input id="m-r" type="number" min="20" max="300" step="10" value="${state.rLoad}"/></div>`;
  }
  modal.classList.add('open');
}

function closeModal() {
  modal.classList.remove('open');
  activeModal = null;
}

$('#modal-close').addEventListener('click', closeModal);
$('#modal-cancel').addEventListener('click', closeModal);
modal.addEventListener('click', (e) => {
  if (e.target === modal) closeModal();
});

$('#modal-save').addEventListener('click', () => {
  if (activeModal === 'dc') {
    state.vs = Math.min(300, Math.max(20, Number($('#m-vs').value) || 220));
    $('#slider-vs').value = String(state.vs);
    $('#lbl-vs').textContent = `${state.vs} V`;
  } else if (activeModal === 'gates') {
    state.freq = Math.min(100, Math.max(5, Number($('#m-freq').value) || 50));
    $('#slider-freq').value = String(state.freq);
    $('#lbl-freq').textContent = `${state.freq} Hz`;
    setMode(Number($('#m-mode').value) === 180 ? 180 : 120);
  } else {
    state.rLoad = Math.min(300, Math.max(20, Number($('#m-r').value) || 100));
    $('#slider-r').value = String(state.rLoad);
    $('#lbl-r').textContent = `${state.rLoad} Ω`;
  }
  closeModal();
  drawAll();
});

schematicContainer.addEventListener('click', (e) => {
  const hit = e.target.closest('[data-edit]');
  if (hit) openModal(hit.dataset.edit);
});

// ==================== OBSERVATION TABLES ====================
function renderTables() {
  [120, 180].forEach((m) => {
    const rows = state.tables[m];
    const tbody = $(`#tbl-${m} tbody`);
    $(`#count-${m}`).textContent = `${rows.length} / 6 rows`;

    if (rows.length === 0) {
      tbody.innerHTML = `<tr class="empty-row"><td colspan="5">${
        m === 120
          ? 'Click "+ Record Reading" above while in 120° Mode'
          : 'Switch to 180° Mode and click "+ Record Reading"'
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
      </tr>`
      )
      .join('');
  });
}

function recordReading(customVs = null) {
  const m = state.mode;
  const vs = customVs ?? state.vs;
  const rows = state.tables[m];

  if (rows.length >= 6) {
    showToast(`${m}° table already has 6 readings. Clear tables or switch mode.`, 'err');
    return false;
  }
  if (rows.some((r) => r.vs === vs && r.freq === state.freq)) {
    showToast(`Reading for Vs = ${vs} V (${state.freq} Hz) is already recorded. Slide Vs to log a new row.`, 'err');
    return false;
  }
  const met = computeMetrics(m, vs, state.rLoad);
  rows.push({ vs, freq: state.freq, vpRms: met.vpRms, vlRms: met.vlRms });
  renderTables();
  if (customVs === null) {
    showToast(`Recorded ${m}° Mode reading #${rows.length}: VPrms = ${met.vpRms.toFixed(2)} V, VLrms = ${met.vlRms.toFixed(2)} V`, 'ok');
  }
  return true;
}

$('#btn-add-reading').addEventListener('click', () => recordReading());

$('#btn-add-preset').addEventListener('click', () => {
  let added = 0;
  for (const s of [100, 160, 220]) {
    if (recordReading(s)) added++;
  }
  if (added > 0) showToast(`Added ${added} sample reading(s) to ${state.mode}° Mode table.`, 'ok');
  else showToast('Sample voltages already recorded or table full.', 'info');
});

$('#btn-clear-tables').addEventListener('click', () => {
  state.tables[120] = [];
  state.tables[180] = [];
  renderTables();
  showToast('Observation tables cleared.', 'info');
});

$('#btn-export-csv').addEventListener('click', () => {
  const lines = ['Mode,S.No,Vs (V),Freq (Hz),VP_rms (V),VL_rms (V)'];
  [120, 180].forEach((m) => {
    state.tables[m].forEach((r, i) => {
      lines.push(`${m} deg,${i + 1},${r.vs},${r.freq},${r.vpRms.toFixed(2)},${r.vlRms.toFixed(2)}`);
    });
  });
  if (lines.length === 1) {
    showToast('Record at least one reading before downloading CSV.', 'err');
    return;
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'three-phase-vsi-observations.csv';
  a.click();
  URL.revokeObjectURL(url);
  showToast('Downloaded observation CSV.', 'ok');
});

$('#btn-print').addEventListener('click', () => window.print());

$('#btn-reset-all').addEventListener('click', () => {
  state.vs = 220;
  state.freq = 50;
  state.rLoad = 100;
  state.angleDeg = 30;
  state.compare = false;
  state.tables[120] = [];
  state.tables[180] = [];
  $('#slider-vs').value = '220';
  $('#lbl-vs').textContent = '220 V';
  $('#slider-freq').value = '50';
  $('#lbl-freq').textContent = '50 Hz';
  $('#slider-r').value = '100';
  $('#lbl-r').textContent = '100 Ω';
  $('#chk-compare').checked = false;
  setMode(120);
  renderTables();
  showToast('Reset simulator to 220 V, 50 Hz, 100 Ω.', 'info');
});

// ==================== WIRING LAB ====================
const wiringCtrl = createWiringController({
  boardEl: $('#wiring-board'),
  checklistEl: $('#wire-groups-list'),
  progressLabelEl: $('#wire-progress-label'),
  progressFillEl: $('#wire-progress-fill'),
  statusTagEl: $('#wiring-status-tag'),
  onVerified: () => {},
  onToast: showToast,
});

$('#btn-check-wiring').addEventListener('click', () => wiringCtrl.checkCircuit());
$('#btn-hint-wire').addEventListener('click', () => wiringCtrl.highlightNext());
$('#btn-autowire').addEventListener('click', () => wiringCtrl.autoWireAll());
$('#btn-clear-wiring').addEventListener('click', () => wiringCtrl.clearAll());
$('#btn-launch-sim-from-wiring').addEventListener('click', () => {
  if (!wiringCtrl.isVerified() && !wiringCtrl.checkCircuit()) return;
  $$('.nav-pill[data-view]').forEach((b) =>
    b.setAttribute('aria-selected', String(b.dataset.view === 'sim'))
  );
  $$('.view-panel').forEach((p) => p.classList.remove('active'));
  $('#view-sim').classList.add('active');
  drawAll();
});

// ==================== RENDER LOOP ====================
function drawAll() {
  const sim = evaluateState({
    mode: state.mode,
    angleDeg: state.angleDeg,
    vs: state.vs,
    rLoad: state.rLoad,
  });
  const metrics = computeMetrics(state.mode, state.vs, state.rLoad);

  const degRound = Math.round(state.angleDeg) % 360;
  $('#angle-readout').textContent = `${degRound}° · Step ${sim.stepLabel}`;
  const stepIdx = getStepIndex(state.angleDeg);
  $$('.step-chip[data-step]').forEach((c) => {
    c.classList.toggle('active', Number(c.dataset.step) === stepIdx);
  });

  renderBridgeSchematic(schematicContainer, sim, state, state.animTick);
  renderEquivalentCircuit(eqMiniSvg, sim);

  $('#exp-step-badge').textContent = `STEP ${stepIdx + 1} · ${sim.stepRange} · ${sim.activeList.join(' & ')} ON`;
  $('#exp-story').textContent = buildStepStory(sim);
  $('#exp-kvl').textContent = sim.kvlText;

  $('#kpi-vp').textContent = `${metrics.vpRms.toFixed(2)} V`;
  $('#kpi-vp-sub').textContent =
    state.mode === 180 ? '(√2 / 3) Vs = 0.4714 Vs' : 'Vs / √6 = 0.4082 Vs';
  $('#kpi-vl').textContent = `${metrics.vlRms.toFixed(2)} V`;
  $('#kpi-vl-sub').textContent =
    state.mode === 180 ? '√(2/3) Vs = 0.8165 Vs' : 'Vs / √2 = 0.7071 Vs';
  $('#kpi-ip').textContent = `${metrics.ipRms.toFixed(2)} A`;
  $('#kpi-safety').textContent =
    state.mode === 120 ? '60° dead-time (Safe)' : '0° gap (Needs dead-time)';

  renderOscilloscope(scopeCanvas, state, state.scopeMode, state.hoverX);
}

let lastT = performance.now();
function tick(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;

  if (state.playing) {
    state.angleDeg = (state.angleDeg + dt * 36) % 360;
    state.animTick += dt * 26;
    if ($('#view-sim').classList.contains('active')) {
      drawAll();
    }
  }
  requestAnimationFrame(tick);
}

window.addEventListener('resize', () => {
  if ($('#view-sim').classList.contains('active')) {
    renderOscilloscope(scopeCanvas, state, state.scopeMode, state.hoverX);
  }
});

renderTables();
drawAll();
requestAnimationFrame(tick);
