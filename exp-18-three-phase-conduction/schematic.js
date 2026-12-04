/**
 * Interactive Three-Phase Bridge Schematic & Equivalent Network Renderer
 */
import { SWITCH_CONFIG } from './sim-engine.js';

const LEG_X = { R: 225, Y: 365, B: 505 };
const PHASE_COLOR = { R: '#ff5b6e', Y: '#facc15', B: '#38bdf8' };

function formatV(val) {
  const sign = val > 0.05 ? '+' : val < -0.05 ? '−' : '';
  return `${sign}${Math.abs(val).toFixed(1)} V`;
}

function igbtSymbolMarkup(sw, x, y, isOn, mode, onClickAttr) {
  const start = mode === 120 ? sw.start120 : sw.start180;
  const end = mode === 120 ? sw.end120 : sw.end180;
  const stroke = isOn ? '#10e586' : '#566277';
  const glow = isOn ? 'filter: drop-shadow(0 0 6px rgba(16,229,134,0.65));' : '';
  const boxFill = isOn ? 'rgba(16, 229, 134, 0.14)' : 'rgba(15, 19, 26, 0.85)';
  const badgeBg = isOn ? '#10e586' : '#263042';
  const badgeText = isOn ? '#07120c' : '#8d99ae';

  return `
    <g class="comp-clickable" ${onClickAttr} style="cursor:pointer;">
      <rect x="${x - 54}" y="${y - 26}" width="122" height="52" rx="8" fill="${boxFill}" stroke="${stroke}" stroke-width="${isOn ? 2 : 1.2}" style="${glow}"/>
      <!-- Gate pulse badge -->
      <rect x="${x - 49}" y="${y - 18}" width="35" height="36" rx="5" fill="#0b0f17" stroke="${isOn ? '#f59e0b' : '#334155'}" stroke-width="1.2"/>
      <path d="M${x - 44} ${y + 5} h5 v-11 h9 v11 h5" fill="none" stroke="${isOn ? '#f59e0b' : '#64748b'}" stroke-width="1.7"/>
      <text x="${x - 31.5}" y="${y + 15}" text-anchor="middle" font-size="8" font-family="Fira Code, monospace" fill="${isOn ? '#fbbf24' : '#94a3b8'}">${sw.gp}</text>
      <!-- Gate connection -->
      <line x1="${x - 14}" y1="${y}" x2="${x - 6}" y2="${y}" stroke="${stroke}" stroke-width="2"/>
      <line x1="${x - 6}" y1="${y - 10}" x2="${x - 6}" y2="${y + 10}" stroke="${stroke}" stroke-width="2.4"/>
      <!-- Collector & Emitter -->
      <line x1="${x}" y1="${y - 26}" x2="${x}" y2="${y - 11}" stroke="${stroke}" stroke-width="2.2"/>
      <line x1="${x}" y1="${y - 11}" x2="${x - 6}" y2="${y - 4}" stroke="${stroke}" stroke-width="2"/>
      <line x1="${x - 6}" y1="${y + 4}" x2="${x}" y2="${y + 11}" stroke="${stroke}" stroke-width="2"/>
      <line x1="${x}" y1="${y + 11}" x2="${x}" y2="${y + 26}" stroke="${stroke}" stroke-width="2.2"/>
      <!-- Freewheeling Diode -->
      <line x1="${x + 14}" y1="${y - 12}" x2="${x + 14}" y2="${y + 12}" stroke="${stroke}" stroke-width="1.4"/>
      <line x1="${x}" y1="${y - 12}" x2="${x + 14}" y2="${y - 12}" stroke="${stroke}" stroke-width="1.4"/>
      <line x1="${x}" y1="${y + 12}" x2="${x + 14}" y2="${y + 12}" stroke="${stroke}" stroke-width="1.4"/>
      <polygon points="${x + 9},${y + 5} ${x + 19},${y + 5} ${x + 14},${y - 4}" fill="none" stroke="${stroke}" stroke-width="1.3"/>
      <line x1="${x + 9}" y1="${y - 4}" x2="${x + 19}" y2="${y - 4}" stroke="${stroke}" stroke-width="1.3"/>
      <!-- Labels inside card -->
      <text x="${x + 44}" y="${y - 10}" text-anchor="middle" font-size="11" font-weight="700" font-family="Fira Code, monospace" fill="${isOn ? '#ffffff' : '#94a3b8'}">${sw.id}</text>
      <rect x="${x + 31}" y="${y - 5}" width="26" height="14" rx="4" fill="${badgeBg}"/>
      <text x="${x + 44}" y="${y + 5}" text-anchor="middle" font-size="8.5" font-weight="700" font-family="Fira Code, monospace" fill="${badgeText}">${isOn ? 'ON' : 'OFF'}</text>
      <text x="${x + 44}" y="${y + 20}" text-anchor="middle" font-size="7.5" font-family="Fira Code, monospace" fill="#8b9ab0">${start}&deg;–${end}&deg;</text>
    </g>
  `;
}

function flowPath(d, active, color, reverse = false, phaseOffset = 0) {
  if (!active) {
    return `<path d="${d}" fill="none" stroke="#2b3547" stroke-width="2.2" stroke-dasharray="4 4"/>`;
  }
  const animOffset = reverse ? -phaseOffset : phaseOffset;
  return `
    <path d="${d}" fill="none" stroke="${color}" stroke-opacity="0.35" stroke-width="5"/>
    <path d="${d}" fill="none" stroke="${color}" stroke-width="2.6" stroke-dasharray="8 6" stroke-dashoffset="${animOffset}"/>
  `;
}

export function renderBridgeSchematic(container, state, params, animTick) {
  const { vs, freq, rLoad, mode } = params;
  const dashShift = (animTick * 0.8) % 28;

  const upperY = 72;
  const midY = 148;
  const lowerY = 224;
  const topRailY = 30;
  const botRailY = 266;

  // Phase load coordinates
  const loadStartX = 605;
  const neutralX = 720;
  const loadYs = { R: 86, Y: 148, B: 210 };

  const swMap = {};
  for (const sw of SWITCH_CONFIG) swMap[sw.id] = sw;

  const rActive = state.upperPhases.includes('R') || state.lowerPhases.includes('R');
  const yActive = state.upperPhases.includes('Y') || state.lowerPhases.includes('Y');
  const bActive = state.upperPhases.includes('B') || state.lowerPhases.includes('B');

  const rFromTop = state.upperPhases.includes('R');
  const yFromTop = state.upperPhases.includes('Y');
  const bFromTop = state.upperPhases.includes('B');

  const svg = `
    <svg viewBox="0 0 770 300" role="img" aria-label="Interactive Three-Phase VSI Bridge Schematic">
      <defs>
        <marker id="arr-g" markerWidth="6" markerHeight="6" refX="4" refY="3" orient="auto">
          <path d="M0,0 L6,3 L0,6 Z" fill="#10e586"/>
        </marker>
      </defs>

      <!-- DC Bus Rails -->
      <line x1="68" y1="${topRailY}" x2="${LEG_X.B}" y2="${topRailY}" stroke="#ff5b6e" stroke-width="3"/>
      <line x1="68" y1="${botRailY}" x2="${LEG_X.B}" y2="${botRailY}" stroke="#38bdf8" stroke-width="3"/>
      <text x="86" y="${topRailY - 8}" font-size="10" font-family="Fira Code, monospace" fill="#ff8fa3">+V_dc (${vs} V)</text>
      <text x="86" y="${botRailY + 15}" font-size="10" font-family="Fira Code, monospace" fill="#7dd3fc">0 V (DC−)</text>

      <!-- DC Source (clickable) -->
      <g class="comp-clickable" data-edit="dc" style="cursor:pointer;">
        <line x1="68" y1="${topRailY}" x2="68" y2="118" stroke="#ff5b6e" stroke-width="2.6"/>
        <line x1="68" y1="178" x2="68" y2="${botRailY}" stroke="#38bdf8" stroke-width="2.6"/>
        <circle cx="68" cy="148" r="30" fill="#0d131d" stroke="#f59e0b" stroke-width="2.2"/>
        <text x="68" y="131" text-anchor="middle" font-size="11" font-weight="700" fill="#ff5b6e">+</text>
        <text x="68" y="148" text-anchor="middle" font-size="11" font-weight="700" font-family="Fira Code, monospace" fill="#ffffff">${vs} V</text>
        <text x="68" y="162" text-anchor="middle" font-size="8.5" font-family="Fira Code, monospace" fill="#f59e0b">DC Bus</text>
        <text x="68" y="174" text-anchor="middle" font-size="11" font-weight="700" fill="#38bdf8">&minus;</text>
      </g>

      <!-- Leg Vertical Connectors + Current Flow -->
      ${flowPath(`M ${LEG_X.R} ${topRailY} V ${upperY - 24}`, state.switches.S1, '#10e586', false, dashShift)}
      ${flowPath(`M ${LEG_X.R} ${upperY + 24} V ${midY}`, state.switches.S1, '#10e586', false, dashShift)}
      ${flowPath(`M ${LEG_X.R} ${midY} V ${lowerY - 24}`, state.switches.S4, '#38bdf8', false, dashShift)}
      ${flowPath(`M ${LEG_X.R} ${lowerY + 24} V ${botRailY}`, state.switches.S4, '#38bdf8', false, dashShift)}

      ${flowPath(`M ${LEG_X.Y} ${topRailY} V ${upperY - 24}`, state.switches.S3, '#10e586', false, dashShift)}
      ${flowPath(`M ${LEG_X.Y} ${upperY + 24} V ${midY}`, state.switches.S3, '#10e586', false, dashShift)}
      ${flowPath(`M ${LEG_X.Y} ${midY} V ${lowerY - 24}`, state.switches.S6, '#38bdf8', false, dashShift)}
      ${flowPath(`M ${LEG_X.Y} ${lowerY + 24} V ${botRailY}`, state.switches.S6, '#38bdf8', false, dashShift)}

      ${flowPath(`M ${LEG_X.B} ${topRailY} V ${upperY - 24}`, state.switches.S5, '#10e586', false, dashShift)}
      ${flowPath(`M ${LEG_X.B} ${upperY + 24} V ${midY}`, state.switches.S5, '#10e586', false, dashShift)}
      ${flowPath(`M ${LEG_X.B} ${midY} V ${lowerY - 24}`, state.switches.S2, '#38bdf8', false, dashShift)}
      ${flowPath(`M ${LEG_X.B} ${lowerY + 24} V ${botRailY}`, state.switches.S2, '#38bdf8', false, dashShift)}

      <!-- Phase Output Bus Traces to Star Load -->
      ${flowPath(`M ${LEG_X.R} ${midY} H 545 V ${loadYs.R} H ${loadStartX}`, rActive, PHASE_COLOR.R, !rFromTop, dashShift)}
      ${flowPath(`M ${LEG_X.Y} ${midY} H ${loadStartX}`, yActive, PHASE_COLOR.Y, !yFromTop, dashShift)}
      ${flowPath(`M ${LEG_X.B} ${midY} H 560 V ${loadYs.B} H ${loadStartX}`, bActive, PHASE_COLOR.B, !bFromTop, dashShift)}

      <!-- Output Node Dots -->
      <circle cx="${LEG_X.R}" cy="${midY}" r="5" fill="${PHASE_COLOR.R}"/>
      <circle cx="${LEG_X.Y}" cy="${midY}" r="5" fill="${PHASE_COLOR.Y}"/>
      <circle cx="${LEG_X.B}" cy="${midY}" r="5" fill="${PHASE_COLOR.B}"/>

      <!-- 6 IGBT Switches -->
      ${igbtSymbolMarkup(swMap.S1, LEG_X.R, upperY, state.switches.S1, mode, 'data-edit="gates"')}
      ${igbtSymbolMarkup(swMap.S4, LEG_X.R, lowerY, state.switches.S4, mode, 'data-edit="gates"')}
      ${igbtSymbolMarkup(swMap.S3, LEG_X.Y, upperY, state.switches.S3, mode, 'data-edit="gates"')}
      ${igbtSymbolMarkup(swMap.S6, LEG_X.Y, lowerY, state.switches.S6, mode, 'data-edit="gates"')}
      ${igbtSymbolMarkup(swMap.S5, LEG_X.B, upperY, state.switches.S5, mode, 'data-edit="gates"')}
      ${igbtSymbolMarkup(swMap.S2, LEG_X.B, lowerY, state.switches.S2, mode, 'data-edit="gates"')}

      <!-- Star Load Resistors (Clickable) -->
      ${['R', 'Y', 'B'].map((ph) => {
        const py = loadYs[ph];
        const col = PHASE_COLOR[ph];
        const active = ph === 'R' ? rActive : ph === 'Y' ? yActive : bActive;
        const fromTop = ph === 'R' ? rFromTop : ph === 'Y' ? yFromTop : bFromTop;
        const vPh = ph === 'R' ? state.vrn : ph === 'Y' ? state.vyn : state.vbn;
        const iPh = ph === 'R' ? state.ir : ph === 'Y' ? state.iy : state.ib;
        return `
          <g class="comp-clickable" data-edit="load" style="cursor:pointer;">
            <text x="${loadStartX - 18}" y="${py - 7}" font-size="10.5" font-weight="700" font-family="Fira Code, monospace" fill="${col}">${ph}</text>
            <!-- Zigzag Resistor -->
            <path d="M ${loadStartX} ${py} h 14 l 5 -9 l 9 18 l 9 -18 l 9 18 l 9 -18 l 5 9 h 16" fill="none" stroke="${active ? col : '#475569'}" stroke-width="${active ? 2.4 : 1.6}"/>
            <path d="M ${loadStartX + 76} ${py} H ${neutralX}" fill="none" stroke="${active ? col : '#334155'}" stroke-width="2" ${active ? '' : 'stroke-dasharray="4 4"'}/>
            <text x="${loadStartX + 38}" y="${py - 14}" text-anchor="middle" font-size="9" font-family="Fira Code, monospace" fill="#cbd5e1">R${ph}=${rLoad}&Omega;</text>
            <text x="${loadStartX + 38}" y="${py + 21}" text-anchor="middle" font-size="9" font-family="Fira Code, monospace" fill="${active ? col : '#64748b'}">${active ? (fromTop ? '→ ' : '← ') + Math.abs(iPh).toFixed(2) + ' A' : 'OPEN (0 A)'}</text>
            <text x="${loadStartX - 2}" y="${py + 15}" text-anchor="end" font-size="8.5" font-family="Fira Code, monospace" fill="${active ? '#e2e8f0' : '#64748b'}">${formatV(vPh)}</text>
          </g>
        `;
      }).join('')}

      <!-- Star Neutral Bus -->
      <line x1="${neutralX}" y1="${loadYs.R}" x2="${neutralX}" y2="${loadYs.B}" stroke="#a78bfa" stroke-width="2.6"/>
      <circle cx="${neutralX}" cy="${loadYs.Y}" r="5.5" fill="#a78bfa"/>
      <text x="${neutralX + 10}" y="${loadYs.Y - 8}" font-size="10.5" font-weight="700" font-family="Fira Code, monospace" fill="#c4b5fd">N</text>
      <text x="${neutralX + 10}" y="${loadYs.Y + 6}" font-size="8.5" font-family="Fira Code, monospace" fill="#94a3b8">V_N=${state.vNeutral.toFixed(0)}V</text>

      <!-- Gate Frequency Pill -->
      <g class="comp-clickable" data-edit="gates" style="cursor:pointer;">
        <rect x="18" y="274" width="128" height="20" rx="5" fill="#131926" stroke="#334155"/>
        <text x="82" y="287" text-anchor="middle" font-size="9.5" font-family="Fira Code, monospace" fill="#f59e0b">f = ${freq} Hz · ${mode}&deg; Mode</text>
      </g>
    </svg>
  `;

  container.innerHTML = svg;
}

/**
 * Renders the simplified Equivalent Star Resistor Network for the current 60° step.
 */
export function renderEquivalentCircuit(svgEl, state) {
  const { upperPhases, lowerPhases, floatingPhases } = state;

  const boxWidth = 42;
  const drawNode = (label, x, y, color, isFloating = false) => `
    <g>
      <rect x="${x - boxWidth / 2}" y="${y - 10}" width="${boxWidth}" height="20" rx="4" fill="#111827" stroke="${isFloating ? '#475569' : color}" stroke-width="1.4" ${isFloating ? 'stroke-dasharray="3 2"' : ''}/>
      <text x="${x}" y="${y + 3}" text-anchor="middle" font-size="9" font-weight="700" font-family="Fira Code, monospace" fill="${isFloating ? '#64748b' : color}">R${label}</text>
    </g>
  `;

  const lines = [];
  const items = [];

  // Upper rail y=14, Neutral y=56, Lower rail y=98
  const topY = 14;
  const midY = 56;
  const botY = 98;

  const upCount = upperPhases.length;
  upperPhases.forEach((ph, idx) => {
    const x = upCount === 1 ? 82 : idx === 0 ? 54 : 110;
    lines.push(`<line x1="${x}" y1="${topY}" x2="${x}" y2="${midY}" stroke="${PHASE_COLOR[ph]}" stroke-width="1.8"/>`);
    items.push(drawNode(ph, x, 35, PHASE_COLOR[ph]));
  });

  const lowCount = lowerPhases.length;
  lowerPhases.forEach((ph, idx) => {
    const x = lowCount === 1 ? 82 : idx === 0 ? 54 : 110;
    lines.push(`<line x1="${x}" y1="${midY}" x2="${x}" y2="${botY}" stroke="${PHASE_COLOR[ph]}" stroke-width="1.8"/>`);
    items.push(drawNode(ph, x, 77, PHASE_COLOR[ph]));
  });

  if (floatingPhases.length > 0) {
    const ph = floatingPhases[0];
    lines.push(`<line x1="125" y1="${midY}" x2="162" y2="${midY}" stroke="#475569" stroke-width="1.4" stroke-dasharray="3 3"/>`);
    items.push(drawNode(ph, 154, midY, PHASE_COLOR[ph], true));
    items.push(`<text x="154" y="${midY + 20}" text-anchor="middle" font-size="8" font-family="Fira Code, monospace" fill="#64748b">OPEN</text>`);
  }

  svgEl.innerHTML = `
    <line x1="25" y1="${topY}" x2="140" y2="${topY}" stroke="#ff5b6e" stroke-width="2"/>
    <text x="12" y="${topY + 3}" font-size="8.5" font-family="Fira Code, monospace" fill="#ff8fa3">+Vs</text>
    <line x1="25" y1="${botY}" x2="140" y2="${botY}" stroke="#38bdf8" stroke-width="2"/>
    <text x="12" y="${botY + 3}" font-size="8.5" font-family="Fira Code, monospace" fill="#7dd3fc">0V</text>
    <line x1="42" y1="${midY}" x2="125" y2="${midY}" stroke="#a78bfa" stroke-width="2"/>
    ${lines.join('')}
    ${items.join('')}
    <circle cx="82" cy="${midY}" r="4" fill="#a78bfa"/>
    <text x="24" y="${midY + 3}" font-size="8.5" font-weight="700" font-family="Fira Code, monospace" fill="#c4b5fd">N</text>
  `;
}
