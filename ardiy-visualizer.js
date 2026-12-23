/* ================================================================
   BEATFX DJ — ARDIY VISUALIZER 2D v1.2
   Original 2D audio-reactive visualizer module.

   - Does NOT create an AudioContext or analyser.
   - Does NOT start its own animation loop.
   - Does NOT change the existing Bass / beat detection.
   - Draws around the supplied photo radius; it never scales the photo.

   Load this file before the main BEATFX DJ script, then call:

   window.ArdiyVisualizer2D.draw(ctx, {
     preset: 'shield-wave',
     x: 0, y: 0, radius: photoRadius,
     bands,                 // { bass, mid, treble, punch }
     spectrum: frequencyData,
     time: performance.now(),
     accent: '#9b55ff'
   });

   Call while the canvas context is translated to the visualizer center.
   ================================================================ */
(function (global) {
  'use strict';

  const VERSION = '1.2.0';
  const TAU = Math.PI * 2;
  const DEFAULT_COLORS = ['#18dcff', '#8b5cf6', '#ff4fb8', '#eafaff'];

  const PRESETS = Object.freeze([
    { id: 'shield-wave', name: 'Ardiy Shield Wave', description: 'Gelombang padat 2D simetris mengelilingi foto.' },
    { id: 'mirror-wing', name: 'Ardiy Mirror Wing', description: 'Sayap spektrum atas-bawah yang simetris.' },
    { id: 'radial-bars', name: 'Ardiy Radial Equalizer', description: 'Batang equalizer melingkar yang mengikuti frekuensi.' },
    { id: 'dual-wave', name: 'Ardiy Dual Wave', description: 'Dua lapisan gelombang neon yang bergerak.' },
    { id: 'bass-shockwave', name: 'Ardiy Bass Shockwave', description: 'Cincin gelombang yang mengembang saat hentakan Bass.' }
  ]);

  const clamp = (value, min, max) => Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
  const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;

  function readBand(bands, key) {
    return clamp(finite(bands && bands[key], 0), 0, key === 'punch' ? 2 : 1.5);
  }

  function spectrumValue(spectrum, position, bands) {
    if (spectrum && typeof spectrum.length === 'number' && spectrum.length > 0) {
      const usable = Math.max(1, Math.floor(spectrum.length * 0.78));
      const index = clamp(Math.floor(2 + position * (usable - 2)), 0, spectrum.length - 1);
      const value = Number(spectrum[index]) || 0;
      return clamp(value > 1 ? value / 255 : value, 0, 1);
    }
    const bass = readBand(bands, 'bass');
    const mid = readBand(bands, 'mid');
    const treble = readBand(bands, 'treble');
    if (position < 0.34) return clamp(bass * (1 - position * 0.5), 0, 1);
    if (position < 0.72) return clamp(mid, 0, 1);
    return clamp(treble, 0, 1);
  }

  function makeGradient(ctx, radius, colors, alpha) {
    const gradient = ctx.createRadialGradient(0, 0, Math.max(1, radius * 0.72), 0, 0, radius * 1.9);
    gradient.addColorStop(0, withAlpha(colors[0], alpha * 0.22));
    gradient.addColorStop(0.48, withAlpha(colors[1], alpha * 0.72));
    gradient.addColorStop(0.78, withAlpha(colors[2], alpha));
    gradient.addColorStop(1, withAlpha(colors[3], alpha * 0.62));
    return gradient;
  }

  function withAlpha(color, alpha) {
    const hex = String(color || '#ffffff').replace('#', '').trim();
    const full = hex.length === 3 ? hex.split('').map(ch => ch + ch).join('') : hex;
    if (!/^[0-9a-fA-F]{6}$/.test(full)) return `rgba(255,255,255,${clamp(alpha, 0, 1)})`;
    const number = parseInt(full, 16);
    return `rgba(${(number >> 16) & 255},${(number >> 8) & 255},${number & 255},${clamp(alpha, 0, 1)})`;
  }

  function normalizeColors(options) {
    const source = Array.isArray(options.colors) && options.colors.length ? options.colors : DEFAULT_COLORS;
    return [0, 1, 2, 3].map(index => String(source[index % source.length] || DEFAULT_COLORS[index]));
  }

  // Draws a filled annular waveform. The inner edge remains outside the photo.
  function drawRadialWave(ctx, options) {
    const { radius, bands, spectrum, time, colors } = options;
    const inner = radius + finite(options.gap, 4);
    const segments = Math.max(72, Math.floor(finite(options.segments, 160)));
    const amp = finite(options.amplitude, 38);
    const phase = finite(options.phase, 0);
    const punch = readBand(bands, 'punch');
    const bass = readBand(bands, 'bass');
    const mid = readBand(bands, 'mid');
    const beatKick = punch * finite(options.punchScale, 14) + bass * 5;

    ctx.beginPath();
    for (let i = 0; i <= segments; i++) {
      const angle = (i / segments) * TAU;
      // Absolute sine folds the spectrum so opposite sides stay mirrored.
      const folded = Math.abs(Math.sin(angle * 0.5));
      const sample = spectrumValue(spectrum, folded, bands);
      const ripple = Math.sin(angle * 5 + time * 0.0011 + phase) * (2 + mid * 3);
      const fine = Math.sin(angle * 13 - time * 0.0017 + phase * 0.7) * 1.5;
      const wave = 4 + sample * amp + beatKick + ripple + fine;
      const r = inner + Math.max(1, wave);
      const x = Math.cos(angle) * r;
      const y = Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    for (let i = segments; i >= 0; i--) {
      const angle = (i / segments) * TAU;
      ctx.lineTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
    }
    ctx.closePath();
    ctx.fillStyle = makeGradient(ctx, radius, colors, finite(options.alpha, 0.8));
    ctx.shadowColor = colors[1];
    ctx.shadowBlur = finite(options.glow, 18) + punch * 8;
    ctx.fill();
    ctx.shadowBlur = 0;

    // Bright outer contour, sampled at the same mirrored frequencies.
    ctx.beginPath();
    for (let i = 0; i <= segments; i++) {
      const angle = (i / segments) * TAU;
      const folded = Math.abs(Math.sin(angle * 0.5));
      const sample = spectrumValue(spectrum, folded, bands);
      const ripple = Math.sin(angle * 5 + time * 0.0011 + phase) * (2 + mid * 3);
      const fine = Math.sin(angle * 13 - time * 0.0017 + phase * 0.7) * 1.5;
      const wave = 4 + sample * amp + beatKick + ripple + fine;
      const r = inner + Math.max(1, wave);
      if (i === 0) ctx.moveTo(Math.cos(angle) * r, Math.sin(angle) * r);
      else ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
    }
    ctx.strokeStyle = colors[3];
    ctx.globalAlpha = 0.82;
    ctx.lineWidth = finite(options.lineWidth, 1.7);
    ctx.shadowColor = colors[0];
    ctx.shadowBlur = 12 + punch * 7;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
  }

  function drawShieldWave(ctx, options) {
    const { radius, bands, spectrum, time, colors } = options;
    const tune = options.tune || { punch: 1.55, snapBack: 1.0, pullBack: 0.35, mode: 'bass-snap' };
    const bass = readBand(bands, 'bass');
    const mid = readBand(bands, 'mid');
    const treble = readBand(bands, 'treble');
    const punch = readBand(bands, 'punch');

    // Keep the original beat detector untouched. The renderer only shapes its existing signal.
    const rawBass = Math.max(0,
      bass * (0.95 * finite(tune.punch, 1.55)) +
      punch * (1.05 * finite(tune.punch, 1.55)) - 0.16
    );
    const snapGate = Math.pow(Math.min(2.4, rawBass), 0.92 + clamp(finite(tune.snapBack, 1), 0.3, 2.2) * 0.45);
    const modeFactor = tune.mode === 'hard-kick' ? 1.24 : (tune.mode === 'elastic-wave' ? 0.94 : 1.0);
    const kick = clamp(snapGate * 0.62 * modeFactor, 0, 1.15);
    const pull = clamp(finite(tune.pullBack, 0.35), 0, 1.2) * 0.045 * (1 - Math.min(1, snapGate * 0.9));

    // The reference is a portrait shield/crest, not a circular ring.
    // X and Y radii are intentionally independent to create the tall silhouette.
    const rx = radius * finite(options.widthRatio, 0.68);
    const ry = radius * finite(options.heightRatio, 1.12);
    const innerRx = rx * 0.91;
    const innerRy = ry * 0.91;
    const steps = 240;
    const t = time * 0.001;

    // Six mirrored shoulders (left/right plus four diagonal wings), with a slight
    // inward crown at top and bottom. This follows the older v4.71 Avee mirror profile.
    const envelope = (a) => {
      const side = Math.pow(Math.abs(Math.cos(a)), 3.2);
      const diagonal = Math.pow(Math.abs(Math.sin(a * 2)), 2.2) * 0.78;
      const crownDip = Math.pow(Math.abs(Math.sin(a)), 4.0) * 0.18;
      return Math.max(0, Math.max(side * 1.05, diagonal) - crownDip * 0.35);
    };

    const edgeFactor = (a, dynamic, pad) => {
      const env = envelope(a);
      const sample = spectrumValue(spectrum, Math.abs(Math.sin(a)), bands);
      if (!dynamic) return 1 + env * 0.065 + pad;

      // Smooth spectral contour: bass drives the big shoulders, mids/treble add
      // restrained surface movement so the outline remains clean rather than spiky.
      const fftWave = (sample - 0.10) * (0.025 + env * 0.035);
      const midWave = Math.sin(a * 10 + t * 4.2) * (0.002 + mid * 0.006);
      const trebleWave = Math.sin(a * 24 - t * 8.6) * (0.0015 + treble * 0.005);
      const lowRipple = Math.sin(a * 6 + t * 2.8) * (0.002 + bass * 0.003);
      const kickOut = kick * (0.035 + env * 0.19);
      const crownIndent = Math.pow(Math.abs(Math.sin(a)), 12) * 0.026;
      return Math.max(0.82, 1 + env * 0.065 + kickOut + fftWave + midWave + trebleWave + lowRipple - pull - crownIndent + pad);
    };

    const traceShield = (targetRx, targetRy, dynamic, pad = 0) => {
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * TAU;
        const factor = edgeFactor(a, dynamic, pad);
        const x = Math.cos(a) * targetRx * factor;
        const y = Math.sin(a) * targetRy * factor;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
    };

    // 1) Cyan halo follows the live audio contour.
    traceShield(rx, ry, true, 0.055);
    ctx.fillStyle = 'rgba(34, 211, 238, 0.15)';
    ctx.shadowColor = colors[0];
    ctx.shadowBlur = 18 + kick * 24;
    ctx.fill();
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.95)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // 2) Main solid shield. The body itself is elongated; no circular center disc.
    traceShield(rx, ry, true, 0);
    ctx.fillStyle = '#020308';
    ctx.fill();
    ctx.strokeStyle = '#f8fdff';
    ctx.lineWidth = 2.2;
    ctx.shadowColor = '#7dd3fc';
    ctx.shadowBlur = 7 + kick * 17;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // 3) Fixed, portrait shield mask for the user's center photo/logo.
    // Its dimensions do not react to Bass; only the outer shield contour moves.
    traceShield(innerRx, innerRy, false, 0);
    ctx.save();
    ctx.clip();
    const photo = options.photo;
    if (photo && (photo.complete === undefined || photo.complete) &&
        (photo.naturalWidth || photo.width) > 0 && (photo.naturalHeight || photo.height) > 0) {
      const iw = photo.naturalWidth || photo.width;
      const ih = photo.naturalHeight || photo.height;
      const fit = options.photoFit === 'cover' ? Math.max(innerRx * 1.82 / iw, innerRy * 1.82 / ih)
                                                : Math.min(innerRx * 1.82 / iw, innerRy * 1.82 / ih);
      const dw = iw * fit;
      const dh = ih * fit;
      ctx.drawImage(photo, -dw / 2, -dh / 2, dw, dh);
    }
    ctx.restore();

    // 4) Subtle fixed inner edge keeps the uploaded image framed without a round ring.
    traceShield(innerRx * 0.985, innerRy * 0.985, false, 0);
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.52)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // 5) Eight small inward-pointing crest teeth, matching the reference emblem.
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI / 2 + (i / 8) * TAU;
      const bx = Math.cos(a) * innerRx * 0.985;
      const by = Math.sin(a) * innerRy * 0.985;
      let nx = Math.cos(a) / Math.max(1, innerRx);
      let ny = Math.sin(a) / Math.max(1, innerRy);
      const nl = Math.hypot(nx, ny) || 1;
      nx /= nl; ny /= nl;
      const tx = -ny, ty = nx;
      const len = radius * 0.085;
      const spread = radius * 0.052;
      ctx.beginPath();
      ctx.moveTo(bx + tx * spread, by + ty * spread);
      ctx.lineTo(bx - nx * len, by - ny * len);
      ctx.lineTo(bx - tx * spread, by - ty * spread);
      ctx.closePath();
      ctx.fillStyle = 'rgba(2, 4, 9, 0.92)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(248, 253, 255, 0.92)';
      ctx.lineWidth = 1.15;
      ctx.stroke();
    }

    // 6) Secondary outer contour is drawn last for a crisp white/cyan edge.
    traceShield(rx, ry, true, 0.012);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 5 + kick * 12;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  function drawMirrorWing(ctx, options) {
    const { radius, bands, spectrum, time, colors } = options;
    const steps = 100;
    const punch = readBand(bands, 'punch');
    const bass = readBand(bands, 'bass');
    const halfWidth = radius * 1.38;

    for (let side = 0; side < 2; side++) {
      const sign = side === 0 ? -1 : 1;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = (t * 2 - 1) * halfWidth;
        const folded = Math.abs(t * 2 - 1);
        const sample = spectrumValue(spectrum, folded, bands);
        const envelope = Math.pow(Math.sin(t * Math.PI), 0.72);
        const y = sign * (radius * 0.72 + envelope * (7 + sample * 31 + bass * 9 + punch * 7));
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      // Return along the photo-side baseline to make a filled wing.
      ctx.lineTo(halfWidth, sign * (radius * 0.68));
      ctx.lineTo(-halfWidth, sign * (radius * 0.68));
      ctx.closePath();
      ctx.fillStyle = withAlpha(colors[side + 1], 0.56);
      ctx.shadowColor = colors[side + 1];
      ctx.shadowBlur = 20 + punch * 7;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = colors[3];
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Short radial accents on both sides, mirrored around the center.
    const bars = 30;
    for (let i = 0; i < bars; i++) {
      const t = (i + 0.5) / bars;
      const x = (t * 2 - 1) * halfWidth;
      const sample = spectrumValue(spectrum, Math.abs(t * 2 - 1), bands);
      const h = 2 + sample * 11 + bass * 3;
      ctx.fillStyle = i % 2 ? colors[0] : colors[2];
      ctx.globalAlpha = 0.68;
      ctx.fillRect(x - 1.1, -radius * 0.74 - h, 2.2, h);
      ctx.fillRect(x - 1.1, radius * 0.74, 2.2, h);
    }
    ctx.globalAlpha = 1;
  }

  function drawRadialBars(ctx, options) {
    const { radius, bands, spectrum, time, colors } = options;
    const count = Math.max(48, Math.floor(finite(options.barCount, 88)));
    const punch = readBand(bands, 'punch');
    const bass = readBand(bands, 'bass');
    const rotation = time * 0.00008;
    const barWidth = Math.max(2, (TAU * (radius + 12) / count) * 0.48);

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * TAU + rotation;
      const folded = Math.abs(Math.sin(angle * 0.5));
      const sample = spectrumValue(spectrum, folded, bands);
      const length = 5 + sample * (22 + radius * 0.16) + bass * 7 + punch * 8;
      ctx.save();
      ctx.rotate(angle);
      ctx.fillStyle = colors[i % 2 === 0 ? 0 : 1];
      ctx.shadowColor = colors[i % 2 === 0 ? 0 : 1];
      ctx.shadowBlur = 10 + punch * 5;
      ctx.globalAlpha = 0.9;
      ctx.fillRect(radius + 5, -barWidth / 2, length, barWidth);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 3, 0, TAU);
    ctx.strokeStyle = colors[3];
    ctx.lineWidth = 1.8;
    ctx.shadowColor = colors[0];
    ctx.shadowBlur = 12;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  function drawDualWave(ctx, options) {
    const { radius, colors, time } = options;
    drawRadialWave(ctx, { ...options, gap: 3, amplitude: 28, alpha: 0.68, glow: 17, phase: time * 0.00018, punchScale: 10 });
    drawRadialWave(ctx, { ...options, gap: 8, amplitude: 19, alpha: 0.44, glow: 12, phase: Math.PI * 0.36 - time * 0.00014, punchScale: 6, lineWidth: 1.3 });
    ctx.beginPath();
    ctx.arc(0, 0, radius + 4, 0, TAU);
    ctx.strokeStyle = withAlpha(colors[3], 0.9);
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  function drawBassShockwave(ctx, options) {
    const { radius, bands, colors, time } = options;
    const bass = readBand(bands, 'bass');
    const punch = readBand(bands, 'punch');
    const pulse = clamp(Math.max(bass * 0.42, punch * 0.72), 0, 1);
    const outer = radius + 10 + pulse * 36;

    // A steady ring and two pulse rims keep the effect visible between beats.
    ctx.beginPath();
    ctx.arc(0, 0, radius + 5, 0, TAU);
    ctx.strokeStyle = colors[0];
    ctx.lineWidth = 3;
    ctx.shadowColor = colors[0];
    ctx.shadowBlur = 16 + pulse * 18;
    ctx.stroke();
    ctx.shadowBlur = 0;

    [0, 1].forEach((layer) => {
      const r = outer + layer * (9 + bass * 5);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.strokeStyle = withAlpha(layer ? colors[2] : colors[3], 0.76 - layer * 0.2);
      ctx.lineWidth = layer ? 1.6 : 2.4;
      ctx.shadowColor = layer ? colors[2] : colors[0];
      ctx.shadowBlur = 13 + pulse * 16;
      ctx.stroke();
    });
    ctx.shadowBlur = 0;

    // Fine frequency ticks on the expanding ring.
    const ticks = 64;
    for (let i = 0; i < ticks; i++) {
      const angle = (i / ticks) * TAU - time * 0.00012;
      const sample = spectrumValue(options.spectrum, Math.abs(Math.sin(angle * 0.5)), bands);
      const len = 2 + sample * 10 + pulse * 5;
      ctx.save();
      ctx.rotate(angle);
      ctx.strokeStyle = i % 2 ? colors[1] : colors[3];
      ctx.globalAlpha = 0.55 + sample * 0.35;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(outer + 4, 0);
      ctx.lineTo(outer + 4 + len, 0);
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function draw(ctx, input) {
    if (!ctx || typeof ctx.save !== 'function' || typeof ctx.restore !== 'function') return false;
    const options = input && typeof input === 'object' ? input : {};
    const radius = Math.max(8, finite(options.radius, 0));
    if (!radius) return false;

    const preset = PRESETS.some(item => item.id === options.preset) ? options.preset : 'shield-wave';
    const colors = normalizeColors(options);
    const x = finite(options.x, 0);
    const y = finite(options.y, 0);
    const time = finite(options.time, (global.performance && global.performance.now) ? global.performance.now() : Date.now());
    const drawOptions = { ...options, radius, colors, bands: options.bands || {}, spectrum: options.spectrum || null, time };

    ctx.save();
    try {
      ctx.translate(x, y);
      switch (preset) {
        case 'mirror-wing': drawMirrorWing(ctx, drawOptions); break;
        case 'radial-bars': drawRadialBars(ctx, drawOptions); break;
        case 'dual-wave': drawDualWave(ctx, drawOptions); break;
        case 'bass-shockwave': drawBassShockwave(ctx, drawOptions); break;
        case 'shield-wave':
        default: drawShieldWave(ctx, drawOptions); break;
      }
    } finally {
      ctx.restore();
    }
    return true;
  }

  global.ArdiyVisualizer2D = Object.freeze({
    version: VERSION,
    presets: PRESETS,
    draw
  });
})(typeof window !== 'undefined' ? window : globalThis);
