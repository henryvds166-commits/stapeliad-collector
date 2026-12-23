// Stapeliad Collector - photo enhancement engine (natural colour). Used by enhance-worker.js.
// render(rgba, w, h, preset, amount) -> new Uint8ClampedArray RGBA
const ENGINE = (() => {
  const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const LIN = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const x = i / 255; LIN[i] = x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }
  const SRGB_N = 4096, SRGB = new Float32Array(SRGB_N + 1);
  for (let i = 0; i <= SRGB_N; i++) { const x = i / SRGB_N; SRGB[i] = x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055; }
  const toSrgb = (x) => { if (x <= 0) return 0; if (x >= 1) return 1; return SRGB[(x * SRGB_N + 0.5) | 0]; };

  function boxes(sigma, n) {
    const wIdeal = Math.sqrt((12 * sigma * sigma / n) + 1);
    let wl = Math.floor(wIdeal); if (wl % 2 === 0) wl--;
    const wu = wl + 2, mIdeal = (12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4);
    const m = Math.round(mIdeal), out = [];
    for (let i = 0; i < n; i++) out.push(i < m ? wl : wu);
    return out;
  }
  function boxH(src, dst, w, h, r) {
    const iarr = 1 / (r + r + 1);
    for (let y = 0; y < h; y++) {
      const o = y * w; let acc = 0;
      for (let k = -r - 1; k < r; k++) acc += src[o + Math.min(w - 1, Math.max(0, k))];
      for (let x = 0; x < w; x++) {
        acc += src[o + Math.min(w - 1, x + r)] - src[o + Math.max(0, x - r - 1)];
        dst[o + x] = acc * iarr;
      }
    }
  }
  function boxV(src, dst, w, h, r) {
    const iarr = 1 / (r + r + 1);
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let k = -r - 1; k < r; k++) acc += src[Math.min(h - 1, Math.max(0, k)) * w + x];
      for (let y = 0; y < h; y++) {
        acc += src[Math.min(h - 1, y + r) * w + x] - src[Math.max(0, y - r - 1) * w + x];
        dst[y * w + x] = acc * iarr;
      }
    }
  }
  function gblur(src, w, h, sigma) {
    const out = new Float32Array(src);
    if (sigma < 0.35) return out;
    const tmp = new Float32Array(src.length);
    for (const b of boxes(sigma, 3)) {
      const r = (b - 1) / 2; if (r < 1) continue;
      boxH(out, tmp, w, h, r); boxV(tmp, out, w, h, r);
    }
    return out;
  }
  function lumOf(R, G, B) {
    const L = new Float32Array(R.length);
    for (let i = 0; i < R.length; i++) L[i] = 0.2126 * R[i] + 0.7152 * G[i] + 0.0722 * B[i];
    return L;
  }
  function hsv2rgb(h, s, v) { // h in [0,1)
    const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
    switch (((i % 6) + 6) % 6) { case 0: return [v, t, p]; case 1: return [q, v, p]; case 2: return [p, v, t]; case 3: return [p, q, v]; case 4: return [t, p, v]; default: return [v, p, q]; }
  }
  const HUES = { Red: 0, Orange: 30, Yellow: 60, Green: 120, Aqua: 180, Blue: 225, Purple: 270, Magenta: 315 };

  function render(rgba, w, h, preset, amount = 1) {
    const P = (k, d = 0) => (preset.p[k] !== undefined ? preset.p[k] : d);
    const n = w * h, s = Math.max(w, h) / 5184;
    const R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n);
    const ex = Math.pow(2, P("Exposure2012"));
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      R[i] = toSrgb(LIN[rgba[j]] * ex); G[i] = toSrgb(LIN[rgba[j + 1]] * ex); B[i] = toSrgb(LIN[rgba[j + 2]] * ex);
    }
    // Dehaze
    const k = P("Dehaze") / 100;
    if (k) {
      const mn = new Float32Array(n);
      for (let i = 0; i < n; i++) mn[i] = Math.min(R[i], G[i], B[i]);
      const dark = gblur(mn, w, h, 15 * s);
      for (let i = 0; i < n; i++) {
        const a = 0.9 * k * dark[i], d = 1 - a * 0.85;
        R[i] = clamp((R[i] - a) / d); G[i] = clamp((G[i] - a) / d); B[i] = clamp((B[i] - a) / d);
      }
    }
    // Highlights / Shadows
    {
      const Ls = gblur(lumOf(R, G, B), w, h, 6 * s), hv = P("Highlights2012") / 100, sv = P("Shadows2012") / 100;
      for (let i = 0; i < n; i++) {
        const hi = Math.pow(clamp((Ls[i] - 0.45) / 0.55), 1.3), sh = Math.pow(clamp((0.55 - Ls[i]) / 0.55), 1.3);
        const fh = hv * 0.35 * hi, fs = sv * 0.30 * sh;
        R[i] += fh * R[i] + fs * Math.sqrt(clamp(R[i])) * (1 - R[i]);
        G[i] += fh * G[i] + fs * Math.sqrt(clamp(G[i])) * (1 - G[i]);
        B[i] += fh * B[i] + fs * Math.sqrt(clamp(B[i])) * (1 - B[i]);
      }
    }
    // Whites / Blacks, Contrast, Tone curve (combined per-value)
    const bp = -P("Blacks2012") * 0.0012, wp = 1 - P("Whites2012") * 0.0012, c = P("Contrast2012") / 100;
    const lo = 1 / (1 + Math.exp(4)), hiv = 1 / (1 + Math.exp(-4));
    const cv = preset.curve || [[0, 0], [255, 255]];
    const curveAt = (x) => {
      const X = x * 255;
      if (X <= cv[0][0]) return cv[0][1] / 255;
      for (let t = 1; t < cv.length; t++) if (X <= cv[t][0]) {
        const [x0, y0] = cv[t - 1], [x1, y1] = cv[t];
        return (y0 + (y1 - y0) * (X - x0) / (x1 - x0)) / 255;
      }
      return cv[cv.length - 1][1] / 255;
    };
    const tone = (v) => {
      v = clamp((v - bp) / (wp - bp));
      if (c > 0) { const sg = (1 / (1 + Math.exp(-(v - 0.5) * 8)) - lo) / (hiv - lo); v = v + c * 0.55 * (sg - v); }
      else if (c < 0) v = v + c * 0.5 * (v - 0.5);
      return curveAt(clamp(v));
    };
    const TN = 4096, TL = new Float32Array(TN + 1);
    for (let i = 0; i <= TN; i++) TL[i] = tone(i / TN);
    const lut = (v) => { if (v <= 0) return TL[0]; if (v >= 1) return TL[TN]; const f = v * TN, a = f | 0; return TL[a] + (TL[a + 1] - TL[a]) * (f - a); };
    // values above 1 or below 0 before levels: handle through tone() directly
    for (let i = 0; i < n; i++) {
      R[i] = R[i] < 0 || R[i] > 1 ? tone(R[i]) : lut(R[i]);
      G[i] = G[i] < 0 || G[i] > 1 ? tone(G[i]) : lut(G[i]);
      B[i] = B[i] < 0 || B[i] > 1 ? tone(B[i]) : lut(B[i]);
    }
    // Texture / Clarity
    const T = P("Texture") / 100, C = P("Clarity2012") / 100;
    if (T || C) {
      const L = lumOf(R, G, B);
      const bT = T ? gblur(L, w, h, 2.5 * s) : null, bC = C ? gblur(L, w, h, 25 * s) : null;
      for (let i = 0; i < n; i++) {
        let d = 0;
        if (T) d += T * 0.9 * (L[i] - bT[i]);
        if (C) d += C * 0.8 * (L[i] - bC[i]) * clamp((1 - Math.abs(L[i] - 0.5) * 2) * 1.3);
        R[i] = clamp(R[i] + d); G[i] = clamp(G[i] + d); B[i] = clamp(B[i] + d);
      }
    }
    // HSV: vibrance, saturation, HSL bands
    const vib = P("Vibrance") / 100, sa = P("Saturation") / 100;
    const bands = Object.entries(HUES).map(([nm, c0]) => [c0, P("HueAdjustment" + nm) * 0.3, P("SaturationAdjustment" + nm) / 100, P("LuminanceAdjustment" + nm) / 100 * 0.35]).filter((b) => b[1] || b[2] || b[3]);
    if (vib || sa || bands.length) {
      for (let i = 0; i < n; i++) {
        const r = R[i], g = G[i], b = B[i], mx = Math.max(r, g, b), mn = Math.min(r, g, b), dd = mx - mn;
        let hh = 0;
        if (dd > 0) { if (mx === r) hh = ((g - b) / dd) % 6; else if (mx === g) hh = (b - r) / dd + 2; else hh = (r - g) / dd + 4; hh *= 60; if (hh < 0) hh += 360; }
        let sat = mx > 0 ? dd / mx : 0, val = mx;
        sat = sat * (1 + vib * 0.9 * (1 - sat) * (1 - sat)) * (1 + sa);
        let dh = 0, ds = 0, dv = 0;
        for (const [c0, hA, sA, lA] of bands) {
          const d0 = Math.abs(hh - c0), d = Math.min(d0, 360 - d0), wgt = 1 - d / 40;
          if (wgt <= 0) continue;
          dh += wgt * hA; ds += wgt * sA; dv += wgt * lA * clamp(sat * 3);
        }
        hh = ((hh + dh) % 360 + 360) % 360; sat = clamp(sat * (1 + ds)); val = clamp(val * (1 + dv));
        const o = hsv2rgb(hh / 360, sat, val); R[i] = o[0]; G[i] = o[1]; B[i] = o[2];
      }
    }
    // Colour grading
    const zones = [["Shadow", (L) => clamp(1 - L * 2)], ["Midtone", (L) => clamp(1 - Math.abs(L - 0.5) * 2)], ["Highlight", (L) => clamp(L * 2 - 1)]]
      .map(([z, f]) => [P(`ColorGrade${z}Sat`) / 100, hsv2rgb(P(`ColorGrade${z}Hue`) / 360, 1, 1).map((v) => v - 0.5), f]).filter((z) => z[0]);
    const st = P("ShadowTint") / 100;
    if (zones.length || st) {
      for (let i = 0; i < n; i++) {
        let L = 0.2126 * R[i] + 0.7152 * G[i] + 0.0722 * B[i];
        for (const [zs, t, f] of zones) { const wg = f(L) * zs * 0.25; R[i] += wg * t[0]; G[i] += wg * t[1]; B[i] += wg * t[2]; }
        R[i] = clamp(R[i]); G[i] = clamp(G[i]); B[i] = clamp(B[i]);
        if (st) {
          L = 0.2126 * R[i] + 0.7152 * G[i] + 0.0722 * B[i];
          const wg = clamp(1 - L * 1.6) * st * 0.08;
          R[i] = clamp(R[i] + wg * 0.5); G[i] = clamp(G[i] - wg); B[i] = clamp(B[i] + wg * 0.5);
        }
      }
    }
    // Sharpening with edge masking
    const amt = P("Sharpness") / 150;
    if (amt) {
      const r = P("SharpenRadius", 1) * s;
      const L0 = gblur(lumOf(R, G, B), w, h, Math.max(r, 0.6));
      const e0 = new Float32Array(n);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const gx = x === 0 ? L0[i + 1] - L0[i] : x === w - 1 ? L0[i] - L0[i - 1] : (L0[i + 1] - L0[i - 1]) / 2;
        const gy = y === 0 ? L0[i + w] - L0[i] : y === h - 1 ? L0[i] - L0[i - w] : (L0[i + w] - L0[i - w]) / 2;
        e0[i] = Math.hypot(gx, gy);
      }
      const e = gblur(e0, w, h, 1);
      const step = Math.max(1, Math.floor(n / 40000)), smp = [];
      for (let i = 0; i < n; i += step) smp.push(e[i]);
      smp.sort((a, b) => a - b);
      const q = (50 + 45 * P("SharpenEdgeMasking") / 100) / 100, thr = smp[Math.min(smp.length - 1, Math.floor(q * (smp.length - 1)))] || 1e-6;
      const bR = gblur(R, w, h, r), bG = gblur(G, w, h, r), bB = gblur(B, w, h, r);
      for (let i = 0; i < n; i++) {
        const m = amt * clamp(e[i] / thr);
        R[i] += m * (R[i] - bR[i]); G[i] += m * (G[i] - bG[i]); B[i] += m * (B[i] - bB[i]);
      }
    }
    // Vignette
    const va = P("PostCropVignetteAmount") / 100;
    const out = new Uint8ClampedArray(n * 4);
    const m = P("PostCropVignetteMidpoint", 50) / 100, fe = Math.max(P("PostCropVignetteFeather", 50) / 100, 0.05);
    const start = 0.25 + 0.5 * m - 0.25 * fe;
    for (let y = 0, i = 0; y < h; y++) {
      const dy = (y - h / 2) / (h / 2);
      for (let x = 0; x < w; x++, i++) {
        let r = clamp(R[i]), g = clamp(G[i]), b = clamp(B[i]);
        if (va) {
          const dx = (x - w / 2) / (w / 2), rr = Math.hypot(dx, dy) / Math.SQRT2;
          const t = clamp((rr - start) / (1 - start)), wv = t * t * (3 - 2 * t);
          if (va < 0) { const f = 1 + va * 0.95 * wv; r *= f; g *= f; b *= f; }
          else { const f = va * 0.95 * wv; r += f * (1 - r); g += f * (1 - g); b += f * (1 - b); }
        }
        const j = i * 4;
        if (amount >= 1) { out[j] = r * 255 + 0.5; out[j + 1] = g * 255 + 0.5; out[j + 2] = b * 255 + 0.5; }
        else {
          out[j] = rgba[j] + (r * 255 - rgba[j]) * amount + 0.5;
          out[j + 1] = rgba[j + 1] + (g * 255 - rgba[j + 1]) * amount + 0.5;
          out[j + 2] = rgba[j + 2] + (b * 255 - rgba[j + 2]) * amount + 0.5;
        }
        out[j + 3] = 255;
      }
    }
    return out;
  }
  return { render };
})();
if (typeof module !== "undefined") module.exports = ENGINE;

// ---- Looks: natural colour (no hue shifts) unless marked otherwise ----
const LOOKS = (() => {
  const CURVE = [[0, 0], [64, 60], [128, 128], [192, 198], [255, 255]];
  const natural = { Contrast2012: 26, Highlights2012: -60, Shadows2012: 18, Whites2012: 0, Blacks2012: -30,
    Texture: 35, Clarity2012: 16, Dehaze: 18, Vibrance: 15,
    Sharpness: 70, SharpenRadius: 1.0, SharpenDetail: 40, SharpenEdgeMasking: 50, LuminanceSmoothing: 10, ColorNoiseReduction: 25 };
  const macro = { ...natural, Texture: 55, Clarity2012: 25, Dehaze: 15, Sharpness: 85, SharpenDetail: 55, SharpenEdgeMasking: 35, LuminanceSmoothing: 5 };
  const stem = { ...natural, Texture: 28, Clarity2012: 18, Dehaze: 10, Vibrance: 8 };
  const byLabel = (label) => (label === 'Corona macro' ? macro : label === 'Stem / habit' ? stem : natural);
  const styles = {
    auto: (label) => ({ p: byLabel(label), curve: CURVE }),
    crisp: () => ({ p: { ...macro, Texture: 60, Clarity2012: 28, Dehaze: 18, Sharpness: 90 }, curve: CURVE }),
    rich: (label) => ({ p: { ...byLabel(label), Vibrance: 30, Saturation: 6, Contrast2012: 28, Blacks2012: -35, Dehaze: 25 }, curve: [[0, 0], [64, 56], [128, 126], [192, 198], [255, 255]] }),
    dark: (label) => ({ p: { ...byLabel(label), Contrast2012: 25, Blacks2012: -35, PostCropVignetteAmount: -25, PostCropVignetteMidpoint: 38, PostCropVignetteFeather: 70 }, curve: CURVE }),
    // v2.1: macro looks from Henry's Classic Collection (brightness is still set automatically)
    corona: () => ({ p: { Contrast2012: 12, Highlights2012: -20, Shadows2012: 15, Whites2012: 5, Blacks2012: -12,
      Texture: 40, Clarity2012: 22, Dehaze: 8, Sharpness: 80, SharpenRadius: 1.1, SharpenDetail: 30, SharpenEdgeMasking: 25,
      LuminanceSmoothing: 12, ColorNoiseReduction: 25 }, curve: CURVE }),
    coronaClean: () => ({ p: { Contrast2012: 12, Highlights2012: -20, Shadows2012: 15, Whites2012: 5, Blacks2012: -12,
      Texture: 30, Clarity2012: 20, Dehaze: 8, Sharpness: 70, SharpenRadius: 1.0, SharpenDetail: 20, SharpenEdgeMasking: 65,
      LuminanceSmoothing: 28, ColorNoiseReduction: 30 }, curve: CURVE }),
    insects: () => ({ p: { Contrast2012: 20, Highlights2012: -25, Shadows2012: 35, Whites2012: 25, Blacks2012: -15,
      Texture: 55, Clarity2012: 25, Dehaze: 10, Vibrance: 12, Sharpness: 85, SharpenRadius: 1.0, SharpenDetail: 50, SharpenEdgeMasking: 45,
      LuminanceSmoothing: 15, ColorNoiseReduction: 30, PostCropVignetteAmount: -20, PostCropVignetteMidpoint: 35, PostCropVignetteFeather: 75 },
      curve: [[0, 0], [48, 44], [128, 136], [200, 214], [255, 255]] }),
    dew: () => ({ p: { Contrast2012: 28, Highlights2012: -45, Shadows2012: 8, Whites2012: 20, Blacks2012: -38,
      Texture: 35, Clarity2012: 30, Dehaze: 20, Vibrance: 22, Sharpness: 80, SharpenRadius: 0.8, SharpenDetail: 40, SharpenEdgeMasking: 50,
      LuminanceSmoothing: 12, ColorNoiseReduction: 25, PostCropVignetteAmount: -15, PostCropVignetteMidpoint: 35, PostCropVignetteFeather: 75 },
      curve: [[0, 0], [56, 46], [128, 128], [200, 214], [255, 255]] }),
    soft: () => ({ p: { Contrast2012: -4, Highlights2012: -40, Shadows2012: 25, Whites2012: -5, Blacks2012: -6,
      Texture: 10, Clarity2012: -12, Dehaze: 4, Vibrance: 20, Saturation: 0,
      ColorGradeHighlightHue: 20, ColorGradeHighlightSat: 8, ColorGradeShadowHue: 300, ColorGradeShadowSat: 4, ColorGradeBlending: 70,
      Sharpness: 45, SharpenRadius: 1.0, SharpenDetail: 25, SharpenEdgeMasking: 60, LuminanceSmoothing: 15, ColorNoiseReduction: 25,
      PostCropVignetteAmount: 15, PostCropVignetteMidpoint: 30, PostCropVignetteFeather: 90 },
      curve: [[0, 12], [64, 66], [128, 132], [192, 196], [255, 250]] }),
    green: () => ({ p: {"Contrast2012": 28.0, "Highlights2012": -80.0, "Shadows2012": 5.0, "Whites2012": -25.0, "Blacks2012": -42.0, "Texture": 35.0, "Clarity2012": 25.0, "Dehaze": 45.0, "Vibrance": 35.0, "Saturation": 5.0, "HueAdjustmentBlue": -35.0, "HueAdjustmentAqua": -25.0, "HueAdjustmentPurple": -40.0, "HueAdjustmentMagenta": -15.0, "SaturationAdjustmentBlue": -30.0, "SaturationAdjustmentPurple": -50.0, "SaturationAdjustmentMagenta": -35.0, "SaturationAdjustmentAqua": 10.0, "SaturationAdjustmentGreen": 20.0, "HueAdjustmentGreen": -5.0, "LuminanceAdjustmentGreen": -10.0, "SaturationAdjustmentRed": 10.0, "SaturationAdjustmentOrange": 12.0, "LuminanceAdjustmentOrange": -8.0, "ShadowTint": -12.0, "ColorGradeMidtoneHue": 110.0, "ColorGradeMidtoneSat": 6.0, "ColorGradeShadowHue": 150.0, "ColorGradeShadowSat": 6.0, "ColorGradeBlending": 60.0, "Sharpness": 70.0, "SharpenRadius": 0.8, "SharpenDetail": 35.0, "SharpenEdgeMasking": 55.0, "LuminanceSmoothing": 10.0, "ColorNoiseReduction": 25.0}, curve: [[0, 0], [64, 56], [128, 126], [192, 198], [255, 255]] })
  };
  return styles;
})();

// Brightness of a photo (sRGB luminance) from a sample of pixels.
function measure(rgba, n) {
  const step = Math.max(1, Math.floor(n / 60000)), hist = new Uint32Array(256);
  let cnt = 0, clip = 0;
  for (let i = 0; i < n; i += step) {
    const j = i * 4, L = 0.2126 * rgba[j] + 0.7152 * rgba[j + 1] + 0.0722 * rgba[j + 2];
    hist[L | 0]++; cnt++; if (L >= 250) clip++;
  }
  let acc = 0, med = 128;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= cnt / 2) { med = v; break; } }
  return { median: med / 255, clipped: clip / cnt };
}
const lin = (x) => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));

// Enhance one photo. Returns new RGBA bytes and what was done.
function enhance(rgba, w, h, opts) {
  const style = LOOKS[opts.style] ? opts.style : 'auto';
  const look = LOOKS[style](opts.label || '');
  const m = measure(rgba, w * h);
  const target = opts.label === 'Stem / habit' ? 0.42 : 0.45;
  let ev = Math.log2(lin(target) / Math.max(lin(Math.max(m.median, 0.02)), 1e-4)) * 0.85;
  ev = Math.max(-1.6, Math.min(0.8, ev));
  if (Math.abs(ev) < 0.08) ev = 0;
  const p = { ...look.p, Exposure2012: ev };
  // darkening an over-bright photo also drains colour: give some back (natural colour, no hue changes)
  if (ev < 0) p.Vibrance = (p.Vibrance || 0) + Math.min(14, -ev * 9);
  if (m.clipped > 0.02) p.Highlights2012 = Math.min(p.Highlights2012 || 0, -90);
  const out = ENGINE.render(rgba, w, h, { p, curve: look.curve }, opts.amount == null ? 1 : opts.amount);
  return { out, ev, median: m.median, clipped: m.clipped, style };
}
