/**
 * Three-Phase Voltage Source Inverter (VSI) Physics Engine
 * Supports 120° and 180° Conduction Modes for balanced star-connected resistive loads.
 *
 * Bridge Topology:
 *   Leg R: S1 (top, 0°),   S4 (bottom, 180°)
 *   Leg Y: S3 (top, 120°), S6 (bottom, 300°)
 *   Leg B: S5 (top, 240°), S2 (bottom, 60°)
 *
 * Firing order: S1 (0°) -> S2 (60°) -> S3 (120°) -> S4 (180°) -> S5 (240°) -> S6 (300°)
 */

export const SWITCH_CONFIG = [
  { id: 'S1', gp: 'GP1', phase: 'R', position: 'upper', start120: 0, end120: 120, start180: 0, end180: 180 },
  { id: 'S2', gp: 'GP2', phase: 'B', position: 'lower', start120: 60, end120: 180, start180: 60, end180: 240 },
  { id: 'S3', gp: 'GP3', phase: 'Y', position: 'upper', start120: 120, end120: 240, start180: 120, end180: 300 },
  { id: 'S4', gp: 'GP4', phase: 'R', position: 'lower', start120: 180, end120: 300, start180: 180, end180: 360 },
  { id: 'S5', gp: 'GP5', phase: 'B', position: 'upper', start120: 240, end120: 360, start180: 240, end180: 420 },
  { id: 'S6', gp: 'GP6', phase: 'Y', position: 'lower', start120: 300, end120: 420, start180: 300, end180: 480 },
];

/**
 * Normalizes an angle in degrees to [0, 360).
 * @param {number} deg
 * @returns {number}
 */
export function normalizeDeg(deg) {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

/**
 * Checks whether a switch is ON at normalized angle deg [0, 360).
 * Handles wrap-around intervals like 240°–420° or 300°–480°.
 * @param {number} deg
 * @param {number} start
 * @param {number} end
 * @returns {boolean}
 */
export function isSwitchOnAt(deg, start, end) {
  const d = normalizeDeg(deg);
  const s = normalizeDeg(start);
  const span = end - start;
  const dist = normalizeDeg(d - s);
  return dist >= 0 && dist < span;
}

/**
 * Returns the 0-based 60° step index (0..5) for angle deg.
 * @param {number} deg
 * @returns {number}
 */
export function getStepIndex(deg) {
  return Math.floor(normalizeDeg(deg) / 60) % 6;
}

/**
 * Returns complete analytical state for a given mode (120 or 180), angle (deg), Vs (V), and R (Ohm).
 * @param {{ mode: 120|180, angleDeg: number, vs: number, rLoad: number }} params
 */
export function evaluateState({ mode, angleDeg, vs, rLoad }) {
  const step = getStepIndex(angleDeg);
  const theta = normalizeDeg(angleDeg);

  // Active switch map
  const switches = {};
  const activeList = [];
  for (const sw of SWITCH_CONFIG) {
    const start = mode === 120 ? sw.start120 : sw.start180;
    const end = mode === 120 ? sw.end120 : sw.end180;
    const on = isSwitchOnAt(theta, start, end);
    switches[sw.id] = on;
    if (on) activeList.push(sw.id);
  }

  let vrn, vyn, vbn;
  let poleR, poleY, poleB, vNeutral;
  let eqTopology, kvlText;

  if (mode === 180) {
    // Three switches conduct simultaneously in every 60° interval
    const table180 = [
      {
        // Step I: 0-60: S1 (R+), S5 (B+), S6 (Y-)
        vrn: vs / 3, vyn: (-2 * vs) / 3, vbn: vs / 3,
        poleR: vs, poleY: 0, poleB: vs, vNeutral: (2 * vs) / 3,
        eqTopology: 'Upper pair (RR ∥ RB) in series with lower leg (RY)',
        kvlText: 'Req = R/2 + R = 3R/2  ⇒  VY = −(R / 1.5R)·Vs = −2Vs/3,  VR = VB = +Vs/3',
        upperPhases: ['R', 'B'], lowerPhases: ['Y'], floatingPhases: [],
      },
      {
        // Step II: 60-120: S1 (R+), S6 (Y-), S2 (B-)
        vrn: (2 * vs) / 3, vyn: -vs / 3, vbn: -vs / 3,
        poleR: vs, poleY: 0, poleB: 0, vNeutral: vs / 3,
        eqTopology: 'Upper leg (RR) in series with lower pair (RY ∥ RB)',
        kvlText: 'Req = R + R/2 = 3R/2  ⇒  VR = +(R / 1.5R)·Vs = +2Vs/3,  VY = VB = −Vs/3',
        upperPhases: ['R'], lowerPhases: ['Y', 'B'], floatingPhases: [],
      },
      {
        // Step III: 120-180: S1 (R+), S3 (Y+), S2 (B-)
        vrn: vs / 3, vyn: vs / 3, vbn: (-2 * vs) / 3,
        poleR: vs, poleY: vs, poleB: 0, vNeutral: (2 * vs) / 3,
        eqTopology: 'Upper pair (RR ∥ RY) in series with lower leg (RB)',
        kvlText: 'Req = R/2 + R = 3R/2  ⇒  VB = −(R / 1.5R)·Vs = −2Vs/3,  VR = VY = +Vs/3',
        upperPhases: ['R', 'Y'], lowerPhases: ['B'], floatingPhases: [],
      },
      {
        // Step IV: 180-240: S3 (Y+), S4 (R-), S2 (B-)
        vrn: -vs / 3, vyn: (2 * vs) / 3, vbn: -vs / 3,
        poleR: 0, poleY: vs, poleB: 0, vNeutral: vs / 3,
        eqTopology: 'Upper leg (RY) in series with lower pair (RR ∥ RB)',
        kvlText: 'Req = R + R/2 = 3R/2  ⇒  VY = +(R / 1.5R)·Vs = +2Vs/3,  VR = VB = −Vs/3',
        upperPhases: ['Y'], lowerPhases: ['R', 'B'], floatingPhases: [],
      },
      {
        // Step V: 240-300: S3 (Y+), S5 (B+), S4 (R-)
        vrn: (-2 * vs) / 3, vyn: vs / 3, vbn: vs / 3,
        poleR: 0, poleY: vs, poleB: vs, vNeutral: (2 * vs) / 3,
        eqTopology: 'Upper pair (RY ∥ RB) in series with lower leg (RR)',
        kvlText: 'Req = R/2 + R = 3R/2  ⇒  VR = −(R / 1.5R)·Vs = −2Vs/3,  VY = VB = +Vs/3',
        upperPhases: ['Y', 'B'], lowerPhases: ['R'], floatingPhases: [],
      },
      {
        // Step VI: 300-360: S5 (B+), S4 (R-), S6 (Y-)
        vrn: -vs / 3, vyn: -vs / 3, vbn: (2 * vs) / 3,
        poleR: 0, poleY: 0, poleB: vs, vNeutral: vs / 3,
        eqTopology: 'Upper leg (RB) in series with lower pair (RR ∥ RY)',
        kvlText: 'Req = R + R/2 = 3R/2  ⇒  VB = +(R / 1.5R)·Vs = +2Vs/3,  VR = VY = −Vs/3',
        upperPhases: ['B'], lowerPhases: ['R', 'Y'], floatingPhases: [],
      },
    ];
    const row = table180[step];
    ({ vrn, vyn, vbn, poleR, poleY, poleB, vNeutral, eqTopology, kvlText } = row);
    var { upperPhases, lowerPhases, floatingPhases } = row;
  } else {
    // 120° Conduction Mode: 2 switches conduct per 60° step, 1 phase floats
    const table120 = [
      {
        // Step I: 0-60: S1 (R+), S6 (Y-) — B floats
        vrn: vs / 2, vyn: -vs / 2, vbn: 0,
        poleR: vs, poleY: 0, poleB: vs / 2, vNeutral: vs / 2,
        eqTopology: 'RR in series with RY (RB floating / open-circuited)',
        kvlText: 'Req = R + R = 2R  ⇒  VR = +Vs/2,  VY = −Vs/2,  VB = 0 V (IB = 0)',
        upperPhases: ['R'], lowerPhases: ['Y'], floatingPhases: ['B'],
      },
      {
        // Step II: 60-120: S1 (R+), S2 (B-) — Y floats
        vrn: vs / 2, vyn: 0, vbn: -vs / 2,
        poleR: vs, poleY: vs / 2, poleB: 0, vNeutral: vs / 2,
        eqTopology: 'RR in series with RB (RY floating / open-circuited)',
        kvlText: 'Req = R + R = 2R  ⇒  VR = +Vs/2,  VB = −Vs/2,  VY = 0 V (IY = 0)',
        upperPhases: ['R'], lowerPhases: ['B'], floatingPhases: ['Y'],
      },
      {
        // Step III: 120-180: S3 (Y+), S2 (B-) — R floats
        vrn: 0, vyn: vs / 2, vbn: -vs / 2,
        poleR: vs / 2, poleY: vs, poleB: 0, vNeutral: vs / 2,
        eqTopology: 'RY in series with RB (RR floating / open-circuited)',
        kvlText: 'Req = R + R = 2R  ⇒  VY = +Vs/2,  VB = −Vs/2,  VR = 0 V (IR = 0)',
        upperPhases: ['Y'], lowerPhases: ['B'], floatingPhases: ['R'],
      },
      {
        // Step IV: 180-240: S3 (Y+), S4 (R-) — B floats
        vrn: -vs / 2, vyn: vs / 2, vbn: 0,
        poleR: 0, poleY: vs, poleB: vs / 2, vNeutral: vs / 2,
        eqTopology: 'RY in series with RR (RB floating / open-circuited)',
        kvlText: 'Req = R + R = 2R  ⇒  VY = +Vs/2,  VR = −Vs/2,  VB = 0 V (IB = 0)',
        upperPhases: ['Y'], lowerPhases: ['R'], floatingPhases: ['B'],
      },
      {
        // Step V: 240-300: S5 (B+), S4 (R-) — Y floats
        vrn: -vs / 2, vyn: 0, vbn: vs / 2,
        poleR: 0, poleY: vs / 2, poleB: vs, vNeutral: vs / 2,
        eqTopology: 'RB in series with RR (RY floating / open-circuited)',
        kvlText: 'Req = R + R = 2R  ⇒  VB = +Vs/2,  VR = −Vs/2,  VY = 0 V (IY = 0)',
        upperPhases: ['B'], lowerPhases: ['R'], floatingPhases: ['Y'],
      },
      {
        // Step VI: 300-360: S5 (B+), S6 (Y-) — R floats
        vrn: 0, vyn: -vs / 2, vbn: vs / 2,
        poleR: vs / 2, poleY: 0, poleB: vs, vNeutral: vs / 2,
        eqTopology: 'RB in series with RY (RR floating / open-circuited)',
        kvlText: 'Req = R + R = 2R  ⇒  VB = +Vs/2,  VY = −Vs/2,  VR = 0 V (IR = 0)',
        upperPhases: ['B'], lowerPhases: ['Y'], floatingPhases: ['R'],
      },
    ];
    const row = table120[step];
    ({ vrn, vyn, vbn, poleR, poleY, poleB, vNeutral, eqTopology, kvlText } = row);
    var { upperPhases, lowerPhases, floatingPhases } = row;
  }

  const vry = vrn - vyn;
  const vyb = vyn - vbn;
  const vrb = vrn - vbn; // Note: V_BR = -V_RB

  const ir = vrn / rLoad;
  const iy = vyn / rLoad;
  const ib = vbn / rLoad;

  return {
    mode,
    step,
    stepLabel: ['I', 'II', 'III', 'IV', 'V', 'VI'][step],
    stepRange: `${step * 60}°–${(step + 1) * 60}°`,
    theta,
    switches,
    activeList,
    upperPhases,
    lowerPhases,
    floatingPhases,
    eqTopology,
    kvlText,
    vrn,
    vyn,
    vbn,
    vry,
    vyb,
    vrb,
    vbr: -vrb,
    poleR,
    poleY,
    poleB,
    vNeutral,
    ir,
    iy,
    ib,
  };
}

/**
 * Computes exact theoretical steady-state metrics for given mode, Vs, and R.
 * @param {120|180} mode
 * @param {number} vs
 * @param {number} rLoad
 */
export function computeMetrics(mode, vs, rLoad) {
  const vpRms = mode === 180 ? (Math.SQRT2 / 3) * vs : vs / Math.sqrt(6);
  const vlRms = mode === 180 ? Math.sqrt(2 / 3) * vs : vs / Math.SQRT2;
  const ipRms = vpRms / rLoad;
  const power3Ph = 3 * ipRms * ipRms * rLoad;
  // Fundamental line RMS:
  // 180° mode: V_L1_rms = (sqrt(6)/pi) * Vs
  // 120° mode: V_L1_rms = (3/(sqrt(2)*pi)) * Vs
  const vl1Rms =
    mode === 180
      ? (Math.sqrt(6) / Math.PI) * vs
      : (3 / (Math.SQRT2 * Math.PI)) * vs;
  const vp1Rms = vl1Rms / Math.sqrt(3);
  const thdPercent = Math.sqrt((vlRms / vl1Rms) ** 2 - 1) * 100; // ~31.08% for both 6-step modes

  return {
    vpRms,
    vlRms,
    ipRms,
    power3Ph,
    vl1Rms,
    vp1Rms,
    thdPercent,
    reqLabel: mode === 180 ? '3R / 2' : '2R',
    conductingCount: mode === 180 ? 3 : 2,
    deadTimeDeg: mode === 180 ? 0 : 60,
  };
}

/**
 * Computes harmonic spectrum (orders n = 1, 3, 5, 7, 9, 11, 13, 15, 17) for Line Voltage V_RY.
 * Both 180° and 120° quasi-square line waveforms contain odd non-triplen harmonics with amplitude proportional to 1/n!
 * @param {120|180} mode
 * @param {number} vs
 */
export function computeHarmonics(mode, vs) {
  const orders = [1, 3, 5, 7, 9, 11, 13, 15, 17];
  const fundLineRms =
    mode === 180
      ? (Math.sqrt(6) / Math.PI) * vs
      : (3 / (Math.SQRT2 * Math.PI)) * vs;

  return orders.map((n) => {
    const isTriplen = n % 3 === 0;
    const rms = isTriplen ? 0 : fundLineRms / n;
    const pctOfFund = isTriplen ? 0 : (100 / n);
    return { order: n, rms, pctOfFund, isTriplen };
  });
}

/**
 * Generates high-resolution waveform arrays across N electrical cycles.
 * @param {{ mode: 120|180, vs: number, freq: number, rLoad: number, cycles?: number, samples?: number }} params
 */
export function generateWaveformSeries({ mode, vs, freq, rLoad, cycles = 2, samples = 720 }) {
  const totalDeg = 360 * cycles;
  const totalTime = cycles / freq;
  const deg = new Float64Array(samples + 1);
  const time = new Float64Array(samples + 1);
  const vr = new Float64Array(samples + 1);
  const vy = new Float64Array(samples + 1);
  const vb = new Float64Array(samples + 1);
  const vry = new Float64Array(samples + 1);
  const vyb = new Float64Array(samples + 1);
  const vrb = new Float64Array(samples + 1);
  const ir = new Float64Array(samples + 1);
  const iy = new Float64Array(samples + 1);
  const ib = new Float64Array(samples + 1);

  for (let i = 0; i <= samples; i++) {
    const frac = i / samples;
    const d = frac * totalDeg;
    const s = evaluateState({ mode, angleDeg: d, vs, rLoad });
    deg[i] = d;
    time[i] = frac * totalTime;
    vr[i] = s.vrn;
    vy[i] = s.vyn;
    vb[i] = s.vbn;
    vry[i] = s.vry;
    vyb[i] = s.vyb;
    vrb[i] = s.vrb;
    ir[i] = s.ir;
    iy[i] = s.iy;
    ib[i] = s.ib;
  }

  return { deg, time, totalDeg, totalTime, vr, vy, vb, vry, vyb, vrb, ir, iy, ib };
}
