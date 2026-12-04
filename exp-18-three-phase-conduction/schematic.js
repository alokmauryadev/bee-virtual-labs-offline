/**
 * Spacious Light-Theme Three-Phase VSI Bridge Schematic & Equivalent Circuit
 */
import { SWITCH_CONFIG } from './sim-engine.js';

const LEG_X = { R: 205, Y: 330, B: 455 };
const PHASE_COLOR = { R: '#e11d48', Y: '#d97706', B: '#0284c7' };

function fmtV(v) {
  const s = v > 0.05 ? '+' : v < -0.05 ? '−' : '';
  return `${s}${Math.abs(v).toFixed(0)} V`;
}

function switchBlock(sw, x, y, isOn, mode) {
  const start = mode === 120 ? sw.start120 : sw.start180;
  const end = mode === 120 ? sw.end120 : sw.end180;
  const border = isOn ? '#059669' : '#cbd5e1';
  const bg = isOn ? '#ecfdf5' : '#ffffff';
  const wire = isOn ? '#059669' : '#94a3b8';
  const pillBg = isOn ? '#059669' : '#e2e8f0';
  const pillInk = isOn ? '#ffffff' : '#64748b';

  return `
    <g data-edit="gates" style="cursor:pointer;">
      <rect x="${x - 48}" y="${y - 24}" width="96" height="48" rx="10" fill="${bg}" stroke="${border}" stroke-width="${isOn ? 2.2 : 1.3}"/>
      <!-- Vertical transistor path -->
      <line x1="${x - 24}" y1="${y - 24}" x2="${x - 24}" y2="${y - 9}" stroke="${wire}" stroke-width="2.2"/>
      <line x1="${x - 24}" y1="${y - 9}" x2="${x - 30}" y2="${y - 3}" stroke="${wire}" stroke-width="2"/>
      <line x1="${x - 30}" y1="${y - 10}" x2="${x - 30}" y2="${y + 10}" stroke="${wire}" stroke-width="2.5"/>
      <line x1="${x - 30}" y1="${y + 3}" x2="${x - 24}" y2="${y + 9}" stroke="${wire}" stroke-width="2"/>
      <line x1="${x - 24}" y1="${y + 9}" x2="${x - 24}" y2="${y + 24}" stroke="${wire}" stroke-width="2.2"/>
      <line x1="${x - 40}" y1="${y}" x2="${x - 30}" y2="${y}" stroke="${wire}" stroke-width="2"/>

      <!-- Switch ID + ON/OFF Pill -->
      <text x="${x + 12}" y="${y - 5}" text-anchor="middle" font-size="11.5" font-weight="700" font-family="JetBrains Mono, monospace" fill="#0f172a">${sw.id}</text>
      <rect x="${x - 6}" y="${y}" width="36" height="15" rx="7.5" fill="${pillBg}"/>
      <text x="${x + 12}" y="${y + 10.5}" text-anchor="middle" font-size="8.5" font-weight="700" font-family="JetBrains Mono, monospace" fill="${pillInk}">${isOn ? 'ON' : 'OFF'}</text>
      <text x="${x + 12}" y="${y + 34}" text-anchor="middle" font-size="8" font-family="JetBrains Mono, monospace" fill="#64748b">${start}°–${end}°</text>
    </g>
  `;
}

function wirePath(d, active, color, reverse, dashShift) {
  if (!active) {
    return `<path d="${d}" fill="none" stroke="#e2e8f0" stroke-width="2.2" stroke-dasharray="4 4"/>`;
  }
  const offset = reverse ? -dashShift : dashShift;
  return `
    <path d="${d}" fill="none" stroke="${color}" stroke-opacity="0.22" stroke-width="6" stroke-linecap="round"/>
    <path d="${d}" fill="none" stroke="${color}" stroke-width="2.5" stroke-dasharray="8 6" stroke-dashoffset="${offset}" stroke-linecap="round"/>
  `;
}

export function renderBridgeSchematic(container, state, params, animTick) {
  const { vs, rLoad, mode } = params;
  const dashShift = (animTick * 0.75) % 28;

  const topY = 26;
  const upperY = 74;
  const midY = 148;
  const lowerY = 222;
  const botY = 270;

  const loadX = 562;
  const neutralX = 668;
  const loadYs = { R: 84, Y: 148, B: 212 };

  const swMap = {};
  for (const sw of SWITCH_CONFIG) swMap[sw.id] = sw;

  const activeFlag = (ph) =>
    state.upperPhases.includes(ph) || state.lowerPhases.includes(ph);
  const fromTop = (ph) => state.upperPhases.includes(ph);

  const rx = LEG_X.R - 24;
  const yx = LEG_X.Y - 24;
  const bx = LEG_X.B - 24;

  container.innerHTML = `
    <svg viewBox="0 0 725 296" role="img" aria-label="Three-Phase Inverter Circuit Diagram">
      <!-- Top & Bottom DC Rails -->
      <line x1="66" y1="${topY}" x2="${bx}" y2="${topY}" stroke="#e11d48" stroke-width="3" stroke-linecap="round"/>
      <line x1="66" y1="${botY}" x2="${bx}" y2="${botY}" stroke="#0284c7" stroke-width="3" stroke-linecap="round"/>
      <text x="115" y="${topY - 8}" font-size="10" font-weight="600" font-family="JetBrains Mono, monospace" fill="#e11d48">+${vs} V DC Rail</text>
      <text x="115" y="${botY + 16}" font-size="10" font-weight="600" font-family="JetBrains Mono, monospace" fill="#0284c7">0 V Return Rail</text>

      <!-- DC Supply -->
      <g data-edit="dc" style="cursor:pointer;">
        <line x1="66" y1="${topY}" x2="66" y2="116" stroke="#e11d48" stroke-width="2.5"/>
        <line x1="66" y1="180" x2="66" y2="${botY}" stroke="#0284c7" stroke-width="2.5"/>
        <circle cx="66" cy="148" r="32" fill="#ffffff" stroke="#2563eb" stroke-width="2.2"/>
        <text x="66" y="131" text-anchor="middle" font-size="11" font-weight="700" fill="#e11d48">+</text>
        <text x="66" y="150" text-anchor="middle" font-size="12" font-weight="700" font-family="JetBrains Mono, monospace" fill="#0f172a">${vs} V</text>
        <text x="66" y="164" text-anchor="middle" font-size="8.5" font-weight="600" fill="#2563eb">DC Bus</text>
        <text x="66" y="175" text-anchor="middle" font-size="11" font-weight="700" fill="#0284c7">−</text>
      </g>

      <!-- Leg Vertical Conduction Paths (aligned with transistor C/E at x - 24) -->
      ${wirePath(`M ${rx} ${topY} V ${upperY - 24}`, state.switches.S1, '#059669', false, dashShift)}
      ${wirePath(`M ${rx} ${upperY + 24} V ${midY}`, state.switches.S1, '#059669', false, dashShift)}
      ${wirePath(`M ${rx} ${midY} V ${lowerY - 24}`, state.switches.S4, '#0284c7', false, dashShift)}
      ${wirePath(`M ${rx} ${lowerY + 24} V ${botY}`, state.switches.S4, '#0284c7', false, dashShift)}

      ${wirePath(`M ${yx} ${topY} V ${upperY - 24}`, state.switches.S3, '#059669', false, dashShift)}
      ${wirePath(`M ${yx} ${upperY + 24} V ${midY}`, state.switches.S3, '#059669', false, dashShift)}
      ${wirePath(`M ${yx} ${midY} V ${lowerY - 24}`, state.switches.S6, '#0284c7', false, dashShift)}
      ${wirePath(`M ${yx} ${lowerY + 24} V ${botY}`, state.switches.S6, '#0284c7', false, dashShift)}

      ${wirePath(`M ${bx} ${topY} V ${upperY - 24}`, state.switches.S5, '#059669', false, dashShift)}
      ${wirePath(`M ${bx} ${upperY + 24} V ${midY}`, state.switches.S5, '#059669', false, dashShift)}
      ${wirePath(`M ${bx} ${midY} V ${lowerY - 24}`, state.switches.S2, '#0284c7', false, dashShift)}
      ${wirePath(`M ${bx} ${lowerY + 24} V ${botY}`, state.switches.S2, '#0284c7', false, dashShift)}

      <!-- Phase Output Bus Traces -->
      ${wirePath(`M ${rx} ${midY} H 516 V ${loadYs.R} H ${loadX}`, activeFlag('R'), PHASE_COLOR.R, !fromTop('R'), dashShift)}
      ${wirePath(`M ${yx} ${midY} H ${loadX}`, activeFlag('Y'), PHASE_COLOR.Y, !fromTop('Y'), dashShift)}
      ${wirePath(`M ${bx} ${midY} H 528 V ${loadYs.B} H ${loadX}`, activeFlag('B'), PHASE_COLOR.B, !fromTop('B'), dashShift)}

      <!-- Pole Tap Dots -->
      <circle cx="${rx}" cy="${midY}" r="5" fill="${PHASE_COLOR.R}"/>
      <circle cx="${yx}" cy="${midY}" r="5" fill="${PHASE_COLOR.Y}"/>
      <circle cx="${bx}" cy="${midY}" r="5" fill="${PHASE_COLOR.B}"/>

      <!-- 6 Switch Cards -->
      ${switchBlock(swMap.S1, LEG_X.R, upperY, state.switches.S1, mode)}
      ${switchBlock(swMap.S4, LEG_X.R, lowerY, state.switches.S4, mode)}
      ${switchBlock(swMap.S3, LEG_X.Y, upperY, state.switches.S3, mode)}
      ${switchBlock(swMap.S6, LEG_X.Y, lowerY, state.switches.S6, mode)}
      ${switchBlock(swMap.S5, LEG_X.B, upperY, state.switches.S5, mode)}
      ${switchBlock(swMap.S2, LEG_X.B, lowerY, state.switches.S2, mode)}

      <!-- Star Load Resistors -->
      ${['R', 'Y', 'B']
        .map((ph) => {
          const py = loadYs[ph];
          const col = PHASE_COLOR[ph];
          const on = activeFlag(ph);
          const vPh = ph === 'R' ? state.vrn : ph === 'Y' ? state.vyn : state.vbn;
          const iPh = ph === 'R' ? state.ir : ph === 'Y' ? state.iy : state.ib;
          return `
            <g data-edit="load" style="cursor:pointer;">
              <text x="${loadX - 16}" y="${py - 7}" font-size="10.5" font-weight="700" font-family="JetBrains Mono, monospace" fill="${col}">${ph}</text>
              <path d="M ${loadX} ${py} h 12 l 5 -8 l 8 16 l 8 -16 l 8 16 l 8 -16 l 5 8 h 14" fill="none" stroke="${on ? col : '#94a3b8'}" stroke-width="${on ? 2.4 : 1.6}" stroke-linejoin="round"/>
              <path d="M ${loadX + 68} ${py} H ${neutralX}" fill="none" stroke="${on ? col : '#cbd5e1'}" stroke-width="2" ${on ? '' : 'stroke-dasharray="4 4"'}/>
              <text x="${loadX + 34}" y="${py - 13}" text-anchor="middle" font-size="9" font-weight="600" font-family="JetBrains Mono, monospace" fill="#334155">R${ph}=${rLoad}Ω</text>
              <text x="${loadX + 34}" y="${py + 21}" text-anchor="middle" font-size="8.8" font-weight="600" font-family="JetBrains Mono, monospace" fill="${on ? col : '#94a3b8'}">${on ? `${fmtV(vPh)} · ${Math.abs(iPh).toFixed(2)}A` : 'OPEN (0 A)'}</text>
            </g>
          `;
        })
        .join('')}

      <!-- Star Neutral Bus -->
      <line x1="${neutralX}" y1="${loadYs.R}" x2="${neutralX}" y2="${loadYs.B}" stroke="#7c3aed" stroke-width="2.6" stroke-linecap="round"/>
      <circle cx="${neutralX}" cy="${loadYs.Y}" r="5.5" fill="#7c3aed"/>
      <text x="${neutralX + 10}" y="${loadYs.Y - 4}" font-size="11" font-weight="700" font-family="JetBrains Mono, monospace" fill="#7c3aed">N</text>
      <text x="${neutralX + 10}" y="${loadYs.Y + 10}" font-size="8.5" font-family="JetBrains Mono, monospace" fill="#64748b">${state.vNeutral.toFixed(0)}V</text>
    </svg>
  `;
}

export function renderEquivalentCircuit(svgEl, state) {
  const { upperPhases, lowerPhases, floatingPhases } = state;
  const topY = 14;
  const midY = 54;
  const botY = 94;

  const box = (ph, x, y, floating = false) => `
    <g>
      <rect x="${x - 19}" y="${y - 9}" width="38" height="18" rx="5" fill="#ffffff" stroke="${floating ? '#cbd5e1' : PHASE_COLOR[ph]}" stroke-width="1.5" ${floating ? 'stroke-dasharray="3 2"' : ''}/>
      <text x="${x}" y="${y + 3}" text-anchor="middle" font-size="9" font-weight="700" font-family="JetBrains Mono, monospace" fill="${floating ? '#94a3b8' : PHASE_COLOR[ph]}">R${ph}</text>
    </g>
  `;

  const lines = [];
  const items = [];

  upperPhases.forEach((ph, idx) => {
    const x = upperPhases.length === 1 ? 80 : idx === 0 ? 54 : 106;
    lines.push(`<line x1="${x}" y1="${topY}" x2="${x}" y2="${midY}" stroke="${PHASE_COLOR[ph]}" stroke-width="2"/>`);
    items.push(box(ph, x, 34));
  });

  lowerPhases.forEach((ph, idx) => {
    const x = lowerPhases.length === 1 ? 80 : idx === 0 ? 54 : 106;
    lines.push(`<line x1="${x}" y1="${midY}" x2="${x}" y2="${botY}" stroke="${PHASE_COLOR[ph]}" stroke-width="2"/>`);
    items.push(box(ph, x, 74));
  });

  if (floatingPhases.length > 0) {
    const ph = floatingPhases[0];
    lines.push(`<line x1="120" y1="${midY}" x2="148" y2="${midY}" stroke="#cbd5e1" stroke-width="1.5" stroke-dasharray="3 2"/>`);
    items.push(box(ph, 148, midY, true));
    items.push(`<text x="148" y="${midY + 18}" text-anchor="middle" font-size="7.5" font-weight="600" font-family="JetBrains Mono, monospace" fill="#94a3b8">OPEN</text>`);
  }

  svgEl.innerHTML = `
    <line x1="28" y1="${topY}" x2="132" y2="${topY}" stroke="#e11d48" stroke-width="2"/>
    <text x="10" y="${topY + 3}" font-size="8.5" font-weight="700" font-family="JetBrains Mono, monospace" fill="#e11d48">+Vs</text>
    <line x1="28" y1="${botY}" x2="132" y2="${botY}" stroke="#0284c7" stroke-width="2"/>
    <text x="10" y="${botY + 3}" font-size="8.5" font-weight="700" font-family="JetBrains Mono, monospace" fill="#0284c7">0V</text>
    <line x1="44" y1="${midY}" x2="120" y2="${midY}" stroke="#7c3aed" stroke-width="2"/>
    ${lines.join('')}
    ${items.join('')}
    <circle cx="80" cy="${midY}" r="3.5" fill="#7c3aed"/>
    <text x="27" y="${midY + 3}" font-size="8.5" font-weight="700" font-family="JetBrains Mono, monospace" fill="#7c3aed">N</text>
  `;
}
