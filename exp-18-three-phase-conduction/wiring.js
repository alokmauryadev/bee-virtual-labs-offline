/**
 * Interactive 33-Connection Circuit Rigging Lab (Nodes 01–45)
 * Matches the standard 3-phase VSI practical connection groups (a)–(e)
 * while adding visual pin selection, guided hints, clean orthogonal routing, and auto-wire.
 */

export const WIRE_GROUPS = [
  {
    id: 'a',
    title: '(a) Upper Bridge & Gate Drives',
    pairs: [
      ['01', '04'],
      ['03', '05'],
      ['06', '16'],
      ['04', '08'],
      ['07', '09'],
      ['10', '20'],
      ['08', '12'],
    ],
  },
  {
    id: 'b',
    title: '(b) Lower Bridge & DC Return',
    pairs: [
      ['11', '13'],
      ['14', '24'],
      ['02', '18'],
      ['15', '17'],
      ['18', '22'],
      ['19', '21'],
      ['22', '26'],
    ],
  },
  {
    id: 'c',
    title: '(c) GP2, Phase Buses & Line V-Meters',
    pairs: [
      ['23', '25'],
      ['16', '35'],
      ['20', '39'],
      ['24', '43'],
      ['35', '27'],
      ['28', '43'],
      ['35', '29'],
    ],
  },
  {
    id: 'd',
    title: '(d) Line V-Meters & Star Load Tops',
    pairs: [
      ['30', '39'],
      ['39', '31'],
      ['32', '43'],
      ['33', '35'],
      ['34', '45'],
      ['36', '45'],
      ['37', '39'],
    ],
  },
  {
    id: 'e',
    title: '(e) Star Neutral & Ground Return',
    pairs: [
      ['41', '43'],
      ['38', '45'],
      ['40', '45'],
      ['42', '45'],
      ['44', '45'],
    ],
  },
];

// Coordinates on an 840x590 viewBox
export const PINS = {
  // DC source
  '01': { x: 64, y: 120, label: 'DC +' },
  '02': { x: 64, y: 176, label: 'DC −' },

  // Upper Row: GP1/IGBT1, GP3/IGBT3, GP5/IGBT5
  '03': { x: 186, y: 66, label: 'GP1 Out' },
  '04': { x: 256, y: 38, label: 'IGBT1 C' },
  '05': { x: 224, y: 66, label: 'IGBT1 G' },
  '06': { x: 256, y: 94, label: 'IGBT1 E' },

  '07': { x: 406, y: 66, label: 'GP3 Out' },
  '08': { x: 476, y: 38, label: 'IGBT3 C' },
  '09': { x: 444, y: 66, label: 'IGBT3 G' },
  '10': { x: 476, y: 94, label: 'IGBT3 E' },

  '11': { x: 626, y: 66, label: 'GP5 Out' },
  '12': { x: 696, y: 38, label: 'IGBT5 C' },
  '13': { x: 664, y: 66, label: 'IGBT5 G' },
  '14': { x: 696, y: 94, label: 'IGBT5 E' },

  // Lower Row: GP4/IGBT4, GP6/IGBT6, GP2/IGBT2
  '15': { x: 186, y: 196, label: 'GP4 Out' },
  '16': { x: 256, y: 168, label: 'IGBT4 C' },
  '17': { x: 224, y: 196, label: 'IGBT4 G' },
  '18': { x: 256, y: 224, label: 'IGBT4 E' },

  '19': { x: 406, y: 196, label: 'GP6 Out' },
  '20': { x: 476, y: 168, label: 'IGBT6 C' },
  '21': { x: 444, y: 196, label: 'IGBT6 G' },
  '22': { x: 476, y: 224, label: 'IGBT6 E' },

  '23': { x: 626, y: 196, label: 'GP2 Out' },
  '24': { x: 696, y: 168, label: 'IGBT2 C' },
  '25': { x: 664, y: 196, label: 'IGBT2 G' },
  '26': { x: 696, y: 224, label: 'IGBT2 E' },

  // Line Voltmeters VRB, VRY, VYB
  '27': { x: 378, y: 274, label: 'VRB +' },
  '28': { x: 442, y: 274, label: 'VRB −' },
  '29': { x: 378, y: 334, label: 'VRY +' },
  '30': { x: 442, y: 334, label: 'VRY −' },
  '31': { x: 584, y: 334, label: 'VYB +' },
  '32': { x: 648, y: 334, label: 'VYB −' },

  // Phase Voltmeters & Load Resistors
  '33': { x: 188, y: 406, label: 'VR +' },
  '34': { x: 188, y: 468, label: 'VR −' },
  '35': { x: 296, y: 406, label: 'RR Top' },
  '36': { x: 296, y: 468, label: 'RR Bot' },

  '37': { x: 408, y: 406, label: 'VY +' },
  '38': { x: 408, y: 468, label: 'VY −' },
  '39': { x: 516, y: 406, label: 'RY Top' },
  '40': { x: 516, y: 468, label: 'RY Bot' },

  '41': { x: 628, y: 406, label: 'VB +' },
  '42': { x: 628, y: 468, label: 'VB −' },
  '43': { x: 736, y: 406, label: 'RB Top' },
  '44': { x: 736, y: 468, label: 'RB Bot' },

  // Ground
  '45': { x: 462, y: 530, label: 'GND' },
};

function canonicalKey(a, b) {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

const REQUIRED_KEYS = new Set(
  WIRE_GROUPS.flatMap((g) => g.pairs.map(([a, b]) => canonicalKey(a, b)))
);

export function createWiringController({
  boardEl,
  checklistEl,
  progressLabelEl,
  progressFillEl,
  statusTagEl,
  onVerified,
  onToast,
}) {
  const userWires = new Map(); // key -> { a, b, valid }
  let selectedPin = null;
  let hintKey = null;
  let verified = false;

  function wireColor(a, b, valid) {
    if (!valid) return '#ff4d6d';
    const key = canonicalKey(a, b);
    if (key === '01-04' || key === '04-08' || key === '08-12') return '#ff5b6e';
    if (key === '02-18' || key === '18-22' || key === '22-26') return '#38bdf8';
    if (key.includes('45')) return '#10e586';
    if (['03-05', '07-09', '11-13', '15-17', '19-21', '23-25'].includes(key)) return '#f59e0b';
    return '#cbd5e1';
  }

  function routeWirePath(a, b) {
    const p1 = PINS[a];
    const p2 = PINS[b];
    const key = canonicalKey(a, b);

    // Custom clean orthogonal bus routing for long runs
    if (key === '01-04') return `M ${p1.x} ${p1.y} V 20 H ${p2.x} V ${p2.y}`;
    if (key === '04-08' || key === '08-12') return `M ${p1.x} ${p1.y} V 20 H ${p2.x} V ${p2.y}`;
    if (key === '02-18') return `M ${p1.x} ${p1.y} V 242 H ${p2.x} V ${p2.y}`;
    if (key === '18-22' || key === '22-26') return `M ${p1.x} ${p1.y} V 242 H ${p2.x} V ${p2.y}`;

    if (key === '16-35') return `M ${p1.x} ${p1.y} H 296 V ${p2.y}`;
    if (key === '20-39') return `M ${p1.x} ${p1.y} H 516 V ${p2.y}`;
    if (key === '24-43') return `M ${p1.x} ${p1.y} H 736 V ${p2.y}`;

    if (key === '27-35') return `M ${p1.x} ${p1.y} H 296 V ${p2.y}`;
    if (key === '28-43') return `M ${p1.x} ${p1.y} H 736 V ${p2.y}`;
    if (key === '29-35') return `M ${p1.x} ${p1.y} H 296 V ${p2.y}`;
    if (key === '30-39') return `M ${p1.x} ${p1.y} H 516 V ${p2.y}`;
    if (key === '31-39') return `M ${p1.x} ${p1.y} H 516 V ${p2.y}`;
    if (key === '32-43') return `M ${p1.x} ${p1.y} H 736 V ${p2.y}`;

    if (key === '33-35' || key === '37-39' || key === '41-43') {
      return `M ${p1.x} ${p1.y} V 382 H ${p2.x} V ${p2.y}`;
    }

    if (['34-45', '36-45', '38-45', '40-45', '42-45', '44-45'].includes(key)) {
      const busY = 498;
      return `M ${p1.x} ${p1.y} V ${busY} H ${p2.x} V ${p2.y}`;
    }

    if (Math.abs(p1.y - p2.y) < 4 || Math.abs(p1.x - p2.x) < 4) {
      return `M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`;
    }
    const midX = (p1.x + p2.x) / 2;
    return `M ${p1.x} ${p1.y} H ${midX} V ${p2.y} H ${p2.x}`;
  }

  function renderChecklist() {
    let validCount = 0;
    for (const w of userWires.values()) {
      if (w.valid) validCount++;
    }
    progressLabelEl.textContent = `${validCount} / 33 wired`;
    progressFillEl.style.width = `${Math.round((validCount / 33) * 100)}%`;

    checklistEl.innerHTML = WIRE_GROUPS.map((g) => {
      const doneInGroup = g.pairs.filter(([a, b]) => userWires.has(canonicalKey(a, b))).length;
      return `
        <div class="wire-group-box">
          <div class="wire-group-title">
            <span>${g.title}</span>
            <span>${doneInGroup}/${g.pairs.length}</span>
          </div>
          <div class="wire-pairs">
            ${g.pairs
              .map(([a, b]) => {
                const k = canonicalKey(a, b);
                const cls = userWires.has(k)
                  ? 'wire-chip done'
                  : hintKey === k
                  ? 'wire-chip hinted'
                  : 'wire-chip';
                return `<span class="${cls}">${a}–${b}</span>`;
              })
              .join('')}
          </div>
        </div>
      `;
    }).join('');
  }

  function componentBlocksMarkup() {
    const gateBoxes = [
      { id: 'GP1', x: 132, y: 48 },
      { id: 'GP3', x: 352, y: 48 },
      { id: 'GP5', x: 572, y: 48 },
      { id: 'GP4', x: 132, y: 178 },
      { id: 'GP6', x: 352, y: 178 },
      { id: 'GP2', x: 572, y: 178 },
    ];
    const igbtBoxes = [
      { id: 'IGBT1', x: 224, y: 38 },
      { id: 'IGBT3', x: 444, y: 38 },
      { id: 'IGBT5', x: 664, y: 38 },
      { id: 'IGBT4', x: 224, y: 168 },
      { id: 'IGBT6', x: 444, y: 168 },
      { id: 'IGBT2', x: 664, y: 168 },
    ];
    const hMeters = [
      { id: 'VRB', x: 378, y: 256 },
      { id: 'VRY', x: 378, y: 316 },
      { id: 'VYB', x: 584, y: 316 },
    ];
    const vMeters = [
      { id: 'VR', x: 166, y: 406 },
      { id: 'VY', x: 386, y: 406 },
      { id: 'VB', x: 606, y: 406 },
    ];
    const resistors = [
      { id: 'RR', x: 278, y: 406 },
      { id: 'RY', x: 498, y: 406 },
      { id: 'RB', x: 718, y: 406 },
    ];

    return `
      <!-- DC Source -->
      <rect x="40" y="120" width="48" height="56" rx="8" fill="#131926" stroke="#f59e0b" stroke-width="1.6"/>
      <text x="64" y="145" text-anchor="middle" font-size="11" font-weight="700" font-family="Fira Code, monospace" fill="#ffffff">DC</text>
      <text x="64" y="160" text-anchor="middle" font-size="8.5" font-family="Fira Code, monospace" fill="#f59e0b">Source</text>

      <!-- Gate Pulses -->
      ${gateBoxes
        .map(
          (g) => `
          <rect x="${g.x}" y="${g.y}" width="54" height="36" rx="6" fill="#131926" stroke="#475569"/>
          <path d="M${g.x + 10} ${g.y + 19} h7 v-9 h10 v9 h7" fill="none" stroke="#f59e0b" stroke-width="1.6"/>
          <text x="${g.x + 27}" y="${g.y + 31}" text-anchor="middle" font-size="8.5" font-weight="700" font-family="Fira Code, monospace" fill="#e2e8f0">${g.id}</text>
        `
        )
        .join('')}

      <!-- IGBTs -->
      ${igbtBoxes
        .map(
          (t) => `
          <rect x="${t.x}" y="${t.y}" width="64" height="56" rx="7" fill="#111827" stroke="#64748b"/>
          <text x="${t.x + 34}" y="${t.y + 32}" text-anchor="middle" font-size="9.5" font-weight="700" font-family="Fira Code, monospace" fill="#cbd5e1">${t.id}</text>
        `
        )
        .join('')}

      <!-- Horizontal Line Voltmeters -->
      ${hMeters
        .map(
          (m) => `
          <rect x="${m.x}" y="${m.y}" width="64" height="36" rx="18" fill="#111827" stroke="#38bdf8"/>
          <text x="${m.x + 32}" y="${m.y + 22}" text-anchor="middle" font-size="10" font-weight="700" font-family="Fira Code, monospace" fill="#7dd3fc">${m.id}</text>
        `
        )
        .join('')}

      <!-- Vertical Phase Voltmeters -->
      ${vMeters
        .map(
          (m) => `
          <rect x="${m.x}" y="${m.y}" width="44" height="62" rx="22" fill="#111827" stroke="#a78bfa"/>
          <text x="${m.x + 22}" y="${m.y + 35}" text-anchor="middle" font-size="10.5" font-weight="700" font-family="Fira Code, monospace" fill="#ddd6fe">${m.id}</text>
        `
        )
        .join('')}

      <!-- Load Resistors -->
      ${resistors
        .map(
          (r) => `
          <rect x="${r.x}" y="${r.y}" width="36" height="62" rx="6" fill="#111827" stroke="#f59e0b"/>
          <text x="${r.x + 18}" y="${r.y + 35}" text-anchor="middle" font-size="10" font-weight="700" font-family="Fira Code, monospace" fill="#fde68a">${r.id}</text>
        `
        )
        .join('')}

      <!-- Ground -->
      <line x1="442" y1="546" x2="482" y2="546" stroke="#10e586" stroke-width="2.4"/>
      <line x1="448" y1="553" x2="476" y2="553" stroke="#10e586" stroke-width="2.2"/>
      <line x1="454" y1="560" x2="470" y2="560" stroke="#10e586" stroke-width="2"/>
      <line x1="462" y1="530" x2="462" y2="546" stroke="#10e586" stroke-width="2.2"/>
      <text x="492" y="544" font-size="10" font-weight="700" font-family="Fira Code, monospace" fill="#10e586">GND</text>
    `;
  }

  function renderBoard() {
    const wirePaths = Array.from(userWires.entries())
      .map(([k, w]) => {
        const d = routeWirePath(w.a, w.b);
        const col = wireColor(w.a, w.b, w.valid);
        return `
          <g class="wire-item" data-wire-key="${k}" style="cursor:pointer;">
            <path d="${d}" fill="none" stroke="transparent" stroke-width="11"/>
            <path d="${d}" fill="none" stroke="${col}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
          </g>
        `;
      })
      .join('');

    let hintPath = '';
    if (hintKey && !userWires.has(hintKey)) {
      const [ha, hb] = hintKey.split('-');
      hintPath = `<path d="${routeWirePath(ha, hb)}" fill="none" stroke="#f59e0b" stroke-width="2.5" stroke-dasharray="6 4"/>`;
    }

    const pinsMarkup = Object.entries(PINS)
      .map(([id, p]) => {
        const isSel = selectedPin === id;
        const isHintPin = hintKey && hintKey.split('-').includes(id);
        const fill = isSel ? '#f59e0b' : isHintPin ? '#fbbf24' : '#ff5b6e';
        const ring = isSel || isHintPin ? `<circle cx="${p.x}" cy="${p.y}" r="10" fill="none" stroke="#f59e0b" stroke-width="1.6"/>` : '';
        const rightLabelPins = new Set(['03', '07', '11', '15', '19', '23', '28', '30', '32', '04', '08', '12', '16', '20', '24', '06', '10', '14', '18', '22', '26']);
        const textX = rightLabelPins.has(id) ? p.x + 10 : p.x - 10;
        const textAnchor = rightLabelPins.has(id) ? 'start' : 'end';
        const textY = ['06', '10', '14', '18', '22', '26'].includes(id) ? p.y + 12 : p.y - 7;
        return `
          <g class="pin-hit" data-pin="${id}">
            <title>Node ${id} (${p.label})</title>
            ${ring}
            <circle cx="${p.x}" cy="${p.y}" r="11" fill="transparent"/>
            <circle class="pin-dot" cx="${p.x}" cy="${p.y}" r="5.5" fill="${fill}" stroke="#090b10" stroke-width="1.5"/>
            <text x="${textX}" y="${textY}" text-anchor="${textAnchor}" font-size="9.5" font-weight="700" font-family="Fira Code, monospace" fill="#e2e8f0">${id}</text>
          </g>
        `;
      })
      .join('');

    boardEl.innerHTML = `
      <svg viewBox="0 0 800 578" role="img" aria-label="Interactive 33-Node Circuit Wiring Board">
        ${componentBlocksMarkup()}
        ${hintPath}
        ${wirePaths}
        ${pinsMarkup}
      </svg>
    `;

    boardEl.querySelectorAll('.pin-hit').forEach((el) => {
      el.addEventListener('click', () => handlePinClick(el.dataset.pin));
    });

    boardEl.querySelectorAll('.wire-item').forEach((el) => {
      el.addEventListener('click', () => {
        const key = el.dataset.wireKey;
        userWires.delete(key);
        verified = false;
        onVerified(false);
        statusTagEl.textContent = `Removed wire ${key}`;
        renderChecklist();
        renderBoard();
      });
    });
  }

  function handlePinClick(pinId) {
    if (!selectedPin) {
      selectedPin = pinId;
      statusTagEl.textContent = `Selected Node ${pinId} (${PINS[pinId].label}) — click target node`;
      renderBoard();
      return;
    }
    if (selectedPin === pinId) {
      selectedPin = null;
      statusTagEl.textContent = 'Selection cleared';
      renderBoard();
      return;
    }
    const key = canonicalKey(selectedPin, pinId);
    const valid = REQUIRED_KEYS.has(key);
    userWires.set(key, { a: selectedPin, b: pinId, valid });

    if (!valid) {
      onToast(`Node ${selectedPin} ↔ ${pinId} is not part of the 3-phase VSI circuit (click the red wire to remove).`, 'err');
      statusTagEl.textContent = `Wrong connection ${key} — click wire to delete`;
    } else {
      if (hintKey === key) hintKey = null;
      statusTagEl.textContent = `Connected ${selectedPin} ↔ ${pinId}`;
    }

    selectedPin = null;
    verified = false;
    onVerified(false);
    renderChecklist();
    renderBoard();
  }

  function checkCircuit() {
    const wrong = Array.from(userWires.entries()).filter(([, w]) => !w.valid);
    if (wrong.length > 0) {
      onToast(`${wrong.length} wrong wire(s) highlighted in red (${wrong.map(([k]) => k).join(', ')}). Click them to remove.`, 'err');
      return false;
    }
    const missing = Array.from(REQUIRED_KEYS).filter((k) => !userWires.has(k));
    if (missing.length > 0) {
      hintKey = missing[0];
      renderChecklist();
      renderBoard();
      onToast(`${missing.length} connection(s) still missing. Next missing wire ${missing[0]} is highlighted in amber.`, 'err');
      return false;
    }
    verified = true;
    hintKey = null;
    statusTagEl.textContent = 'Verified: All 33 connections complete!';
    onVerified(true);
    onToast('Well done! All 33 connections verified. Ready to simulate!', 'ok');
    return true;
  }

  function highlightNext() {
    const missing = Array.from(REQUIRED_KEYS).find((k) => !userWires.has(k));
    if (!missing) {
      onToast('All 33 required wires are already connected! Click Check Circuit.', 'ok');
      return;
    }
    hintKey = missing;
    const [a, b] = missing.split('-');
    statusTagEl.textContent = `Hint: Connect Node ${a} (${PINS[a].label}) ↔ Node ${b} (${PINS[b].label})`;
    renderChecklist();
    renderBoard();
  }

  function autoWireAll() {
    userWires.clear();
    for (const g of WIRE_GROUPS) {
      for (const [a, b] of g.pairs) {
        userWires.set(canonicalKey(a, b), { a, b, valid: true });
      }
    }
    selectedPin = null;
    hintKey = null;
    verified = true;
    statusTagEl.textContent = 'Auto-wired & verified (33 / 33 connections)';
    onVerified(true);
    renderChecklist();
    renderBoard();
    onToast('All 33 circuit connections completed and verified!', 'ok');
  }

  function clearAll() {
    userWires.clear();
    selectedPin = null;
    hintKey = null;
    verified = false;
    statusTagEl.textContent = 'Board cleared — click pin A then pin B to connect';
    onVerified(false);
    renderChecklist();
    renderBoard();
  }

  renderChecklist();
  renderBoard();

  return {
    checkCircuit,
    highlightNext,
    autoWireAll,
    clearAll,
    isVerified: () => verified,
  };
}
