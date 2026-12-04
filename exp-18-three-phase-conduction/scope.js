/**
 * High-DPI Digital Storage Oscilloscope & FFT Spectrum Renderer
 */
import {
  SWITCH_CONFIG,
  computeHarmonics,
  evaluateState,
  generateWaveformSeries,
  isSwitchOnAt,
} from './sim-engine.js';

const COLORS = {
  bg: '#050908',
  grid: 'rgba(16, 229, 134, 0.11)',
  axis: 'rgba(255, 255, 255, 0.22)',
  text: '#9aa4b5',
  r: '#ff5b6e',
  y: '#facc15',
  b: '#38bdf8',
  rb: '#10e586',
  amber: '#f59e0b',
  ghost: 'rgba(255, 255, 255, 0.34)',
};

function setupCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(320, Math.round(rect.width || 760));
  const h = Math.max(300, Math.round(rect.height || 410));
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function drawTrace(ctx, xs, ys, x0, xSpan, yMid, yScale, color, dashed = false, width = 2.1) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  if (dashed) ctx.setLineDash([5, 4]);
  ctx.beginPath();
  for (let i = 0; i < xs.length; i++) {
    const px = x0 + (xs[i] / xs[xs.length - 1]) * xSpan;
    const py = yMid - ys[i] * yScale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.restore();
}

function drawDegreeGrid(ctx, padL, plotW, padT, plotH, totalDeg, totalTime) {
  ctx.save();
  ctx.font = '10px "Fira Code", monospace';
  ctx.textAlign = 'center';

  const stepDeg = 60;
  for (let d = 0; d <= totalDeg; d += stepDeg) {
    const px = padL + (d / totalDeg) * plotW;
    ctx.strokeStyle = d % 360 === 0 ? 'rgba(16, 229, 134, 0.25)' : COLORS.grid;
    ctx.lineWidth = d % 360 === 0 ? 1.2 : 1;
    ctx.beginPath();
    ctx.moveTo(px, padT);
    ctx.lineTo(px, padT + plotH);
    ctx.stroke();

    if (d % 120 === 0 || d === totalDeg) {
      ctx.fillStyle = COLORS.text;
      ctx.fillText(`${d}°`, px, padT + plotH + 14);
      const ms = ((d / totalDeg) * totalTime * 1000).toFixed(1);
      ctx.fillStyle = '#6c7689';
      ctx.fillText(`${ms}ms`, px, padT + plotH + 26);
    }
  }
  ctx.restore();
}

function drawCursor(ctx, padL, plotW, padT, plotH, angleDeg, totalDeg, hoverX) {
  const activePx = padL + (angleDeg / totalDeg) * plotW;
  ctx.save();
  ctx.strokeStyle = '#10e586';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(activePx, padT);
  ctx.lineTo(activePx, padT + plotH);
  ctx.stroke();

  ctx.fillStyle = '#10e586';
  ctx.beginPath();
  ctx.moveTo(activePx - 5, padT);
  ctx.lineTo(activePx + 5, padT);
  ctx.lineTo(activePx, padT + 7);
  ctx.closePath();
  ctx.fill();

  if (hoverX !== null && hoverX >= padL && hoverX <= padL + plotW) {
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.7)';
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(hoverX, padT);
    ctx.lineTo(hoverX, padT + plotH);
    ctx.stroke();
  }
  ctx.restore();
}

export function renderOscilloscope(canvas, params, scopeMode, hoverX = null) {
  const { ctx, w, h } = setupCanvas(canvas);
  const { mode, vs, freq, rLoad, angleDeg, compare } = params;

  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, w, h);

  if (scopeMode === 'fft') {
    renderFFTSpectrum(ctx, w, h, mode, vs);
    return null;
  }

  const cycles = 2;
  const series = generateWaveformSeries({ mode, vs, freq, rLoad, cycles, samples: 720 });
  const otherSeries = compare
    ? generateWaveformSeries({ mode: mode === 120 ? 180 : 120, vs, freq, rLoad, cycles, samples: 720 })
    : null;

  const padL = 54;
  const padR = 16;
  const padT = 14;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  drawDegreeGrid(ctx, padL, plotW, padT, plotH, series.totalDeg, series.totalTime);

  if (scopeMode === 'gates') {
    renderGateChannels(ctx, padL, plotW, padT, plotH, mode, series.totalDeg);
  } else if (scopeMode === 'all') {
    renderStackedAll(ctx, padL, plotW, padT, plotH, vs, mode, series, otherSeries);
  } else if (scopeMode === 'phase') {
    renderThreeChannels(
      ctx,
      padL,
      plotW,
      padT,
      plotH,
      vs,
      series.deg,
      [
        { label: 'VR', data: series.vr, ghost: otherSeries?.vr, color: COLORS.r },
        { label: 'VY', data: series.vy, ghost: otherSeries?.vy, color: COLORS.y },
        { label: 'VB', data: series.vb, ghost: otherSeries?.vb, color: COLORS.b },
      ],
      mode === 180 ? (2 * vs) / 3 : vs / 2
    );
  } else if (scopeMode === 'line') {
    renderThreeChannels(
      ctx,
      padL,
      plotW,
      padT,
      plotH,
      vs,
      series.deg,
      [
        { label: 'VRY', data: series.vry, ghost: otherSeries?.vry, color: COLORS.r },
        { label: 'VYB', data: series.vyb, ghost: otherSeries?.vyb, color: COLORS.y },
        { label: 'VRB', data: series.vrb, ghost: otherSeries?.vrb, color: COLORS.rb },
      ],
      vs
    );
  }

  drawCursor(ctx, padL, plotW, padT, plotH, angleDeg, series.totalDeg, hoverX);

  if (hoverX !== null && hoverX >= padL && hoverX <= padL + plotW) {
    const hoverDeg = ((hoverX - padL) / plotW) * series.totalDeg;
    const hoverTimeMs = ((hoverX - padL) / plotW) * series.totalTime * 1000;
    const st = evaluateState({ mode, angleDeg: hoverDeg, vs, rLoad });
    return {
      deg: hoverDeg,
      timeMs: hoverTimeMs,
      ...st,
    };
  }
  return null;
}

function renderThreeChannels(ctx, padL, plotW, padT, plotH, vs, degArr, channels, maxAmp) {
  const rowH = plotH / channels.length;
  const ampScale = (rowH * 0.38) / Math.max(1, maxAmp);

  channels.forEach((ch, idx) => {
    const yMid = padT + rowH * idx + rowH / 2;

    // Horizontal bounds and zero axis
    ctx.strokeStyle = COLORS.axis;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, yMid);
    ctx.lineTo(padL + plotW, yMid);
    ctx.stroke();

    // Label
    ctx.font = '700 11px "Fira Code", monospace';
    ctx.fillStyle = ch.color;
    ctx.textAlign = 'left';
    ctx.fillText(ch.label, 8, yMid + 4);

    ctx.font = '9.5px "Fira Code", monospace';
    ctx.fillStyle = '#6c7689';
    ctx.fillText(`+${Math.round(maxAmp)}V`, 8, yMid - rowH * 0.33);
    ctx.fillText(`-${Math.round(maxAmp)}V`, 8, yMid + rowH * 0.4);

    if (ch.ghost) {
      drawTrace(ctx, degArr, ch.ghost, padL, plotW, yMid, ampScale, COLORS.ghost, true, 1.3);
    }
    drawTrace(ctx, degArr, ch.data, padL, plotW, yMid, ampScale, ch.color, false, 2.2);
  });
}

function drawGatePulseTrace(ctx, start, end, padL, plotW, yBase, pulseH, totalDeg, color, lineWidth) {
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  let prevOn = null;
  for (let i = 0; i <= 720; i++) {
    const d = (i / 720) * totalDeg;
    const on = isSwitchOnAt(d, start, end);
    const px = padL + (d / totalDeg) * plotW;
    const py = on ? yBase - pulseH : yBase;
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      if (on !== prevOn) {
        ctx.lineTo(px, prevOn ? yBase - pulseH : yBase);
      }
      ctx.lineTo(px, py);
    }
    prevOn = on;
  }
  ctx.stroke();
}

function renderGateChannels(ctx, padL, plotW, padT, plotH, mode, totalDeg) {
  const rowH = plotH / 6;

  SWITCH_CONFIG.forEach((sw, idx) => {
    const yBase = padT + rowH * idx + rowH * 0.78;
    const pulseH = rowH * 0.56;
    const start = mode === 120 ? sw.start120 : sw.start180;
    const end = mode === 120 ? sw.end120 : sw.end180;

    // Baseline
    ctx.strokeStyle = COLORS.axis;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, yBase);
    ctx.lineTo(padL + plotW, yBase);
    ctx.stroke();

    // Label
    ctx.font = '700 10.5px "Fira Code", monospace';
    ctx.fillStyle = idx % 2 === 0 ? COLORS.rb : COLORS.amber;
    ctx.textAlign = 'left';
    ctx.fillText(`${sw.gp}(${sw.id})`, 6, yBase - pulseH * 0.35);

    // Highlight 60° dead-time gap in 120° mode
    if (mode === 120) {
      ctx.fillStyle = 'rgba(16, 229, 134, 0.08)';
      for (let cycle = 0; cycle < 2; cycle++) {
        const gapStart = cycle * 360 + end;
        const gapEnd = gapStart + 60;
        const x1 = padL + (Math.min(gapStart, totalDeg) / totalDeg) * plotW;
        const x2 = padL + (Math.min(gapEnd, totalDeg) / totalDeg) * plotW;
        if (x2 > x1) {
          ctx.fillRect(x1, yBase - pulseH, x2 - x1, pulseH);
        }
      }
    }

    drawGatePulseTrace(ctx, start, end, padL, plotW, yBase, pulseH, totalDeg, idx % 2 === 0 ? '#10e586' : '#f59e0b', 2);
  });

  ctx.font = '10px "Fira Code", monospace';
  ctx.fillStyle = COLORS.rb;
  ctx.textAlign = 'right';
  ctx.fillText(
    mode === 120
      ? 'Shaded green = 60° inherent dead-time gap'
      : '180° mode = complementary switching (0° gap)',
    padL + plotW,
    padT + 10
  );
}

function renderStackedAll(ctx, padL, plotW, padT, plotH, vs, mode, series, otherSeries) {
  // Band 1 (24%): Compact GP1/GP4 & GP3/GP6 timing
  // Band 2 (38%): Phase Voltages VR, VY, VB overlaid
  // Band 3 (38%): Line Voltages VRY, VYB, VRB overlaid
  const b1H = plotH * 0.24;
  const b2H = plotH * 0.38;
  const b3H = plotH * 0.38;

  // Band 1: GP1 (top) and GP4 (bottom) to highlight dead-time vs complementary
  const gatePairs = [
    { sw: SWITCH_CONFIG[0], color: '#10e586' },
    { sw: SWITCH_CONFIG[3], color: '#f59e0b' },
  ];
  gatePairs.forEach((g, idx) => {
    const rowH = b1H / 2;
    const yBase = padT + rowH * idx + rowH * 0.8;
    const ph = rowH * 0.56;
    const start = mode === 120 ? g.sw.start120 : g.sw.start180;
    const end = mode === 120 ? g.sw.end120 : g.sw.end180;

    ctx.font = '700 10px "Fira Code", monospace';
    ctx.fillStyle = g.color;
    ctx.textAlign = 'left';
    ctx.fillText(`${g.sw.gp}`, 8, yBase - ph * 0.3);

    drawGatePulseTrace(ctx, start, end, padL, plotW, yBase, ph, series.totalDeg, g.color, 1.8);
  });

  // Separator
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath();
  ctx.moveTo(padL, padT + b1H);
  ctx.lineTo(padL + plotW, padT + b1H);
  ctx.moveTo(padL, padT + b1H + b2H);
  ctx.lineTo(padL + plotW, padT + b1H + b2H);
  ctx.stroke();

  // Band 2: Phase Voltages (overlaid)
  const yMid2 = padT + b1H + b2H / 2;
  const maxP = mode === 180 ? (2 * vs) / 3 : vs / 2;
  const scale2 = (b2H * 0.39) / Math.max(1, maxP);
  ctx.strokeStyle = COLORS.axis;
  ctx.beginPath();
  ctx.moveTo(padL, yMid2);
  ctx.lineTo(padL + plotW, yMid2);
  ctx.stroke();

  ctx.font = '700 10.5px "Fira Code", monospace';
  ctx.fillStyle = COLORS.text;
  ctx.fillText('Phase', 8, yMid2 - 6);
  ctx.fillText('V_RYB', 8, yMid2 + 8);

  if (otherSeries) {
    drawTrace(ctx, series.deg, otherSeries.vr, padL, plotW, yMid2, scale2, COLORS.ghost, true, 1.3);
  }
  drawTrace(ctx, series.deg, series.vb, padL, plotW, yMid2, scale2, COLORS.b, false, 1.7);
  drawTrace(ctx, series.deg, series.vy, padL, plotW, yMid2, scale2, COLORS.y, false, 1.8);
  drawTrace(ctx, series.deg, series.vr, padL, plotW, yMid2, scale2, COLORS.r, false, 2.2);

  // Band 3: Line Voltages (overlaid)
  const yMid3 = padT + b1H + b2H + b3H / 2;
  const scale3 = (b3H * 0.39) / Math.max(1, vs);
  ctx.strokeStyle = COLORS.axis;
  ctx.beginPath();
  ctx.moveTo(padL, yMid3);
  ctx.lineTo(padL + plotW, yMid3);
  ctx.stroke();

  ctx.fillStyle = COLORS.text;
  ctx.fillText('Line', 8, yMid3 - 6);
  ctx.fillText('V_LL', 8, yMid3 + 8);

  if (otherSeries) {
    drawTrace(ctx, series.deg, otherSeries.vry, padL, plotW, yMid3, scale3, COLORS.ghost, true, 1.3);
  }
  drawTrace(ctx, series.deg, series.vrb, padL, plotW, yMid3, scale3, COLORS.rb, false, 1.7);
  drawTrace(ctx, series.deg, series.vyb, padL, plotW, yMid3, scale3, COLORS.y, false, 1.8);
  drawTrace(ctx, series.deg, series.vry, padL, plotW, yMid3, scale3, COLORS.r, false, 2.2);
}

function renderFFTSpectrum(ctx, w, h, mode, vs) {
  const harmonics = computeHarmonics(mode, vs);
  const padL = 56;
  const padR = 24;
  const padT = 36;
  const padB = 46;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  ctx.strokeStyle = COLORS.grid;
  for (let p = 0; p <= 100; p += 25) {
    const py = padT + plotH - (p / 100) * plotH;
    ctx.beginPath();
    ctx.moveTo(padL, py);
    ctx.lineTo(padL + plotW, py);
    ctx.stroke();
    ctx.font = '10px "Fira Code", monospace';
    ctx.fillStyle = COLORS.text;
    ctx.textAlign = 'right';
    ctx.fillText(`${p}%`, padL - 8, py + 3);
  }

  ctx.font = '700 12px "Outfit", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.fillText(
    `Line Voltage Harmonic Spectrum (${mode}° Mode) — Zero Triplen Harmonics`,
    padL,
    22
  );

  const slotW = plotW / harmonics.length;
  const barW = Math.min(44, slotW * 0.56);

  harmonics.forEach((hm, idx) => {
    const cx = padL + slotW * idx + slotW / 2;
    const barH = (hm.pctOfFund / 100) * plotH;
    const yTop = padT + plotH - barH;

    if (hm.isTriplen) {
      ctx.fillStyle = 'rgba(255, 91, 110, 0.16)';
      ctx.fillRect(cx - barW / 2, padT + plotH - 8, barW, 8);
      ctx.font = '700 9.5px "Fira Code", monospace';
      ctx.fillStyle = '#ff5b6e';
      ctx.textAlign = 'center';
      ctx.fillText('0%', cx, padT + plotH - 14);
    } else {
      const grad = ctx.createLinearGradient(0, yTop, 0, padT + plotH);
      grad.addColorStop(0, hm.order === 1 ? '#10e586' : '#f59e0b');
      grad.addColorStop(1, hm.order === 1 ? 'rgba(16,229,134,0.2)' : 'rgba(245,158,11,0.2)');
      ctx.fillStyle = grad;
      ctx.fillRect(cx - barW / 2, yTop, barW, barH);

      ctx.font = '700 9.5px "Fira Code", monospace';
      ctx.fillStyle = '#e6ebf2';
      ctx.textAlign = 'center';
      ctx.fillText(`${hm.pctOfFund.toFixed(1)}%`, cx, yTop - 16);
      ctx.fillStyle = '#9aa4b5';
      ctx.fillText(`${hm.rms.toFixed(1)}V`, cx, yTop - 4);
    }

    ctx.font = '700 10.5px "Fira Code", monospace';
    ctx.fillStyle = hm.isTriplen ? '#ff5b6e' : '#cbd5e1';
    ctx.textAlign = 'center';
    ctx.fillText(`h${hm.order}`, cx, padT + plotH + 16);
    if (hm.isTriplen) {
      ctx.font = '8.5px "Fira Code", monospace';
      ctx.fillText('(triplen)', cx, padT + plotH + 29);
    }
  });
}
