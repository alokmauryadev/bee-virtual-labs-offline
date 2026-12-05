/**
 * Clean Light-Canvas Waveform & Harmonic Spectrum Renderer
 */
import {
  SWITCH_CONFIG,
  computeHarmonics,
  evaluateState,
  generateWaveformSeries,
  getStepIndex,
  isSwitchOnAt,
} from './sim-engine.js';

const PALETTE = {
  bg: '#ffffff',
  grid: '#f1f5f9',
  majorGrid: '#cbd5e1',
  axis: '#94a3b8',
  text: '#475569',
  muted: '#94a3b8',
  r: '#e11d48',
  y: '#d97706',
  b: '#0284c7',
  stepTint: 'rgba(37, 99, 235, 0.08)',
  cursor: '#2563eb',
  ghost: 'rgba(15, 23, 42, 0.28)',
};

function setupCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(320, Math.round(rect.width || 720));
  const h = Math.max(300, Math.round(rect.height || 390));
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function drawTrace(ctx, xs, ys, x0, xSpan, yMid, yScale, color, dashed = false, width = 2.2) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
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

function drawGatePulseTrace(ctx, start, end, padL, plotW, yBase, pulseH, totalDeg, color, lineWidth) {
  ctx.save();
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
      if (on !== prevOn) ctx.lineTo(px, prevOn ? yBase - pulseH : yBase);
      ctx.lineTo(px, py);
    }
    prevOn = on;
  }
  ctx.stroke();
  ctx.restore();
}

function drawGridAndStepBand(ctx, padL, plotW, padT, plotH, totalDeg, totalTime, angleDeg, hoverX) {
  // Highlight current 60° step window
  const stepIdx = getStepIndex(angleDeg);
  const s1 = padL + ((stepIdx * 60) / totalDeg) * plotW;
  const s2 = padL + (((stepIdx + 1) * 60) / totalDeg) * plotW;
  ctx.fillStyle = PALETTE.stepTint;
  ctx.fillRect(s1, padT, s2 - s1, plotH);

  // Vertical degree grid lines
  ctx.save();
  ctx.font = '10px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  for (let d = 0; d <= totalDeg; d += 60) {
    const px = padL + (d / totalDeg) * plotW;
    ctx.strokeStyle = d % 360 === 0 ? PALETTE.majorGrid : PALETTE.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px, padT);
    ctx.lineTo(px, padT + plotH);
    ctx.stroke();

    if (d % 120 === 0 || d === totalDeg) {
      ctx.fillStyle = PALETTE.text;
      ctx.fillText(`${d}°`, px, padT + plotH + 14);
      const ms = ((d / totalDeg) * totalTime * 1000).toFixed(1);
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(`${ms}ms`, px, padT + plotH + 26);
    }
  }

  // Active phase cursor line
  const cx = padL + (angleDeg / totalDeg) * plotW;
  ctx.strokeStyle = PALETTE.cursor;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx, padT);
  ctx.lineTo(cx, padT + plotH);
  ctx.stroke();

  if (hoverX !== null && hoverX >= padL && hoverX <= padL + plotW) {
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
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

  ctx.fillStyle = PALETTE.bg;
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

  drawGridAndStepBand(ctx, padL, plotW, padT, plotH, series.totalDeg, series.totalTime, angleDeg, hoverX);

  if (scopeMode === 'split') {
    // Top half: Phase Voltages; Bottom half: Line Voltages
    const bandH = plotH / 2;
    drawBand(ctx, padL, plotW, padT, bandH, 'Phase Voltages (V)', series.deg, [
      { data: series.vb, ghost: otherSeries?.vb, color: PALETTE.b },
      { data: series.vy, ghost: otherSeries?.vy, color: PALETTE.y },
      { data: series.vr, ghost: otherSeries?.vr, color: PALETTE.r },
    ], mode === 180 ? (2 * vs) / 3 : vs / 2);

    ctx.strokeStyle = PALETTE.majorGrid;
    ctx.beginPath();
    ctx.moveTo(padL, padT + bandH);
    ctx.lineTo(padL + plotW, padT + bandH);
    ctx.stroke();

    drawBand(ctx, padL, plotW, padT + bandH, bandH, 'Line Voltages (V)', series.deg, [
      { data: series.vrb, ghost: otherSeries?.vrb, color: PALETTE.b },
      { data: series.vyb, ghost: otherSeries?.vyb, color: PALETTE.y },
      { data: series.vry, ghost: otherSeries?.vry, color: PALETTE.r },
    ], vs);
  } else if (scopeMode === 'phase') {
    renderStackedThree(ctx, padL, plotW, padT, plotH, series.deg, [
      { label: 'VR', data: series.vr, ghost: otherSeries?.vr, color: PALETTE.r },
      { label: 'VY', data: series.vy, ghost: otherSeries?.vy, color: PALETTE.y },
      { label: 'VB', data: series.vb, ghost: otherSeries?.vb, color: PALETTE.b },
    ], mode === 180 ? (2 * vs) / 3 : vs / 2);
  } else if (scopeMode === 'line') {
    renderStackedThree(ctx, padL, plotW, padT, plotH, series.deg, [
      { label: 'VRY', data: series.vry, ghost: otherSeries?.vry, color: PALETTE.r },
      { label: 'VYB', data: series.vyb, ghost: otherSeries?.vyb, color: PALETTE.y },
      { label: 'VRB', data: series.vrb, ghost: otherSeries?.vrb, color: PALETTE.b },
    ], vs);
  } else if (scopeMode === 'gates') {
    renderGateChannels(ctx, padL, plotW, padT, plotH, mode, series.totalDeg);
  }

  if (hoverX !== null && hoverX >= padL && hoverX <= padL + plotW) {
    const hoverDeg = ((hoverX - padL) / plotW) * series.totalDeg;
    const hoverTimeMs = ((hoverX - padL) / plotW) * series.totalTime * 1000;
    return {
      deg: hoverDeg,
      timeMs: hoverTimeMs,
      ...evaluateState({ mode, angleDeg: hoverDeg, vs, rLoad }),
    };
  }
  return null;
}

function drawBand(ctx, padL, plotW, yTop, bandH, title, degArr, traces, maxAmp) {
  const yMid = yTop + bandH / 2;
  const scale = (bandH * 0.37) / Math.max(1, maxAmp);

  ctx.strokeStyle = PALETTE.axis;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padL, yMid);
  ctx.lineTo(padL + plotW, yMid);
  ctx.stroke();

  ctx.font = '700 10.5px "Inter", sans-serif';
  ctx.fillStyle = PALETTE.text;
  ctx.textAlign = 'left';
  ctx.fillText(title, padL + 8, yTop + 14);

  ctx.font = '9.5px "JetBrains Mono", monospace';
  ctx.fillStyle = PALETTE.muted;
  ctx.textAlign = 'right';
  ctx.fillText(`+${Math.round(maxAmp)}V`, padL - 6, yMid - bandH * 0.32);
  ctx.fillText('0V', padL - 6, yMid + 3);
  ctx.fillText(`-${Math.round(maxAmp)}V`, padL - 6, yMid + bandH * 0.38);

  traces.forEach((tr) => {
    if (tr.ghost) {
      drawTrace(ctx, degArr, tr.ghost, padL, plotW, yMid, scale, PALETTE.ghost, true, 1.3);
    }
    drawTrace(ctx, degArr, tr.data, padL, plotW, yMid, scale, tr.color, false, 2.1);
  });
}

function renderStackedThree(ctx, padL, plotW, padT, plotH, degArr, channels, maxAmp) {
  const rowH = plotH / channels.length;
  const scale = (rowH * 0.37) / Math.max(1, maxAmp);

  channels.forEach((ch, idx) => {
    const yMid = padT + rowH * idx + rowH / 2;
    ctx.strokeStyle = PALETTE.axis;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, yMid);
    ctx.lineTo(padL + plotW, yMid);
    ctx.stroke();

    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillStyle = ch.color;
    ctx.textAlign = 'left';
    ctx.fillText(ch.label, 8, yMid + 4);

    ctx.font = '9.5px "JetBrains Mono", monospace';
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`+${Math.round(maxAmp)}V`, 8, yMid - rowH * 0.31);
    ctx.fillText(`-${Math.round(maxAmp)}V`, 8, yMid + rowH * 0.38);

    if (ch.ghost) {
      drawTrace(ctx, degArr, ch.ghost, padL, plotW, yMid, scale, PALETTE.ghost, true, 1.3);
    }
    drawTrace(ctx, degArr, ch.data, padL, plotW, yMid, scale, ch.color, false, 2.2);
  });
}

function renderGateChannels(ctx, padL, plotW, padT, plotH, mode, totalDeg) {
  const rowH = plotH / 6;
  SWITCH_CONFIG.forEach((sw, idx) => {
    const yBase = padT + rowH * idx + rowH * 0.78;
    const pulseH = rowH * 0.56;
    const start = mode === 120 ? sw.start120 : sw.start180;
    const end = mode === 120 ? sw.end120 : sw.end180;

    ctx.strokeStyle = PALETTE.majorGrid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, yBase);
    ctx.lineTo(padL + plotW, yBase);
    ctx.stroke();

    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillStyle = idx % 2 === 0 ? '#059669' : '#2563eb';
    ctx.textAlign = 'left';
    ctx.fillText(`${sw.gp}(${sw.id})`, 6, yBase - pulseH * 0.32);

    if (mode === 120) {
      ctx.fillStyle = 'rgba(5, 150, 105, 0.1)';
      for (let cycle = 0; cycle < 2; cycle++) {
        const g1 = cycle * 360 + end;
        const g2 = g1 + 60;
        const x1 = padL + (Math.min(g1, totalDeg) / totalDeg) * plotW;
        const x2 = padL + (Math.min(g2, totalDeg) / totalDeg) * plotW;
        if (x2 > x1) ctx.fillRect(x1, yBase - pulseH, x2 - x1, pulseH);
      }
    }

    drawGatePulseTrace(
      ctx,
      start,
      end,
      padL,
      plotW,
      yBase,
      pulseH,
      totalDeg,
      idx % 2 === 0 ? '#059669' : '#2563eb',
      2.1
    );
  });
}

function renderFFTSpectrum(ctx, w, h, mode, vs) {
  const harmonics = computeHarmonics(mode, vs);
  const padL = 52;
  const padR = 20;
  const padT = 36;
  const padB = 46;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  ctx.strokeStyle = PALETTE.grid;
  for (let p = 0; p <= 100; p += 25) {
    const py = padT + plotH - (p / 100) * plotH;
    ctx.beginPath();
    ctx.moveTo(padL, py);
    ctx.lineTo(padL + plotW, py);
    ctx.stroke();
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillStyle = PALETTE.text;
    ctx.textAlign = 'right';
    ctx.fillText(`${p}%`, padL - 8, py + 3);
  }

  ctx.font = '700 12px "Inter", sans-serif';
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'left';
  ctx.fillText(`Line Voltage Harmonic Spectrum (${mode}° Mode) — Triplen Harmonics Cancel Out`, padL, 22);

  const slotW = plotW / harmonics.length;
  const barW = Math.min(44, slotW * 0.56);

  harmonics.forEach((hm, idx) => {
    const cx = padL + slotW * idx + slotW / 2;
    const barH = (hm.pctOfFund / 100) * plotH;
    const yTop = padT + plotH - barH;

    if (hm.isTriplen) {
      ctx.fillStyle = '#fee2e2';
      ctx.fillRect(cx - barW / 2, padT + plotH - 7, barW, 7);
      ctx.font = '700 9.5px "JetBrains Mono", monospace';
      ctx.fillStyle = '#dc2626';
      ctx.textAlign = 'center';
      ctx.fillText('0%', cx, padT + plotH - 12);
    } else {
      ctx.fillStyle = hm.order === 1 ? '#2563eb' : '#0284c7';
      ctx.fillRect(cx - barW / 2, yTop, barW, barH);
      ctx.font = '700 9.5px "JetBrains Mono", monospace';
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.fillText(`${hm.pctOfFund.toFixed(1)}%`, cx, yTop - 5);
    }

    ctx.font = '700 10.5px "JetBrains Mono", monospace';
    ctx.fillStyle = hm.isTriplen ? '#dc2626' : '#334155';
    ctx.textAlign = 'center';
    ctx.fillText(`h${hm.order}`, cx, padT + plotH + 16);
    if (hm.isTriplen) {
      ctx.font = '8.5px "JetBrains Mono", monospace';
      ctx.fillText('(triplen)', cx, padT + plotH + 29);
    }
  });
}
